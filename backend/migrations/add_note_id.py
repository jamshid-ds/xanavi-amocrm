"""
Migration: Add note_id column to calls table
This allows proper deduplication by AmoCRM note ID instead of entity_id
"""

import sqlite3

def run_migration():
    print("Adding note_id column to calls table...")

    conn = sqlite3.connect("main.db")
    cursor = conn.cursor()

    try:
        # Add note_id column
        cursor.execute("""
            ALTER TABLE calls
            ADD COLUMN note_id TEXT
        """)

        # Create index for faster lookups
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_calls_note_id_user
            ON calls(note_id, user_id)
        """)

        conn.commit()
        print("✅ Added note_id column and index")

    except sqlite3.OperationalError as e:
        if "duplicate column name" in str(e):
            print("⚠️  note_id column already exists")
        else:
            raise
    finally:
        conn.close()

if __name__ == "__main__":
    run_migration()
