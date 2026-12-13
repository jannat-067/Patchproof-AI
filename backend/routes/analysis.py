import uuid
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

try:
    from ..auth import CurrentUser, get_current_user, require_project_owner
    from ..agent.analyzer import AnalyzerError
    from ..agent.orchestrator import build_source_context, get_provider
    from ..database import format_timestamp, get_connection, initialize_database
    from ..models.analysis import AnalysisHistoryEntry, AnalysisResult
    from ..tools.project_storage import project_root_for
except ImportError:
    from auth import CurrentUser, get_current_user, require_project_owner
    from agent.analyzer import AnalyzerError
    from agent.orchestrator import build_source_context, get_provider
    from database import format_timestamp, get_connection, initialize_database
    from models.analysis import AnalysisHistoryEntry, AnalysisResult
    from tools.project_storage import project_root_for

router = APIRouter(prefix="/projects", tags=["analysis"])


class AnalysisRequest(BaseModel):
    traceback: str = Field(min_length=1)


@router.post("/{project_id}/analyze", response_model=AnalysisResult)
async def analyze_project(
    project_id: UUID,
    request: AnalysisRequest,
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    project_root = project_root_for(project_id)
    if not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project was not found.")

    try:
        provider = get_provider()
        result = await run_in_threadpool(
            provider.analyze,
            traceback=request.traceback,
            source_context=build_source_context(project_root),
        )
        initialize_database()
        with get_connection() as connection:
            connection.execute(
                """
                INSERT INTO analysis_history (id, project_id, traceback, result_json)
                VALUES (?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    str(project_id),
                    request.traceback[:10000],
                    result.model_dump_json(),
                ),
            )
        return result
    except AnalyzerError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.get(
    "/{project_id}/analysis-history",
    response_model=list[AnalysisHistoryEntry],
)
async def get_analysis_history(
    project_id: UUID,
    limit: int = Query(default=50, ge=1, le=100),
    user: CurrentUser = Depends(get_current_user),
):
    require_project_owner(project_id, user)
    initialize_database()
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, project_id, traceback, result_json, created_at
            FROM analysis_history
            WHERE project_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (str(project_id), limit),
        ).fetchall()

    return [
        AnalysisHistoryEntry(
            id=row["id"],
            project_id=row["project_id"],
            traceback=row["traceback"],
            result=AnalysisResult.model_validate_json(row["result_json"]),
            created_at=format_timestamp(row["created_at"]),
        )
        for row in rows
    ]
