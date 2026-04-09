#!/usr/bin/env python3
"""
Call Updater - AmoCRM integration
Har 15 daqiqada yangi qo'ng'iroqlarni tekshiradi va avtomatik analiz qiladi
"""

import os
import time
import asyncio
import logging
import requests
import tempfile
from datetime import datetime
from typing import List, Dict, Any, Optional
from google.genai import types as genai_types
from dotenv import load_dotenv

log = logging.getLogger('call_updater')

from backend.db import get_async_db
from backend.db.models.call import Call
from backend.db.models.user import User
from backend.db.models.operator import Operator
from backend.db.models.dynamic_column import DynamicColumn, DynamicColumnValue
from sqlalchemy import select, func, update as sa_update, text
from backend.ai_service import get_ai_service
from backend.quality_assessment import get_quality_service
from backend.rules_matcher import get_rules_matcher, AnalysisConfig
from backend.usage_logger import get_usage_logger
from backend.gemini_client import get_gemini_client

load_dotenv()

# Update interval: 15 minutes (900 seconds)
UPDATE_INTERVAL = int(os.getenv("CALL_UPDATER_INTERVAL", "900"))


class AmoCRMClient:
    """AmoCRM API client - Multi-user support"""

    def __init__(self, user_id: int):
        """
        Initialize AmoCRM client - Multi-user only

        Args:
            user_id: User ID (required)
        """
        if not user_id:
            raise ValueError("user_id is required for AmoCRMClient")

        self.user_id = user_id
        self.token = None
        self.domain = None
        self.base_url = None
        self.headers = {}
        self.is_demo = False
        self._operator_names_cache = {}

    async def _init_from_db(self):
        """Async initialization — must be called after __init__"""
        from backend.db import get_async_db
        from backend.db.models.user import User
        from sqlalchemy import select

        async with get_async_db() as session:
            result = await session.execute(
                select(User.amocrm_token, User.amocrm_domain)
                .where(User.id == self.user_id)
            )
            row = result.first()

        if not row:
            raise ValueError(f"User {self.user_id} not found")

        self.token = row[0]
        self.domain = row[1]

        if self.token == "DEMO_MODE":
            self.is_demo = True
            self.base_url = None
            self.headers = {}
            self._operator_names_cache = {}
            return

        self.is_demo = False
        if not self.domain or not self.token:
            raise ValueError(f"User {self.user_id} missing AmoCRM credentials")

        self.base_url = f"https://{self.domain}.amocrm.ru/api/v4"
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }

        # Cache for operator names
        self._operator_names_cache = {}

    def fetch_operator_names(self) -> Dict[int, str]:
        """
        Fetch operator names from AmoCRM users
        Returns: Dict mapping user_id to name
        """
        # Skip for demo mode
        if getattr(self, 'is_demo', False):
            return {}

        if self._operator_names_cache:
            return self._operator_names_cache

        try:
            url = f"{self.base_url}/users"
            response = requests.get(url, headers=self.headers, timeout=30)

            if response.status_code == 200:
                data = response.json()
                users = data.get("_embedded", {}).get("users", [])

                for user in users:
                    user_id = user.get("id")
                    name = user.get("name", f"User {user_id}")
                    self._operator_names_cache[user_id] = name

                print(f"📋 Cached {len(self._operator_names_cache)} operator names")
                return self._operator_names_cache
            else:
                print(f"⚠️  Failed to fetch users: {response.status_code}")
                return {}
        except Exception as e:
            print(f"⚠️  Error fetching operator names: {e}")
            return {}

    def fetch_call_notes(self, limit: int = 100, max_pages: int = 10) -> List[Dict[str, Any]]:
        """
        Fetch recent call notes from AmoCRM with pagination support

        Args:
            limit: Notes per page (max 250)
            max_pages: Maximum number of pages to fetch (default 10 = up to 2500 notes)

        Returns:
            List of call notes from all pages
        """
        # Skip for demo mode
        if getattr(self, 'is_demo', False):
            return []

        all_notes = []
        url = f"{self.base_url}/leads/notes"
        params = {
            "order[updated_at]": "desc",
            "limit": min(limit, 250)  # AmoCRM max is 250
        }

        try:
            for page in range(1, max_pages + 1):
                params["page"] = page
                response = requests.get(url, headers=self.headers, params=params, timeout=30)

                if response.status_code != 200:
                    print(f"❌ AmoCRM API Error: {response.status_code}")
                    break

                data = response.json()
                notes = data.get("_embedded", {}).get("notes", [])

                if not notes:
                    break  # No more notes

                all_notes.extend(notes)
                print(f"  📄 Page {page}: {len(notes)} notes (total: {len(all_notes)})")

                # Rate limiting: Sleep after every 40 requests (AmoCRM limit: 50 req/min)
                if page % 40 == 0:
                    print(f"  ⏱️  Rate limit pause (40 requests sent, waiting 60s)...")
                    time.sleep(60)
                elif page % 10 == 0:
                    # Small delay every 10 pages to be safe
                    time.sleep(1.5)

                # ALWAYS continue until max_pages or empty response
                # Don't stop based on _links.next or page size - AmoCRM API inconsistent

            return all_notes

        except Exception as e:
            print(f"❌ Error fetching notes: {e}")
            return all_notes  # Return what we have so far

    async def filter_new_calls(self, notes: List[Dict], days_back: int = 1) -> List[Dict]:
        """
        Filter new calls:
        - call_in or call_out
        - duration > 12s
        - has audio link
        - entity_id > 0
        - created within specified days (prevent reprocessing very old calls)
        - not yet in database

        Args:
            notes: List of notes from AmoCRM
            days_back: How many days back to filter (default 1 for live polling, 7 for initial sync)
        """
        import time
        from datetime import datetime

        valid_calls = []

        # Counters for logging
        stats = {
            'total': len(notes),
            'not_call': 0,
            'too_old': 0,
            'short_duration': 0,
            'no_audio': 0,
            'already_in_db': 0,
            'valid': 0
        }

        # Filter calls from last N days to prevent old call reprocessing
        cutoff_timestamp = int(time.time()) - (days_back * 24 * 60 * 60)
        cutoff_date = datetime.fromtimestamp(cutoff_timestamp).strftime('%Y-%m-%d %H:%M:%S')

        # Pre-fetch existing note_ids for this user to avoid N+1 queries
        existing_note_ids = set()
        try:
            async with get_async_db() as session:
                result = await session.execute(
                    select(Call.note_id).where(Call.user_id == self.user_id)
                )
                existing_note_ids = {r[0] for r in result.all() if r[0]}
        except Exception as e:
            print(f"⚠️  Failed to pre-fetch note IDs: {e}")

        for note in notes:
                # Check if it's a call note
                if note.get("note_type") not in ["call_in", "call_out"]:
                    stats['not_call'] += 1
                    continue

                # Check if call is within timeframe (prevent very old calls)
                created_at = note.get("created_at")
                updated_at = note.get("updated_at")
                if not created_at or created_at < cutoff_timestamp:
                    stats['too_old'] += 1
                    continue

                # Check duration
                duration = note.get("params", {}).get("duration", 0)
                if duration <= 12:
                    stats['short_duration'] += 1
                    continue

                # Check audio link
                audio_link = note.get("params", {}).get("link")
                if not audio_link:
                    stats['no_audio'] += 1
                    continue

                # Get entity_id
                entity_id = note.get("entity_id", 0)

                # Check if already in database for THIS user
                note_id = str(note.get("id"))
                if note_id in existing_note_ids:
                    stats['already_in_db'] += 1
                    continue

                # Calculate response_time (operator answer time)
                # Formula: response_time = (updated_at - created_at) - duration
                # Valid for ALL calls (both incoming and outgoing) with created_at, updated_at and duration > 0
                response_time = None
                note_type = note.get("note_type")

                if created_at and updated_at and duration > 0:
                    total_time = updated_at - created_at
                    response_time = total_time - duration
                    # Ensure response_time is non-negative (must be >= 0)
                    if response_time < 0:
                        response_time = None

                # Valid new call
                stats['valid'] += 1
                valid_calls.append({
                    "note_id": note["id"],
                    "entity_id": entity_id,
                    "duration": duration,
                    "audio_url": audio_link,
                    "phone": note["params"].get("phone", ""),
                    "type": note["note_type"],
                    "created_at": created_at or updated_at,
                    "responsible_user_id": note.get("responsible_user_id"),
                    "response_time": response_time,
                })

        # Log filtering statistics
        print(f"\n🔍 FILTER STATISTICS (cutoff: {cutoff_date}, {days_back} day(s)):")
        print(f"   📊 Total notes: {stats['total']:,}")
        print(f"   ❌ Not call notes: {stats['not_call']:,}")
        print(f"   ⏰ Too old (created before cutoff): {stats['too_old']:,}")
        print(f"   ⏱️  Short duration (≤12s): {stats['short_duration']:,}")
        print(f"   🔇 No audio link: {stats['no_audio']:,}")
        print(f"   💾 Already in database: {stats['already_in_db']:,}")
        print(f"   ✅ Valid NEW calls: {stats['valid']:,}")

        return valid_calls

    def _download_audio_sync(self, url: str, attempt: int, max_retries: int) -> tuple[Optional[str], int, Optional[str]]:
        """
        Synchronous audio download (called from async wrapper)
        Returns: (temp_file_path, status_code, error_message)
        """
        try:
            response = requests.get(url, stream=True, timeout=60)

            if response.status_code == 200:
                temp_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
                for chunk in response.iter_content(chunk_size=8192):
                    temp_file.write(chunk)
                temp_file.close()
                return temp_file.name, 200, None
            else:
                return None, response.status_code, f"HTTP {response.status_code}"

        except requests.exceptions.Timeout:
            return None, 0, "Timeout"
        except Exception as e:
            return None, 0, str(e)

    async def download_audio(self, url: str, max_retries: int = 3) -> Optional[str]:
        """
        Download audio file temporarily with retry logic (ASYNC for parallel downloads)

        Args:
            url: Audio file URL
            max_retries: Maximum number of retry attempts (default: 3)

        Returns:
            Path to temp file or None
        """
        for attempt in range(max_retries):
            try:
                # Exponential backoff: 2, 4, 8 seconds
                if attempt > 0:
                    wait_time = 2 ** attempt
                    print(f"    ⏳ Retry {attempt}/{max_retries} after {wait_time}s...")
                    await asyncio.sleep(wait_time)

                # Run download in thread for true parallelism
                temp_path, status_code, error = await asyncio.to_thread(
                    self._download_audio_sync, url, attempt, max_retries
                )

                if status_code == 200 and temp_path:
                    if attempt > 0:
                        print(f"    ✅ Download succeeded on retry {attempt}")
                    return temp_path

                elif status_code in [502, 503, 504]:
                    # Gateway errors - retry
                    print(f"    ⚠️  Server error {status_code} (attempt {attempt + 1}/{max_retries})")
                    if attempt == max_retries - 1:
                        print(f"    ❌ Failed after {max_retries} attempts: {status_code}")
                        return None
                    continue

                elif status_code == 0 and error == "Timeout":
                    print(f"    ⏱️  Timeout (attempt {attempt + 1}/{max_retries})")
                    if attempt == max_retries - 1:
                        print(f"    ❌ Failed after {max_retries} timeout attempts")
                        return None
                    continue

                else:
                    # Other errors - don't retry
                    print(f"❌ Failed to download audio: {error}")
                    return None

            except Exception as e:
                print(f"    ❌ Audio download error: {e}")
                if attempt == max_retries - 1:
                    return None
                continue

        return None


class CallUpdater:
    """
    Auto-updater for calls
    Runs in background and checks AmoCRM every 15 minutes
    Multi-user support
    """

    def __init__(self, user_id: int):
        """
        Initialize CallUpdater - Multi-user only

        Args:
            user_id: User ID (required)
        """
        if not user_id:
            raise ValueError("user_id is required for CallUpdater")

        self.user_id = user_id
        self.amocrm = AmoCRMClient(user_id=user_id)
        self.ai_service = get_ai_service()
        self.running = False
        self.total_processed = 0
        self._initialized = False

    async def _ensure_init(self):
        """Async init — call before first use"""
        if not self._initialized:
            await self.amocrm._init_from_db()
            self._initialized = True

    def _validate_transcription_coverage(self, transcription: str, audio_duration_sec: int) -> tuple[bool, float, str]:
        """
        Detect timestamp compression — when Gemini squeezes a long conversation
        into a short timeline (real bug we're fighting).

        REAL bug pattern: long audio (>60s), low coverage (<80%), AND high char rate.
        Both conditions must be true to trigger retry. Otherwise it's a normal
        short conversation or natural farewell silence.

        Returns:
            (is_valid, coverage_pct, last_timestamp_str)
        """
        import re
        if not transcription or audio_duration_sec <= 0:
            return True, 100.0, ""

        matches = re.findall(r'\((\d+):(\d+)-(\d+):(\d+)\)', transcription)
        if not matches:
            return True, 100.0, ""

        last = matches[-1]
        last_sec = int(last[2]) * 60 + int(last[3])
        coverage = (last_sec / audio_duration_sec) * 100 if audio_duration_sec > 0 else 100
        char_rate = len(transcription) / last_sec if last_sec > 0 else 0
        last_ts_str = f"{last[2]}:{last[3]}"

        # Skip validation for short audios (<60s) — false positives on rapid greetings
        if audio_duration_sec < 60:
            return True, coverage, last_ts_str

        # Compression = both coverage low AND char rate impossibly high
        is_compressed = coverage < 80 and char_rate > 25
        return (not is_compressed), coverage, last_ts_str

    async def transcribe_audio_only(
        self,
        audio_path: str,
        audio_url: str,
        model: str = "gemini-2.5-flash"
    ) -> tuple[Optional[str], Optional[str]]:
        """
        STEP 1: Transcribe audio using Gemini with retry on truncation/compression.

        Args:
            audio_path: Path to audio file
            audio_url: Audio URL for duration extraction

        Returns:
            Tuple of (transcription, token_count) or (None, None)
            - transcription: str - formatted conversation
            - token_count: str format "1209 (120 so'm)"
        """
        if not self.ai_service.is_available():
            print("⚠️  AI service not available, skipping transcription")
            return None, None

        # Get expected audio duration from URL (for validation)
        expected_duration_sec = self._extract_duration_from_url(audio_url)

        # Try up to 3 times — Vertex AI sometimes compresses timestamps intermittently
        MAX_ATTEMPTS = 3
        last_result = None
        for attempt in range(1, MAX_ATTEMPTS + 1):
            result = await self._transcribe_audio_once(audio_path, audio_url, model)
            if not result or not result[0]:
                return result  # API error — don't retry, will be handled upstream

            transcription = result[0]

            # If marker, return as-is (failed signal from model)
            if transcription.startswith("[[TRANSCRIPTION_FAILED:"):
                return result

            # Validate coverage
            is_valid, coverage, last_ts = self._validate_transcription_coverage(
                transcription, expected_duration_sec
            )

            if is_valid:
                if attempt > 1:
                    print(f"  ✅ Transcription valid on attempt {attempt} (coverage={coverage:.0f}%)")
                return result

            # Bad coverage — log and retry
            print(f"  ⚠️  Attempt {attempt}/{MAX_ATTEMPTS}: timestamp compression detected "
                  f"(audio={expected_duration_sec}s, last_ts={last_ts}, coverage={coverage:.0f}%) — retrying")
            last_result = result

        # All attempts compressed — return last result anyway (better than nothing)
        print(f"  ❌ All {MAX_ATTEMPTS} attempts had timestamp compression — using last result")
        return last_result if last_result else (None, None)

    async def _transcribe_audio_once(
        self,
        audio_path: str,
        audio_url: str,
        model: str = "gemini-2.5-flash"
    ) -> tuple[Optional[str], Optional[str]]:
        """Single transcription attempt (no retry). Original logic."""
        if not self.ai_service.is_available():
            return None, None

        try:
            import base64

            # Read audio file
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            # Check file size (20MB limit for inline audio)
            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                print(f"⚠️  Audio file too large ({file_size_mb:.2f} MB), skipping")
                return None, None

            # Extract audio duration for token estimation
            audio_duration = self._extract_duration_from_url(audio_url)
            audio_duration_minutes = audio_duration / 60 if audio_duration > 0 else 0
            audio_input_tokens = int(audio_duration_minutes * 150)

            # Anti-hallucination transcription prompt with error markers
            prompt = """Transcribe this phone conversation in this EXACT format:
Operator (00:10-00:12): message text
Client (00:12-00:16): message text
Operator (00:16-00:17): message text

CRITICAL RULES:
- Plain text with line breaks only
- NO JSON, arrays, or dictionaries
- Each line: Speaker (MM:SS-MM:SS): text
- Transcribe ONLY what is actually spoken in the audio
- STOP when the audio ends - do not invent additional dialogue

ANTI-REPETITION RULES (MANDATORY):
1. Timestamps MUST be strictly monotonically increasing. Each new line's start time must be >= previous line's end time.
2. Never repeat the same phrase from the same speaker unless it is genuinely repeated in the audio.
3. The total transcription duration must not exceed the actual audio length.
4. Before writing each new line, verify: (a) timestamp advances forward, (b) content is distinct from recent lines, (c) the speech actually exists at that timestamp.

ERROR HANDLING (CRITICAL):
If at any point you detect that you are about to hallucinate, repeat yourself, or cannot reliably continue transcribing (for example: you notice you just wrote the same line twice, timestamps stopped making sense, or you can no longer distinguish what is being said), you MUST abort the entire transcription.

To abort, your response must consist of EXACTLY this single line and nothing else:
[[TRANSCRIPTION_FAILED: HALLUCINATION_DETECTED]]

Do NOT return a partial transcription together with the error marker. Either return a clean full transcription, OR return only the error marker. Never mix them.

If the audio is unclear, too noisy, or empty, return:
[[TRANSCRIPTION_FAILED: AUDIO_UNREADABLE]]

Example of successful output:
Operator (00:10-00:12): Assalomu alaykum
Client (00:13-00:15): Valaykum assalom

Example of failure output:
[[TRANSCRIPTION_FAILED: HALLUCINATION_DETECTED]]"""

            client = get_gemini_client()

            # Build config — audio_timestamp only supported on Vertex AI, not Direct API
            from backend.gemini_client import is_vertex_ai_mode
            config_kwargs = {
                'temperature': 0,
                'max_output_tokens': 32768,  # Prevent silent 8K cutoff
                'thinking_config': {'thinking_budget': 0},  # Disable thinking
            }
            if is_vertex_ai_mode():
                config_kwargs['audio_timestamp'] = True

            response = await asyncio.to_thread(
                client.models.generate_content,
                model=model,
                contents=[
                    prompt,
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type="audio/mp3"
                    )
                ],
                config=genai_types.GenerateContentConfig(**config_kwargs)
            )

            transcription = response.text.strip()

            # Check for failure markers from new prompt
            if transcription.startswith("[[TRANSCRIPTION_FAILED:"):
                print(f"  ⚠️  Transcription aborted by model: {transcription}")
                return None, None

            # Check finish_reason - MAX_TOKENS means truncation
            try:
                finish_reason = response.candidates[0].finish_reason if response.candidates else None
                if finish_reason and str(finish_reason).endswith("MAX_TOKENS"):
                    print(f"  ⚠️  Transcription TRUNCATED at MAX_TOKENS — output too long")
            except Exception:
                pass

            # Get tokens from metadata (accurate!)
            usage = response.usage_metadata

            # DEBUG: Print ALL metadata to see thinking tokens
            print(f"  🔍 DEBUG - Full usage metadata: {usage}")

            total_input_tokens = usage.prompt_token_count or 0
            total_output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (total_input_tokens + total_output_tokens)

            # Check if thinking tokens are reported separately
            thinking_tokens = getattr(usage, 'thoughts_token_count', 0) or getattr(usage, 'thinking_token_count', 0)
            if thinking_tokens:
                print(f"  💭 THINKING TOKENS FOUND: {thinking_tokens}")

            # Pricing with ×4 multiplier (gemini-2.5-pro)
            # NOTE: This multiplier might be WRONG if thinking tokens are already included!
            INPUT_PRICE = 1.25 * 4    # $5.00 per 1M
            OUTPUT_PRICE = 10.00 * 4  # $40.00 per 1M
            UZS_RATE = 12800

            total_cost_usd = ((total_input_tokens / 1_000_000) * INPUT_PRICE +
                              (total_output_tokens / 1_000_000) * OUTPUT_PRICE)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            print(f"  📊 Transcription tokens: {total_tokens} (Input: {total_input_tokens}, Output: {total_output_tokens})")
            print(f"  💰 Transcription cost: {total_cost_uzs} so'm")

            return transcription, token_count_str

        except Exception as e:
            print(f"❌ Transcription error: {e}")
            import traceback
            traceback.print_exc()
            return None, None

    async def extract_columns_from_transcription(
        self,
        transcription: str,
        model: str = "gemini-2.5-flash"
    ) -> tuple[Optional[Dict[str, Any]], Optional[str], Optional[Dict[str, Any]]]:
        """
        STEP 2: Extract ALL columns + quality from transcription using Gemini Flash (fast, cheap, good for text)

        Args:
            transcription: Call transcription text

        Returns:
            Tuple of (column_values, token_count, quality_assessment) or (None, None, None)
            - column_values: Dict[column_name -> {value, confidence}]
            - token_count: str format "50 (3 so'm)"
            - quality_assessment: Dict with quality scores (simplified)
        """
        if not self.ai_service.is_available():
            print("⚠️  AI service not available")
            return None, None, None

        try:
            import json

            # Get active columns via async ORM
            async with get_async_db() as session:
                # Get ALL active columns
                result = await session.execute(
                    select(
                        DynamicColumn.column_name, DynamicColumn.description,
                        DynamicColumn.data_type, DynamicColumn.list_options,
                        DynamicColumn.summary_en
                    ).where(
                        DynamicColumn.is_active == True,
                        DynamicColumn.user_id == self.user_id
                    )
                )
                columns_data = result.all()

                # Get ONLY user columns for TASK 1 extraction (exclude system columns)
                result2 = await session.execute(
                    select(
                        DynamicColumn.column_name, DynamicColumn.description,
                        DynamicColumn.data_type, DynamicColumn.list_options,
                        DynamicColumn.summary_en
                    ).where(
                        DynamicColumn.is_active == True,
                        DynamicColumn.is_system == False,
                        DynamicColumn.user_id == self.user_id
                    )
                )
                user_columns_data = result2.all()

            # Build field list for TASK 1 (ONLY user columns - optimization!)
            field_list = []
            for row in user_columns_data:
                col_name, description, data_type, list_options, summary_en = row

                field_desc = summary_en if summary_en else description[:50]

                if data_type == 'boolean':
                    format_hint = " (ONLY: Да or Нет)"
                elif data_type == 'number':
                    format_hint = " (NUMBER ONLY)"
                elif data_type == 'list' and list_options:
                    format_hint = f" (CHOOSE ONE: {list_options.strip()})"
                else:
                    format_hint = ""

                field_list.append(f"{col_name}: {field_desc}{format_hint}")

            # SIMPLIFIED QUALITY PROMPT (English, concise, scores only)
            # OPTIMIZATION: TASK 1 only includes user columns (not system quality columns)
            # This reduces token usage and AI confusion
            task_1_section = ""
            if field_list:
                task_1_section = f"""
TASK 1 - Extract field values:
{chr(10).join([f"{i+1}. {f}" for i, f in enumerate(field_list)])}

Rules:
- If info not found, use "-"
- Follow format instructions strictly
- For boolean: ONLY "Да" or "Нет"
"""

            prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Analyze this sales call transcription and complete {"2 tasks" if field_list else "quality scoring"}:

TRANSCRIPTION:
{transcription}
{task_1_section}
{"TASK 2 - " if field_list else ""}Quality scoring (100 points total):
Score these 5 blocks based on the conversation:

1. OPENING (10 pts): Greeting+name (3), permission check (3), tone (2), context (2)
2. DISCOVERY (25 pts): Questions (7), stakeholders (5), quantification (5), listening (4), summary (4)
3. PRESENTATION (30 pts): Need-feature-value link (12), personalization (8), proof/cases (6), checks (4)
4. OBJECTIONS (20 pts): Root cause (6), empathy+method (6), evidence (4), resolution check (4)
5. CLOSING (15 pts): Clear CTA (6), specifics (5), value recap (2), follow-up (2)

Return ONLY scores (0-10, 0-25, 0-30, 0-20, 0-15), NO explanations.

JSON format:
{{
  {','.join([f'"{row[0]}": "value"' for row in user_columns_data]) + ',' if user_columns_data else ''}
  "opening_score": 0-10,
  "discovery_score": 0-25,
  "presentation_score": 0-30,
  "objection_score": 0-20,
  "closing_score": 0-15,
  "total_score": 0-100
}}"""

            client = get_gemini_client()

            # Call API with specified model
            response = await asyncio.to_thread(
                client.models.generate_content,
                model=model,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    response_mime_type="application/json"
                )
            )

            response_text = response.text.strip()

            # Get tokens from metadata (accurate!)
            usage = response.usage_metadata
            prompt_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (prompt_tokens + output_tokens)

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            parsed = json.loads(response_text)

            # Extract quality scores
            quality_assessment = {
                "opening": {"score": parsed.get("opening_score", 0)},
                "discovery": {"score": parsed.get("discovery_score", 0)},
                "presentation": {"score": parsed.get("presentation_score", 0)},
                "objection": {"score": parsed.get("objection_score", 0)},
                "closing": {"score": parsed.get("closing_score", 0)}
            }

            # Separate quality scores from regular columns
            quality_keys = ["opening_score", "discovery_score", "presentation_score",
                           "objection_score", "closing_score", "total_score"]

            # Include ALL columns (both regular AND quality columns if they're configured as dynamic columns)
            columns_json = parsed  # Don't filter out quality keys - user might have them as dynamic columns!

            # Flash pricing with ×4 multiplier (gemini-2.5-flash)
            INPUT_PRICE_FLASH = 0.075 * 4   # $0.30 per 1M
            OUTPUT_PRICE_FLASH = 0.30 * 4   # $1.20 per 1M
            UZS_RATE = 12800

            total_cost_usd = ((prompt_tokens / 1_000_000) * INPUT_PRICE_FLASH +
                              (output_tokens / 1_000_000) * OUTPUT_PRICE_FLASH)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            print(f"  📊 Extraction tokens: {total_tokens} (Input: {prompt_tokens}, Output: {output_tokens})")
            print(f"  💰 Extraction cost: {total_cost_uzs} so'm (Flash)")

            # Parse column values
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
                    confidence = 0.85 if parsed_value is not None else 0.0
                    column_values[col_name] = {
                        "value": parsed_value,
                        "confidence": confidence
                    }

            print(f"  ✅ Extracted {len(column_values)} columns + quality scores")
            total_score = sum(block["score"] for block in quality_assessment.values())
            print(f"  ✅ Quality score: {total_score}/100")

            return column_values, token_count_str, quality_assessment

        except Exception as e:
            print(f"❌ Extraction error: {e}")
            import traceback
            traceback.print_exc()
            return None, None, None

    async def transcribe_and_extract_audio(
        self,
        audio_path: str,
        audio_url: str,
        model: str = "gemini-2.5-flash"
    ) -> tuple[Optional[str], Optional[Dict[str, Any]], Optional[str], Optional[Dict[str, Any]]]:
        """
        OLD COMBINED METHOD - kept for backward compatibility
        Now uses 2-step process: Pro for transcription, Flash for extraction

        Args:
            audio_path: Path to audio file
            audio_url: Audio URL for duration extraction

        Returns:
            Tuple of (transcription, column_values, token_count, quality_assessment) or (None, None, None, None)
            - transcription: str
            - column_values: Dict[column_name -> {value, confidence}]
            - token_count: str format "1209 (120 so'm)"
            - quality_assessment: Dict with quality scores
        """
        # NEW 2-STEP PROCESS: Pro for audio, Flash for extraction
        # (Log removed to reduce spam - process is always 2-step optimized)

        # STEP 1: Transcribe with specified model
        transcription, trans_token_count = await self.transcribe_audio_only(audio_path, audio_url, model)
        if not transcription:
            return None, None, None, None

        # STEP 2: Extract columns + quality with same model
        column_values, extract_token_count, quality_assessment = await self.extract_columns_from_transcription(transcription, model)

        # Even if column extraction fails, still return transcription (don't waste the Pro API call!)
        if not column_values:
            column_values = {}  # Empty dict instead of None

        # Combine token counts
        import re
        trans_match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', trans_token_count)
        extract_match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', extract_token_count)

        if trans_match and extract_match:
            total_tokens = int(trans_match.group(1)) + int(extract_match.group(1))
            total_cost = int(trans_match.group(2)) + int(extract_match.group(2))
            combined_token_count = f"{total_tokens} ({total_cost} so'm)"
        else:
            combined_token_count = trans_token_count

        print(f"  💰 TOTAL cost: {combined_token_count}")

        return transcription, column_values, combined_token_count, quality_assessment

    async def transcribe_audio(self, audio_path: str, audio_url: str) -> tuple[Optional[str], Optional[str]]:
        """
        OLD METHOD: Transcribe audio using Gemini (inline audio - no file upload) + count tokens

        NOTE: This is kept for backward compatibility with retry logic.
        New calls should use transcribe_and_extract_audio() for better token efficiency.

        Args:
            audio_path: Path to audio file
            audio_url: Audio URL for duration extraction

        Returns:
            Tuple of (transcription text, token_count string) or (None, None)
            token_count format: "1209 (120 so'm)"
        """
        if not self.ai_service.is_available():
            print("⚠️  AI service not available, skipping transcription")
            return None, None

        try:
            import base64
            import json

            # Read audio file
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            # Check file size (20MB limit for inline audio)
            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                print(f"⚠️  Audio file too large ({file_size_mb:.2f} MB), skipping transcription")
                return None, None

            # Extract audio duration for token estimation
            audio_duration = self._extract_duration_from_url(audio_url)
            audio_duration_minutes = audio_duration / 60 if audio_duration > 0 else 0
            audio_input_tokens = int(audio_duration_minutes * 150)  # Gemini: ~150 tokens/min for audio

            prompt = """Transcribe this phone conversation in this EXACT format:
Operator (00:10-00:12): message text
Client (00:12-00:16): message text
Operator (00:16-00:17): message text

CRITICAL RULES:
- Plain text with line breaks only
- NO JSON, arrays, or dictionaries
- Each line: Speaker (MM:SS-MM:SS): text
- Transcribe ONLY what is actually spoken in the audio
- STOP when the audio ends - do not invent additional dialogue

ANTI-REPETITION RULES (MANDATORY):
1. Timestamps MUST be strictly monotonically increasing.
2. Never repeat the same phrase from the same speaker unless genuinely repeated.
3. The total transcription duration must not exceed the actual audio length.
4. Before writing each new line, verify content is distinct from recent lines.

ERROR HANDLING:
If you detect hallucination or cannot continue, abort with EXACTLY:
[[TRANSCRIPTION_FAILED: HALLUCINATION_DETECTED]]
If audio is unreadable:
[[TRANSCRIPTION_FAILED: AUDIO_UNREADABLE]]"""

            client = get_gemini_client()

            from backend.gemini_client import is_vertex_ai_mode
            config_kwargs = {
                'temperature': 0,
                'max_output_tokens': 32768,
                'thinking_config': {'thinking_budget': 0},
            }
            if is_vertex_ai_mode():
                config_kwargs['audio_timestamp'] = True

            response = await asyncio.to_thread(
                client.models.generate_content,
                model="gemini-2.5-flash",
                contents=[
                    prompt,
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type="audio/mp3"
                    )
                ],
                config=genai_types.GenerateContentConfig(**config_kwargs)
            )

            transcription = response.text.strip()

            # Check for failure markers
            if transcription.startswith("[[TRANSCRIPTION_FAILED:"):
                print(f"  ⚠️  Transcription aborted: {transcription}")
                return None, None

            # Check finish_reason - MAX_TOKENS means truncation
            try:
                finish_reason = response.candidates[0].finish_reason if response.candidates else None
                if finish_reason and str(finish_reason).endswith("MAX_TOKENS"):
                    print(f"  ⚠️  Transcription TRUNCATED at MAX_TOKENS — output too long")
            except Exception:
                pass

            # Get tokens from metadata (accurate!)
            usage = response.usage_metadata
            total_input_tokens = usage.prompt_token_count or 0
            total_output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (total_input_tokens + total_output_tokens)

            # Pricing with ×4 multiplier (gemini-2.5-pro)
            INPUT_PRICE = 1.25 * 4    # $5.00 per 1M input tokens
            OUTPUT_PRICE = 10.00 * 4  # $40.00 per 1M output tokens
            UZS_RATE = 12800      # 1 USD = 12,800 UZS

            total_cost_usd = ((total_input_tokens / 1_000_000) * INPUT_PRICE +
                              (total_output_tokens / 1_000_000) * OUTPUT_PRICE)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            # Format: "1209 (120 so'm)"
            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            print(f"  📊 Tokens: {total_tokens} (Input: {total_input_tokens}, Output: {total_output_tokens})")
            print(f"  💰 Cost: {total_cost_uzs} so'm (${total_cost_usd:.6f})")

            return transcription, token_count_str

        except Exception as e:
            print(f"❌ Transcription error: {e}")
            return None, None

    def _extract_duration_from_url(self, audio_url: str) -> int:
        """Extract audio duration (seconds) from AmoCRM URL"""
        try:
            import base64
            import json

            # URL format: https://.../BASE64_HASH=/rec.mp3
            if '_' in audio_url:
                base64_part = audio_url.split('/')[-2].split('_')[0]
            else:
                base64_part = audio_url.split('/')[-2].split('=')[0]

            decoded = base64.b64decode(base64_part + '==')
            data = json.loads(decoded)
            return data.get('d', 0)
        except:
            return 0

    async def process_new_call(self, call_data: Dict, call_num: int = 0, total_calls: int = 0, model: str = "gemini-2.5-flash") -> bool:
        """
        Process single new call:
        1. Check analysis rules (what analysis types to run)
        2. Download audio
        3. Transcribe + Extract columns + Quality assessment based on rules
        4. Save to database (transcription + column values + quality + token_count)
        5. Log usage for billing
        6. Sync to AmoCRM

        Args:
            call_data: Call data from AmoCRM
            call_num: Current call number (for logging)
            total_calls: Total calls to process (for progress)

        Returns:
            True if successful
        """
        call_id = call_data['entity_id']

        # Format created_at for logging
        created_at_timestamp = call_data.get('created_at', 0)
        from datetime import datetime
        created_at_str = datetime.fromtimestamp(created_at_timestamp).strftime('%Y-%m-%d %H:%M:%S') if created_at_timestamp else 'unknown'

        # MINIMAL TEST: Log EVERY call for visibility
        if call_num > 0:
            print(f"\n📊 Progress: {call_num}/{total_calls} calls")

        # Log every call in minimal test mode
        print(f"📞 [{call_id}] Processing: phone={call_data['phone']}, created={created_at_str}")

        # 1. Check analysis rules - determine what analysis to run
        rules_matcher = get_rules_matcher(self.user_id)
        analysis_config = await rules_matcher.match_call(call_data)

        if not analysis_config.should_analyze:
            print(f"  ⏭️  Skipping - no matching rules or all analysis disabled")
            return True  # Successfully skipped (not an error)

        # Log matched rules
        if analysis_config.matched_rules:
            print(f"  📋 Matched rules: {analysis_config.matched_rules}")
        print(f"  🎯 Analysis: trans={analysis_config.enable_transcription}, quality={analysis_config.enable_quality_assessment}, objections={analysis_config.enable_objection_analysis}")

        # 2. Download audio (ASYNC for parallel processing!)
        audio_path = await self.amocrm.download_audio(call_data['audio_url'])
        if not audio_path:
            if call_num % 20 == 0:  # Log errors occasionally
                print(f"  ❌ Failed to download audio for call {call_num}")
            return False

        # Initialize usage logger for billing
        usage_logger = get_usage_logger(self.user_id)

        try:
            transcription = ""
            column_values = {}
            token_count = None
            quality_assessment = None

            # 3. Run transcription + extraction based on rules
            if analysis_config.enable_transcription:
                # Get column count to show in logs
                async with get_async_db() as session:
                    result = await session.execute(
                        select(func.count(DynamicColumn.id)).where(
                            DynamicColumn.is_active == True,
                            DynamicColumn.user_id == self.user_id
                        )
                    )
                    column_count = result.scalar() or 0

                # Log what we're doing
                analysis_parts = ["transcription"]
                if analysis_config.enable_quality_assessment:
                    analysis_parts.append("quality")
                print(f"  🎤 Call {call_num}/{total_calls}: {' + '.join(analysis_parts)} + extracting {column_count} columns...")

                transcription, column_values, token_count, quality_assessment = await self.transcribe_and_extract_audio(
                    audio_path,
                    call_data['audio_url'],
                    model
                )

                if not transcription:
                    print(f"  ⚠️  No transcription, saving without it")
                    transcription = ""
                    token_count = None
                    column_values = {}
                    quality_assessment = None
            else:
                print(f"  ⏭️  Transcription disabled by rules")

            # 3. Save to database via async ORM
            audio_url_str = str(call_data['audio_url']) if call_data.get('audio_url') else None
            phone_str = str(call_data['phone']) if call_data.get('phone') else None
            created_at_timestamp = int(call_data['created_at']) if call_data.get('created_at') else None

            transcription_str = None
            if transcription:
                transcription_str = str(transcription) if not isinstance(transcription, str) else transcription

            responsible_user_id = call_data.get('responsible_user_id')
            operator_name = None
            if responsible_user_id:
                operator_names = await asyncio.to_thread(self.amocrm.fetch_operator_names)
                operator_name = operator_names.get(responsible_user_id, f"Operator {responsible_user_id}")

            call_direction = 'incoming' if call_data.get('type') == 'call_in' else 'outgoing'
            response_time = call_data.get('response_time')

            async with get_async_db() as session:
                # Look up operator_id by name (needed for training recommendations)
                operator_id = None
                if operator_name:
                    op_result = await session.execute(
                        select(Operator.id).where(
                            Operator.user_id == self.user_id,
                            Operator.name == operator_name,
                        )
                    )
                    op_row = op_result.first()
                    if op_row:
                        operator_id = op_row[0]

                new_call = Call(
                    amocrm_lead_id=str(call_data['entity_id']),
                    note_id=str(call_data['note_id']),
                    created_at=created_at_timestamp,
                    call_created_at=created_at_timestamp,
                    audio_url=audio_url_str,
                    transcription=transcription_str,
                    phone_number=phone_str,
                    responsible_user_id=int(responsible_user_id) if responsible_user_id else None,
                    operator_name=operator_name,
                    operator_id=operator_id,
                    token_count=token_count,
                    user_id=int(self.user_id),
                    call_direction=call_direction,
                    response_time=response_time,
                )
                session.add(new_call)
                await session.flush()
                call_id = new_call.id

                log.info(f"[user:{self.user_id}] Call saved: id={call_id}, phone={phone_str}, dir={call_direction}, dur={call_data.get('duration',0)}s")
                from backend.activity import log_activity
                await log_activity(self.user_id, "CALL_PROCESS", "activityLog.callProcessing", {
                    "call_id": call_id, "phone": phone_str, "duration": call_data.get('duration', 0)
                })
                print(f"  ✅ Saved to database: call_id={call_id}")

                # Save column values (if any)
                if column_values:
                    result = await session.execute(
                        select(DynamicColumn.id, DynamicColumn.column_name).where(
                            DynamicColumn.is_active == True,
                            DynamicColumn.user_id == self.user_id
                        )
                    )
                    column_id_map = {row[1]: row[0] for row in result.all()}

                    for col_name, col_result in column_values.items():
                        column_id = column_id_map.get(col_name)
                        if column_id:
                            val = DynamicColumnValue(
                                call_id=call_id,
                                column_id=column_id,
                                value=str(col_result.get('value')) if col_result.get('value') is not None else None,
                                confidence=col_result.get('confidence', 0.0)
                            )
                            session.add(val)

                    print(f"  ✅ Saved {len(column_values)} column values")

                # Update rule stats
                await rules_matcher.update_rule_stats(analysis_config.matched_rules, analyzed=True)

            # Session committed here — call_id is now visible to other sessions

            # Log transcription usage for billing
            if analysis_config.enable_transcription and transcription_str and call_id:
                duration = call_data.get('duration', 0)
                usage_logger.log_transcription(call_id, duration, call_data.get('audio_url'), token_count)

            # Save quality assessment AFTER commit (needs call_id visible)
            if analysis_config.enable_quality_assessment and quality_assessment and call_id:
                try:
                    from backend.quality_assessment import get_quality_service
                    quality_service = get_quality_service()
                    quality_service.save_assessment(call_id, quality_assessment)
                    opening_score = quality_assessment.get("opening", {}).get("score", 0)
                    discovery_score = quality_assessment.get("discovery", {}).get("score", 0)
                    presentation_score = quality_assessment.get("presentation", {}).get("score", 0)
                    objection_score = quality_assessment.get("objection", {}).get("score", 0)
                    closing_score = quality_assessment.get("closing", {}).get("score", 0)
                    total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score
                    print(f"  ✅ Saved quality assessment (score: {total_score}/100)")
                    usage_logger.log_quality_assessment(call_id, total_score)
                    from backend.activity import log_activity
                    await log_activity(self.user_id, "QUALITY", "activityLog.qualityDone", {"call_id": call_id, "score": total_score})
                except Exception as e:
                    print(f"  ⚠️  Failed to save quality assessment: {e}")

            # 4. Analyze for objections AFTER commit (needs separate session)
            if analysis_config.enable_objection_analysis and transcription_str and call_id:
                try:
                    from backend.objection_analyzer import get_objection_analyzer
                    analyzer = get_objection_analyzer()
                    if analyzer.is_available():
                        objection_count = await analyzer.analyze_call(
                            user_id=self.user_id,
                            call_id=call_id,
                            transcription=transcription_str,
                            operator_name=operator_name
                        )
                        if objection_count > 0:
                            print(f"  ✅ Found {objection_count} objections")
                            from backend.activity import log_activity
                            await log_activity(self.user_id, "OBJECTION", "activityLog.objectionFound", {"call_id": call_id, "count": objection_count})

                        usage_logger.log_objection_analysis(call_id, objection_count)
                except Exception as e:
                    print(f"  ⚠️  Objection analysis failed: {e}")
            elif not analysis_config.enable_objection_analysis:
                print(f"  ⏭️  Objection analysis disabled by rules")

            # 5. Sync to AmoCRM
            if transcription and column_values:
                await self.sync_to_amocrm(call_id) # type: ignore

            print(f"  ✅ [{call_data['entity_id']}] Call processing completed successfully!")
            return True

        finally:
            # Cleanup temp file
            if audio_path and os.path.exists(audio_path):
                os.unlink(audio_path)

    async def auto_analyze_call(self, call_id: int, transcription: str, initial_token_count: Optional[str] = None):
        """
        Auto-analyze call for all active dynamic columns
        Uses BATCH processing for optimization (70% token savings!)

        Args:
            call_id: Call ID
            transcription: Call transcription
            initial_token_count: Token count from transcription step (e.g., "993 (71 so'm)")
        """
        import json
        import re

        async with get_async_db() as session:
            # Get user_id from call
            result = await session.execute(
                select(Call.user_id).where(Call.id == call_id)
            )
            call_row = result.first()
            if not call_row:
                print(f"  ⚠️  Call {call_id} not found")
                return
            user_id = call_row[0]

            # Get all active columns for this user
            result = await session.execute(
                select(DynamicColumn).where(
                    DynamicColumn.is_active == True,
                    DynamicColumn.user_id == user_id
                )
            )
            columns = result.scalars().all()

            if not columns:
                print(f"  ℹ️  No active columns to analyze")
                return

            print(f"  🔍 Auto-analyzing for {len(columns)} active columns (BATCH mode)...")

            columns_for_batch = []
            column_id_map = {}

            for col in columns:
                list_options = col.list_options  # JSONB — already parsed
                columns_for_batch.append({
                    'column_id': col.id,
                    'column_name': col.column_name,
                    'description': col.description,
                    'data_type': col.data_type,
                    'list_options': list_options
                })
                column_id_map[col.column_name] = col.id

            try:
                batch_results, extraction_stats = self.ai_service.extract_all_dynamic_fields(
                    transcription,
                    columns_for_batch,
                    user_id
                )

                if batch_results:
                    for column_name, col_result in batch_results.items():
                        column_id = column_id_map.get(column_name)
                        if column_id:
                            val = DynamicColumnValue(
                                call_id=call_id,
                                column_id=column_id,
                                value=str(col_result.get('value')) if col_result.get('value') is not None else None,
                                confidence=col_result.get('confidence', 0.0)
                            )
                            session.add(val)

                    await session.flush()
                    print(f"  ✅ Batch analyzed {len(batch_results)} columns successfully")

                    if initial_token_count and extraction_stats:
                        updated_token_count = self._calculate_total_tokens(
                            initial_token_count,
                            extraction_stats
                        )
                        await session.execute(
                            sa_update(Call).where(Call.id == call_id)
                            .values(token_count=updated_token_count)
                        )
                        print(f"  📊 Updated total tokens: {updated_token_count}")

                else:
                    print(f"  ⚠️  Batch extraction failed, falling back to individual...")
                    await self._auto_analyze_individual_orm(call_id, transcription, columns, column_id_map, session)

            except Exception as e:
                print(f"  ⚠️  Batch extraction error: {e}, falling back to individual...")
                await self._auto_analyze_individual_orm(call_id, transcription, columns, column_id_map, session)

            # NOTE: Quality assessment removed - now included in batch extraction (quality columns)
            # Quality scores are extracted as regular columns during batch processing

            # IMPORTANT: Sync to AmoCRM immediately after analysis
            await self.sync_to_amocrm(call_id)

    def _calculate_total_tokens(self, initial_token_count: str, extraction_stats: Dict[str, int]) -> str:
        """
        Calculate total tokens combining transcription and extraction

        Args:
            initial_token_count: "993 (71 so'm)"
            extraction_stats: {"input_tokens": 1200, "output_tokens": 80, "total_tokens": 1280}

        Returns:
            Updated token_count string: "2273 (180 so'm)"
        """
        import re

        # Parse initial token count
        match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', initial_token_count)
        if not match:
            return initial_token_count

        initial_tokens = int(match.group(1))
        initial_cost_uzs = int(match.group(2))

        # Add extraction tokens
        extraction_tokens = extraction_stats.get('total_tokens', 0)
        extraction_input = extraction_stats.get('input_tokens', 0)
        extraction_output = extraction_stats.get('output_tokens', 0)

        # Calculate extraction cost with ×4 multiplier (gemini-2.5-flash)
        INPUT_PRICE = 0.075 * 4   # $0.30 per 1M (Flash pricing)
        OUTPUT_PRICE = 0.30 * 4   # $1.20 per 1M (Flash pricing)
        UZS_RATE = 12800

        extraction_cost_usd = ((extraction_input / 1_000_000) * INPUT_PRICE +
                              (extraction_output / 1_000_000) * OUTPUT_PRICE)
        extraction_cost_uzs = int(extraction_cost_usd * UZS_RATE)

        # Total
        total_tokens = initial_tokens + extraction_tokens
        total_cost_uzs = initial_cost_uzs + extraction_cost_uzs

        return f"{total_tokens} ({total_cost_uzs} so'm)"

    async def _auto_analyze_individual(self, call_id: int, transcription: str, columns, cursor):
        """
        Fallback: Individual extraction for each column
        Used only if batch processing fails
        """
        import json

        print(f"  🔄 Individual analysis mode (fallback)...")

        for column in columns:
            col_dict = dict(column)

            list_options = None
            if col_dict.get('list_options'):
                list_options = json.loads(col_dict['list_options'])

            # Extract value (old method)
            result = self.ai_service.extract_dynamic_field(
                transcription,
                col_dict['description'],
                col_dict['data_type'],
                list_options
            )

            # Save value
            cursor.execute("""
                INSERT OR REPLACE INTO dynamic_column_values
                (call_id, column_id, value, confidence)
                VALUES (?, ?, ?, ?)
            """, (
                call_id,
                col_dict['id'],
                str(result.get('value')) if result.get('value') is not None else None,
                result.get('confidence', 0.0)
            ))

        print(f"  ✅ Individual analyzed {len(columns)} columns")

    async def sync_to_amocrm(self, call_id: int):
        """
        Sync analyzed values to AmoCRM custom fields
        """
        import json
        from backend.amocrm_sync import get_amocrm_sync

        async with get_async_db() as session:
            # Get call's lead_id
            result = await session.execute(
                select(Call.amocrm_lead_id).where(Call.id == call_id)
            )
            row = result.first()

            if not row or not row[0]:
                print(f"  ⚠️  No lead_id for call {call_id}, skipping AmoCRM sync")
                return

            lead_id = row[0]

            if lead_id == "0" or lead_id == 0:
                print(f"  ⚠️  Call {call_id} not attached to lead (entity_id=0), skipping AmoCRM sync")
                return

            # Get all analyzed values with data_type via JOIN
            result = await session.execute(
                select(
                    DynamicColumn.amocrm_field_id,
                    DynamicColumnValue.value,
                    DynamicColumn.data_type
                )
                .join(DynamicColumn, DynamicColumnValue.column_id == DynamicColumn.id)
                .where(
                    DynamicColumnValue.call_id == call_id,
                    DynamicColumn.amocrm_field_id.isnot(None),
                    DynamicColumnValue.value.isnot(None)
                )
            )
            values = result.all()

            if not values:
                print(f"  ℹ️  No values to sync for call {call_id}")
                return

            # Map our data_type to AmoCRM field_type
            type_mapping = {
                "text": "text",
                "number": "numeric",
                "boolean": "checkbox",
                "list": "select",
                "date": "date"
            }

            # Build field_values for AmoCRM with field_type
            field_values = []
            for field_id, value, data_type in values:
                field_values.append({
                    "field_id": field_id,
                    "value": value,
                    "field_type": type_mapping.get(data_type, "text")
                })

            # Send to AmoCRM using user's token (run in thread for async parallel)
            print(f"  🔄 Syncing {len(field_values)} fields to AmoCRM lead {lead_id}...")
            amocrm_sync = get_amocrm_sync(user_id=self.user_id)

            # Run sync operation in thread to avoid blocking other parallel calls
            # Rate limiter inside will ensure we don't exceed 45 req/min
            success = await asyncio.to_thread(
                amocrm_sync.update_lead_fields, lead_id, field_values
            )

            if success:
                print(f"  ✅ Synced to AmoCRM lead {lead_id}")
            else:
                print(f"  ❌ Failed to sync to AmoCRM lead {lead_id}")

    async def retry_failed_transcriptions(self):
        """
        Retry transcription for calls that have audio_url but no transcription
        """
        # Find calls with audio but no transcription via async ORM
        async with get_async_db() as session:
            result = await session.execute(
                select(Call.id, Call.audio_url, Call.phone_number)
                .where(
                    Call.audio_url.isnot(None),
                    Call.audio_url != '',
                    (Call.transcription.is_(None)) | (Call.transcription == ''),
                    Call.source_type == 'call'
                )
                .limit(10)
            )
            failed_calls = result.all()

        if not failed_calls:
            return 0

        print(f"\n🔄 Found {len(failed_calls)} calls with missing transcriptions, retrying...")

        retry_count = 0
        for call in failed_calls:
            call_id = call[0]
            audio_url = call[1]
            phone = call[2]

            print(f"\n  📞 Retrying call_id={call_id}, phone={phone}")

            print(f"    📥 Downloading audio...")
            audio_path = await self.amocrm.download_audio(audio_url)
            if not audio_path:
                print(f"    ❌ Failed to download audio")
                continue

            try:
                print(f"    🎤 Transcribing + extracting columns + quality...")
                transcription, column_values, token_count, quality_assessment = await self.transcribe_and_extract_audio(
                    audio_path,
                    audio_url
                )

                if transcription:
                    async with get_async_db() as session:
                        # Update call with transcription
                        await session.execute(
                            sa_update(Call).where(Call.id == call_id)
                            .values(transcription=transcription, token_count=token_count)
                        )
                        print(f"    ✅ Transcription saved")

                        # Save column values
                        if column_values:
                            col_result = await session.execute(
                                select(DynamicColumn.id, DynamicColumn.column_name).where(
                                    DynamicColumn.is_active == True,
                                    DynamicColumn.user_id == self.user_id
                                )
                            )
                            column_id_map = {row[1]: row[0] for row in col_result.all()}

                            for col_name, col_res in column_values.items():
                                column_id = column_id_map.get(col_name)
                                if column_id:
                                    val = DynamicColumnValue(
                                        call_id=call_id,
                                        column_id=column_id,
                                        value=str(col_res.get('value')) if col_res.get('value') is not None else None,
                                        confidence=col_res.get('confidence', 0.0)
                                    )
                                    session.add(val)
                            print(f"    ✅ Saved {len(column_values)} column values")

                    # Save quality assessment
                    if quality_assessment:
                        try:
                            from backend.quality_assessment import get_quality_service
                            quality_service = get_quality_service()
                            quality_service.save_assessment(call_id, quality_assessment)
                            opening_score = quality_assessment.get("opening", {}).get("score", 0)
                            discovery_score = quality_assessment.get("discovery", {}).get("score", 0)
                            presentation_score = quality_assessment.get("presentation", {}).get("score", 0)
                            objection_score = quality_assessment.get("objection", {}).get("score", 0)
                            closing_score = quality_assessment.get("closing", {}).get("score", 0)
                            total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score
                            print(f"    ✅ Saved quality assessment (score: {total_score}/100)")
                        except Exception as e:
                            print(f"    ⚠️  Failed to save quality: {e}")

                    # Analyze for objections
                    if transcription:
                        try:
                            from backend.objection_analyzer import get_objection_analyzer
                            analyzer = get_objection_analyzer()
                            if analyzer.is_available():
                                async with get_async_db() as session:
                                    op_result = await session.execute(
                                        select(Call.operator_name).where(Call.id == call_id)
                                    )
                                    op_row = op_result.first()
                                op_name = op_row[0] if op_row else None

                                obj_count = await analyzer.analyze_call(
                                    user_id=self.user_id,
                                    call_id=call_id,
                                    transcription=transcription,
                                    operator_name=op_name
                                )
                                if obj_count > 0:
                                    print(f"    ✅ Found {obj_count} objections")
                        except Exception as e:
                            print(f"    ⚠️  Objection analysis failed: {e}")

                    if column_values:
                        await self.sync_to_amocrm(call_id)

                    retry_count += 1
                else:
                    print(f"    ⚠️  Transcription failed")

            finally:
                if audio_path and os.path.exists(audio_path):
                    os.unlink(audio_path)

        return retry_count

    async def check_and_process(self):
        """
        Check AmoCRM for new calls and process them
        """
        # Check if auto-analysis is disabled
        disable_auto_analysis = os.getenv("DISABLE_AUTO_ANALYSIS", "false").lower() == "true"
        if disable_auto_analysis:
            print(f"\n⏸️  Auto-analysis DISABLED (DISABLE_AUTO_ANALYSIS=true)")
            return

        await self._ensure_init()

        current_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"\n{'='*60}")
        print(f"🔄 [{current_time}] Checking for new calls...")
        print(f"{'='*60}")

        # 1. Retry failed transcriptions first - DISABLED TO PRIORITIZE NEW CALLS
        # retried = await self.retry_failed_transcriptions()
        # if retried > 0:
        #     print(f"✅ Retried and fixed {retried} calls with missing transcriptions")

        # 2. Fetch notes (run in thread to avoid blocking event loop)
        from backend.activity import log_activity
        await log_activity(self.user_id, "SYNC_START", "activityLog.syncStarted", {})
        print("📡 Fetching notes from AmoCRM...")
        notes = await asyncio.to_thread(self.amocrm.fetch_call_notes, 250, 30)
        print(f"✅ Fetched {len(notes)} total notes from AmoCRM")

        # 3. Filter new calls (1 day back for 15-min updates - unique check prevents duplicates)
        new_calls = await self.amocrm.filter_new_calls(notes, days_back=1)
        await log_activity(self.user_id, "CALL_FETCH", "activityLog.callsFetched", {"count": len(new_calls)})
        print(f"📋 Found {len(new_calls)} new calls to process")

        if not new_calls:
            print(f"📭 No new calls")
            return

        # 4. Process ALL calls in TRUE PARALLEL (NO BATCHING!)
        processed = 0

        # TRUE PARALLEL PROCESSING with concurrency limit
        # MINIMAL TEST MODE: For testing output visibility
        # Production: 50-100 concurrent
        MAX_CONCURRENT = 2  # Process 2 calls at the same time (MINIMAL TEST)

        if len(new_calls) > 0:
            print(f"⚡ Processing {len(new_calls)} calls with {MAX_CONCURRENT} concurrent limit...")

        # Create semaphore to limit concurrency
        semaphore = asyncio.Semaphore(MAX_CONCURRENT)

        async def process_with_semaphore(call_data, call_num):
            """Process single call with semaphore"""
            async with semaphore:
                try:
                    # All cycles use gemini-2.5-flash (cost-effective, sufficient quality with new prompt)
                    result = await self.process_new_call(call_data, call_num, len(new_calls), model="gemini-2.5-flash")
                    return result
                except Exception as e:
                    print(f"  ⚠️  Call {call_num} error: {e}")
                    return e

        # Execute ALL calls in parallel with semaphore limit
        results = await asyncio.gather(
            *[process_with_semaphore(call_data, i+1) for i, call_data in enumerate(new_calls)],
            return_exceptions=True
        )

        # Count successes
        for result in results:
            if result is True:
                processed += 1
            elif isinstance(result, Exception):
                pass  # Already logged in process_with_semaphore

        self.total_processed += processed
        print(f"\n{'='*60}")
        print(f"✅ Processed {processed}/{len(new_calls)} new calls")
        print(f"📊 Total processed in this session: {self.total_processed}")
        print(f"{'='*60}")

    async def fetch_last_week_calls(self, days_back: int = 30):
        """
        Fetch and process recent calls for new user
        Called once during registration
        days_back: how many days to fetch (default 30 for first sync)
        """
        # Check if auto-analysis is disabled
        disable_auto_analysis = os.getenv("DISABLE_AUTO_ANALYSIS", "false").lower() == "true"
        if disable_auto_analysis:
            print(f"\n⏸️  Initial sync SKIPPED (DISABLE_AUTO_ANALYSIS=true)")
            return

        await self._ensure_init()

        # ONLY allow initial sync for specific accounts
        async with get_async_db() as session:
            result = await session.execute(
                select(User.username).where(User.id == self.user_id)
            )
            user = result.first()

        # Skip disallowed usernames for initial sync (from .env)
        disallowed = os.getenv("DISALLOWED_USERNAMES", "").split(",")
        disallowed = [u.strip() for u in disallowed if u.strip()]

        if user and user[0] in disallowed:
            print(f"\n⏭️  Initial sync SKIPPED for '{user[0]}' (in DISALLOWED_USERNAMES)")
            return

        print(f"\n{'='*60}")
        print(f"📞 Fetching last week's calls for user {self.user_id}")
        print(f"{'='*60}\n")

        try:
            # Fetch more calls for initial sync (last week) with pagination
            print("📡 Fetching notes from AmoCRM (may take a moment for large accounts)...")
            notes = await asyncio.to_thread(self.amocrm.fetch_call_notes, 250, 100)
            log.info(f"[user:{self.user_id}] Initial sync: fetched {len(notes)} notes from AmoCRM")
            print(f"✅ Fetched {len(notes)} total notes from AmoCRM")

            from datetime import timedelta
            new_calls = await self.amocrm.filter_new_calls(notes, days_back=days_back)

            log.info(f"[user:{self.user_id}] Initial sync: {len(new_calls)} valid calls to process (days_back={days_back})")
            print(f"📋 Found {len(new_calls)} new calls from last {days_back} days")

            if not new_calls:
                log.info(f"[user:{self.user_id}] Initial sync: no calls to process")
                print("📭 No calls to process from last week")
                return

            # Process ALL calls in TRUE PARALLEL (NO BATCHING!)
            processed = 0
            calls_to_process = new_calls

            # TRUE PARALLEL with concurrency limit
            # Production: 50 concurrent for optimal performance
            MAX_CONCURRENT = 3  # Process 3 calls at the same time (leave DB pool headroom for user-facing API)

            # Get column count for display
            async with get_async_db() as session:
                result = await session.execute(
                    select(func.count(DynamicColumn.id)).where(
                        DynamicColumn.is_active == True,
                        DynamicColumn.user_id == self.user_id
                    )
                )
                column_count = result.scalar() or 0

            print(f"\n{'='*70}")
            print(f"📊 INITIAL WEEK PROCESSING - PRODUCTION MODE")
            print(f"{'='*70}")
            print(f"Calls to process: {len(calls_to_process)}")
            print(f"Active dynamic columns: {column_count}")
            print(f"Max concurrent: {MAX_CONCURRENT} calls at once")
            print(f"AI optimization: 1 request per call (transcription + {column_count} columns + quality)")
            print(f"Estimated time: ~{len(calls_to_process)//MAX_CONCURRENT + 1} minutes")
            print(f"{'='*70}\n")

            # Create semaphore
            semaphore = asyncio.Semaphore(MAX_CONCURRENT)
            errors = 0

            async def process_with_semaphore(call_data, call_num):
                """Process single call with semaphore"""
                async with semaphore:
                    try:
                        # Initial sync uses gemini-2.5-flash (faster, cheaper for bulk processing)
                        result = await self.process_new_call(call_data, call_num, len(calls_to_process), model="gemini-2.5-flash")
                        return result
                    except Exception as e:
                        print(f"  ⚠️  Call {call_num} error: {e}")
                        return e

            # Execute ALL calls in parallel
            results = await asyncio.gather(
                *[process_with_semaphore(call_data, i+1) for i, call_data in enumerate(calls_to_process)],
                return_exceptions=True
            )

            # Count results
            for result in results:
                if result is True:
                    processed += 1
                elif isinstance(result, Exception):
                    errors += 1

            print(f"\n{'='*70}")
            print(f"✅ INITIAL WEEK PROCESSING COMPLETE")
            print(f"{'='*70}")
            print(f"Total processed: {processed}/{len(calls_to_process)} successful")
            if errors > 0:
                print(f"Errors: {errors}")
            print(f"Parallel mode: {MAX_CONCURRENT} calls at once")
            print(f"Each request: transcription + {column_count} columns + quality assessment")
            print(f"{'='*70}\n")

        except Exception as e:
            log.error(f"[user:{self.user_id}] Initial sync error: {e}", exc_info=True)
            print(f"❌ Error in initial sync: {e}")
            import traceback
            traceback.print_exc()

    async def run_forever(self):
        """
        Main loop - check every 15 minutes
        """
        self.running = True

        print(f"\n{'='*60}")
        print(f"🤖 CALL UPDATER STARTED")
        print(f"⏰ Checking every {UPDATE_INTERVAL//60} minutes")
        print(f"🌐 AmoCRM: {self.amocrm.domain}.amocrm.ru")
        print(f"{'='*60}\n")

        while self.running:
            try:
                await self.check_and_process()
            except Exception as e:
                print(f"❌ Error in update cycle: {e}")
                import traceback
                traceback.print_exc()

            # Wait before next check
            if self.running:
                next_check = (datetime.now().timestamp() + UPDATE_INTERVAL)
                next_check_time = datetime.fromtimestamp(next_check).strftime("%H:%M:%S")
                print(f"\n⏰ Next check at: {next_check_time}")
                print(f"💤 Sleeping for {UPDATE_INTERVAL//60} minutes...\n")

                await asyncio.sleep(UPDATE_INTERVAL)

    def stop(self):
        """Stop the updater"""
        self.running = False
        print("\n🛑 Call updater stopping...")


async def run_multi_user_updater():
    """
    Multi-user call updater - runs forever, checking all users every 15 minutes
    This is the main background task for call updates
    """
    # Check if auto-analysis is disabled
    disable_auto_analysis = os.getenv("DISABLE_AUTO_ANALYSIS", "false").lower() == "true"

    print(f"\n{'='*60}")
    print(f"🤖 MULTI-USER CALL UPDATER STARTED")
    print(f"⏰ Checking all users every {UPDATE_INTERVAL//60} minutes")
    if disable_auto_analysis:
        print(f"⏸️  STATUS: DISABLED (DISABLE_AUTO_ANALYSIS=true)")
    else:
        print(f"✅ STATUS: ACTIVE")
    print(f"{'='*60}\n")

    running = True

    while running:
        try:
            # Re-check env each cycle (allows runtime toggle)
            disable_auto_analysis = os.getenv("DISABLE_AUTO_ANALYSIS", "false").lower() == "true"
            if disable_auto_analysis:
                print(f"⏸️  Auto-analysis DISABLED, skipping...")
                await asyncio.sleep(UPDATE_INTERVAL)
                continue
            # Get all active users (include token for demo check)
            async with get_async_db() as session:
                result = await session.execute(
                    select(User.id, User.username, User.amocrm_token)
                    .where(User.is_active == True)
                )
                users = result.all()

            if not users:
                print("⚠️  No active users found")
            else:
                print(f"\n{'='*80}")
                print(f"📋 Processing {len(users)} active users - {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
                print(f"{'='*80}\n")

                # Process each user
                for user in users:
                    user_id = user[0]
                    username = user[1]
                    amocrm_token = user[2]

                    # Skip disallowed usernames (from .env)
                    disallowed = os.getenv("DISALLOWED_USERNAMES", "").split(",")
                    disallowed = [u.strip() for u in disallowed if u.strip()]
                    if username in disallowed:
                        print(f"⏭️  Skipping auto-update for '{username}' (in DISALLOWED_USERNAMES)")
                        continue

                    # Check if user is demo mode - skip AmoCRM sync
                    if amocrm_token == 'DEMO_MODE':
                        print(f"🎭 Skipping demo user '{username}' (ID: {user_id}) - no AmoCRM sync needed")
                        continue

                    try:
                        print(f"\n{'='*60}")
                        print(f"👤 Checking calls for: {username} (ID: {user_id})")
                        print(f"{'='*60}\n")

                        updater = CallUpdater(user_id=user_id)
                        await updater.check_and_process()

                    except Exception as e:
                        print(f"❌ Error processing user {username}: {e}")
                        import traceback
                        traceback.print_exc()
                        # Continue with next user

                print(f"\n{'='*80}")
                print(f"✅ Completed checking all users")
                print(f"{'='*80}\n")

        except Exception as e:
            print(f"❌ Error in multi-user update cycle: {e}")
            import traceback
            traceback.print_exc()

        # Wait before next check
        if running:
            next_check = (datetime.now().timestamp() + UPDATE_INTERVAL)
            next_check_time = datetime.fromtimestamp(next_check).strftime("%H:%M:%S")
            print(f"\n⏰ Next check at: {next_check_time}")
            print(f"💤 Sleeping for {UPDATE_INTERVAL//60} minutes...\n")

            await asyncio.sleep(UPDATE_INTERVAL)



if __name__ == "__main__":
    # Run multi-user updater
    asyncio.run(run_multi_user_updater())
