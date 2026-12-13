from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

try:
    from ..auth import CurrentUser, get_current_user, require_project_owner
    from ..models.sandbox import SandboxResult
    from ..tools.sandbox import SandboxError, get_sandbox_runner
    from ..tools.project_storage import project_root_for
except ImportError:
    from auth import CurrentUser, get_current_user, require_project_owner
    from models.sandbox import SandboxResult
    from tools.sandbox import SandboxError, get_sandbox_runner
    from tools.project_storage import project_root_for

router = APIRouter(prefix="/projects", tags=["sandbox"])


@router.post("/{project_id}/sandbox-test", response_model=SandboxResult)
async def run_sandbox_test(
    project_id: UUID,
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    project_root = project_root_for(project_id)
    if not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project was not found.")

    try:
        result = await get_sandbox_runner().run_tests(project_root)
        return result
    except SandboxError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
