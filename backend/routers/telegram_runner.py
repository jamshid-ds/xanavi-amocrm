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
from backend.dependencies import get_current_user
from backend.services.telegram_client import (
    TelegramUserClient,
    get_telegram_client,
    remove_telegram_client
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

def get_user_telegram_config(user_id: int) -> tuple[str, str]:
    """Get Telegram API credentials for user (from DB or env)"""
    # First check user-specific config in database
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT telegram_api_id, telegram_api_hash
            FROM users WHERE id = ?
        """, (user_id,))
        row = cursor.fetchone()
        if row and row['telegram_api_id'] and row['telegram_api_hash']:
            return row['telegram_api_id'], row['telegram_api_hash']

    # Fall back to environment variables
    if TELEGRAM_API_ID and TELEGRAM_API_HASH:
        return TELEGRAM_API_ID, TELEGRAM_API_HASH

    return None, None


def save_user_telegram_config(user_id: int, api_id: str, api_hash: str):
    """Save Telegram API credentials for user"""
    with get_db() as conn:
        # Ensure columns exist
        try:
            conn.execute("""
                ALTER TABLE users ADD COLUMN telegram_api_id TEXT
            """)
        except:
            pass
        try:
            conn.execute("""
                ALTER TABLE users ADD COLUMN telegram_api_hash TEXT
            """)
        except:
            pass

        conn.execute("""
            UPDATE users SET telegram_api_id = ?, telegram_api_hash = ?
            WHERE id = ?
        """, (api_id, api_hash, user_id))
        conn.commit()


def check_api_credentials_for_user(user_id: int):
    """Check if Telegram API credentials are configured for user"""
    api_id, api_hash = get_user_telegram_config(user_id)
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


async def get_ai_response(bot_id: str, user_id: int, message: str, username: str, telegram_user_id: str = None) -> Optional[str]:
    """Get AI response using the bot's flow with message history support"""
    try:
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

        # Get bot flow from database (quick read operation)
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT bf.nodes, bf.edges, bf.variables
                FROM bot_flows bf
                WHERE bf.bot_id = ?
            """, (bot_id,))
            flow = cursor.fetchone()

        if not flow:
            return None

        nodes = json.loads(flow["nodes"] or "[]")
        edges = json.loads(flow["edges"] or "[]")
        variables = json.loads(flow["variables"]) if flow["variables"] else {}

        # Add context to variables
        variables["telegram_username"] = username
        variables["chat_history"] = chat_history

        executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id)
        response = await executor.execute(message, user_id)

        # Add assistant response to history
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
    api_id, api_hash = get_user_telegram_config(user_id)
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

    save_user_telegram_config(user_id, data.api_id, data.api_hash)

    return {
        "success": True,
        "message": "Telegram API credentials saved successfully"
    }


@router.get("/status", response_model=TelegramStatus)
async def get_status(user: dict = Depends(get_current_user)):
    """Get current Telegram bot status"""
    user_id = user["id"]

    api_id, api_hash = get_user_telegram_config(user_id)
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

    # Check for existing session
    if is_configured:
        try:
            client = get_telegram_client(
                user_id=user_id,
                bot_id="",
                api_id=int(api_id),
                api_hash=api_hash
            )
            is_authorized = await client.check_session()

            if is_authorized:
                return TelegramStatus(
                    is_configured=True,
                    is_authorized=True,
                    is_running=False,
                    phone=client.state.get('phone'),
                    username=client.state.get('username'),
                    status='connected',
                    messages_sent=0,
                    current_step='Ready'
                )
        except Exception as e:
            print(f"Session check error: {e}")

    return TelegramStatus(
        is_configured=is_configured,
        is_authorized=False,
        is_running=False,
        status='disconnected',
        messages_sent=0
    )


@router.post("/auth/send-code")
async def send_code(data: SendCodeRequest, user: dict = Depends(get_current_user)):
    """Send verification code to phone number"""
    user_id = user["id"]
    api_id, api_hash = check_api_credentials_for_user(user_id)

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
        add_log(user_id, "Code sent successfully")
        return {"success": True, "message": "Verification code sent"}
    else:
        add_log(user_id, f"Failed: {result.get('error')}")
        raise HTTPException(status_code=400, detail=result.get('error', 'Failed to send code'))


@router.post("/auth/verify-code")
async def verify_code(data: VerifyCodeRequest, user: dict = Depends(get_current_user)):
    """Verify the code sent to phone"""
    user_id = user["id"]
    api_id, api_hash = check_api_credentials_for_user(user_id)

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
    api_id, api_hash = check_api_credentials_for_user(user_id)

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

    try:
        api_id, api_hash = get_user_telegram_config(user_id)
        if api_id and api_hash:
            client = get_telegram_client(
                user_id=user_id,
                bot_id="",
                api_id=int(api_id),
                api_hash=api_hash
            )
            await client.logout()
            remove_telegram_client(user_id)
    except:
        pass

    add_log(user_id, "Logged out")
    return {"success": True, "message": "Logged out"}


@router.post("/start")
async def start_bot(data: StartRequest, user: dict = Depends(get_current_user)):
    """Start Telegram bot for a specific bot configuration"""
    user_id = user["id"]
    api_id, api_hash = check_api_credentials_for_user(user_id)

    # Check if already running
    if user_id in running_bots and running_bots[user_id].get('is_running'):
        raise HTTPException(status_code=400, detail="Bot already running. Stop it first.")

    # Verify bot exists
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, name FROM bots WHERE id = ? AND user_id = ?",
            (data.bot_id, user_id)
        )
        bot = cursor.fetchone()

        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

    add_log(user_id, f"Starting bot: {bot['name']}...")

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

    # Check if authorized
    if not await client.check_session():
        raise HTTPException(status_code=401, detail="Not authorized. Please login first.")

    # Initialize state
    running_bots[user_id] = {
        'bot_id': data.bot_id,
        'bot_name': bot['name'],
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
        "bot_name": bot['name'],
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
        api_id, api_hash = get_user_telegram_config(user_id)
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
