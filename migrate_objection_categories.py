#!/usr/bin/env python3
"""
Objection Categories Migration Script
1. Discovers custom categories for each account using AI
2. Creates categories with 3-language descriptions and recommendations
3. Re-classifies all existing objections

Usage: python migrate_objection_categories.py [user_id]
       python migrate_objection_categories.py --all
"""

import sqlite3
import json
import os
import sys
from datetime import datetime
from dotenv import load_dotenv
import google.genai as genai
from google.genai import types as genai_types

load_dotenv()

DB_PATH = "main.db"
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = "gemini-2.5-flash"

# Accounts to migrate
ACCOUNTS = {
    5: "tashjetour",   # Avtosalon
    10: "ithouse",     # IT ta'lim
    8: "jns"           # E-commerce
}

# ============================================================================
# STEP 1: Category Discovery
# ============================================================================

DISCOVERY_PROMPT = """YOU ARE A WORLD-CLASS SALES EXPERT AND BUSINESS ANALYST.

Quyida bitta kompaniyaning mijozlari tomonidan aytilgan {count} ta e'tiroz (vozrajeniya) ro'yxati berilgan.

VAZIFA:
Bu e'tirozlarni tahlil qilib, 6-10 ta kategoriyaga ajrating.

TALABLAR:
1. Har bir kategoriya ANIQ va boshqalaridan FARQLANISHI kerak
2. Har bir kategoriya uchun 3 tilda ma'lumot bering (uz, ru, en)
3. Har bir kategoriya uchun TAVSIYA (recommendation) yozing - operator nima deyishi/qilishi kerak

E'TIROZLAR RO'YXATI:
{objections_list}

JAVOB FORMATI (faqat JSON):
{{
  "categories": [
    {{
      "name": "category_key",
      "name_uz": "O'zbek tilida nomi",
      "name_ru": "Название на русском",
      "name_en": "English name",
      "description_uz": "O'zbek tilida ta'rif",
      "description_ru": "Описание на русском",
      "description_en": "English description",
      "recommendation_uz": "Operator nima qilishi kerak (o'zbek)",
      "recommendation_ru": "Что должен делать оператор (русский)",
      "recommendation_en": "What operator should do (English)",
      "color": "#hex_color",
      "objections": ["E'tiroz 1", "E'tiroz 2", ...]
    }}
  ]
}}"""


def get_objections(user_id: int, limit: int = 150):
    """Get objections from database"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    cursor.execute("SELECT username FROM users WHERE id = ?", (user_id,))
    row = cursor.fetchone()
    username = row[0] if row else "unknown"

    cursor.execute("""
        SELECT DISTINCT objection_text
        FROM objection_instances
        WHERE user_id = ?
        ORDER BY RANDOM()
        LIMIT ?
    """, (user_id, limit))

    objections = [row[0] for row in cursor.fetchall()]
    conn.close()

    return username, objections


def discover_categories(objections: list) -> dict:
    """Send objections to AI for category discovery"""
    client = genai.Client(api_key=GEMINI_API_KEY)

    objections_text = "\n".join([f"{i+1}. {obj}" for i, obj in enumerate(objections)])
    prompt = DISCOVERY_PROMPT.format(
        count=len(objections),
        objections_list=objections_text
    )

    print(f"   Sending {len(objections)} objections to AI...")

    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
        config=genai_types.GenerateContentConfig(
            temperature=0.1,
            response_mime_type="application/json"
        )
    )

    usage = response.usage_metadata
    print(f"   Tokens: {usage.prompt_token_count + usage.candidates_token_count}")

    response_text = response.text.strip()
    if response_text.startswith("```"):
        lines = response_text.split("\n")
        response_text = "\n".join(lines[1:-1])
        response_text = response_text.replace("```json", "").replace("```", "").strip()

    return json.loads(response_text)


# ============================================================================
# STEP 2: Create Categories in DB
# ============================================================================

# Icon mapping for common category types (extended)
ICON_MAP = {
    # Price & Payment
    "price": "solar:wallet-money-outline",
    "narx": "solar:wallet-money-outline",
    "tolov": "solar:card-outline",
    "payment": "solar:card-outline",
    "financing": "solar:card-outline",
    "moliya": "solar:card-outline",
    "chegirma": "solar:tag-outline",
    "discount": "solar:tag-outline",

    # Time & Schedule
    "time": "solar:clock-circle-outline",
    "vaqt": "solar:clock-circle-outline",
    "jadval": "solar:calendar-outline",
    "schedule": "solar:calendar-outline",
    "delay": "solar:clock-circle-outline",
    "kechik": "solar:clock-circle-outline",
    "kutish": "solar:clock-circle-outline",

    # Location
    "location": "solar:map-point-outline",
    "joylashuv": "solar:map-point-outline",
    "manzil": "solar:map-point-outline",
    "filial": "solar:buildings-outline",
    "logistic": "solar:map-point-outline",

    # Quality & Trust
    "quality": "solar:verified-check-outline",
    "sifat": "solar:verified-check-outline",
    "trust": "solar:shield-check-outline",
    "ishonch": "solar:shield-check-outline",
    "xavfsiz": "solar:shield-check-outline",
    "safety": "solar:shield-check-outline",

    # Product
    "product": "solar:box-outline",
    "mahsulot": "solar:box-outline",
    "model": "solar:car-outline",
    "mashina": "solar:car-outline",
    "car": "solar:car-outline",
    "availab": "solar:box-outline",
    "mavjud": "solar:box-outline",

    # Service
    "service": "solar:settings-outline",
    "xizmat": "solar:settings-outline",
    "customer": "solar:users-group-rounded-outline",
    "mijoz": "solar:users-group-rounded-outline",

    # Competition
    "competitor": "solar:users-group-rounded-outline",
    "raqobat": "solar:users-group-rounded-outline",
    "alternative": "solar:shuffle-outline",
    "alternativ": "solar:shuffle-outline",

    # Delivery
    "delivery": "solar:delivery-outline",
    "yetkazib": "solar:delivery-outline",
    "dostavka": "solar:delivery-outline",

    # Tech & Education
    "tech": "solar:laptop-outline",
    "texnik": "solar:laptop-outline",
    "online": "solar:laptop-outline",
    "onlayn": "solar:laptop-outline",
    "offline": "solar:buildings-outline",
    "oflayn": "solar:buildings-outline",
    "kurs": "solar:notebook-outline",
    "course": "solar:notebook-outline",
    "content": "solar:notebook-outline",
    "mazmun": "solar:notebook-outline",
    "natija": "solar:chart-outline",
    "outcome": "solar:chart-outline",

    # Information
    "info": "solar:info-circle-outline",
    "malumot": "solar:info-circle-outline",
    "communication": "solar:info-circle-outline",
    "aloqa": "solar:phone-outline",
    "decision": "solar:question-circle-outline",
    "qaror": "solar:question-circle-outline",

    # Trade-in / Exchange
    "trade": "solar:transfer-horizontal-outline",
    "exchange": "solar:transfer-horizontal-outline",
    "eski": "solar:transfer-horizontal-outline",

    # Order
    "order": "solar:document-text-outline",
    "buyurtma": "solar:document-text-outline",
    "cancel": "solar:close-circle-outline",
    "bekor": "solar:close-circle-outline",

    # Personal
    "personal": "solar:user-outline",
    "shaxsiy": "solar:user-outline",
    "circumstance": "solar:user-outline",
    "holat": "solar:user-outline",
}


def get_icon_for_category(name: str) -> str:
    """Get appropriate icon based on category name"""
    name_lower = name.lower()
    for key, icon in ICON_MAP.items():
        if key in name_lower:
            return icon
    return "solar:chat-round-warning-outline"


def archive_old_categories(user_id: int):
    """Archive existing categories by renaming them"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    # Rename old categories to archive
    cursor.execute("""
        UPDATE objection_categories
        SET name = name || '_archived_' || ?
        WHERE user_id = ? AND name NOT LIKE '%_archived_%'
    """, (timestamp, user_id))

    archived = cursor.rowcount
    conn.commit()
    conn.close()

    return archived


def create_categories(user_id: int, categories: list) -> dict:
    """Create new categories in database, return mapping of name to id"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    category_map = {}

    for cat in categories:
        name = cat.get("name", "").upper().replace(" ", "_")
        icon = get_icon_for_category(cat.get("name_uz", "") or cat.get("name", ""))

        # Build example_phrases from objections
        example_phrases = json.dumps(cat.get("objections", [])[:5], ensure_ascii=False)

        try:
            cursor.execute("""
                INSERT INTO objection_categories
                (user_id, name, name_uz, name_ru, name_en, description,
                 recommendation, example_phrases, color, icon, is_system)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            """, (
                user_id,
                name,
                cat.get("name_uz", ""),
                cat.get("name_ru", ""),
                cat.get("name_en", ""),
                cat.get("description_uz", ""),  # Primary description in UZ
                cat.get("recommendation_uz", ""),  # Primary recommendation in UZ
                example_phrases,
                cat.get("color", "#6366f1"),
                icon
            ))

            category_id = cursor.lastrowid
            category_map[name] = {
                "id": category_id,
                "objections": cat.get("objections", [])
            }

        except sqlite3.IntegrityError as e:
            print(f"   Warning: Category {name} already exists: {e}")

    conn.commit()
    conn.close()

    return category_map


# ============================================================================
# STEP 3: Re-classify Objections
# ============================================================================

CLASSIFY_PROMPT = """Quyidagi e'tirozni kategoriyaga ajrating.

KATEGORIYALAR:
{categories}

E'TIROZ: "{objection}"

Faqat kategoriya nomini qaytaring (UPPERCASE, masalan: NARX_VA_TOLOV):"""


def classify_objections(user_id: int, category_map: dict):
    """Re-classify all objections to new categories"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Get all objections for user
    cursor.execute("""
        SELECT id, objection_text
        FROM objection_instances
        WHERE user_id = ?
    """, (user_id,))

    objections = cursor.fetchall()
    print(f"   Re-classifying {len(objections)} objections...")

    # Build category list for prompt
    cat_names = list(category_map.keys())
    categories_text = ", ".join(cat_names)

    # First, try to match based on discovered objections
    matched = 0
    for obj_id, obj_text in objections:
        found_cat = None

        # Check if objection was in discovery result
        for cat_name, cat_data in category_map.items():
            if obj_text in cat_data.get("objections", []):
                found_cat = cat_name
                break

        if found_cat:
            cursor.execute("""
                UPDATE objection_instances
                SET category_id = ?, objection_group = ?
                WHERE id = ?
            """, (category_map[found_cat]["id"], found_cat, obj_id))
            matched += 1

    conn.commit()
    print(f"   Matched {matched} objections from discovery")

    # For remaining, use AI classification in batches
    unmatched = len(objections) - matched
    if unmatched > 0:
        print(f"   Classifying remaining {unmatched} with AI...")

        client = genai.Client(api_key=GEMINI_API_KEY)

        # Get unmatched objections
        cursor.execute("""
            SELECT id, objection_text
            FROM objection_instances
            WHERE user_id = ? AND (category_id IS NULL OR category_id NOT IN (
                SELECT id FROM objection_categories WHERE user_id = ? AND name NOT LIKE '%_archived_%'
            ))
        """, (user_id, user_id))

        unmatched_objs = cursor.fetchall()

        # Process in batches of 50
        batch_size = 50
        for i in range(0, len(unmatched_objs), batch_size):
            batch = unmatched_objs[i:i+batch_size]

            # Build batch prompt
            batch_prompt = f"""Quyidagi e'tirozlarni kategoriyalarga ajrating.

KATEGORIYALAR: {categories_text}

E'TIROZLAR:
"""
            for obj_id, obj_text in batch:
                batch_prompt += f"ID {obj_id}: {obj_text}\n"

            batch_prompt += """
JAVOB FORMATI (faqat JSON):
{
  "classifications": {
    "obj_id": "CATEGORY_NAME",
    ...
  }
}"""

            try:
                response = client.models.generate_content(
                    model=GEMINI_MODEL,
                    contents=batch_prompt,
                    config=genai_types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json"
                    )
                )

                result = json.loads(response.text.strip())
                classifications = result.get("classifications", {})

                for obj_id_str, cat_name in classifications.items():
                    obj_id = int(obj_id_str)
                    cat_name = cat_name.upper().replace(" ", "_")

                    if cat_name in category_map:
                        cursor.execute("""
                            UPDATE objection_instances
                            SET category_id = ?, objection_group = ?
                            WHERE id = ?
                        """, (category_map[cat_name]["id"], cat_name, obj_id))

                conn.commit()
                print(f"   Batch {i//batch_size + 1}: classified {len(classifications)} objections")

            except Exception as e:
                print(f"   Error in batch: {e}")

    conn.close()


# ============================================================================
# MAIN
# ============================================================================

def migrate_account(user_id: int):
    """Run full migration for one account"""
    print(f"\n{'='*60}")
    print(f"MIGRATING: user_id={user_id} ({ACCOUNTS.get(user_id, 'unknown')})")
    print(f"{'='*60}")

    # Step 1: Get objections and discover categories
    print("\n1. Discovering categories...")
    username, objections = get_objections(user_id, 150)
    print(f"   Account: {username}")
    print(f"   Objections: {len(objections)}")

    if len(objections) < 20:
        print("   ERROR: Not enough objections (need at least 20)")
        return

    result = discover_categories(objections)
    categories = result.get("categories", [])
    print(f"   Discovered: {len(categories)} categories")

    # Save discovery result
    output_file = f"category_discovery_{username}_full.json"
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"   Saved to: {output_file}")

    # Step 2: Archive old and create new categories
    print("\n2. Creating categories in DB...")
    archived = archive_old_categories(user_id)
    print(f"   Archived: {archived} old categories")

    category_map = create_categories(user_id, categories)
    print(f"   Created: {len(category_map)} new categories")

    # Step 3: Re-classify objections
    print("\n3. Re-classifying objections...")
    classify_objections(user_id, category_map)

    # Summary
    print(f"\n{'='*60}")
    print("SUMMARY:")
    for cat_name, cat_data in category_map.items():
        print(f"  - {cat_name}: ID={cat_data['id']}")
    print(f"{'='*60}")


def main():
    if len(sys.argv) < 2:
        print("Mavjud akkountlar:")
        for uid, uname in ACCOUNTS.items():
            print(f"  {uid}: {uname}")
        print("\nIshlatish:")
        print("  python migrate_objection_categories.py 5        # bitta akkount")
        print("  python migrate_objection_categories.py --all    # hammasi")
        return

    if sys.argv[1] == "--all":
        for user_id in ACCOUNTS.keys():
            migrate_account(user_id)
    else:
        user_id = int(sys.argv[1])
        if user_id not in ACCOUNTS:
            print(f"Error: user_id {user_id} not in ACCOUNTS")
            return
        migrate_account(user_id)

    print("\n MIGRATION COMPLETED!")


if __name__ == "__main__":
    main()
