"""Declarative base, isolated from engine construction.

Kept separate from `app.database` so that importing the metadata (Alembic's
env.py, tooling, tests) never opens a database connection as a side effect.
"""
from sqlalchemy.orm import declarative_base

Base = declarative_base()
