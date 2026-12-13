import io
import stat
import zipfile

from fastapi.testclient import TestClient

from backend.main import app
from backend.tools import project_inspector
from backend.routes import projects as project_routes


client = TestClient(app)


def make_zip(files: dict[str, str]) -> io.BytesIO:
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        for name, content in files.items():
            output.writestr(name, content)
    archive.seek(0)
    return archive


def test_upload_inspects_python_project():
    archive = make_zip(
        {
            "app.py": "def divide(a, b):\n    return a / b\n",
            "test_app.py": "def test_divide():\n    assert True\n",
            "pyproject.toml": "[tool.pytest.ini_options]\n",
        }
    )

    response = client.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["archive_name"] == "project.zip"
    assert body["file_count"] == 3
    assert len(body["python_files"]) == 2
    assert len(body["test_files"]) == 1
    assert len(body["test_config_files"]) == 1


def test_upload_rejects_path_traversal():
    archive = make_zip({"../secret.py": "print('unsafe')\n"})

    response = client.post(
        "/projects/upload",
        files={"file": ("malicious.zip", archive, "application/zip")},
    )

    assert response.status_code == 400
    assert "traversal" in response.json()["detail"].lower()


def test_upload_rejects_non_zip_extension():
    response = client.post(
        "/projects/upload",
        files={"file": ("project.txt", b"not a zip", "text/plain")},
    )

    assert response.status_code == 400
    assert "ZIP" in response.json()["detail"]


def test_upload_rejects_symbolic_links():
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        entry = zipfile.ZipInfo("link.py")
        entry.create_system = 3
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
        output.writestr(entry, "../outside.py")
    archive.seek(0)

    response = client.post(
        "/projects/upload",
        files={"file": ("symlink.zip", archive, "application/zip")},
    )

    assert response.status_code == 400
    assert "symbolic link" in response.json()["detail"].lower()


def test_upload_rejects_invalid_zip():
    response = client.post(
        "/projects/upload",
        files={"file": ("broken.zip", b"not a zip archive", "application/zip")},
    )

    assert response.status_code == 400


def test_upload_enforces_upload_and_archive_limits(monkeypatch):
    monkeypatch.setattr(project_routes, "MAX_UPLOAD_SIZE_BYTES", 8)
    oversized_upload = client.post(
        "/projects/upload",
        files={"file": ("large.zip", b"x" * 9, "application/zip")},
    )
    assert oversized_upload.status_code == 413

    monkeypatch.setattr(project_routes, "MAX_UPLOAD_SIZE_BYTES", 1024)
    monkeypatch.setattr(project_inspector, "MAX_FILE_COUNT", 1)
    archive = make_zip({"one.py": "pass\n", "two.py": "pass\n"})
    too_many_files = client.post(
        "/projects/upload",
        files={"file": ("many.zip", archive, "application/zip")},
    )
    assert too_many_files.status_code == 413

    monkeypatch.setattr(project_inspector, "MAX_FILE_COUNT", 500)
    monkeypatch.setattr(project_inspector, "MAX_EXTRACTED_SIZE_BYTES", 4)
    too_large_extraction = client.post(
        "/projects/upload",
        files={
            "file": (
                "expanded.zip",
                make_zip({"app.py": "12345"}),
                "application/zip",
            )
        },
    )
    assert too_large_extraction.status_code == 413
