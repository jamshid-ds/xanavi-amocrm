"""
Database module with SQLAlchemy ORM support.
Supports PostgreSQL (production) and SQLite (development/legacy).
"""

from backend.db.base import Base, engine, AsyncSessionLocal
from backend.db.session import get_async_db, get_db_session

__all__ = [
    "Base",
    "engine",
    "AsyncSessionLocal",
    "get_async_db",
    "get_db_session",
]
