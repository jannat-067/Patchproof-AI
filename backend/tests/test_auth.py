from fastapi.testclient import TestClient

from backend import database
from backend.main import app
from backend.tests.auth_helpers import register_account


def test_register_login_current_user_and_logout(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "auth.db")
    client = TestClient(app)
    registration = {
        "full_name": "Ada Lovelace",
        "username": "ada_codes",
        "email": "Ada@example.com",
        "password": "a-secure-password",
        "confirm_password": "a-secure-password",
    }

    created = client.post("/auth/register", json=registration)

    assert created.status_code == 201
    assert created.json()["full_name"] == "Ada Lovelace"
    assert "password" not in created.json()

    login = client.post(
        "/auth/login",
        json={"identity": "ADA@EXAMPLE.COM", "password": "a-secure-password"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    client.headers.update({"Authorization": f"Bearer {token}"})

    assert client.get("/auth/me").json()["username"] == "ada_codes"
    assert client.post("/auth/logout").status_code == 204
    assert client.get("/auth/me").status_code == 401


def test_register_rejects_mismatched_passwords(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "auth.db")
    client = TestClient(app)
    response = client.post(
        "/auth/register",
        json={
            "full_name": "Test User",
            "username": "test_user",
            "email": "test@example.com",
            "password": "password-one",
            "confirm_password": "password-two",
        },
    )

    assert response.status_code == 422


def test_register_rejects_duplicate_username(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "auth.db")
    client = TestClient(app)
    registration = {
        "full_name": "Ada Lovelace",
        "username": "ada_codes",
        "email": "ada@example.com",
        "password": "a-secure-password",
        "confirm_password": "a-secure-password",
    }

    assert client.post("/auth/register", json=registration).status_code == 201

    duplicate = {
        **registration,
        "username": "ADA_CODES",
        "email": "different@example.com",
    }
    response = client.post("/auth/register", json=duplicate)

    assert response.status_code == 409


def test_project_endpoints_require_login():
    response = TestClient(app).get(
        "/projects/00000000-0000-0000-0000-000000000001/analysis-history"
    )

    assert response.status_code == 401


def test_project_is_private_to_its_owner(monkeypatch, tmp_path):
    import io
    import zipfile

    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "auth.db")
    owner = TestClient(app)
    owner_user = register_account(owner)
    owner_login = owner.post(
        "/auth/login",
        json={"identity": owner_user["username"], "password": "test-password-123"},
    )
    owner.headers.update(
        {"Authorization": f"Bearer {owner_login.json()['access_token']}"}
    )

    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("app.py", "print('private')\n")
    archive.seek(0)
    uploaded = owner.post(
        "/projects/upload",
        files={"file": ("project.zip", archive, "application/zip")},
    )
    assert uploaded.status_code == 200

    other_user = TestClient(app)
    other_account = register_account(other_user)
    other_login = other_user.post(
        "/auth/login",
        json={
            "identity": other_account["username"],
            "password": "test-password-123",
        },
    )
    other_user.headers.update(
        {"Authorization": f"Bearer {other_login.json()['access_token']}"}
    )
    project_id = uploaded.json()["project_id"]

    assert other_user.get(f"/projects/{project_id}/analysis-history").status_code == 404
