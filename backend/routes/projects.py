import shutil
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

try:
    from ..auth import CurrentUser, get_current_user
    from ..database import get_connection, initialize_database
    from ..models.project import ProjectInspection
    from ..tools.project_inspector import (
        MAX_UPLOAD_SIZE_BYTES,
        ArchiveLimitError,
        UnsafeArchiveError,
        inspect_and_extract,
    )
except ImportError:
    from auth import CurrentUser, get_current_user
    from database import get_connection, initialize_database
    from models.project import ProjectInspection
    from tools.project_inspector import (
        MAX_UPLOAD_SIZE_BYTES,
        ArchiveLimitError,
        UnsafeArchiveError,
        inspect_and_extract,
    )

router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("/upload", response_model=ProjectInspection)
async def upload_project(
    file: UploadFile,
    user: CurrentUser = Depends(get_current_user),
):
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only ZIP archives are accepted.",
        )

    upload_directory = Path(tempfile.mkdtemp(prefix="patchproof-upload-"))
    upload_path = upload_directory / "upload.zip"

    try:
        size = 0
        with upload_path.open("wb") as target:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD_SIZE_BYTES:
                    raise ArchiveLimitError(
                        f"Upload exceeds {MAX_UPLOAD_SIZE_BYTES} bytes."
                    )
                target.write(chunk)

        inspection = inspect_and_extract(upload_path, file.filename)
        initialize_database()
        with get_connection() as connection:
            connection.execute(
                "INSERT INTO user_projects (project_id, user_id) VALUES (?, ?)",
                (inspection["project_id"], user.id),
            )
        return ProjectInspection.model_validate(inspection)
    except ArchiveLimitError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except UnsafeArchiveError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(upload_directory, ignore_errors=True)
