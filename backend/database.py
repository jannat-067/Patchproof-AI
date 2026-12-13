import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

DATABASE_PATH = Path(__file__).resolve().parent / "patchproof.db"


class DatabaseIntegrityError(Exception):
    pass


class DatabaseConnection:
    def __init__(
        self,
        connection: Any,
        integrity_error_type: type[Exception],
        postgres: bool,
    ) -> None:
        self._connection = connection
        self._integrity_error_type = integrity_error_type
        self._postgres = postgres

    def __enter__(self) -> "DatabaseConnection":
        self._connection.__enter__()
        return self

    def __exit__(self, exc_type: Any, exc_value: Any, traceback: Any) -> Any:
        return self._connection.__exit__(exc_type, exc_value, traceback)

    def execute(self, query: str, parameters: tuple[Any, ...] = ()) -> Any:
        if self._postgres:
            query = query.replace("?", "%s")
        try:
            return self._connection.execute(query, parameters)
        except self._integrity_error_type as exc:
            raise DatabaseIntegrityError from exc


def _load_postgres_driver() -> tuple[Any, Any]:
    import psycopg
    from psycopg.rows import dict_row

    return psycopg, dict_row


def is_postgres() -> bool:
    return bool(os.getenv("DATABASE_URL", "").strip())


def get_connection() -> DatabaseConnection:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if database_url:
        if database_url.startswith("postgres://"):
            database_url = "postgresql://" + database_url.removeprefix("postgres://")
        psycopg, dict_row = _load_postgres_driver()
        connection = psycopg.connect(database_url, row_factory=dict_row)
        return DatabaseConnection(connection, psycopg.IntegrityError, postgres=True)

    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return DatabaseConnection(connection, sqlite3.IntegrityError, postgres=False)


def format_timestamp(value: datetime | str) -> str:
    return value.isoformat() if isinstance(value, datetime) else str(value)


def initialize_database() -> None:
    timestamp_type = "TIMESTAMPTZ" if is_postgres() else "TEXT"
    with get_connection() as connection:
        connection.execute(
            f"""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                username TEXT NOT NULL,
                email TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at {timestamp_type} NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        connection.execute(
            f"""
            CREATE TABLE IF NOT EXISTS auth_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at {timestamp_type} NOT NULL,
                created_at {timestamp_type} NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        connection.execute(
            f"""
            CREATE TABLE IF NOT EXISTS user_projects (
                project_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at {timestamp_type} NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        connection.execute(
            f"""
            CREATE TABLE IF NOT EXISTS patch_verifications (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                unified_diff TEXT NOT NULL,
                verified INTEGER NOT NULL DEFAULT 0,
                baseline_json TEXT NOT NULL,
                patched_json TEXT NOT NULL,
                patched_project_path TEXT,
                decision TEXT NOT NULL DEFAULT 'pending',
                created_at {timestamp_type} NOT NULL DEFAULT CURRENT_TIMESTAMP,
                decided_at {timestamp_type}
            )
            """
        )
        connection.execute(
            f"""
            CREATE TABLE IF NOT EXISTS analysis_history (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                traceback TEXT NOT NULL,
                result_json TEXT NOT NULL,
                created_at {timestamp_type} NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        connection.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
            ON users (LOWER(username))
            """
        )
        connection.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
            ON users (LOWER(email))
            """
        )
        connection.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_analysis_history_project_created
            ON analysis_history (project_id, created_at DESC, id DESC)
            """
        )
