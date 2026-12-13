from pydantic import BaseModel, Field


class Evidence(BaseModel):
    path: str = Field(min_length=1)
    line: int | None = Field(default=None, ge=1)
    detail: str = Field(min_length=1)


class ProposedPatch(BaseModel):
    unified_diff: str = ""
    summary: str = Field(min_length=1)
    risks: list[str]
    suggested_tests: list[str]


class AnalysisResult(BaseModel):
    root_cause: str = Field(min_length=1)
    evidence: list[Evidence]
    patch: ProposedPatch
    provider: str


class AnalysisHistoryEntry(BaseModel):
    id: str
    project_id: str
    traceback: str
    result: AnalysisResult
    created_at: str
