"""Database engine and session factory.

Schema is owned by Alembic. This module MUST NOT create or alter tables as an
import side effect.

Unlike the monolith, this service targets Postgres only -- no SQLite dev
fallback. It's a small, single-purpose service; if its database is
unreachable at boot, fail loudly rather than silently degrading.
"""
import logging

from sqlalchemy import create_engine, text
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
    _connect_args = {}
    if settings.DB_STATEMENT_TIMEOUT_MS > 0:
        # Sent in the connection start-up packet: in force for every connection the pool opens, hence for every
        # query and transaction.
        _connect_args["options"] = f"-c statement_timeout={int(settings.DB_STATEMENT_TIMEOUT_MS)}"
    engine = create_engine(
        db_url,
        pool_pre_ping=settings.DB_POOL_PRE_PING,
        pool_recycle=settings.DB_POOL_RECYCLE,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_timeout=settings.DB_POOL_TIMEOUT,
        connect_args=_connect_args,
    )


def connection_budget() -> dict:
    """Worst-case PostgreSQL connections this service can hold versus what the server can give it."""
    per_worker = settings.DB_POOL_SIZE + settings.DB_MAX_OVERFLOW
    app_max = settings.DB_WORKERS * per_worker
    available = settings.DB_POSTGRES_MAX_CONNECTIONS - settings.DB_RESERVED_CONNECTIONS - settings.DB_OTHER_CONNECTIONS
    return {"per_worker": per_worker, "app_max": app_max, "available": available, "within_budget": app_max <= available}


def set_statement_timeout(db, milliseconds: int) -> None:
    """Change the statement timeout for the CURRENT transaction only (0 = no limit). No-op outside PostgreSQL."""
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(text("SELECT set_config('statement_timeout', :ms, true)"), {"ms": str(int(milliseconds))})


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_budget = connection_budget()
if not _budget["within_budget"]:
    logger.warning(
        "DB connection budget exceeded: %d workers x %d = %d, but only %d connections are available "
        "(max_connections %d - reserved %d - other %d).",
        settings.DB_WORKERS, _budget["per_worker"], _budget["app_max"], _budget["available"],
        settings.DB_POSTGRES_MAX_CONNECTIONS, settings.DB_RESERVED_CONNECTIONS, settings.DB_OTHER_CONNECTIONS,
    )

__all__ = ["Base", "SessionLocal", "engine", "db_url", "connection_budget", "set_statement_timeout"]

