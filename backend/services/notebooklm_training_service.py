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
        Build document for AUDIO generation (dialogue example).
        NotebookLM will create a dialogue with 2 voices simulating client-operator conversation.
        """
        content = f"""# ЗАДАНИЕ: Создай пример идеального диалога

Создай аудио-диалог между клиентом и оператором колл-центра.
Клиент высказывает возражение "{category_name}".
Оператор должен профессионально и успешно обработать это возражение.

## Формат
- Диалог должен быть естественным и реалистичным
- Клиент начинает с возражения
- Оператор использует правильную технику обработки
- Диалог заканчивается согласием клиента

## Контекст: примеры ПЛОХОЙ обработки (как НЕ надо делать)

Ниже приведены реальные звонки с низкими оценками. Покажи как ПРАВИЛЬНО нужно было обработать:

"""

        for i, call in enumerate(calls[:3], 1):  # Max 3 examples
            content += f"""
### Пример {i} (Оценка: {call.handling_score}/100)
Оператор: {call.operator_name or 'Неизвестен'}
Возражение клиента: "{call.objection_text or 'не указано'}"

Фрагмент транскрипции:
```
{call.transcription[:1500] if call.transcription else 'Нет транскрипции'}
```

"""

        content += f"""
## Рекомендуемая техника обработки

{recommendation or 'Стандартная техника: принять возражение, уточнить, переформулировать, показать ценность, закрыть.'}

## Структура ПРАВИЛЬНОГО диалога

1. **Клиент**: Высказывает возражение
2. **Оператор**: Принимает возражение (не спорит)
3. **Оператор**: Задаёт уточняющий вопрос
4. **Клиент**: Отвечает
5. **Оператор**: Переформулирует проблему
6. **Оператор**: Показывает ценность/выгоду
7. **Клиент**: Соглашается или задаёт дополнительный вопрос
8. **Оператор**: Закрывает на следующий шаг

Создай живой, естественный диалог на русском языке.
"""

        return content

    def _build_video_document(
        self,
        calls: List[LowScoreCall],
        category_name: str,
        recommendation: str
    ) -> str:
        """
        Build document for VIDEO generation (instruction/tutorial).
        NotebookLM will create an instructional video explaining the technique.
        """
        content = f"""# Обучающий материал: {category_name}

## Что это за возражение

"{category_name}" - одно из частых возражений в продажах.
Клиент выражает сомнение или несогласие, которое оператор должен грамотно обработать.

## Типичные ошибки операторов

На основе анализа реальных звонков с низкими оценками выявлены следующие ошибки:

"""

        errors = set()
        for call in calls[:5]:
            if call.handling_score < 50:
                errors.add("Игнорирование возражения клиента")
            if call.handling_score < 60:
                errors.add("Отсутствие уточняющих вопросов")
            if call.handling_score < 70:
                errors.add("Прямой спор с клиентом")
                errors.add("Неумение переформулировать")

        for error in errors:
            content += f"- {error}\n"

        content += f"""

## Примеры из реальных звонков

"""

        for i, call in enumerate(calls[:2], 1):
            content += f"""
### Звонок {i} (Оценка: {call.handling_score}/100)
Возражение: "{call.objection_text or category_name}"

Фрагмент (что пошло не так):
```
{call.transcription[:800] if call.transcription else 'Нет данных'}
```

"""

        content += f"""
## Правильная техника обработки

{recommendation or '''
1. **Принять** - Покажите, что услышали клиента
   - "Понимаю вас..."
   - "Да, это важный вопрос..."

2. **Уточнить** - Задайте вопрос
   - "Подскажите, с чем сравниваете?"
   - "Что именно вызывает сомнения?"

3. **Переформулировать** - Измените угол зрения
   - Цена → инвестиция
   - Дорого → экономия в долгосрочной перспективе

4. **Доказать** - Приведите факты
   - Кейсы других клиентов
   - Конкретные цифры ROI

5. **Закрыть** - Предложите следующий шаг
   - "Давайте посчитаем выгоду для вас..."
   - "Предлагаю обсудить детали..."
'''}

## Примеры эффективных фраз

### Принятие возражения:
- "Понимаю, вопрос бюджета важен для любого бизнеса"
- "Ценю вашу прямоту, давайте разберёмся"

### Уточняющие вопросы:
- "С чем сравниваете наше предложение?"
- "Какой бюджет вы закладывали на это решение?"

### Переформулирование:
- "Если посмотреть на стоимость владения за год..."
- "Давайте посчитаем, сколько вы сэкономите"

## Итоги

Успешная обработка возражения "{category_name}" требует:
1. Не спорить с клиентом
2. Проявлять эмпатию
3. Задавать правильные вопросы
4. Показывать ценность, а не цену
5. Уверенно вести к следующему шагу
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

            # Create notebook
            title = f"Диалог: {training_title}"
            notebook = await self._with_retry(
                "create_notebook",
                self.notebooklm.client.notebooks.create,
                title
            )

            # Add content
            await self._with_retry(
                "add_text",
                self.notebooklm.client.sources.add_text,
                notebook.id,
                content,
                wait=True
            )

            # Generate audio
            lang_code = NOTEBOOKLM_LANGUAGES.get(language, "ru-RU")

            status = await self._with_retry(
                "generate_audio",
                self.notebooklm.client.artifacts.generate_audio,
                notebook.id,
                format="deep-dive",  # More conversational
                language=lang_code,
                instructions="Создай диалог между клиентом и оператором. Один голос - клиент, второй - оператор."
            )

            # Wait for completion
            await self.notebooklm.client.artifacts.wait_for_completion(
                notebook.id,
                status.task_id
            )

            # Download
            audio_dir = output_dir / "audio"
            audio_dir.mkdir(exist_ok=True)
            audio_path = audio_dir / "dialogue.mp3"

            await self.notebooklm.client.artifacts.download_audio(
                notebook.id,
                str(audio_path)
            )

            return str(audio_path)

        except Exception as e:
            print(f"Audio generation failed: {e}")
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

            # Create notebook
            title = f"Инструкция: {training_title}"
            notebook = await self._with_retry(
                "create_notebook",
                self.notebooklm.client.notebooks.create,
                title
            )

            # Add content
            await self._with_retry(
                "add_text",
                self.notebooklm.client.sources.add_text,
                notebook.id,
                content,
                wait=True
            )

            # Generate video
            status = await self._with_retry(
                "generate_video",
                self.notebooklm.client.artifacts.generate_video,
                notebook.id,
                style="whiteboard"
            )

            # Wait for completion
            await self.notebooklm.client.artifacts.wait_for_completion(
                notebook.id,
                status.task_id
            )

            # Download
            video_dir = output_dir / "video"
            video_dir.mkdir(exist_ok=True)
            video_path = video_dir / "instruction.mp4"

            await self.notebooklm.client.artifacts.download_video(
                notebook.id,
                str(video_path)
            )

            return str(video_path)

        except Exception as e:
            print(f"Video generation failed: {e}")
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
