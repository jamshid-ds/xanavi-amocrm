"""
Instagram Graph API Router — Official Instagram Messaging via Meta Webhooks

Architecture:
  Instagram User sends DM → Meta Webhook → POST /api/ig/webhook
  → Parse message → Find bot by page_id → FlowExecutor (RAG + Variables + LLM)
  → Send reply via Graph API → POST /{page-id}/messages

Endpoints:
  GET  /api/ig/webhook         — Meta webhook verification (challenge)
  POST /api/ig/webhook         — Receive incoming messages from Meta
  POST /api/ig/config          — Save Instagram Graph API credentials
  GET  /api/ig/config          — Get current config
  GET  /api/ig/status          — Check webhook connectivity
  POST /api/ig/ice-breakers    — Set ice breaker questions
  GET  /api/ig/logs            — Get message logs
  POST /api/ig/logs/clear      — Clear logs
"""

import os
import json
import asyncio
import httpx
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, HTTPException, Depends, Request, Response
from pydantic import BaseModel

from backend.database import get_db
from backend.dependencies import get_current_user
from backend.services.instagram_graph_client import InstagramGraphClient, InstagramGraphAPIError

router = APIRouter(prefix="/api/ig", tags=["Instagram Graph API"])


# ============================================
# In-memory state
# ============================================

# Conversation IDs per Instagram user (key → conversation_id)
ig_conversations: Dict[str, str] = {}

# Rate limiting: page_id → list of send timestamps
rate_limit_tracker: Dict[str, List[float]] = {}
RATE_LIMIT_PER_HOUR = 200

# Logs per user
user_logs: Dict[int, List[str]] = {}
MAX_LOGS = 200

# Track 24-hour windows: IGSID → last user message timestamp
message_windows: Dict[str, float] = {}

# Processed message IDs (deduplication)
processed_messages: Dict[str, float] = {}
DEDUP_TTL_SECONDS = 300  # 5 minutes


# ============================================
# Pydantic Models
# ============================================

class IGConfigRequest(BaseModel):
    bot_id: str
    page_id: str
    access_token: str
    app_secret: str
    webhook_verify_token: Optional[str] = None


class IceBreakerRequest(BaseModel):
    bot_id: str
    ice_breakers: list[dict]  # [{"question": "...", "payload": "..."}]


# ============================================
# Helpers
# ============================================

def add_log(user_id: int, message: str):
    """Add log entry for user"""
    if user_id not in user_logs:
        user_logs[user_id] = []

    timestamp = datetime.now().strftime("%H:%M:%S")
    log_entry = f"[{timestamp}] {message}"
    user_logs[user_id].append(log_entry)
    print(f"[IG:{user_id}] {message}")

    if len(user_logs[user_id]) > MAX_LOGS:
        user_logs[user_id] = user_logs[user_id][-MAX_LOGS:]


def get_config_by_page_id(page_id: str) -> Optional[dict]:
    """Look up Instagram Graph config by page_id or ig_business_account_id"""
    with get_db() as conn:
        cursor = conn.cursor()
        # Webhook sends IG Business Account ID, config stores Facebook Page ID
        # Check both fields
        cursor.execute("""
            SELECT igc.*, b.name as bot_name
            FROM instagram_graph_config igc
            JOIN bots b ON igc.bot_id = b.id
            WHERE (igc.page_id = ? OR igc.ig_business_account_id = ?)
            AND igc.is_active = 1
        """, (page_id, page_id))
        row = cursor.fetchone()
        if row:
            return dict(row)
    return None


def check_rate_limit(page_id: str) -> bool:
    """Check if we're within the 200 messages/hour rate limit"""
    now = datetime.now().timestamp()
    hour_ago = now - 3600

    if page_id not in rate_limit_tracker:
        rate_limit_tracker[page_id] = []

    # Remove old entries
    rate_limit_tracker[page_id] = [
        ts for ts in rate_limit_tracker[page_id] if ts > hour_ago
    ]

    return len(rate_limit_tracker[page_id]) < RATE_LIMIT_PER_HOUR


def record_sent_message(page_id: str):
    """Record a sent message for rate limiting"""
    if page_id not in rate_limit_tracker:
        rate_limit_tracker[page_id] = []
    rate_limit_tracker[page_id].append(datetime.now().timestamp())


def is_within_24h_window(sender_id: str) -> bool:
    """Check if we're within the 24-hour messaging window for this user"""
    if sender_id not in message_windows:
        return False
    last_msg_time = message_windows[sender_id]
    return (datetime.now().timestamp() - last_msg_time) < 86400  # 24 hours


def is_duplicate_message(message_id: str) -> bool:
    """Check if we already processed this message (Meta can send duplicates)"""
    now = datetime.now().timestamp()

    # Cleanup old entries
    expired = [mid for mid, ts in processed_messages.items() if now - ts > DEDUP_TTL_SECONDS]
    for mid in expired:
        del processed_messages[mid]

    if message_id in processed_messages:
        return True

    processed_messages[message_id] = now
    return False


async def get_ai_response(bot_id: str, user_id: int, message: str, sender_id: str, sender_name: str = "Unknown") -> Optional[str]:
    """Get AI response using chat_with_bot — same path as Instagram (Device) / ADB bot"""
    try:
        from backend.routers.execute import chat_with_bot, ChatRequest

        # Use sender_id as conversation key for memory
        conversation_key = f"ig_{sender_id}_{bot_id}"
        existing_conv_id = ig_conversations.get(conversation_key)

        # Build request — same as frontend api.chatWithBot()
        request = ChatRequest(
            message=message,
            conversation_id=existing_conv_id
        )

        # Create a fake user dict for auth
        fake_user = {"id": user_id, "username": "ig_webhook"}

        result = await chat_with_bot(bot_id, request, fake_user)

        # Store conversation_id for future messages
        if result.get("conversation_id"):
            ig_conversations[conversation_key] = result["conversation_id"]

        response = result.get("response")

        # Process payment markers
        if response and "[PAYMENT:" in response:
            from backend.routers.telegram_runner import process_payment_markers
            response = await process_payment_markers(
                response, bot_id, user_id, sender_id, sender_name
            )

        return response

    except Exception as e:
        print(f"[IG] Error getting AI response: {e}")
        import traceback
        traceback.print_exc()
        return None


async def track_ig_user(user_id: int, bot_id: str, sender_id: str, sender_name: str, direction: str = "user"):
    """Track Instagram user in database"""
    try:
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO instagram_bot_users (user_id, bot_id, instagram_username, last_message_at, last_message_from, message_count)
                VALUES (?, ?, ?, ?, ?, 1)
                ON CONFLICT(user_id, bot_id, instagram_username) DO UPDATE SET
                    message_count = message_count + 1,
                    last_message_at = excluded.last_message_at,
                    last_message_from = excluded.last_message_from,
                    updated_at = excluded.last_message_at
            """, (user_id, bot_id, f"ig:{sender_id}:{sender_name}", datetime.now().isoformat(), direction))
            conn.commit()
    except Exception as e:
        print(f"[IG] Error tracking user: {e}")


# ============================================
# Webhook Endpoints (NO AUTH — called by Meta)
# ============================================

@router.get("/webhook")
async def verify_webhook(request: Request):
    """
    Meta webhook verification challenge.

    Meta sends:
      GET /api/ig/webhook?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=CHALLENGE

    We verify the token and return the challenge as plain text.
    """
    mode = request.query_params.get("hub.mode")
    token = request.query_params.get("hub.verify_token")
    challenge = request.query_params.get("hub.challenge")

    if not mode or not token or not challenge:
        raise HTTPException(status_code=400, detail="Missing parameters")

    if mode != "subscribe":
        raise HTTPException(status_code=400, detail="Invalid mode")

    # Find config with matching verify_token
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT * FROM instagram_graph_config
            WHERE webhook_verify_token = ? AND is_active = 1
        """, (token,))
        config = cursor.fetchone()

    if not config:
        print(f"[IG] Webhook verification failed: token '{token}' not found")
        raise HTTPException(status_code=403, detail="Invalid verify token")

    print(f"[IG] Webhook verified for page_id={config['page_id']}")

    # Return challenge as plain text (required by Meta)
    return Response(content=challenge, media_type="text/plain")


@router.post("/webhook")
async def receive_webhook(request: Request):
    """
    Receive incoming messages from Meta.

    Meta sends webhook events when users send DMs to the Instagram Business account.
    We process the message, generate AI response, and send it back.

    IMPORTANT: Must return 200 within 20 seconds or Meta will retry.
    """
    # Read raw body for signature verification
    body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256", "")

    # Parse JSON
    try:
        data = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON")

    # Must be instagram object
    if data.get("object") != "instagram":
        return {"status": "ignored", "reason": "not instagram"}

    # Process entries asynchronously (return 200 fast, process in background)
    asyncio.create_task(_process_webhook_entries(body, data, signature))

    # Return 200 immediately (Meta requires fast response)
    return {"status": "ok"}


async def _process_webhook_entries(raw_body: bytes, data: dict, signature: str = ""):
    """Process webhook entries in background"""
    entries = data.get("entry", [])

    for entry in entries:
        page_id = str(entry.get("id", ""))

        # Look up config for this page
        config = get_config_by_page_id(page_id)
        if not config:
            print(f"[IG] No config found for page_id={page_id}")
            continue

        # Verify webhook signature if app_secret is configured
        if config.get("app_secret") and signature:
            is_valid = InstagramGraphClient.verify_webhook_signature(
                raw_body, signature, config["app_secret"]
            )
            if not is_valid:
                print(f"[IG] ⚠️ Invalid webhook signature for page_id={page_id}")
                continue

        user_id = config["user_id"]
        bot_id = config["bot_id"]
        access_token = config["access_token"]

        # Process messaging events
        messaging_events = entry.get("messaging", [])
        for event in messaging_events:
            await _process_messaging_event(event, config)


async def _process_messaging_event(event: dict, config: dict):
    """Process a single messaging event"""
    sender_id = event.get("sender", {}).get("id", "")
    recipient_id = event.get("recipient", {}).get("id", "")
    timestamp = event.get("timestamp", 0)

    page_id = config["page_id"]
    ig_account_id = config.get("ig_business_account_id", "")
    bot_id = config["bot_id"]
    user_id = config["user_id"]
    access_token = config["access_token"]

    # Ignore messages FROM the page (our own messages echoed back)
    # Webhook uses IG Business Account ID, not Facebook Page ID
    if sender_id == page_id or sender_id == ig_account_id:
        return

    # Handle different event types
    message = event.get("message", {})
    postback = event.get("postback", {})

    if message:
        await _handle_message(sender_id, message, config)
    elif postback:
        await _handle_postback(sender_id, postback, config)


async def _handle_message(sender_id: str, message: dict, config: dict):
    """Handle an incoming text/media message"""
    message_id = message.get("mid", "")
    text = message.get("text", "")

    # Deduplication
    if is_duplicate_message(message_id):
        return

    bot_id = config["bot_id"]
    user_id = config["user_id"]
    page_id = config["page_id"]
    access_token = config["access_token"]

    add_log(user_id, f"📩 Message from {sender_id}: {text[:100]}")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Handle media messages (no text)
    if not text:
        # Check for attachments (images, videos, story replies, etc.)
        attachments = message.get("attachments", [])
        if attachments:
            att_type = attachments[0].get("type", "unknown")
            text = f"[{att_type} sent]"
            add_log(user_id, f"  Attachment type: {att_type}")
        else:
            # Quick reply or empty message
            quick_reply = message.get("quick_reply", {})
            if quick_reply:
                text = quick_reply.get("payload", "")
            else:
                return  # Nothing to process

    # Handle story replies/mentions
    reply_to = message.get("reply_to", {})
    if reply_to:
        story = reply_to.get("story", {})
        if story:
            text = f"[story reply] {text}"

    # Check rate limit
    if not check_rate_limit(page_id):
        add_log(user_id, f"  ⚠️ Rate limit reached (200/hour). Skipping response.")
        return

    # Get user profile (optional, for better logging)
    sender_name = sender_id
    try:
        client = InstagramGraphClient(page_id, access_token)
        profile = await client.get_user_profile(sender_id)
        sender_name = profile.get("name", sender_id)
        add_log(user_id, f"  👤 Profile: {sender_name}")
    except Exception as e:
        add_log(user_id, f"  ⚠️ Profile fetch failed: {e}")

    # Track user
    try:
        await track_ig_user(user_id, bot_id, sender_id, sender_name, "user")
    except Exception as e:
        add_log(user_id, f"  ⚠️ Track user failed: {e}")

    # Get AI response
    add_log(user_id, f"  🤖 Generating response for {sender_name}...")
    response = await get_ai_response(bot_id, user_id, text, sender_id, sender_name)
    add_log(user_id, f"  📝 Response: {response[:100] if response else 'NONE'}")

    if not response:
        add_log(user_id, f"  ⚠️ No response generated")
        return

    # Send response via Graph API
    try:
        client = InstagramGraphClient(page_id, access_token)
        result = await client.send_message(sender_id, response)
        record_sent_message(page_id)
        await track_ig_user(user_id, bot_id, sender_id, sender_name, "bot")
        add_log(user_id, f"  ✅ Sent: {response[:100]}...")

        # Update config stats
        with get_db() as conn:
            conn.execute("""
                UPDATE instagram_graph_config
                SET messages_sent = messages_sent + 1,
                    last_message_at = ?
                WHERE page_id = ?
            """, (datetime.now().isoformat(), page_id))
            conn.commit()

    except InstagramGraphAPIError as e:
        add_log(user_id, f"  ❌ Send failed: {e}")
        if e.is_rate_limited:
            add_log(user_id, f"  ⚠️ Rate limited by Meta. Pausing...")
        elif e.is_outside_window:
            add_log(user_id, f"  ⚠️ Outside 24-hour window")
        elif e.is_token_expired:
            add_log(user_id, f"  ❌ Access token expired! Update in config.")
    except Exception as e:
        add_log(user_id, f"  ❌ Error sending: {e}")


async def _handle_postback(sender_id: str, postback: dict, config: dict):
    """Handle a postback (ice breaker tap or button click)"""
    payload = postback.get("payload", "")
    title = postback.get("title", "")

    bot_id = config["bot_id"]
    user_id = config["user_id"]

    add_log(user_id, f"📩 Postback from {sender_id}: {title} (payload: {payload})")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Treat postback as a regular message (ice breaker question)
    text = title if title else payload
    if text:
        # Create a fake message dict and handle it
        fake_message = {"mid": f"postback_{sender_id}_{datetime.now().timestamp()}", "text": text}
        await _handle_message(sender_id, fake_message, config)


# ============================================
# Config Endpoints (AUTH required)
# ============================================

@router.post("/config")
async def save_config(data: IGConfigRequest, user: dict = Depends(get_current_user)):
    """Save Instagram Graph API credentials for a bot"""
    user_id = user["id"]

    # Verify bot belongs to user
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, name FROM bots WHERE id = ? AND user_id = ?", (data.bot_id, user_id))
        bot = cursor.fetchone()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

    # Generate webhook verify token if not provided
    verify_token = data.webhook_verify_token
    if not verify_token:
        import secrets
        verify_token = secrets.token_urlsafe(32)

    # Fetch IG Business Account ID from Page
    ig_business_account_id = None
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"https://graph.facebook.com/v21.0/{data.page_id}",
                params={"fields": "instagram_business_account", "access_token": data.access_token}
            )
            ig_data = resp.json()
            ig_business_account_id = ig_data.get("instagram_business_account", {}).get("id")
    except Exception as e:
        print(f"[IG] Warning: could not fetch IG business account ID: {e}")

    # Upsert config
    with get_db() as conn:
        conn.execute("""
            INSERT INTO instagram_graph_config
                (user_id, bot_id, page_id, access_token, app_secret, webhook_verify_token, ig_business_account_id, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT(bot_id) DO UPDATE SET
                page_id = excluded.page_id,
                access_token = excluded.access_token,
                app_secret = excluded.app_secret,
                webhook_verify_token = excluded.webhook_verify_token,
                ig_business_account_id = excluded.ig_business_account_id,
                is_active = 1,
                updated_at = excluded.updated_at
        """, (
            user_id, data.bot_id, data.page_id, data.access_token,
            data.app_secret, verify_token, ig_business_account_id,
            datetime.now().isoformat(), datetime.now().isoformat()
        ))
        conn.commit()

    add_log(user_id, f"✅ Config saved for bot '{bot['name']}' (page_id: {data.page_id})")

    return {
        "success": True,
        "bot_id": data.bot_id,
        "page_id": data.page_id,
        "webhook_verify_token": verify_token,
        "webhook_url": "/api/ig/webhook",
        "message": "Config saved. Use webhook_verify_token in Meta Developer Console."
    }


@router.get("/config")
async def get_config(bot_id: str = None, user: dict = Depends(get_current_user)):
    """Get Instagram Graph API config for user's bot(s)"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        if bot_id:
            cursor.execute("""
                SELECT igc.*, b.name as bot_name
                FROM instagram_graph_config igc
                JOIN bots b ON igc.bot_id = b.id
                WHERE igc.user_id = ? AND igc.bot_id = ?
            """, (user_id, bot_id))
            row = cursor.fetchone()
            if not row:
                return {"configured": False}
            config = dict(row)
            # Mask access token
            token = config.get("access_token", "")
            config["access_token_masked"] = f"{token[:10]}...{token[-5:]}" if len(token) > 15 else "***"
            del config["access_token"]
            return {"configured": True, "config": config}
        else:
            cursor.execute("""
                SELECT igc.bot_id, igc.page_id, igc.is_active, igc.messages_sent,
                       igc.last_message_at, b.name as bot_name
                FROM instagram_graph_config igc
                JOIN bots b ON igc.bot_id = b.id
                WHERE igc.user_id = ?
            """, (user_id,))
            configs = [dict(row) for row in cursor.fetchall()]
            return {"configs": configs}


@router.get("/status")
async def get_status(bot_id: str, user: dict = Depends(get_current_user)):
    """Check Instagram Graph API status for a bot"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT igc.*, b.name as bot_name
            FROM instagram_graph_config igc
            JOIN bots b ON igc.bot_id = b.id
            WHERE igc.user_id = ? AND igc.bot_id = ?
        """, (user_id, bot_id))
        row = cursor.fetchone()

    if not row:
        return {
            "configured": False,
            "status": "not_configured",
            "message": "Instagram Graph API not configured for this bot"
        }

    config = dict(row)
    page_id = config["page_id"]

    # Check rate limit status
    now = datetime.now().timestamp()
    hour_ago = now - 3600
    recent_messages = len([
        ts for ts in rate_limit_tracker.get(page_id, []) if ts > hour_ago
    ])

    return {
        "configured": True,
        "status": "active" if config["is_active"] else "inactive",
        "bot_name": config["bot_name"],
        "page_id": page_id,
        "messages_sent": config["messages_sent"],
        "last_message_at": config["last_message_at"],
        "rate_limit": {
            "used": recent_messages,
            "limit": RATE_LIMIT_PER_HOUR,
            "remaining": RATE_LIMIT_PER_HOUR - recent_messages
        }
    }


@router.post("/ice-breakers")
async def set_ice_breakers(data: IceBreakerRequest, user: dict = Depends(get_current_user)):
    """Set ice breaker questions for the Instagram account"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT page_id, access_token FROM instagram_graph_config
            WHERE user_id = ? AND bot_id = ? AND is_active = 1
        """, (user_id, data.bot_id))
        config = cursor.fetchone()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    client = InstagramGraphClient(config["page_id"], config["access_token"])

    try:
        result = await client.set_ice_breakers(data.ice_breakers)
        add_log(user_id, f"✅ Ice breakers set: {len(data.ice_breakers)} questions")
        return {"success": True, "result": result}
    except Exception as e:
        add_log(user_id, f"❌ Failed to set ice breakers: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/config")
async def delete_config(bot_id: str, user: dict = Depends(get_current_user)):
    """Deactivate Instagram Graph API config for a bot"""
    user_id = user["id"]

    with get_db() as conn:
        conn.execute("""
            UPDATE instagram_graph_config
            SET is_active = 0, updated_at = ?
            WHERE user_id = ? AND bot_id = ?
        """, (datetime.now().isoformat(), user_id, bot_id))
        conn.commit()

    add_log(user_id, f"🔴 Config deactivated for bot_id={bot_id}")
    return {"success": True, "message": "Config deactivated"}


# ============================================
# Logs
# ============================================

@router.get("/logs")
async def get_logs(user: dict = Depends(get_current_user)):
    """Get Instagram Graph API logs"""
    return {"logs": user_logs.get(user["id"], [])}


@router.post("/logs/clear")
async def clear_logs(user: dict = Depends(get_current_user)):
    """Clear logs"""
    user_logs[user["id"]] = []
    return {"success": True}


# ============================================
# Page Subscription
# ============================================

@router.post("/subscribe")
async def subscribe_page(bot_id: str, user: dict = Depends(get_current_user)):
    """
    Subscribe page to webhook events (messages, messaging_postbacks).
    This MUST be called after setting webhook URL in Meta Console,
    or webhooks will never fire.
    """
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT page_id, access_token FROM instagram_graph_config
            WHERE user_id = ? AND bot_id = ? AND is_active = 1
        """, (user_id, bot_id))
        config = cursor.fetchone()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    page_id = config["page_id"]
    access_token = config["access_token"]

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            f"https://graph.facebook.com/v21.0/{page_id}/subscribed_apps",
            params={
                "subscribed_fields": "messages,messaging_postbacks",
                "access_token": access_token
            }
        )
        data = response.json()

    if data.get("success"):
        add_log(user_id, f"✅ Page {page_id} subscribed to webhook events")
        return {"success": True, "message": "Page subscribed to messages and postbacks"}
    else:
        error = data.get("error", {})
        add_log(user_id, f"❌ Subscribe failed: {error.get('message', 'Unknown')}")
        return {"success": False, "error": data}


@router.post("/unsubscribe")
async def unsubscribe_page(bot_id: str, user: dict = Depends(get_current_user)):
    """Unsubscribe page from webhook events"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT page_id, access_token FROM instagram_graph_config
            WHERE user_id = ? AND bot_id = ? AND is_active = 1
        """, (user_id, bot_id))
        config = cursor.fetchone()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.delete(
            f"https://graph.facebook.com/v21.0/{config['page_id']}/subscribed_apps",
            params={"access_token": config["access_token"]}
        )
        data = response.json()

    return {"success": data.get("success", False), "result": data}


# ============================================
# Test endpoint (for development)
# ============================================

@router.post("/test-message")
async def test_send_message(
    bot_id: str,
    recipient_id: str,
    message: str,
    user: dict = Depends(get_current_user)
):
    """Test sending a message (for development/debugging)"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT page_id, access_token FROM instagram_graph_config
            WHERE user_id = ? AND bot_id = ? AND is_active = 1
        """, (user_id, bot_id))
        config = cursor.fetchone()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    client = InstagramGraphClient(config["page_id"], config["access_token"])

    try:
        result = await client.send_message(recipient_id, message)
        return {"success": True, "result": result}
    except InstagramGraphAPIError as e:
        return {"success": False, "error": str(e), "code": e.code, "subcode": e.subcode}


@router.post("/simulate-webhook")
async def simulate_webhook(
    bot_id: str,
    sender_id: str,
    text: str,
    user: dict = Depends(get_current_user)
):
    """
    Simulate an incoming webhook message (for testing without Meta).

    This calls the same processing pipeline as a real webhook,
    but returns the AI response instead of sending via Graph API.
    """
    user_id = user["id"]

    # Get config
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT igc.*, b.name as bot_name
            FROM instagram_graph_config igc
            JOIN bots b ON igc.bot_id = b.id
            WHERE igc.user_id = ? AND igc.bot_id = ?
        """, (user_id, bot_id))
        config_row = cursor.fetchone()

    if not config_row:
        raise HTTPException(status_code=404, detail="Config not found. Save config first.")

    config = dict(config_row)

    add_log(user_id, f"🧪 Simulated message from {sender_id}: {text}")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Get AI response
    response = await get_ai_response(bot_id, user_id, text, sender_id, f"test_user_{sender_id}")

    if response:
        add_log(user_id, f"  ✅ Response: {response[:200]}")
    else:
        add_log(user_id, f"  ⚠️ No response generated")

    return {
        "success": True,
        "sender_id": sender_id,
        "message": text,
        "response": response,
        "sent_via_api": False,
        "note": "Simulated — response NOT sent to Instagram"
    }
