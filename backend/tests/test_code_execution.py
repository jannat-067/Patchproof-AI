import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient

from backend.main import app
from backend.models.sandbox import SandboxResult
from backend.tests.auth_helpers import authenticated_client
from backend.tools import sandbox


client = authenticated_client()


def test_code_run_returns_python_sandbox_result(monkeypatch):
    class StubRunner:
        async def run_code(self, code):
            assert code == "print('hello')"
            return SandboxResult(
                provider="boxlite-cloud",
                status="completed",
                stdout="hello\n",
                exit_code=0,
                duration_ms=25,
            )

    monkeypatch.setattr(
        "backend.routes.code.get_sandbox_runner",
        lambda: StubRunner(),
    )

    response = client.post(
        "/code/run",
        json={"language": "Python", "code": "print('hello')"},
    )

    assert response.status_code == 200
    assert response.json()["stdout"] == "hello\n"
    assert response.json()["exit_code"] == 0


def test_code_run_requires_authentication():
    response = TestClient(app).post(
        "/code/run",
        json={"language": "Python", "code": "print('hello')"},
    )

    assert response.status_code == 401


def test_code_run_rejects_languages_without_a_runner():
    response = client.post(
        "/code/run",
        json={"language": "Go", "code": "package main"},
    )

    assert response.status_code == 422
    assert "Python only" in response.json()["detail"][0]["msg"]


def test_code_run_reports_missing_boxlite_configuration(monkeypatch):
    monkeypatch.delenv("BOXLITE_API_KEY", raising=False)

    response = client.post(
        "/code/run",
        json={"language": "Python", "code": "print('hello')"},
    )

    assert response.status_code == 503
    assert "configured BoxLite" in response.json()["detail"]


def test_boxlite_runner_uses_restricted_python_container(monkeypatch):
    captured = {}

    class FakeExecution:
        async def wait(self):
            return SimpleNamespace(exit_code=0)

        async def stdout(self):
            yield "hello\n"

        async def stderr(self):
            yield "warning\n"

    class FakeBox:
        id = "temporary-box"

        async def copy_in(self, source, destination, options):
            captured["source"] = Path(source, "main.py").read_text(encoding="utf-8")
            captured["destination"] = destination

        async def exec(self, *args, **kwargs):
            captured["command"] = args
            captured["exec_options"] = kwargs
            return FakeExecution()

    class FakeRuntime:
        async def create(self, options):
            captured["box_options"] = options
            return FakeBox()

        async def remove(self, box_id, force):
            captured["removed"] = (box_id, force)

        async def shutdown(self):
            captured["shutdown"] = True

    class FakeBoxOptions:
        def __init__(self, **options):
            self.__dict__.update(options)

    fake_boxlite = SimpleNamespace(
        BoxliteRestOptions=SimpleNamespace(
            from_env=lambda: SimpleNamespace(),
        ),
        Boxlite=SimpleNamespace(rest=lambda _options: FakeRuntime()),
        BoxOptions=FakeBoxOptions,
        NetworkSpec=lambda **options: SimpleNamespace(**options),
        OutboundNetworkSpec=lambda **options: SimpleNamespace(**options),
        CopyOptions=lambda **options: SimpleNamespace(**options),
    )
    monkeypatch.setitem(sys.modules, "boxlite", fake_boxlite)
    monkeypatch.setenv("BOXLITE_API_KEY", "test-key")

    result = asyncio.run(sandbox.BoxLiteCloudRunner().run_code("print('hello')"))

    assert result.stdout == "hello\n"
    assert result.stderr == "warning\n"
    assert captured["source"] == "print('hello')"
    assert captured["destination"] == "/workspace"
    assert captured["command"] == ("python", ["-I", "-S", "/workspace/main.py"])
    assert captured["exec_options"]["timeout_secs"] == 10
    options = captured["box_options"]
    assert options.cpus == 1
    assert options.memory_mib == 512
    assert options.network.outbound.mode == "disabled"
    assert captured["removed"] == ("temporary-box", True)
    assert captured["shutdown"] is True
