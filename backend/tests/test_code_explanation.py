import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.models.explanation import CodeExplanation
from backend.routes import code as code_routes
from backend.tests.auth_helpers import authenticated_client
from backend.agent import explainer
from backend.config import GeminiSettings

client = authenticated_client()


def test_code_explanation_returns_line_numbered_result(monkeypatch):
    class StubCodeExplainer:
        def explain(self, code, language):
            assert language == "TypeScript"
            assert code == "const answer: number = 42;\nconsole.log(answer);"
            return CodeExplanation(
                summary="The code logs a numeric value.",
                lines=[
                    {
                        "line_number": 1,
                        "explanation": "Declares a number variable named answer.",
                    },
                    {
                        "line_number": 2,
                        "explanation": "Prints the value of answer.",
                    },
                ],
            )

    monkeypatch.setattr(
        code_routes, "GeminiCodeExplainer", lambda: StubCodeExplainer()
    )
    response = client.post(
        "/code/explain",
        json={
            "language": "TypeScript",
            "code": "const answer: number = 42;\nconsole.log(answer);",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["summary"] == "The code logs a numeric value."
    assert [line["line_number"] for line in body["lines"]] == [1, 2]


def test_code_explanation_requires_authentication():
    response = TestClient(app).post(
        "/code/explain",
        json={"language": "Go", "code": "package main"},
    )

    assert response.status_code == 401


def test_code_explanation_rejects_more_than_200_lines():
    response = client.post(
        "/code/explain",
        json={"language": "C#", "code": "\n".join(["// line"] * 201)},
    )

    assert response.status_code == 422


def test_gemini_explainer_validates_every_line(monkeypatch):
    from google import genai

    expected = {
        "summary": "The example prints a greeting.",
        "lines": [
            {"line_number": 1, "explanation": "Defines a message variable."},
            {"line_number": 2, "explanation": "Prints the message."},
        ],
    }

    class FakeModels:
        def generate_content(self, **kwargs):
            return SimpleNamespace(text=json.dumps(expected))

    monkeypatch.setattr(
        genai,
        "Client",
        lambda api_key: SimpleNamespace(models=FakeModels()),
    )
    monkeypatch.setattr(
        explainer,
        "_get_rate_limiter",
        lambda _limit: SimpleNamespace(acquire=lambda: None),
    )
    settings = GeminiSettings(
        api_key="test-key",
        model="test-model",
        fallback_models=(),
        rpm_limit=12,
        rate_limit_retries=0,
        rate_limit_backoff_seconds=0,
    )

    result = explainer.GeminiCodeExplainer(settings).explain(
        "message = 'hello'\nprint(message)",
        "Python",
    )

    assert result.summary == expected["summary"]
    assert [line.line_number for line in result.lines] == [1, 2]


def test_gemini_explainer_requires_a_configured_key():
    settings = GeminiSettings(
        api_key="",
        model="test-model",
        fallback_models=(),
        rpm_limit=12,
        rate_limit_retries=0,
        rate_limit_backoff_seconds=0,
    )

    with pytest.raises(explainer.CodeExplanationUnavailable):
        explainer.GeminiCodeExplainer(settings).explain("print('hello')", "Python")
