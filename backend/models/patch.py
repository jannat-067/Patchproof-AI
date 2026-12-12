from pydantic import BaseModel, Field

from .sandbox import SandboxResult


class PatchVerifyRequest(BaseModel):
    unified_diff: str = Field(min_length=1)


class PatchVerifyResponse(BaseModel):
    verification_id: str
    patch_applied: bool
    verified: bool
    baseline: SandboxResult
    patched: SandboxResult


class PatchDecisionRequest(BaseModel):
    verification_id: str = Field(min_length=1)


class PatchDecisionResponse(BaseModel):
    verification_id: str
    decision: str
    applied_to_project: bool
