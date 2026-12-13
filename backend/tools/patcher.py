import re
import shutil
import uuid
from pathlib import Path, PurePosixPath

HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")
ALLOWED_EXTENSIONS = {".py", ".toml", ".ini", ".cfg"}
ALLOWED_FILES = {"pytest.ini"}


class PatchValidationError(ValueError):
    pass


def _clean_diff_path(raw_path: str) -> str:
    path = raw_path.strip()
    if "\\" in path or re.match(r"^[A-Za-z]:", path):
        raise PatchValidationError("Patch contains an unsafe file path.")
    if path.startswith("b/") or path.startswith("a/"):
        path = path[2:]
    pure = PurePosixPath(path)
    if not pure.parts or pure.is_absolute() or ".." in pure.parts:
        raise PatchValidationError("Patch contains an unsafe file path.")
    if pure.suffix.lower() not in ALLOWED_EXTENSIONS and pure.name not in ALLOWED_FILES:
        raise PatchValidationError(
            f"Patch targets a disallowed file: {pure.as_posix()}"
        )
    return pure.as_posix()


def _resolve_patch_target(project_root: Path, relative_path: str) -> Path:
    root = project_root.resolve()
    target = root.joinpath(*PurePosixPath(relative_path).parts).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise PatchValidationError("Patch target escapes the project directory.") from exc
    return target


def _normalize_hunk_counts(unified_diff: str) -> str:
    lines = unified_diff.splitlines()
    index = 0

    while index < len(lines):
        match = HUNK_HEADER.match(lines[index])
        if not match:
            index += 1
            continue

        hunk_end = index + 1
        while hunk_end < len(lines):
            line = lines[hunk_end]
            if line.startswith("@@") or line.startswith("--- ") or line.startswith("+++ "):
                break
            hunk_end += 1

        hunk_lines = lines[index + 1:hunk_end]
        old_count = sum(1 for line in hunk_lines if line and line[0] in {" ", "-"})
        new_count = sum(1 for line in hunk_lines if line and line[0] in {" ", "+"})
        lines[index] = (
            f"@@ -{match.group(1)},{old_count} +{match.group(3)},{new_count} @@"
            f"{lines[index][match.end():]}"
        )
        index = hunk_end

    return "\n".join(lines)


def validate_unified_diff(unified_diff: str) -> dict[str, str]:
    if "\x00" in unified_diff:
        raise PatchValidationError("Patch contains a null byte.")

    lines = unified_diff.splitlines()
    changes: dict[str, str] = {}
    index = 0

    while index < len(lines):
        while index < len(lines) and not lines[index].startswith("--- "):
            index += 1
        if index >= len(lines):
            break
        if index + 1 >= len(lines) or not lines[index + 1].startswith("+++ "):
            raise PatchValidationError("Invalid unified-diff file headers.")

        old_path = _clean_diff_path(lines[index][4:].split("\t", 1)[0])
        new_path = _clean_diff_path(lines[index + 1][4:].split("\t", 1)[0])
        if old_path != new_path:
            raise PatchValidationError("Renames and file additions are not allowed.")

        index += 2
        hunks: list[tuple[int, int, int, int, list[str]]] = []
        while index < len(lines):
            if lines[index].startswith("--- ") or lines[index].startswith("+++ "):
                break
            match = HUNK_HEADER.match(lines[index])
            if not match:
                if lines[index].startswith("\\ No newline at end of file"):
                    index += 1
                    continue
                if lines[index].startswith("@@"):
                    raise PatchValidationError("Malformed unified-diff hunk header.")
                index += 1
                continue

            old_start = int(match.group(1))
            old_count = int(match.group(2) or "1")
            new_start = int(match.group(3))
            new_count = int(match.group(4) or "1")
            index += 1
            hunk_lines = []
            while index < len(lines):
                line = lines[index]
                if line.startswith("@@") or line.startswith("--- ") or line.startswith("+++ "):
                    break
                if line.startswith("\\ No newline at end of file"):
                    index += 1
                    continue
                if not line or line[0] not in {" ", "+", "-"}:
                    raise PatchValidationError("Malformed unified-diff hunk.")
                hunk_lines.append(line)
                index += 1

            actual_old = sum(1 for line in hunk_lines if line[0] in {" ", "-"})
            actual_new = sum(1 for line in hunk_lines if line[0] in {" ", "+"})
            if actual_old != old_count or actual_new != new_count:
                raise PatchValidationError("Unified-diff hunk counts do not match.")
            hunks.append((old_start, old_count, new_start, new_count, hunk_lines))

        if not hunks:
            raise PatchValidationError("Patch contains no hunks.")
        changes[old_path] = "\n".join(
            [f"{old_path}"] + [str(hunk) for hunk in hunks]
        )

    if not changes:
        raise PatchValidationError("No valid unified-diff file changes found.")
    return changes


def apply_unified_diff(project_root: Path, unified_diff: str) -> Path:
    unified_diff = _normalize_hunk_counts(unified_diff)
    validate_unified_diff(unified_diff)
    verification_root = project_root.parent / "verified" / str(uuid.uuid4())
    verification_root.mkdir(parents=True, exist_ok=False)
    patched_root = verification_root / "project"
    shutil.copytree(project_root, patched_root)

    try:
        lines = unified_diff.splitlines()
        index = 0
        while index < len(lines):
            while index < len(lines) and not lines[index].startswith("--- "):
                index += 1
            if index >= len(lines):
                break

            old_path = _clean_diff_path(lines[index][4:].split("\t", 1)[0])
            index += 2
            source_path = _resolve_patch_target(patched_root, old_path)
            if not source_path.is_file():
                raise PatchValidationError(f"Patched file does not exist: {old_path}")
            source_lines = source_path.read_text(encoding="utf-8").splitlines()
            output_lines: list[str] = []
            cursor = 0

            while index < len(lines):
                if lines[index].startswith("--- ") or lines[index].startswith("+++ "):
                    break
                match = HUNK_HEADER.match(lines[index])
                if not match:
                    index += 1
                    continue

                old_start = int(match.group(1))
                old_count = int(match.group(2) or "1")
                index += 1
                hunk_lines = []
                while index < len(lines):
                    line = lines[index]
                    if line.startswith("@@") or line.startswith("--- ") or line.startswith("+++ "):
                        break
                    if line.startswith("\\ No newline"):
                        index += 1
                        continue
                    hunk_lines.append(line)
                    index += 1

                hunk_target = old_start - 1
                if hunk_target < cursor:
                    raise PatchValidationError("Overlapping or invalid patch hunks.")
                output_lines.extend(source_lines[cursor:hunk_target])
                cursor = hunk_target

                old_consumed = 0
                for hunk_line in hunk_lines:
                    marker = hunk_line[0]
                    content = hunk_line[1:]
                    if marker == " ":
                        if cursor >= len(source_lines) or source_lines[cursor] != content:
                            raise PatchValidationError("Patch context does not match the source.")
                        output_lines.append(content)
                        cursor += 1
                        old_consumed += 1
                    elif marker == "-":
                        if cursor >= len(source_lines) or source_lines[cursor] != content:
                            raise PatchValidationError("Patch deletion does not match the source.")
                        cursor += 1
                        old_consumed += 1
                    else:
                        output_lines.append(content)

                if old_consumed != old_count:
                    raise PatchValidationError("Hunk old-line count is inconsistent.")

            output_lines.extend(source_lines[cursor:])
            source_path.write_text(
                "\n".join(output_lines) + ("\n" if source_path.read_text(encoding="utf-8").endswith("\n") else ""),
                encoding="utf-8",
            )

        return patched_root
    except Exception:
        shutil.rmtree(verification_root, ignore_errors=True)
        raise
