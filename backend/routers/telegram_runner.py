"""
Telegram Runner Router - Run Telegram user account automation

Unlike Instagram (which uses ADB), Telegram uses MTProto API via Telethon.
No device required - runs directly on server.
"""

import os
import asyncio
from datetime import datetime
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from backend.database import get_db
from backend.db import get_async_db
from backend.dependencies import get_current_user
from backend.services.telegram_client import (
    TelegramUserClient,
    get_telegram_client,
    remove_telegram_client,
    _telegram_clients
)

router = APIRouter(prefix="/api/telegram", tags=["Telegram Runner"])

# Environment variables
TELEGRAM_API_ID = os.getenv("TELEGRAM_API_ID")
TELEGRAM_API_HASH = os.getenv("TELEGRAM_API_HASH")

# Global state for running bots (per user)
running_bots: Dict[int, Dict[str, Any]] = {}

# Store phone_code_hash for verification (per user)
pending_auth: Dict[int, Dict[str, str]] = {}


# ============================================
# Pydantic Models
# ============================================

class SendCodeRequest(BaseModel):
    phone: str


class VerifyCodeRequest(BaseModel):
    phone: str
    code: str


class Verify2FARequest(BaseModel):
    password: str


class StartRequest(BaseModel):
    bot_id: str


class SaveConfigRequest(BaseModel):
    api_id: str
    api_hash: str


class TelegramStatus(BaseModel):
    is_configured: bool  # API credentials configured
    is_authorized: bool  # Logged in to Telegram
    is_running: bool
    phone: Optional[str] = None
    username: Optional[str] = None
    bot_id: Optional[str] = None
    bot_name: Optional[str] = None
    status: str  # 'disconnected', 'connected', 'running', 'stopped', 'error'
    messages_sent: int = 0
    started_at: Optional[str] = None
    current_step: Optional[str] = None
    error: Optional[str] = None


class LogEntry(BaseModel):
    timestamp: str
    message: str


# ============================================
# Helper Functions
# ============================================

async def get_user_telegram_config(user_id: int) -> tuple[str, str]:
    """Get Telegram API credentials for user (from DB or env)"""
    from sqlalchemy import text as sa_text
    try:
        async with get_async_db() as session:
            result = await session.execute(
                sa_text("SELECT telegram_api_id, telegram_api_hash FROM users WHERE id = :uid"),
                {"uid": user_id}
            )
            row = result.fetchone()
            if row and row[0] and row[1]:
                return row[0], row[1]
    except Exception:
        pass

    # Fall back to environment variables
    if TELEGRAM_API_ID and TELEGRAM_API_HASH:
        return TELEGRAM_API_ID, TELEGRAM_API_HASH

    return None, None


async def save_user_telegram_config(user_id: int, api_id: str, api_hash: str):
    """Save Telegram API credentials for user"""
    from sqlalchemy import text as sa_text
    async with get_async_db() as session:
        await session.execute(
            sa_text("UPDATE users SET telegram_api_id = :api_id, telegram_api_hash = :api_hash WHERE id = :uid"),
            {"api_id": api_id, "api_hash": api_hash, "uid": user_id}
        )


async def check_api_credentials_for_user(user_id: int):
    """Check if Telegram API credentials are configured for user"""
    api_id, api_hash = await get_user_telegram_config(user_id)
    if not api_id or not api_hash:
        raise HTTPException(
            status_code=400,
            detail="Telegram API credentials not configured"
        )
    return api_id, api_hash


def check_api_credentials():
    """Check if Telegram API credentials are configured (legacy - env only)"""
    if not TELEGRAM_API_ID or not TELEGRAM_API_HASH:
        raise HTTPException(
            status_code=400,
            detail="Telegram API credentials not configured. Please set TELEGRAM_API_ID and TELEGRAM_API_HASH in .env"
        )


# In-memory conversation storage for Telegram (to avoid database locks)
telegram_conversations: Dict[str, List[Dict[str, str]]] = {}
MAX_HISTORY = 10


async def process_payment_markers(response: str, bot_id: str, user_id: int, telegram_user_id: str = None, telegram_username: str = None) -> str:
    """
    Process [PAYMENT:product:amount] markers in response and replace with actual payment links.
    Format: [PAYMENT:product_name:amount_in_som]
    Example: [PAYMENT:SOFT Spray:115000] -> actual Payme/Click links
    """
    import re

    pattern = r'\[PAYMENT:([^:]+):(\d+)\]'
    matches = re.findall(pattern, response)

    if not matches:
        return response

    try:
        from backend.routers.payments import create_order_for_bot

        for product_name, amount_str in matches:
            amount = int(amount_str)
            marker = f"[PAYMENT:{product_name}:{amount_str}]"

            try:
                # Create order and get payment links
                order_data = await create_order_for_bot(
                    user_id=user_id,
                    bot_id=bot_id,
                    telegram_user_id=telegram_user_id or "unknown",
                    telegram_username=telegram_username or "unknown",
                    amount=amount,
                    product_name=product_name.strip()
                )

                # Format payment links nicely for Telegram
                payme_link = order_data["payment_links"].get("payme", "")
                click_link = order_data["payment_links"].get("click", "")
                order_id = order_data['order_id']

                # Store order_id for later confirmation
                # Use short order reference (last 8 chars)
                order_ref = order_id[-8:]

                # Detect language from response (check for Cyrillic = Russian)
                has_cyrillic = any('\u0400' <= c <= '\u04ff' for c in response)

                if has_cyrillic:
                    # Russian text
                    payment_text = f"""💳 Ссылки для оплаты:

🔵 Payme: {payme_link}

🟢 Click: {click_link}

📋 Заказ: #{order_ref}
💰 Сумма: {amount:,} сум

✅ После оплаты отправьте последние 4 цифры вашей карты."""
                else:
                    # Uzbek text (default)
                    payment_text = f"""💳 To'lov havolalari:

🔵 Payme: {payme_link}

🟢 Click: {click_link}

📋 Buyurtma: #{order_ref}
💰 Summa: {amount:,} so'm

✅ To'lovdan keyin kartangizning oxirgi 4 raqamini yuboring."""

                response = response.replace(marker, payment_text)
                print(f"[PAYMENT] Created order #{order_id} for {product_name}: {amount} so'm")

                # Store the order_id in conversation context for later confirmation
                _store_pending_order(telegram_user_id, order_id)

            except Exception as e:
                print(f"[PAYMENT] Error creating order: {e}")
                import traceback
                traceback.print_exc()
                response = response.replace(marker, f"⚠️ To'lov tizimida xatolik. Iltimos, qayta urinib ko'ring.")

    except Exception as e:
        print(f"[PAYMENT] Import error: {e}")

    return response


# Store pending orders for confirmation
_pending_orders: Dict[str, str] = {}  # telegram_user_id -> order_id


def _store_pending_order(telegram_user_id: str, order_id: str):
    """Store order_id for later payment confirmation"""
    if telegram_user_id:
        _pending_orders[telegram_user_id] = order_id
        print(f"[PAYMENT] Stored pending order {order_id} for user {telegram_user_id}")


def _get_pending_order(telegram_user_id: str) -> Optional[str]:
    """Get pending order_id for user"""
    return _pending_orders.get(telegram_user_id)


async def process_payment_confirmation(message: str, telegram_user_id: str) -> Optional[str]:
    """
    Check if message is a card last 4 digits for payment confirmation.
    Returns confirmation message or None if not a payment confirmation.
    """
    import re

    # Check if message is exactly 4 digits
    if not re.match(r'^\d{4}$', message.strip()):
        return None

    # Check if user has a pending order
    order_id = _get_pending_order(telegram_user_id)
    if not order_id:
        return None

    card_last4 = message.strip()

    try:
        from backend.services.payment_service import get_payment_service

        payment_service = get_payment_service()
        result = payment_service.auto_verify_payment(order_id, card_last4)

        print(f"[PAYMENT] Verify result for {order_id}: {result}")

        if result.get("success"):
            # Clear pending order
            if telegram_user_id in _pending_orders:
                del _pending_orders[telegram_user_id]

            # Detect user's language from conversation history
            # Try all bot_id variants since we don't know which bot_id the user is chatting with
            is_russian = False
            matching_key = None
            for key in telegram_conversations:
                if key.startswith(f"tg_{telegram_user_id}_"):
                    matching_key = key
                    break
            if matching_key and matching_key in telegram_conversations:
                # Check last few messages for Cyrillic
                for msg in telegram_conversations[matching_key][-5:]:
                    if msg.get("role") == "user":
                        content = msg.get("content", "")
                        if any('\u0400' <= c <= '\u04ff' for c in content):
                            is_russian = True
                            break

            # Translate message codes to user's language
            msg_code = result.get('message_code', '')

            # Message translations
            messages = {
                "VERIFIED": {
                    "ru": "✅ Оплата подтверждена!\n\nСпасибо! Ваш заказ принят. Скоро доставим! 🚀",
                    "uz": "✅ To'lov tasdiqlandi!\n\nRahmat! Buyurtmangiz qabul qilindi. Tez orada yetkazib beramiz! 🚀"
                },
                "PAYMENT_NOT_FOUND": {
                    "ru": "❌ Оплата не найдена.\n\nУбедитесь, что оплата прошла успешно, или попробуйте снова.",
                    "uz": "❌ To'lov topilmadi.\n\nIltimos, to'lov qilganingizga ishonch hosil qiling yoki qaytadan urinib ko'ring."
                },
                "CHECKING": {
                    "ru": "⏳ Оплата проверяется...\n\nЕсли вы оплатили, скоро подтвердится.",
                    "uz": "⏳ To'lov tekshirilmoqda...\n\nAgar to'lov qilgan bo'lsangiz, tez orada tasdiqlanadi."
                },
                "ORDER_NOT_FOUND": {
                    "ru": "❌ Заказ не найден.",
                    "uz": "❌ Buyurtma topilmadi."
                }
            }

            lang = "ru" if is_russian else "uz"
            msg = messages.get(msg_code, {}).get(lang, messages.get("CHECKING", {}).get(lang, ""))

            if result.get("verified"):
                if is_russian:
                    return f"""{msg}

📋 Заказ: #{order_id[-8:]}
💳 Карта: ****{card_last4}"""
                else:
                    return f"""{msg}

📋 Buyurtma: #{order_id[-8:]}
💳 Karta: ****{card_last4}"""
            else:
                if is_russian:
                    return f"""{msg}

📋 Заказ: #{order_id[-8:]}
💳 Карта: ****{card_last4}"""
                else:
                    return f"""{msg}

📋 Buyurtma: #{order_id[-8:]}
💳 Karta: ****{card_last4}"""
        else:
            # Xatolik
            if is_russian:
                return f"❌ Произошла ошибка. Попробуйте позже."
            else:
                return f"❌ Xatolik yuz berdi. Keyinroq urinib ko'ring."

    except Exception as e:
        print(f"[PAYMENT] Confirmation error: {e}")
        import traceback
        traceback.print_exc()
        return None


async def get_ai_response(bot_id: str, user_id: int, message: str, username: str, telegram_user_id: str = None) -> Optional[str]:
    """Get AI response using the bot's flow with message history support"""
    try:
        # Cast to plain str — Pyrogram Str subclass breaks Gemini SDK
        message = str(message)

        # First check if this is a payment confirmation (4 digit card number)
        payment_response = await process_payment_confirmation(message, telegram_user_id)
        if payment_response:
            return payment_response

        from backend.routers.execute import FlowExecutor
        import json

        # Use in-memory conversation storage
        conversation_key = f"tg_{telegram_user_id or username}_{bot_id}"

        if conversation_key not in telegram_conversations:
            telegram_conversations[conversation_key] = []

        history = telegram_conversations[conversation_key]

        # Add user message to history
        history.append({"role": "user", "content": message})

        # Keep only last MAX_HISTORY messages
        if len(history) > MAX_HISTORY:
            telegram_conversations[conversation_key] = history[-MAX_HISTORY:]
            history = telegram_conversations[conversation_key]

        # Build chat history string for context
        chat_history = ""
        if len(history) > 1:  # More than just current message
            chat_history = "\n\n--- CHAT HISTORY ---\n"
            for msg in history[:-1]:  # Exclude current message
                role = "User" if msg["role"] == "user" else "Assistant"
                chat_history += f"{role}: {msg['content']}\n"
            chat_history += "--- END HISTORY ---\n\n"

        # Get bot flow from database (PostgreSQL)
        from sqlalchemy import text as sa_text
        async with get_async_db() as session:
            result = await session.execute(
                sa_text("SELECT nodes, edges, variables FROM bot_flows WHERE bot_id = :bot_id"),
                {"bot_id": bot_id}
            )
            flow = result.fetchone()

        if not flow:
            return None

        # PostgreSQL JSONB returns native Python objects, SQLite returns strings
        nodes = flow[0] if isinstance(flow[0], list) else json.loads(flow[0] or "[]")
        edges = flow[1] if isinstance(flow[1], list) else json.loads(flow[1] or "[]")
        variables = flow[2] if isinstance(flow[2], dict) else (json.loads(flow[2]) if flow[2] else {})

        # Add context to variables
        variables["telegram_username"] = username
        variables["telegram_user_id"] = telegram_user_id
        variables["chat_id"] = telegram_user_id  # CRITICAL: unique per user for memory isolation
        variables["chat_history"] = chat_history

        executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id)
        response = await executor.execute(message, user_id)

        # Process payment markers [PAYMENT:product:amount] -> actual links
        if response and "[PAYMENT:" in response:
            response = await process_payment_markers(response, bot_id, user_id, telegram_user_id, username)

        # Add assistant response to history (only if we got a response)
        if response:
            history.append({"role": "assistant", "content": response})

        return response
    except Exception as e:
        print(f"Error getting AI response: {e}")
        import traceback
        traceback.print_exc()
        return None


# ============================================
# Logs Storage (in-memory, per user)
# ============================================

user_logs: Dict[int, List[str]] = {}
MAX_LOGS = 200


def add_log(user_id: int, message: str):
    """Add log entry for user"""
    if user_id not in user_logs:
        user_logs[user_id] = []

    timestamp = datetime.now().strftime("%H:%M:%S")
    log_entry = f"[{timestamp}] {message}"
    user_logs[user_id].append(log_entry)

    # Keep only last MAX_LOGS entries
    if len(user_logs[user_id]) > MAX_LOGS:
        user_logs[user_id] = user_logs[user_id][-MAX_LOGS:]


def get_logs(user_id: int) -> List[str]:
    """Get logs for user"""
    return user_logs.get(user_id, [])


def clear_logs(user_id: int):
    """Clear logs for user"""
    user_logs[user_id] = []


# ============================================
# Endpoints
# ============================================

@router.get("/config")
async def get_config(user: dict = Depends(get_current_user)):
    """Check if Telegram API is configured (user-specific or from env)"""
    user_id = user["id"]
    api_id, api_hash = await get_user_telegram_config(user_id)
    is_configured = bool(api_id and api_hash)

    return {
        "is_configured": is_configured,
        "api_id_set": bool(api_id),
        "api_hash_set": bool(api_hash),
        "source": "user" if (api_id and api_id != TELEGRAM_API_ID) else "env" if is_configured else None
    }


@router.post("/config")
async def save_config(data: SaveConfigRequest, user: dict = Depends(get_current_user)):
    """Save Telegram API credentials for user"""
    user_id = user["id"]

    # Validate API ID is numeric
    try:
        int(data.api_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="API ID must be a number")

    # Validate API Hash length (should be 32 characters)
    if len(data.api_hash) != 32:
        raise HTTPException(status_code=400, detail="API Hash must be 32 characters")

    await save_user_telegram_config(user_id, data.api_id, data.api_hash)

    return {
        "success": True,
        "message": "Telegram API credentials saved successfully"
    }


@router.get("/status", response_model=TelegramStatus)
async def get_status(user: dict = Depends(get_current_user)):
    """Get current Telegram bot status"""
    user_id = user["id"]

    api_id, api_hash = await get_user_telegram_config(user_id)
    is_configured = bool(api_id and api_hash)

    # Check if we have an active client
    if user_id in running_bots:
        state = running_bots[user_id]
        return TelegramStatus(
            is_configured=is_configured,
            is_authorized=state.get('is_authorized', False),
            is_running=state.get('is_running', False),
            phone=state.get('phone'),
            username=state.get('username'),
            bot_id=state.get('bot_id'),
            bot_name=state.get('bot_name'),
            status=state.get('status', 'disconnected'),
            messages_sent=state.get('messages_sent', 0),
            started_at=state.get('started_at'),
            current_step=state.get('current_step'),
            error=state.get('error')
        )

    # Check for existing session (lightweight — no connect/disconnect)
    if is_configured:
        import os
        from pathlib import Path
        sessions_dir = Path(__file__).parent.parent.parent / "telegram_sessions"
        session_string_file = sessions_dir / f"user_{user_id}.session_string"
        session_file = sessions_dir / f"user_{user_id}.session"

        has_session = session_string_file.exists() or session_file.exists()

        if has_session:
            # Check if client has cached state
            if user_id in _telegram_clients:
                client = _telegram_clients[user_id]
                username = client.state.get('username')
                phone = client.state.get('phone')
                is_auth = client.state.get('is_authorized', False)
            else:
                username = None
                phone = None
                is_auth = True  # session file exists, assume authorized

            return TelegramStatus(
                is_configured=True,
                is_authorized=is_auth,
                is_running=False,
                phone=phone,
                username=username,
                status='connected',
                messages_sent=0,
                current_step='Ready'
            )

    return TelegramStatus(
        is_configured=is_configured,
        is_authorized=False,
        is_running=False,
        status='disconnected',
        messages_sent=0
    )


@router.post("/auth/reset")
async def reset_auth_state(user: dict = Depends(get_current_user)):
    """Reset all authentication state for user - use when stuck"""
    user_id = user["id"]

    add_log(user_id, "🔄 Resetting auth state...")

    # Clear pending auth
    if user_id in pending_auth:
        del pending_auth[user_id]
        add_log(user_id, "  - Cleared pending_auth")

    # Clear and remove telegram client
    try:
        from backend.services.telegram_client import _telegram_clients
        if user_id in _telegram_clients:
            client = _telegram_clients[user_id]
            # Clear auth flag
            client._auth_in_progress = False
            # Disconnect client
            if client.client:
                try:
                    await client.client.disconnect()
                except:
                    pass
                client.client = None
            # Remove from dict
            del _telegram_clients[user_id]
            add_log(user_id, "  - Cleared telegram client")
    except Exception as e:
        add_log(user_id, f"  - Error clearing client: {e}")

    # Delete session files
    from pathlib import Path
    sessions_dir = Path(__file__).parent.parent.parent / "telegram_sessions"
    session_patterns = [
        f"user_{user_id}.session",
        f"user_{user_id}.session-journal",
        f"user_{user_id}.session_string"
    ]
    for pattern in session_patterns:
        session_file = sessions_dir / pattern
        if session_file.exists():
            try:
                session_file.unlink()
                add_log(user_id, f"  - Deleted {pattern}")
            except:
                pass

    add_log(user_id, "✅ Auth state reset complete!")

    return {
        "success": True,
        "message": "Authentication state reset. You can now try logging in again."
    }


@router.get("/auth/test-api")
async def test_api_credentials(user: dict = Depends(get_current_user)):
    """Test if API credentials are valid by connecting to Telegram"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    from pyrogram import Client
    import tempfile

    add_log(user_id, f"Testing API credentials (API_ID: {api_id})")

    try:
        # Create a temporary client just to test connection
        temp_session = tempfile.mktemp()
        test_client = Client(
            temp_session,
            api_id=int(api_id),
            api_hash=api_hash
        )
        await test_client.connect()
        await test_client.disconnect()

        add_log(user_id, "✅ API credentials are valid!")
        return {
            "success": True,
            "message": "API credentials are valid",
            "api_id": api_id
        }
    except Exception as e:
        error_msg = str(e)
        add_log(user_id, f"❌ API test failed: {error_msg}")
        return {
            "success": False,
            "error": error_msg,
            "api_id": api_id
        }


@router.post("/auth/send-code")
async def send_code(data: SendCodeRequest, user: dict = Depends(get_current_user)):
    """Send verification code to phone number"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    add_log(user_id, f"Sending code to {data.phone}...")

    client = get_telegram_client(
        user_id=user_id,
        bot_id="",
        api_id=int(api_id),
        api_hash=api_hash,
        on_log=lambda msg: add_log(user_id, msg)
    )

    result = await client.send_code(data.phone)

    if result.get('success'):
        # Store phone_code_hash for verification
        pending_auth[user_id] = {
            'phone': data.phone,
            'phone_code_hash': result['phone_code_hash']
        }
        code_type = result.get('code_type', 'Unknown')
        add_log(user_id, f"Code sent successfully (type: {code_type})")
        return {
            "success": True,
            "message": f"Verification code sent via {code_type}",
            "code_type": code_type,
            "next_type": result.get('next_type'),
            "timeout": result.get('timeout'),
            "can_resend": result.get('next_type') != 'None'
        }
    else:
        add_log(user_id, f"Failed: {result.get('error')}")
        raise HTTPException(status_code=400, detail=result.get('error', 'Failed to send code'))


@router.post("/auth/resend-code")
async def resend_code(user: dict = Depends(get_current_user)):
    """Resend verification code via SMS (if first code didn't arrive)"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    if user_id not in pending_auth:
        raise HTTPException(status_code=400, detail="No pending authentication. Send code first.")

    auth_data = pending_auth[user_id]
    add_log(user_id, "Resending code via SMS...")

    client = get_telegram_client(
        user_id=user_id,
        bot_id="",
        api_id=int(api_id),
        api_hash=api_hash,
        on_log=lambda msg: add_log(user_id, msg)
    )

    result = await client.resend_code(auth_data['phone'], auth_data['phone_code_hash'])

    if result.get('success'):
        # Update the phone_code_hash
        pending_auth[user_id]['phone_code_hash'] = result['phone_code_hash']
        add_log(user_id, f"Code resent via {result.get('code_type', 'SMS')}")
        return {
            "success": True,
            "message": f"Code resent via {result.get('code_type', 'SMS')}",
            "code_type": result.get('code_type'),
            "next_type": result.get('next_type')
        }
    else:
        add_log(user_id, f"Failed: {result.get('error')}")
        raise HTTPException(status_code=400, detail=result.get('error', 'Failed to resend code'))


@router.post("/auth/verify-code")
async def verify_code(data: VerifyCodeRequest, user: dict = Depends(get_current_user)):
    """Verify the code sent to phone"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    if user_id not in pending_auth:
        raise HTTPException(status_code=400, detail="No pending authentication. Send code first.")

    auth_data = pending_auth[user_id]
    add_log(user_id, "Verifying code...")

    client = get_telegram_client(
        user_id=user_id,
        bot_id="",
        api_id=int(api_id),
        api_hash=api_hash,
        on_log=lambda msg: add_log(user_id, msg)
    )

    result = await client.verify_code(
        phone=auth_data['phone'],
        code=data.code,
        phone_code_hash=auth_data['phone_code_hash']
    )

    if result.get('success'):
        del pending_auth[user_id]
        add_log(user_id, f"Authorized as @{result.get('username')}")
        return {
            "success": True,
            "username": result.get('username'),
            "phone": result.get('phone')
        }
    elif result.get('needs_2fa'):
        add_log(user_id, "2FA required")
        return {
            "success": False,
            "needs_2fa": True,
            "message": "2FA password required"
        }
    else:
        add_log(user_id, f"Failed: {result.get('error')}")
        raise HTTPException(status_code=400, detail=result.get('error', 'Verification failed'))


@router.post("/auth/verify-2fa")
async def verify_2fa(data: Verify2FARequest, user: dict = Depends(get_current_user)):
    """Verify 2FA password"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    add_log(user_id, "Verifying 2FA...")

    client = get_telegram_client(
        user_id=user_id,
        bot_id="",
        api_id=int(api_id),
        api_hash=api_hash,
        on_log=lambda msg: add_log(user_id, msg)
    )

    result = await client.verify_2fa(data.password)

    if result.get('success'):
        if user_id in pending_auth:
            del pending_auth[user_id]
        add_log(user_id, f"2FA verified. Authorized as @{result.get('username')}")
        return {
            "success": True,
            "username": result.get('username'),
            "phone": result.get('phone')
        }
    else:
        add_log(user_id, f"2FA failed: {result.get('error')}")
        raise HTTPException(status_code=400, detail=result.get('error', '2FA verification failed'))


@router.post("/auth/logout")
async def logout(user: dict = Depends(get_current_user)):
    """Logout from Telegram and delete session"""
    user_id = user["id"]

    add_log(user_id, "Logging out...")

    # Stop bot if running
    if user_id in running_bots and running_bots[user_id].get('is_running'):
        await stop_bot(user)

    # Clear running_bots state so status endpoint returns disconnected
    if user_id in running_bots:
        del running_bots[user_id]

    try:
        api_id, api_hash = await get_user_telegram_config(user_id)
        if api_id and api_hash:
            client = get_telegram_client(
                user_id=user_id,
                bot_id="",
                api_id=int(api_id),
                api_hash=api_hash
            )
            await client.logout()
            remove_telegram_client(user_id)
    except Exception as e:
        print(f"Error during telegram logout: {e}")
        remove_telegram_client(user_id)

    add_log(user_id, "Logged out")
    return {"success": True, "message": "Logged out"}


@router.post("/start")
async def start_bot(data: StartRequest, user: dict = Depends(get_current_user)):
    """Start Telegram bot for a specific bot configuration"""
    user_id = user["id"]
    api_id, api_hash = await check_api_credentials_for_user(user_id)

    # Check if already running
    if user_id in running_bots and running_bots[user_id].get('is_running'):
        raise HTTPException(status_code=400, detail="Bot already running. Stop it first.")

    # Verify bot exists (PostgreSQL)
    from sqlalchemy import text as sa_text
    async with get_async_db() as session:
        result = await session.execute(
            sa_text("SELECT id, name FROM bots WHERE id = :bot_id AND user_id = :user_id"),
            {"bot_id": data.bot_id, "user_id": user_id}
        )
        bot = result.fetchone()

    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")

    bot_name = bot[1]
    add_log(user_id, f"Starting bot: {bot_name}...")

    # Create client with response generator
    async def response_generator(message: str, username: str, telegram_user_id: str = None) -> Optional[str]:
        return await get_ai_response(data.bot_id, user_id, message, username, telegram_user_id)

    def on_status_change(state: Dict[str, Any]):
        if user_id in running_bots:
            running_bots[user_id].update({
                'status': state.get('status', 'disconnected'),
                'messages_sent': state.get('messages_sent', 0),
                'current_step': state.get('current_step'),
                'error': state.get('error')
            })

    client = get_telegram_client(
        user_id=user_id,
        bot_id=data.bot_id,
        api_id=int(api_id),
        api_hash=api_hash,
        on_log=lambda msg: add_log(user_id, msg),
        on_status_change=on_status_change,
        generate_response=response_generator
    )

    # Check if session files exist (don't call check_session — it races with status polling)
    import os
    session_string_file = f"{client.session_name}.session_string"
    session_file = f"{client.session_name}.session"
    if not os.path.exists(session_string_file) and not os.path.exists(session_file):
        raise HTTPException(status_code=401, detail="Not authorized. Please login first.")

    # Initialize state
    running_bots[user_id] = {
        'bot_id': data.bot_id,
        'bot_name': bot_name,
        'is_authorized': True,
        'is_running': True,
        'phone': client.state.get('phone'),
        'username': client.state.get('username'),
        'status': 'running',
        'messages_sent': 0,
        'started_at': datetime.now().isoformat(),
        'current_step': 'Starting...',
        'error': None,
        'task': None
    }

    # Start bot in background
    async def run_bot():
        try:
            await client.start()
        except asyncio.CancelledError:
            pass
        except Exception as e:
            add_log(user_id, f"Bot error: {e}")
            if user_id in running_bots:
                running_bots[user_id]['status'] = 'error'
                running_bots[user_id]['error'] = str(e)
                running_bots[user_id]['is_running'] = False

    task = asyncio.create_task(run_bot())
    running_bots[user_id]['task'] = task

    add_log(user_id, "Bot started!")

    return {
        "success": True,
        "bot_id": data.bot_id,
        "bot_name": bot_name,
        "message": "Bot started"
    }


@router.post("/stop")
async def stop_bot(user: dict = Depends(get_current_user)):
    """Stop running Telegram bot"""
    user_id = user["id"]

    if user_id not in running_bots:
        raise HTTPException(status_code=400, detail="No bot running")

    add_log(user_id, "Stopping bot...")

    # Stop the client
    try:
        api_id, api_hash = await get_user_telegram_config(user_id)
        if api_id and api_hash:
            client = get_telegram_client(
                user_id=user_id,
                bot_id=running_bots[user_id].get('bot_id', ''),
                api_id=int(api_id),
                api_hash=api_hash
            )
            await client.stop()
    except:
        pass

    # Cancel the task
    task = running_bots[user_id].get('task')
    if task and not task.done():
        task.cancel()
        try:
            await asyncio.wait_for(asyncio.shield(task), timeout=2.0)
        except (asyncio.CancelledError, asyncio.TimeoutError):
            pass

    running_bots[user_id]['is_running'] = False
    running_bots[user_id]['status'] = 'stopped'
    running_bots[user_id]['current_step'] = 'Stopped'

    add_log(user_id, "Bot stopped")

    return {"success": True, "message": "Bot stopped"}


@router.get("/logs")
async def get_bot_logs(user: dict = Depends(get_current_user)):
    """Get bot logs"""
    user_id = user["id"]
    logs = get_logs(user_id)
    return {"logs": logs}


@router.post("/logs/clear")
async def clear_bot_logs(user: dict = Depends(get_current_user)):
    """Clear bot logs"""
    user_id = user["id"]
    clear_logs(user_id)
    return {"success": True}
