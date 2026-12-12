import io
import zipfile

from fastapi.testclient import TestClient

from backend.main import app


client = TestClient(app)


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

    assert response.status_code == 404
