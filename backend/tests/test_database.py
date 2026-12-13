import pytest

from backend import database


class FakeIntegrityError(Exception):
    pass


class RecordingConnection:
    def __init__(self):
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        assert exc_type is None and exc_value is None and traceback is None
        return None

    def execute(self, query, parameters=()):
        self.statements.append((query, parameters))


class FailingConnection(RecordingConnection):
    def execute(self, query, parameters=()):
        self.statements.append((query, parameters))
        raise FakeIntegrityError


def test_postgres_connection_normalizes_url_and_placeholders(monkeypatch):
    recorded = {}
    connection = RecordingConnection()
    row_factory = object()

    def connect(url, *, row_factory):
        recorded["url"] = url
        recorded["row_factory"] = row_factory
        return connection

    driver = type(
        "FakeDriver",
        (),
        {"IntegrityError": FakeIntegrityError, "connect": staticmethod(connect)},
    )
    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@host/db")
    monkeypatch.setattr(
        database,
        "_load_postgres_driver",
        lambda: (driver, row_factory),
    )

    with database.get_connection() as db:
        db.execute("SELECT id FROM users WHERE id = ?", ("user-id",))

    assert recorded["url"] == "postgresql://user:pass@host/db"
    assert recorded["row_factory"] is row_factory
    assert connection.statements == [
        ("SELECT id FROM users WHERE id = %s", ("user-id",))
    ]


def test_database_connection_normalizes_integrity_errors():
    connection = database.DatabaseConnection(
        FailingConnection(),
        FakeIntegrityError,
        postgres=True,
    )

    with pytest.raises(database.DatabaseIntegrityError):
        connection.execute("INSERT INTO users (id) VALUES (?)", ("duplicate",))


def test_initialize_database_uses_postgres_timestamp_schema(monkeypatch):
    connection = RecordingConnection()
    row_factory = object()
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@host/db")

    def connect(url, **kwargs):
        assert url == "postgresql://user:pass@host/db"
        assert kwargs["row_factory"] is row_factory
        return connection

    driver = type(
        "FakeDriver",
        (),
        {"IntegrityError": FakeIntegrityError, "connect": staticmethod(connect)},
    )
    monkeypatch.setattr(
        database,
        "_load_postgres_driver",
        lambda: (driver, row_factory),
    )

    database.initialize_database()

    statements = [statement[0] for statement in connection.statements]
    assert any("created_at TIMESTAMPTZ" in query for query in statements)
    assert any("expires_at TIMESTAMPTZ" in query for query in statements)
    assert any("LOWER(username)" in query for query in statements)
    assert all("COLLATE NOCASE" not in query for query in statements)
