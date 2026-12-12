import os
import shutil
import stat
import tempfile
import uuid
import zipfile
from pathlib import Path, PurePosixPath

MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024
MAX_EXTRACTED_SIZE_BYTES = 200 * 1024 * 1024
MAX_FILE_COUNT = 500
EXCLUDED_DIRECTORY_NAMES = {
    ".git",
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
}


class UnsafeArchiveError(ValueError):
    pass


class ArchiveLimitError(ValueError):
    pass


def _is_within_directory(directory: Path, target: Path) -> bool:
    try:
        target.resolve().relative_to(directory.resolve())
        return True
    except ValueError:
        return False


def _is_excluded(relative_path: PurePosixPath) -> bool:
    return any(part in EXCLUDED_DIRECTORY_NAMES for part in relative_path.parts)


def inspect_and_extract(archive_path: Path, archive_name: str) -> dict:
    project_id = str(uuid.uuid4())
    project_root = Path(tempfile.gettempdir()) / "patchproof-ai" / project_id
    project_root.mkdir(parents=True, exist_ok=False)

    original_archive = project_root / "original.zip"
    shutil.copy2(archive_path, original_archive)

    extracted_root = project_root / "project"
    extracted_root.mkdir()

    try:
        with zipfile.ZipFile(original_archive, "r") as archive:
            entries = archive.infolist()
            if len(entries) > MAX_FILE_COUNT:
                raise ArchiveLimitError(
                    f"Archive contains more than {MAX_FILE_COUNT} entries."
                )

            extracted_size = 0
            accepted_count = 0

            for entry in entries:
                posix_path = PurePosixPath(entry.filename)
                if not posix_path.parts or posix_path.is_absolute():
                    raise UnsafeArchiveError("Archive contains an unsafe absolute path.")
                if ".." in posix_path.parts:
                    raise UnsafeArchiveError("Archive contains path traversal.")
                if _is_excluded(posix_path):
                    continue

                mode = entry.external_attr >> 16
                if stat.S_ISLNK(mode):
                    raise UnsafeArchiveError("Archive contains a symbolic link.")
                if stat.S_ISCHR(mode) or stat.S_ISBLK(mode) or stat.S_ISFIFO(mode):
                    raise UnsafeArchiveError("Archive contains a special file.")

                destination = extracted_root.joinpath(*posix_path.parts)
                if not _is_within_directory(extracted_root, destination):
                    raise UnsafeArchiveError("Archive contains a path traversal.")

                if entry.is_dir():
                    destination.mkdir(parents=True, exist_ok=True)
                    continue

                if entry.file_size > MAX_EXTRACTED_SIZE_BYTES:
                    raise ArchiveLimitError("A file exceeds the extraction size limit.")
                extracted_size += entry.file_size
                if extracted_size > MAX_EXTRACTED_SIZE_BYTES:
                    raise ArchiveLimitError(
                        f"Extracted size exceeds {MAX_EXTRACTED_SIZE_BYTES} bytes."
                    )

                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry, "r") as source, destination.open("wb") as target:
                    shutil.copyfileobj(source, target)
                accepted_count += 1
    except (zipfile.BadZipFile, zipfile.LargeZipFile) as exc:
        shutil.rmtree(project_root, ignore_errors=True)
        raise UnsafeArchiveError("The uploaded file is not a valid ZIP archive.") from exc
    except (UnsafeArchiveError, ArchiveLimitError):
        shutil.rmtree(project_root, ignore_errors=True)
        raise

    python_files = []
    test_files = []
    test_config_files = []
    test_config_names = {
        "pytest.ini",
        "pyproject.toml",
        "tox.ini",
        "setup.cfg",
    }

    for path in sorted(extracted_root.rglob("*")):
        if not path.is_file():
            continue
        relative_path = path.relative_to(extracted_root).as_posix()
        size = path.stat().st_size

        if path.suffix.lower() == ".py":
            item = {
                "path": relative_path,
                "size_bytes": size,
                "language": "python",
            }
            python_files.append(item)
            if "test" in path.name.lower() or "/test/" in f"/{relative_path.lower()}":
                test_files.append(item)

        if path.name.lower() in test_config_names:
            test_config_files.append(
                {
                    "path": relative_path,
                    "size_bytes": size,
                    "language": "text",
                }
            )

    return {
        "project_id": project_id,
        "archive_name": archive_name,
        "file_count": accepted_count,
        "extracted_size_bytes": extracted_size,
        "python_files": python_files,
        "test_files": test_files,
        "test_config_files": test_config_files,
    }
