"""SQLAlchemy database engine and session management."""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
import config

if not config.DATABASE_URL:
    raise RuntimeError("DATABASE_URL must be set in .env")

engine = create_engine(config.DATABASE_URL, pool_pre_ping=True, pool_size=5)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency — yields a DB session and closes it after."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables that don't exist yet (e.g. app_users)."""
    from models.tables import AppUser  # noqa: F401 — ensure model is registered
    Base.metadata.create_all(bind=engine, checkfirst=True)
