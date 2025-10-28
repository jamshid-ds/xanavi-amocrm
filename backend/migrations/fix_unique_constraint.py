"""
Migration: Fix UNIQUE constraint on calls table
Remove old UNIQUE(amocrm_lead_id, call_created_at, user_id)
Keep only UNIQUE(note_id, user_id)
"""

import sqlite3

def run_migration():
    print("Fixing UNIQUE constraint on calls table...")

    conn = sqlite3.connect("main.db")
    cursor = conn.cursor()

    try:
        # 1. Create new table with correct schema
        cursor.execute("""
            CREATE TABLE calls_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                amocrm_lead_id TEXT,
                note_id TEXT,
                created_at INTEGER,
                call_created_at INTEGER,

                -- Audio va transcription
                audio_url TEXT,
                transcription TEXT,

                -- Phone number or Instagram username
                phone_number TEXT,

                -- Operator (responsible user from AmoCRM)
                responsible_user_id INTEGER,
                operator_name TEXT,

                -- Token count for transcription
                token_count INTEGER,

                -- Source type: 'call' or 'instagram'
                source_type TEXT DEFAULT 'call',

                -- Multi-user support
                user_id INTEGER NOT NULL,

                FOREIGN KEY (user_id) REFERENCES users(id),
                UNIQUE(note_id, user_id)
            )
        """)

        # 2. Copy all data from old table
        cursor.execute("""
            INSERT INTO calls_new
            (id, amocrm_lead_id, note_id, created_at, call_created_at,
             audio_url, transcription, phone_number, responsible_user_id,
             operator_name, token_count, source_type, user_id)
            SELECT
                id, amocrm_lead_id, note_id, created_at, call_created_at,
                audio_url, transcription, phone_number, responsible_user_id,
                operator_name, token_count, source_type, user_id
            FROM calls
        """)

        # 3. Drop old table
        cursor.execute("DROP TABLE calls")

        # 4. Rename new table to calls
        cursor.execute("ALTER TABLE calls_new RENAME TO calls")

        # 5. Recreate index
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_calls_note_id_user
            ON calls(note_id, user_id)
        """)

        conn.commit()
        print("✅ Fixed UNIQUE constraint - now using UNIQUE(note_id, user_id)")
        print("✅ Old constraint UNIQUE(amocrm_lead_id, call_created_at, user_id) removed")

    except Exception as e:
        conn.rollback()
        print(f"❌ Migration failed: {e}")
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    run_migration()
