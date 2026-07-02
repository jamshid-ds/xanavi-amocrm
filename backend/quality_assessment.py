#!/usr/bin/env python3
"""
Quality Assessment Service - Sales Call Quality Analysis
Uses Gemini 2.5 Flash for fast, unified analysis of 5 blocks (100 points total)
"""

import os
import json
import time
from typing import Dict, Optional
from google.genai import types as genai_types
from dotenv import load_dotenv

from backend.db import get_async_db
from backend.db.models.call import Call
from backend.db.models.dynamic_column import DynamicColumn, DynamicColumnValue
from backend.db.models.quality import CallQualityScore
from sqlalchemy import select
from backend.gemini_client import get_gemini_client

load_dotenv()


class QualityAssessmentService:
    """Analyze sales call quality with unified Gemini 2.5 Flash prompt"""

    def __init__(self):
        self.client = get_gemini_client()
        self.model_name = "gemini-2.5-flash"  # Latest flash model

    def analyze_call(self, call_id: int, transcription: str) -> Optional[Dict]:
        """
        Analyze call quality using unified prompt for all 5 blocks

        Returns:
            {
                "total_score": 0-100,
                "blocks": {
                    "opening": {...},
                    "discovery": {...},
                    "presentation": {...},
                    "objection": {...},
                    "closing": {...}
                },
                "top_strengths": [...],
                "top_improvements": [...]
            }
        """
        if not transcription or len(transcription.strip()) < 50:
            print(f"  ⚠️  Transcription too short for quality assessment")
            return None

        print(f"  🎯 Analyzing call quality for call {call_id}...")

        # Unified prompt for all 5 blocks
        prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Ты — эксперт по оценке звонков продаж. Проанализируй весь звонок по 5 блокам.

ТРАНСКРИПТ:
{transcription}

ЗАДАЧА:
Оцени звонок по 5 блокам (100 баллов):
1. Открытие/установление контакта — 10
2. Диагностика потребностей — 25
3. Презентация решения (персонализация) — 30
4. Работа с возражениями — 20
5. Закрытие/следующий шаг — 15

КРИТЕРИИ ОЦЕНКИ:

1) ОТКРЫТИЕ (10 баллов):
- Приветствие и представление (имя, компания) — 3
- Проверка удобства времени/цели звонка — 3
- Тон (дружелюбный, уверенный) — 2
- Создание контекста/ценности в 1-2 фразах — 2

2) ДИАГНОСТИКА (25 баллов):
- Структурные вопросы (ситуация→проблема→влияние→потребность) — 7
- Выяснение ролей и критериев принятия решения — 5
- Квантование боли/ценности (сроки, бюджеты, KPI) — 5
- Активное слушание: перефразирование, уточнения — 4
- Итоговое резюме/подтверждение понимания — 4

3) ПРЕЗЕНТАЦИЯ (30 баллов):
- Связка «потребность→фича→бизнес-выгода» — 12
- Персонализация под отрасль/роль/стек клиента — 8
- Конкретика: примеры, цифры, кейсы — 6
- Проверка понимания (контрольные вопросы) — 4

4) ВОЗРАЖЕНИЯ (20 баллов):
- Выявление истинного возражения (root cause) — 6
- Эмпатия/валидирование и структурированный ответ — 6
- Релевантные доказательства (кейсы, цифры, гарантии) — 4
- Проверка снятия возражения и движение вперёд — 4

5) ЗАКРЫТИЕ (15 баллов):
- Чёткий call-to-action и следующий шаг — 6
- Конкретика: дата/время, ответственные, формат — 5
- Подтверждение ценности перед закрытием — 2
- Подтверждение способов связи/follow-up — 2

ИНСТРУКЦИИ:
- Оцени каждый критерий объективно
- Приведи 1-2 короткие цитаты как доказательства
- Дай 2-3 конкретных совета по улучшению
- Определи 3 главных силы и 3 главных области для улучшения
- НЕ считай total_score - только оцени 5 блоков

ФОРМАТ ОТВЕТА (строго JSON):
{{
  "opening": {{
    "score": 0-10,
    "scores": {{
      "greeting_intro": 0-3,
      "permission": 0-3,
      "tone": 0-2,
      "value_context": 0-2
    }},
    "evidence": ["цитата 1", "цитата 2"],
    "coaching": ["совет 1", "совет 2"]
  }},
  "discovery": {{
    "score": 0-25,
    "scores": {{
      "structured_questions": 0-7,
      "stakeholders": 0-5,
      "quantification": 0-5,
      "active_listening": 0-4,
      "summary": 0-4
    }},
    "evidence": ["..."],
    "coaching": ["..."]
  }},
  "presentation": {{
    "score": 0-30,
    "scores": {{
      "need_feature_value": 0-12,
      "personalization": 0-8,
      "concrete_proof": 0-6,
      "understanding_checks": 0-4
    }},
    "evidence": ["..."],
    "coaching": ["..."]
  }},
  "objection": {{
    "score": 0-20,
    "scores": {{
      "root_cause": 0-6,
      "empathy_method": 0-6,
      "evidence_provided": 0-4,
      "resolution_check": 0-4
    }},
    "evidence": ["..."],
    "coaching": ["..."]
  }},
  "closing": {{
    "score": 0-15,
    "scores": {{
      "clear_cta": 0-6,
      "specifics": 0-5,
      "value_recap": 0-2,
      "followup": 0-2
    }},
    "evidence": ["..."],
    "coaching": ["..."]
  }},
  "top_strengths": ["сила 1", "сила 2", "сила 3"],
  "top_improvements": ["улучшение 1", "улучшение 2", "улучшение 3"]
}}

Отвечай ТОЛЬКО JSON, без пояснений."""

        try:
            # Call Gemini with new SDK
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.1,
                    response_mime_type="application/json"
                )
            )

            response_text = response.text.strip()

            # Get tokens from metadata (new SDK method)
            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0

            # Token stats
            token_stats = {
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": input_tokens + output_tokens
            }

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            result = json.loads(response_text)

            # Calculate total_score from 5 blocks for logging
            opening_score = result.get("opening", {}).get("score", 0)
            discovery_score = result.get("discovery", {}).get("score", 0)
            presentation_score = result.get("presentation", {}).get("score", 0)
            objection_score = result.get("objection", {}).get("score", 0)
            closing_score = result.get("closing", {}).get("score", 0)
            total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score

            print(f"  ✅ Quality score: {total_score}/100 (opening={opening_score}, discovery={discovery_score}, presentation={presentation_score}, objection={objection_score}, closing={closing_score})")
            print(f"  💰 Quality tokens: {token_stats['total_tokens']} (input: {input_tokens}, output: {output_tokens})")

            return result, token_stats

        except Exception as e:
            print(f"  ❌ Quality analysis error: {e}")
            return None, {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}

    def save_assessment(self, call_id: int, assessment: Dict):
        """Save quality assessment to database as dynamic column values"""
        if not assessment:
            return

        import asyncio

        async def _save():
            async with get_async_db() as session:
                # Get user_id for this call
                result = await session.execute(
                    select(Call.user_id).where(Call.id == call_id)
                )
                call_user = result.first()
                if not call_user:
                    print(f"  ⚠️  Call {call_id} not found, cannot save assessment")
                    return

                user_id = call_user[0]

                # Extract scores
                opening_score = assessment.get("opening", {}).get("score", 0)
                discovery_score = assessment.get("discovery", {}).get("score", 0)
                presentation_score = assessment.get("presentation", {}).get("score", 0)
                objection_score = assessment.get("objection", {}).get("score", 0)
                closing_score = assessment.get("closing", {}).get("score", 0)
                total_score = opening_score + discovery_score + presentation_score + objection_score + closing_score

                scores = {
                    "total_score": total_score,
                    "opening_score": opening_score,
                    "discovery_score": discovery_score,
                    "presentation_score": presentation_score,
                    "objection_score": objection_score,
                    "closing_score": closing_score
                }

                # Get quality column IDs for this user
                score_names = list(scores.keys())
                result = await session.execute(
                    select(DynamicColumn.column_name, DynamicColumn.id)
                    .where(
                        DynamicColumn.is_system == True,
                        DynamicColumn.user_id == user_id,
                        DynamicColumn.column_name.in_(score_names)
                    )
                )
                column_mapping = {row[0]: row[1] for row in result.all()}

                if not column_mapping:
                    print(f"  ⚠️  Quality columns not found for user {user_id}")
                    return

                # Save each score as a dynamic column value (upsert)
                from sqlalchemy.dialects.postgresql import insert as pg_insert
                for score_name, score_value in scores.items():
                    if score_name not in column_mapping:
                        continue
                    column_id = column_mapping[score_name]
                    stmt = pg_insert(DynamicColumnValue).values(
                        call_id=call_id, column_id=column_id, value=str(score_value)
                    ).on_conflict_do_update(
                        index_elements=['call_id', 'column_id'],
                        set_={'value': str(score_value)}
                    )
                    await session.execute(stmt)

                # Also save to call_quality_scores table (used by training recommendations)
                qs_stmt = pg_insert(CallQualityScore).values(
                    call_id=call_id,
                    total_score=int(total_score),
                    opening_score=int(opening_score),
                    discovery_score=int(discovery_score),
                    presentation_score=int(presentation_score),
                    objection_score=int(objection_score),
                    closing_score=int(closing_score),
                ).on_conflict_do_update(
                    index_elements=['call_id'],
                    set_={
                        'total_score': int(total_score),
                        'opening_score': int(opening_score),
                        'discovery_score': int(discovery_score),
                        'presentation_score': int(presentation_score),
                        'objection_score': int(objection_score),
                        'closing_score': int(closing_score),
                    }
                )
                await session.execute(qs_stmt)

                print(f"  ✅ Quality assessment saved for call {call_id} (6 scores + quality_scores)")

        # Run async from sync context
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(_save())
        except RuntimeError:
            asyncio.run(_save())



# Global instance
_quality_service = None


def get_quality_service() -> QualityAssessmentService:
    """Get global quality assessment service instance"""
    global _quality_service
    if _quality_service is None:
        _quality_service = QualityAssessmentService()
    return _quality_service


if __name__ == "__main__":
    # Test
    service = QualityAssessmentService()

    test_transcript = """
    Менеджер: Добрый день, меня зовут Алексей из компании TechSolutions. У вас есть несколько минут?
    Клиент: Да, слушаю.
    Менеджер: Отлично. Скажите, какие задачи вы решаете в области автоматизации продаж?
    Клиент: У нас проблема с отслеживанием лидов, теряем клиентов.
    Менеджер: Понимаю. А сколько лидов в месяц обрабатываете?
    Клиент: Около 500.
    Менеджер: Хорошо. Наша CRM система поможет автоматизировать этот процесс.
    Клиент: А сколько стоит?
    Менеджер: 50 тысяч рублей в месяц.
    Клиент: Дорого.
    Менеджер: Понимаю ваше беспокойство. Но вы экономите время менеджеров и не теряете клиентов.
    Клиент: Хорошо, пришлите коммерческое предложение.
    Менеджер: Отлично, отправлю сегодня. Созвонимся в пятницу?
    Клиент: Да, договорились.
    """

    result = service.analyze_call(999, test_transcript)
    if result:
        print(json.dumps(result, indent=2, ensure_ascii=False))
