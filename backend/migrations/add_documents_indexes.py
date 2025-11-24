#!/usr/bin/env python3
"""
Migration: Add indexes to documents table for better performance

Run this to optimize document queries:
    python backend/migrations/add_documents_indexes.py
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db


def run_migration():
    """Add indexes to documents table"""
    print("📊 Adding indexes to documents table...")

    with get_db() as conn:
        cursor = conn.cursor()

        # Read SQL migration file
        sql_file = os.path.join(os.path.dirname(__file__), 'add_documents_indexes.sql')

        with open(sql_file, 'r') as f:
            sql_script = f.read()

        # Execute migration
        cursor.executescript(sql_script)
        conn.commit()

        # Verify indexes
        cursor.execute("""
            SELECT name FROM sqlite_master
            WHERE type='index' AND tbl_name='documents'
            ORDER BY name
        """)

        indexes = cursor.fetchall()

        print("\n✅ Migration completed successfully!\n")
        print(f"📋 Documents table indexes ({len(indexes)}):")
        for idx in indexes:
            print(f"   - {idx[0]}")

        # Show table stats
        cursor.execute("SELECT COUNT(*) FROM documents")
        total_docs = cursor.fetchone()[0]
        print(f"\n📄 Total documents: {total_docs}")


if __name__ == "__main__":
    try:
        run_migration()
    except Exception as e:
        print(f"❌ Migration failed: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
