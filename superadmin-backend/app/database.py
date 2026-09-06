"""Database engine and session factory.

Schema is owned by Alembic. This module MUST NOT create or alter tables as an
import side effect.

Unlike the monolith, this service targets Postgres only -- no SQLite dev
fallback. It's a small, single-purpose service; if its database is
unreachable at boot, fail loudly rather than silently degrading.
"""
import logging

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base  # re-exported for existing imports
from app.core.config import settings

logger = logging.getLogger("superadmin.database")

db_url = settings.DATABASE_URL

if db_url.startswith("sqlite"):
    engine = create_engine(
        db_url,
        connect_args={"check_same_thread": False},
    )
else:
    engine = create_engine(
        db_url,
        pool_pre_ping=settings.DB_POOL_PRE_PING,
        pool_recycle=settings.DB_POOL_RECYCLE,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

__all__ = ["Base", "SessionLocal", "engine", "db_url"]

