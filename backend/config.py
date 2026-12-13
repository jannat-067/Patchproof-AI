from dataclasses import dataclass
import math
import os
from pathlib import Path

from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent / ".env"


class ConfigurationError(ValueError):
    pass


@dataclass(frozen=True)
class GeminiSettings:
    api_key: str
    model: str
    fallback_models: tuple[str, ...]
    rpm_limit: int
    rate_limit_retries: int
    rate_limit_backoff_seconds: float

    @property
    def models(self) -> tuple[str, ...]:
        return (self.model, *self.fallback_models)


def _read_integer(name: str, default: int, minimum: int) -> int:
    raw_value = os.getenv(name, str(default)).strip()
    try:
        value = int(raw_value)
    except ValueError as exc:
        raise ConfigurationError(f"{name} must be an integer.") from exc
    if value < minimum:
        raise ConfigurationError(f"{name} must be at least {minimum}.")
    return value


def get_gemini_settings() -> GeminiSettings:
    load_dotenv(ENV_FILE)

    model = os.getenv("GEMINI_MODEL", "").strip() or "gemini-3.5-flash-lite"
    fallback_models = []
    for candidate in os.getenv("GEMINI_FALLBACK_MODEL", "").split(","):
        candidate = candidate.strip()
        if candidate and candidate != model and candidate not in fallback_models:
            fallback_models.append(candidate)

    raw_backoff = os.getenv("GEMINI_RATE_LIMIT_BACKOFF_SECONDS", "15").strip()
    try:
        backoff_seconds = float(raw_backoff)
    except ValueError as exc:
        raise ConfigurationError(
            "GEMINI_RATE_LIMIT_BACKOFF_SECONDS must be a number."
        ) from exc
    if not math.isfinite(backoff_seconds) or backoff_seconds < 0:
        raise ConfigurationError(
            "GEMINI_RATE_LIMIT_BACKOFF_SECONDS must be a finite non-negative number."
        )

    return GeminiSettings(
        api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        model=model,
        fallback_models=tuple(fallback_models),
        rpm_limit=_read_integer("GEMINI_RPM_LIMIT", 12, 1),
        rate_limit_retries=_read_integer("GEMINI_RATE_LIMIT_RETRIES", 2, 0),
        rate_limit_backoff_seconds=backoff_seconds,
    )


def get_config() -> dict[str, str]:
    load_dotenv(ENV_FILE)
    return {
        "app_name": os.getenv("APP_NAME", "PatchProof AI"),
        "app_env": os.getenv("APP_ENV", "development"),
        "log_level": os.getenv("LOG_LEVEL", "INFO").upper(),
        "cors_origins": os.getenv("CORS_ORIGINS", "http://localhost:5173"),
    }

