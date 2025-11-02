#!/usr/bin/env python3
"""
Migration: Add number_format field to dynamic_columns table
"""

import sqlite3
import sys
import os

# Add parent directory to path to import database module
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database import get_db


def migrate():
    """Add number_format field to dynamic_columns"""
    print("🔄 Starting migration: add number_format field")

    with get_db() as conn:
        cursor = conn.cursor()

        # Check if column already exists
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        columns = [col[1] for col in cursor.fetchall()]

        if 'number_format' in columns:
            print("✅ number_format field already exists, skipping migration")
            return

        print("📝 Adding number_format field to dynamic_columns table...")

        try:
            # Add number_format field with default 'plain'
            cursor.execute("""
                ALTER TABLE dynamic_columns
                ADD COLUMN number_format TEXT DEFAULT 'plain'
            """)

            conn.commit()
            print("✅ Migration completed successfully!")
            print("   Added number_format field with default value 'plain'")

        except Exception as e:
            print(f"❌ Migration failed: {e}")
            conn.rollback()
            raise


if __name__ == "__main__":
    migrate()
