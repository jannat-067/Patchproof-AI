from pydantic import BaseModel, Field


class LineExplanation(BaseModel):
    line_number: int = Field(ge=1)
    explanation: str = Field(min_length=1, max_length=2000)


class CodeExplanation(BaseModel):
    summary: str = Field(min_length=1, max_length=2000)
    lines: list[LineExplanation]
