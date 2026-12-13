import io
import zipfile

from fastapi.testclient import TestClient

from backend.main import app


client = TestClient(app)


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

    decision = client.post(
        f"/projects/{project_id}/approve-patch",
        json={"verification_id": body["verification_id"]},
    )
    assert decision.status_code == 409
    assert "real" in decision.json()["detail"].lower()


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
