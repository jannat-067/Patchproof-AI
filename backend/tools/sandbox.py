import asyncio
import os
import tempfile
import time
from abc import ABC, abstractmethod
from pathlib import Path

try:
    from ..models.sandbox import SandboxResult
except ImportError:
    from models.sandbox import SandboxResult


class SandboxError(RuntimeError):
    pass


class CodeExecutionUnavailable(SandboxError):
    pass


MAX_CODE_OUTPUT_CHARS = 16000
CODE_TIMEOUT_SECONDS = 10


async def _read_output_stream(stream) -> str:
    output = []
    output_length = 0
    truncated = False

    async for chunk in stream:
        text = chunk.decode("utf-8", errors="replace") if isinstance(chunk, bytes) else str(chunk)
        remaining = MAX_CODE_OUTPUT_CHARS - output_length
        if remaining > 0:
            output.append(text[:remaining])
            output_length += min(len(text), remaining)
        if len(text) > remaining:
            truncated = True

    result = "".join(output)
    if truncated:
        result += "\n[output truncated]"
    return result


async def _wait_for_execution(execution):
    stdout_task = asyncio.create_task(_read_output_stream(execution.stdout()))
    stderr_task = asyncio.create_task(_read_output_stream(execution.stderr()))
    try:
        result, stdout, stderr = await asyncio.gather(
            execution.wait(),
            stdout_task,
            stderr_task,
        )
        return result, stdout, stderr
    finally:
        for task in (stdout_task, stderr_task):
            if not task.done():
                task.cancel()
        await asyncio.gather(stdout_task, stderr_task, return_exceptions=True)


def _restricted_box_options(boxlite):
    return boxlite.BoxOptions(
        image=os.getenv("BOXLITE_IMAGE", "python:slim"),
        cpus=1,
        memory_mib=512,
        disk_size_gb=2,
        network=boxlite.NetworkSpec(
            outbound=boxlite.OutboundNetworkSpec(mode="disabled")
        ),
    )


class SandboxRunner(ABC):
    @abstractmethod
    async def run_tests(self, project_root: Path, timeout_seconds: int = 120) -> SandboxResult:
        raise NotImplementedError


class MockSandboxRunner(SandboxRunner):
    async def run_tests(self, project_root: Path, timeout_seconds: int = 120) -> SandboxResult:
        del timeout_seconds
        return SandboxResult(
            provider="mock",
            status="mock-not-real",
            stdout="Mock sandbox: pytest was not executed.\n",
            stderr="",
            exit_code=None,
            duration_ms=0,
            timed_out=False,
        )

    async def run_code(self, code: str) -> SandboxResult:
        del code
        raise CodeExecutionUnavailable(
            "Python execution requires a configured BoxLite Cloud runner."
        )


class BoxLiteCloudRunner(SandboxRunner):
    async def run_tests(self, project_root: Path, timeout_seconds: int = 120) -> SandboxResult:
        if not os.getenv("BOXLITE_API_KEY", "").strip():
            raise SandboxError("BOXLITE_API_KEY is not configured.")

        try:
            import boxlite
        except ImportError as exc:
            raise SandboxError("The boxlite SDK is not installed.") from exc

        started = time.monotonic()
        runtime = None
        box = None

        try:
            rest_options = boxlite.BoxliteRestOptions.from_env()
            runtime = boxlite.Boxlite.rest(rest_options)
            box = await runtime.create(_restricted_box_options(boxlite))

            await box.copy_in(
                str(project_root),
                "/workspace",
                boxlite.CopyOptions(
                    recursive=True,
                    overwrite=True,
                    follow_symlinks=False,
                ),
            )
            execution = await box.exec(
                "pytest",
                ["-q", "/workspace"],
                cwd="/workspace",
                timeout_secs=timeout_seconds,
            )
            result, stdout, stderr = await _wait_for_execution(execution)
            duration_ms = int((time.monotonic() - started) * 1000)

            return SandboxResult(
                provider="boxlite-cloud",
                status="completed" if result.exit_code == 0 else "failed",
                stdout=stdout,
                stderr=stderr,
                exit_code=result.exit_code,
                duration_ms=duration_ms,
                timed_out=False,
            )
        except TimeoutError:
            duration_ms = int((time.monotonic() - started) * 1000)
            return SandboxResult(
                provider="boxlite-cloud",
                status="timed-out",
                stdout="",
                stderr=f"Verification exceeded {timeout_seconds} seconds.",
                exit_code=None,
                duration_ms=duration_ms,
                timed_out=True,
            )
        except Exception as exc:
            raise SandboxError(f"BoxLite verification failed: {exc}") from exc
        finally:
            if runtime is not None:
                try:
                    if box is not None:
                        await runtime.remove(box.id, force=True)
                    await runtime.shutdown()
                except Exception:
                    pass

    async def run_code(self, code: str) -> SandboxResult:
        if not os.getenv("BOXLITE_API_KEY", "").strip():
            raise CodeExecutionUnavailable(
                "Python execution requires a configured BoxLite Cloud runner."
            )

        try:
            import boxlite
        except ImportError as exc:
            raise CodeExecutionUnavailable(
                "The boxlite SDK is not installed."
            ) from exc

        started = time.monotonic()
        runtime = None
        box = None
        try:
            rest_options = boxlite.BoxliteRestOptions.from_env()
            runtime = boxlite.Boxlite.rest(rest_options)
            box = await runtime.create(_restricted_box_options(boxlite))

            with tempfile.TemporaryDirectory(prefix="patchproof-run-") as workdir:
                Path(workdir, "main.py").write_text(code, encoding="utf-8")
                await box.copy_in(
                    workdir,
                    "/workspace",
                    boxlite.CopyOptions(
                        recursive=True,
                        overwrite=True,
                        follow_symlinks=False,
                    ),
                )
                execution = await box.exec(
                    "python",
                    ["-I", "-S", "/workspace/main.py"],
                    cwd="/workspace",
                    timeout_secs=CODE_TIMEOUT_SECONDS,
                )
                result, stdout, stderr = await _wait_for_execution(execution)

            return SandboxResult(
                provider="boxlite-cloud",
                status="completed" if result.exit_code == 0 else "failed",
                stdout=stdout,
                stderr=stderr,
                exit_code=result.exit_code,
                duration_ms=int((time.monotonic() - started) * 1000),
                timed_out=False,
            )
        except TimeoutError:
            return SandboxResult(
                provider="boxlite-cloud",
                status="timed-out",
                stdout="",
                stderr=f"Execution exceeded {CODE_TIMEOUT_SECONDS} seconds.",
                exit_code=None,
                duration_ms=int((time.monotonic() - started) * 1000),
                timed_out=True,
            )
        except Exception as exc:
            raise SandboxError(f"BoxLite code execution failed: {exc}") from exc
        finally:
            if runtime is not None:
                try:
                    if box is not None:
                        await runtime.remove(box.id, force=True)
                    await runtime.shutdown()
                except Exception as exc:
                    raise SandboxError(
                        f"BoxLite execution cleanup failed: {exc}"
                    ) from exc


def get_sandbox_runner() -> SandboxRunner:
    if os.getenv("BOXLITE_API_KEY", "").strip():
        return BoxLiteCloudRunner()
    return MockSandboxRunner()
