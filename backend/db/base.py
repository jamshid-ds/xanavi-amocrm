"""
SQLAlchemy Database Configuration

Supports:
- PostgreSQL (production) via asyncpg
- SQLite (development/legacy) via aiosqlite

Engine and session factory are created LAZILY per event loop
to avoid asyncio event loop mismatch issues when used from
multiple threads (main FastAPI, mobile_updater, etc.).
"""

import os
import asyncio
import threading
from pathlib import Path
from typing import Optional, Dict
from dotenv import load_dotenv

# Load .env from project root (parent of backend/)
env_path = Path(__file__).parent.parent.parent / ".env"
if env_path.exists():
    load_dotenv(dotenv_path=env_path)
else:
    load_dotenv()

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    AsyncEngine,
    create_async_engine,
    async_sessionmaker,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

# =============================================================================
# Configuration
# =============================================================================

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///main.db")
USE_POSTGRES = os.getenv("USE_POSTGRES", "false").lower() == "true"
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "15"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "10"))


# =============================================================================
# Per-thread engine & session (each thread has its own event loop)
# =============================================================================

_lock = threading.Lock()
_engines: Dict[int, AsyncEngine] = {}           # thread_id -> engine
_factories: Dict[int, async_sessionmaker] = {}   # thread_id -> session factory


def _build_engine() -> AsyncEngine:
    """Create a new async engine instance."""
    if USE_POSTGRES and DATABASE_URL.startswith("postgresql"):
        import re
        clean_url = re.sub(r'[?&]sslmode=[^&]*', '', DATABASE_URL)
        clean_url = re.sub(r'\?$', '', clean_url)
        clean_url = re.sub(r'\?&', '?', clean_url)

        engine = create_async_engine(
            clean_url,
            pool_size=DB_POOL_SIZE,
            max_overflow=DB_MAX_OVERFLOW,
            pool_pre_ping=True,
            pool_recycle=300,
            pool_timeout=10,
            echo=False,
            connect_args={
                "ssl": "require" if "digitalocean" in DATABASE_URL.lower() else "prefer",
                "timeout": 10,
                "command_timeout": 30,
            }
        )
        print(f"✅ Database: PostgreSQL (pool_size={DB_POOL_SIZE}, thread={threading.current_thread().name})")
    else:
        engine = create_async_engine(
            DATABASE_URL if DATABASE_URL.startswith("sqlite") else "sqlite+aiosqlite:///main.db",
            poolclass=NullPool,
            echo=False,
        )
        print(f"✅ Database: SQLite (thread={threading.current_thread().name})")

    return engine


def get_engine() -> AsyncEngine:
    """
    Get or create the async engine for the current thread.
    Each thread (with its own event loop) gets its own engine
    to avoid 'Future attached to a different loop' errors.
    """
    tid = threading.get_ident()
    if tid in _engines:
        return _engines[tid]

    with _lock:
        if tid not in _engines:
            _engines[tid] = _build_engine()
    return _engines[tid]


def get_session_factory() -> async_sessionmaker:
    """Get or create the async session factory for the current thread."""
    tid = threading.get_ident()
    if tid in _factories:
        return _factories[tid]

    with _lock:
        if tid not in _factories:
            _factories[tid] = async_sessionmaker(
                bind=get_engine(),
                class_=AsyncSession,
                expire_on_commit=False,
                autocommit=False,
                autoflush=False,
            )
    return _factories[tid]


def AsyncSessionLocal():
    """Create a new async session (backward-compatible with old usage)."""
    return get_session_factory()()


# =============================================================================
# Base Model Class
# =============================================================================

class Base(DeclarativeBase):
    """Base class for all SQLAlchemy models."""
    pass


# =============================================================================
# Database Initialization
# =============================================================================

async def init_db():
    """
    Initialize database tables.
    Creates all tables defined in models that inherit from Base.
    """
    eng = get_engine()
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print("✅ Database tables initialized")


async def close_db():
    """Close all database connections across all threads."""
    with _lock:
        for tid, eng in list(_engines.items()):
            try:
                await eng.dispose()
            except Exception:
                pass
        _engines.clear()
        _factories.clear()
        print("✅ Database connections closed")
