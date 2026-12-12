import os


def get_config() -> dict[str, str]:
    return {
        "app_name": os.getenv("APP_NAME", "PatchProof AI"),
        "app_env": os.getenv("APP_ENV", "development"),
        "log_level": os.getenv("LOG_LEVEL", "INFO").upper(),
        "cors_origins": os.getenv("CORS_ORIGINS", "http://localhost:5173"),
    }

