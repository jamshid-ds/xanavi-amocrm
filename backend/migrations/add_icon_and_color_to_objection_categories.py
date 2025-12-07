#!/usr/bin/env python3
"""
Migration: Add icon and color columns to objection_categories
- Adds `color` and `icon` TEXT columns to the `objection_categories` table.
- Populates these columns with default values for existing system categories.
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Use the correct main.db in the project root
DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "main.db")


def seed_default_categories(user_id: int):
    """Seed default objection categories for a user"""
    print(f"Updating default categories with icons and colors for user {user_id}...")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    default_categories = [
        {
            "name": "PRICE", "name_uz": "Narx", "name_ru": "Цена", "name_en": "Price",
            "description": "Narx bilan bog'liq e'tirozlar - qimmat, arzonroq joy bor",
            "example_phrases": '["Qimmat", "Arzonroq bor", "Pul masalasi", "Byudjet yetmaydi"]',
            "recommendation": "Qiymatga urg'u bering, ROI ni ko'rsating, bo'lib to'lash taklif qiling",
            "color": "#ef4444", "icon": "solar:wallet-money-outline"
        },
        {
            "name": "TIME", "name_uz": "Vaqt", "name_ru": "Время", "name_en": "Time",
            "description": "Vaqt bilan bog'liq e'tirozlar - band, vaqt yo'q, noqulay soat",
            "example_phrases": '["Vaqtim yo\'q", "Hozir band", "Keyinroq", "Soat noqulay"]',
            "recommendation": "Moslashuvchan vaqt taklif qiling, qisqa tanishuvga taklif qiling",
            "color": "#f59e0b", "icon": "solar:clock-circle-outline"
        },
        {
            "name": "QUALITY", "name_uz": "Sifat", "name_ru": "Качество", "name_en": "Quality",
            "description": "Sifat shubhalari - natija kafolati, sertifikat, tajriba",
            "example_phrases": '["Natija bormi?", "Sertifikat berasizmi?", "Kafolat qanday?"]',
            "recommendation": "Natijalarni ko'rsating, sertifikatlar, muvaffaqiyatli case'lar",
            "color": "#10b981", "icon": "solar:verified-check-outline"
        },
        {
            "name": "TRUST", "name_uz": "Ishonch", "name_ru": "Доверие", "name_en": "Trust",
            "description": "Ishonch masalalari - kompaniyani bilmayman, shubhalar",
            "example_phrases": '["Sizlarni bilmayman", "Ishonch yo\'q", "Aldab ketmaysizmi?"]',
            "recommendation": "Kompaniya tarixini ayting, mijozlar fikrlari, kafolatlar",
            "color": "#8b5cf6", "icon": "solar:shield-check-outline"
        },
        {
            "name": "LOCATION", "name_uz": "Joylashuv", "name_ru": "Локация", "name_en": "Location",
            "description": "Joylashuv bilan bog'liq - uzoq, noqulay joy",
            "example_phrases": '["Uzoq", "Yaqinroq filial yo\'qmi?", "Bora olmayman"]',
            "recommendation": "Yaqinroq alternativalar, onlayn imkoniyat, transport yordam",
            "color": "#06b6d4", "icon": "solar:map-point-outline"
        },
        {
            "name": "TERMS", "name_uz": "Shartlar", "name_ru": "Условия", "name_en": "Terms",
            "description": "To'lov shartlari, muddatlar bilan bog'liq",
            "example_phrases": '["Bo\'lib to\'lash bormi?", "Qancha muddat?", "Shartnoma qanday?"]',
            "recommendation": "Moslashuvchan shartlar taklif qiling, to'lov rejalarini tushuntiring",
            "color": "#ec4899", "icon": "solar:document-text-outline"
        },
        {
            "name": "COMPETITOR", "name_uz": "Raqobat", "name_ru": "Конкурент", "name_en": "Competitor",
            "description": "Raqobatchilar bilan taqqoslash - boshqa joy bor, allaqachon ishlatyapman",
            "example_phrases": '["Boshqa joyda arzonroq", "Allaqachon boshqasini ko\'ryapman"]',
            "recommendation": "O'ziga xoslikni ko'rsating, farqlarni tushuntiring",
            "color": "#f97316", "icon": "solar:users-group-rounded-outline"
        },
        {
            "name": "FIT", "name_uz": "Moslik", "name_ru": "Соответствие", "name_en": "Fit",
            "description": "Mahsulot/xizmat mijozga mos kelmaydi",
            "example_phrases": '["Menga kerak emas", "Mos kelmaydi", "Boshqa narsa kerak"]',
            "recommendation": "Ehtiyojlarni aniqlab, mos yechim toping yoki mosligini ko'rsating",
            "color": "#64748b", "icon": "solar:hand-shake-outline"
        }
    ]

    for cat in default_categories:
        cursor.execute("""
            UPDATE objection_categories
            SET
                color = ?,
                icon = ?,
                name_uz = ?,
                name_ru = ?,
                name_en = ?,
                description = ?,
                example_phrases = ?,
                recommendation = ?
            WHERE user_id = ? AND name = ? AND is_system = 1
        """, (
            cat["color"],
            cat["icon"],
            cat["name_uz"],
            cat["name_ru"],
            cat["name_en"],
            cat["description"],
            cat["example_phrases"],
            cat["recommendation"],
            user_id,
            cat["name"]
        ))

    conn.commit()
    conn.close()
    print(f"Updated {len(default_categories)} default categories for user {user_id}")

def migrate():
    """Run migration to add icon and color to objection_categories."""
    print(f"Connecting to: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. Add 'color' column if it doesn't exist
    try:
        print("Adding 'color' column to objection_categories...")
        cursor.execute("ALTER TABLE objection_categories ADD COLUMN color TEXT DEFAULT '#6366f1'")
        print("'color' column added.")
    except sqlite3.OperationalError as e:
        if "duplicate column name" in str(e):
            print("'color' column already exists.")
        else:
            raise e

    # 2. Add 'icon' column if it doesn't exist
    try:
        print("Adding 'icon' column to objection_categories...")
        cursor.execute("ALTER TABLE objection_categories ADD COLUMN icon TEXT DEFAULT 'solar:chat-round-warning-outline'")
        print("'icon' column added.")
    except sqlite3.OperationalError as e:
        if "duplicate column name" in str(e):
            print("'icon' column already exists.")
        else:
            raise e

    conn.commit()

    # 3. Get all user IDs
    cursor.execute("SELECT id FROM users")
    user_ids = [row[0] for row in cursor.fetchall()]
    print(f"Found users: {user_ids}")

    # 4. Seed default categories for each user
    for user_id in user_ids:
        seed_default_categories(user_id)

    conn.close()
    print("\nMigration completed successfully!")
    print("Icons and colors have been added and populated for all users.")


if __name__ == "__main__":
    migrate()
