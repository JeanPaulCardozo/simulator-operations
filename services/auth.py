"""Authentication service — login, JWT tokens, user management."""

from __future__ import annotations
import os
import jwt
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
import bcrypt

import config
from models.tables import AppUser


# ── Password hashing (bcrypt) ────────────
def _hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode(), salt).decode()


def _verify_password(password: str, stored: str) -> bool:
    return bcrypt.checkpw(password.encode(), stored.encode())


# ── JWT ──────────────────────────────────────────────────────
def create_token(user_id: int, username: str, role: str) -> str:
    payload = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "exp": datetime.now(timezone.utc)
        + timedelta(hours=config.JWT_EXPIRATION_HOURS),
    }
    return jwt.encode(payload, config.JWT_SECRET, algorithm=config.JWT_ALGORITHM)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(
            token, config.JWT_SECRET, algorithms=[config.JWT_ALGORITHM]
        )
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None


# ── Login ────────────────────────────────────────────────────
def authenticate(db: Session, username: str, password: str) -> dict | None:
    user = db.query(AppUser).filter(
        AppUser.username == username, AppUser.activo == True  # noqa: E712
    ).first()
    if not user or not _verify_password(password, user.password_hash):
        return None
    token = create_token(user.id, user.username, user.role)
    return {
        "token": token,
        "user": {
            "id": user.id,
            "username": user.username,
            "role": user.role,
            "nombre": user.nombre,
        },
    }


# ── User CRUD ────────────────────────────────────────────────
def get_all_users(db: Session) -> list[dict]:
    users = db.query(AppUser).order_by(AppUser.id).all()
    return [_serialize(u) for u in users]


def get_user_by_id(db: Session, user_id: int) -> dict | None:
    u = db.query(AppUser).filter(AppUser.id == user_id).first()
    return _serialize(u) if u else None


def create_user(
    db: Session, username: str, password: str, role: str = "viewer", nombre: str = ""
) -> dict:
    if role not in ("admin", "editor", "viewer"):
        raise ValueError("Invalid role")
    user = AppUser(
        username=username,
        password_hash=_hash_password(password),
        role=role,
        nombre=nombre,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _serialize(user)


def update_user(db: Session, user_id: int, data: dict) -> dict | None:
    user = db.query(AppUser).filter(AppUser.id == user_id).first()
    if not user:
        return None
    if "password" in data and data["password"]:
        user.password_hash = _hash_password(data["password"])
    if "role" in data and data["role"] in ("admin", "editor", "viewer"):
        user.role = data["role"]
    if "nombre" in data:
        user.nombre = data["nombre"]
    if "activo" in data:
        user.activo = data["activo"]
    db.commit()
    db.refresh(user)
    return _serialize(user)


def delete_user(db: Session, user_id: int) -> bool:
    user = db.query(AppUser).filter(AppUser.id == user_id).first()
    if not user:
        return False
    db.delete(user)
    db.commit()
    return True


def ensure_admin_exists(db: Session):
    """Create default admin user if no users exist."""
    count = db.query(AppUser).count()
    if count == 0:
        create_user(db, "admin", "admin123", "admin", "Administrador")


def _serialize(u: AppUser) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "role": u.role,
        "nombre": u.nombre,
        "activo": u.activo,
        "created_at": str(u.created_at) if u.created_at else None,
    }
