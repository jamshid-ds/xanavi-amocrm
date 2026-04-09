#!/usr/bin/env python3
"""
Demo Importer - Local folder dan audio import qilish

AmoCRM pipeline bilan 100% bir xil:
- Transcription: same prompt, same model, same thinking_budget
- Column extraction + Quality: same 2-step process
- Objection analysis: same analyzer
- Token counting + Usage logging: same system
- Faqat farq: audio AmoCRM dan emas, local folder dan o'qiladi
"""

import os
import re
import json
import asyncio
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Any, Optional, Tuple
from google.genai import types as genai_types
from dotenv import load_dotenv

from backend.db import get_async_db
from backend.db.models.call import Call
from backend.db.models.dynamic_column import DynamicColumn, DynamicColumnValue
from sqlalchemy import select
from backend.ai_service import get_ai_service
from backend.quality_assessment import get_quality_service
from backend.gemini_client import get_gemini_client, is_vertex_ai_mode

def _get_audio_timestamp_kwarg():
    """Return {'audio_timestamp': True} for Vertex AI, empty dict for Direct API."""
    return {'audio_timestamp': True} if is_vertex_ai_mode() else {}

load_dotenv()

# Supported audio formats
AUDIO_EXTENSIONS = {'.mp3', '.m4a', '.wav', '.ogg', '.webm'}

# Mime type mapping
MIME_TYPES = {
    '.mp3': 'audio/mp3',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.webm': 'audio/webm'
}


def log(msg: str, level: str = "INFO"):
    """Simple logging"""
    timestamp = datetime.now().strftime("%H:%M:%S")
    symbols = {"INFO": "ℹ️", "OK": "✅", "ERROR": "❌", "WARN": "⚠️", "DATA": "📊"}
    symbol = symbols.get(level, "")
    print(f"[{timestamp}] {symbol} [{level}] {msg}")


def parse_filename(filename: str) -> Dict[str, Any]:
    """
    Parse phone number and date from filename

    Formats:
    - 00998947094900(00998947094900)_20260205222715.mp3
    - Qo'ng'iroqni yozib olish +998334430011_260206_171529.m4a
    - 978187574(978187574)_20260206162042.mp3
    - Otabek(00998902099988)_20260206164305.mp3
    - Запись вызовов Name_YYMMDD_HHMMSS.m4a
    - Qo'ng'iroqni yozib olish Name_YYMMDD_HHMMSS.m4a
    """
    result = {
        'phone': None,
        'call_date': None,
        'operator_name': 'Demo Operator'
    }

    # Remove extension
    name = Path(filename).stem

    # Pattern 1: phone(phone)_datetime
    match1 = re.search(r'(\d{9,15})\([^)]+\)_(\d{14})', name)
    if match1:
        result['phone'] = match1.group(1)
        date_str = match1.group(2)
        try:
            result['call_date'] = datetime.strptime(date_str, '%Y%m%d%H%M%S')
        except:
            pass
        return result

    # Pattern 2: Name(phone)_datetime
    match2 = re.search(r'([^(]+)\((\d{9,15})\)_(\d{14})', name)
    if match2:
        result['operator_name'] = match2.group(1).strip() or 'Demo Operator'
        result['phone'] = match2.group(2)
        date_str = match2.group(3)
        try:
            result['call_date'] = datetime.strptime(date_str, '%Y%m%d%H%M%S')
        except:
            pass
        return result

    # Pattern 3: Qo'ng'iroqni yozib olish +phone_date_time
    match3 = re.search(r'\+?(\d{9,15})_(\d{6})_(\d{6})', name)
    if match3:
        result['phone'] = match3.group(1)
        date_str = match3.group(2)
        time_str = match3.group(3)
        try:
            full_date = f"20{date_str}{time_str}"
            result['call_date'] = datetime.strptime(full_date, '%Y%m%d%H%M%S')
        except:
            pass
        return result

    # Pattern 4: "Запись вызовов Name_YYMMDD_HHMMSS" or "Qo'ng'iroqni yozib olish Name_YYMMDD_HHMMSS"
    match4 = re.search(r'(?:Запись.вызовов|Qo\'ng\'iroqni.yozib.olish)\s*(.+?)_(\d{6})_(\d{6})', name)
    if match4:
        operator_name = match4.group(1).strip()
        result['operator_name'] = operator_name if operator_name else 'Demo Operator'
        date_str = match4.group(2)
        time_str = match4.group(3)
        try:
            full_date = f"20{date_str}{time_str}"
            result['call_date'] = datetime.strptime(full_date, '%Y%m%d%H%M%S')
        except:
            pass
        return result

    # Pattern 5: Name_YYMMDD_HHMMSS (generic)
    match5 = re.search(r'(.+?)_(\d{6})_(\d{6})$', name)
    if match5:
        operator_name = match5.group(1).strip()
        operator_name = re.sub(r'^(Запись.вызовов|Qo\'ng\'iroqni.yozib.olish)\s*', '', operator_name)
        result['operator_name'] = operator_name if operator_name else 'Demo Operator'
        date_str = match5.group(2)
        time_str = match5.group(3)
        try:
            full_date = f"20{date_str}{time_str}"
            result['call_date'] = datetime.strptime(full_date, '%Y%m%d%H%M%S')
        except:
            pass
        return result

    # Pattern 6: Just phone number somewhere
    match6 = re.search(r'(\d{9,15})', name)
    if match6:
        result['phone'] = match6.group(1)

    return result


def get_audio_files(folder_path: str) -> List[Dict[str, Any]]:
    """Get all audio files from folder"""
    folder = Path(folder_path)
    if not folder.exists():
        raise ValueError(f"Folder not found: {folder_path}")

    files = []
    for file_path in folder.iterdir():
        if file_path.suffix.lower() in AUDIO_EXTENSIONS:
            parsed = parse_filename(file_path.name)
            files.append({
                'path': str(file_path),
                'filename': file_path.name,
                'size': file_path.stat().st_size,
                'phone': parsed['phone'],
                'call_date': parsed['call_date'],
                'operator_name': parsed['operator_name']
            })

    files.sort(key=lambda x: x['call_date'] or datetime.min)
    return files


class DemoImporter:
    """
    Demo audio importer - uses EXACT same pipeline as AmoCRM CallUpdater

    Pipeline per file:
    1. Read audio from local file (instead of AmoCRM download)
    2. STEP 1: Transcribe with gemini-2.5-flash + thinking_budget=400
    3. STEP 2: Extract columns + Quality scoring with gemini-2.5-flash
    4. Save call + column values + quality scores to DB
    5. Run objection analysis
    6. Log usage for billing
    """

    def __init__(self, user_id: int, folder_path: str):
        self.user_id = user_id
        self.folder_path = folder_path
        self.ai_service = get_ai_service()

        # Stats
        self.stats = {
            'total': 0,
            'processed': 0,
            'failed': 0,
            'skipped': 0
        }

    # =========================================================================
    # STEP 1: Transcribe audio (SAME as CallUpdater.transcribe_audio_only)
    # =========================================================================
    async def transcribe_audio(self, audio_path: str, model: str = "gemini-2.5-flash") -> Tuple[Optional[str], Optional[str]]:
        """
        Transcribe audio - EXACT same as CallUpdater.transcribe_audio_only()

        Returns:
            (transcription, token_count_str) or (None, None)
        """
        try:
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                log(f"Audio too large: {file_size_mb:.1f} MB", "WARN")
                return None, None

            # Determine mime type from extension
            ext = Path(audio_path).suffix.lower()
            mime_type = MIME_TYPES.get(ext, 'audio/mp3')

            # EXACT same prompt as CallUpdater (anti-hallucination + audio_timestamp)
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

            response = await asyncio.to_thread(
                client.models.generate_content,
                model=model,
                contents=[
                    prompt,
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type=mime_type
                    )
                ],
                config=genai_types.GenerateContentConfig(**({
                    'temperature': 0,
                    'max_output_tokens': 32768,
                    'thinking_config': {'thinking_budget': 0},
                    **(_get_audio_timestamp_kwarg())
                }))
            )

            transcription = response.text.strip()

            # Check for failure markers
            if transcription.startswith("[[TRANSCRIPTION_FAILED:"):
                log(f"Transcription aborted: {transcription}", "WARN")
                return None, None

            # Check finish_reason - MAX_TOKENS means truncation
            try:
                finish_reason = response.candidates[0].finish_reason if response.candidates else None
                if finish_reason and str(finish_reason).endswith("MAX_TOKENS"):
                    log(f"Transcription TRUNCATED at MAX_TOKENS", "WARN")
            except Exception:
                pass

            # Token counting - EXACT same as CallUpdater
            usage = response.usage_metadata
            total_input_tokens = usage.prompt_token_count or 0
            total_output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (total_input_tokens + total_output_tokens)

            # Pricing with x4 multiplier (gemini-2.5-flash)
            INPUT_PRICE = 1.25 * 4
            OUTPUT_PRICE = 10.00 * 4
            UZS_RATE = 12800

            total_cost_usd = ((total_input_tokens / 1_000_000) * INPUT_PRICE +
                              (total_output_tokens / 1_000_000) * OUTPUT_PRICE)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            log(f"  Transcription tokens: {total_tokens} (In: {total_input_tokens}, Out: {total_output_tokens})")
            log(f"  Transcription cost: {total_cost_uzs} so'm")

            return transcription, token_count_str

        except Exception as e:
            log(f"Transcription error: {e}", "ERROR")
            import traceback
            traceback.print_exc()
            return None, None

    # =========================================================================
    # STEP 2: Extract columns + Quality (SAME as CallUpdater.extract_columns_from_transcription)
    # =========================================================================
    async def extract_columns_and_quality(self, transcription: str, model: str = "gemini-2.5-flash") -> Tuple[Optional[Dict], Optional[str], Optional[Dict]]:
        """
        Extract columns + quality scores - EXACT same as CallUpdater.extract_columns_from_transcription()

        Returns:
            (column_values, token_count_str, quality_assessment) or (None, None, None)
        """
        try:
            # Get active columns via async ORM
            async with get_async_db() as session:
                result = await session.execute(
                    select(DynamicColumn.column_name, DynamicColumn.description,
                           DynamicColumn.data_type, DynamicColumn.list_options, DynamicColumn.summary_en)
                    .where(DynamicColumn.is_active == True, DynamicColumn.user_id == self.user_id)
                )
                columns_data = result.all()

                result2 = await session.execute(
                    select(DynamicColumn.column_name, DynamicColumn.description,
                           DynamicColumn.data_type, DynamicColumn.list_options, DynamicColumn.summary_en)
                    .where(DynamicColumn.is_active == True, DynamicColumn.is_system == False,
                           DynamicColumn.user_id == self.user_id)
                )
                user_columns_data = result2.all()

            # Build field list - EXACT same as CallUpdater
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

            # EXACT same prompt as CallUpdater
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

            # Token counting - EXACT same as CallUpdater
            usage = response.usage_metadata
            prompt_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (prompt_tokens + output_tokens)

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            parsed = json.loads(response_text)

            # Extract quality scores - EXACT same as CallUpdater
            quality_assessment = {
                "opening": {"score": parsed.get("opening_score", 0)},
                "discovery": {"score": parsed.get("discovery_score", 0)},
                "presentation": {"score": parsed.get("presentation_score", 0)},
                "objection": {"score": parsed.get("objection_score", 0)},
                "closing": {"score": parsed.get("closing_score", 0)}
            }

            columns_json = parsed

            # Flash pricing - EXACT same as CallUpdater
            INPUT_PRICE_FLASH = 0.075 * 4
            OUTPUT_PRICE_FLASH = 0.30 * 4
            UZS_RATE = 12800

            total_cost_usd = ((prompt_tokens / 1_000_000) * INPUT_PRICE_FLASH +
                              (output_tokens / 1_000_000) * OUTPUT_PRICE_FLASH)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            log(f"  Extraction tokens: {total_tokens} (In: {prompt_tokens}, Out: {output_tokens})")
            log(f"  Extraction cost: {total_cost_uzs} so'm")

            # Parse column values - EXACT same as CallUpdater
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

            total_score = sum(block["score"] for block in quality_assessment.values())
            log(f"  Extracted {len(column_values)} columns, quality: {total_score}/100", "OK")

            return column_values, token_count_str, quality_assessment

        except Exception as e:
            log(f"Extraction error: {e}", "ERROR")
            import traceback
            traceback.print_exc()
            return None, None, None

    # =========================================================================
    # PROCESS FILE: Full pipeline (SAME as CallUpdater.process_new_call)
    # =========================================================================
    async def process_file(self, file_info: Dict[str, Any], call_num: int = 0, total_calls: int = 0) -> bool:
        """
        Process single audio file - EXACT same pipeline as CallUpdater.process_new_call()

        1. Read audio (local file instead of AmoCRM download)
        2. STEP 1: Transcribe with thinking_budget
        3. STEP 2: Extract columns + Quality
        4. Save to DB
        5. Save column values
        6. Save quality scores
        7. Run objection analysis
        8. Log usage
        """
        filename = file_info['filename']
        audio_path = file_info['path']

        log(f"📞 [{call_num}/{total_calls}] Processing: {filename[:60]}")

        try:
            # STEP 1: Transcribe
            log(f"  🎤 Transcribing...")
            transcription, trans_token_count = await self.transcribe_audio(audio_path)

            if not transcription:
                log(f"  No transcription, skipping", "WARN")
                return False

            log(f"  Transcription: {len(transcription)} chars", "OK")

            # STEP 2: Extract columns + Quality
            log(f"  🔍 Extracting columns + quality...")
            column_values, extract_token_count, quality_assessment = await self.extract_columns_and_quality(transcription)

            if not column_values:
                column_values = {}

            # Combine token counts - EXACT same as CallUpdater
            combined_token_count = trans_token_count
            if trans_token_count and extract_token_count:
                trans_match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', trans_token_count)
                extract_match = re.search(r'(\d+)\s*\((\d+)\s*so\'m\)', extract_token_count)
                if trans_match and extract_match:
                    total_tokens = int(trans_match.group(1)) + int(extract_match.group(1))
                    total_cost = int(trans_match.group(2)) + int(extract_match.group(2))
                    combined_token_count = f"{total_tokens} ({total_cost} so'm)"

            log(f"  💰 TOTAL cost: {combined_token_count}")

            # Generate unique note_id
            note_id = f"demo_{hash(file_info['path']) % 10**10}"

            # Save to database via async ORM
            async with get_async_db() as session:
                # Check if already exists
                result = await session.execute(
                    select(Call.id).where(Call.note_id == note_id, Call.user_id == self.user_id)
                )
                if result.first():
                    log(f"Already imported: {filename}", "WARN")
                    return False

                call_date = file_info['call_date'] or datetime.now()

                new_call = Call(
                    note_id=note_id,
                    amocrm_lead_id=f"demo_{self.user_id}",
                    created_at=int(datetime.now().timestamp()),
                    call_created_at=int(call_date.timestamp()),
                    audio_url=file_info['path'],
                    transcription=transcription,
                    phone_number=file_info['phone'],
                    responsible_user_id=1,
                    operator_name=file_info['operator_name'],
                    token_count=combined_token_count,
                    source_type='call',
                    user_id=self.user_id,
                    is_conversational=True,
                    call_direction='incoming'
                )
                session.add(new_call)
                await session.flush()
                call_id = new_call.id

                log(f"  Saved call_id={call_id}", "OK")

                # Save column values
                if column_values:
                    col_result = await session.execute(
                        select(DynamicColumn.id, DynamicColumn.column_name).where(
                            DynamicColumn.is_active == True, DynamicColumn.user_id == self.user_id
                        )
                    )
                    column_id_map = {row[1]: row[0] for row in col_result.all()}

                    for col_name, col_res in column_values.items():
                        col_id = column_id_map.get(col_name)
                        if col_id:
                            val = DynamicColumnValue(
                                call_id=call_id, column_id=col_id,
                                value=str(col_res.get('value')) if col_res.get('value') is not None else None,
                                confidence=col_res.get('confidence', 0.0)
                            )
                            session.add(val)

                    log(f"  Saved {len(column_values)} column values", "OK")

                # Save quality assessment - EXACT same as CallUpdater
                if quality_assessment and call_id:
                    try:
                        quality_service = get_quality_service()
                        quality_service.save_assessment(call_id, quality_assessment)
                        opening_score = quality_assessment.get("opening", {}).get("score", 0)
                        discovery_score = quality_assessment.get("discovery", {}).get("score", 0)
                        presentation_score = quality_assessment.get("presentation", {}).get("score", 0)
                        objection_score = quality_assessment.get("objection", {}).get("score", 0)
                        closing_score = quality_assessment.get("closing", {}).get("score", 0)
                        total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score
                        log(f"  Quality: {total_score}/100", "OK")
                    except Exception as e:
                        log(f"  Quality save error: {e}", "WARN")

                # Objection analysis - EXACT same as CallUpdater
                if transcription and call_id:
                    try:
                        from backend.objection_analyzer import get_objection_analyzer
                        analyzer = get_objection_analyzer()
                        if analyzer.is_available():
                            objection_count = await analyzer.analyze_call(
                                user_id=self.user_id,
                                call_id=call_id,
                                transcription=transcription,
                                operator_name=file_info['operator_name']
                            )
                            if objection_count > 0:
                                log(f"  Found {objection_count} objections", "OK")
                    except Exception as e:
                        log(f"  Objection analysis error: {e}", "WARN")

                # Usage logging - EXACT same as CallUpdater
                try:
                    from backend.usage_logger import get_usage_logger
                    usage_logger = get_usage_logger(self.user_id)
                    usage_logger.log_transcription(call_id, 0, file_info['path'], combined_token_count)
                    if quality_assessment:
                        total_score = sum(block.get("score", 0) for block in quality_assessment.values())
                        usage_logger.log_quality_assessment(call_id, total_score)
                except Exception as e:
                    log(f"  Usage logging error: {e}", "WARN")

            log(f"  ✅ Call processing completed!", "OK")
            return True

        except Exception as e:
            log(f"Process error: {e}", "ERROR")
            import traceback
            traceback.print_exc()
            return False

    async def import_all(self, limit: Optional[int] = None) -> Dict[str, int]:
        """Import all audio files from folder"""
        log("=" * 60)
        log(f"DEMO IMPORT: {self.folder_path}")
        log("=" * 60)

        files = get_audio_files(self.folder_path)
        self.stats['total'] = len(files)
        log(f"Found {len(files)} audio files", "DATA")

        if limit:
            files = files[:limit]
            log(f"Limited to {limit} files")

        for i, file_info in enumerate(files, 1):
            log("")
            success = await self.process_file(file_info, call_num=i, total_calls=len(files))

            if success:
                self.stats['processed'] += 1
            else:
                self.stats['failed'] += 1

            # Rate limit protection
            if i % 5 == 0:
                await asyncio.sleep(1)

        log("")
        log("=" * 60)
        log("IMPORT COMPLETE")
        log("=" * 60)
        log(f"Total files: {self.stats['total']}", "DATA")
        log(f"Processed: {self.stats['processed']}", "OK")
        log(f"Failed: {self.stats['failed']}", "WARN" if self.stats['failed'] > 0 else "OK")

        return self.stats


async def run_demo_import(user_id: int, folder_path: str, limit: Optional[int] = None):
    """Run demo import for user"""
    importer = DemoImporter(user_id, folder_path)
    return await importer.import_all(limit=limit)


# CLI test
if __name__ == "__main__":
    import sys

    if len(sys.argv) < 3:
        print("Usage: python demo_importer.py <user_id> <folder_path> [limit]")
        sys.exit(1)

    user_id = int(sys.argv[1])
    folder_path = sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else None

    asyncio.run(run_demo_import(user_id, folder_path, limit))
