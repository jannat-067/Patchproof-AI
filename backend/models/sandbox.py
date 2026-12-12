from pydantic import BaseModel, Field


class SandboxResult(BaseModel):
    provider: str
    status: str
    stdout: str = ""
    stderr: str = ""
    exit_code: int | None = None
    duration_ms: int = Field(ge=0)
    timed_out: bool = False
