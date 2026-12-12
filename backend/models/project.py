from pydantic import BaseModel, Field


class ProjectFile(BaseModel):
    path: str
    size_bytes: int = Field(ge=0)
    language: str


class ProjectInspection(BaseModel):
    project_id: str
    archive_name: str
    file_count: int = Field(ge=0)
    extracted_size_bytes: int = Field(ge=0)
    python_files: list[ProjectFile]
    test_files: list[ProjectFile]
    test_config_files: list[ProjectFile]
