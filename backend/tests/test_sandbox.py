import io
import zipfile
from types import SimpleNamespace

from backend.tests.auth_helpers import authenticated_client
from backend.tools.sandbox import _restricted_box_options


client = authenticated_client()


def test_restricted_box_options_use_configured_image_and_keep_network_disabled(
    monkeypatch,
):
    image = "docker.io/example/patchproof-pytest:1"
    monkeypatch.setenv("BOXLITE_IMAGE", image)
    boxlite = SimpleNamespace(
        BoxOptions=lambda **options: options,
        NetworkSpec=lambda **options: options,
        OutboundNetworkSpec=lambda **options: options,
    )

    options = _restricted_box_options(boxlite)

    assert options["image"] == image
    assert options["network"]["outbound"]["mode"] == "disabled"


def test_sandbox_returns_clearly_labeled_mock(monkeypatch):
    monkeypatch.delenv("BOXLITE_API_KEY", raising=False)
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("test_app.py", "def test_example():\n    assert True\n")
    archive.seek(0)

    upload = client.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )
    assert upload.status_code == 200

    project_id = upload.json()["project_id"]
    response = client.post(f"/projects/{project_id}/sandbox-test")

    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "mock"
    assert body["status"] == "mock-not-real"
    assert body["exit_code"] is None
    assert "not executed" in body["stdout"]


def test_sandbox_rejects_missing_project():
    response = client.post("/projects/not-a-real-project/sandbox-test")

    assert response.status_code == 422
