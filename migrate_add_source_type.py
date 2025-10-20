#!/usr/bin/env python3
"""
Database migration: Add source_type column to calls table
Run this on the server: python migrate_add_source_type.py
"""

import sqlite3
import sys

DB_PATH = "main.db"

def migrate():
    """Add source_type column if not exists"""
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        # Check if column exists
        cursor.execute("PRAGMA table_info(calls)")
        columns = [row[1] for row in cursor.fetchall()]

        if 'source_type' in columns:
            print("✅ source_type column already exists")
            return

        print("📝 Adding source_type column...")

        # Add column
        cursor.execute("""
            ALTER TABLE calls
            ADD COLUMN source_type TEXT DEFAULT 'call'
        """)

        conn.commit()
        print("✅ Migration completed successfully!")

        # Verify
        cursor.execute("PRAGMA table_info(calls)")
        columns = [row[1] for row in cursor.fetchall()]
        print(f"📊 Current columns: {', '.join(columns)}")

        conn.close()

    except Exception as e:
        print(f"❌ Migration failed: {e}")
        sys.exit(1)

if __name__ == "__main__":
    migrate()
