"""
Training Recommender Service — Smart weakness analysis + content generation

Analyzes each operator's call quality scores relative to team average,
identifies weak areas, and generates personalized training content via Gemini + NotebookLM.
"""

import json
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional, Dict, Any

from sqlalchemy import select, func, and_, or_, case
from sqlalchemy.ext.asyncio import AsyncSession

from backend.gemini_client import get_gemini_client


# ── Constants ────────────────────────────────────────────────────────────────

BLOCK_MAX = {
    "opening": 10,
    "discovery": 25,
    "presentation": 30,
    "objection": 20,
    "closing": 15,
}

BLOCK_NAMES_RU = {
    "opening": "Открытие / Установление контакта",
    "discovery": "Диагностика потребностей",
    "presentation": "Презентация решения",
    "objection": "Работа с возражениями",
    "closing": "Закрытие / Следующий шаг",
}

BLOCK_CRITERIA_RU = {
    "opening": [
        "Приветствие и представление (имя, компания)",
        "Проверка удобства времени / цели звонка",
        "Дружелюбный, уверенный тон",
        "Создание контекста / ценности в 1-2 фразах",
    ],
    "discovery": [
        "Структурные вопросы (ситуация → проблема → влияние → потребность)",
        "Выяснение ролей и критериев принятия решения",
        "Квантование боли/ценности (сроки, бюджеты, KPI)",
        "Активное слушание: перефразирование, уточнения",
        "Итоговое резюме / подтверждение понимания",
    ],
    "presentation": [
        "Связка «потребность → фича → бизнес-выгода»",
        "Персонализация под отрасль/роль/стек клиента",
        "Конкретика: примеры, цифры, кейсы",
        "Проверка понимания (контрольные вопросы)",
    ],
    "objection": [
        "Выявление истинного возражения (root cause)",
        "Эмпатия / валидирование + структурированный ответ",
        "Релевантные доказательства (кейсы, цифры, гарантии)",
        "Проверка снятия возражения и движение вперёд",
    ],
    "closing": [
        "Чёткий call-to-action и следующий шаг",
        "Конкретика: дата/время, ответственные, формат",
        "Подтверждение ценности перед закрытием",
        "Подтверждение способов связи / follow-up",
    ],
}

GAP_THRESHOLD = 15  # percentage points below team average to be "weak" (relative)
ABSOLUTE_THRESHOLD = 50  # below this % = always weak regardless of team average

MEDIA_DIR = Path(__file__).parent.parent / "media" / "trainings"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


# ── Data classes ─────────────────────────────────────────────────────────────

@dataclass
class CallEvidence:
    call_id: int
    call_date: Optional[int]
    score: float
    evidence_quotes: List[str] = field(default_factory=list)
    coaching_tips: List[str] = field(default_factory=list)


@dataclass
class ObjectionEvidence:
    call_id: int
    call_date: Optional[int]
    handling_score: int
    objection_text: str
    recommendation: Optional[str] = None


@dataclass
class Weakness:
    type: str  # "quality_block" or "objection_category"
    block: Optional[str] = None  # opening/discovery/...
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    operator_score: float = 0
    operator_pct: float = 0
    team_avg_pct: float = 0
    max_possible: float = 0
    gap_pct: float = 0
    evidence: List[Any] = field(default_factory=list)


@dataclass
class OperatorRecommendation:
    operator_id: int
    operator_name: str
    calls_count: int
    avg_total: float
    weaknesses: List[Weakness] = field(default_factory=list)


# ── Service ──────────────────────────────────────────────────────────────────

class TrainingRecommenderService:

    async def get_team_recommendations(
        self,
        session: AsyncSession,
        team_id: int,
        user_id: int,
        days: int = 30,
        min_calls: int = 5,
    ) -> Dict[str, Any]:
        """
        Analyze all operators in a team and return weakness recommendations.
        """
        from backend.db.models.operator import Operator
        from backend.db.models.call import Call
        from backend.db.models.quality import CallQualityScore

        cutoff = int((datetime.utcnow() - timedelta(days=days)).timestamp())

        # 1. Get team operators
        ops_result = await session.execute(
            select(Operator.id, Operator.name, Operator.last_name)
            .where(Operator.team_id == team_id, Operator.is_active == True)
        )
        operators = ops_result.all()
        if not operators:
            return {"audio_available": self._check_notebooklm(), "team_avg": {}, "operators": []}

        # 2. For each operator, get quality scores
        all_scores = {}  # op_id -> [{block_scores}]
        for op in operators:
            op_id, op_name, op_last = op
            result = await session.execute(
                select(
                    CallQualityScore.opening_score,
                    CallQualityScore.discovery_score,
                    CallQualityScore.presentation_score,
                    CallQualityScore.objection_score,
                    CallQualityScore.closing_score,
                    CallQualityScore.total_score,
                    CallQualityScore.opening_data,
                    CallQualityScore.discovery_data,
                    CallQualityScore.presentation_data,
                    CallQualityScore.objection_data,
                    CallQualityScore.closing_data,
                    Call.id,
                    Call.call_created_at,
                )
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(
                    Call.user_id == user_id,
                    or_(Call.operator_id == op_id, Call.operator_name == op_name),
                    Call.call_created_at >= cutoff,
                )
                .order_by(Call.call_created_at.desc())
            )
            rows = result.all()
            all_scores[op_id] = rows

        # 3. Compute team averages per block (only operators with >= min_calls)
        team_block_sums = {b: 0.0 for b in BLOCK_MAX}
        team_count = 0
        for op_id, rows in all_scores.items():
            if len(rows) < min_calls:
                continue
            team_count += 1
            for b in BLOCK_MAX:
                col_idx = list(BLOCK_MAX.keys()).index(b)
                avg = sum(r[col_idx] or 0 for r in rows) / len(rows)
                team_block_sums[b] += avg

        team_avg = {}
        for b, mx in BLOCK_MAX.items():
            if team_count > 0:
                raw_avg = team_block_sums[b] / team_count
                team_avg[b] = round(raw_avg / mx * 100, 1)
            else:
                team_avg[b] = 50.0  # fallback

        # 4. For each operator, find weaknesses
        recommendations = []
        for op in operators:
            op_id, op_name, op_last = op
            rows = all_scores.get(op_id, [])
            if len(rows) < min_calls:
                continue

            full_name = f"{op_name} {op_last or ''}".strip()
            avg_total = round(sum(r[5] or 0 for r in rows) / len(rows), 1)

            weaknesses = []
            for b, mx in BLOCK_MAX.items():
                col_idx = list(BLOCK_MAX.keys()).index(b)
                op_avg = sum(r[col_idx] or 0 for r in rows) / len(rows)
                op_pct = round(op_avg / mx * 100, 1)
                t_pct = team_avg.get(b, 50)

                # Weak if: below absolute threshold OR significantly below team
                is_weak = op_pct < ABSOLUTE_THRESHOLD or op_pct < t_pct - GAP_THRESHOLD
                if is_weak:
                    # Get worst calls for evidence
                    sorted_rows = sorted(rows, key=lambda r: r[col_idx] or 0)
                    evidence = []
                    data_col_idx = col_idx + 6  # *_data columns start at index 6
                    for r in sorted_rows[:3]:
                        block_data = r[data_col_idx]
                        quotes = []
                        tips = []
                        if isinstance(block_data, dict):
                            quotes = block_data.get("evidence", [])[:2]
                            tips = block_data.get("coaching", [])[:2]
                        elif isinstance(block_data, str):
                            try:
                                parsed = json.loads(block_data)
                                quotes = parsed.get("evidence", [])[:2]
                                tips = parsed.get("coaching", [])[:2]
                            except (json.JSONDecodeError, AttributeError):
                                pass
                        evidence.append(CallEvidence(
                            call_id=r[11],  # Call.id
                            call_date=r[12],  # Call.call_created_at
                            score=r[col_idx] or 0,
                            evidence_quotes=quotes,
                            coaching_tips=tips,
                        ))

                    weaknesses.append(Weakness(
                        type="quality_block",
                        block=b,
                        operator_score=round(op_avg, 1),
                        operator_pct=op_pct,
                        team_avg_pct=t_pct,
                        max_possible=mx,
                        gap_pct=round(t_pct - op_pct, 1),
                        evidence=evidence,
                    ))

            # 4b. If objection block is weak, drill into categories
            obj_weakness = next((w for w in weaknesses if w.block == "objection"), None)
            if obj_weakness:
                cat_weaknesses = await self._get_objection_category_weaknesses(
                    session, user_id, op_id, op_name, team_id, cutoff, operators
                )
                weaknesses.extend(cat_weaknesses)

            # Sort by gap descending, limit to top 5
            weaknesses.sort(key=lambda w: w.gap_pct, reverse=True)
            weaknesses = weaknesses[:5]

            if weaknesses:
                recommendations.append(OperatorRecommendation(
                    operator_id=op_id,
                    operator_name=full_name,
                    calls_count=len(rows),
                    avg_total=avg_total,
                    weaknesses=weaknesses,
                ))

        # Sort operators by avg_total ascending (weakest first)
        recommendations.sort(key=lambda r: r.avg_total)

        return {
            "audio_available": self._check_notebooklm(),
            "team_avg": {f"{b}_pct": v for b, v in team_avg.items()},
            "operators": [self._serialize_recommendation(r) for r in recommendations],
        }

    async def _get_objection_category_weaknesses(
        self,
        session: AsyncSession,
        user_id: int,
        op_id: int,
        op_name: str,
        team_id: int,
        cutoff: int,
        all_operators: list,
    ) -> List[Weakness]:
        """Drill into objection categories for a specific operator."""
        from backend.db.models.objection import ObjectionInstance, ObjectionCategory
        from backend.db.models.call import Call
        from backend.db.models.operator import Operator

        # Get operator's objection scores by category
        op_result = await session.execute(
            select(
                ObjectionInstance.category_id,
                ObjectionCategory.name,
                ObjectionCategory.name_ru,
                func.avg(ObjectionInstance.handling_score),
                func.count(ObjectionInstance.id),
            )
            .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(
                ObjectionInstance.user_id == user_id,
                or_(Call.operator_id == op_id, Call.operator_name == op_name),
                Call.call_created_at >= cutoff,
            )
            .group_by(ObjectionInstance.category_id, ObjectionCategory.name, ObjectionCategory.name_ru)
        )
        op_cats = op_result.all()

        # Get team average per category
        team_op_ids = [o[0] for o in all_operators]
        team_op_names = [o[1] for o in all_operators]
        team_result = await session.execute(
            select(
                ObjectionInstance.category_id,
                func.avg(ObjectionInstance.handling_score),
            )
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(
                ObjectionInstance.user_id == user_id,
                or_(
                    Call.operator_id.in_(team_op_ids),
                    Call.operator_name.in_(team_op_names),
                ),
                Call.call_created_at >= cutoff,
            )
            .group_by(ObjectionInstance.category_id)
        )
        team_cats = {row[0]: round(row[1], 1) for row in team_result.all()}

        weaknesses = []
        for cat_id, cat_name, cat_name_ru, avg_score, count in op_cats:
            if count < 2:
                continue
            op_avg = round(avg_score, 1)
            t_avg = team_cats.get(cat_id, 50)
            gap = round(t_avg - op_avg, 1)
            # Weak if: below absolute threshold OR significantly below team
            is_weak = op_avg < ABSOLUTE_THRESHOLD or gap >= GAP_THRESHOLD
            if not is_weak:
                continue

            # Get evidence instances
            ev_result = await session.execute(
                select(
                    ObjectionInstance.call_id,
                    Call.call_created_at,
                    ObjectionInstance.handling_score,
                    ObjectionInstance.objection_text,
                    ObjectionCategory.recommendation,
                )
                .join(Call, Call.id == ObjectionInstance.call_id)
                .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
                .where(
                    ObjectionInstance.category_id == cat_id,
                    or_(Call.operator_id == op_id, Call.operator_name == op_name),
                    Call.call_created_at >= cutoff,
                )
                .order_by(ObjectionInstance.handling_score.asc())
                .limit(3)
            )
            evidence = [
                ObjectionEvidence(
                    call_id=r[0], call_date=r[1],
                    handling_score=r[2], objection_text=r[3] or "",
                    recommendation=r[4],
                )
                for r in ev_result.all()
            ]

            weaknesses.append(Weakness(
                type="objection_category",
                category_id=cat_id,
                category_name=cat_name_ru or cat_name,
                operator_score=op_avg,
                operator_pct=op_avg,  # handling_score is already 0-100
                team_avg_pct=t_avg,
                max_possible=100,
                gap_pct=gap,
                evidence=evidence,
            ))

        return weaknesses

    # ── Content generation (Gemini) ──────────────────────────────────────────

    async def generate_training_content(
        self,
        session: AsyncSession,
        user_id: int,
        operator_id: int,
        operator_name: str,
        weakness: Dict[str, Any],
        call_ids: List[int],
        generate_audio: bool = True,
        on_progress: Optional[callable] = None,
    ) -> Dict[str, Any]:
        """
        Generate personalized training for a specific weakness.
        Returns training_type_id + content_blocks.
        """
        from backend.db.models.training_type import TrainingType
        from backend.db.models.training import OperatorTeamTraining
        from backend.db.models.operator import Operator

        def progress(pct: int, msg: str):
            if on_progress:
                on_progress(pct, msg)
            print(f"[Recommender][{pct}%] {msg}")

        weakness_type = weakness.get("type", "quality_block")
        block = weakness.get("block", "")
        category_name = weakness.get("category_name", "")

        # Name for the training
        if weakness_type == "quality_block":
            block_name_ru = BLOCK_NAMES_RU.get(block, block)
            training_name = f"{block_name_ru} — {operator_name}"
        else:
            training_name = f"{category_name} — {operator_name}"

        progress(5, "Создание тренинга...")

        # 1. Create TrainingType
        training_type = TrainingType(
            user_id=user_id,
            name=training_name,
            description=f"Персональный тренинг для {operator_name}",
            duration_minutes=5,
            content_type="recommendation",
            pass_threshold=70,
            is_active=True,
            content_blocks=[],
        )
        session.add(training_type)
        await session.flush()
        tt_id = training_type.id

        # 2. Create assignment
        op_result = await session.execute(
            select(Operator).where(Operator.id == operator_id)
        )
        op = op_result.scalar_one_or_none()
        if op and op.team_id:
            assignment = OperatorTeamTraining(
                team_id=op.team_id,
                training_type_id=tt_id,
                trigger_reason="recommendation_system",
                operator_status={str(operator_id): {"status": "pending"}},
                status="pending",
            )
            session.add(assignment)

        await session.commit()

        progress(10, "Сбор данных из звонков...")

        # 3. Gather evidence from calls
        evidence_data = await self._gather_evidence(
            session, user_id, operator_id, op.name if op else operator_name,
            weakness, call_ids
        )

        # 4. Generate Gemini content blocks
        content_blocks = []

        progress(20, "Генерация текстового анализа...")
        text_block = await self._generate_text_analysis(
            operator_name, weakness, evidence_data
        )
        if text_block:
            content_blocks.append(text_block)

        progress(40, "Генерация готовых фраз...")
        phrases_block = await self._generate_phrases(weakness, evidence_data)
        if phrases_block:
            content_blocks.append(phrases_block)

        progress(55, "Генерация чеклиста...")
        checklist_block = await self._generate_checklist(
            operator_name, weakness, evidence_data
        )
        if checklist_block:
            content_blocks.append(checklist_block)

        # 5. Generate audio via NotebookLM (optional, slow)
        audio_block = None
        if generate_audio:
            progress(65, "Генерация аудио (NotebookLM)...")
            audio_block = await self._generate_audio_block(
                tt_id, operator_name, weakness, evidence_data
            )
            if audio_block:
                content_blocks.insert(0, audio_block)
                progress(90, "Аудио готово")
            else:
                progress(90, "Аудио недоступно, продолжаем без него")

        # 6. Save content_blocks
        progress(95, "Сохранение тренинга...")
        training_type.content_blocks = content_blocks
        await session.commit()

        progress(100, "Тренинг готов!")
        return {
            "training_type_id": tt_id,
            "content_blocks_count": len(content_blocks),
            "has_audio": audio_block is not None,
        }

    async def _gather_evidence(
        self,
        session: AsyncSession,
        user_id: int,
        operator_id: int,
        operator_name: str,
        weakness: Dict,
        call_ids: List[int],
    ) -> Dict[str, Any]:
        """Gather evidence data from specified calls."""
        from backend.db.models.call import Call
        from backend.db.models.quality import CallQualityScore

        weakness_type = weakness.get("type", "quality_block")
        block = weakness.get("block", "")

        evidence = {"quotes": [], "coaching": [], "transcription_excerpts": []}

        if weakness_type == "quality_block":
            result = await session.execute(
                select(
                    CallQualityScore.opening_data,
                    CallQualityScore.discovery_data,
                    CallQualityScore.presentation_data,
                    CallQualityScore.objection_data,
                    CallQualityScore.closing_data,
                    Call.transcription,
                    Call.id,
                )
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(Call.id.in_(call_ids), Call.user_id == user_id)
            )
            for row in result.all():
                block_idx = list(BLOCK_MAX.keys()).index(block)
                block_data = row[block_idx]
                if isinstance(block_data, str):
                    try:
                        block_data = json.loads(block_data)
                    except (json.JSONDecodeError, TypeError):
                        block_data = {}
                if isinstance(block_data, dict):
                    evidence["quotes"].extend(block_data.get("evidence", []))
                    evidence["coaching"].extend(block_data.get("coaching", []))
                # Add transcription excerpt (first 500 chars)
                if row[5]:
                    evidence["transcription_excerpts"].append(row[5][:500])
        else:
            # Objection category
            from backend.db.models.objection import ObjectionInstance, ObjectionCategory
            result = await session.execute(
                select(
                    ObjectionInstance.objection_text,
                    ObjectionInstance.handling_score,
                    ObjectionCategory.recommendation,
                    Call.transcription,
                )
                .join(Call, Call.id == ObjectionInstance.call_id)
                .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
                .where(
                    ObjectionInstance.call_id.in_(call_ids),
                    ObjectionInstance.category_id == weakness.get("category_id"),
                )
            )
            for row in result.all():
                evidence["quotes"].append(row[0] or "")
                evidence["coaching"].append(row[2] or "")
                if row[3]:
                    evidence["transcription_excerpts"].append(row[3][:500])

        return evidence

    async def _generate_text_analysis(
        self, operator_name: str, weakness: Dict, evidence: Dict
    ) -> Optional[Dict]:
        """Generate text analysis block via Gemini."""
        try:
            client = get_gemini_client()
            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            if weakness_type == "quality_block":
                block_name = BLOCK_NAMES_RU.get(block, block)
                score = weakness.get("operator_score", 0)
                mx = weakness.get("max_possible", 100)
                team_avg = weakness.get("team_avg_pct", 50)
                criteria = "\n".join(f"- {c}" for c in BLOCK_CRITERIA_RU.get(block, []))
            else:
                block_name = weakness.get("category_name", "")
                score = weakness.get("operator_score", 0)
                mx = 100
                team_avg = weakness.get("team_avg_pct", 50)
                criteria = ""

            quotes = "\n".join(f'- "{q}"' for q in evidence.get("quotes", [])[:5] if q)
            coaching = "\n".join(f"- {c}" for c in evidence.get("coaching", [])[:5] if c)
            excerpts = "\n---\n".join(evidence.get("transcription_excerpts", [])[:2])

            prompt = f"""Ты — тренер колл-центра. Напиши персональный анализ ошибок для оператора.

Оператор: {operator_name}
Слабая область: {block_name}
Балл оператора: {score}/{mx} ({weakness.get('operator_pct', 0)}%)
Средний балл команды: {team_avg}%

{f"Критерии оценки:{chr(10)}{criteria}" if criteria else ""}

Цитаты из звонков (ошибки оператора):
{quotes or "Нет цитат"}

Советы от системы оценки:
{coaching or "Нет советов"}

Фрагменты транскрипций:
{excerpts[:1500] if excerpts else "Нет данных"}

ЗАДАНИЕ:
Напиши КОРОТКИЙ анализ (3-4 абзаца, максимум 300 слов) на РУССКОМ языке:
1. Какие конкретные ошибки делает оператор (с примерами из звонков)
2. Почему это важно (влияние на конверсию/клиента)
3. Что конкретно изменить (практические шаги)

Обращайся к оператору по имени. Будь прямым и конкретным, без воды."""

            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config={"temperature": 0.3, "max_output_tokens": 1000},
            )
            text = response.text.strip() if response.text else None
            if not text:
                return None

            return {
                "id": "rec_text",
                "type": "text",
                "title": "Анализ ваших ошибок",
                "content": text,
                "source": "gemini",
            }
        except Exception as e:
            print(f"[Recommender] Text analysis generation failed: {e}")
            return None

    async def _generate_phrases(
        self, weakness: Dict, evidence: Dict
    ) -> Optional[Dict]:
        """Generate ready-made phrases block via Gemini."""
        try:
            client = get_gemini_client()
            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            if weakness_type == "quality_block":
                block_name = BLOCK_NAMES_RU.get(block, block)
            else:
                block_name = weakness.get("category_name", "")

            quotes = "\n".join(f'- "{q}"' for q in evidence.get("quotes", [])[:5] if q)
            coaching = "\n".join(f"- {c}" for c in evidence.get("coaching", [])[:5] if c)

            prompt = f"""Ты — тренер по продажам. Область: {block_name}.

Ошибки оператора:
{quotes or "Общие ошибки в этой области"}

Советы:
{coaching or "Стандартные рекомендации"}

ЗАДАНИЕ:
Создай 5-6 готовых фраз на РУССКОМ языке, которые оператор может использовать СРАЗУ в звонках.

Верни ТОЛЬКО JSON массив (без markdown, без ```):
[
  {{"label": "Краткое название (2-3 слова)", "text": "Полная фраза для оператора"}},
  ...
]"""

            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config={"temperature": 0.3, "max_output_tokens": 800},
            )
            raw = response.text.strip() if response.text else "[]"
            # Clean markdown code blocks
            raw = raw.replace("```json", "").replace("```", "").strip()
            items = json.loads(raw)
            if not isinstance(items, list) or not items:
                return None

            return {
                "id": "rec_phrases",
                "type": "phrases",
                "title": "Готовые фразы",
                "items": items[:6],
                "source": "gemini",
            }
        except Exception as e:
            print(f"[Recommender] Phrases generation failed: {e}")
            return None

    async def _generate_checklist(
        self, operator_name: str, weakness: Dict, evidence: Dict
    ) -> Optional[Dict]:
        """Generate checklist block via Gemini."""
        try:
            client = get_gemini_client()
            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            if weakness_type == "quality_block":
                block_name = BLOCK_NAMES_RU.get(block, block)
                criteria = "\n".join(f"- {c}" for c in BLOCK_CRITERIA_RU.get(block, []))
            else:
                block_name = weakness.get("category_name", "")
                criteria = ""

            coaching = "\n".join(f"- {c}" for c in evidence.get("coaching", [])[:5] if c)

            prompt = f"""Ты — тренер по продажам. Область: {block_name}.

{f"Критерии:{chr(10)}{criteria}" if criteria else ""}

Советы для оператора {operator_name}:
{coaching or "Общие рекомендации"}

ЗАДАНИЕ:
Создай чеклист из 5-7 правил на РУССКОМ языке.
Каждое правило — короткое, конкретное, действенное (начинай с глагола).

Верни ТОЛЬКО JSON массив строк (без markdown, без ```):
["Правило 1", "Правило 2", ...]"""

            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config={"temperature": 0.3, "max_output_tokens": 500},
            )
            raw = response.text.strip() if response.text else "[]"
            raw = raw.replace("```json", "").replace("```", "").strip()
            items = json.loads(raw)
            if not isinstance(items, list) or not items:
                return None

            return {
                "id": "rec_checklist",
                "type": "checklist",
                "title": "Чеклист",
                "items": items[:7],
                "source": "gemini",
            }
        except Exception as e:
            print(f"[Recommender] Checklist generation failed: {e}")
            return None

    async def _generate_audio_block(
        self,
        training_type_id: int,
        operator_name: str,
        weakness: Dict,
        evidence: Dict,
    ) -> Optional[Dict]:
        """Generate audio via NotebookLM."""
        try:
            from backend.services.notebooklm_service import NOTEBOOKLM_AVAILABLE
            if not NOTEBOOKLM_AVAILABLE:
                print("[Recommender] NotebookLM not available, skipping audio")
                return None

            from notebooklm import NotebookLMClient

            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            # Build prompt document
            content = self._build_audio_prompt(operator_name, weakness, evidence)
            if weakness_type == "quality_block":
                title = f"Тренинг: {BLOCK_NAMES_RU.get(block, block)} — {operator_name}"
            else:
                title = f"Тренинг: {weakness.get('category_name', '')} — {operator_name}"

            client = await NotebookLMClient.from_storage()
            async with client:
                notebook = await client.notebooks.create(title)
                await client.sources.add_text(notebook.id, title, content, wait=True)
                status = await client.artifacts.generate_audio(notebook.id)
                await client.artifacts.wait_for_completion(notebook.id, status.task_id, timeout=1200)

                audio_dir = MEDIA_DIR / str(training_type_id) / "audio"
                audio_dir.mkdir(parents=True, exist_ok=True)
                audio_path = audio_dir / "training.mp3"
                await client.artifacts.download_audio(notebook.id, str(audio_path))

            return {
                "id": "rec_audio",
                "type": "audio",
                "title": "Аудио-тренинг (2 тренера)",
                "description": "Два тренера разбирают ваши ошибки и дают конкретные советы",
                "url": f"/api/notebooklm/media/{training_type_id}/audio/training.mp3",
                "source": "notebooklm",
            }
        except Exception as e:
            print(f"[Recommender] Audio generation failed: {e}")
            import traceback
            traceback.print_exc()
            return None

    def _build_audio_prompt(
        self, operator_name: str, weakness: Dict, evidence: Dict
    ) -> str:
        """Build NotebookLM document for audio generation (all 5 blocks)."""
        block = weakness.get("block", "")
        weakness_type = weakness.get("type", "quality_block")

        if weakness_type == "quality_block":
            block_name = BLOCK_NAMES_RU.get(block, block)
            criteria = "\n".join(f"- {c}" for c in BLOCK_CRITERIA_RU.get(block, []))
        else:
            block_name = weakness.get("category_name", "")
            criteria = ""

        quotes = "\n".join(f'- "{q}"' for q in evidence.get("quotes", [])[:4] if q)
        coaching = "\n".join(f"- {c}" for c in evidence.get("coaching", [])[:4] if c)
        excerpts = "\n---\n".join(evidence.get("transcription_excerpts", [])[:2])

        return f"""LANGUAGE: СТРОГО РУССКИЙ ЯЗЫК (Russian language only for the entire audio).

РОЛИ: Вы — два прагматичных и строгих бизнес-тренера по продажам.
ФОРМАТ: "Микро-тренинг" на 3 минуты. БЕЗ долгих приветствий, шуток и воды. Сразу к сути.

ЗАДАЧА: Оператор {operator_name} получает низкие баллы в области "{block_name}".
Его балл: {weakness.get('operator_pct', 0)}%, средний по команде: {weakness.get('team_avg_pct', 50)}%.
Проведите жёсткий разбор ошибок и дайте конкретные инструкции.

## ОШИБКИ ОПЕРАТОРА ИЗ РЕАЛЬНЫХ ЗВОНКОВ:
{quotes or "Общие ошибки в этой области"}

## СОВЕТЫ ОТ СИСТЕМЫ:
{coaching or "Стандартные рекомендации"}

## ФРАГМЕНТЫ ТРАНСКРИПЦИЙ:
{excerpts[:2000] if excerpts else "Нет данных"}

{f"## КРИТЕРИИ ОЦЕНКИ:{chr(10)}{criteria}" if criteria else ""}

## СТРУКТУРА БЛИЦ-ТРЕНИНГА (следуйте строго по шагам):

1. Введение (15 сек): Ведущий 1 сразу называет проблему — почему {operator_name} теряет баллы.
2. Разбор ошибок (1 мин): Ведущий 2 берёт конкретные примеры из звонков и показывает, что было сделано не так.
3. Техника (1 мин): Ведущий 1 даёт чёткий алгоритм — 3-4 шага с конкретными фразами.
4. Итог (30 сек): Ведущий 2 чеканит главные правила и завершает тренинг.

## КРИТИЧЕСКИЕ ЗАПРЕТЫ:
- НИКАКОЙ общей теории продаж.
- НЕ обсуждать другие области, только "{block_name}".
- НЕ использовать английский язык, только русский.
- Сделать максимально коротко и динамично.
- НЕ добавлять длинные вступления."""

    def _check_notebooklm(self) -> bool:
        """Check if NotebookLM is available."""
        try:
            from backend.services.notebooklm_service import NOTEBOOKLM_AVAILABLE
            return NOTEBOOKLM_AVAILABLE
        except ImportError:
            return False

    def _serialize_recommendation(self, rec: OperatorRecommendation) -> Dict:
        """Serialize recommendation to JSON-safe dict."""
        return {
            "operator_id": rec.operator_id,
            "operator_name": rec.operator_name,
            "calls_count": rec.calls_count,
            "avg_total": rec.avg_total,
            "weaknesses": [self._serialize_weakness(w) for w in rec.weaknesses],
        }

    def _serialize_weakness(self, w: Weakness) -> Dict:
        """Serialize weakness to JSON-safe dict."""
        result = {
            "type": w.type,
            "operator_score": w.operator_score,
            "operator_pct": w.operator_pct,
            "team_avg_pct": w.team_avg_pct,
            "max_possible": w.max_possible,
            "gap_pct": w.gap_pct,
        }
        if w.type == "quality_block":
            result["block"] = w.block
            result["block_name_ru"] = BLOCK_NAMES_RU.get(w.block, w.block)
            result["evidence"] = [
                {
                    "call_id": e.call_id,
                    "call_date": e.call_date,
                    "score": e.score,
                    "evidence_quotes": e.evidence_quotes,
                    "coaching_tips": e.coaching_tips,
                }
                for e in w.evidence
            ]
        else:
            result["category_id"] = w.category_id
            result["category_name"] = w.category_name
            result["evidence"] = [
                {
                    "call_id": e.call_id,
                    "call_date": e.call_date,
                    "handling_score": e.handling_score,
                    "objection_text": e.objection_text,
                    "recommendation": e.recommendation,
                }
                for e in w.evidence
            ]
        return result
