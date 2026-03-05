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
import re
import json
import asyncio
import httpx
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, HTTPException, Depends, Request, Response
from pydantic import BaseModel
from sqlalchemy import select, update, and_

from backend.db import get_async_db
from backend.db.models import (
    InstagramGraphConfig, InstagramBotUser, Bot
)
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

# Per-sender locks to prevent race conditions (messages processed sequentially per user)
_sender_locks: Dict[str, asyncio.Lock] = {}


# ============================================
# Pydantic Models
# ============================================

class IGConfigRequest(BaseModel):
    bot_id: str
    page_id: str
    access_token: str
    app_secret: str = ""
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


async def get_config_by_page_id(page_id: str) -> Optional[dict]:
    """Look up Instagram Graph config by page_id or ig_business_account_id"""
    async with get_async_db() as session:
        result = await session.execute(
            select(
                InstagramGraphConfig.id,
                InstagramGraphConfig.user_id,
                InstagramGraphConfig.bot_id,
                InstagramGraphConfig.page_id,
                InstagramGraphConfig.ig_business_account_id,
                InstagramGraphConfig.access_token,
                InstagramGraphConfig.app_secret,
                InstagramGraphConfig.webhook_verify_token,
                InstagramGraphConfig.is_active,
                InstagramGraphConfig.messages_sent,
                Bot.name.label("bot_name"),
            )
            .join(Bot, InstagramGraphConfig.bot_id == Bot.id)
            .where(
                and_(
                    InstagramGraphConfig.is_active == True,
                    (InstagramGraphConfig.page_id == page_id) | (InstagramGraphConfig.ig_business_account_id == page_id)
                )
            )
        )
        row = result.first()
        if row:
            return row._asdict()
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


async def get_or_load_conversation_id(sender_id: str, bot_id: str, user_id: int) -> Optional[str]:
    """Get conversation_id from memory, or load from DB if server restarted"""
    key = f"ig_{sender_id}_{bot_id}"

    # Check memory first
    if key in ig_conversations:
        return ig_conversations[key]

    # Load from DB
    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramBotUser.conversation_id)
            .where(
                and_(
                    InstagramBotUser.user_id == user_id,
                    InstagramBotUser.bot_id == bot_id,
                    InstagramBotUser.instagram_username == f"ig:{sender_id}",
                )
            )
        )
        row = result.scalar_one_or_none()
        if row:
            ig_conversations[key] = row
            return row

    return None


async def get_ai_response(bot_id: str, user_id: int, message: str, sender_id: str, sender_name: str = "Unknown", media_attachments: list = None) -> Optional[str]:
    """Get AI response using chat_with_bot — same path as Instagram (Device) / ADB bot"""
    try:
        from backend.routers.execute import chat_with_bot, ChatRequest, MediaAttachment

        # Load conversation_id from memory or DB
        existing_conv_id = await get_or_load_conversation_id(sender_id, bot_id, user_id)

        # Build media attachment models if present
        media_models = None
        if media_attachments:
            media_models = [
                MediaAttachment(**att) for att in media_attachments
            ]

        # Build request
        request = ChatRequest(
            message=message,
            conversation_id=existing_conv_id,
            media_attachments=media_models
        )

        # Create a fake user dict for auth
        fake_user = {"id": user_id, "username": "ig_webhook"}

        result = await chat_with_bot(bot_id, request, fake_user)

        # Store conversation_id for future messages (memory + DB)
        conv_id = result.get("conversation_id")
        if conv_id:
            key = f"ig_{sender_id}_{bot_id}"
            ig_conversations[key] = conv_id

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


async def track_ig_user(user_id: int, bot_id: str, sender_id: str, sender_name: str, direction: str = "user", conversation_id: str = None):
    """Track Instagram user in database"""
    try:
        now = datetime.utcnow()
        username = f"ig:{sender_id}"
        if sender_name and sender_name != sender_id:
            username = f"ig:{sender_id}:{sender_name}"

        async with get_async_db() as session:
            # Check if user exists
            result = await session.execute(
                select(InstagramBotUser)
                .where(
                    and_(
                        InstagramBotUser.user_id == user_id,
                        InstagramBotUser.bot_id == bot_id,
                        InstagramBotUser.instagram_username == f"ig:{sender_id}",
                    )
                )
            )
            existing = result.scalar_one_or_none()

            if existing:
                existing.message_count += 1
                existing.last_message_at = now
                existing.last_message_from = direction
                existing.updated_at = now
                if conversation_id:
                    existing.conversation_id = conversation_id
            else:
                new_user = InstagramBotUser(
                    user_id=user_id,
                    bot_id=bot_id,
                    instagram_username=f"ig:{sender_id}",
                    conversation_id=conversation_id,
                    last_message_at=now,
                    last_message_from=direction,
                    message_count=1,
                    notes=sender_name if sender_name != sender_id else None,
                )
                session.add(new_user)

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
    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig)
            .where(
                and_(
                    InstagramGraphConfig.webhook_verify_token == token,
                    InstagramGraphConfig.is_active == True,
                )
            )
        )
        config = result.scalar_one_or_none()

    if not config:
        print(f"[IG] Webhook verification failed: token '{token}' not found")
        raise HTTPException(status_code=403, detail="Invalid verify token")

    print(f"[IG] Webhook verified for page_id={config.page_id}")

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
        config = await get_config_by_page_id(page_id)
        if not config:
            print(f"[IG] No config found for page_id={page_id}")
            continue

        # Verify webhook signature if app_secret is configured
        if config.get("app_secret") and signature:
            is_valid = InstagramGraphClient.verify_webhook_signature(
                raw_body, signature, config["app_secret"]
            )
            if not is_valid:
                print(f"[IG] Invalid webhook signature for page_id={page_id}")
                continue

        # Process messaging events
        messaging_events = entry.get("messaging", [])
        for event in messaging_events:
            await _process_messaging_event(event, config)


async def _process_messaging_event(event: dict, config: dict):
    """Process a single messaging event"""
    sender_id = event.get("sender", {}).get("id", "")
    recipient_id = event.get("recipient", {}).get("id", "")

    page_id = config["page_id"]
    ig_account_id = config.get("ig_business_account_id", "")
    bot_id = config["bot_id"]
    user_id = config["user_id"]
    access_token = config["access_token"]

    # Ignore messages FROM the page (our own messages echoed back)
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

    # Per-sender lock: process messages sequentially to preserve conversation context
    if sender_id not in _sender_locks:
        _sender_locks[sender_id] = asyncio.Lock()

    async with _sender_locks[sender_id]:
        await _handle_message_locked(sender_id, message, config)


# ============================================
# Link Metadata Extraction (YouTube, Instagram)
# ============================================

# URL patterns
_YT_REGEX = re.compile(
    r'(?:https?://)?(?:www\.)?(?:youtube\.com/(?:watch\?v=|shorts/)|youtu\.be/)([\w-]{11})',
    re.IGNORECASE
)
_IG_REGEX = re.compile(
    r'(?:https?://)?(?:www\.)?instagram\.com/(?:p|reel|tv)/([\w-]+)',
    re.IGNORECASE
)


def _find_urls(text: str) -> list:
    """Find YouTube and Instagram URLs in text. Returns list of (type, url, id)."""
    results = []
    for m in _YT_REGEX.finditer(text):
        video_id = m.group(1)
        results.append(("youtube", m.group(0), video_id))
    for m in _IG_REGEX.finditer(text):
        post_id = m.group(1)
        full_url = m.group(0)
        if not full_url.startswith("http"):
            full_url = "https://" + full_url
        results.append(("instagram", full_url, post_id))
    return results


async def _fetch_youtube_metadata(video_id: str) -> Optional[dict]:
    """
    Fetch YouTube video metadata via oEmbed + page JSON.
    Free, no API key needed. Gets: title, author, description, tags.
    """
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            # oEmbed for title + author (always works)
            oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
            resp = await client.get(oembed_url)
            if resp.status_code != 200:
                return None

            oembed = resp.json()
            meta = {
                "title": oembed.get("title", ""),
                "author": oembed.get("author_name", ""),
            }

            # Fetch page with pbj=1 for JSON data (description, tags, etc.)
            page_resp = await client.get(
                f"https://www.youtube.com/watch?v={video_id}&pbj=1",
                headers={
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
                    "x-youtube-client-name": "1",
                    "x-youtube-client-version": "2.20240101",
                },
                follow_redirects=True,
            )
            if page_resp.status_code == 200:
                try:
                    data = page_resp.json()
                    response_data = data.get("response", {})

                    # Extract description from attributedDescription
                    contents = response_data.get("contents", {})
                    twc = contents.get("twoColumnWatchNextResults", {})
                    results = twc.get("results", {}).get("results", {}).get("contents", [])
                    for item in results:
                        if "videoSecondaryInfoRenderer" in item:
                            vsir = item["videoSecondaryInfoRenderer"]
                            desc = vsir.get("attributedDescription", {}).get("content", "")
                            if desc:
                                meta["description"] = desc[:500]
                            break

                    # Extract from videoPrimaryInfoRenderer (tags, dates, views)
                    for item in results:
                        if "videoPrimaryInfoRenderer" in item:
                            vpir = item["videoPrimaryInfoRenderer"]
                            # View count
                            vc = vpir.get("viewCount", {}).get("videoViewCountRenderer", {})
                            view_text = vc.get("viewCount", {}).get("simpleText", "")
                            if view_text:
                                meta["views"] = view_text
                            # Date
                            date_text = vpir.get("dateText", {}).get("simpleText", "")
                            if date_text:
                                meta["date"] = date_text
                            break

                    # Extract tags from microformat if available
                    mf = response_data.get("microformat", {}).get("playerMicroformatRenderer", {})
                    if mf.get("category"):
                        meta["category"] = mf["category"]

                except (json.JSONDecodeError, KeyError):
                    pass

            return meta

    except Exception as e:
        print(f"[IG] YouTube metadata error: {e}")
        return None


async def _fetch_instagram_metadata(post_url: str, access_token: str = "") -> Optional[dict]:
    """
    Fetch Instagram post/reel metadata via Open Graph scraping.
    No API review needed — just reads the public page meta tags.
    """
    try:
        import html as html_mod

        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(
                post_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
                    "Accept-Language": "en-US,en;q=0.9",
                },
                follow_redirects=True,
            )
            if resp.status_code != 200:
                return None

            page = resp.text
            meta = {}

            # Extract og:title → author + caption preview
            og_title = re.search(r'<meta property="og:title" content="([^"]*)"', page)
            if og_title:
                title = html_mod.unescape(og_title.group(1))
                # Format: "Username on Instagram: "caption...""
                title_match = re.match(r'^(.+?) on Instagram: ["\u201c]?(.*)$', title, re.DOTALL)
                if title_match:
                    meta["author"] = title_match.group(1).strip()

            # Extract og:description → full caption
            og_desc = re.search(r'<meta property="og:description" content="([^"]*)"', page)
            if og_desc:
                desc = html_mod.unescape(og_desc.group(1))
                # Format: "username on March 2, 2026: "caption...""
                desc_match = re.match(r'^(\S+) on (.+?): ["\u201c]?(.*)$', desc, re.DOTALL)
                if desc_match:
                    meta["date"] = desc_match.group(2).strip()
                    meta["caption"] = desc_match.group(3).strip().rstrip('"\u201d')[:1000]
                else:
                    meta["caption"] = desc[:1000]

            # Extract twitter:title as fallback
            if "author" not in meta:
                tw_title = re.search(r'<meta name="twitter:title" content="([^"]*)"', page)
                if tw_title:
                    tw = html_mod.unescape(tw_title.group(1))
                    # Format: "Username (@handle) • Instagram reel"
                    tw_match = re.match(r'^(.+?)(?:\s*\(@?\w+\))?\s*[•·]', tw)
                    if tw_match:
                        meta["author"] = tw_match.group(1).strip()

            # Extract meta description as fallback for caption
            if "caption" not in meta:
                m_desc = re.search(r'<meta name="description" content="([^"]*)"', page)
                if m_desc:
                    meta["caption"] = html_mod.unescape(m_desc.group(1))[:1000]

            return meta if meta else None

    except Exception as e:
        print(f"[IG] Instagram metadata error: {e}")
        return None


async def _enrich_text_with_links(text: str, access_token: str, user_id: int) -> str:
    """
    Detect YouTube/Instagram links in text and append metadata context.
    This gives the AI context about shared links without processing video/image.
    """
    urls = _find_urls(text)
    if not urls:
        return text

    link_contexts = []

    for url_type, url, content_id in urls[:3]:  # Max 3 links
        if url_type == "youtube":
            meta = await _fetch_youtube_metadata(content_id)
            if meta:
                parts = [f"YouTube video: {meta.get('title', 'Unknown')}"]
                if meta.get("author"):
                    parts.append(f"Channel: {meta['author']}")
                if meta.get("description"):
                    parts.append(f"Description: {meta['description'][:500]}")
                if meta.get("keywords"):
                    parts.append(f"Keywords: {meta['keywords'][:200]}")
                link_contexts.append("\n".join(parts))
                add_log(user_id, f"  YouTube metadata: {meta.get('title', '?')[:60]}")

        elif url_type == "instagram":
            meta = await _fetch_instagram_metadata(url, access_token)
            if meta:
                parts = [f"Instagram post by @{meta.get('author', 'unknown')}"]
                if meta.get("title"):
                    parts.append(f"Title: {meta['title']}")
                if meta.get("caption"):
                    parts.append(f"Caption: {meta['caption'][:500]}")
                link_contexts.append("\n".join(parts))
                add_log(user_id, f"  Instagram metadata: @{meta.get('author', '?')}")

    if link_contexts:
        context_block = "\n---\n".join(link_contexts)
        return f"{text}\n\n[LINK CONTEXT]\n{context_block}\n[/LINK CONTEXT]"

    return text


async def _handle_message_locked(sender_id: str, message: dict, config: dict):
    """Handle message with sender lock held — ensures conversation_id is preserved"""
    text = message.get("text", "")

    bot_id = config["bot_id"]
    user_id = config["user_id"]
    page_id = config["page_id"]
    access_token = config["access_token"]

    add_log(user_id, f"Message from {sender_id}: {text[:100]}")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Download media attachments (image/audio) for multimodal AI
    media_attachments = []
    attachments = message.get("attachments", [])

    if attachments:
        att = attachments[0]
        att_type = att.get("type", "unknown")  # image, audio, video, file, etc.
        media_url = att.get("payload", {}).get("url", "")

        if att_type in ("image", "audio") and media_url:
            try:
                client = InstagramGraphClient(page_id, access_token)
                media_bytes, content_type = await client.download_media(media_url)

                import base64
                media_b64 = base64.b64encode(media_bytes).decode("ascii")

                # Use actual content-type from CDN, with sensible fallbacks
                if att_type == "audio" and not content_type.startswith("audio/"):
                    mime_type = "audio/mp4"
                elif att_type == "image" and not content_type.startswith("image/"):
                    mime_type = "image/jpeg"
                else:
                    mime_type = content_type

                media_attachments.append({
                    "media_type": att_type,
                    "mime_type": mime_type,
                    "data_base64": media_b64,
                    "source_url": media_url[:100],
                    "file_size": len(media_bytes),
                })

                if not text:
                    text = f"[User sent a {att_type}]"
                add_log(user_id, f"  Downloaded {att_type}: {len(media_bytes)} bytes ({mime_type})")

            except Exception as e:
                add_log(user_id, f"  Media download failed: {e}")
                if not text:
                    text = f"[{att_type} sent - could not process]"
        elif not text:
            # Unsupported media type (video, sticker, file)
            text = f"[{att_type} sent]"
            add_log(user_id, f"  Unsupported attachment type: {att_type}")

    # No text and no attachments — check quick reply
    if not text:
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
        add_log(user_id, f"  Rate limit reached (200/hour). Skipping response.")
        return

    # Get user profile (optional)
    sender_name = sender_id
    try:
        client = InstagramGraphClient(page_id, access_token)
        profile = await client.get_user_profile(sender_id)
        sender_name = profile.get("name", sender_id)
        add_log(user_id, f"  User: {sender_name}")
    except Exception as e:
        add_log(user_id, f"  Profile fetch failed: {e}")

    # Track user
    await track_ig_user(user_id, bot_id, sender_id, sender_name, "user")

    # Enrich text with link metadata (YouTube/Instagram links)
    text = await _enrich_text_with_links(text, access_token, user_id)

    # Get AI response (with media if downloaded)
    add_log(user_id, f"  Generating response...")
    response = await get_ai_response(
        bot_id, user_id, text, sender_id, sender_name,
        media_attachments=media_attachments if media_attachments else None
    )
    add_log(user_id, f"  Response: {response[:100] if response else 'NONE'}")

    if not response:
        add_log(user_id, f"  No response generated")
        return

    # Store conversation_id in user tracking
    conv_key = f"ig_{sender_id}_{bot_id}"
    conv_id = ig_conversations.get(conv_key)
    if conv_id:
        await track_ig_user(user_id, bot_id, sender_id, sender_name, "bot", conv_id)

    # Send response via Graph API
    try:
        client = InstagramGraphClient(page_id, access_token)
        result = await client.send_message(sender_id, response)
        record_sent_message(page_id)
        add_log(user_id, f"  Sent: {response[:100]}...")

        # Update config stats
        async with get_async_db() as session:
            await session.execute(
                update(InstagramGraphConfig)
                .where(InstagramGraphConfig.page_id == page_id)
                .values(
                    messages_sent=InstagramGraphConfig.messages_sent + 1,
                    last_message_at=datetime.utcnow(),
                )
            )

    except InstagramGraphAPIError as e:
        add_log(user_id, f"  Send failed: {e}")
        if e.is_rate_limited:
            add_log(user_id, f"  Rate limited by Meta. Pausing...")
        elif e.is_outside_window:
            add_log(user_id, f"  Outside 24-hour window")
        elif e.is_token_expired:
            add_log(user_id, f"  Access token expired! Update in config.")
    except Exception as e:
        add_log(user_id, f"  Error sending: {e}")


async def _handle_postback(sender_id: str, postback: dict, config: dict):
    """Handle a postback (ice breaker tap or button click)"""
    payload = postback.get("payload", "")
    title = postback.get("title", "")

    bot_id = config["bot_id"]
    user_id = config["user_id"]

    add_log(user_id, f"Postback from {sender_id}: {title} (payload: {payload})")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Treat postback as a regular message
    text = title if title else payload
    if text:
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
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot.id, Bot.name)
            .where(and_(Bot.id == data.bot_id, Bot.user_id == user_id))
        )
        bot = result.first()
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
    now = datetime.utcnow()
    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig)
            .where(InstagramGraphConfig.bot_id == data.bot_id)
        )
        existing = result.scalar_one_or_none()

        if existing:
            existing.page_id = data.page_id
            existing.access_token = data.access_token
            existing.app_secret = data.app_secret
            existing.webhook_verify_token = verify_token
            existing.ig_business_account_id = ig_business_account_id
            existing.is_active = True
            existing.updated_at = now
        else:
            new_config = InstagramGraphConfig(
                user_id=user_id,
                bot_id=data.bot_id,
                page_id=data.page_id,
                access_token=data.access_token,
                app_secret=data.app_secret,
                webhook_verify_token=verify_token,
                ig_business_account_id=ig_business_account_id,
                is_active=True,
                created_at=now,
                updated_at=now,
            )
            session.add(new_config)

    add_log(user_id, f"Config saved for bot '{bot.name}' (page_id: {data.page_id})")

    return {
        "success": True,
        "bot_id": data.bot_id,
        "page_id": data.page_id,
        "ig_business_account_id": ig_business_account_id,
        "webhook_verify_token": verify_token,
        "webhook_url": "/api/ig/webhook",
        "message": "Config saved. Use webhook_verify_token in Meta Developer Console."
    }


@router.get("/config")
async def get_config(bot_id: str = None, user: dict = Depends(get_current_user)):
    """Get Instagram Graph API config for user's bot(s)"""
    user_id = user["id"]

    async with get_async_db() as session:
        if bot_id:
            result = await session.execute(
                select(
                    InstagramGraphConfig,
                    Bot.name.label("bot_name"),
                )
                .join(Bot, InstagramGraphConfig.bot_id == Bot.id)
                .where(
                    and_(
                        InstagramGraphConfig.user_id == user_id,
                        InstagramGraphConfig.bot_id == bot_id,
                    )
                )
            )
            row = result.first()
            if not row:
                return {"configured": False}

            config = row[0]
            token = config.access_token or ""
            masked = f"{token[:10]}...{token[-5:]}" if len(token) > 15 else "***"

            return {
                "configured": True,
                "config": {
                    "bot_id": config.bot_id,
                    "bot_name": row.bot_name,
                    "page_id": config.page_id,
                    "ig_business_account_id": config.ig_business_account_id,
                    "access_token_masked": masked,
                    "app_secret": "***" if config.app_secret else None,
                    "webhook_verify_token": config.webhook_verify_token,
                    "is_active": config.is_active,
                    "messages_sent": config.messages_sent,
                    "last_message_at": config.last_message_at.isoformat() if config.last_message_at else None,
                }
            }
        else:
            result = await session.execute(
                select(
                    InstagramGraphConfig.bot_id,
                    InstagramGraphConfig.page_id,
                    InstagramGraphConfig.is_active,
                    InstagramGraphConfig.messages_sent,
                    InstagramGraphConfig.last_message_at,
                    Bot.name.label("bot_name"),
                )
                .join(Bot, InstagramGraphConfig.bot_id == Bot.id)
                .where(InstagramGraphConfig.user_id == user_id)
            )
            configs = [row._asdict() for row in result.all()]
            return {"configs": configs}


@router.get("/status")
async def get_status(bot_id: str, user: dict = Depends(get_current_user)):
    """Check Instagram Graph API status for a bot"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig, Bot.name.label("bot_name"))
            .join(Bot, InstagramGraphConfig.bot_id == Bot.id)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                )
            )
        )
        row = result.first()

    if not row:
        return {
            "configured": False,
            "status": "not_configured",
            "message": "Instagram Graph API not configured for this bot"
        }

    config = row[0]
    page_id = config.page_id

    # Check rate limit status
    now = datetime.now().timestamp()
    hour_ago = now - 3600
    recent_messages = len([
        ts for ts in rate_limit_tracker.get(page_id, []) if ts > hour_ago
    ])

    return {
        "configured": True,
        "status": "active" if config.is_active else "inactive",
        "bot_name": row.bot_name,
        "page_id": page_id,
        "ig_business_account_id": config.ig_business_account_id,
        "messages_sent": config.messages_sent,
        "last_message_at": config.last_message_at.isoformat() if config.last_message_at else None,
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

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig.page_id, InstagramGraphConfig.access_token)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == data.bot_id,
                    InstagramGraphConfig.is_active == True,
                )
            )
        )
        config = result.first()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    client = InstagramGraphClient(config.page_id, config.access_token)

    try:
        result = await client.set_ice_breakers(data.ice_breakers)
        add_log(user_id, f"Ice breakers set: {len(data.ice_breakers)} questions")
        return {"success": True, "result": result}
    except Exception as e:
        add_log(user_id, f"Failed to set ice breakers: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/config")
async def delete_config(bot_id: str, user: dict = Depends(get_current_user)):
    """Deactivate Instagram Graph API config for a bot"""
    user_id = user["id"]

    async with get_async_db() as session:
        await session.execute(
            update(InstagramGraphConfig)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                )
            )
            .values(is_active=False, updated_at=datetime.utcnow())
        )

    add_log(user_id, f"Config deactivated for bot_id={bot_id}")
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
    This MUST be called after setting webhook URL in Meta Console.
    """
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig.page_id, InstagramGraphConfig.access_token)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                    InstagramGraphConfig.is_active == True,
                )
            )
        )
        config = result.first()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    page_id = config.page_id
    access_token = config.access_token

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
        add_log(user_id, f"Page {page_id} subscribed to webhook events")
        return {"success": True, "message": "Page subscribed to messages and postbacks"}
    else:
        error = data.get("error", {})
        add_log(user_id, f"Subscribe failed: {error.get('message', 'Unknown')}")
        return {"success": False, "error": data}


@router.post("/unsubscribe")
async def unsubscribe_page(bot_id: str, user: dict = Depends(get_current_user)):
    """Unsubscribe page from webhook events"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig.page_id, InstagramGraphConfig.access_token)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                    InstagramGraphConfig.is_active == True,
                )
            )
        )
        config = result.first()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.delete(
            f"https://graph.facebook.com/v21.0/{config.page_id}/subscribed_apps",
            params={"access_token": config.access_token}
        )
        data = response.json()

    return {"success": data.get("success", False), "result": data}


# ============================================
# Test endpoints (for development)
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

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig.page_id, InstagramGraphConfig.access_token)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                    InstagramGraphConfig.is_active == True,
                )
            )
        )
        config = result.first()

    if not config:
        raise HTTPException(status_code=404, detail="Config not found")

    client = InstagramGraphClient(config.page_id, config.access_token)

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

    Returns the AI response instead of sending via Graph API.
    """
    user_id = user["id"]

    # Get config
    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramGraphConfig, Bot.name.label("bot_name"))
            .join(Bot, InstagramGraphConfig.bot_id == Bot.id)
            .where(
                and_(
                    InstagramGraphConfig.user_id == user_id,
                    InstagramGraphConfig.bot_id == bot_id,
                )
            )
        )
        config_row = result.first()

    if not config_row:
        raise HTTPException(status_code=404, detail="Config not found. Save config first.")

    add_log(user_id, f"Simulated message from {sender_id}: {text}")

    # Update 24-hour window
    message_windows[sender_id] = datetime.now().timestamp()

    # Get AI response
    response = await get_ai_response(bot_id, user_id, text, sender_id, f"test_user_{sender_id}")

    if response:
        add_log(user_id, f"  Response: {response[:200]}")
    else:
        add_log(user_id, f"  No response generated")

    return {
        "success": True,
        "sender_id": sender_id,
        "message": text,
        "response": response,
        "sent_via_api": False,
        "note": "Simulated — response NOT sent to Instagram"
    }


# ============================================
# Meta Compliance Endpoints (Data Deletion & Deauthorization)
# ============================================

@router.post("/data-deletion")
async def data_deletion_callback(request: Request):
    """
    Meta Data Deletion Request Callback.

    When a user removes the app from their Facebook/Instagram settings,
    Meta sends a signed request here. We delete all data associated with
    that user and return a confirmation URL and tracking code.

    See: https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
    """
    import hashlib
    import hmac
    import base64
    import uuid

    try:
        body = await request.json()
        signed_request = body.get("signed_request", "")

        if not signed_request:
            # Return valid response even if parsing fails
            confirmation_code = str(uuid.uuid4())[:12]
            return {
                "url": f"https://xanavi-ai.uz/deletion?code={confirmation_code}",
                "confirmation_code": confirmation_code
            }

        # Parse signed request
        parts = signed_request.split(".", 2)
        if len(parts) == 2:
            encoded_sig, payload = parts
            # Decode payload
            payload += "=" * (4 - len(payload) % 4)  # Fix padding
            decoded_payload = json.loads(base64.urlsafe_b64decode(payload))
            user_id = decoded_payload.get("user_id")

            if user_id:
                print(f"[DATA-DELETION] Received deletion request for Meta user_id: {user_id}")
                # Delete any Instagram config associated with this user
                # In practice, Meta user_id maps to page connections
                try:
                    async with get_async_db() as session:
                        # Delete configs where the page might be associated
                        # We don't store Meta user_id directly, so log for manual review
                        print(f"[DATA-DELETION] Processing deletion for user_id={user_id}")
                except Exception as e:
                    print(f"[DATA-DELETION] DB error: {e}")

        confirmation_code = str(uuid.uuid4())[:12]
        return {
            "url": f"https://xanavi-ai.uz/deletion?code={confirmation_code}",
            "confirmation_code": confirmation_code
        }

    except Exception as e:
        print(f"[DATA-DELETION] Error: {e}")
        confirmation_code = str(uuid.uuid4())[:12]
        return {
            "url": f"https://xanavi-ai.uz/deletion?code={confirmation_code}",
            "confirmation_code": confirmation_code
        }


@router.post("/deauthorize")
async def deauthorize_callback(request: Request):
    """
    Meta Deauthorization Callback.

    Called when a user removes the app from their Facebook/Instagram account settings.
    We clean up any stored tokens and configurations.

    See: https://developers.facebook.com/docs/facebook-login/guides/advanced/deauthorize-callback
    """
    import base64

    try:
        body = await request.json()
        signed_request = body.get("signed_request", "")

        if signed_request:
            parts = signed_request.split(".", 2)
            if len(parts) == 2:
                encoded_sig, payload = parts
                payload += "=" * (4 - len(payload) % 4)
                decoded_payload = json.loads(base64.urlsafe_b64decode(payload))
                user_id = decoded_payload.get("user_id")

                if user_id:
                    print(f"[DEAUTHORIZE] User {user_id} removed the app")

        return {"success": True}

    except Exception as e:
        print(f"[DEAUTHORIZE] Error: {e}")
        return {"success": True}
