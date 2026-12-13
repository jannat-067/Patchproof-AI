import shutil
import uuid
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

try:
    from ..auth import CurrentUser, get_current_user, require_project_owner
    from ..database import get_connection, initialize_database
    from ..models.patch import (
        PatchDecisionRequest,
        PatchDecisionResponse,
        PatchVerifyRequest,
        PatchVerifyResponse,
    )
    from ..tools.patcher import PatchValidationError, apply_unified_diff
    from ..tools.project_storage import project_root_for
    from ..tools.sandbox import SandboxError, get_sandbox_runner
except ImportError:
    from auth import CurrentUser, get_current_user, require_project_owner
    from database import get_connection, initialize_database
    from models.patch import (
        PatchDecisionRequest,
        PatchDecisionResponse,
        PatchVerifyRequest,
        PatchVerifyResponse,
    )
    from tools.patcher import PatchValidationError, apply_unified_diff
    from tools.project_storage import project_root_for
    from tools.sandbox import SandboxError, get_sandbox_runner

router = APIRouter(prefix="/projects", tags=["patches"])


@router.post("/{project_id}/verify-patch", response_model=PatchVerifyResponse)
async def verify_patch(
    project_id: UUID,
    request: PatchVerifyRequest,
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    project_root = project_root_for(project_id)
    if not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project was not found.")

    initialize_database()
    patched_root = None
    try:
        patched_root = apply_unified_diff(project_root, request.unified_diff)
        runner = get_sandbox_runner()
        baseline = await runner.run_tests(project_root)
        patched = await runner.run_tests(patched_root)
    except PatchValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except SandboxError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        if patched_root is not None:
            shutil.rmtree(patched_root.parent, ignore_errors=True)

    verified = (
        baseline.provider == "boxlite-cloud"
        and patched.provider == "boxlite-cloud"
        and not baseline.timed_out
        and not patched.timed_out
        and baseline.exit_code is not None
        and patched.exit_code == 0
    )

    verification_id = str(uuid.uuid4())
    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO patch_verifications (
                id, project_id, unified_diff, verified,
                baseline_json, patched_json, patched_project_path
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                verification_id,
                str(project_id),
                request.unified_diff,
                int(verified),
                baseline.model_dump_json(),
                patched.model_dump_json(),
                None,
            ),
        )

    return PatchVerifyResponse(
        verification_id=verification_id,
        patch_applied=True,
        verified=verified,
        baseline=baseline,
        patched=patched,
    )


@router.post("/{project_id}/approve-patch", response_model=PatchDecisionResponse)
async def approve_patch(
    project_id: UUID,
    request: PatchDecisionRequest,
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    initialize_database()
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM patch_verifications WHERE id = ? AND project_id = ?",
            (request.verification_id, str(project_id)),
        ).fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Verification was not found.")
        if row["decision"] != "pending":
            raise HTTPException(status_code=409, detail="A decision already exists.")
        if not row["verified"]:
            raise HTTPException(
                status_code=409,
                detail="Only real, successful verification can be approved.",
            )

        project_root = project_root_for(project_id)
        if not project_root.is_dir():
            raise HTTPException(status_code=404, detail="Project was not found.")

        try:
            approved_root = apply_unified_diff(project_root, row["unified_diff"])
            shutil.copytree(approved_root, project_root, dirs_exist_ok=True)
            shutil.rmtree(approved_root.parent, ignore_errors=True)
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail="The approved patch could not be applied.",
            ) from exc

        connection.execute(
            """
            UPDATE patch_verifications
            SET decision = 'approved', decided_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (request.verification_id,),
        )

    if row["patched_project_path"]:
        shutil.rmtree(Path(row["patched_project_path"]).parent, ignore_errors=True)

    return PatchDecisionResponse(
        verification_id=request.verification_id,
        decision="approved",
        applied_to_project=True,
    )


@router.post("/{project_id}/reject-patch", response_model=PatchDecisionResponse)
async def reject_patch(
    project_id: UUID,
    request: PatchDecisionRequest,
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    initialize_database()
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM patch_verifications WHERE id = ? AND project_id = ?",
            (request.verification_id, str(project_id)),
        ).fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Verification was not found.")
        if row["decision"] != "pending":
            raise HTTPException(status_code=409, detail="A decision already exists.")

        connection.execute(
            """
            UPDATE patch_verifications
            SET decision = 'rejected', decided_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (request.verification_id,),
        )

    if row["patched_project_path"]:
        shutil.rmtree(Path(row["patched_project_path"]).parent, ignore_errors=True)

    return PatchDecisionResponse(
        verification_id=request.verification_id,
        decision="rejected",
        applied_to_project=False,
    )
