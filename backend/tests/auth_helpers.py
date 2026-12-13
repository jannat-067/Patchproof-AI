import tempfile
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from backend import database
from backend.main import app

_TEST_DATABASE_DIRECTORY = tempfile.TemporaryDirectory(
    prefix="patchproof-auth-tests-"
)
database.DATABASE_PATH = Path(_TEST_DATABASE_DIRECTORY.name) / "test.db"


def register_account(client: TestClient) -> dict:
    identifier = uuid.uuid4().hex
    response = client.post(
        "/auth/register",
        json={
            "full_name": "Test User",
            "username": f"user_{identifier[:12]}",
            "email": f"{identifier}@example.test",
            "password": "test-password-123",
            "confirm_password": "test-password-123",
        },
    )
    assert response.status_code == 201
    return response.json()


def authenticate_client(client: TestClient) -> TestClient:
    user = register_account(client)
    response = client.post(
        "/auth/login",
        json={"identity": user["username"], "password": "test-password-123"},
    )
    assert response.status_code == 200
    client.headers.update(
        {"Authorization": f"Bearer {response.json()['access_token']}"}
    )
    return client


def authenticated_client() -> TestClient:
    return authenticate_client(TestClient(app))
