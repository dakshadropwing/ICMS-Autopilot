"""Database engine and session factory.

Schema is owned by Alembic. This module MUST NOT create or alter tables as an
import side effect — doing so is what allowed the models and the migration
history to drift apart (tables and columns existed in the running SQLite file
that no revision had ever created).
"""
import logging
import re

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base  # re-exported for existing imports
from app.core.config import settings

logger = logging.getLogger("icms.database")


def _make_engine(url: str):
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(url, pool_pre_ping=True, pool_recycle=300, connect_args=connect_args)


db_url = settings.DATABASE_URL


def _mask_password(text: str) -> str:
    match = re.search(r"://[^:/@]+:([^@]+)@", str(settings.DATABASE_URL))
    if match:
        text = text.replace(match.group(1), "***")
    return text

try:
    engine = _make_engine(db_url)
    with engine.connect():
        pass
except Exception as exc:
    # A silent fallback to a local SQLite file means a production box with a
    # misconfigured DATABASE_URL boots "successfully" and writes real customer
    # data to a throwaway file. Never allow that outside development.
    if settings.is_production or not settings.ALLOW_SQLITE_FALLBACK:
        raise RuntimeError(
            f"Cannot connect to DATABASE_URL and the SQLite fallback is disabled "
            f"(ENV={settings.ENV}, ALLOW_SQLITE_FALLBACK={settings.ALLOW_SQLITE_FALLBACK}). "
            f"Original error: {_mask_password(str(exc))}"
        ) from exc

    logger.warning(
        "Could not connect to DATABASE_URL (%s). Falling back to local SQLite — "
        "development only. Run 'alembic upgrade head' to create the schema.",
        _mask_password(str(exc)),
    )
    db_url = settings.SQLITE_FALLBACK_URL
    engine = _make_engine(db_url)
    # NOTE: no create_all() here, deliberately.
    #
    # A create_all() on this fallback path silently mutated the developer's
    # icms.db -- it added 11 tables from later revisions to a database that
    # has no alembic_version row at all. That is exactly how the models and
    # the migration history drifted apart in the first place, and it leaves a
    # database that `alembic upgrade head` can no longer be run against.
    #
    # Create the schema explicitly instead:  alembic upgrade head

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

__all__ = ["Base", "SessionLocal", "engine", "db_url"]
