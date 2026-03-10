"""
Database Session Management

Provides async session context managers and FastAPI dependencies.

Usage in FastAPI routes:
    from backend.db import get_db_session
    from sqlalchemy.ext.asyncio import AsyncSession
    from sqlalchemy import select
    from backend.db.models import User

    @router.get("/users/{user_id}")
    async def get_user(
        user_id: int,
        db: AsyncSession = Depends(get_db_session)
    ):
        result = await db.execute(select(User).where(User.id == user_id))
        user = result.scalar_one_or_none()
        return user

Usage with context manager:
    from backend.db import get_async_db

    async def my_function():
        async with get_async_db() as session:
            result = await session.execute(select(User))
            users = result.scalars().all()
"""

from contextlib import asynccontextmanager
from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession
from backend.db.base import AsyncSessionLocal


@asynccontextmanager
async def get_async_db() -> AsyncGenerator[AsyncSession, None]:
    """
    Async context manager for database sessions.

    Handles commit on success, rollback on exception, and proper cleanup.

    Usage:
        async with get_async_db() as session:
            result = await session.execute(select(User))
            users = result.scalars().all()
            # Auto-commits on exit if no exception
    """
    session = AsyncSessionLocal()
    try:
        yield session
        await session.commit()
    except Exception:
        await session.rollback()
        raise
    finally:
        await session.close()


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI dependency for database session injection.

    Usage in route handlers:
        @router.get("/users")
        async def get_users(db: AsyncSession = Depends(get_db_session)):
            result = await db.execute(select(User))
            return result.scalars().all()
    """
    async with get_async_db() as session:
        yield session


# =============================================================================
# Transaction Helpers
# =============================================================================

@asynccontextmanager
async def get_transaction() -> AsyncGenerator[AsyncSession, None]:
    """
    Context manager for explicit transaction control.

    Use when you need nested transactions or savepoints.

    Usage:
        async with get_transaction() as session:
            # All operations in this block are in a transaction
            await session.execute(...)
            await session.execute(...)
            # Commits only if all operations succeed
    """
    session = AsyncSessionLocal()
    async with session.begin():
        try:
            yield session
        except Exception:
            raise


async def execute_in_transaction(func, *args, **kwargs):
    """
    Execute a function within a database transaction.

    Args:
        func: Async function that takes session as first argument
        *args, **kwargs: Additional arguments to pass to func

    Returns:
        Result of the function

    Example:
        async def create_user(session, username, email):
            user = User(username=username, email=email)
            session.add(user)
            return user

        user = await execute_in_transaction(create_user, "john", "john@example.com")
    """
    async with get_async_db() as session:
        return await func(session, *args, **kwargs)
