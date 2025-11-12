#!/usr/bin/env python3
"""
Migration: Add title_en, title_ru, title_uz columns to dynamic_columns table
and populate them with translations for system columns
"""

import sqlite3
import sys
import os

# Add parent directory to path to import database module
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database import get_db


# Title translations for system/quality columns
TITLE_TRANSLATIONS = {
    "source_type": {
        "en": "Source Type",
        "ru": "Тип источника",
        "uz": "Manba turi"
    },
    "total_score": {
        "en": "Total Score",
        "ru": "Общий балл",
        "uz": "Umumiy ball"
    },
    "opening_score": {
        "en": "Opening",
        "ru": "Открытие",
        "uz": "Ochilish"
    },
    "discovery_score": {
        "en": "Discovery",
        "ru": "Выявление",
        "uz": "Aniqlash"
    },
    "presentation_score": {
        "en": "Presentation",
        "ru": "Презентация",
        "uz": "Taqdimot"
    },
    "objection_score": {
        "en": "Objection Handling",
        "ru": "Работа с возражениями",
        "uz": "E'tirozlar bilan ishlash"
    },
    "closing_score": {
        "en": "Closing",
        "ru": "Закрытие",
        "uz": "Yakunlash"
    },
    # Old uppercase column names (legacy)
    "OPENING": {
        "en": "Opening",
        "ru": "Открытие",
        "uz": "Ochilish"
    },
    "DISCOVERY": {
        "en": "Discovery",
        "ru": "Выявление",
        "uz": "Aniqlash"
    },
    "PRESENTATION": {
        "en": "Presentation",
        "ru": "Презентация",
        "uz": "Taqdimot"
    },
    "OBJECTION_HANDLING": {
        "en": "Objection Handling",
        "ru": "Работа с возражениями",
        "uz": "E'tirozlar bilan ishlash"
    },
    "CLOSING": {
        "en": "Closing",
        "ru": "Закрытие",
        "uz": "Yakunlash"
    }
}


def migrate():
    """Add title translation columns and populate them"""
    print("🔄 Starting migration: add column title translations")

    with get_db() as conn:
        cursor = conn.cursor()

        # Step 1: Check if columns exist
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        columns = [col[1] for col in cursor.fetchall()]

        # Step 2: Add title_en, title_ru, title_uz columns if they don't exist
        if 'title_en' not in columns:
            print("  📝 Adding title_en column...")
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN title_en TEXT")
            print("  ✅ Added title_en column")
        else:
            print("  ⏭️  title_en column already exists")

        if 'title_ru' not in columns:
            print("  📝 Adding title_ru column...")
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN title_ru TEXT")
            print("  ✅ Added title_ru column")
        else:
            print("  ⏭️  title_ru column already exists")

        if 'title_uz' not in columns:
            print("  📝 Adding title_uz column...")
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN title_uz TEXT")
            print("  ✅ Added title_uz column")
        else:
            print("  ⏭️  title_uz column already exists")

        # Step 3: Populate translations for system/quality columns
        print("\n  📝 Populating title translations for system columns...")
        for column_name, translations in TITLE_TRANSLATIONS.items():
            cursor.execute("""
                UPDATE dynamic_columns
                SET title_en = ?,
                    title_ru = ?,
                    title_uz = ?
                WHERE column_name = ? AND is_system = 1
            """, (
                translations["en"],
                translations["ru"],
                translations["uz"],
                column_name
            ))

            updated = cursor.rowcount
            if updated > 0:
                print(f"  ✅ Updated {column_name}: en='{translations['en']}', ru='{translations['ru']}', uz='{translations['uz']}' ({updated} rows)")

        # Step 4: For custom columns (non-system), copy existing title to all language fields
        print("\n  📝 Setting default titles for custom columns...")
        cursor.execute("""
            UPDATE dynamic_columns
            SET title_en = title,
                title_ru = title,
                title_uz = title
            WHERE is_system = 0 OR is_system IS NULL
        """)
        updated = cursor.rowcount
        if updated > 0:
            print(f"  ✅ Updated {updated} custom column(s) with default titles")

        conn.commit()
        print("\n✅ Migration completed successfully!")
        print("   Column title translations are now available in English, Russian, and Uzbek")


if __name__ == "__main__":
    migrate()
