from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator, model_validator

try:
    from ..agent.explainer import (
        MAX_EXPLANATION_LINES,
        CodeExplanationError,
        CodeExplanationUnavailable,
        GeminiCodeExplainer,
    )
    from ..auth import CurrentUser, get_current_user
    from ..models.explanation import CodeExplanation
    from ..models.sandbox import SandboxResult
    from ..tools.sandbox import (
        CodeExecutionUnavailable,
        SandboxError,
        get_sandbox_runner,
    )
except ImportError:
    from agent.explainer import (
        MAX_EXPLANATION_LINES,
        CodeExplanationError,
        CodeExplanationUnavailable,
        GeminiCodeExplainer,
    )
    from auth import CurrentUser, get_current_user
    from models.explanation import CodeExplanation
    from models.sandbox import SandboxResult
    from tools.sandbox import CodeExecutionUnavailable, SandboxError, get_sandbox_runner

router = APIRouter(prefix="/code", tags=["code editor"])


class CodeExplanationRequest(BaseModel):
    code: str = Field(min_length=1, max_length=20000)
    language: str = Field(min_length=1, max_length=60)

    @field_validator("code")
    @classmethod
    def require_source_code(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Enter code to explain.")
        return value

    @field_validator("language")
    @classmethod
    def normalize_language(cls, value: str) -> str:
        value = value.strip()
        if not value or "\n" in value or "\r" in value:
            raise ValueError("Choose a valid language.")
        return value

    @model_validator(mode="after")
    def limit_source_lines(self):
        line_count = len(
            self.code.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        )
        if line_count > MAX_EXPLANATION_LINES:
            raise ValueError(
                f"Code must contain no more than {MAX_EXPLANATION_LINES} lines."
            )
        return self


class CodeExecutionRequest(BaseModel):
    code: str = Field(min_length=1, max_length=20000)
    language: str = Field(min_length=1, max_length=60)

    @field_validator("code")
    @classmethod
    def require_source_code(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Enter code to run.")
        return value

    @field_validator("language")
    @classmethod
    def require_python(cls, value: str) -> str:
        if value.strip().casefold() != "python":
            raise ValueError("Execution is currently supported for Python only.")
        return "Python"

    @model_validator(mode="after")
    def limit_source_lines(self):
        line_count = len(
            self.code.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        )
        if line_count > MAX_EXPLANATION_LINES:
            raise ValueError(
                f"Code must contain no more than {MAX_EXPLANATION_LINES} lines."
            )
        return self


@router.post("/explain", response_model=CodeExplanation)
async def explain_code(
    request: CodeExplanationRequest,
    _user: CurrentUser = Depends(get_current_user),
) -> CodeExplanation:
    try:
        return await run_in_threadpool(
            GeminiCodeExplainer().explain,
            request.code,
            request.language,
        )
    except CodeExplanationUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except CodeExplanationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.post("/run", response_model=SandboxResult)
async def run_code(
    request: CodeExecutionRequest,
    _user: CurrentUser = Depends(get_current_user),
) -> SandboxResult:
    try:
        return await get_sandbox_runner().run_code(request.code)
    except CodeExecutionUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except SandboxError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
