#!/usr/bin/env python3
"""
Migration: Add summary field to dynamic_columns table
"""

import sqlite3

DB_PATH = "main.db"

def migrate():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    try:
        # Check if summary column already exists
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        columns = [col[1] for col in cursor.fetchall()]

        if 'summary' not in columns:
            print("Adding summary column to dynamic_columns...")
            cursor.execute("""
                ALTER TABLE dynamic_columns
                ADD COLUMN summary TEXT
            """)
            conn.commit()
            print("✅ Migration completed successfully")
        else:
            print("⚠️  Column 'summary' already exists, skipping migration")

    except Exception as e:
        print(f"❌ Migration failed: {e}")
        conn.rollback()
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    migrate()
