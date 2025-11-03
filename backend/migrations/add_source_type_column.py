"""
Add source_type system column to dynamic_columns table
Date: 2025-11-03
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db

def run_migration():
    """Add source_type system column and populate values"""
    db = get_db()
    cursor = db.cursor()

    try:
        print("🔄 Starting source_type column migration...")

        # 1. Add is_system column if it doesn't exist
        try:
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN is_system BOOLEAN DEFAULT 0")
            print("✅ Added is_system column")
        except sqlite3.OperationalError as e:
            if "duplicate column name" in str(e).lower():
                print("⏭️  is_system column already exists")
            else:
                raise

        # 2. Update existing quality columns to be system columns
        cursor.execute("""
            UPDATE dynamic_columns
            SET is_system = 1
            WHERE column_name IN ('OPENING', 'DISCOVERY', 'PRESENTATION', 'OBJECTION_HANDLING', 'CLOSING')
        """)
        print(f"✅ Updated {cursor.rowcount} quality columns to is_system=1")

        # 3. Check if source_type column exists
        cursor.execute("SELECT id FROM dynamic_columns WHERE column_name = 'source_type'")
        if cursor.fetchone():
            print("⏭️  source_type column already exists")
            return

        # 4. Add source_type system column
        cursor.execute("""
            INSERT INTO dynamic_columns (
                column_name,
                title,
                description,
                summary_en,
                summary_ru,
                summary_uz,
                data_type,
                list_options,
                is_active,
                is_system,
                user_id,
                icon,
                color,
                created_at
            ) VALUES (
                'source_type',
                'Source Type',
                'Type of communication channel (phone call, Instagram DM, Telegram message)',
                'Type of communication channel',
                'Тип канала связи',
                'Aloqa kanali turi',
                'list',
                '["call", "instagram", "telegram"]',
                1,
                1,
                5,
                'solar:phone-calling-bold',
                '#8b5cf6',
                datetime('now')
            )
        """)

        column_id = cursor.lastrowid
        print(f"✅ Added source_type column (id={column_id})")

        # 5. Populate source_type values for all calls
        cursor.execute("""
            INSERT INTO dynamic_column_values (call_id, column_id, value)
            SELECT
                id,
                ?,
                CASE
                    WHEN source_type IS NULL THEN 'call'
                    ELSE source_type
                END
            FROM calls
            WHERE id NOT IN (SELECT call_id FROM dynamic_column_values WHERE column_id = ?)
        """, (column_id, column_id))

        print(f"✅ Populated {cursor.rowcount} source_type values")

        db.commit()
        print("🎉 Migration completed successfully!")

    except Exception as e:
        db.rollback()
        print(f"❌ Migration failed: {e}")
        raise
    finally:
        cursor.close()

if __name__ == "__main__":
    run_migration()
