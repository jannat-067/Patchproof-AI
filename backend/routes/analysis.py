import tempfile
from pathlib import Path

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

try:
    from ..agent.analyzer import AnalyzerError
    from ..agent.orchestrator import build_source_context, get_provider
    from ..models.analysis import AnalysisResult
except ImportError:
    from agent.analyzer import AnalyzerError
    from agent.orchestrator import build_source_context, get_provider
    from models.analysis import AnalysisResult

router = APIRouter(prefix="/projects", tags=["analysis"])


class AnalysisRequest(BaseModel):
    traceback: str = Field(min_length=1)


@router.post("/{project_id}/analyze", response_model=AnalysisResult)
async def analyze_project(project_id: str, request: AnalysisRequest):
    project_root = (
        Path(tempfile.gettempdir())
        / "patchproof-ai"
        / project_id
        / "project"
    )
    if not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project was not found.")

    try:
        provider = get_provider()
        result = provider.analyze(
            traceback=request.traceback,
            source_context=build_source_context(project_root),
        )
        return result
    except AnalyzerError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
