#!/usr/bin/env python3
"""
Import example objections from existing databases into the new objection tables.
Maps:
- objections.db → user_id=10 (ithouse)
- objections_jns.db → user_id=8 (jns)
- objections_tashjetour.db → user_id=5 (tashjetour)
"""

import sqlite3
import os
import sys

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Paths
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Use the correct main.db in the project root (where backend runs from)
MAIN_DB = os.path.join(BASE_DIR, "main.db")

# Source databases mapping
SOURCE_DBS = [
    {"path": os.path.join(BASE_DIR, "objections.db"), "user_id": 10, "name": "IT House"},
    {"path": os.path.join(BASE_DIR, "objections_jns.db"), "user_id": 8, "name": "JNS"},
    {"path": os.path.join(BASE_DIR, "objections_tashjetour.db"), "user_id": 5, "name": "TashJeTour"},
]

# Default categories (same as in migration)
DEFAULT_CATEGORIES = [
    {
        "name": "PRICE",
        "name_uz": "Narx",
        "name_ru": "Цена",
        "name_en": "Price",
        "description": "Narx bilan bog'liq e'tirozlar - qimmat, arzonroq joy bor",
        "example_phrases": '["Qimmat", "Arzonroq bor", "Pul masalasi", "Byudjet yetmaydi"]',
        "recommendation": "Qiymatga urg'u bering, ROI ni ko'rsating, bo'lib to'lash taklif qiling",
        "color": "#ef4444",
        "icon": "solar:wallet-money-outline"
    },
    {
        "name": "TIME",
        "name_uz": "Vaqt",
        "name_ru": "Время",
        "name_en": "Time",
        "description": "Vaqt bilan bog'liq e'tirozlar - band, vaqt yo'q, noqulay soat",
        "example_phrases": '["Vaqtim yo\'q", "Hozir band", "Keyinroq", "Soat noqulay"]',
        "recommendation": "Moslashuvchan vaqt taklif qiling, qisqa tanishuvga taklif qiling",
        "color": "#f59e0b",
        "icon": "solar:clock-circle-outline"
    },
    {
        "name": "QUALITY",
        "name_uz": "Sifat",
        "name_ru": "Качество",
        "name_en": "Quality",
        "description": "Sifat shubhalari - natija kafolati, sertifikat, tajriba",
        "example_phrases": '["Natija bormi?", "Sertifikat berasizmi?", "Kafolat qanday?"]',
        "recommendation": "Natijalarni ko'rsating, sertifikatlar, muvaffaqiyatli case'lar",
        "color": "#10b981",
        "icon": "solar:verified-check-outline"
    },
    {
        "name": "TRUST",
        "name_uz": "Ishonch",
        "name_ru": "Доверие",
        "name_en": "Trust",
        "description": "Ishonch masalalari - kompaniyani bilmayman, shubhalar",
        "example_phrases": '["Sizlarni bilmayman", "Ishonch yo\'q", "Aldab ketmaysizmi?"]',
        "recommendation": "Kompaniya tarixini ayting, mijozlar fikrlari, kafolatlar",
        "color": "#8b5cf6",
        "icon": "solar:shield-check-outline"
    },
    {
        "name": "LOCATION",
        "name_uz": "Joylashuv",
        "name_ru": "Локация",
        "name_en": "Location",
        "description": "Joylashuv bilan bog'liq - uzoq, noqulay joy",
        "example_phrases": '["Uzoq", "Yaqinroq filial yo\'qmi?", "Bora olmayman"]',
        "recommendation": "Yaqinroq alternativalar, onlayn imkoniyat, transport yordam",
        "color": "#06b6d4",
        "icon": "solar:map-point-outline"
    },
    {
        "name": "TERMS",
        "name_uz": "Shartlar",
        "name_ru": "Условия",
        "name_en": "Terms",
        "description": "To'lov shartlari, muddatlar bilan bog'liq",
        "example_phrases": '["Bo\'lib to\'lash bormi?", "Qancha muddat?", "Shartnoma qanday?"]',
        "recommendation": "Moslashuvchan shartlar taklif qiling, to'lov rejalarini tushuntiring",
        "color": "#ec4899",
        "icon": "solar:document-text-outline"
    },
    {
        "name": "COMPETITOR",
        "name_uz": "Raqobat",
        "name_ru": "Конкурент",
        "name_en": "Competitor",
        "description": "Raqobatchilar bilan taqqoslash - boshqa joy bor, allaqachon ishlatyapman",
        "example_phrases": '["Boshqa joyda arzonroq", "Allaqachon boshqasini ko\'ryapman"]',
        "recommendation": "O'ziga xoslikni ko'rsating, farqlarni tushuntiring",
        "color": "#f97316",
        "icon": "solar:users-group-rounded-outline"
    },
    {
        "name": "FIT",
        "name_uz": "Moslik",
        "name_ru": "Соответствие",
        "name_en": "Fit",
        "description": "Mahsulot/xizmat mijozga mos kelmaydi",
        "example_phrases": '["Menga kerak emas", "Mos kelmaydi", "Boshqa narsa kerak"]',
        "recommendation": "Ehtiyojlarni aniqlab, mos yechim toping yoki mosligini ko'rsating",
        "color": "#64748b",
        "icon": "solar:hand-shake-outline"
    }
]


def seed_categories(cursor, user_id):
    """Seed default categories for a user and return category name -> id mapping"""
    category_map = {}

    for cat in DEFAULT_CATEGORIES:
        try:
            cursor.execute("""
                INSERT INTO objection_categories
                (user_id, name, name_uz, name_ru, name_en, description, example_phrases, recommendation, color, icon, is_system)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """, (
                user_id,
                cat["name"],
                cat["name_uz"],
                cat["name_ru"],
                cat["name_en"],
                cat["description"],
                cat["example_phrases"],
                cat["recommendation"],
                cat["color"],
                cat["icon"]
            ))
            category_map[cat["name"]] = cursor.lastrowid
        except sqlite3.IntegrityError:
            # Already exists, get the ID
            cursor.execute(
                "SELECT id FROM objection_categories WHERE user_id = ? AND name = ?",
                (user_id, cat["name"])
            )
            row = cursor.fetchone()
            if row:
                category_map[cat["name"]] = row[0]

    return category_map


def import_from_source(main_cursor, source_db_path, user_id, account_name):
    """Import objections from a source database"""
    if not os.path.exists(source_db_path):
        print(f"  ⚠️  Source DB not found: {source_db_path}")
        return 0

    # Connect to source
    source_conn = sqlite3.connect(source_db_path)
    source_cursor = source_conn.cursor()

    # Get all objections
    source_cursor.execute("""
        SELECT call_id, operator_name, objection_text, objection_group, score, analyzed_at
        FROM objection_analysis
    """)
    rows = source_cursor.fetchall()

    # Seed categories and get mapping
    category_map = seed_categories(main_cursor, user_id)

    imported = 0
    for row in rows:
        call_id, operator_name, objection_text, objection_group, score, analyzed_at = row

        # Get category_id from mapping
        category_id = category_map.get(objection_group)

        # Determine was_handled based on score
        was_handled = 1 if score and score > 30 else 0
        was_resolved = 1 if score and score >= 70 else 0
        was_ignored = 1 if score and score < 20 else 0

        try:
            main_cursor.execute("""
                INSERT INTO objection_instances
                (user_id, call_id, category_id, operator_name, objection_text, objection_group,
                 was_handled, handling_score, was_resolved, was_ignored, analyzed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                user_id,
                call_id,
                category_id,
                operator_name,
                objection_text,
                objection_group,
                was_handled,
                score or 0,
                was_resolved,
                was_ignored,
                analyzed_at
            ))
            imported += 1
        except sqlite3.IntegrityError as e:
            print(f"  ⚠️  Skipped duplicate: {e}")

    source_conn.close()
    return imported


def update_category_stats(cursor):
    """Update cached stats in objection_categories"""
    cursor.execute("""
        UPDATE objection_categories
        SET
            total_count = (
                SELECT COUNT(*) FROM objection_instances
                WHERE objection_instances.category_id = objection_categories.id
            ),
            avg_score = (
                SELECT AVG(handling_score) FROM objection_instances
                WHERE objection_instances.category_id = objection_categories.id
            ),
            updated_at = CURRENT_TIMESTAMP
    """)


def main():
    print(f"Connecting to main DB: {MAIN_DB}")
    conn = sqlite3.connect(MAIN_DB)
    cursor = conn.cursor()

    total_imported = 0

    for source in SOURCE_DBS:
        print(f"\n📦 Importing from {source['name']} (user_id={source['user_id']})...")
        count = import_from_source(cursor, source["path"], source["user_id"], source["name"])
        print(f"   ✅ Imported {count} objections")
        total_imported += count

    # Update category stats
    print("\n📊 Updating category statistics...")
    update_category_stats(cursor)

    conn.commit()

    # Show summary
    print("\n" + "="*50)
    print(f"✅ Total imported: {total_imported} objections")

    # Show counts per user
    cursor.execute("""
        SELECT user_id, COUNT(*) as cnt
        FROM objection_instances
        GROUP BY user_id
    """)
    for row in cursor.fetchall():
        print(f"   User {row[0]}: {row[1]} objections")

    # Show category distribution
    print("\n📈 Category distribution:")
    cursor.execute("""
        SELECT oc.name, oc.total_count, ROUND(oc.avg_score, 1) as avg
        FROM objection_categories oc
        WHERE oc.total_count > 0
        ORDER BY oc.total_count DESC
    """)
    for row in cursor.fetchall():
        print(f"   {row[0]}: {row[1]} instances, avg score: {row[2]}")

    conn.close()
    print("\n✅ Import completed!")


if __name__ == "__main__":
    main()
