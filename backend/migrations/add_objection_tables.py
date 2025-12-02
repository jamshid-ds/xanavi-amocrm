#!/usr/bin/env python3
"""
Migration: Add objection analysis tables
- objection_categories: Predefined/AI-generated objection categories
- objection_instances: Individual objections detected in calls
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Use the correct main.db in the project root (where backend runs from)
DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "main.db")


def migrate():
    """Run migration"""
    print(f"Connecting to: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. Create objection_categories table
    print("Creating objection_categories table...")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS objection_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,

            -- Category info
            name TEXT NOT NULL,                    -- e.g., "PRICE", "TIME", "QUALITY"
            name_uz TEXT,                          -- Uzbek name
            name_ru TEXT,                          -- Russian name
            name_en TEXT,                          -- English name

            description TEXT,                      -- Detailed description
            example_phrases TEXT,                  -- JSON array of common phrases
            recommendation TEXT,                   -- What manager should do

            -- Stats (cached for performance)
            total_count INTEGER DEFAULT 0,         -- Total instances
            avg_score REAL DEFAULT 0,              -- Average handling score

            -- Metadata
            is_system BOOLEAN DEFAULT 0,           -- System-generated category
            color TEXT DEFAULT '#6366f1',          -- Display color
            icon TEXT DEFAULT 'solar:chat-round-warning-outline',

            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (user_id) REFERENCES users(id),
            UNIQUE(name, user_id)
        )
    """)

    # 2. Create objection_instances table
    print("Creating objection_instances table...")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS objection_instances (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            call_id INTEGER NOT NULL,
            category_id INTEGER,

            -- Operator info (cached for performance)
            operator_id INTEGER,
            operator_name TEXT,

            -- Objection details
            objection_text TEXT NOT NULL,          -- Exact text from customer
            objection_group TEXT,                  -- Category code (PRICE, TIME, etc.)

            -- Timing
            start_time_sec REAL,                   -- When in call it occurred
            end_time_sec REAL,                     -- When discussion ended
            duration_sec REAL,                     -- How long it was discussed

            -- Handling quality
            was_handled BOOLEAN DEFAULT 0,         -- Did operator address it?
            handling_score INTEGER DEFAULT 0,      -- 0-100 quality score
            was_resolved BOOLEAN DEFAULT 0,        -- Was customer satisfied?

            -- Operator behavior metrics
            clarifying_questions INTEGER DEFAULT 0, -- Number of clarifying questions asked
            was_ignored BOOLEAN DEFAULT 0,          -- Operator ignored the objection

            -- Metadata
            analyzed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE,
            FOREIGN KEY (category_id) REFERENCES objection_categories(id) ON DELETE SET NULL
        )
    """)

    # 3. Create indexes for performance
    print("Creating indexes...")

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_user
        ON objection_instances(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_call
        ON objection_instances(call_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_category
        ON objection_instances(category_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_operator
        ON objection_instances(operator_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_group
        ON objection_instances(objection_group)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_instances_analyzed
        ON objection_instances(analyzed_at)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_objection_categories_user
        ON objection_categories(user_id)
    """)

    conn.commit()
    print("Migration completed successfully!")

    # Show table info
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'objection%'")
    tables = cursor.fetchall()
    print(f"\nCreated tables: {[t[0] for t in tables]}")

    conn.close()


def seed_default_categories(user_id: int):
    """Seed default objection categories for a user"""
    print(f"Seeding default categories for user {user_id}...")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    default_categories = [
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

    for cat in default_categories:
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
        except sqlite3.IntegrityError:
            print(f"  Category {cat['name']} already exists for user {user_id}")

    conn.commit()
    conn.close()
    print(f"Seeded {len(default_categories)} default categories")


if __name__ == "__main__":
    migrate()

    # Optionally seed for specific users
    # seed_default_categories(user_id=1)
