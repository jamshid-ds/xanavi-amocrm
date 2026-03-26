#!/usr/bin/env python3
"""
Objection Analyzer Service
Detects and analyzes customer objections in call transcriptions using AI
"""

import json
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime
from google.genai import types as genai_types
from dotenv import load_dotenv

from sqlalchemy import select, func, update

from backend.gemini_client import get_gemini_client
from backend.db import get_async_db
from backend.db.models import ObjectionCategory, ObjectionInstance, Call

load_dotenv()
logger = logging.getLogger(__name__)
GEMINI_MODEL = "gemini-2.5-flash"

# Objection categories
OBJECTION_CATEGORIES = [
    "PRICE",      # Narx bilan bog'liq
    "TIME",       # Vaqt bilan bog'liq
    "QUALITY",    # Sifat shubhalari
    "TRUST",      # Ishonch masalalari
    "LOCATION",   # Joylashuv bilan bog'liq
    "TERMS",      # To'lov shartlari
    "COMPETITOR", # Raqobatchilar bilan taqqoslash
    "FIT"         # Mahsulot/xizmat mos kelmaydi
]

ANALYSIS_PROMPT = """YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Quyidagi qo'ng'iroq yozuvini tahlil qilib, mijoz tomonidan aytilgan barcha E'TIROZLARNI aniqlang.

E'tiroz kategoriyalari:
- PRICE: Narx bilan bog'liq (qimmat, arzonroq bor, byudjet yetmaydi)
- TIME: Vaqt bilan bog'liq (vaqtim yo'q, band, keyinroq)
- QUALITY: Sifat shubhalari (natija bormi, kafolat, sertifikat)
- TRUST: Ishonch masalalari (sizlarni bilmayman, ishonch yo'q)
- LOCATION: Joylashuv (uzoq, noqulay joy)
- TERMS: To'lov shartlari (bo'lib to'lash, muddat)
- COMPETITOR: Raqobatchilar (boshqa joyda arzonroq, boshqasini ko'ryapman)
- FIT: Mos kelmaydi (menga kerak emas, boshqa narsa kerak)

Har bir e'tiroz uchun quyidagilarni aniqlang:
1. objection_text: Mijozning aniq so'zlari (2-5 so'z, qisqa)
2. objection_group: Kategoriya (yuqoridagilardan biri)
3. handling_score: Operator qanchalik yaxshi javob berdi (0-100), NATIJAGA qarab baholang
4. was_resolved: Mijoz qoniqtirildimi va oldinga yurildimi (true/false)
5. clarifying_questions: Operator nechta aniqlashtiruvchi savol berdi (0-5)

BAHOLASH MEZONLARI (NATIJAGA QARAB):
90-100: Ajoyib - Mijoz to'liq ishontirildi, muammo hal qilindi
70-89: Yaxshi - Asosli argumentlar, mijoz qisman ishontirildi
50-69: O'rtacha - Javob berildi lekin asosiy muammo hal qilinmadi
30-49: Zaif - Minimal javob, mijoz norozilik bildirdi
0-29: Yomon - E'tiborsiz qoldirildi yoki vaziyatni yomonlashtirdi

MUHIM: Faqat JSON formatida javob bering!

Javob formati:
{{
  "objections": [
    {{
      "objection_text": "Narx juda qimmat",
      "objection_group": "PRICE",
      "handling_score": 65,
      "was_resolved": false,
      "clarifying_questions": 2
    }}
  ]
}}

Agar e'tiroz topilmasa: {{"objections": []}}

QONG'IROQ YOZUVI:
{transcription}
"""


class ObjectionAnalyzer:
    """Analyzes call transcriptions for customer objections"""

    def __init__(self):
        self.client = None
        try:
            self.client = get_gemini_client()
            logger.info("ObjectionAnalyzer initialized")
        except Exception as e:
            logger.warning(f"ObjectionAnalyzer init failed: {e}")

    def is_available(self) -> bool:
        return self.client is not None

    def analyze_transcription(self, transcription: str) -> List[Dict[str, Any]]:
        """
        Analyze transcription and extract objections

        Returns list of objection dicts with all required fields
        """
        if not self.is_available() or not transcription:
            return []

        try:
            if len(transcription) > 8000:
                print(f"⚠️ Objection analyzer: transcription truncated from {len(transcription)} to 8000 chars")
            prompt = ANALYSIS_PROMPT.format(transcription=transcription[:8000])

            response = self.client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.1,
                    max_output_tokens=2000
                )
            )

            response_text = response.text.strip()

            # Clean JSON from markdown
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0].strip()
            elif "```" in response_text:
                response_text = response_text.split("```")[1].split("```")[0].strip()

            result = json.loads(response_text)
            objections = result.get("objections", [])

            # Validate and clean each objection
            validated = []
            for obj in objections:
                if obj.get("objection_text") and obj.get("objection_group") in OBJECTION_CATEGORIES:
                    validated.append({
                        "objection_text": str(obj.get("objection_text", ""))[:500],
                        "objection_group": obj.get("objection_group"),
                        "handling_score": min(100, max(0, int(obj.get("handling_score", 50)))),
                        "was_resolved": bool(obj.get("was_resolved", False)),
                        "clarifying_questions": min(10, max(0, int(obj.get("clarifying_questions", 0))))
                    })

            return validated

        except json.JSONDecodeError as e:
            logger.warning(f"JSON parse error: {e}")
            return []
        except Exception as e:
            logger.warning(f"Objection analysis error: {e}")
            return []

    async def save_objections(
        self,
        user_id: int,
        call_id: int,
        operator_name: Optional[str],
        objections: List[Dict[str, Any]]
    ) -> int:
        """
        Save analyzed objections to database using SQLAlchemy async.

        Returns number of saved objections
        """
        if not objections:
            return 0

        saved = 0
        async with get_async_db() as session:
            # Get operator_id from calls table
            call_result = await session.execute(
                select(Call.responsible_user_id, Call.operator_id).where(Call.id == call_id)
            )
            call_row = call_result.one_or_none()
            operator_id = None
            if call_row:
                operator_id = call_row[1] or call_row[0]

            # Check for existing objections to prevent duplicates
            existing = await session.execute(
                select(func.count(ObjectionInstance.id)).where(
                    ObjectionInstance.call_id == call_id,
                    ObjectionInstance.user_id == user_id
                )
            )
            if (existing.scalar() or 0) > 0:
                logger.info(f"Objections already exist for call {call_id}, skipping")
                return 0

            # Pre-fetch category mapping for this user
            cat_result = await session.execute(
                select(ObjectionCategory.id, ObjectionCategory.name).where(
                    ObjectionCategory.user_id == user_id
                )
            )
            category_map = {row[1]: row[0] for row in cat_result.all()}

            for obj in objections:
                try:
                    category_id = category_map.get(obj["objection_group"])

                    instance = ObjectionInstance(
                        user_id=user_id,
                        call_id=call_id,
                        category_id=category_id,
                        operator_id=operator_id,
                        operator_name=operator_name,
                        objection_text=obj["objection_text"],
                        objection_group=obj["objection_group"],
                        handling_score=obj["handling_score"],
                        was_resolved=obj["was_resolved"],
                        clarifying_questions=obj["clarifying_questions"],
                        was_handled=obj["handling_score"] > 0,
                    )
                    session.add(instance)
                    saved += 1

                except Exception as e:
                    logger.warning(f"Error saving objection: {e}")

            if saved > 0:
                await session.flush()

                # Update category stats only for affected categories
                affected_groups = {obj["objection_group"] for obj in objections}
                affected_ids = [category_map[g] for g in affected_groups if g in category_map]

                for cat_id in affected_ids:
                    stats = await session.execute(
                        select(
                            func.count(ObjectionInstance.id),
                            func.avg(ObjectionInstance.handling_score)
                        ).where(ObjectionInstance.category_id == cat_id)
                    )
                    count, avg_score = stats.one()
                    await session.execute(
                        update(ObjectionCategory)
                        .where(ObjectionCategory.id == cat_id)
                        .values(
                            total_count=count or 0,
                            avg_score=float(avg_score or 0),
                            updated_at=datetime.utcnow()
                        )
                    )

                await session.commit()

        return saved

    async def analyze_call(
        self,
        user_id: int,
        call_id: int,
        transcription: str,
        operator_name: Optional[str] = None
    ) -> int:
        """
        Full pipeline: analyze transcription and save results

        Returns number of objections found and saved
        """
        logger.info(f"Analyzing call {call_id} for objections...")

        objections = self.analyze_transcription(transcription)

        if objections:
            saved = await self.save_objections(user_id, call_id, operator_name, objections)
            logger.info(f"Found and saved {saved} objections for call {call_id}")
            return saved
        else:
            logger.info(f"No objections found in call {call_id}")
            return 0

    # Backward-compatible sync wrappers for callers that still pass db_path
    def save_objections_sync(
        self,
        db_path: str,
        user_id: int,
        call_id: int,
        operator_name: Optional[str],
        objections: List[Dict[str, Any]]
    ) -> int:
        """Sync wrapper — runs async save_objections in event loop"""
        import asyncio
        try:
            loop = asyncio.get_running_loop()
            # Already in async context, create task
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as pool:
                future = pool.submit(
                    asyncio.run,
                    self.save_objections(user_id, call_id, operator_name, objections)
                )
                return future.result()
        except RuntimeError:
            # No running event loop, safe to use asyncio.run
            return asyncio.run(
                self.save_objections(user_id, call_id, operator_name, objections)
            )

    def analyze_call_sync(
        self,
        db_path: str,
        user_id: int,
        call_id: int,
        transcription: str,
        operator_name: Optional[str] = None
    ) -> int:
        """Sync wrapper — runs async analyze_call in event loop"""
        import asyncio
        try:
            loop = asyncio.get_running_loop()
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as pool:
                future = pool.submit(
                    asyncio.run,
                    self.analyze_call(user_id, call_id, transcription, operator_name)
                )
                return future.result()
        except RuntimeError:
            return asyncio.run(
                self.analyze_call(user_id, call_id, transcription, operator_name)
            )


# Singleton instance
_analyzer_instance = None

def get_objection_analyzer() -> ObjectionAnalyzer:
    """Get or create singleton ObjectionAnalyzer instance"""
    global _analyzer_instance
    if _analyzer_instance is None:
        _analyzer_instance = ObjectionAnalyzer()
    return _analyzer_instance
