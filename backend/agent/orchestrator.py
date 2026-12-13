from pathlib import Path

try:
    from ..config import ConfigurationError, get_gemini_settings
    from .analyzer import (
        AnalysisProvider,
        AnalyzerError,
        GeminiAnalyzer,
        MockAnalyzer,
    )
except ImportError:
    from config import ConfigurationError, get_gemini_settings
    from agent.analyzer import (
        AnalysisProvider,
        AnalyzerError,
        GeminiAnalyzer,
        MockAnalyzer,
    )


EXCLUDED_FILES = {".env", ".env.local", "secrets.json", "credentials.json"}


def build_source_context(project_root: Path) -> str:
    sections = []
    for path in sorted(project_root.rglob("*")):
        if not path.is_file():
            continue
        if path.name in EXCLUDED_FILES:
            continue
        if path.suffix.lower() not in {".py", ".ini", ".toml", ".cfg"}:
            continue
        if len(sections) > 80:
            break
        try:
            content = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        relative = path.relative_to(project_root).as_posix()
        sections.append(f"--- FILE: {relative} ---\n{content[:10000]}")
    return "\n\n".join(sections)[:120000]


def get_provider() -> AnalysisProvider:
    try:
        settings = get_gemini_settings()
    except ConfigurationError as exc:
        raise AnalyzerError(f"Invalid Gemini configuration: {exc}") from exc
    if settings.api_key:
        return GeminiAnalyzer(settings)
    return MockAnalyzer()
