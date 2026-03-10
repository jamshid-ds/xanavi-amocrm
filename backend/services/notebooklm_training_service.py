#!/usr/bin/env python3
"""
NotebookLM Training Service - Generate training content from low-score calls

This service:
1. Finds calls with low objection handling scores
2. Generates training content (audio dialogue examples, video instructions) via NotebookLM
3. Saves media files to backend/media/trainings/{training_type_id}/
4. Updates training_types.content_blocks with generated content

Author: AI Team
Created: 2026-03-09
"""

import asyncio
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Dict, Any
import json

from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from backend.services.notebooklm_service import (
    NotebookLMService,
    get_notebooklm_service,
    NOTEBOOKLM_AVAILABLE,
    NOTEBOOKLM_LANGUAGES
)

# Import NotebookLM client and types for direct use with async context
if NOTEBOOKLM_AVAILABLE:
    from notebooklm import NotebookLMClient
    from notebooklm.rpc.types import AudioFormat, VideoFormat, VideoStyle
else:
    NotebookLMClient = None
    AudioFormat = None
    VideoFormat = None
    VideoStyle = None

# Media storage directory
MEDIA_DIR = Path(__file__).parent.parent / "media" / "trainings"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


@dataclass
class LowScoreCall:
    """Call with low objection handling score"""
    call_id: int
    transcription: str
    category_id: int
    category_name: str
    category_name_ru: Optional[str]
    handling_score: int
    operator_name: Optional[str]
    objection_text: Optional[str]
    recommendation: Optional[str]


@dataclass
class GeneratedContent:
    """Result of NotebookLM content generation"""
    training_type_id: int
    audio_path: Optional[str] = None
    audio_url: Optional[str] = None
    video_path: Optional[str] = None
    video_url: Optional[str] = None
    notebook_id: Optional[str] = None
    error: Optional[str] = None


class NotebookLMTrainingService:
    """
    Service for generating training content from calls with low objection handling scores.

    Workflow:
    1. Find calls with handling_score < threshold
    2. Extract transcriptions and category context
    3. Generate audio (dialogue example) or video (instruction) via NotebookLM
    4. Save media files locally
    5. Update training_types.content_blocks
    """

    MAX_RETRIES = 3
    RETRY_DELAYS = [5, 15, 30]  # seconds

    def __init__(self, score_threshold: int = 70):
        self.score_threshold = score_threshold
        self.notebooklm: Optional[NotebookLMService] = None
        self._initialized = False

    async def initialize(self) -> bool:
        """Initialize NotebookLM client"""
        if not NOTEBOOKLM_AVAILABLE:
            print("NotebookLM library not installed")
            return False

        try:
            self.notebooklm = await get_notebooklm_service()
            self._initialized = self.notebooklm.is_available()
            return self._initialized
        except Exception as e:
            print(f"Failed to initialize NotebookLM: {e}")
            return False

    def is_available(self) -> bool:
        """Check if service is ready"""
        return self._initialized and self.notebooklm is not None

    async def find_low_score_calls(
        self,
        session: AsyncSession,
        user_id: int,
        category_id: Optional[int] = None,
        threshold: Optional[int] = None,
        limit: int = 10
    ) -> List[LowScoreCall]:
        """
        Find calls with low objection handling scores.

        Args:
            session: Database session
            user_id: Owner user ID
            category_id: Filter by specific category (optional)
            threshold: Score threshold (default: self.score_threshold)
            limit: Max number of results

        Returns:
            List of LowScoreCall objects
        """
        from backend.db.models.objection import ObjectionInstance, ObjectionCategory
        from backend.db.models.call import Call

        threshold = threshold or self.score_threshold

        # Build query
        query = (
            select(
                ObjectionInstance.call_id,
                Call.transcription,
                ObjectionInstance.category_id,
                ObjectionCategory.name,
                ObjectionCategory.name_ru,
                ObjectionInstance.handling_score,
                Call.operator_name,
                ObjectionInstance.objection_text,
                ObjectionCategory.recommendation
            )
            .join(Call, Call.id == ObjectionInstance.call_id)
            .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
            .where(
                and_(
                    ObjectionInstance.user_id == user_id,
                    ObjectionInstance.handling_score < threshold,
                    Call.transcription.isnot(None),
                    Call.transcription != ""
                )
            )
        )

        if category_id:
            query = query.where(ObjectionInstance.category_id == category_id)

        query = query.order_by(ObjectionInstance.handling_score.asc()).limit(limit)

        result = await session.execute(query)
        rows = result.all()

        return [
            LowScoreCall(
                call_id=row[0],
                transcription=row[1],
                category_id=row[2],
                category_name=row[3],
                category_name_ru=row[4],
                handling_score=row[5],
                operator_name=row[6],
                objection_text=row[7],
                recommendation=row[8]
            )
            for row in rows
        ]

    async def generate_training_content(
        self,
        session: AsyncSession,
        user_id: int,
        training_type_id: int,
        call_ids: List[int],
        language: str = "ru",
        generate_audio: bool = True,
        generate_video: bool = False,
        on_progress: Optional[callable] = None
    ) -> GeneratedContent:
        """
        Generate training content from selected calls.

        Args:
            session: Database session
            user_id: Owner user ID
            training_type_id: Target training type to update
            call_ids: List of call IDs to use as source material
            language: Target language (ru, en, etc.)
            generate_audio: Generate dialogue example audio
            generate_video: Generate instruction video
            on_progress: Progress callback (percent, message)

        Returns:
            GeneratedContent with paths to generated files
        """
        result = GeneratedContent(training_type_id=training_type_id)

        def progress(percent: int, message: str):
            if on_progress:
                on_progress(percent, message)
            print(f"[{percent}%] {message}")

        # Initialize NotebookLM if needed
        progress(5, "Initializing NotebookLM...")
        if not self._initialized:
            success = await self.initialize()
            if not success:
                result.error = "NotebookLM not available"
                return result

        # Fetch calls with their objection data
        progress(10, "Fetching call data...")
        calls = await self._fetch_calls_with_context(session, user_id, call_ids)

        if not calls:
            result.error = "No calls found with the specified IDs"
            return result

        # Get category info from first call
        category_name = calls[0].category_name_ru or calls[0].category_name
        recommendation = calls[0].recommendation or ""

        # Fetch training type info
        from backend.db.models.training_type import TrainingType

        tt_result = await session.execute(
            select(TrainingType).where(
                TrainingType.id == training_type_id,
                TrainingType.user_id == user_id
            )
        )
        training_type = tt_result.scalar_one_or_none()

        if not training_type:
            result.error = "Training type not found"
            return result

        # Create output directory
        output_dir = MEDIA_DIR / str(training_type_id)
        output_dir.mkdir(parents=True, exist_ok=True)

        try:
            # Generate audio (dialogue example)
            if generate_audio:
                progress(20, "Generating audio dialogue example...")
                result.audio_path = await self._generate_audio(
                    calls=calls,
                    category_name=category_name,
                    recommendation=recommendation,
                    output_dir=output_dir,
                    language=language,
                    training_title=training_type.name
                )
                if result.audio_path:
                    result.audio_url = f"/api/notebooklm/media/{training_type_id}/audio/dialogue.mp3"
                    progress(60, "Audio generated successfully")

            # Generate video (instruction)
            if generate_video:
                progress(65, "Generating video instruction...")
                result.video_path = await self._generate_video(
                    calls=calls,
                    category_name=category_name,
                    recommendation=recommendation,
                    output_dir=output_dir,
                    training_title=training_type.name
                )
                if result.video_path:
                    result.video_url = f"/api/notebooklm/media/{training_type_id}/video/instruction.mp4"
                    progress(90, "Video generated successfully")

            # Update training_types.content_blocks
            progress(95, "Updating training type...")
            await self._update_training_type_content(
                session=session,
                training_type=training_type,
                result=result,
                source_calls=call_ids
            )

            progress(100, "Generation complete")

        except Exception as e:
            result.error = str(e)
            print(f"Generation error: {e}")
            import traceback
            traceback.print_exc()

        return result

    async def _fetch_calls_with_context(
        self,
        session: AsyncSession,
        user_id: int,
        call_ids: List[int]
    ) -> List[LowScoreCall]:
        """Fetch full call data with objection context"""
        from backend.db.models.objection import ObjectionInstance, ObjectionCategory
        from backend.db.models.call import Call

        result = await session.execute(
            select(
                ObjectionInstance.call_id,
                Call.transcription,
                ObjectionInstance.category_id,
                ObjectionCategory.name,
                ObjectionCategory.name_ru,
                ObjectionInstance.handling_score,
                Call.operator_name,
                ObjectionInstance.objection_text,
                ObjectionCategory.recommendation
            )
            .join(Call, Call.id == ObjectionInstance.call_id)
            .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
            .where(
                ObjectionInstance.call_id.in_(call_ids),
                Call.user_id == user_id
            )
        )
        rows = result.all()

        return [
            LowScoreCall(
                call_id=row[0],
                transcription=row[1],
                category_id=row[2],
                category_name=row[3],
                category_name_ru=row[4],
                handling_score=row[5],
                operator_name=row[6],
                objection_text=row[7],
                recommendation=row[8]
            )
            for row in rows
        ]

    def _build_audio_document(
        self,
        calls: List[LowScoreCall],
        category_name: str,
        recommendation: str
    ) -> str:
        """
        Build document for AUDIO generation (short dialogue example).
        NotebookLM will create a short dialogue with 2 voices - client and operator.
        """
        # Get objection text from calls
        objection_examples = []
        for call in calls[:3]:
            if call.objection_text:
                objection_examples.append(call.objection_text)

        objection_text = objection_examples[0] if objection_examples else category_name

        content = f"""# СТРОГОЕ ЗАДАНИЕ: Короткий диалог на русском языке

## КРИТИЧЕСКИ ВАЖНО - ОБЯЗАТЕЛЬНЫЕ ТРЕБОВАНИЯ:
1. ЯЗЫК: Только РУССКИЙ язык. Весь диалог на русском.
2. ДЛИТЕЛЬНОСТЬ: Максимум 1 минута. Это короткий диалог, НЕ лекция.
3. ФОРМАТ: Ролевая игра - один голос клиент, второй голос оператор.
4. ТЕМА: Только возражение "{category_name}". Ничего больше.

## ЧТО НУЖНО СОЗДАТЬ:
Короткий диалог (30-60 секунд) между клиентом и оператором колл-центра.
Клиент говорит: "{objection_text}"
Оператор правильно обрабатывает это возражение.

## СЦЕНАРИЙ ДИАЛОГА (следуй точно):

**Клиент**: "{objection_text}"

**Оператор**: Принимает возражение, не спорит. Например: "Понимаю вас, вопрос цены важен..."

**Клиент**: Короткий ответ или уточнение.

**Оператор**: Показывает ценность, объясняет выгоду. 2-3 предложения максимум.

**Клиент**: Соглашается или задаёт вопрос.

**Оператор**: Закрывает на следующий шаг.

## ТЕХНИКА ОБРАБОТКИ:
{recommendation or 'Принять → Уточнить → Показать ценность → Закрыть'}

## ЗАПРЕЩЕНО:
- НЕ делай лекцию или обучение
- НЕ объясняй технику обработки
- НЕ говори на английском
- НЕ делай длинные монологи
- НЕ добавляй вступление или заключение

## РЕЗУЛЬТАТ:
Простой, естественный диалог на русском языке, 30-60 секунд.
Два голоса: клиент и оператор. Никаких комментариев или объяснений.
"""

        return content

    def _build_video_document(
        self,
        calls: List[LowScoreCall],
        category_name: str,
        recommendation: str
    ) -> str:
        """
        Build document for VIDEO generation (short instruction for specific objection).
        NotebookLM will create a short instructional video.
        """
        # Get objection examples from calls
        objection_examples = []
        for call in calls[:3]:
            if call.objection_text:
                objection_examples.append(f'"{call.objection_text}"')

        examples_text = ", ".join(objection_examples[:3]) if objection_examples else f'"{category_name}"'

        content = f"""# СТРОГОЕ ЗАДАНИЕ: Короткая инструкция на русском языке

## КРИТИЧЕСКИ ВАЖНО - ОБЯЗАТЕЛЬНЫЕ ТРЕБОВАНИЯ:
1. ЯЗЫК: Только РУССКИЙ язык. Вся инструкция на русском.
2. ДЛИТЕЛЬНОСТЬ: Максимум 3 минуты. Это краткая инструкция, НЕ лекция.
3. ТЕМА: Только возражение "{category_name}". Ничего больше.
4. ФОРМАТ: Практическая инструкция с конкретными примерами фраз.

## О ЧЁМ ИНСТРУКЦИЯ:
Как оператору колл-центра обрабатывать возражение "{category_name}".

## Примеры как клиенты формулируют это возражение:
{examples_text}

## СТРУКТУРА ИНСТРУКЦИИ (следуй точно):

### 1. Что это за возражение (15 сек)
Кратко: клиент говорит "{category_name}" потому что [причина].

### 2. Техника обработки (1.5 мин)
{recommendation or '''
Шаг 1: ПРИНЯТЬ - не спорьте
Фраза: "Понимаю, вопрос цены важен"

Шаг 2: УТОЧНИТЬ - задайте вопрос
Фраза: "С чем сравниваете?"

Шаг 3: ЦЕННОСТЬ - покажите выгоду
Фраза: "Если посчитать экономию за год..."

Шаг 4: ЗАКРЫТЬ - следующий шаг
Фраза: "Давайте посчитаем вместе"
'''}

### 3. Готовые фразы для запоминания (1 мин)
- "Понимаю вас, давайте разберёмся..."
- "Подскажите, что для вас важнее всего?"
- "Если посмотреть на это с другой стороны..."

### 4. Главное правило (15 сек)
Не спорьте с клиентом. Покажите ценность.

## ЗАПРЕЩЕНО:
- НЕ давай общую теорию продаж
- НЕ говори про другие возражения
- НЕ делай длинные объяснения
- НЕ говори на английском
- НЕ добавляй историю или вступление

## РЕЗУЛЬТАТ:
Краткая, практическая инструкция на русском языке, 2-3 минуты.
Конкретные фразы, которые оператор может использовать сразу.
"""

        return content

    async def _generate_audio(
        self,
        calls: List[LowScoreCall],
        category_name: str,
        recommendation: str,
        output_dir: Path,
        language: str,
        training_title: str
    ) -> Optional[str]:
        """Generate dialogue example audio via NotebookLM"""
        try:
            # Build content document
            content = self._build_audio_document(calls, category_name, recommendation)
            title = f"Диалог: {training_title}"
            lang_code = NOTEBOOKLM_LANGUAGES.get(language, "ru-RU")

            # Initialize client and use within async context
            print(f"[NotebookLM] Initializing client...")
            client = await NotebookLMClient.from_storage()

            async with client:
                # Create notebook
                print(f"[NotebookLM] Creating notebook: {title}")
                notebook = await client.notebooks.create(title)
                print(f"[NotebookLM] Notebook created: {notebook.id}")

                # Add content (title is required before content)
                print(f"[NotebookLM] Adding content ({len(content)} chars)...")
                await client.sources.add_text(
                    notebook.id,
                    title,  # Source title
                    content,  # Source content
                    wait=True
                )
                print(f"[NotebookLM] Content added")

                # Generate audio with Russian language, BRIEF format
                # Note: audio_length is English-only, so we don't use it
                print(f"[NotebookLM] Generating audio (lang=ru-RU, format=BRIEF)...")
                status = await client.artifacts.generate_audio(
                    notebook.id,
                    language="ru-RU",
                    audio_format=AudioFormat.BRIEF,
                    instructions="Создай короткий диалог между клиентом и оператором. Максимум 1 минута."
                )
                print(f"[NotebookLM] Audio generation started, task_id={status.task_id}")

                # Wait for completion (NotebookLM takes 10-15 min, set timeout to 20 min)
                print(f"[NotebookLM] Waiting for completion (timeout: 20 min)...")
                await client.artifacts.wait_for_completion(notebook.id, status.task_id, timeout=1200)
                print(f"[NotebookLM] Audio generation complete")

                # Download
                audio_dir = output_dir / "audio"
                audio_dir.mkdir(exist_ok=True)
                audio_path = audio_dir / "dialogue.mp3"

                print(f"[NotebookLM] Downloading audio to {audio_path}...")
                await client.artifacts.download_audio(notebook.id, str(audio_path))
                print(f"[NotebookLM] Audio downloaded successfully")

            return str(audio_path)

        except Exception as e:
            print(f"[NotebookLM] Audio generation failed: {e}")
            import traceback
            traceback.print_exc()
            return None

    async def _generate_video(
        self,
        calls: List[LowScoreCall],
        category_name: str,
        recommendation: str,
        output_dir: Path,
        training_title: str
    ) -> Optional[str]:
        """Generate instruction video via NotebookLM"""
        try:
            # Build content document
            content = self._build_video_document(calls, category_name, recommendation)
            title = f"Инструкция: {training_title}"

            # Initialize client and use within async context
            print(f"[NotebookLM] Initializing client...")
            client = await NotebookLMClient.from_storage()

            async with client:
                # Create notebook
                print(f"[NotebookLM] Creating notebook: {title}")
                notebook = await client.notebooks.create(title)
                print(f"[NotebookLM] Notebook created: {notebook.id}")

                # Add content (title is required before content)
                print(f"[NotebookLM] Adding content ({len(content)} chars)...")
                await client.sources.add_text(
                    notebook.id,
                    title,  # Source title
                    content,  # Source content
                    wait=True
                )
                print(f"[NotebookLM] Content added")

                # Generate video with Russian language, BRIEF format, WHITEBOARD style
                print(f"[NotebookLM] Generating video (lang=ru-RU, format=BRIEF, style=WHITEBOARD)...")
                status = await client.artifacts.generate_video(
                    notebook.id,
                    language="ru-RU",
                    video_format=VideoFormat.BRIEF,
                    video_style=VideoStyle.WHITEBOARD,
                    instructions="Краткая инструкция по обработке возражения. Максимум 3 минуты."
                )
                print(f"[NotebookLM] Video generation started, task_id={status.task_id}")

                # Wait for completion (NotebookLM takes 10-15 min, set timeout to 20 min)
                print(f"[NotebookLM] Waiting for completion (timeout: 20 min)...")
                await client.artifacts.wait_for_completion(notebook.id, status.task_id, timeout=1200)
                print(f"[NotebookLM] Video generation complete")

                # Download
                video_dir = output_dir / "video"
                video_dir.mkdir(exist_ok=True)
                video_path = video_dir / "instruction.mp4"

                print(f"[NotebookLM] Downloading video to {video_path}...")
                await client.artifacts.download_video(notebook.id, str(video_path))
                print(f"[NotebookLM] Video downloaded successfully")

            return str(video_path)

        except Exception as e:
            print(f"[NotebookLM] Video generation failed: {e}")
            import traceback
            traceback.print_exc()
            return None

    async def _with_retry(self, operation_name: str, operation, *args, **kwargs):
        """Execute operation with retry logic for unreliable API"""
        last_error = None

        for attempt, delay in enumerate(self.RETRY_DELAYS):
            try:
                return await operation(*args, **kwargs)
            except Exception as e:
                last_error = e
                error_msg = str(e).lower()

                # Don't retry for certain errors
                if "not found" in error_msg or "unauthorized" in error_msg:
                    raise

                print(f"[NotebookLM] {operation_name} attempt {attempt + 1} failed: {e}")

                if attempt < len(self.RETRY_DELAYS) - 1:
                    print(f"[NotebookLM] Retrying in {delay} seconds...")
                    await asyncio.sleep(delay)

        raise Exception(f"All {len(self.RETRY_DELAYS)} attempts failed for {operation_name}: {last_error}")

    async def _update_training_type_content(
        self,
        session: AsyncSession,
        training_type,
        result: GeneratedContent,
        source_calls: List[int]
    ):
        """Update training_types.content_blocks with generated media"""
        content_blocks = training_type.content_blocks or []

        timestamp = datetime.utcnow().isoformat()

        # Remove existing NotebookLM-generated content
        content_blocks = [
            b for b in content_blocks
            if b.get("source") != "notebooklm"
        ]

        # Add audio block
        if result.audio_path:
            content_blocks.insert(0, {
                "id": "notebooklm_audio",
                "type": "audio",
                "title": "Пример правильного диалога",
                "description": "Аудио-пример идеальной обработки возражения (клиент + оператор)",
                "duration": "~5 мин",
                "url": result.audio_url,
                "path": result.audio_path,
                "source": "notebooklm",
                "generated_at": timestamp,
                "source_calls": source_calls
            })

        # Add video block
        if result.video_path:
            content_blocks.insert(0, {
                "id": "notebooklm_video",
                "type": "video",
                "title": "Инструкция по технике",
                "description": "Видео-разбор техники обработки возражения",
                "duration": "~10 мин",
                "url": result.video_url,
                "path": result.video_path,
                "source": "notebooklm",
                "generated_at": timestamp,
                "source_calls": source_calls
            })

        training_type.content_blocks = content_blocks
        await session.commit()


# Singleton instance
_service: Optional[NotebookLMTrainingService] = None


async def get_notebooklm_training_service() -> NotebookLMTrainingService:
    """Get NotebookLM training service singleton"""
    global _service
    if _service is None:
        _service = NotebookLMTrainingService()
    return _service
