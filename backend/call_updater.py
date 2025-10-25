#!/usr/bin/env python3
"""
Call Updater - AmoCRM integration
Har 15 daqiqada yangi qo'ng'iroqlarni tekshiradi va avtomatik analiz qiladi
"""

import os
import time
import asyncio
import requests
import tempfile
from datetime import datetime
from typing import List, Dict, Any, Optional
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

    def fetch_call_notes(self, limit: int = 100) -> List[Dict[str, Any]]:
        """
        Fetch recent call notes from AmoCRM

        Returns:
            List of call notes
        """
        url = f"{self.base_url}/leads/notes"
        params = {
            "order[updated_at]": "desc",
            "limit": limit
        }

        try:
            response = requests.get(url, headers=self.headers, params=params, timeout=30)

            if response.status_code == 200:
                data = response.json()
                notes = data.get("_embedded", {}).get("notes", [])
                return notes
            else:
                print(f"❌ AmoCRM API Error: {response.status_code}")
                return []

        except Exception as e:
            print(f"❌ Error fetching notes: {e}")
            return []

    def filter_new_calls(self, notes: List[Dict]) -> List[Dict]:
        """
        Filter new calls:
        - call_in or call_out
        - duration > 12s
        - has audio link
        - entity_id > 0
        - created in last 24 hours (prevent reprocessing old calls)
        - not yet in database
        """
        import time

        valid_calls = []

        # Only process calls from last 24 hours to prevent old call reprocessing
        cutoff_timestamp = int(time.time()) - (24 * 60 * 60)

        with get_db() as conn:
            cursor = conn.cursor()

            for note in notes:
                # Check if it's a call note
                if note.get("note_type") not in ["call_in", "call_out"]:
                    continue

                # Check if call is recent (last 24 hours) - prevent old calls
                created_at = note.get("created_at")
                if not created_at or created_at < cutoff_timestamp:
                    continue  # Skip old calls or calls without timestamp

                # Check duration
                duration = note.get("params", {}).get("duration", 0)
                if duration <= 12:
                    continue

                # Check audio link
                audio_link = note.get("params", {}).get("link")
                if not audio_link:
                    continue

                # Check entity_id
                entity_id = note.get("entity_id", 0)
                if entity_id == 0:
                    continue

                # Check if already in database for THIS user
                cursor.execute(
                    "SELECT id FROM calls WHERE amocrm_lead_id = ? AND user_id = ?",
                    (str(entity_id), self.user_id)
                )
                if cursor.fetchone():
                    continue  # Already processed for this user

                # Valid new call
                valid_calls.append({
                    "note_id": note["id"],
                    "entity_id": entity_id,
                    "duration": duration,
                    "audio_url": audio_link,
                    "phone": note["params"].get("phone", ""),
                    "type": note["note_type"],
                    "created_at": note.get("created_at"),
                    "responsible_user_id": note.get("responsible_user_id"),
                })

        return valid_calls

    def download_audio(self, url: str, max_retries: int = 3) -> Optional[str]:
        """
        Download audio file temporarily with retry logic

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
                    time.sleep(wait_time)

                response = requests.get(url, stream=True, timeout=60)  # Increased timeout to 60s

                if response.status_code == 200:
                    temp_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
                    for chunk in response.iter_content(chunk_size=8192):
                        temp_file.write(chunk)
                    temp_file.close()

                    if attempt > 0:
                        print(f"    ✅ Download succeeded on retry {attempt}")

                    return temp_file.name

                elif response.status_code in [502, 503, 504]:
                    # Gateway errors - retry
                    print(f"    ⚠️  Server error {response.status_code} (attempt {attempt + 1}/{max_retries})")
                    if attempt == max_retries - 1:
                        print(f"    ❌ Failed after {max_retries} attempts: {response.status_code}")
                        return None
                    continue

                else:
                    # Other errors - don't retry
                    print(f"❌ Failed to download audio: {response.status_code}")
                    return None

            except requests.exceptions.Timeout:
                print(f"    ⏱️  Timeout (attempt {attempt + 1}/{max_retries})")
                if attempt == max_retries - 1:
                    print(f"    ❌ Failed after {max_retries} timeout attempts")
                    return None
                continue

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

    async def transcribe_and_extract_audio(
        self,
        audio_path: str,
        audio_url: str
    ) -> tuple[Optional[str], Optional[Dict[str, Any]], Optional[str]]:
        """
        COMBINED: Transcribe audio AND extract columns in ONE request (TOKEN EFFICIENT!)

        Args:
            audio_path: Path to audio file
            audio_url: Audio URL for duration extraction

        Returns:
            Tuple of (transcription, column_values, token_count) or (None, None, None)
            - transcription: str
            - column_values: Dict[column_name -> {value, confidence}]
            - token_count: str format "1209 (120 so'm)"
        """
        if not self.ai_service.is_available():
            print("⚠️  AI service not available, skipping transcription")
            return None, None, None

        try:
            import base64
            import json

            # Read audio file
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            # Check file size (20MB limit for inline audio)
            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                print(f"⚠️  Audio file too large ({file_size_mb:.2f} MB), skipping")
                return None, None, None

            # Extract audio duration for token estimation
            audio_duration = self._extract_duration_from_url(audio_url)
            audio_duration_minutes = audio_duration / 60 if audio_duration > 0 else 0
            audio_input_tokens = int(audio_duration_minutes * 150)

            # Get active columns (DYNAMIC from database!)
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT column_name, description, data_type, list_options, summary_en, summary_ru, summary_uz
                    FROM dynamic_columns
                    WHERE is_active = 1 AND user_id = ?
                """, (self.user_id,))
                columns_data = cursor.fetchall()

            # Build field list with STRICT format instructions per data type
            field_list = []
            for row in columns_data:
                col_name, description, data_type, list_options, summary_en, summary_ru, summary_uz = row

                # Use English summary if available, else use first 50 chars of description
                if summary_en:
                    field_desc = summary_en
                else:
                    field_desc = description[:50] if description else col_name

                # Add STRICT format instruction based on data type
                if data_type == 'boolean':
                    # STANDARD: Always use Да/Нет, ignore list_options
                    format_hint = " (СТРОГО: Да или Нет)"
                elif data_type == 'number':
                    format_hint = " (ТОЛЬКО ЧИСЛО)"
                elif data_type == 'list' and list_options:
                    options = list_options.strip()
                    format_hint = f" (ВЫБЕРИ ОДНО: {options})"
                else:
                    format_hint = ""

                field_list.append(f"{field_desc}{format_hint}")

            # PROMPT with clear extraction instructions and STRICT format for transcription
            combined_prompt = f"""Проанализируй аудио разговор и выполни 2 задачи:

ЗАДАЧА 1 - Транскрипция:
Транскрибируй разговор СТРОГО в этом формате (обычный текст, НЕ JSON/массив):
Оператор (00:10-00:12): текст сообщения
Клиент (00:12-00:16): текст сообщения
Оператор (00:16-00:17): текст сообщения

ВАЖНО для транскрипции:
- ТОЛЬКО обычный текст с новыми строками
- НЕ используй JSON, массивы или словари
- Каждая строка: Спикер (время): текст
- Пример правильного формата:
  Оператор (00:10-00:12): Ассалому алайкум
  Клиент (00:13-00:15): Алайкум ассалом

ЗАДАЧА 2 - Извлечение данных:
Из содержания разговора определи значения полей:
{chr(10).join([f"{i+1}. {f}" for i, f in enumerate(field_list)])}

ВАЖНО для данных:
- Анализируй ВЕСЬ разговор внимательно
- Для каждого поля ищи информацию в разговоре
- Если информации нет - пиши "-"
- Строго следуй указанным форматам (СТРОГО, ТОЛЬКО, ВЫБЕРИ ОДНО)

Ответ в JSON:
{{"trans":"полная транскрипция в plaintext формате","{ '","'.join([row[0] for row in columns_data]) }":"значение"}}"""

            model = genai.GenerativeModel("gemini-2.5-pro")

            # Count prompt tokens
            prompt_tokens = model.count_tokens(combined_prompt).total_tokens

            # Use inline audio with STRICT JSON mode
            response = model.generate_content([
                combined_prompt,
                {
                    "mime_type": "audio/mp3",
                    "data": base64.b64encode(audio_data).decode('utf-8')
                }
            ],
            generation_config={
                "temperature": 0,
                "response_mime_type": "application/json",  # Force JSON format
            })

            response_text = response.text.strip()

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            try:
                parsed = json.loads(response_text)
                # Support both "trans" (new short) and "transcription" (old)
                transcription = parsed.get('trans') or parsed.get('transcription', '')

                # Columns are at root level now (not nested)
                columns_json = {k: v for k, v in parsed.items() if k not in ['trans', 'transcription']}
            except json.JSONDecodeError as e:
                print(f"❌ JSON parse error: {e}")
                print(f"   Response: {response_text[:200]}")
                return None, None, None

            # Count output tokens
            output_tokens = model.count_tokens(response_text).total_tokens

            # Calculate tokens and cost
            total_input_tokens = audio_input_tokens + prompt_tokens
            total_output_tokens = output_tokens
            total_tokens = total_input_tokens + total_output_tokens

            INPUT_PRICE = 1.25
            OUTPUT_PRICE = 10.00
            UZS_RATE = 12500

            total_cost_usd = ((total_input_tokens / 1_000_000) * INPUT_PRICE +
                              (total_output_tokens / 1_000_000) * OUTPUT_PRICE)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            print(f"  📊 Tokens: {total_tokens} (Input: {total_input_tokens}, Output: {total_output_tokens})")
            print(f"  💰 Cost: {total_cost_uzs} so'm (${total_cost_usd:.6f})")

            # Parse column values (DYNAMIC - works with any columns!)
            column_values = {}
            for col_name, raw_value in columns_json.items():
                # Find column info from database query
                col_info = None
                for row in columns_data:
                    if row[0] == col_name:  # column_name
                        col_info = {
                            'data_type': row[2],  # data_type
                            'list_options': json.loads(row[3]) if row[3] else None  # list_options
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

            return transcription, column_values, token_count_str

        except Exception as e:
            print(f"❌ Combined transcription+extraction error: {e}")
            import traceback
            traceback.print_exc()
            return None, None, None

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

            prompt = """Транскрибируйте этот телефонный разговор СТРОГО в следующем формате:
Оператор (00:10-00:12): текст сообщения
Клиент (00:12-00:16): текст сообщения
Оператор (00:16-00:17): текст сообщения

ВАЖНО:
- ТОЛЬКО обычный текст с новыми строками
- НЕ используйте JSON, массивы или словари
- Каждая строка должна быть: Спикер (время): текст
- Пример:
  Оператор (00:10-00:12): Ассалому алайкум
  Клиент (00:13-00:15): Алайкум ассалом
"""

            model = genai.GenerativeModel("gemini-2.5-pro")  # Using 2.5 Pro for transcription

            # Count prompt tokens
            prompt_tokens = model.count_tokens(prompt).total_tokens

            # Use inline audio (bypasses ragStoreName issue)
            response = model.generate_content([
                prompt,
                {
                    "mime_type": "audio/mp3",
                    "data": base64.b64encode(audio_data).decode('utf-8')
                }
            ])

            transcription = response.text.strip()

            # Count output tokens
            output_tokens = model.count_tokens(transcription).total_tokens

            # Calculate total tokens and cost
            total_input_tokens = audio_input_tokens + prompt_tokens
            total_output_tokens = output_tokens
            total_tokens = total_input_tokens + total_output_tokens

            # Pricing (per 1M tokens)
            INPUT_PRICE = 1.25   # $1.25 per 1M input tokens
            OUTPUT_PRICE = 10.00  # $10.00 per 1M output tokens
            UZS_RATE = 12500      # 1 USD = 12,500 UZS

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

    async def process_new_call(self, call_data: Dict) -> bool:
        """
        Process single new call:
        1. Download audio
        2. Transcribe + Extract columns in ONE request (TOKEN EFFICIENT!)
        3. Save to database (transcription + column values + token_count)
        4. Sync to AmoCRM

        Returns:
            True if successful
        """
        print(f"\n📞 Processing call: entity={call_data['entity_id']}, phone={call_data['phone']}")

        # 1. Download audio
        print(f"  📥 Downloading audio...")
        audio_path = self.amocrm.download_audio(call_data['audio_url'])
        if not audio_path:
            print(f"  ❌ Failed to download audio")
            return False

        try:
            # 2. Transcribe + Extract in ONE request (OPTIMIZED!)
            print(f"  🎤 Transcribing + extracting columns...")
            transcription, column_values, token_count = await self.transcribe_and_extract_audio(
                audio_path,
                call_data['audio_url']
            )

            if not transcription:
                print(f"  ⚠️  No transcription, saving without it")
                transcription = ""
                token_count = None
                column_values = {}

            # 3. Save to database
            with get_db() as conn:
                cursor = conn.cursor()

                # Save call - ensure all values are proper types
                audio_url_str = str(call_data['audio_url']) if call_data.get('audio_url') else None
                phone_str = str(call_data['phone']) if call_data.get('phone') else None

                created_at_timestamp = int(call_data['created_at']) if call_data.get('created_at') else None

                # Ensure transcription is string or None
                transcription_str = None
                if transcription:
                    if isinstance(transcription, str):
                        transcription_str = transcription
                    else:
                        # If it's dict or other type, convert to string
                        transcription_str = str(transcription)

                # Get operator name from cache
                responsible_user_id = call_data.get('responsible_user_id')
                operator_name = None
                if responsible_user_id:
                    operator_names = self.amocrm.fetch_operator_names()
                    operator_name = operator_names.get(responsible_user_id, f"Operator {responsible_user_id}")

                cursor.execute("""
                    INSERT INTO calls (
                        amocrm_lead_id, created_at, call_created_at, audio_url,
                        transcription, phone_number, responsible_user_id, operator_name,
                        token_count, user_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    str(call_data['entity_id']),
                    created_at_timestamp,
                    created_at_timestamp,
                    audio_url_str,
                    transcription_str,
                    phone_str,
                    int(responsible_user_id) if responsible_user_id else None,
                    operator_name,
                    token_count,
                    int(self.user_id)
                ))

                call_id = cursor.lastrowid
                conn.commit()

                print(f"  ✅ Saved to database: call_id={call_id}")

                # Save column values (if any)
                if column_values:
                    # Get column IDs for this user
                    cursor.execute("""
                        SELECT id, column_name FROM dynamic_columns WHERE is_active = 1 AND user_id = ?
                    """, (self.user_id,))
                    column_id_map = {row[1]: row[0] for row in cursor.fetchall()}

                    # Save values
                    for col_name, result in column_values.items():
                        column_id = column_id_map.get(col_name)
                        if column_id:
                            cursor.execute("""
                                INSERT OR REPLACE INTO dynamic_column_values
                                (call_id, column_id, value, confidence)
                                VALUES (?, ?, ?, ?)
                            """, (
                                call_id,
                                column_id,
                                str(result.get('value')) if result.get('value') is not None else None,
                                result.get('confidence', 0.0)
                            ))

                    conn.commit()
                    print(f"  ✅ Saved {len(column_values)} column values")

            # 4. Auto-analyze call quality (live)
            if call_id and transcription and len(transcription) > 50:
                try:
                    print(f"  📊 Analyzing call quality...")
                    quality_service = get_quality_service()
                    assessment = quality_service.analyze_call(call_id, transcription)

                    if assessment:
                        quality_service.save_assessment(call_id, assessment)
                        print(f"  ✅ Quality score: {assessment['total_score']}/100")
                    else:
                        print(f"  ⚠️  Quality analysis returned no results")
                except Exception as e:
                    print(f"  ⚠️  Quality analysis failed: {e}")

            # 5. Sync to AmoCRM
            if transcription and column_values:
                await self.sync_to_amocrm(call_id) # type: ignore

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

        with get_db() as conn:
            cursor = conn.cursor()

            # Get all active columns
            cursor.execute("""
                SELECT * FROM dynamic_columns
                WHERE is_active = 1
            """)

            columns = cursor.fetchall()

            if not columns:
                print(f"  ℹ️  No active columns to analyze")
                return

            print(f"  🔍 Auto-analyzing for {len(columns)} active columns (BATCH mode)...")

            # Prepare columns for batch extraction
            columns_for_batch = []
            column_id_map = {}  # Map column_name to column_id

            for column in columns:
                col_dict = dict(column)

                list_options = None
                if col_dict.get('list_options'):
                    list_options = json.loads(col_dict['list_options'])

                columns_for_batch.append({
                    'column_name': col_dict['column_name'],
                    'description': col_dict['description'],
                    'data_type': col_dict['data_type'],
                    'list_options': list_options
                })

                column_id_map[col_dict['column_name']] = col_dict['id']

            # BATCH EXTRACTION - Single AI request for all columns!
            try:
                batch_results, extraction_stats = self.ai_service.extract_all_dynamic_fields(
                    transcription,
                    columns_for_batch
                )

                if batch_results:
                    # Save all results
                    for column_name, result in batch_results.items():
                        column_id = column_id_map.get(column_name)
                        if column_id:
                            cursor.execute("""
                                INSERT OR REPLACE INTO dynamic_column_values
                                (call_id, column_id, value, confidence)
                                VALUES (?, ?, ?, ?)
                            """, (
                                call_id,
                                column_id,
                                str(result.get('value')) if result.get('value') is not None else None,
                                result.get('confidence', 0.0)
                            ))

                    conn.commit()
                    print(f"  ✅ Batch analyzed {len(batch_results)} columns successfully")

                    # Update token_count to include extraction tokens
                    if initial_token_count and extraction_stats:
                        updated_token_count = self._calculate_total_tokens(
                            initial_token_count,
                            extraction_stats
                        )
                        cursor.execute("""
                            UPDATE calls
                            SET token_count = ?
                            WHERE id = ?
                        """, (updated_token_count, call_id))
                        conn.commit()
                        print(f"  📊 Updated total tokens: {updated_token_count}")

                else:
                    # Fallback to individual extraction if batch fails
                    print(f"  ⚠️  Batch extraction failed, falling back to individual...")
                    await self._auto_analyze_individual(call_id, transcription, columns, cursor)
                    conn.commit()

            except Exception as e:
                print(f"  ⚠️  Batch extraction error: {e}, falling back to individual...")
                await self._auto_analyze_individual(call_id, transcription, columns, cursor)
                conn.commit()

            # Quality assessment for call quality scoring
            try:
                from backend.quality_assessment import get_quality_service
                quality_service = get_quality_service()
                assessment = quality_service.analyze_call(call_id, transcription)
                if assessment:
                    quality_service.save_assessment(call_id, assessment)
            except Exception as e:
                print(f"  ⚠️  Quality assessment error: {e}")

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

        # Calculate extraction cost
        INPUT_PRICE = 1.25
        OUTPUT_PRICE = 10.00
        UZS_RATE = 12500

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

        with get_db() as conn:
            cursor = conn.cursor()

            # Get call's lead_id
            cursor.execute("SELECT amocrm_lead_id FROM calls WHERE id = ?", (call_id,))
            result = cursor.fetchone()

            if not result or not result[0]:
                print(f"  ⚠️  No lead_id for call {call_id}, skipping AmoCRM sync")
                return

            lead_id = result[0]

            # Get all analyzed values for this call with data_type
            cursor.execute("""
                SELECT dc.amocrm_field_id, dcv.value, dc.data_type
                FROM dynamic_column_values dcv
                JOIN dynamic_columns dc ON dcv.column_id = dc.id
                WHERE dcv.call_id = ?
                AND dc.amocrm_field_id IS NOT NULL
                AND dcv.value IS NOT NULL
            """, (call_id,))

            values = cursor.fetchall()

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

            # Send to AmoCRM using user's token
            print(f"  🔄 Syncing {len(field_values)} fields to AmoCRM lead {lead_id}...")
            amocrm_sync = get_amocrm_sync(user_id=self.user_id)
            success = amocrm_sync.update_lead_fields(lead_id, field_values)

            if success:
                print(f"  ✅ Synced to AmoCRM lead {lead_id}")
            else:
                print(f"  ❌ Failed to sync to AmoCRM lead {lead_id}")

    async def retry_failed_transcriptions(self):
        """
        Retry transcription for calls that have audio_url but no transcription
        """
        with get_db() as conn:
            cursor = conn.cursor()

            # Find calls with audio but no transcription
            cursor.execute("""
                SELECT id, audio_url, phone_number
                FROM calls
                WHERE audio_url IS NOT NULL
                AND audio_url != ''
                AND (transcription IS NULL OR transcription = '')
                LIMIT 10
            """)

            failed_calls = cursor.fetchall()

            if not failed_calls:
                return 0

            print(f"\n🔄 Found {len(failed_calls)} calls with missing transcriptions, retrying...")

            retry_count = 0
            for call in failed_calls:
                call_id = call[0]
                audio_url = call[1]
                phone = call[2]

                print(f"\n  📞 Retrying call_id={call_id}, phone={phone}")

                # Download audio
                print(f"    📥 Downloading audio...")
                audio_path = self.amocrm.download_audio(audio_url)
                if not audio_path:
                    print(f"    ❌ Failed to download audio")
                    continue

                try:
                    # Transcribe + Extract in ONE request (OPTIMIZED!)
                    print(f"    🎤 Transcribing + extracting columns...")
                    transcription, column_values, token_count = await self.transcribe_and_extract_audio(
                        audio_path,
                        audio_url
                    )

                    if transcription:
                        # Update database with transcription and token_count
                        cursor.execute("""
                            UPDATE calls
                            SET transcription = ?, token_count = ?
                            WHERE id = ?
                        """, (transcription, token_count, call_id))
                        conn.commit()

                        print(f"    ✅ Transcription saved")

                        # Save column values (if any)
                        if column_values:
                            # Get column IDs for this user
                            cursor.execute("""
                                SELECT id, column_name FROM dynamic_columns WHERE is_active = 1 AND user_id = ?
                            """, (self.user_id,))
                            column_id_map = {row[1]: row[0] for row in cursor.fetchall()}

                            # Save values
                            for col_name, result in column_values.items():
                                column_id = column_id_map.get(col_name)
                                if column_id:
                                    cursor.execute("""
                                        INSERT OR REPLACE INTO dynamic_column_values
                                        (call_id, column_id, value, confidence)
                                        VALUES (?, ?, ?, ?)
                                    """, (
                                        call_id,
                                        column_id,
                                        str(result.get('value')) if result.get('value') is not None else None,
                                        result.get('confidence', 0.0)
                                    ))

                            conn.commit()
                            print(f"    ✅ Saved {len(column_values)} column values")

                            # Sync to AmoCRM
                            await self.sync_to_amocrm(call_id)

                        retry_count += 1
                    else:
                        print(f"    ⚠️  Transcription failed")

                finally:
                    # Cleanup temp file
                    if audio_path and os.path.exists(audio_path):
                        os.unlink(audio_path)

            return retry_count

    async def check_and_process(self):
        """
        Check AmoCRM for new calls and process them
        """
        current_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"\n{'='*60}")
        print(f"🔄 [{current_time}] Checking for new calls...")
        print(f"{'='*60}")

        # 1. Retry failed transcriptions first
        retried = await self.retry_failed_transcriptions()
        if retried > 0:
            print(f"✅ Retried and fixed {retried} calls with missing transcriptions")

        # 2. Fetch notes
        notes = self.amocrm.fetch_call_notes(limit=100)
        print(f"📡 Fetched {len(notes)} notes from AmoCRM")

        # 3. Filter new calls
        new_calls = self.amocrm.filter_new_calls(notes)
        print(f"📋 Found {len(new_calls)} new calls to process")

        if not new_calls:
            print(f"📭 No new calls")
            return

        # 4. Process each call IN PARALLEL (OPTIMIZED!)
        processed = 0

        # Process in batches of 5 for parallel execution
        PARALLEL_BATCH = 5

        for i in range(0, len(new_calls), PARALLEL_BATCH):
            batch = new_calls[i:i + PARALLEL_BATCH]
            print(f"🚀 Processing batch {i//PARALLEL_BATCH + 1} ({len(batch)} calls in parallel)...")

            # Run batch in parallel
            results = await asyncio.gather(
                *[self.process_new_call(call_data) for call_data in batch],
                return_exceptions=True
            )

            # Count successes
            for result in results:
                if result is True:
                    processed += 1
                elif isinstance(result, Exception):
                    print(f"  ⚠️  Call processing error: {result}")

        self.total_processed += processed
        print(f"\n{'='*60}")
        print(f"✅ Processed {processed}/{len(new_calls)} new calls")
        print(f"📊 Total processed in this session: {self.total_processed}")
        print(f"{'='*60}")

    async def fetch_last_week_calls(self):
        """
        Fetch and process last week's calls for new user
        Called once during registration
        """
        print(f"\n{'='*60}")
        print(f"📞 Fetching last week's calls for user {self.user_id}")
        print(f"{'='*60}\n")

        try:
            # Fetch more calls for initial sync (last week)
            notes = self.amocrm.fetch_call_notes(limit=500)
            print(f"📡 Fetched {len(notes)} notes from AmoCRM")

            # Filter new calls from last week
            from datetime import timedelta
            one_week_ago = int((datetime.now() - timedelta(days=7)).timestamp())
            new_calls = self.amocrm.filter_new_calls(notes)

            # Filter by last week
            recent_calls = [
                call for call in new_calls
                if call.get('created_at', 0) >= one_week_ago
            ]

            print(f"📋 Found {len(recent_calls)} new calls from last week")

            if not recent_calls:
                print("📭 No calls to process from last week")
                return

            # Process each call IN PARALLEL (OPTIMIZED!)
            processed = 0
            total = min(len(recent_calls), 50)  # Limit to 50 calls for initial sync
            calls_to_process = recent_calls[:50]

            # Process in batches of 5 for parallel execution
            PARALLEL_BATCH = 5

            for i in range(0, len(calls_to_process), PARALLEL_BATCH):
                batch = calls_to_process[i:i + PARALLEL_BATCH]
                print(f"🚀 Processing batch {i//PARALLEL_BATCH + 1}/{(len(calls_to_process) + PARALLEL_BATCH - 1)//PARALLEL_BATCH} ({len(batch)} calls in parallel)...")

                # Run batch in parallel
                results = await asyncio.gather(
                    *[self.process_new_call(call_data) for call_data in batch],
                    return_exceptions=True
                )

                # Count successes
                for result in results:
                    if result is True:
                        processed += 1
                    elif isinstance(result, Exception):
                        print(f"  ⚠️  Call processing error: {result}")

            print(f"\n{'='*60}")
            print(f"✅ Initial sync completed: {processed}/{total} calls processed")
            print(f"{'='*60}\n")

        except Exception as e:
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
    print(f"\n{'='*60}")
    print(f"🤖 MULTI-USER CALL UPDATER STARTED")
    print(f"⏰ Checking all users every {UPDATE_INTERVAL//60} minutes")
    print(f"{'='*60}\n")

    running = True

    while running:
        try:
            # Get all active users
            import sqlite3
            conn = sqlite3.connect("main.db")
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT id, username FROM users WHERE is_active = 1")
            users = cursor.fetchall()
            conn.close()

            if not users:
                print("⚠️  No active users found")
            else:
                print(f"\n{'='*80}")
                print(f"📋 Processing {len(users)} active users - {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
                print(f"{'='*80}\n")

                # Process each user
                for user in users:
                    user_id = user['id']
                    username = user['username']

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
    # Standalone run
    async def main():
        updater = CallUpdater()
        await updater.run_forever()

    asyncio.run(main())
