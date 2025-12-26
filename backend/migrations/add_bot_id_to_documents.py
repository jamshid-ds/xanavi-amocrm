#!/usr/bin/env python3
"""
Migration: Add bot_id column to documents table
This allows documents to be associated with specific bots for RAG functionality.
"""

import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'main.db')


def migrate():
    """Add bot_id column to documents table"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    try:
        # Check if column already exists
        cursor.execute("PRAGMA table_info(documents)")
        columns = [col[1] for col in cursor.fetchall()]

        if 'bot_id' not in columns:
            print("Adding bot_id column to documents table...")
            cursor.execute("""
                ALTER TABLE documents ADD COLUMN bot_id TEXT
            """)

            # Create index for faster queries
            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_documents_bot_id
                ON documents(bot_id)
            """)

            conn.commit()
            print("Migration completed successfully!")
        else:
            print("Column bot_id already exists, skipping migration.")

    except Exception as e:
        print(f"Migration failed: {e}")
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    migrate()
