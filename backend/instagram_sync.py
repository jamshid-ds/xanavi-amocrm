#!/usr/bin/env python3
"""
Instagram Chat Sync Service
Daily sync: checks Instagram chats and analyzes new messages with Gemini 2.5 Flash
Multi-user support
"""

import os
import time
import json
import asyncio
import requests
from datetime import datetime, timedelta
from typing import List, Dict, Optional
import google.genai as genai
from google.genai import types as genai_types
from dotenv import load_dotenv

from backend.database import get_db
from backend.ai_service import get_ai_service
from backend.quality_assessment import get_quality_service

load_dotenv()

# Configure Gemini API
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    print("⚠️  WARNING: GEMINI_API_KEY not configured - AI features will not work!")
# Note: New google.genai SDK uses Client(api_key=...) instead of configure()

RATE_LIMIT_DELAY = 1.3  # 50 req/min = 1.2s, safety margin


class InstagramSyncService:
    """Sync Instagram chats from AmoCRM and analyze with AI - Multi-user support"""

    def __init__(self, user_id: int):
        """
        Initialize Instagram sync service - Multi-user only

        Args:
            user_id: User ID (required)
        """
        if not user_id:
            raise ValueError("user_id is required for InstagramSyncService")

        # Fetch user's credentials from DB
        from backend.auth import get_user_token, get_user_by_id
        user = get_user_by_id(user_id)
        if not user:
            raise ValueError(f"User {user_id} not found")

        self.user_id = user_id
        self.domain = user.get('amocrm_domain')
        self.token = get_user_token(user_id)

        if not self.domain:
            raise ValueError(f"User {user_id} has no AmoCRM domain configured")

        if not self.token:
            raise ValueError(f"User {user_id} has no AmoCRM token configured")

        self.base_url = f"https://{self.domain}.amocrm.ru"
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "X-Requested-With": "XMLHttpRequest",
        }
        self.ai_service = get_ai_service()

    def _rate_limit(self):
        """Sleep to respect rate limits (50 req/min)"""
        time.sleep(RATE_LIMIT_DELAY)

    def get_inbox_chats(self) -> List[Dict]:
        """
        Get Instagram DIRECT MESSAGE chats from inbox (OPTIMIZED with pagination)
        Filters out comments - only returns direct messages (category='main')
        Returns list of chats with lead_id, chat_id, contact info, last_message_id
        """
        print("\n📥 Fetching Instagram chats from inbox...")

        url = f"{self.base_url}/ajax/v4/inbox/list"
        params = {
            "page": 1,
            "limit": 100,
            "chat_source": "instagram_business"  # Filter Instagram only (server-side)
        }

        all_chats = []
        seen_ids = set()
        page = 1
        pages_without_results = 0  # Stop if 15 consecutive pages have 0 Instagram chats (increased for scattered chats)
        max_pages = 100  # Maximum pages to fetch (100 × 100 = 10,000 talks max)

        while page <= max_pages:
            try:
                print(f"   📡 Fetching page {page}... (limit=100)")
                response = requests.get(url, headers=self.headers, params=params, timeout=30)
                print(f"      ✅ Got response (status={response.status_code})")
                self._rate_limit()
            except requests.exceptions.Timeout as e:
                print(f"❌ Request timeout on page {page}: {e}")
                break
            except Exception as e:
                print(f"❌ Request error on page {page}: {e}")
                break

            if response.status_code != 200:
                print(f"❌ AmoCRM API Error: {response.status_code}")
                if response.status_code == 401:
                    print(f"   Invalid credentials - check token and domain")
                break

            try:
                data = response.json()
            except requests.exceptions.JSONDecodeError:
                print(f"❌ Invalid JSON response from AmoCRM API")
                break

            talks = data.get("_embedded", {}).get("talks", [])
            print(f"      📊 Got {len(talks)} talks on page {page}")

            if not talks:
                break  # No more chats

            # Filter Instagram DIRECT MESSAGES only (not comments!)
            filtered_count = 0
            for talk in talks:
                chat_source = talk.get("chat_source")
                category = talk.get("category")

                # Only Instagram Business + Direct Messages (category='main', not 'secondary' comments)
                if chat_source == "instagram_business" and category == "main":
                    talk_id = talk["id"]
                    if talk_id not in seen_ids:
                        last_msg = talk.get("last_message", {})
                        all_chats.append({
                            "lead_id": talk["entity"]["id"],
                            "chat_id": talk["chat_id"],
                            "contact_id": talk.get("contact_id"),
                            "contact_name": talk.get("contact", {}).get("name"),
                            "last_message_at": talk.get("updated_at"),  # Timestamp of last activity
                            "last_message_timestamp": last_msg.get("last_message_at"),  # For detecting new messages
                        })
                        seen_ids.add(talk_id)
                        filtered_count += 1

            print(f"      ✅ Filtered {filtered_count} Instagram DM chats (total so far: {len(all_chats)})")

            # Track consecutive pages without Instagram chats
            if filtered_count == 0:
                pages_without_results += 1
            else:
                pages_without_results = 0  # Reset counter if we found chats

            # Stop if 15 consecutive pages with no Instagram DM chats (increased - chats may be scattered!)
            if pages_without_results >= 15:
                print(f"      🛑 Stopping: {pages_without_results} consecutive pages with no Instagram chats")
                break

            # Check for next page
            if len(talks) < 100:
                print(f"      🏁 Last page reached (got {len(talks)} < 100 talks)")
                break  # Last page

            page += 1
            params["page"] = page
            print(f"      ➡️  Moving to page {page}...")

        print(f"✅ Found {len(all_chats)} Instagram direct message chats (comments filtered out)")
        return all_chats

    def sync_chats_to_db(self, chats: List[Dict]):
        """Save/update chats in database with user_id"""
        print(f"\n💾 Syncing {len(chats)} chats to database...")

        with get_db() as conn:
            cursor = conn.cursor()

            for chat in chats:
                # Check if exists for this user
                cursor.execute(
                    "SELECT id, last_message_at FROM instagram_chats WHERE lead_id = ? AND user_id = ?",
                    (chat["lead_id"], self.user_id)
                )
                existing = cursor.fetchone()

                if existing:
                    # Always update (to refresh last_message_at and contact name)
                    # Store last_message_timestamp (actual message timestamp) for comparison
                    cursor.execute("""
                        UPDATE instagram_chats
                        SET chat_id = ?, contact_name = ?, last_message_at = ?, updated_at = CURRENT_TIMESTAMP
                        WHERE lead_id = ? AND user_id = ?
                    """, (
                        chat["chat_id"],
                        chat["contact_name"],
                        chat.get("last_message_timestamp"),  # Use message timestamp, not updated_at
                        chat["lead_id"],
                        self.user_id
                    ))
                else:
                    # Insert new with user_id (OR REPLACE if exists)
                    # Store last_message_timestamp (actual message timestamp) for comparison
                    cursor.execute("""
                        INSERT OR REPLACE INTO instagram_chats
                        (lead_id, chat_id, contact_id, contact_name, last_message_at, user_id)
                        VALUES (?, ?, ?, ?, ?, ?)
                    """, (
                        chat["lead_id"],
                        chat["chat_id"],
                        chat.get("contact_id"),
                        chat["contact_name"],
                        chat.get("last_message_timestamp"),  # Use message timestamp, not updated_at
                        self.user_id
                    ))

            conn.commit()
            print(f"✅ Database synced")

    def get_lead_timeline(self, lead_id: int) -> Optional[Dict]:
        """
        Get full event timeline for a lead with pagination support
        Timeline API limit: 100 items per request
        Uses before_id parameter for pagination to get ALL messages
        """
        url = f"{self.base_url}/ajax/v3/leads/{lead_id}/events_timeline"

        # Get first batch (newest 100 items)
        response = requests.get(url, headers=self.headers, params={"limit": 100}, timeout=30)
        self._rate_limit()

        if response.status_code != 200:
            print(f"❌ Failed to get timeline for lead {lead_id}: {response.status_code}")
            return None

        try:
            timeline_data = response.json()
        except requests.exceptions.JSONDecodeError:
            print(f"❌ Invalid JSON response for lead {lead_id}")
            return None

        all_items = timeline_data.get("_embedded", {}).get("items", [])

        # Check if pagination needed (if we got 100 items, there might be more)
        if len(all_items) >= 100:
            print(f"  📄 Pagination: Got {len(all_items)} items, fetching more...")

            # Pagination: use before_id to get older messages
            max_pages = 10  # Safety limit to prevent infinite loops
            page = 1

            while page < max_pages:
                # Get ID of oldest item (last in array)
                before_id = all_items[-1].get("id")

                if not before_id:
                    break

                # Fetch next batch (older messages)
                response = requests.get(
                    url,
                    headers=self.headers,
                    params={"limit": 100, "before_id": before_id},
                    timeout=30
                )
                self._rate_limit()

                if response.status_code != 200:
                    print(f"  ⚠️  Pagination stopped at page {page}: status {response.status_code}")
                    break

                try:
                    next_data = response.json()
                except requests.exceptions.JSONDecodeError:
                    print(f"  ⚠️  Pagination stopped at page {page}: invalid JSON")
                    break

                next_items = next_data.get("_embedded", {}).get("items", [])

                if not next_items or len(next_items) == 0:
                    # No more items
                    break

                # Check if we got new items (not duplicates)
                first_new_id = next_items[0].get("id")
                if first_new_id == before_id:
                    # Got same item, stop
                    break

                all_items.extend(next_items)
                page += 1

                print(f"  📄 Page {page}: +{len(next_items)} items (total: {len(all_items)})")

                # If we got less than 100, we've reached the end
                if len(next_items) < 100:
                    break

            print(f"  ✅ Total items fetched: {len(all_items)}")

        # Update timeline_data with all items
        if "_embedded" not in timeline_data:
            timeline_data["_embedded"] = {}
        timeline_data["_embedded"]["items"] = all_items

        return timeline_data

    def extract_instagram_messages(self, timeline: Dict, min_timestamp: int = None) -> List[Dict]:
        """
        Extract Instagram DIRECT MESSAGES from timeline (not comments!)
        Returns sorted list (oldest first) with: id, type, text, author, timestamp, voice data

        Args:
            timeline: Timeline data from AmoCRM API
            min_timestamp: Optional minimum timestamp - only extract messages after this time
        """
        items = timeline.get("_embedded", {}).get("items", [])
        messages = []

        for item in items:
            event_type = item.get("type")

            # type 89 = incoming, type 90 = outgoing
            if event_type in [89, 90]:
                data = item.get("data", {})
                dialog_data = data.get("dialog", {})

                # FILTER: Only direct messages, not comments
                # dialog.category == 'main' → Direct Message
                # dialog.category == 'secondary' → Comment (skip!)
                if dialog_data.get("category") != "main":
                    continue

                message_data = data.get("message", {})
                author_data = data.get("author", {})

                # Detect message type (text, voice, picture, etc.)
                msg_type = message_data.get("type", "text")
                is_voice = msg_type == "voice"

                # Handle different message types
                audio_url = None
                audio_duration = 0
                text = message_data.get("text", "")

                if is_voice:
                    # Voice message - extract audio for transcription
                    audio_url = message_data.get("media", "")
                    audio_duration = message_data.get("media_duration", 0)
                    if not text:  # Will be replaced with transcription later
                        text = "[Голосовое сообщение]"
                elif msg_type in ["picture", "image"]:
                    # Image message
                    text = "[Изображение]" if not text else f"[Изображение] {text}"
                elif msg_type == "video":
                    # Video message
                    text = "[Видео]" if not text else f"[Видео] {text}"
                elif msg_type == "story_mention":
                    # Story mention
                    text = "[Упоминание в сторис]" if not text else f"[Упоминание в сторис] {text}"
                elif not text:
                    # Unknown media type with no text
                    text = f"[Медиа: {msg_type}]"

                # Get timestamp
                timestamp = item.get("date_create")

                # Filter by date if min_timestamp is provided
                if min_timestamp and timestamp < min_timestamp:
                    continue  # Skip messages older than min_timestamp

                messages.append({
                    "id": item.get("id"),
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "text": text,
                    "author_name": author_data.get("name", ""),
                    "author_username": author_data.get("origin_profile", ""),
                    "timestamp": timestamp,
                    "bot": author_data.get("bot", False),
                    "is_voice": is_voice,
                    "audio_url": audio_url,
                    "audio_duration": audio_duration,
                })

        # Sort by timestamp (oldest first for conversation flow)
        messages.sort(key=lambda x: x["timestamp"])

        return messages

    async def transcribe_voice_message(self, audio_url: str, duration: int) -> tuple[Optional[str], Dict]:
        """
        Transcribe Instagram voice message using Gemini 2.5 Pro

        Args:
            audio_url: URL to m4a audio file
            duration: Duration in seconds

        Returns:
            Tuple of (transcribed_text, token_stats) or (None, {})
            token_stats: {"tokens": int, "cost_uzs": int}
        """
        try:
            import base64
            import requests
            import tempfile

            # Download audio file
            print(f"    📥 Downloading voice message ({duration}s)...")
            response = requests.get(audio_url, stream=True, timeout=30)

            if response.status_code != 200:
                print(f"    ❌ Failed to download: {response.status_code}")
                return None

            # Save to temp file
            temp_file = tempfile.NamedTemporaryFile(suffix=".m4a", delete=False)
            for chunk in response.iter_content(chunk_size=8192):
                temp_file.write(chunk)
            temp_file.close()

            # Read audio data
            with open(temp_file.name, 'rb') as f:
                audio_data = f.read()

            # Check size (20MB limit)
            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                print(f"    ⚠️  Audio too large ({file_size_mb:.2f}MB)")
                return None

            # Transcribe with Gemini 2.5 Flash (fast and accurate)
            print(f"    🎤 Transcribing with Gemini 2.5 Flash...")

            client = genai.Client(api_key=GEMINI_API_KEY)

            # PARALLEL: Run in thread to enable parallel processing
            response = await asyncio.to_thread(
                client.models.generate_content,
                model="gemini-2.5-flash",
                contents=[
                    "Транскрибируй голосовое сообщение. Верни только текст без комментариев.",
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type="audio/mp4"  # m4a is mp4 container
                    )
                ],
                config=genai_types.GenerateContentConfig(
                    temperature=0
                )
            )

            transcription = response.text.strip()

            # Track tokens from metadata (accurate!)
            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (input_tokens + output_tokens)

            # Calculate cost (2.5-pro pricing * 4 as per user request)
            # NOTE: Using Pro pricing even though model is Flash (for accounting)
            INPUT_PRICE = 1.25 * 4    # $1.25 * 4 = $5 per 1M
            OUTPUT_PRICE = 10.00 * 4  # $10.00 * 4 = $40 per 1M
            UZS_RATE = 12800

            cost_usd = ((input_tokens / 1_000_000) * INPUT_PRICE +
                       (output_tokens / 1_000_000) * OUTPUT_PRICE)
            cost_uzs = int(cost_usd * UZS_RATE)

            print(f"    ✅ Transcribed: {transcription[:50]}...")
            print(f"    📊 Tokens: {total_tokens} (in:{input_tokens}, out:{output_tokens})")
            print(f"    💰 Cost: {cost_uzs} so'm")

            # Clean up temp file
            import os
            os.unlink(temp_file.name)

            # Return transcription + token stats
            token_stats = {
                "tokens": total_tokens,
                "cost_uzs": cost_uzs,
                "input_tokens": input_tokens,
                "output_tokens": output_tokens
            }

            return transcription, token_stats

        except Exception as e:
            print(f"    ❌ Transcription error: {e}")
            return None, {}

    async def check_is_conversational(self, messages: List[Dict]) -> tuple[bool, Dict]:
        """
        Quick check if chat is conversational using Gemini 2.5 Flash

        Criteria for conversational:
        - Contains meaningful dialogue (not just "hi", emojis, spam)
        - Has actual business/sales related content

        Returns:
            Tuple of (is_conversational: bool, token_stats: dict)
        """
        if not messages:
            return False, {}

        # Build simple transcript for quick check
        transcript_lines = []
        for msg in messages:
            role = "Client" if msg["type"] == "incoming" else "Operator"
            text = msg.get("text", "")[:100]  # Limit text length for quick check
            transcript_lines.append(f"{role}: {text}")

        transcript = "\n".join(transcript_lines[:20])  # Limit to first 20 messages

        prompt = f"""Analyze this Instagram chat and determine if it's a MEANINGFUL CONVERSATION.

CHAT:
{transcript}

A chat is CONVERSATIONAL if:
- It has back-and-forth dialogue (not just one-sided)
- Contains actual questions/answers about products, services, or business
- Has meaningful content (not just greetings, emojis, or spam)

A chat is NOT CONVERSATIONAL if:
- Only contains "hi", "hello", single emojis, or reactions
- Is spam or automated messages
- Has no real dialogue or substance
- Only one party is talking

Reply with ONLY one character:
1 - if this is a meaningful conversation
0 - if this is NOT a meaningful conversation"""

        try:
            client = genai.Client(api_key=GEMINI_API_KEY)

            response = await asyncio.to_thread(
                client.models.generate_content,
                model="gemini-2.5-flash",
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    max_output_tokens=10  # Was 1, but Gemini 2.5 uses thinking tokens which eat into output limit
                )
            )

            # Handle None response - check for safety blocks or empty response
            if not response.text:
                # Check if blocked by safety filters
                if hasattr(response, 'candidates') and response.candidates:
                    candidate = response.candidates[0]
                    if hasattr(candidate, 'finish_reason'):
                        print(f"  ⚠️ Gemini finish_reason: {candidate.finish_reason}")
                    if hasattr(candidate, 'safety_ratings'):
                        print(f"  ⚠️ Safety ratings: {candidate.safety_ratings}")
                print(f"  ⚠️ Empty response from Gemini - marking as non-conversational")
                result = "0"  # Default to non-conversational if no response
            else:
                result = response.text.strip()

            # Track tokens
            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0

            # Calculate cost (flash pricing)
            INPUT_PRICE_FLASH = 0.075 * 4  # $0.3 per 1M
            OUTPUT_PRICE_FLASH = 0.30 * 4  # $1.2 per 1M
            UZS_RATE = 12800

            cost_uzs = int(((input_tokens / 1_000_000) * INPUT_PRICE_FLASH +
                          (output_tokens / 1_000_000) * OUTPUT_PRICE_FLASH) * UZS_RATE)

            token_stats = {
                "check_tokens": input_tokens + output_tokens,
                "check_cost_uzs": cost_uzs
            }

            # If response is empty or not "1", treat as non-conversational
            is_conversational = result == "1"
            print(f"  🔍 Conversational check: {'YES ✅' if is_conversational else 'NO ❌'} (result='{result}', tokens: {input_tokens + output_tokens})")

            return is_conversational, token_stats

        except Exception as e:
            print(f"  ❌ Conversational check error: {e}")
            # Default to True on error to not lose data
            return True, {}

    async def analyze_chat_with_ai(self, lead_id: int, messages: List[Dict]) -> tuple[Optional[Dict], Dict]:
        """
        Analyze Instagram chat with Gemini 2.5 Pro (for quality analysis)
        Transcribes voice messages first, then analyzes
        Returns tuple of (column_values, token_stats)
        """
        if not messages:
            return None, {}

        print(f"\n🤖 Analyzing chat for lead {lead_id} with Gemini 2.5 Pro...")

        # Track total tokens
        total_voice_tokens = 0
        total_voice_cost = 0

        # First, transcribe all voice messages
        for msg in messages:
            if msg.get("is_voice") and msg.get("audio_url"):
                print(f"  🎙️  Voice message detected ({msg['audio_duration']}s)")
                transcription, token_stats = await self.transcribe_voice_message(
                    msg["audio_url"],
                    msg["audio_duration"]
                )
                if transcription:
                    msg["text"] = transcription  # Update text with transcription
                    total_voice_tokens += token_stats.get("tokens", 0)
                    total_voice_cost += token_stats.get("cost_uzs", 0)
                else:
                    msg["text"] = "[Голосовое сообщение - не удалось распознать]"

        # Build conversation transcript - call format with timestamps
        # Format: "Клиент (MM:SS-MM:SS): text" or "Оператор (MM:SS-MM:SS): text"
        transcript_lines = []
        start_time = messages[0]["timestamp"] if messages else 0

        for msg in messages:
            role = "Клиент" if msg["type"] == "incoming" else "Оператор"
            # Calculate relative time from conversation start (in MM:SS format)
            relative_seconds = msg["timestamp"] - start_time
            minutes = int(relative_seconds // 60)
            seconds = int(relative_seconds % 60)
            timestamp = f"({minutes:02d}:{seconds:02d}-{minutes:02d}:{seconds:02d})"
            transcript_lines.append(f"{role} {timestamp}: {msg['text']}")

        transcript = "\n".join(transcript_lines)

        # Get active columns
        with get_db() as conn:
            cursor = conn.cursor()

            # Get ALL active columns (for parsing later)
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                FROM dynamic_columns
                WHERE is_active = 1 AND user_id = ?
            """, (self.user_id,))
            columns_data = cursor.fetchall()

            # Get ONLY user columns for extraction (exclude system quality columns)
            # OPTIMIZATION: Quality columns are for calls only, not Instagram messages
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                FROM dynamic_columns
                WHERE is_active = 1 AND is_system = 0 AND user_id = ?
            """, (self.user_id,))
            user_columns_data = cursor.fetchall()

        if not user_columns_data:
            print("  ℹ️  No user columns to extract")
            return None, {}

        # Build field list with STRICT format instructions per data type (ONLY user columns)
        field_list = []
        for row in user_columns_data:
            col_name, description, data_type, list_options, summary_en, summary_ru, summary_uz = row

            # Use English summary if available, else truncate description
            field_desc = summary_en if summary_en else description[:50]

            # Add STRICT format instruction based on data type
            if data_type == 'boolean' and list_options:
                # Use actual list_options from DB for boolean
                try:
                    options = json.loads(list_options) if isinstance(list_options, str) else list_options
                    if options and len(options) > 0:
                        yes_opt = options[0]
                        no_opt = options[1] if len(options) > 1 else options[0]
                        format_hint = f" (СТРОГО: {yes_opt} или {no_opt})"
                    else:
                        format_hint = " (СТРОГО: да или нет)"
                except:
                    format_hint = " (СТРОГО: да или нет)"
            elif data_type == 'number':
                format_hint = " (ТОЛЬКО ЧИСЛО)"
            elif data_type == 'list' and list_options:
                options = list_options.strip()
                format_hint = f" (ВЫБЕРИ ОДНО: {options})"
            else:
                format_hint = ""

            field_list.append(f"{field_desc}{format_hint}")

        # Clear prompt with extraction instructions
        prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Проанализируй Instagram переписку и извлеки данные:

ЧАТ:
{transcript}

ЗАДАЧА - Извлечение данных:
Из содержания переписки определи значения полей:
{chr(10).join([f"{i+1}. {f}" for i, f in enumerate(field_list)])}

ВАЖНО:
- Анализируй ВСЮ переписку внимательно
- Для каждого поля ищи информацию в чате
- Если информации нет - пиши "-"
- Строго следуй указанным форматам (СТРОГО, ТОЛЬКО, ВЫБЕРИ ОДНО)

Ответ в JSON:
{{"{ '","'.join([row[0] for row in user_columns_data]) }":"значение"}}"""

        try:
            client = genai.Client(api_key=GEMINI_API_KEY)

            # PARALLEL: Run in thread to enable parallel processing
            response = await asyncio.to_thread(
                client.models.generate_content,
                model="gemini-2.5-pro",  # Pro model for quality analysis
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    response_mime_type="application/json"  # Force JSON output
                )
            )

            response_text = response.text.strip()

            # Track tokens from metadata
            usage = response.usage_metadata
            analysis_input = usage.prompt_token_count or 0
            analysis_output = usage.candidates_token_count or 0
            analysis_tokens = usage.total_token_count or (analysis_input + analysis_output)

            # Calculate cost (2.5-pro pricing * 4)
            INPUT_PRICE_PRO = 1.25 * 4  # $5 per 1M
            OUTPUT_PRICE_PRO = 10.00 * 4  # $40 per 1M
            UZS_RATE = 12800

            analysis_cost = int(((analysis_input / 1_000_000) * INPUT_PRICE_PRO +
                                (analysis_output / 1_000_000) * OUTPUT_PRICE_PRO) * UZS_RATE)

            # Check if response is empty
            if not response_text:
                print(f"  ⚠️  Empty response from Gemini")
                return None, {}

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            columns_json = json.loads(response_text)

            # Handle if response is a list (Gemini sometimes returns array)
            if isinstance(columns_json, list):
                if len(columns_json) > 0 and isinstance(columns_json[0], dict):
                    print(f"  ℹ️  Got array format, using first element")
                    columns_json = columns_json[0]
                else:
                    print(f"  ⚠️  Unexpected JSON format (empty or invalid array)")
                    print(f"  📄 Response: {response_text[:200]}")
                    return None, {}
            elif not isinstance(columns_json, dict):
                print(f"  ⚠️  Unexpected JSON format (got {type(columns_json).__name__}, expected dict)")
                print(f"  📄 Response: {response_text[:200]}")
                return None, {}

            # Convert to standard format
            column_values = {}
            for col_name, raw_value in columns_json.items():
                col_info = None
                for row in columns_data:
                    if row[0] == col_name:
                        col_info = {
                            'data_type': row[2],
                            'list_options': json.loads(row[3]) if row[3] else None
                        }
                        break

                if col_info:
                    parsed_value = self.ai_service._parse_value(
                        str(raw_value),
                        col_info['data_type'],
                        col_info['list_options']
                    )
                    confidence = 0.80 if parsed_value is not None else 0.0
                    column_values[col_name] = {
                        "value": parsed_value,
                        "confidence": confidence
                    }

            # Combine token stats from voice + analysis
            total_tokens = total_voice_tokens + analysis_tokens
            total_cost = total_voice_cost + analysis_cost

            token_stats = {
                "tokens": total_tokens,
                "cost_uzs": total_cost,
                "voice_tokens": total_voice_tokens,
                "analysis_tokens": analysis_tokens
            }

            print(f"  ✅ Analyzed {len(column_values)} fields")
            print(f"  📊 Total tokens: {total_tokens} (voice:{total_voice_tokens}, analysis:{analysis_tokens})")
            print(f"  💰 Total cost: {total_cost} so'm")

            return column_values, token_stats

        except Exception as e:
            print(f"  ❌ AI analysis error: {e}")
            import traceback
            traceback.print_exc()
            return None, {}

    def _calculate_response_time(self, messages: List[Dict]) -> Optional[int]:
        """
        Calculate average response time for Instagram chat

        Logic:
        - For each incoming message (client), find the next outgoing message (operator/bot)
        - Calculate time difference (response_time)
        - Return average of all response times

        Returns:
            Average response time in seconds, or None if no responses found
        """
        response_times = []

        for i, msg in enumerate(messages):
            # Find incoming messages (client messages)
            if msg["type"] == "incoming":
                # Find next outgoing message (operator or bot reply)
                for j in range(i + 1, len(messages)):
                    next_msg = messages[j]
                    if next_msg["type"] == "outgoing":
                        response_time = next_msg["timestamp"] - msg["timestamp"]
                        # Only count positive response times
                        if response_time > 0:
                            response_times.append(response_time)
                        break  # Found first reply, move to next incoming message

        # Calculate average
        if response_times:
            avg_response_time = int(sum(response_times) / len(response_times))
            return avg_response_time

        return None

    def save_analysis_results(self, lead_id: int, column_values: Dict, last_message_id: str,
                            messages: List[Dict], chat_info: Dict, token_stats: Dict,
                            is_conversational: bool = True):
        """Save chat transcription and AI analysis results to database

        Args:
            is_conversational: Whether the chat is a meaningful conversation (default True)
                              Non-conversational chats are stored but hidden from stats/tables
        """
        # Even if column_values is empty, we still want to save the transcription

        with get_db() as conn:
            cursor = conn.cursor()

            # Get column IDs for this user
            cursor.execute("SELECT id, column_name FROM dynamic_columns WHERE is_active = 1 AND user_id = ?", (self.user_id,))
            column_id_map = {row[1]: row[0] for row in cursor.fetchall()}

            # 1. Build transcript from messages (call format with timestamps)
            transcript_lines = []
            start_time = messages[0]["timestamp"] if messages else 0

            for msg in messages:
                role = "Клиент" if msg["type"] == "incoming" else "Оператор"
                # Calculate relative time from conversation start (in MM:SS format)
                relative_seconds = msg["timestamp"] - start_time
                minutes = int(relative_seconds // 60)
                seconds = int(relative_seconds % 60)
                timestamp = f"({minutes:02d}:{seconds:02d}-{minutes:02d}:{seconds:02d})"
                transcript_lines.append(f"{role} {timestamp}: {msg['text']}")

            transcript = "\n".join(transcript_lines)

            # Get Instagram username from messages
            instagram_username = None
            for msg in messages:
                if msg["type"] == "incoming" and msg.get("author_username"):
                    author_data = msg["author_username"]
                    # Extract username from JSON if present
                    if isinstance(author_data, str):
                        try:
                            author_obj = json.loads(author_data)
                            instagram_username = author_obj.get("username", author_data)
                        except:
                            instagram_username = author_data
                    else:
                        instagram_username = str(author_data)
                    break

            # Fallback to contact name
            if not instagram_username:
                instagram_username = chat_info.get("contact_name", "Unknown")

            # 2. Calculate response_time (average time from client message to operator/bot reply)
            response_time = self._calculate_response_time(messages)
            if response_time:
                print(f"  ⏱️  Average response time: {response_time}s ({response_time//60}m {response_time%60}s)")

            # 3. Check if Instagram chat already exists in calls for this user
            cursor.execute("""
                SELECT id, call_created_at, token_count FROM calls
                WHERE amocrm_lead_id = ? AND source_type = 'instagram' AND user_id = ?
            """, (str(lead_id), self.user_id))

            existing = cursor.fetchone()

            # 4. Calculate cumulative token count
            if token_stats:
                new_tokens = token_stats.get("tokens", 0)
                new_cost = token_stats.get("cost_uzs", 0)

                if existing and existing[2]:  # existing[2] is token_count
                    # Parse existing token_count: "1209 (120 so'm)"
                    import re
                    match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', existing[2])
                    if match:
                        existing_tokens = int(match.group(1))
                        existing_cost = int(match.group(2))
                        # CUMULATIVE: Add new tokens to existing
                        total_tokens = existing_tokens + new_tokens
                        total_cost = existing_cost + new_cost
                        print(f"  📊 Tokens: {existing_tokens} + {new_tokens} = {total_tokens}")
                        print(f"  💰 Cost: {existing_cost} + {new_cost} = {total_cost} so'm")
                    else:
                        # Failed to parse, use new tokens only
                        total_tokens = new_tokens
                        total_cost = new_cost
                else:
                    # New record, use new tokens only
                    total_tokens = new_tokens
                    total_cost = new_cost

                token_count_str = f"{total_tokens} ({total_cost} so'm)"
            else:
                # No token stats provided
                token_count_str = None

            # Determine call direction based on who sent the first message
            # incoming = client started the conversation
            # outgoing = operator/bot started the conversation
            call_direction = 'incoming' if (messages and messages[0]["type"] == "incoming") else 'outgoing'

            # Convert is_conversational to integer for SQLite
            is_conv_int = 1 if is_conversational else 0

            if existing:
                # Update existing record
                call_id, call_created_at = existing[0], existing[1]
                # Use FIRST message timestamp (conversation start time)
                message_timestamp = messages[0]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    UPDATE calls
                    SET transcription = ?, phone_number = ?, created_at = ?, call_created_at = ?,
                        response_time = ?, token_count = ?, call_direction = ?, is_conversational = ?
                    WHERE id = ?
                """, (transcript, instagram_username, message_timestamp, message_timestamp,
                      response_time, token_count_str, call_direction, is_conv_int, call_id))
            else:
                # Insert new record - use FIRST message timestamp (conversation start time)
                message_timestamp = messages[0]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    INSERT INTO calls (
                        amocrm_lead_id,
                        created_at,
                        call_created_at,
                        transcription,
                        phone_number,
                        source_type,
                        user_id,
                        response_time,
                        token_count,
                        call_direction,
                        is_conversational
                    ) VALUES (?, ?, ?, ?, ?, 'instagram', ?, ?, ?, ?, ?)
                """, (
                    str(lead_id),
                    message_timestamp,
                    message_timestamp,
                    transcript,
                    instagram_username,
                    self.user_id,
                    response_time,
                    token_count_str,
                    call_direction,
                    is_conv_int
                ))
                call_id = cursor.lastrowid

            # 4. Save dynamic column values
            for col_name, col_data in column_values.items():
                if col_name in column_id_map:
                    column_id = column_id_map[col_name]
                    cursor.execute("""
                        INSERT OR REPLACE INTO dynamic_column_values
                        (call_id, column_id, value, confidence)
                        VALUES (?, ?, ?, ?)
                    """, (
                        call_id,
                        column_id,
                        col_data.get("value"),
                        col_data.get("confidence", 0.8)
                    ))

            # 5. Update instagram_chats tracking
            cursor.execute("""
                UPDATE instagram_chats
                SET last_analyzed_message_id = ?, analyzed_at = ?
                WHERE lead_id = ?
            """, (last_message_id, int(time.time()), lead_id))

            conn.commit()

            print(f"  ✅ Saved to calls table (call_id={call_id}) with {len(column_values)} dynamic fields")

            # 6. Auto-analyze call quality (live)
            if call_id and transcript and len(transcript) > 50:
                try:
                    print(f"  📊 Analyzing call quality...")
                    quality_service = get_quality_service()
                    assessment, quality_tokens = quality_service.analyze_call(call_id, transcript)

                    if assessment:
                        quality_service.save_assessment(call_id, assessment)
                        # Calculate total_score from 5 blocks
                        opening_score = assessment.get("opening", {}).get("score", 0)
                        discovery_score = assessment.get("discovery", {}).get("score", 0)
                        presentation_score = assessment.get("presentation", {}).get("score", 0)
                        objection_score = assessment.get("objection", {}).get("score", 0)
                        closing_score = assessment.get("closing", {}).get("score", 0)
                        total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score
                        print(f"  ✅ Quality score: {total_score}/100")
                    else:
                        print(f"  ⚠️  Quality analysis returned no results")
                except Exception as e:
                    print(f"  ⚠️  Quality analysis failed: {e}")

    async def process_chat(self, chat_db_row: Dict):
        """
        Process single chat with 2-step AI flow:
        1. Quick check if conversational (gemini-2.5-flash)
        2. If yes: full analysis with gemini-2.5-pro + quality assessment
        3. If no: save to DB but hidden from stats/tables
        """
        lead_id = chat_db_row["lead_id"]
        last_analyzed_msg_id = chat_db_row.get("last_analyzed_message_id")

        print(f"\n{'='*80}")
        print(f"📱 Processing: {chat_db_row.get('contact_name')} (Lead {lead_id})")
        print(f"{'='*80}")

        # Get timeline
        timeline = self.get_lead_timeline(lead_id)
        if not timeline:
            return

        # Calculate 7 days ago timestamp for filtering
        one_week_ago = int((datetime.now() - timedelta(days=7)).timestamp())

        # Extract messages (only from last 7 days)
        messages = self.extract_instagram_messages(timeline, min_timestamp=one_week_ago)
        if not messages:
            print("  ℹ️  No messages found in last 7 days")
            return

        # Count voice messages
        voice_count = sum(1 for msg in messages if msg.get("is_voice"))
        print(f"  📨 Found {len(messages)} messages ({voice_count} voice)")

        # Check if new messages
        latest_msg_id = messages[-1]["id"]

        if latest_msg_id == last_analyzed_msg_id:
            print(f"  ✅ Already analyzed (no new messages)")
            return

        print(f"  🆕 New messages detected, processing...")

        # Track total tokens
        total_token_stats = {}

        # Step 1: Transcribe voice messages first (for record keeping, even if not conversational)
        for msg in messages:
            if msg.get("is_voice") and msg.get("audio_url"):
                print(f"  🎙️  Voice message detected ({msg['audio_duration']}s)")
                transcription, voice_stats = await self.transcribe_voice_message(
                    msg["audio_url"],
                    msg["audio_duration"]
                )
                if transcription:
                    msg["text"] = transcription
                    # Add voice tokens to total
                    total_token_stats["voice_tokens"] = total_token_stats.get("voice_tokens", 0) + voice_stats.get("tokens", 0)
                    total_token_stats["voice_cost_uzs"] = total_token_stats.get("voice_cost_uzs", 0) + voice_stats.get("cost_uzs", 0)
                else:
                    msg["text"] = "[Голосовое сообщение - не удалось распознать]"

        # Step 2: Quick check if conversational (gemini-2.5-flash)
        is_conversational, check_stats = await self.check_is_conversational(messages)
        total_token_stats["check_tokens"] = check_stats.get("check_tokens", 0)
        total_token_stats["check_cost_uzs"] = check_stats.get("check_cost_uzs", 0)

        if is_conversational:
            # Step 3a: Full analysis with gemini-2.5-pro + quality assessment
            print(f"  ✅ Chat is conversational - running full analysis...")

            # Run full analysis (voice already transcribed, so we pass messages directly)
            column_values, analysis_stats = await self._analyze_without_voice_transcription(lead_id, messages)

            # Merge token stats
            total_token_stats["analysis_tokens"] = analysis_stats.get("analysis_tokens", 0)
            total_token_stats["analysis_cost_uzs"] = analysis_stats.get("cost_uzs", 0)
            total_token_stats["tokens"] = (
                total_token_stats.get("voice_tokens", 0) +
                total_token_stats.get("check_tokens", 0) +
                total_token_stats.get("analysis_tokens", 0)
            )
            total_token_stats["cost_uzs"] = (
                total_token_stats.get("voice_cost_uzs", 0) +
                total_token_stats.get("check_cost_uzs", 0) +
                total_token_stats.get("analysis_cost_uzs", 0)
            )

            # Save with is_conversational=True
            self.save_analysis_results(
                lead_id, column_values or {}, latest_msg_id, messages,
                chat_db_row, total_token_stats, is_conversational=True
            )
        else:
            # Step 3b: Not conversational - save to DB but skip full analysis and quality
            print(f"  ⏭️  Chat is NOT conversational - saving without full analysis")

            # Calculate total tokens (only voice + check)
            total_token_stats["tokens"] = (
                total_token_stats.get("voice_tokens", 0) +
                total_token_stats.get("check_tokens", 0)
            )
            total_token_stats["cost_uzs"] = (
                total_token_stats.get("voice_cost_uzs", 0) +
                total_token_stats.get("check_cost_uzs", 0)
            )

            # Save with is_conversational=False (no column values, no quality assessment)
            self.save_analysis_results(
                lead_id, {}, latest_msg_id, messages,
                chat_db_row, total_token_stats, is_conversational=False
            )

    async def _analyze_without_voice_transcription(self, lead_id: int, messages: List[Dict]) -> tuple[Optional[Dict], Dict]:
        """
        Analyze chat with Gemini 2.5 Pro (voice already transcribed)
        Returns tuple of (column_values, token_stats)
        """
        if not messages:
            return None, {}

        print(f"\n🤖 Analyzing chat for lead {lead_id} with Gemini 2.5 Pro...")

        # Build conversation transcript - call format with timestamps
        transcript_lines = []
        start_time = messages[0]["timestamp"] if messages else 0

        for msg in messages:
            role = "Клиент" if msg["type"] == "incoming" else "Оператор"
            relative_seconds = msg["timestamp"] - start_time
            minutes = int(relative_seconds // 60)
            seconds = int(relative_seconds % 60)
            timestamp = f"({minutes:02d}:{seconds:02d}-{minutes:02d}:{seconds:02d})"
            transcript_lines.append(f"{role} {timestamp}: {msg['text']}")

        transcript = "\n".join(transcript_lines)

        # Get active columns
        with get_db() as conn:
            cursor = conn.cursor()

            # Get ALL active columns (for parsing later)
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                FROM dynamic_columns
                WHERE is_active = 1 AND user_id = ?
            """, (self.user_id,))
            columns_data = cursor.fetchall()

            # Get ONLY user columns for extraction (exclude system quality columns)
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                FROM dynamic_columns
                WHERE is_active = 1 AND is_system = 0 AND user_id = ?
            """, (self.user_id,))
            user_columns_data = cursor.fetchall()

        if not user_columns_data:
            print("  ℹ️  No user columns to extract")
            return None, {}

        # Build field list with STRICT format instructions per data type
        field_list = []
        for row in user_columns_data:
            col_name, description, data_type, list_options, summary_en, summary_ru, summary_uz = row
            field_desc = summary_en if summary_en else description[:50]

            if data_type == 'boolean' and list_options:
                try:
                    options = json.loads(list_options) if isinstance(list_options, str) else list_options
                    if options and len(options) > 0:
                        yes_opt = options[0]
                        no_opt = options[1] if len(options) > 1 else options[0]
                        format_hint = f" (СТРОГО: {yes_opt} или {no_opt})"
                    else:
                        format_hint = " (СТРОГО: да или нет)"
                except:
                    format_hint = " (СТРОГО: да или нет)"
            elif data_type == 'number':
                format_hint = " (ТОЛЬКО ЧИСЛО)"
            elif data_type == 'list' and list_options:
                options = list_options.strip()
                format_hint = f" (ВЫБЕРИ ОДНО: {options})"
            else:
                format_hint = ""

            field_list.append(f"{field_desc}{format_hint}")

        prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Проанализируй Instagram переписку и извлеки данные:

ЧАТ:
{transcript}

ЗАДАЧА - Извлечение данных:
Из содержания переписки определи значения полей:
{chr(10).join([f"{i+1}. {f}" for i, f in enumerate(field_list)])}

ВАЖНО:
- Анализируй ВСЮ переписку внимательно
- Для каждого поля ищи информацию в чате
- Если информации нет - пиши "-"
- Строго следуй указанным форматам (СТРОГО, ТОЛЬКО, ВЫБЕРИ ОДНО)

Ответ в JSON:
{{"{ '","'.join([row[0] for row in user_columns_data]) }":"значение"}}"""

        try:
            client = genai.Client(api_key=GEMINI_API_KEY)

            response = await asyncio.to_thread(
                client.models.generate_content,
                model="gemini-2.5-pro",  # Pro model for quality analysis
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    response_mime_type="application/json"
                )
            )

            response_text = response.text.strip()

            # Track tokens
            usage = response.usage_metadata
            analysis_input = usage.prompt_token_count or 0
            analysis_output = usage.candidates_token_count or 0
            analysis_tokens = usage.total_token_count or (analysis_input + analysis_output)

            # Calculate cost (2.5-pro pricing * 4)
            INPUT_PRICE_PRO = 1.25 * 4
            OUTPUT_PRICE_PRO = 10.00 * 4
            UZS_RATE = 12800

            analysis_cost = int(((analysis_input / 1_000_000) * INPUT_PRICE_PRO +
                                (analysis_output / 1_000_000) * OUTPUT_PRICE_PRO) * UZS_RATE)

            if not response_text:
                print(f"  ⚠️  Empty response from Gemini")
                return None, {}

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            columns_json = json.loads(response_text)

            if isinstance(columns_json, list):
                if len(columns_json) > 0 and isinstance(columns_json[0], dict):
                    columns_json = columns_json[0]
                else:
                    return None, {}
            elif not isinstance(columns_json, dict):
                return None, {}

            # Convert to standard format
            column_values = {}
            for col_name, raw_value in columns_json.items():
                col_info = None
                for row in columns_data:
                    if row[0] == col_name:
                        col_info = {
                            'data_type': row[2],
                            'list_options': json.loads(row[3]) if row[3] else None
                        }
                        break

                if col_info:
                    parsed_value = self.ai_service._parse_value(
                        str(raw_value),
                        col_info['data_type'],
                        col_info['list_options']
                    )
                    confidence = 0.80 if parsed_value is not None else 0.0
                    column_values[col_name] = {
                        "value": parsed_value,
                        "confidence": confidence
                    }

            token_stats = {
                "analysis_tokens": analysis_tokens,
                "cost_uzs": analysis_cost
            }

            print(f"  ✅ Analyzed {len(column_values)} fields")
            print(f"  📊 Analysis tokens: {analysis_tokens}")
            print(f"  💰 Analysis cost: {analysis_cost} so'm")

            return column_values, token_stats

        except Exception as e:
            print(f"  ❌ AI analysis error: {e}")
            import traceback
            traceback.print_exc()
            return None, {}

    async def sync_for_user(self):
        """
        Initial sync for new user - fetch and process last week's Instagram messages
        Called once during registration
        """
        print(f"\n{'='*60}")
        print(f"📱 Syncing last week's Instagram messages for user {self.user_id}")
        print(f"{'='*60}\n")

        try:
            # Step 1: Get all chats from inbox API
            chats = self.get_inbox_chats()
            if not chats:
                print("📭 No Instagram chats found")
                return

            # Step 2: Sync to database
            self.sync_chats_to_db(chats)

            # Step 3: Filter chats from last week
            one_week_ago = int((datetime.now() - timedelta(days=7)).timestamp())
            recent_chats = [
                chat for chat in chats
                if chat.get("last_message_at", 0) >= one_week_ago
            ]

            print(f"📋 Found {len(recent_chats)} chats from last week")

            if not recent_chats:
                print("📭 No recent chats to process")
                return

            # Step 4: Process recent chats (limit to 20 for initial sync) - PARALLEL!
            chats_to_sync = recent_chats[:20]
            for chat in chats_to_sync:
                chat["last_analyzed_message_id"] = None  # Force analysis

            print(f"\n🚀 Processing {len(chats_to_sync)} chats in PARALLEL (max 50 concurrent)...")

            # Production: 50 concurrent
            MAX_CONCURRENT_CHATS = 50
            semaphore = asyncio.Semaphore(MAX_CONCURRENT_CHATS)

            async def process_with_semaphore(chat):
                async with semaphore:
                    return await self.process_chat(chat)

            # Process all chats in parallel with semaphore
            results = await asyncio.gather(
                *[process_with_semaphore(chat) for chat in chats_to_sync],
                return_exceptions=True
            )

            # Check results
            error_count = sum(1 for r in results if isinstance(r, Exception))
            success_count = len(results) - error_count

            print(f"\n{'='*60}")
            print(f"✅ Initial Instagram sync completed")
            print(f"   Processed: {success_count}/{len(chats_to_sync)} chats")
            if error_count > 0:
                print(f"   ⚠️  Errors: {error_count}")
            print(f"{'='*60}\n")

        except Exception as e:
            print(f"❌ Error in initial Instagram sync: {e}")
            import traceback
            traceback.print_exc()

    async def run_daily_sync(self):
        """Main daily sync process (async for voice transcription)"""
        print(f"\n{'='*80}")
        print(f"🚀 INSTAGRAM DAILY SYNC - User {self.user_id} - {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print(f"{'='*80}")

        # Step 1: Get ACTIVE chats from inbox API (OPTIMIZED - only active chats!)
        chats = self.get_inbox_chats()
        if not chats:
            print("⚠️  No active Instagram chats found")
            return

        # Step 2: Sync to database
        self.sync_chats_to_db(chats)

        # Step 3: Get last_analyzed_message_id and last_message_at for each chat from database (for this user)
        with get_db() as conn:
            cursor = conn.cursor()
            chat_analysis_status = {}
            for chat in chats:
                cursor.execute("""
                    SELECT last_analyzed_message_id, last_message_at
                    FROM instagram_chats
                    WHERE lead_id = ? AND user_id = ?
                """, (chat["lead_id"], self.user_id))
                result = cursor.fetchone()
                if result:
                    chat_analysis_status[chat["lead_id"]] = {
                        "last_analyzed_message_id": result["last_analyzed_message_id"],
                        "last_message_at": result["last_message_at"]
                    }
                else:
                    chat_analysis_status[chat["lead_id"]] = {
                        "last_analyzed_message_id": None,
                        "last_message_at": None
                    }

        # Step 4: Filter chats with NEW messages only (OPTIMIZED!)
        # Compare last_message_timestamp from API with last_message_at from DB
        chats_to_process = []
        skipped_count = 0

        for chat in chats:
            status = chat_analysis_status.get(chat["lead_id"], {})
            last_analyzed_msg_id = status.get("last_analyzed_message_id")
            db_last_msg_timestamp = status.get("last_message_at")
            api_last_msg_timestamp = chat.get("last_message_timestamp")

            # Process if:
            # 1. Never analyzed before (last_analyzed_msg_id is None)
            # 2. Has new messages (api timestamp is newer than DB timestamp)
            if last_analyzed_msg_id is None or (api_last_msg_timestamp and api_last_msg_timestamp > (db_last_msg_timestamp or 0)):
                chat["last_analyzed_message_id"] = last_analyzed_msg_id
                chats_to_process.append(chat)
            else:
                skipped_count += 1

        print(f"\n📊 Found {len(chats)} active chats")
        print(f"   ✅ {len(chats_to_process)} chats with new messages to process")
        print(f"   ⏭️  {skipped_count} chats skipped (no new messages)")

        if not chats_to_process:
            print("✅ All chats are up to date!")
            return

        # Step 5: Process ONLY chats with new messages (PARALLEL!)
        print(f"\n{'='*80}")
        print(f"🚀 Processing {len(chats_to_process)} chats in PARALLEL (max 50 concurrent)...")
        print(f"{'='*80}\n")

        # Production: 50 concurrent
        MAX_CONCURRENT_CHATS = 50
        semaphore = asyncio.Semaphore(MAX_CONCURRENT_CHATS)

        async def process_with_semaphore(chat):
            async with semaphore:
                return await self.process_chat(chat)

        # Process all chats in parallel with asyncio.gather + semaphore
        results = await asyncio.gather(
            *[process_with_semaphore(chat) for chat in chats_to_process],
            return_exceptions=True
        )

        # Check for errors
        error_count = sum(1 for r in results if isinstance(r, Exception))
        success_count = len(results) - error_count

        print(f"\n{'='*80}")
        print(f"✅ INSTAGRAM SYNC COMPLETED")
        print(f"   Processed: {success_count}/{len(chats_to_process)} chats")
        if error_count > 0:
            print(f"   ⚠️  Errors: {error_count}")
        print(f"{'='*80}\n")


def get_instagram_sync(user_id: int) -> InstagramSyncService:
    """
    Get Instagram sync instance for user

    Args:
        user_id: User ID (required)

    Returns:
        InstagramSyncService instance
    """
    return InstagramSyncService(user_id=user_id)


if __name__ == "__main__":
    # Run sync (async) - Multi-user support
    import asyncio
    import sys

    if len(sys.argv) < 2:
        print("Usage: python3 instagram_sync.py <user_id>")
        sys.exit(1)

    user_id = int(sys.argv[1])
    sync = InstagramSyncService(user_id=user_id)
    asyncio.run(sync.run_daily_sync())
