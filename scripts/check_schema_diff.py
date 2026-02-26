#!/usr/bin/env python3
"""
Schema Comparison Script: SQLite vs PostgreSQL

Compares all tables and columns between SQLite and PostgreSQL
to identify missing columns BEFORE migration.
"""

import sqlite3
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
backend_env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'backend', '.env')
load_dotenv(backend_env)

_db_url = os.getenv("DATABASE_URL", "")
POSTGRES_URL = _db_url.replace("postgresql+asyncpg://", "postgresql://")
SQLITE_PATH = os.getenv("SQLITE_DB_PATH", "main.db")

MIGRATION_ORDER = [
    'users', 'calls', 'dynamic_columns', 'dynamic_column_values',
    'call_quality_scores', 'objection_categories', 'objection_instances',
    'analysis_rules', 'analysis_tasks', 'documents', 'column_documents',
    'user_ai_config', 'chat_conversations', 'chat_messages', 'bots',
    'bot_flows', 'bot_conversations', 'bot_messages', 'instagram_chats',
    'instagram_sessions', 'instagram_bot_users', 'usage_logs', 'invoices',
    'orders', 'payment_transactions',
]


def get_sqlite_columns(table: str) -> set:
    """Get column names from SQLite table."""
    conn = sqlite3.connect(SQLITE_PATH)
    cursor = conn.cursor()
    cursor.execute(f"PRAGMA table_info({table})")
    columns = {row[1] for row in cursor.fetchall()}
    conn.close()
    return columns


async def get_postgres_columns(table: str) -> set:
    """Get column names from PostgreSQL table."""
    import asyncpg
    conn = await asyncpg.connect(POSTGRES_URL)
    try:
        rows = await conn.fetch("""
            SELECT column_name
            FROM information_schema.columns
            WHERE table_name = $1
        """, table)
        return {row['column_name'] for row in rows}
    finally:
        await conn.close()


async def check_all_tables():
    """Compare schemas for all tables."""
    print("=" * 70)
    print("Schema Comparison: SQLite vs PostgreSQL")
    print("=" * 70)
    print(f"SQLite: {SQLITE_PATH}")
    print(f"PostgreSQL: {POSTGRES_URL[:50]}...")
    print()

    all_missing = {}
    all_extra = {}

    for table in MIGRATION_ORDER:
        sqlite_cols = get_sqlite_columns(table)
        if not sqlite_cols:
            print(f"⚠️  {table}: Not found in SQLite")
            continue

        try:
            pg_cols = await get_postgres_columns(table)
        except Exception as e:
            print(f"❌ {table}: PostgreSQL error - {e}")
            continue

        if not pg_cols:
            print(f"❌ {table}: Not found in PostgreSQL")
            continue

        missing_in_pg = sqlite_cols - pg_cols
        extra_in_pg = pg_cols - sqlite_cols

        if missing_in_pg or extra_in_pg:
            print(f"\n📋 {table}:")
            if missing_in_pg:
                print(f"   ❌ Missing in PostgreSQL: {', '.join(sorted(missing_in_pg))}")
                all_missing[table] = missing_in_pg
            if extra_in_pg:
                print(f"   ➕ Extra in PostgreSQL: {', '.join(sorted(extra_in_pg))}")
                all_extra[table] = extra_in_pg
        else:
            print(f"✅ {table}: OK ({len(sqlite_cols)} columns)")

    # Generate SQL to fix
    if all_missing:
        print("\n" + "=" * 70)
        print("🔧 SQL to add missing columns:")
        print("=" * 70)

        for table, cols in all_missing.items():
            for col in sorted(cols):
                # Guess column type based on name
                if col.endswith('_at') or col.endswith('_date'):
                    col_type = "TIMESTAMP"
                elif col.endswith('_id'):
                    col_type = "INTEGER"
                elif col.startswith('is_') or col.startswith('was_') or col.startswith('enable_'):
                    col_type = "BOOLEAN DEFAULT FALSE"
                elif col in ['id']:
                    col_type = "SERIAL PRIMARY KEY"
                elif col in ['settings', 'variables', 'metadata', 'nodes', 'edges', 'list_options']:
                    col_type = "JSONB"
                else:
                    col_type = "TEXT"

                print(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} {col_type};")

        print("\n-- Run this in psql or DBeaver to fix the schema")

    return all_missing


if __name__ == "__main__":
    missing = asyncio.run(check_all_tables())

    if missing:
        print(f"\n⚠️  Found {sum(len(v) for v in missing.values())} missing columns in {len(missing)} tables")
        sys.exit(1)
    else:
        print("\n✅ All schemas match!")
        sys.exit(0)
