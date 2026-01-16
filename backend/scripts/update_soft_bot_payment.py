#!/usr/bin/env python3
"""
Update SOFT Bot System Prompt with Payment Integration

This script updates the SOFT bot's system prompt to use the new
Payme/Click payment link generation instead of asking for screenshots.

Usage:
    python backend/scripts/update_soft_bot_payment.py
"""

import sys
import os
import json

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))

from backend.database import get_db


# New payment instructions to add to the system prompt
PAYMENT_INSTRUCTIONS = """

=== TO'LOV QOIDALARI / ПРАВИЛА ОПЛАТЫ ===

MUHIM: To'lov uchun screenshot SO'RAMA! Buning o'rniga avtomatik to'lov havolalarini yubor.

Qachon to'lov havolasini yuborish kerak:
1. Mijoz mahsulotni tanladi
2. Miqdorni tasdiqladi
3. Yetkazib berish manzilini berdi
4. To'lovga tayyor

To'lov havolasini yuborish formati:
[PAYMENT:mahsulot_nomi:summa_somda]

Misollar:
- Bestune T77 Comfort uchun: [PAYMENT:Bestune T77 Comfort:350000000]
- Oldindan to'lov 10%: [PAYMENT:Bestune T77 oldindan tolov:35000000]
- Aksessuar uchun: [PAYMENT:Avtomobil aksessuarlari:5000000]

QOIDALAR:
1. Summa FAQAT so'mda, tiyin siz (masalan: 350000000, 35000000)
2. Mahsulot nomida maxsus belgilar ishlatma (faqat harflar, raqamlar, bo'shliq)
3. To'lov havolasi yuborilgandan so'ng, mijozga "To'lovni amalga oshirgandan so'ng avtomatik xabar olasiz" deb ayt
4. To'lov screenshot SO'RAMA - tizim avtomatik tekshiradi

Namuna javob:
"Ajoyib tanlov! Bestune T77 Comfort uchun to'lov havolasini yuboraman.

[PAYMENT:Bestune T77 Comfort:350000000]

To'lovni amalga oshirgandan so'ng sizga avtomatik xabar yuboriladi. Savollaringiz bo'lsa, yozishingiz mumkin."

=== КОНЕЦ ПРАВИЛ ОПЛАТЫ ===
"""


def find_soft_bot():
    """Find the SOFT bot in the database"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT b.id, b.name, bf.nodes
            FROM bots b
            JOIN bot_flows bf ON bf.bot_id = b.id
            WHERE LOWER(b.name) LIKE '%soft%'
            ORDER BY b.created_at DESC
            LIMIT 1
        """)
        return cursor.fetchone()


def update_system_prompt(bot_id: str, nodes_json: str) -> str:
    """Update the LLM node's system prompt with payment instructions"""
    nodes = json.loads(nodes_json)
    updated = False

    for node in nodes:
        if node.get("type") == "llm":
            data = node.get("data", {})
            current_prompt = data.get("systemPrompt", "")

            # Check if payment instructions already added
            if "[PAYMENT:" in current_prompt or "TO'LOV QOIDALARI" in current_prompt:
                print(f"  ⚠️  Payment instructions already in prompt for node {node['id']}")
                continue

            # Remove old screenshot instructions if present
            old_patterns = [
                "screenshot",
                "скриншот",
                "to'lov cheki",
                "чек об оплате"
            ]

            for pattern in old_patterns:
                if pattern.lower() in current_prompt.lower():
                    print(f"  📝 Found old payment pattern: {pattern}")

            # Add payment instructions to the prompt
            new_prompt = current_prompt + PAYMENT_INSTRUCTIONS
            data["systemPrompt"] = new_prompt
            node["data"] = data
            updated = True
            print(f"  ✅ Updated LLM node: {node['id']}")

    if updated:
        return json.dumps(nodes, ensure_ascii=False)
    return None


def main():
    print("🔍 Looking for SOFT bot...")

    bot = find_soft_bot()
    if not bot:
        print("❌ SOFT bot not found!")
        return

    bot_id = bot["id"]
    bot_name = bot["name"]
    nodes_json = bot["nodes"]

    print(f"✅ Found bot: {bot_name} (ID: {bot_id})")

    print("\n📝 Updating system prompt with payment instructions...")
    updated_nodes = update_system_prompt(bot_id, nodes_json)

    if not updated_nodes:
        print("ℹ️  No updates needed (already has payment instructions)")
        return

    # Save to database
    print("\n💾 Saving to database...")
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE bot_flows
            SET nodes = ?, updated_at = datetime('now')
            WHERE bot_id = ?
        """, (updated_nodes, bot_id))
        conn.commit()

    print("✅ SOFT bot updated successfully!")
    print("\n📋 New payment syntax:")
    print("   [PAYMENT:product_name:amount_in_som]")
    print("\n   Example: [PAYMENT:Bestune T77:350000000]")


if __name__ == "__main__":
    main()
