#!/usr/bin/env python3
"""
Test Telegram authentication directly without FastAPI
Run: python backend/scripts/test_telegram_auth.py
"""

import asyncio
import os
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent.parent))

from dotenv import load_dotenv
load_dotenv()

from pyrogram import Client
from pyrogram.errors import FloodWait

API_ID = os.getenv("TELEGRAM_API_ID")
API_HASH = os.getenv("TELEGRAM_API_HASH")

print("=" * 60)
print("TELEGRAM AUTH TEST")
print("=" * 60)
print(f"API_ID: {API_ID}")
print(f"API_HASH: {API_HASH[:8]}...{API_HASH[-4:]}")
print("=" * 60)


async def test_send_code(phone: str):
    """Test sending verification code"""

    # Normalize phone
    phone = phone.strip()
    if not phone.startswith('+'):
        phone = '+' + phone

    print(f"\n📱 Testing with phone: {phone}")

    # Create client with realistic device info
    session_name = "/tmp/test_telegram_session"

    # Remove old session
    for ext in [".session", ".session-journal"]:
        try:
            os.remove(session_name + ext)
        except:
            pass

    client = Client(
        name=session_name,
        api_id=int(API_ID),
        api_hash=API_HASH,
        device_model="Samsung Galaxy S23",
        system_version="Android 14",
        app_version="10.6.2",
        lang_code="uz"
    )

    try:
        print("🔌 Connecting to Telegram...")
        await client.connect()
        print(f"✅ Connected! is_connected={client.is_connected}")

        print(f"📤 Sending code to {phone}...")
        sent_code = await client.send_code(phone)

        print("\n" + "=" * 60)
        print("📬 SENT CODE RESPONSE:")
        print("=" * 60)
        print(f"  type: {sent_code.type}")
        print(f"  type.name: {sent_code.type.name if hasattr(sent_code.type, 'name') else 'N/A'}")
        print(f"  type.value: {sent_code.type.value if hasattr(sent_code.type, 'value') else 'N/A'}")
        print(f"  next_type: {sent_code.next_type}")
        print(f"  timeout: {sent_code.timeout}")
        print(f"  phone_code_hash: {sent_code.phone_code_hash}")
        print("=" * 60)

        if sent_code.type.name == "APP":
            print("\n⚠️  Kod TELEGRAM ILOVASIGA yuborildi!")
            print("   Telegram ilovasida 'Telegram' chatini tekshiring.")
        elif sent_code.type.name == "SMS":
            print("\n📱 Kod SMS orqali yuborildi!")
        elif sent_code.type.name == "CALL":
            print("\n📞 Kod QONG'IROQ orqali yuboriladi!")
        elif sent_code.type.name == "FLASH_CALL":
            print("\n📞 Kod FLASH CALL (o'tkazib yuborilgan qo'ng'iroq) orqali!")

        # Ask user to enter the code
        print("\n" + "-" * 60)
        code = input("🔑 Kodni kiriting (yoki 'q' chiqish uchun): ").strip()

        if code.lower() == 'q':
            print("❌ Bekor qilindi")
            await client.disconnect()
            return

        print(f"🔐 Verifying code: {code}")

        try:
            signed_in = await client.sign_in(
                phone_number=phone,
                phone_code_hash=sent_code.phone_code_hash,
                phone_code=code
            )

            if signed_in:
                me = await client.get_me()
                print("\n" + "=" * 60)
                print("✅ SUCCESS! Logged in as:")
                print(f"   Username: @{me.username}")
                print(f"   Name: {me.first_name} {me.last_name or ''}")
                print(f"   Phone: {me.phone_number}")
                print("=" * 60)
        except Exception as e:
            if "SESSION_PASSWORD_NEEDED" in str(e).upper():
                print("\n🔒 2FA parol kerak!")
                password = input("🔑 2FA parolni kiriting: ").strip()
                await client.check_password(password)
                me = await client.get_me()
                print(f"\n✅ SUCCESS! Logged in as @{me.username}")
            else:
                print(f"\n❌ Verification error: {e}")

    except FloodWait as e:
        print(f"\n⏳ FloodWait: {e.value} soniya kutish kerak")
    except Exception as e:
        print(f"\n❌ Error: {type(e).__name__}: {e}")
        import traceback
        traceback.print_exc()
    finally:
        try:
            await client.disconnect()
        except:
            pass


if __name__ == "__main__":
    if len(sys.argv) > 1:
        phone = sys.argv[1]
    else:
        phone = input("📱 Telefon raqamini kiriting: ").strip()

    asyncio.run(test_send_code(phone))
