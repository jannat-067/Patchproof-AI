import tempfile
from pathlib import Path
from uuid import UUID


def project_root_for(project_id: UUID) -> Path:
    return (
        Path(tempfile.gettempdir())
        / "patchproof-ai"
        / str(project_id)
        / "project"
    )
