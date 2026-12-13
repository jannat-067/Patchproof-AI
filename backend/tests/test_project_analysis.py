import io
import zipfile
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.agent.analyzer import AnalyzerError, GeminiAnalyzer
from backend.main import app


client = TestClient(app)


def test_analysis_returns_mock_when_no_gemini_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("app.py", "def add(a, b):\n    return a - b\n")
    archive.seek(0)

    upload = client.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )
    assert upload.status_code == 200

    project_id = upload.json()["project_id"]
    response = client.post(
        f"/projects/{project_id}/analyze",
        json={"traceback": "AssertionError: expected addition to return 3"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "mock"
    assert body["evidence"]
    assert body["patch"]["unified_diff"] == ""


def test_analysis_rejects_missing_project():
    response = client.post(
        "/projects/not-a-real-project/analyze",
        json={"traceback": "ZeroDivisionError"},
    )

    assert response.status_code == 422


def test_gemini_invalid_structured_output_is_rejected(monkeypatch):
    from google import genai

    class FakeModels:
        def generate_content(self, **kwargs):
            return SimpleNamespace(text='{"root_cause": ""}')

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "test-model")
    monkeypatch.setattr(
        genai,
        "Client",
        lambda api_key: SimpleNamespace(models=FakeModels()),
    )

    with pytest.raises(AnalyzerError, match="invalid structured output"):
        GeminiAnalyzer().analyze("traceback", "source")
