"""
Add objection_success_rate system column to dynamic_columns table for all users
"""

import sqlite3
import os

DB_PATH = 'main.db'

def migrate():
    """Add objection_success_rate system column for all users"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    try:
        # Get all users
        cursor.execute("SELECT DISTINCT id FROM users")
        users = cursor.fetchall()

        added_count = 0

        for (user_id,) in users:
            # Check if column already exists for this user
            cursor.execute("""
                SELECT id FROM dynamic_columns
                WHERE user_id = ? AND column_name = 'objection_success_rate'
            """, (user_id,))

            if cursor.fetchone():
                print(f"  User {user_id}: objection_success_rate already exists, skipping")
                continue

            # Add the column
            cursor.execute("""
                INSERT INTO dynamic_columns (
                    user_id, column_name, title, description, data_type,
                    is_active, is_system,
                    title_en, title_ru, title_uz,
                    summary_en, summary_ru, summary_uz
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                user_id,
                'objection_success_rate',
                'Muvaffaqiyat %',
                'E\'tirozlarni hal qilish foizi',
                'number',
                1,  # is_active
                1,  # is_system
                'Success Rate',
                'Успешность',
                'Muvaffaqiyat %',
                'Percentage of objections successfully resolved in this call',
                'Процент успешно обработанных возражений в этом звонке',
                'Bu qo\'ng\'iroqda muvaffaqiyatli hal qilingan e\'tirozlar foizi'
            ))

            added_count += 1
            print(f"  User {user_id}: Added objection_success_rate column")

        conn.commit()
        print(f"\n✅ Migration complete: Added {added_count} columns")

    except Exception as e:
        conn.rollback()
        print(f"❌ Migration failed: {e}")
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    print("🚀 Adding objection_success_rate column to all users...")
    migrate()
