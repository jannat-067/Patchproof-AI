import io
import json
import zipfile
from types import SimpleNamespace

import pytest

from backend import database
from backend.agent import analyzer
from backend.agent.analyzer import AnalyzerError, GeminiAnalyzer, MockAnalyzer
from backend.routes import analysis as analysis_routes
from backend.tests.auth_helpers import authenticate_client, authenticated_client


client = authenticated_client()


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


def test_analysis_history_persists_successful_result(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "history.db")
    monkeypatch.setattr(analysis_routes, "get_provider", lambda: MockAnalyzer())
    authenticate_client(client)

    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("app.py", "def add(a, b):\n    return a + b\n")
    archive.seek(0)
    upload = client.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )
    assert upload.status_code == 200
    project_id = upload.json()["project_id"]

    response = client.post(
        f"/projects/{project_id}/analyze",
        json={"traceback": "AssertionError: expected 3"},
    )

    assert response.status_code == 200
    history = client.get(f"/projects/{project_id}/analysis-history")

    assert history.status_code == 200
    entries = history.json()
    assert len(entries) == 1
    assert entries[0]["project_id"] == project_id
    assert entries[0]["traceback"] == "AssertionError: expected 3"
    assert entries[0]["result"]["provider"] == "mock"
    assert entries[0]["created_at"]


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


def test_gemini_retries_rate_limit_then_uses_fallback(monkeypatch):
    from google import genai
    from google.genai import errors

    calls = []
    delays = []
    result = {
        "root_cause": "The function subtracts instead of adding.",
        "evidence": [{"path": "app.py", "line": 2, "detail": "Wrong operator."}],
        "patch": {
            "unified_diff": "",
            "summary": "Correct the arithmetic operator.",
            "risks": [],
            "suggested_tests": ["Test addition."],
        },
    }

    class FakeModels:
        def generate_content(self, **kwargs):
            calls.append(kwargs["model"])
            if kwargs["model"] == "primary-model":
                raise errors.APIError(429, {"status": "RESOURCE_EXHAUSTED"})
            return SimpleNamespace(text=json.dumps(result))

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "primary-model")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "primary-model,fallback-model")
    monkeypatch.setenv("GEMINI_RPM_LIMIT", "12")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_RETRIES", "1")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_BACKOFF_SECONDS", "3")
    monkeypatch.setattr(
        genai,
        "Client",
        lambda api_key: SimpleNamespace(models=FakeModels()),
    )
    monkeypatch.setattr(
        analyzer,
        "_get_rate_limiter",
        lambda _limit: SimpleNamespace(acquire=lambda: None),
    )
    monkeypatch.setattr(analyzer.time, "sleep", delays.append)

    analyzed = GeminiAnalyzer().analyze("traceback", "source")

    assert calls == ["primary-model", "primary-model", "fallback-model"]
    assert delays == [3]
    assert analyzed.provider == "gemini"


def test_gemini_rate_limiter_waits_for_window(monkeypatch):
    from backend.agent.analyzer import GeminiRateLimiter

    now = [0.0]
    delays = []

    def sleep(seconds):
        delays.append(seconds)
        now[0] += seconds

    monkeypatch.setattr(analyzer.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(analyzer.time, "sleep", sleep)
    limiter = GeminiRateLimiter(rpm_limit=2)

    limiter.acquire()
    limiter.acquire()
    limiter.acquire()

    assert delays == [60]


def test_gemini_does_not_retry_or_fallback_on_auth_error(monkeypatch):
    from google import genai
    from google.genai import errors

    calls = []
    delays = []

    class FakeModels:
        def generate_content(self, **kwargs):
            calls.append(kwargs["model"])
            raise errors.APIError(403, {"status": "PERMISSION_DENIED"})

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "primary-model")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "fallback-model")
    monkeypatch.setenv("GEMINI_RPM_LIMIT", "12")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_RETRIES", "2")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_BACKOFF_SECONDS", "15")

    monkeypatch.setattr(
        genai,
        "Client",
        lambda api_key: SimpleNamespace(models=FakeModels()),
    )
    monkeypatch.setattr(
        analyzer,
        "_get_rate_limiter",
        lambda _limit: SimpleNamespace(acquire=lambda: None),
    )
    monkeypatch.setattr(analyzer.time, "sleep", delays.append)

    with pytest.raises(AnalyzerError, match="analysis failed"):
        GeminiAnalyzer().analyze("traceback", "source")

    assert calls == ["primary-model"]
    assert delays == []
