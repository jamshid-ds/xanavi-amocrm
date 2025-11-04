#!/usr/bin/env python3
"""
Migration: Create quality assessment columns in dynamic_columns table
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database import get_db

QUALITY_COLUMNS = [
    {
        "column_name": "total_score",
        "title": "Total Score",
        "description": "Overall call quality score out of 100 points",
        "summary_en": "Overall quality score (0-100)",
        "summary_ru": "Общая оценка качества (0-100)",
        "summary_uz": "Umumiy sifat bali (0-100)",
        "data_type": "number",
        "icon": "solar:target-bold",
        "color": "#10b981"
    },
    {
        "column_name": "opening_score",
        "title": "Opening",
        "description": "Opening and contact establishment score (0-10)",
        "summary_en": "Score for greeting, introduction, and establishing rapport (0-10)",
        "summary_ru": "Оценка приветствия, представления и установления контакта (0-10)",
        "summary_uz": "Salomlashish, tanishish va aloqa o'rnatish bali (0-10)",
        "data_type": "number",
        "icon": "solar:hand-shake-bold",
        "color": "#3b82f6"
    },
    {
        "column_name": "discovery_score",
        "title": "Discovery",
        "description": "Needs discovery and diagnosis score (0-25)",
        "summary_en": "Score for asking questions, active listening, and understanding needs (0-25)",
        "summary_ru": "Оценка задавания вопросов, активного слушания и понимания потребностей (0-25)",
        "summary_uz": "Savol berish, faol tinglash va ehtiyojlarni tushunish bali (0-25)",
        "data_type": "number",
        "icon": "solar:magnifer-bold",
        "color": "#8b5cf6"
    },
    {
        "column_name": "presentation_score",
        "title": "Presentation",
        "description": "Solution presentation and personalization score (0-30)",
        "summary_en": "Score for presenting solution, personalization, and value demonstration (0-30)",
        "summary_ru": "Оценка презентации решения, персонализации и демонстрации ценности (0-30)",
        "summary_uz": "Yechim taqdimoti, shaxsiylashtirish va qiymat namoyishi bali (0-30)",
        "data_type": "number",
        "icon": "solar:chart-bold",
        "color": "#f59e0b"
    },
    {
        "column_name": "objection_score",
        "title": "Objection Handling",
        "description": "Objection handling score (0-20)",
        "summary_en": "Score for identifying, addressing, and resolving objections (0-20)",
        "summary_ru": "Оценка выявления, обработки и преодоления возражений (0-20)",
        "summary_uz": "E'tirozlarni aniqlash, hal qilish va bartaraf etish bali (0-20)",
        "data_type": "number",
        "icon": "solar:chat-round-dots-bold",
        "color": "#ef4444"
    },
    {
        "column_name": "closing_score",
        "title": "Closing",
        "description": "Closing and next steps score (0-15)",
        "summary_en": "Score for call-to-action, next steps, and call closing (0-15)",
        "summary_ru": "Оценка призыва к действию, следующих шагов и закрытия звонка (0-15)",
        "summary_uz": "Harakatga chaqiriq, keyingi qadamlar va qo'ng'iroqni yakunlash bali (0-15)",
        "data_type": "number",
        "icon": "solar:check-circle-bold",
        "color": "#06b6d4"
    }
]


def create_quality_columns():
    """Create quality columns for all users"""
    print("=" * 80)
    print("Creating quality assessment columns in dynamic_columns table")
    print("=" * 80)

    with get_db() as conn:
        cursor = conn.cursor()

        # Get all users
        cursor.execute("SELECT id, username FROM users")
        users = cursor.fetchall()

        if not users:
            print("❌ No users found")
            return

        print(f"📋 Found {len(users)} user(s)")

        for user_id, username in users:
            print(f"\n👤 User: {username} (ID: {user_id})")

            for col in QUALITY_COLUMNS:
                # Check if column already exists
                cursor.execute("""
                    SELECT id FROM dynamic_columns
                    WHERE column_name = ? AND user_id = ?
                """, (col["column_name"], user_id))

                if cursor.fetchone():
                    print(f"  ⏭️  {col['column_name']} already exists, skipping...")
                    continue

                # Insert quality column
                cursor.execute("""
                    INSERT INTO dynamic_columns (
                        column_name, title, description,
                        summary, summary_en, summary_ru, summary_uz,
                        data_type, is_active, is_system,
                        user_id, icon, color
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
                """, (
                    col["column_name"],
                    col["title"],
                    col["description"],
                    col["summary_en"],  # Default to English
                    col["summary_en"],
                    col["summary_ru"],
                    col["summary_uz"],
                    col["data_type"],
                    user_id,
                    col["icon"],
                    col["color"]
                ))

                print(f"  ✅ Created: {col['title']} ({col['column_name']})")

        conn.commit()
        print("\n" + "=" * 80)
        print("✅ Quality columns created successfully")
        print("=" * 80)


if __name__ == "__main__":
    create_quality_columns()
