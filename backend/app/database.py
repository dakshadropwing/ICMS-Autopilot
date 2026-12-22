"""Database engine and session factory.

Schema is owned by Alembic. This module MUST NOT create or alter tables as an
import side effect — doing so is what allowed the models and the migration
history to drift apart (tables and columns existed in the running SQLite file
that no revision had ever created).
"""
import logging
import re

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker

from app.base_class import Base  # re-exported for existing imports
from app.core.config import settings

logger = logging.getLogger("icms.database")


def _make_engine(url: str):
    if url.startswith("sqlite"):
        is_file_db = url.startswith("sqlite:///") and ":memory:" not in url
        kwargs = {
            "pool_pre_ping": True,
            "pool_recycle": 300,
            "connect_args": {"check_same_thread": False, "timeout": 15},
        }
        if is_file_db:
            kwargs["pool_size"] = 20
            kwargs["max_overflow"] = 30
        eng = create_engine(url, **kwargs)

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragmas(dbapi_conn, _conn_record):
            cur = dbapi_conn.cursor()
            try:
                cur.execute("PRAGMA busy_timeout=10000")
                if is_file_db:
                    cur.execute("PRAGMA journal_mode=WAL")
                    cur.execute("PRAGMA synchronous=NORMAL")
            finally:
                cur.close()

        return eng
    connect_args = {}
    if settings.DB_STATEMENT_TIMEOUT_MS > 0:
        # Sent in the connection start-up packet, so it is in force for every connection the pool ever opens
        # (including after pool_recycle / pre-ping reconnects) and therefore for every query and transaction.
        connect_args["options"] = f"-c statement_timeout={int(settings.DB_STATEMENT_TIMEOUT_MS)}"
    return create_engine(
        url,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_timeout=settings.DB_POOL_TIMEOUT,
        pool_recycle=settings.DB_POOL_RECYCLE,
        pool_pre_ping=settings.DB_POOL_PRE_PING,
        connect_args=connect_args,
    )


def connection_budget() -> dict:
    """Worst-case PostgreSQL connections this service can hold versus what the server can give it."""
    per_worker = settings.DB_POOL_SIZE + settings.DB_MAX_OVERFLOW
    app_max = settings.DB_WORKERS * per_worker
    available = settings.DB_POSTGRES_MAX_CONNECTIONS - settings.DB_RESERVED_CONNECTIONS - settings.DB_OTHER_CONNECTIONS
    return {"per_worker": per_worker, "app_max": app_max, "available": available, "within_budget": app_max <= available}


def set_statement_timeout(db, milliseconds: int) -> None:
    """Change the statement timeout for the CURRENT transaction only (0 = no limit).

    For legitimate long-running work such as a bulk export or a backfill batch; the setting reverts at
    commit/rollback, so it never leaks into the pooled connection's next user. No-op outside PostgreSQL.
    """
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(text("SELECT set_config('statement_timeout', :ms, true)"), {"ms": str(int(milliseconds))})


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

_budget = connection_budget()
if not _budget["within_budget"]:
    logger.warning(
        "DB connection budget exceeded: %d workers x %d (pool %d + overflow %d) = %d, but only %d connections are "
        "available (max_connections %d - reserved %d - other %d). Lower DB_POOL_SIZE/DB_MAX_OVERFLOW or raise "
        "PostgreSQL max_connections.",
        settings.DB_WORKERS, _budget["per_worker"], settings.DB_POOL_SIZE, settings.DB_MAX_OVERFLOW, _budget["app_max"],
        _budget["available"], settings.DB_POSTGRES_MAX_CONNECTIONS, settings.DB_RESERVED_CONNECTIONS,
        settings.DB_OTHER_CONNECTIONS,
    )

__all__ = ["Base", "SessionLocal", "engine", "db_url", "connection_budget", "set_statement_timeout"]
