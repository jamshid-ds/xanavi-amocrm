#!/usr/bin/env python3
"""
Instagram Chat Sync Service
Daily sync: checks Instagram chats and analyzes new messages with Gemini 2.5 Flash
Multi-user support
"""

import os
import time
import json
import requests
from datetime import datetime, timedelta
from typing import List, Dict, Optional
import google.generativeai as genai
from dotenv import load_dotenv

from backend.database import get_db
from backend.ai_service import get_ai_service
from backend.quality_assessment import get_quality_service

load_dotenv()

# Configure Gemini API
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
else:
    print("⚠️  WARNING: GEMINI_API_KEY not configured - AI features will not work!")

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

        while True:
            response = requests.get(url, headers=self.headers, params=params)
            self._rate_limit()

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

            if not talks:
                break  # No more chats

            # Filter Instagram DIRECT MESSAGES only (not comments!)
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

            # Check for next page
            if len(talks) < 100:
                break  # Last page

            page += 1
            params["page"] = page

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
                    # Insert new with user_id
                    # Store last_message_timestamp (actual message timestamp) for comparison
                    cursor.execute("""
                        INSERT INTO instagram_chats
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
        """Get full event timeline for a lead (includes all Instagram messages)"""
        url = f"{self.base_url}/ajax/v3/leads/{lead_id}/events_timeline"

        response = requests.get(url, headers=self.headers)
        self._rate_limit()

        if response.status_code == 200:
            try:
                return response.json()
            except requests.exceptions.JSONDecodeError:
                print(f"❌ Invalid JSON response for lead {lead_id}")
                return None
        else:
            print(f"❌ Failed to get timeline for lead {lead_id}: {response.status_code}")
            return None

    def extract_instagram_messages(self, timeline: Dict) -> List[Dict]:
        """
        Extract Instagram DIRECT MESSAGES from timeline (not comments!)
        Returns sorted list (oldest first) with: id, type, text, author, timestamp, voice data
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

                # For voice messages, extract audio URL and duration
                audio_url = None
                audio_duration = 0
                if is_voice:
                    audio_url = message_data.get("media", "")
                    audio_duration = message_data.get("media_duration", 0)

                messages.append({
                    "id": item.get("id"),
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "text": message_data.get("text", ""),
                    "author_name": author_data.get("name", ""),
                    "author_username": author_data.get("origin_profile", ""),
                    "timestamp": item.get("date_create"),
                    "bot": author_data.get("bot", False),
                    "is_voice": is_voice,
                    "audio_url": audio_url,
                    "audio_duration": audio_duration,
                })

        # Sort by timestamp (oldest first for conversation flow)
        messages.sort(key=lambda x: x["timestamp"])

        return messages

    async def transcribe_voice_message(self, audio_url: str, duration: int) -> Optional[str]:
        """
        Transcribe Instagram voice message using Gemini 2.5 Pro

        Args:
            audio_url: URL to m4a audio file
            duration: Duration in seconds

        Returns:
            Transcribed text or None
        """
        try:
            import base64
            import requests
            import tempfile
            import google.generativeai as genai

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

            # Transcribe with Gemini 2.5 Flash (faster & cheaper for voice)
            print(f"    🎤 Transcribing with Gemini 2.5 Flash...")
            model = genai.GenerativeModel("gemini-2.5-flash")

            # PARALLEL: Run in thread to enable parallel processing
            response = await asyncio.to_thread(
                model.generate_content,
                [
                    "Транскрибируй голосовое сообщение. Верни только текст без комментариев.",
                    {
                        "mime_type": "audio/mp4",  # m4a is mp4 container
                        "data": base64.b64encode(audio_data).decode('utf-8')
                    }
                ],
                generation_config={"temperature": 0}
            )

            transcription = response.text.strip()
            print(f"    ✅ Transcribed: {transcription[:50]}...")

            # Clean up temp file
            import os
            os.unlink(temp_file.name)

            return transcription

        except Exception as e:
            print(f"    ❌ Transcription error: {e}")
            return None

    async def analyze_chat_with_ai(self, lead_id: int, messages: List[Dict]) -> Optional[Dict]:
        """
        Analyze Instagram chat with Gemini 2.5 Flash
        Transcribes voice messages first, then analyzes
        Returns dict of {column_name: {value, confidence}}
        """
        if not messages:
            return None

        print(f"\n🤖 Analyzing chat for lead {lead_id} with Gemini 2.5 Flash...")

        # First, transcribe all voice messages
        for msg in messages:
            if msg.get("is_voice") and msg.get("audio_url"):
                print(f"  🎙️  Voice message detected ({msg['audio_duration']}s)")
                transcription = await self.transcribe_voice_message(
                    msg["audio_url"],
                    msg["audio_duration"]
                )
                if transcription:
                    msg["text"] = transcription  # Update text with transcription
                else:
                    msg["text"] = "[Голосовое сообщение - не удалось распознать]"

        # Build conversation transcript (now includes voice transcriptions!)
        transcript_lines = []
        for msg in messages:
            role = "Клиент" if msg["type"] == "incoming" else "Оператор"
            if msg.get("bot"):
                role = "Бот"
            # Add (голос) marker for voice messages
            if msg.get("is_voice"):
                role = f"{role} (голос)"
            transcript_lines.append(f"{role}: {msg['text']}")

        transcript = "\n".join(transcript_lines)

        # Get active columns
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                FROM dynamic_columns
                WHERE is_active = 1 AND user_id = ?
            """, (self.user_id,))
            columns_data = cursor.fetchall()

        if not columns_data:
            print("  ℹ️  No active columns")
            return None

        # Build field list with STRICT format instructions per data type
        field_list = []
        for row in columns_data:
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
        prompt = f"""Проанализируй Instagram переписку и извлеки данные:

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
{{"{ '","'.join([row[0] for row in columns_data]) }":"значение"}}"""

        try:
            model = genai.GenerativeModel("gemini-2.0-flash-exp")  # Fast & cheap

            # PARALLEL: Run in thread to enable parallel processing
            response = await asyncio.to_thread(
                model.generate_content,
                prompt,
                generation_config={
                    "temperature": 0,
                    "response_mime_type": "application/json"  # Force JSON output
                }
            )

            response_text = response.text.strip()

            # Check if response is empty
            if not response_text:
                print(f"  ⚠️  Empty response from Gemini")
                return None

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
                    return None
            elif not isinstance(columns_json, dict):
                print(f"  ⚠️  Unexpected JSON format (got {type(columns_json).__name__}, expected dict)")
                print(f"  📄 Response: {response_text[:200]}")
                return None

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

            print(f"  ✅ Analyzed {len(column_values)} fields")
            return column_values

        except Exception as e:
            print(f"  ❌ AI analysis error: {e}")
            import traceback
            traceback.print_exc()
            return None

    def save_analysis_results(self, lead_id: int, column_values: Dict, last_message_id: str,
                            messages: List[Dict], chat_info: Dict):
        """Save chat transcription and AI analysis results to database"""
        # Even if column_values is empty, we still want to save the transcription

        with get_db() as conn:
            cursor = conn.cursor()

            # Get column IDs for this user
            cursor.execute("SELECT id, column_name FROM dynamic_columns WHERE is_active = 1 AND user_id = ?", (self.user_id,))
            column_id_map = {row[1]: row[0] for row in cursor.fetchall()}

            # 1. Build transcript from messages (include voice markers)
            transcript_lines = []
            for msg in messages:
                role = "Клиент" if msg["type"] == "incoming" else "Оператор"
                if msg.get("bot"):
                    role = "Бот"
                # Add (голос) marker for voice messages
                if msg.get("is_voice"):
                    role = f"{role} (голос)"
                transcript_lines.append(f"{role}: {msg['text']}")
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

            # 2. Check if Instagram chat already exists in calls for this user
            cursor.execute("""
                SELECT id, call_created_at FROM calls
                WHERE amocrm_lead_id = ? AND source_type = 'instagram' AND user_id = ?
            """, (str(lead_id), self.user_id))

            existing = cursor.fetchone()

            if existing:
                # Update existing record
                call_id, call_created_at = existing[0], existing[1]
                # Use message timestamp from messages, not current time
                message_timestamp = messages[-1]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    UPDATE calls
                    SET transcription = ?, phone_number = ?, created_at = ?, call_created_at = ?
                    WHERE id = ?
                """, (transcript, instagram_username, message_timestamp, message_timestamp, call_id))
            else:
                # Insert new record with user_id - use message timestamp, not current time
                message_timestamp = messages[-1]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    INSERT INTO calls (
                        amocrm_lead_id,
                        created_at,
                        call_created_at,
                        transcription,
                        phone_number,
                        source_type,
                        user_id
                    ) VALUES (?, ?, ?, ?, ?, 'instagram', ?)
                """, (
                    str(lead_id),
                    message_timestamp,
                    message_timestamp,
                    transcript,
                    instagram_username,
                    self.user_id
                ))
                call_id = cursor.lastrowid

            # 3. Save dynamic column values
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

            # 4. Update instagram_chats tracking
            cursor.execute("""
                UPDATE instagram_chats
                SET last_analyzed_message_id = ?, analyzed_at = ?
                WHERE lead_id = ?
            """, (last_message_id, int(time.time()), lead_id))

            conn.commit()

            print(f"  ✅ Saved to calls table (call_id={call_id}) with {len(column_values)} dynamic fields")

            # 5. Auto-analyze call quality (live)
            if call_id and transcript and len(transcript) > 50:
                try:
                    print(f"  📊 Analyzing call quality...")
                    quality_service = get_quality_service()
                    assessment = quality_service.analyze_call(call_id, transcript)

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
        """Process single chat: get timeline, analyze if new messages (async for voice transcription)"""
        lead_id = chat_db_row["lead_id"]
        last_analyzed_msg_id = chat_db_row.get("last_analyzed_message_id")

        print(f"\n{'='*80}")
        print(f"📱 Processing: {chat_db_row.get('contact_name')} (Lead {lead_id})")
        print(f"{'='*80}")

        # Get timeline
        timeline = self.get_lead_timeline(lead_id)
        if not timeline:
            return

        # Extract messages
        messages = self.extract_instagram_messages(timeline)
        if not messages:
            print("  ℹ️  No messages found")
            return

        # Count voice messages
        voice_count = sum(1 for msg in messages if msg.get("is_voice"))
        print(f"  📨 Found {len(messages)} messages ({voice_count} voice)")

        # Check if new messages
        latest_msg_id = messages[-1]["id"]

        if latest_msg_id == last_analyzed_msg_id:
            print(f"  ✅ Already analyzed (no new messages)")
            return

        print(f"  🆕 New messages detected, analyzing...")

        # Analyze (async - will transcribe voice messages)
        column_values = await self.analyze_chat_with_ai(lead_id, messages)

        # Save results (even if AI analysis failed, we want the transcription saved)
        if column_values:
            self.save_analysis_results(lead_id, column_values, latest_msg_id, messages, chat_db_row)
        else:
            # AI analysis failed, but save the chat without column values
            print(f"  ⚠️  AI analysis failed, saving chat without extracted fields")
            self.save_analysis_results(lead_id, {}, latest_msg_id, messages, chat_db_row)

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

            # Step 4: Process recent chats (limit to 20 for initial sync)
            processed = 0
            for idx, chat in enumerate(recent_chats[:20], 1):
                print(f"\n[{idx}/{min(len(recent_chats), 20)}]", end=" ")
                chat["last_analyzed_message_id"] = None  # Force analysis
                await self.process_chat(chat)
                processed += 1

            print(f"\n{'='*60}")
            print(f"✅ Initial Instagram sync completed: {processed} chats processed")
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

        # Step 5: Process ONLY chats with new messages (async)
        for idx, chat in enumerate(chats_to_process, 1):
            print(f"\n[{idx}/{len(chats_to_process)}]", end=" ")
            await self.process_chat(chat)

        print(f"\n{'='*80}")
        print(f"✅ INSTAGRAM SYNC COMPLETED")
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
