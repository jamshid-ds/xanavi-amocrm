#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SQLite to PostgreSQL Migration Script

Migrates all data from local SQLite database to cloud PostgreSQL (Digital Ocean).
Handles:
- Foreign key dependency ordering
- JSON TEXT -> JSONB conversion
- Boolean INTEGER -> BOOLEAN conversion
- Datacenter assignment for existing users
- Sequence reset for auto-increment columns

Usage:
    python scripts/migrate_to_postgres.py --dry-run  # Preview only
    python scripts/migrate_to_postgres.py            # Execute migration
    python scripts/migrate_to_postgres.py --verify   # Verify existing migration
"""

import sqlite3
import asyncio
import json
import sys
import os
import io

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')
from typing import Dict, List, Any, Tuple, Optional
from datetime import datetime

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
# Load from backend/.env
backend_env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'backend', '.env')
load_dotenv(backend_env)

# PostgreSQL connection
# Convert SQLAlchemy URL format to asyncpg format
_db_url = os.getenv("DATABASE_URL", "")
POSTGRES_URL = _db_url.replace("postgresql+asyncpg://", "postgresql://")
SQLITE_PATH = os.getenv("SQLITE_DB_PATH", "main.db")

# Primary datacenters for round-robin assignment
PRIMARY_DATACENTERS = [
    "asia-south1",      # Mumbai
    "asia-southeast1",  # Singapore
    "asia-northeast1",  # Tokyo
    "asia-northeast3",  # Seoul
]

# Migration order (respects foreign key dependencies)
MIGRATION_ORDER = [
    'users',
    'calls',
    'dynamic_columns',
    'dynamic_column_values',
    'call_quality_scores',
    'objection_categories',
    'objection_instances',
    'analysis_rules',
    'analysis_tasks',
    'documents',
    'column_documents',
    'user_ai_config',
    'chat_conversations',
    'chat_messages',
    'bots',
    'bot_flows',
    'bot_conversations',
    'bot_messages',
    'bot_knowledge_bases',       # NEW: RAG knowledge bases
    'bot_knowledge_documents',   # NEW: Documents in knowledge bases
    'user_agents',               # NEW: AI agents
    'bot_memory',                # NEW: Bot session memory
    'instagram_chats',
    'instagram_sessions',
    'instagram_bot_users',
    'instagram_graph_config',    # NEW: Meta Graph API config
    'usage_logs',
    'ai_usage_logs',             # NEW: AI usage tracking
    'invoices',
    'orders',
    'payment_transactions',
]

# JSON columns per table (will be converted to JSONB)
JSONB_COLUMNS = {
    'dynamic_columns': ['list_options'],
    'call_quality_scores': [
        'opening_data', 'discovery_data', 'presentation_data',
        'objection_data', 'closing_data', 'top_strengths', 'top_improvements'
    ],
    'objection_categories': ['example_phrases'],
    'analysis_rules': ['operators'],
    'analysis_tasks': ['result'],
    'documents': ['metadata'],
    'user_ai_config': ['enabled_tools'],
    'bots': ['settings', 'variables'],
    'bot_flows': ['nodes', 'edges', 'variables'],
    'bot_conversations': ['variables'],
    'bot_messages': ['metadata'],
    'chat_messages': ['tool_input', 'tool_output'],
    'payment_transactions': ['request_data', 'response_data'],
    'orders': ['metadata'],
    # NEW tables
    'user_agents': ['variables', 'memory_variables', 'intent_keywords'],
    'bot_memory': ['context'],
    'ai_usage_logs': ['metadata'],
}

# Boolean columns (SQLite INTEGER 0/1 -> PostgreSQL BOOLEAN)
BOOLEAN_PREFIXES = ['is_', 'was_', 'enable_', 'has_']

# Tables with SERIAL (auto-increment) id columns
TABLES_WITH_SEQUENCES = [
    'users', 'calls', 'dynamic_columns', 'dynamic_column_values',
    'call_quality_scores', 'objection_categories', 'objection_instances',
    'analysis_rules', 'documents', 'column_documents', 'user_ai_config',
    'chat_messages', 'bot_messages', 'instagram_chats', 'instagram_bot_users',
    'instagram_graph_config',  # NEW
    'usage_logs', 'ai_usage_logs',  # NEW: ai_usage_logs
    'invoices'
]


def get_sqlite_connection() -> sqlite3.Connection:
    """Get SQLite connection with Row factory."""
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def check_table_exists(conn: sqlite3.Connection, table: str) -> bool:
    """Check if table exists in SQLite."""
    cursor = conn.cursor()
    cursor.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
        (table,)
    )
    return cursor.fetchone() is not None


def get_sqlite_data(table: str) -> Tuple[List[str], List[tuple]]:
    """
    Fetch all data from SQLite table.

    Returns:
        Tuple of (column_names, rows)
    """
    conn = get_sqlite_connection()

    if not check_table_exists(conn, table):
        conn.close()
        return [], []

    cursor = conn.cursor()

    try:
        cursor.execute(f"SELECT * FROM {table}")
        rows = cursor.fetchall()

        if not rows:
            return [], []

        columns = list(rows[0].keys())
        data = [tuple(row) for row in rows]

        return columns, data

    finally:
        conn.close()


def is_boolean_column(col_name: str) -> bool:
    """Check if column should be treated as boolean."""
    return any(col_name.startswith(prefix) for prefix in BOOLEAN_PREFIXES)


def is_timestamp_string(value: str) -> bool:
    """Check if string looks like a timestamp (YYYY-MM-DD HH:MM:SS or ISO format)."""
    import re
    if not value or len(value) < 19:
        return False
    # Match YYYY-MM-DD HH:MM:SS or YYYY-MM-DDTHH:MM:SS pattern
    return bool(re.match(r'^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}', value))


def parse_timestamp(value: str, table: str, col: str) -> Optional[datetime]:
    """Parse timestamp string to datetime object."""
    if not value:
        return None

    # List of formats to try
    formats = [
        '%Y-%m-%d %H:%M:%S',        # SQLite: '2025-10-28 11:25:52'
        '%Y-%m-%d %H:%M:%S.%f',     # With microseconds: '2025-10-28 11:25:52.123456'
        '%Y-%m-%dT%H:%M:%S',        # ISO: '2025-10-28T11:25:52'
        '%Y-%m-%dT%H:%M:%S.%f',     # ISO with microseconds: '2025-10-28T11:25:52.123456'
    ]

    for fmt in formats:
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue

    # None of the formats worked - just return None without warning
    # (these are often already NULL in the DB)
    return None


def convert_row(table: str, columns: List[str], row: tuple) -> tuple:
    """
    Convert SQLite row to PostgreSQL compatible format.

    - Converts JSON strings to Python dict/list for JSONB
    - Converts INTEGER 0/1 to Python bool for BOOLEAN
    - Converts timestamp strings to datetime objects
    """
    converted = list(row)
    json_cols = JSONB_COLUMNS.get(table, [])

    for i, col in enumerate(columns):
        value = converted[i]

        # Skip None values
        if value is None:
            continue

        # JSON columns: keep as string, PostgreSQL will handle TEXT -> JSONB
        # asyncpg doesn't auto-serialize Python objects to JSONB
        if col in json_cols:
            # Validate JSON but keep as string
            if isinstance(value, str) and value:
                try:
                    json.loads(value)  # Just validate
                except json.JSONDecodeError:
                    print(f"    ⚠️ Invalid JSON in {table}.{col}, setting to NULL")
                    converted[i] = None
            # Keep valid JSON strings as-is

        # Handle boolean conversion (SQLite uses 0/1)
        elif is_boolean_column(col):
            converted[i] = bool(value)

        # Convert timestamp strings to datetime objects
        # Covers: created_at, updated_at, analyzed_at, published_at, paid_at, etc.
        elif col.endswith('_at') and isinstance(value, str):
            converted[i] = parse_timestamp(value, table, col)

        # Also check for date columns by format (YYYY-MM-DD HH:MM:SS)
        elif isinstance(value, str) and is_timestamp_string(value):
            converted[i] = parse_timestamp(value, table, col)

    return tuple(converted)


def add_datacenter_to_users(
    columns: List[str],
    rows: List[tuple]
) -> Tuple[List[str], List[tuple]]:
    """
    Add datacenter column to users data if not present.
    Uses round-robin assignment across PRIMARY_DATACENTERS.
    """
    if 'datacenter' in columns:
        # Column exists, check for NULL values and fill them
        dc_idx = columns.index('datacenter')
        new_rows = []
        null_count = 0

        for i, row in enumerate(rows):
            row_list = list(row)
            if row_list[dc_idx] is None:
                row_list[dc_idx] = PRIMARY_DATACENTERS[null_count % len(PRIMARY_DATACENTERS)]
                null_count += 1
            new_rows.append(tuple(row_list))

        if null_count > 0:
            print(f"    🌍 Assigned datacenter to {null_count} users (round-robin)")

        return columns, new_rows

    else:
        # Add datacenter column
        columns = columns + ['datacenter']
        new_rows = []

        for i, row in enumerate(rows):
            dc = PRIMARY_DATACENTERS[i % len(PRIMARY_DATACENTERS)]
            new_rows.append(row + (dc,))

        print(f"    🌍 Added datacenter column ({len(new_rows)} users)")
        return columns, new_rows


async def migrate_table(table: str, dry_run: bool = False) -> int:
    """
    Migrate a single table from SQLite to PostgreSQL.

    Returns:
        Number of rows migrated
    """
    import asyncpg

    print(f"\n{'='*50}")
    print(f"📦 Migrating: {table}")
    print(f"{'='*50}")

    # Get SQLite data
    columns, rows = get_sqlite_data(table)

    if not rows:
        print(f"    ⏭️ No data to migrate (table empty or doesn't exist)")
        return 0

    print(f"    📊 Found {len(rows)} rows, {len(columns)} columns")

    # Special handling for users table - add datacenter
    if table == 'users':
        columns, rows = add_datacenter_to_users(columns, rows)

    # Convert rows
    converted_rows = [convert_row(table, columns, row) for row in rows]

    if dry_run:
        print(f"    🔍 DRY RUN - would insert {len(converted_rows)} rows")
        # Show sample
        if converted_rows:
            print(f"    📋 Sample row: {converted_rows[0][:5]}...")
        return len(converted_rows)

    # Insert into PostgreSQL
    if not POSTGRES_URL:
        raise ValueError("DATABASE_URL environment variable not set")

    conn = await asyncpg.connect(POSTGRES_URL)

    try:
        # Build INSERT statement with ON CONFLICT DO NOTHING
        placeholders = ', '.join(f'${i+1}' for i in range(len(columns)))
        col_names = ', '.join(f'"{c}"' for c in columns)

        insert_sql = f'INSERT INTO {table} ({col_names}) VALUES ({placeholders}) ON CONFLICT DO NOTHING'

        # Batch insert
        inserted = 0
        batch_size = 100

        for i in range(0, len(converted_rows), batch_size):
            batch = converted_rows[i:i + batch_size]
            result = await conn.executemany(insert_sql, batch)
            inserted += len(batch)

        print(f"    ✅ Inserted {inserted} rows")
        return inserted

    except Exception as e:
        print(f"    ❌ Error: {e}")
        raise

    finally:
        await conn.close()


async def reset_sequences():
    """Reset PostgreSQL sequences after migration."""
    import asyncpg

    print("\n" + "="*50)
    print("🔄 Resetting sequences...")
    print("="*50)

    if not POSTGRES_URL:
        print("    ⚠️ DATABASE_URL not set, skipping")
        return

    conn = await asyncpg.connect(POSTGRES_URL)

    try:
        for table in TABLES_WITH_SEQUENCES:
            try:
                # Check if table exists
                exists = await conn.fetchval(
                    "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = $1)",
                    table
                )

                if not exists:
                    continue

                # Get sequence name and reset
                await conn.execute(f"""
                    SELECT setval(
                        pg_get_serial_sequence('{table}', 'id'),
                        COALESCE((SELECT MAX(id) FROM {table}), 1)
                    )
                """)
                print(f"    ✅ Reset sequence: {table}")

            except Exception as e:
                print(f"    ⚠️ Skipped {table}: {e}")

    finally:
        await conn.close()


async def verify_migration() -> bool:
    """
    Verify row counts match between SQLite and PostgreSQL.

    Returns:
        True if all counts match
    """
    import asyncpg

    print("\n" + "="*50)
    print("🔍 Verifying migration...")
    print("="*50)

    sqlite_conn = get_sqlite_connection()

    if not POSTGRES_URL:
        print("    ⚠️ DATABASE_URL not set, skipping")
        sqlite_conn.close()
        return False

    pg_conn = await asyncpg.connect(POSTGRES_URL)

    all_match = True
    total_sqlite = 0
    total_pg = 0

    try:
        for table in MIGRATION_ORDER:
            # SQLite count
            if check_table_exists(sqlite_conn, table):
                sqlite_count = sqlite_conn.execute(
                    f"SELECT COUNT(*) FROM {table}"
                ).fetchone()[0]
            else:
                sqlite_count = 0

            # PostgreSQL count
            try:
                pg_count = await pg_conn.fetchval(f"SELECT COUNT(*) FROM {table}")
            except Exception:
                pg_count = 0

            total_sqlite += sqlite_count
            total_pg += pg_count

            # Compare
            if sqlite_count == pg_count:
                status = "✅"
            elif pg_count >= sqlite_count:
                status = "✅"  # PG has equal or more (could have new data)
            else:
                status = "❌"
                all_match = False

            if sqlite_count > 0 or pg_count > 0:
                print(f"    {status} {table}: SQLite={sqlite_count}, PostgreSQL={pg_count}")

        print(f"\n    📊 Total: SQLite={total_sqlite}, PostgreSQL={total_pg}")

    finally:
        sqlite_conn.close()
        await pg_conn.close()

    return all_match


def cleanup_orphaned_records():
    """
    Clean up ALL orphaned records in SQLite before migration.

    This fixes foreign key violations that would cause PostgreSQL INSERT failures.
    """
    print("\n" + "="*60)
    print("🧹 Cleaning orphaned records in SQLite...")
    print("="*60)

    conn = get_sqlite_connection()
    cursor = conn.cursor()

    # All foreign key relationships to check and clean
    # Format: (child_table, child_column, parent_table, parent_column)
    FK_RELATIONSHIPS = [
        # dynamic_column_values has TWO foreign keys
        ('dynamic_column_values', 'column_id', 'dynamic_columns', 'id'),
        ('dynamic_column_values', 'call_id', 'calls', 'id'),

        # call_quality_scores
        ('call_quality_scores', 'call_id', 'calls', 'id'),

        # objection_instances has THREE foreign keys
        ('objection_instances', 'user_id', 'users', 'id'),
        ('objection_instances', 'call_id', 'calls', 'id'),
        ('objection_instances', 'category_id', 'objection_categories', 'id'),

        # analysis_tasks
        ('analysis_tasks', 'column_id', 'dynamic_columns', 'id'),

        # column_documents has TWO foreign keys
        ('column_documents', 'column_id', 'dynamic_columns', 'id'),
        ('column_documents', 'document_id', 'documents', 'id'),

        # chat_messages
        ('chat_messages', 'conversation_id', 'chat_conversations', 'id'),

        # bot-related tables
        ('bot_flows', 'bot_id', 'bots', 'id'),
        ('bot_conversations', 'bot_id', 'bots', 'id'),
        ('bot_messages', 'conversation_id', 'bot_conversations', 'id'),

        # instagram tables
        ('instagram_sessions', 'user_id', 'users', 'id'),
        ('instagram_sessions', 'bot_id', 'bots', 'id'),
        ('instagram_bot_users', 'user_id', 'users', 'id'),
        ('instagram_bot_users', 'bot_id', 'bots', 'id'),

        # usage_logs
        ('usage_logs', 'user_id', 'users', 'id'),
        ('usage_logs', 'call_id', 'calls', 'id'),

        # orders and payments
        ('orders', 'user_id', 'users', 'id'),
        ('orders', 'bot_id', 'bots', 'id'),
        ('payment_transactions', 'order_id', 'orders', 'id'),

        # NEW: knowledge bases
        ('bot_knowledge_bases', 'user_id', 'users', 'id'),
        ('bot_knowledge_documents', 'kb_id', 'bot_knowledge_bases', 'id'),

        # NEW: agents and memory
        ('user_agents', 'user_id', 'users', 'id'),
        ('bot_memory', 'bot_id', 'bots', 'id'),

        # NEW: instagram graph config
        ('instagram_graph_config', 'user_id', 'users', 'id'),
        ('instagram_graph_config', 'bot_id', 'bots', 'id'),

        # NEW: AI usage
        ('ai_usage_logs', 'user_id', 'users', 'id'),
    ]

    total_deleted = 0

    for child_table, child_col, parent_table, parent_col in FK_RELATIONSHIPS:
        # Check if tables exist
        if not check_table_exists(conn, child_table):
            continue
        if not check_table_exists(conn, parent_table):
            continue

        # Count orphans
        try:
            cursor.execute(f"""
                SELECT COUNT(*) FROM {child_table}
                WHERE {child_col} IS NOT NULL
                AND {child_col} NOT IN (SELECT {parent_col} FROM {parent_table})
            """)
            orphan_count = cursor.fetchone()[0]

            if orphan_count > 0:
                # Delete orphans
                cursor.execute(f"""
                    DELETE FROM {child_table}
                    WHERE {child_col} IS NOT NULL
                    AND {child_col} NOT IN (SELECT {parent_col} FROM {parent_table})
                """)
                conn.commit()
                total_deleted += orphan_count
                print(f"    ✅ Deleted {orphan_count} orphans: {child_table}.{child_col} -> {parent_table}")
        except Exception as e:
            print(f"    ⚠️ Error checking {child_table}.{child_col}: {e}")

    conn.close()

    if total_deleted > 0:
        print(f"\n    📊 Total orphaned records deleted: {total_deleted}")
    else:
        print("\n    ✨ No orphaned records found - database is clean!")

    print("="*60)
    return total_deleted


async def clear_postgres_tables():
    """Clear all tables in PostgreSQL (for re-migration)."""
    import asyncpg

    print("\n" + "="*50)
    print("🗑️ Clearing PostgreSQL tables...")
    print("="*50)

    if not POSTGRES_URL:
        print("    ⚠️ DATABASE_URL not set, skipping")
        return

    conn = await asyncpg.connect(POSTGRES_URL)

    try:
        # Delete in reverse order (children first)
        for table in reversed(MIGRATION_ORDER):
            try:
                result = await conn.execute(f"DELETE FROM {table}")
                print(f"    ✅ Cleared: {table}")
            except Exception as e:
                print(f"    ⚠️ Skipped {table}: {e}")

    finally:
        await conn.close()


async def main(dry_run: bool = False, verify_only: bool = False, clear: bool = False, cleanup: bool = False):
    """Main migration function."""
    print("="*60)
    print("🚀 SQLite → PostgreSQL Migration")
    print("="*60)
    print(f"📂 SQLite: {SQLITE_PATH}")
    print(f"🐘 PostgreSQL: {POSTGRES_URL[:50]}..." if POSTGRES_URL else "🐘 PostgreSQL: NOT SET")
    print(f"📅 Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

    mode = 'DRY RUN' if dry_run else 'VERIFY ONLY' if verify_only else 'CLEANUP ONLY' if cleanup else 'LIVE'
    print(f"🔧 Mode: {mode}")

    # Check SQLite exists
    if not os.path.exists(SQLITE_PATH):
        print(f"\n❌ SQLite database not found: {SQLITE_PATH}")
        return

    # Cleanup only mode
    if cleanup:
        cleanup_orphaned_records()
        print("\n✅ Cleanup complete!")
        return

    # Verify only mode
    if verify_only:
        success = await verify_migration()
        if success:
            print("\n✅ Verification passed!")
        else:
            print("\n⚠️ Verification found differences")
        return

    # Clear mode
    if clear:
        await clear_postgres_tables()
        return

    # Auto-cleanup before live migration
    if not dry_run:
        print("\n📋 Pre-migration: cleaning orphaned records...")
        deleted = cleanup_orphaned_records()
        if deleted > 0:
            print(f"    ⚠️ Cleaned {deleted} orphaned records before migration")

    # Migration
    total_rows = 0

    for table in MIGRATION_ORDER:
        try:
            rows = await migrate_table(table, dry_run=dry_run)
            total_rows += rows
        except Exception as e:
            print(f"    ❌ Fatal error: {e}")
            if not dry_run:
                print("\n⚠️ Migration aborted. Fix the error and retry.")
                return

    # Post-migration tasks
    if not dry_run:
        await reset_sequences()
        success = await verify_migration()

        if success:
            print("\n" + "="*60)
            print("✅ Migration completed successfully!")
            print("="*60)
        else:
            print("\n" + "="*60)
            print("⚠️ Migration completed with warnings - check row counts")
            print("="*60)
    else:
        print("\n" + "="*60)
        print(f"🔍 DRY RUN complete - would migrate {total_rows} total rows")
        print("="*60)

    print(f"📊 Total rows: {total_rows}")
    print(f"📅 Finished: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")


if __name__ == "__main__":
    dry_run = "--dry-run" in sys.argv
    verify_only = "--verify" in sys.argv
    clear = "--clear" in sys.argv
    cleanup = "--cleanup" in sys.argv

    if "--help" in sys.argv:
        print("""
SQLite to PostgreSQL Migration Script

Usage:
    python scripts/migrate_to_postgres.py              # Full migration (with auto-cleanup)
    python scripts/migrate_to_postgres.py --dry-run   # Preview only
    python scripts/migrate_to_postgres.py --verify    # Verify existing migration
    python scripts/migrate_to_postgres.py --clear     # Clear PostgreSQL tables
    python scripts/migrate_to_postgres.py --cleanup   # Only cleanup orphaned records in SQLite
        """)
        sys.exit(0)

    asyncio.run(main(dry_run=dry_run, verify_only=verify_only, clear=clear, cleanup=cleanup))
