from backend import config


def test_config_loads_backend_env_file(monkeypatch, tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text("APP_NAME=Configured PatchProof\n", encoding="utf-8")
    monkeypatch.setattr(config, "ENV_FILE", env_file)
    monkeypatch.delenv("APP_NAME", raising=False)

    assert config.get_config()["app_name"] == "Configured PatchProof"
