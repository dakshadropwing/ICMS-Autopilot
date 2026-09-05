"""Declarative base, isolated from engine construction.

Kept separate from `app.database` so that importing the metadata (Alembic's
env.py, tooling, tests) never opens a database connection as a side effect.

Copied verbatim from the monolith (backend/app/base_class.py).
"""
from sqlalchemy.orm import declarative_base

Base = declarative_base()
