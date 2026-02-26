"""
SQLAlchemy Database Configuration

Supports:
- PostgreSQL (production) via asyncpg
- SQLite (development/legacy) via aiosqlite

Environment Variables:
- DATABASE_URL: Connection string (postgresql+asyncpg://... or sqlite+aiosqlite://...)
- USE_POSTGRES: Set to "true" to enable PostgreSQL mode
- DB_POOL_SIZE: Connection pool size (default: 20)
- DB_MAX_OVERFLOW: Max overflow connections (default: 10)
"""

import os
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv

# Load .env from backend folder (parent of db/)
env_path = Path(__file__).parent.parent / ".env"
load_dotenv(dotenv_path=env_path)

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
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "20"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "10"))
ENVIRONMENT = os.getenv("ENVIRONMENT", "development")


# =============================================================================
# Engine Configuration
# =============================================================================

def create_engine() -> AsyncEngine:
    """
    Create async database engine with appropriate configuration.

    Returns:
        Configured AsyncEngine instance
    """
    if USE_POSTGRES and DATABASE_URL.startswith("postgresql"):
        # Remove sslmode from URL (asyncpg uses 'ssl' in connect_args instead)
        import re
        clean_url = re.sub(r'[?&]sslmode=[^&]*', '', DATABASE_URL)
        # Clean up trailing ? or & if needed
        clean_url = re.sub(r'\?$', '', clean_url)
        clean_url = re.sub(r'\?&', '?', clean_url)

        # PostgreSQL configuration (production)
        engine = create_async_engine(
            clean_url,
            pool_size=DB_POOL_SIZE,
            max_overflow=DB_MAX_OVERFLOW,
            pool_pre_ping=True,
            pool_recycle=3600,  # Recycle connections after 1 hour
            echo=ENVIRONMENT == "development",
            connect_args={
                "ssl": "require" if "digitalocean" in DATABASE_URL.lower() else "prefer",
                "server_settings": {
                    "statement_timeout": "30000",  # 30 second query timeout
                }
            }
        )
        print(f"✅ Database: PostgreSQL (pool_size={DB_POOL_SIZE})")
    else:
        # SQLite configuration (development/legacy)
        engine = create_async_engine(
            DATABASE_URL if DATABASE_URL.startswith("sqlite") else "sqlite+aiosqlite:///main.db",
            poolclass=NullPool,  # SQLite doesn't need pooling
            echo=ENVIRONMENT == "development",
        )
        print("✅ Database: SQLite (async mode)")

    return engine


# Global engine instance
engine: AsyncEngine = create_engine()


# =============================================================================
# Session Factory
# =============================================================================

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


# =============================================================================
# Base Model Class
# =============================================================================

class Base(DeclarativeBase):
    """
    Base class for all SQLAlchemy models.

    All models should inherit from this class:

        from backend.db.base import Base

        class User(Base):
            __tablename__ = "users"
            ...
    """
    pass


# =============================================================================
# Database Initialization
# =============================================================================

async def init_db():
    """
    Initialize database tables.

    This creates all tables defined in models that inherit from Base.
    Should be called on application startup.
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print("✅ Database tables initialized")


async def close_db():
    """
    Close database connections.

    Should be called on application shutdown.
    """
    await engine.dispose()
    print("✅ Database connections closed")
