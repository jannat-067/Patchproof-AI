import tempfile
from pathlib import Path

from fastapi import APIRouter, HTTPException

try:
    from ..models.sandbox import SandboxResult
    from ..tools.sandbox import SandboxError, get_sandbox_runner
except ImportError:
    from models.sandbox import SandboxResult
    from tools.sandbox import SandboxError, get_sandbox_runner

router = APIRouter(prefix="/projects", tags=["sandbox"])


@router.post("/{project_id}/sandbox-test", response_model=SandboxResult)
async def run_sandbox_test(project_id: str):
    project_root = (
        Path(tempfile.gettempdir())
        / "patchproof-ai"
        / project_id
        / "project"
    )
    if not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project was not found.")

    try:
        result = await get_sandbox_runner().run_tests(project_root)
        return result
    except SandboxError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
