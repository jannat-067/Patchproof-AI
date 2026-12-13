import io
import zipfile
from uuid import UUID

from backend.models.sandbox import SandboxResult
from backend.routes import analysis as analysis_routes
from backend.routes import patches as patch_routes
from backend.routes import sandbox as sandbox_routes
from backend.tools.project_storage import project_root_for
from backend.tests.auth_helpers import authenticated_client


client = authenticated_client()


def upload_project() -> str:
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("app.py", "def add(a, b):\n    return a - b\n")
        output.writestr("test_app.py", "def test_add():\n    assert add(1, 2) == 3\n")
    archive.seek(0)

    response = client.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )
    assert response.status_code == 200
    return response.json()["project_id"]


def valid_diff() -> str:
    return """--- a/app.py
+++ b/app.py
@@ -1,2 +1,2 @@
 def add(a, b):
-    return a - b
+    return a + b
"""


def test_mock_verification_is_never_approved(monkeypatch):
    monkeypatch.delenv("BOXLITE_API_KEY", raising=False)
    project_id = upload_project()

    response = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": valid_diff()},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["patch_applied"] is True
    assert body["verified"] is False
    assert body["baseline"]["provider"] == "mock"
    assert body["patched"]["provider"] == "mock"
    project_root = project_root_for(UUID(project_id))
    assert (project_root / "app.py").read_text(encoding="utf-8").endswith("return a - b\n")
    verified_root = project_root.parent / "verified"
    assert not list(verified_root.iterdir())

    decision = client.post(
        f"/projects/{project_id}/approve-patch",
        json={"verification_id": body["verification_id"]},
    )
    assert decision.status_code == 409
    assert "real" in decision.json()["detail"].lower()


def test_patch_with_inaccurate_hunk_counts_is_normalized(monkeypatch):
    class InspectingRunner:
        patched_source_seen = False

        async def run_tests(self, project_root, timeout_seconds=120):
            source = (project_root / "app.py").read_text(encoding="utf-8")
            if "if a is None or b is None:" in source:
                self.patched_source_seen = True
            return SandboxResult(
                provider="mock",
                status="completed",
                exit_code=0,
                duration_ms=1,
            )

    runner = InspectingRunner()
    monkeypatch.setattr(patch_routes, "get_sandbox_runner", lambda: runner)
    project_id = upload_project()
    unified_diff = """--- a/app.py
+++ b/app.py
@@ -1,3 +1,5 @@
 def add(a, b):
+    if a is None or b is None:
+        return 0
     return a - b
"""

    response = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": unified_diff},
    )

    assert response.status_code == 200
    assert response.json()["patch_applied"] is True
    assert runner.patched_source_seen is True


def test_invalid_patch_is_rejected():
    project_id = upload_project()

    response = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": "--- a/../app.py\n+++ b/../app.py\n@@ -1 +1 @@\n-x\n+y\n"},
    )

    assert response.status_code == 400


def test_windows_absolute_patch_paths_are_rejected():
    project_id = upload_project()
    unsafe_paths = [
        r"C:\Windows\Temp\host.py",
        r"..\..\host.py",
        r"\\server\share\host.py",
    ]

    for path in unsafe_paths:
        response = client.post(
            f"/projects/{project_id}/verify-patch",
            json={
                "unified_diff": (
                    f"--- {path}\n+++ {path}\n"
                    "@@ -1 +1 @@\n-old\n+new\n"
                )
            },
        )
        assert response.status_code == 400


def test_invalid_project_ids_are_rejected_before_path_access():
    response = client.post(
        "/projects/..%5c..%5coutside/verify-patch",
        json={"unified_diff": valid_diff()},
    )

    assert response.status_code == 422


def test_analysis_provider_failure_is_reported(monkeypatch):
    class FailedProvider:
        def analyze(self, traceback, source_context):
            raise analysis_routes.AnalyzerError("Gemini unavailable.")

    project_id = upload_project()
    monkeypatch.setattr(analysis_routes, "get_provider", lambda: FailedProvider())

    response = client.post(
        f"/projects/{project_id}/analyze",
        json={"traceback": "AssertionError"},
    )

    assert response.status_code == 502
    assert response.json()["detail"] == "Gemini unavailable."


def test_sandbox_provider_failure_is_reported(monkeypatch):
    class FailedRunner:
        async def run_tests(self, project_root, timeout_seconds=120):
            raise sandbox_routes.SandboxError("BoxLite unavailable.")

    project_id = upload_project()
    monkeypatch.setattr(sandbox_routes, "get_sandbox_runner", lambda: FailedRunner())

    response = client.post(f"/projects/{project_id}/sandbox-test")

    assert response.status_code == 502
    assert response.json()["detail"] == "BoxLite unavailable."


def test_successful_runner_results_allow_approval(monkeypatch):
    class SuccessfulRunner:
        async def run_tests(self, project_root, timeout_seconds=120):
            return SandboxResult(
                provider="boxlite-cloud",
                status="completed",
                stdout="1 passed\n",
                exit_code=0,
                duration_ms=25,
            )

    project_id = upload_project()
    monkeypatch.setattr(patch_routes, "get_sandbox_runner", lambda: SuccessfulRunner())

    verification = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": valid_diff()},
    )
    assert verification.status_code == 200
    result = verification.json()
    assert result["verified"] is True

    decision = client.post(
        f"/projects/{project_id}/approve-patch",
        json={"verification_id": result["verification_id"]},
    )

    assert decision.status_code == 200
    assert decision.json()["decision"] == "approved"
    assert (project_root_for(UUID(project_id)) / "app.py").read_text(
        encoding="utf-8"
    ).endswith("return a + b\n")


def test_timed_out_verification_cannot_be_approved(monkeypatch):
    class TimedOutRunner:
        async def run_tests(self, project_root, timeout_seconds=120):
            return SandboxResult(
                provider="boxlite-cloud",
                status="timed-out",
                stderr="Verification timed out.",
                exit_code=None,
                duration_ms=120000,
                timed_out=True,
            )

    project_id = upload_project()
    monkeypatch.setattr(patch_routes, "get_sandbox_runner", lambda: TimedOutRunner())

    verification = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": valid_diff()},
    )
    assert verification.status_code == 200
    result = verification.json()
    assert result["verified"] is False

    decision = client.post(
        f"/projects/{project_id}/approve-patch",
        json={"verification_id": result["verification_id"]},
    )
    assert decision.status_code == 409


def test_rejection_is_recorded(monkeypatch):
    monkeypatch.delenv("BOXLITE_API_KEY", raising=False)
    project_id = upload_project()
    verification = client.post(
        f"/projects/{project_id}/verify-patch",
        json={"unified_diff": valid_diff()},
    )
    assert verification.status_code == 200

    response = client.post(
        f"/projects/{project_id}/reject-patch",
        json={"verification_id": verification.json()["verification_id"]},
    )

    assert response.status_code == 200
    assert response.json()["decision"] == "rejected"
    assert response.json()["applied_to_project"] is False
