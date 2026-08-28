from logging.config import fileConfig
import sys
import os

from sqlalchemy import create_engine, pool
from alembic import context

# Add backend root to sys.path so app imports work
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.core.config import settings
from app.base_class import Base

# Import the models package so Alembic autogenerate sees EVERY model.
# This previously listed modules by hand and omitted notification,
# shipment_document, coupon and pricing_rule — which is why those four tables
# were never captured in a migration and the schema silently drifted.
# Import the package (app/models/__init__.py imports all models) rather than
# enumerating modules, so a new model can never be missed again.
import app.models  # noqa: F401

# Alembic Config object
config = context.config

# Setup logging from alembic.ini (optional)
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Target metadata for autogenerate
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (no live DB connection needed)."""
    context.configure(
        url=settings.DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode with a live DB connection."""
    # Build engine directly from settings to avoid configparser % interpolation issues
    connectable = create_engine(settings.DATABASE_URL, poolclass=pool.NullPool)

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
