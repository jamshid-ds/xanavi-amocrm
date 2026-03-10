#!/usr/bin/env python3
"""
Migration: Add user_agents table for multi-agent chatbot system

This table stores AI agents at the user level, allowing them to be
used across multiple bots via the AgentRouter node in bot flows.
"""

import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv

# Load from project root/.env
project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(project_root, '.env'))


def migrate_sqlite():
    """Add user_agents table to SQLite."""
    from database import get_db

    with get_db() as conn:
        cursor = conn.cursor()

        # Check if table already exists
        cursor.execute("""
            SELECT name FROM sqlite_master
            WHERE type='table' AND name='user_agents'
        """)
        if cursor.fetchone():
            print("SQLite: user_agents table already exists")
            return

        print("SQLite: Creating user_agents table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS user_agents (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

                -- Basic info
                name TEXT NOT NULL,
                description TEXT,
                icon TEXT DEFAULT 'brain',

                -- LLM settings
                system_prompt TEXT NOT NULL,
                temperature REAL DEFAULT 0.4,
                max_tokens INTEGER DEFAULT 1024,

                -- Variables to include (JSON arrays)
                variables TEXT DEFAULT '[]',
                memory_variables TEXT DEFAULT '[]',

                -- RAG settings
                use_rag INTEGER DEFAULT 0,
                rag_top_k INTEGER DEFAULT 3,

                -- Intent classification
                intent_keywords TEXT DEFAULT '[]',
                intent_description TEXT,

                -- Status
                is_active INTEGER DEFAULT 1,
                is_default INTEGER DEFAULT 0,

                -- Metadata
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        cursor.execute("CREATE INDEX IF NOT EXISTS idx_user_agents_user_id ON user_agents(user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_user_agents_is_active ON user_agents(is_active)")

        conn.commit()
        print("SQLite: user_agents table created successfully")


async def migrate_postgres():
    """Add user_agents table to PostgreSQL."""
    import asyncpg

    database_url = os.getenv("DATABASE_URL", "")
    if not database_url:
        print("PostgreSQL: DATABASE_URL not set, skipping")
        return

    # Convert SQLAlchemy URL to asyncpg format
    postgres_url = database_url.replace("postgresql+asyncpg://", "postgresql://")

    conn = await asyncpg.connect(postgres_url)

    try:
        # Check if table exists
        exists = await conn.fetchval("""
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'user_agents'
            )
        """)

        if exists:
            print("PostgreSQL: user_agents table already exists")
            return

        print("PostgreSQL: Creating user_agents table...")

        await conn.execute("""
            CREATE TABLE IF NOT EXISTS user_agents (
                id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

                -- Basic info
                name VARCHAR(255) NOT NULL,
                description TEXT,
                icon VARCHAR(50) DEFAULT 'brain',

                -- LLM settings
                system_prompt TEXT NOT NULL,
                temperature DOUBLE PRECISION DEFAULT 0.4,
                max_tokens INTEGER DEFAULT 1024,

                -- Variables to include (keys from bot.variables)
                variables JSONB DEFAULT '[]',
                memory_variables JSONB DEFAULT '[]',

                -- RAG settings
                use_rag BOOLEAN DEFAULT FALSE,
                rag_top_k INTEGER DEFAULT 3,

                -- Intent classification
                intent_keywords JSONB DEFAULT '[]',
                intent_description TEXT,

                -- Status
                is_active BOOLEAN DEFAULT TRUE,
                is_default BOOLEAN DEFAULT FALSE,

                -- Metadata
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        await conn.execute("CREATE INDEX IF NOT EXISTS idx_user_agents_user_id ON user_agents(user_id)")
        await conn.execute("CREATE INDEX IF NOT EXISTS idx_user_agents_is_active ON user_agents(is_active)")

        print("PostgreSQL: user_agents table created successfully")

    finally:
        await conn.close()


def migrate():
    """Run migration for both SQLite and PostgreSQL."""
    import asyncio

    print("=" * 60)
    print("Migration: Add user_agents table")
    print("=" * 60)

    # SQLite
    try:
        migrate_sqlite()
    except Exception as e:
        print(f"SQLite migration failed: {e}")

    # PostgreSQL
    try:
        asyncio.run(migrate_postgres())
    except Exception as e:
        print(f"PostgreSQL migration failed: {e}")

    print("=" * 60)
    print("Migration complete!")


if __name__ == "__main__":
    migrate()
