import pytest

from backend import config


def test_config_loads_backend_env_file(monkeypatch, tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text("APP_NAME=Configured PatchProof\n", encoding="utf-8")
    monkeypatch.setattr(config, "ENV_FILE", env_file)
    monkeypatch.delenv("APP_NAME", raising=False)

    assert config.get_config()["app_name"] == "Configured PatchProof"


def test_gemini_settings_deduplicate_primary_model(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "primary-model")
    monkeypatch.setenv(
        "GEMINI_FALLBACK_MODEL", "primary-model, fallback-model, fallback-model"
    )
    monkeypatch.setenv("GEMINI_RPM_LIMIT", "12")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_RETRIES", "2")
    monkeypatch.setenv("GEMINI_RATE_LIMIT_BACKOFF_SECONDS", "15")

    settings = config.get_gemini_settings()

    assert settings.api_key == "test-key"
    assert settings.models == ("primary-model", "fallback-model")
    assert settings.rpm_limit == 12
    assert settings.rate_limit_retries == 2
    assert settings.rate_limit_backoff_seconds == 15


def test_gemini_settings_reject_invalid_rpm_limit(monkeypatch):
    monkeypatch.setenv("GEMINI_RPM_LIMIT", "0")

    with pytest.raises(config.ConfigurationError, match="GEMINI_RPM_LIMIT"):
        config.get_gemini_settings()
