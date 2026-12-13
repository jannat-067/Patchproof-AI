import hashlib
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator

try:
    from ..auth import (
        CurrentUser,
        bearer_scheme,
        create_session,
        get_current_user,
        hash_password,
        verify_password,
    )
    from ..database import DatabaseIntegrityError, get_connection, initialize_database
except ImportError:
    from auth import (
        CurrentUser,
        bearer_scheme,
        create_session,
        get_current_user,
        hash_password,
        verify_password,
    )
    from database import DatabaseIntegrityError, get_connection, initialize_database

router = APIRouter(prefix="/auth", tags=["authentication"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    username: str = Field(min_length=3, max_length=30, pattern=r"^[A-Za-z0-9_]+$")
    email: str = Field(min_length=3, max_length=254)
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def normalize_full_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Full name is required.")
        return value

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value

    @model_validator(mode="after")
    def validate_password_confirmation(self):
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match.")
        return self


class LoginRequest(BaseModel):
    identity: str = Field(min_length=1, max_length=254)
    password: SecretStr = Field(min_length=1, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: CurrentUser


@router.post("/register", response_model=CurrentUser, status_code=status.HTTP_201_CREATED)
def register(request: RegisterRequest) -> CurrentUser:
    user_id = str(uuid.uuid4())
    initialize_database()
    try:
        with get_connection() as connection:
            connection.execute(
                """
                INSERT INTO users (id, full_name, username, email, password_hash)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    request.full_name,
                    request.username,
                    request.email,
                    hash_password(request.password.get_secret_value()),
                ),
            )
    except DatabaseIntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username or email is already registered.",
        ) from exc

    return CurrentUser(
        id=user_id,
        full_name=request.full_name,
        username=request.username,
        email=request.email,
    )


@router.post("/login", response_model=AuthResponse)
def login(request: LoginRequest) -> AuthResponse:
    identity = request.identity.strip().lower()
    initialize_database()
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT id, full_name, username, email, password_hash
            FROM users
            WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
            """,
            (identity, identity),
        ).fetchone()

    if row is None or not verify_password(
        request.password.get_secret_value(), row["password_hash"]
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username/email or password is incorrect.",
        )

    user = CurrentUser(
        id=row["id"],
        full_name=row["full_name"],
        username=row["username"],
        email=row["email"],
    )
    return AuthResponse(access_token=create_session(user.id), user=user)


@router.get("/me", response_model=CurrentUser)
def get_me(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    user: CurrentUser = Depends(get_current_user),
) -> Response:
    token_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
    with get_connection() as connection:
        connection.execute(
            "DELETE FROM auth_sessions WHERE token_hash = ? AND user_id = ?",
            (token_hash, user.id),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
