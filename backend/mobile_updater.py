#!/usr/bin/env python3
"""
Mobile Call Updater - Background processor for mobile recordings

Periodically checks for pending mobile_recordings and processes them
through the same AI pipeline as AmoCRM calls:
1. Transcribe audio (Gemini)
2. Extract dynamic columns (Gemini)
3. Quality assessment
4. Objection detection
5. Save to calls table

Uses async SQLAlchemy ORM with cloud PostgreSQL (same pattern as bots.py).
"""

import os
import json
import asyncio
from datetime import datetime
from typing import Optional

from google.genai import types as genai_types
from sqlalchemy import select, update, func

from backend.db import get_async_db
from backend.db.models import (
    Operator, MobileRecording, Call,
    DynamicColumn, DynamicColumnValue, CallQualityScore
)
from backend.db import get_async_db as get_async_db_session
from backend.gemini_client import is_vertex_ai_mode


def _build_transcription_config():
    """Build GenerateContentConfig with audio_timestamp only on Vertex AI."""
    kwargs = {
        'temperature': 0,
        'max_output_tokens': 32768,
        'thinking_config': {'thinking_budget': 0},
    }
    if is_vertex_ai_mode():
        kwargs['audio_timestamp'] = True
    return genai_types.GenerateContentConfig(**kwargs)
from backend.ai_service import get_ai_service
from backend.gemini_client import get_gemini_client

# Check interval: 15 seconds
MOBILE_CHECK_INTERVAL = int(os.getenv("MOBILE_CHECK_INTERVAL", "15"))


class MobileCallUpdater:
    """
    Background processor for mobile recordings.
    Checks for pending uploads every 15 seconds and processes them.
    """

    def __init__(self):
        self.ai_service = get_ai_service()
        self.running = False
        self.total_processed = 0

    async def transcribe_audio(self, audio_path: str, model: str = "gemini-2.5-flash"):
        """
        Transcribe audio file using Gemini.
        Same logic as CallUpdater.transcribe_audio_only().
        """
        if not self.ai_service.is_available():
            print("⚠️  AI service not available, skipping transcription")
            return None, None

        try:
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            file_size_mb = len(audio_data) / (1024 * 1024)
            if file_size_mb > 20:
                print(f"⚠️  Audio file too large ({file_size_mb:.2f} MB), skipping")
                return None, None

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
                        mime_type="audio/mp3"
                    )
                ],
                config=_build_transcription_config()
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
                    print(f"  ⚠️  Transcription TRUNCATED at MAX_TOKENS")
            except Exception:
                pass

            usage = response.usage_metadata
            total_input_tokens = usage.prompt_token_count or 0
            total_output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (total_input_tokens + total_output_tokens)

            INPUT_PRICE = 1.25 * 4
            OUTPUT_PRICE = 10.00 * 4
            UZS_RATE = 12800

            total_cost_usd = ((total_input_tokens / 1_000_000) * INPUT_PRICE +
                              (total_output_tokens / 1_000_000) * OUTPUT_PRICE)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            print(f"  📊 Transcription tokens: {total_tokens}, cost: {total_cost_uzs} so'm")

            return transcription, f"{total_tokens} ({total_cost_uzs} so'm)"

        except Exception as e:
            print(f"❌ Transcription error: {e}")
            import traceback
            traceback.print_exc()
            return None, None

    async def extract_columns_from_transcription(self, transcription: str, user_id: int,
                                                  model: str = "gemini-2.5-flash"):
        """
        Extract ALL columns + quality from transcription in ONE Gemini call.
        Matches CallUpdater.extract_columns_from_transcription() for consistency.

        Returns:
            Tuple of (column_values, column_id_map, token_count_str, quality_assessment)
        """
        async with get_async_db_session() as session:
            from sqlalchemy import select as sa_select

            result = await session.execute(
                sa_select(DynamicColumn.id, DynamicColumn.column_name, DynamicColumn.description,
                       DynamicColumn.data_type, DynamicColumn.list_options, DynamicColumn.summary_en)
                .where(DynamicColumn.is_active == True, DynamicColumn.user_id == user_id)
            )
            columns_data = result.all()

            result2 = await session.execute(
                sa_select(DynamicColumn.id, DynamicColumn.column_name, DynamicColumn.description,
                       DynamicColumn.data_type, DynamicColumn.list_options, DynamicColumn.summary_en)
                .where(DynamicColumn.is_active == True, DynamicColumn.is_system == False,
                       DynamicColumn.user_id == user_id)
            )
            user_columns_data = result2.all()

        if not columns_data:
            return {}, {}, None, None

        # Build column_id_map
        column_id_map = {row[1]: row[0] for row in columns_data}

        # Build field list for TASK 1 (ONLY user columns)
        field_list = []
        for row in user_columns_data:
            col_id, col_name, description, data_type, list_options, summary_en = row
            field_desc = summary_en if summary_en else (description[:50] if description else col_name)

            if data_type == 'boolean':
                format_hint = " (ONLY: Да or Нет)"
            elif data_type == 'number':
                format_hint = " (NUMBER ONLY)"
            elif data_type == 'list' and list_options:
                format_hint = f" (CHOOSE ONE: {list_options.strip() if isinstance(list_options, str) else ', '.join(list_options)})"
            else:
                format_hint = ""

            field_list.append(f"{col_name}: {field_desc}{format_hint}")

        # Build combined prompt (columns + quality)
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
  {','.join([f'"{row[1]}": "value"' for row in user_columns_data]) + ',' if user_columns_data else ''}
  "opening_score": 0-10,
  "discovery_score": 0-25,
  "presentation_score": 0-30,
  "objection_score": 0-20,
  "closing_score": 0-15,
  "total_score": 0-100
}}"""

        try:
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

            # Extract quality scores
            quality_assessment = {
                "opening": {"score": parsed.get("opening_score", 0)},
                "discovery": {"score": parsed.get("discovery_score", 0)},
                "presentation": {"score": parsed.get("presentation_score", 0)},
                "objection": {"score": parsed.get("objection_score", 0)},
                "closing": {"score": parsed.get("closing_score", 0)}
            }

            # Flash pricing with ×4 multiplier
            INPUT_PRICE_FLASH = 0.075 * 4
            OUTPUT_PRICE_FLASH = 0.30 * 4
            UZS_RATE = 12800

            total_cost_usd = ((prompt_tokens / 1_000_000) * INPUT_PRICE_FLASH +
                              (output_tokens / 1_000_000) * OUTPUT_PRICE_FLASH)
            total_cost_uzs = int(total_cost_usd * UZS_RATE)
            token_count_str = f"{total_tokens} ({total_cost_uzs} so'm)"

            print(f"  📊 Extraction tokens: {total_tokens}, cost: {total_cost_uzs} so'm")

            # Parse column values
            column_values = {}
            for col_id, col_name, description, data_type, list_options, summary_en in columns_data:
                raw_value = parsed.get(col_name, '-')
                parsed_options = None
                if list_options:
                    try:
                        parsed_options = json.loads(list_options) if isinstance(list_options, str) else list_options
                    except:
                        pass

                parsed_value = self.ai_service._parse_value(str(raw_value), data_type, parsed_options)
                confidence = 0.85 if parsed_value is not None else 0.0
                column_values[col_name] = {"value": parsed_value, "confidence": confidence}

            print(f"  ✅ Extracted {len(column_values)} columns + quality scores")
            total_score = sum(block["score"] for block in quality_assessment.values())
            print(f"  ✅ Quality score: {total_score}/100")

            return column_values, column_id_map, token_count_str, quality_assessment

        except Exception as e:
            print(f"❌ Extraction error: {e}")
            import traceback
            traceback.print_exc()
            return {}, column_id_map, None, None

    async def process_recording(self, rec_id: int, operator_id: int, user_id: int,
                                file_path: str, original_name: str, uploaded_at: int):
        """
        Process a single pending mobile recording through the full pipeline.
        """
        print(f"\n📱 Processing mobile recording: {original_name} (id: {rec_id})")

        # Mark as processing
        async with get_async_db() as session:
            await session.execute(
                update(MobileRecording)
                .where(MobileRecording.id == rec_id)
                .values(status='processing')
            )

        try:
            # Verify file exists
            if not os.path.exists(file_path):
                raise FileNotFoundError(f"Audio file not found: {file_path}")

            # Get operator info
            async with get_async_db() as session:
                result = await session.execute(
                    select(Operator.name).where(Operator.id == operator_id)
                )
                op_row = result.first()
                operator_name = op_row[0] if op_row else f"Operator {operator_id}"

            # Check analysis rules (uses legacy sqlite3, may fail on cloud-only setups)
            try:
                from backend.rules_matcher import get_rules_matcher
                rules_matcher = get_rules_matcher(user_id)

                call_data_for_rules = {
                    'type': 'call_in',
                    'duration': 0,
                    'responsible_user_id': operator_id,
                }
                analysis_config = await rules_matcher.match_call(call_data_for_rules)
            except Exception as e:
                print(f"  ⚠️  Rules matcher unavailable ({e}), using defaults (all enabled)")
                from backend.rules_matcher import AnalysisConfig
                analysis_config = AnalysisConfig(
                    should_analyze=True,
                    enable_transcription=True,
                    enable_quality_assessment=True,
                    enable_objection_analysis=True,
                )

            # 1. Transcribe
            transcription = None
            token_count = None

            if analysis_config.enable_transcription:
                print(f"  🎤 Transcribing...")
                transcription, token_count = await self.transcribe_audio(file_path)
                if not transcription:
                    print(f"  ⚠️  No transcription generated")
            else:
                print(f"  ⏭️  Transcription disabled by rules")

            # 2. Extract columns + quality (COMBINED in ONE Gemini call)
            column_values = {}
            column_id_map = {}
            quality_assessment = None

            if transcription:
                column_values, column_id_map, extraction_token_count, quality_assessment = \
                    await self.extract_columns_from_transcription(transcription, user_id)
                if not analysis_config.enable_quality_assessment:
                    quality_assessment = None

            # 3. Save to calls table (SQLite — same DB as all read endpoints)
            created_at = int(datetime.now().timestamp())
            note_id = f"mobile_{operator_id}_{uploaded_at}"
            transcription_str = str(transcription) if transcription else None

            async with get_async_db_session() as session:
                from sqlalchemy import select as sa_select

                new_call = Call(
                    note_id=note_id, created_at=created_at, call_created_at=uploaded_at,
                    audio_url=file_path, transcription=transcription_str,
                    operator_name=operator_name, responsible_user_id=operator_id,
                    token_count=token_count, user_id=user_id,
                    source_type='mobile', call_direction='incoming', is_conversational=True
                )
                session.add(new_call)
                await session.flush()
                call_id = new_call.id

                print(f"  ✅ Saved to calls: call_id={call_id}")

                # Save column values
                if column_values and column_id_map:
                    for col_name, result_val in column_values.items():
                        col_id = column_id_map.get(col_name)
                        if col_id:
                            value = result_val.get('value') if isinstance(result_val, dict) else result_val
                            confidence = result_val.get('confidence', 0.0) if isinstance(result_val, dict) else 0.0
                            val = DynamicColumnValue(
                                call_id=call_id, column_id=col_id,
                                value=str(value) if value is not None else None,
                                confidence=confidence
                            )
                            session.add(val)
                    print(f"  ✅ Saved {len(column_values)} column values")

                # Save quality assessment
                if quality_assessment and call_id:
                    try:
                        opening = quality_assessment.get("opening", {})
                        discovery = quality_assessment.get("discovery", {})
                        presentation = quality_assessment.get("presentation", {})
                        objection = quality_assessment.get("objection", {})
                        closing = quality_assessment.get("closing", {})

                        opening_score = opening.get("score", 0)
                        discovery_score = discovery.get("score", 0)
                        presentation_score = presentation.get("score", 0)
                        objection_score = objection.get("score", 0)
                        closing_score = closing.get("score", 0)
                        total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score

                        quality = CallQualityScore(
                            call_id=call_id, total_score=total_score,
                            opening_score=opening_score, discovery_score=discovery_score,
                            presentation_score=presentation_score, objection_score=objection_score,
                            closing_score=closing_score,
                            opening_data=opening, discovery_data=discovery,
                            presentation_data=presentation, objection_data=objection,
                            closing_data=closing,
                            top_strengths=quality_assessment.get("top_strengths"),
                            top_improvements=quality_assessment.get("top_improvements"),
                            analyzed_at=int(datetime.now().timestamp())
                        )
                        session.add(quality)
                        print(f"  ✅ Quality assessment saved (score: {total_score}/100)")
                    except Exception as e:
                        print(f"  ⚠️  Failed to save quality assessment: {e}")

            # 3b. Analyze for objections (if enabled by rules)
            if analysis_config.enable_objection_analysis and transcription_str and call_id:
                try:
                    from backend.objection_analyzer import get_objection_analyzer
                    analyzer = get_objection_analyzer()
                    if analyzer.is_available():
                        objection_count = await analyzer.analyze_call(
                            user_id=user_id,
                            call_id=call_id,
                            transcription=transcription_str,
                            operator_name=operator_name
                        )
                        if objection_count > 0:
                            print(f"  ✅ Found {objection_count} objections")
                except Exception as e:
                    print(f"  ⚠️  Objection analysis failed: {e}")

            # 4. Mark recording as completed
            processed_at = int(datetime.now().timestamp())
            async with get_async_db() as session:
                await session.execute(
                    update(MobileRecording)
                    .where(MobileRecording.id == rec_id)
                    .values(status='completed', processed_at=processed_at)
                )

            self.total_processed += 1
            print(f"  ✅ Recording processed successfully! (total: {self.total_processed})")
            return True

        except Exception as e:
            print(f"  ❌ Processing failed: {e}")
            import traceback
            traceback.print_exc()

            # Mark as failed
            async with get_async_db() as session:
                await session.execute(
                    update(MobileRecording)
                    .where(MobileRecording.id == rec_id)
                    .values(
                        status='failed',
                        error_message=str(e),
                        processed_at=int(datetime.now().timestamp())
                    )
                )

            return False

    async def check_and_process(self):
        """Check for pending recordings and process them"""
        from backend.db.base import get_engine
        eng = get_engine()
        pool = eng.pool
        print(f"📱 [DEBUG] Pool status: size={pool.size()}, checkedin={pool.checkedin()}, checkedout={pool.checkedout()}, overflow={pool.overflow()}", flush=True)
        async with get_async_db() as session:
            result = await session.execute(
                select(MobileRecording)
                .where(MobileRecording.status == 'pending')
                .order_by(MobileRecording.uploaded_at.asc())
                .limit(5)
            )
            recordings = result.scalars().all()

        if not recordings:
            return 0

        print(f"\n📱 Found {len(recordings)} pending mobile recordings")

        processed = 0
        for rec in recordings:
            success = await self.process_recording(
                rec_id=rec.id,
                operator_id=rec.operator_id,
                user_id=rec.user_id,
                file_path=rec.file_path,
                original_name=rec.original_name,
                uploaded_at=rec.uploaded_at
            )
            if success:
                processed += 1

        return processed

    async def run(self):
        """Main loop - runs forever, checking for pending recordings"""
        self.running = True

        print(f"\n{'='*60}")
        print(f"📱 MOBILE CALL UPDATER STARTED")
        print(f"⏰ Checking every {MOBILE_CHECK_INTERVAL} seconds")
        print(f"{'='*60}\n")

        while self.running:
            try:
                print(f"📱 [DEBUG] Checking for pending recordings...", flush=True)
                count = await self.check_and_process()
                print(f"📱 [DEBUG] Processed: {count}", flush=True)
            except Exception as e:
                print(f"❌ Mobile updater error: {e}", flush=True)
                import traceback
                traceback.print_exc()

            if self.running:
                await asyncio.sleep(MOBILE_CHECK_INTERVAL)

    def stop(self):
        """Stop the updater"""
        self.running = False
        print("🛑 Mobile call updater stopping...")


async def run_mobile_updater():
    """Entry point for mobile call updater background task"""
    updater = MobileCallUpdater()
    await updater.run()
