"""
Database module with SQLAlchemy ORM support.
Supports PostgreSQL (production) and SQLite (development/legacy).
"""

from backend.db.base import Base, get_engine, AsyncSessionLocal
from backend.db.session import get_async_db, get_db_session

__all__ = [
    "Base",
    "get_engine",
    "AsyncSessionLocal",
    "get_async_db",
    "get_db_session",
]
