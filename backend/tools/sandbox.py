import os
import time
from abc import ABC, abstractmethod
from pathlib import Path

try:
    from ..models.sandbox import SandboxResult
except ImportError:
    from models.sandbox import SandboxResult


class SandboxError(RuntimeError):
    pass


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
            box = await runtime.create(
                boxlite.BoxOptions(
                    image="python:slim",
                    cpus=1,
                    memory_mib=512,
                    disk_size_gb=2,
                    network=boxlite.NetworkSpec(
                        outbound=boxlite.OutboundNetworkSpec(mode="disabled")
                    ),
                )
            )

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
                "-q",
                "/workspace",
                cwd="/workspace",
                timeout=timeout_seconds,
            )
            result = await execution.wait()
            duration_ms = int((time.monotonic() - started) * 1000)

            return SandboxResult(
                provider="boxlite-cloud",
                status="completed" if result.exit_code == 0 else "failed",
                stdout=getattr(result, "stdout", "") or "",
                stderr=getattr(result, "stderr", "") or "",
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


def get_sandbox_runner() -> SandboxRunner:
    if os.getenv("BOXLITE_API_KEY", "").strip():
        return BoxLiteCloudRunner()
    return MockSandboxRunner()
