from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

try:
    from ..agent.analyzer import AnalyzerError
    from ..agent.orchestrator import build_source_context, get_provider
    from ..models.analysis import AnalysisResult
    from ..tools.project_storage import project_root_for
except ImportError:
    from agent.analyzer import AnalyzerError
    from agent.orchestrator import build_source_context, get_provider
    from models.analysis import AnalysisResult
    from tools.project_storage import project_root_for

router = APIRouter(prefix="/projects", tags=["analysis"])


class AnalysisRequest(BaseModel):
    traceback: str = Field(min_length=1)


@router.post("/{project_id}/analyze", response_model=AnalysisResult)
async def analyze_project(project_id: UUID, request: AnalysisRequest):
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
        return result
    except AnalyzerError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
