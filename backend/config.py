import os
from pathlib import Path

from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent / ".env"


def get_config() -> dict[str, str]:
    load_dotenv(ENV_FILE)
    return {
        "app_name": os.getenv("APP_NAME", "PatchProof AI"),
        "app_env": os.getenv("APP_ENV", "development"),
        "log_level": os.getenv("LOG_LEVEL", "INFO").upper(),
        "cors_origins": os.getenv("CORS_ORIGINS", "http://localhost:5173"),
    }

