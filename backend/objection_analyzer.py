#!/usr/bin/env python3
"""
Objection Analyzer Service
3-Phase Dynamic Category System:
  Phase 1 (0-249 calls): Extract objections freely, no predefined categories
  Phase 2 (250th call):  Discover categories from collected objection phrases
  Phase 3 (250+ calls):  Analyze against discovered categories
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

# Minimum calls before category discovery triggers
CATEGORY_DISCOVERY_THRESHOLD = 150

# ============================================================================
# PHASE 1 PROMPT: Free extraction (no predefined categories)
# ============================================================================
PHASE1_PROMPT = """YOU ARE A WORLD-CLASS SALES EXPERT AND CALL CENTER QUALITY ANALYST.

Quyidagi qo'ng'iroq yozuvini tahlil qilib, mijoz tomonidan aytilgan barcha E'TIROZLARNI aniqlang.

Har bir e'tiroz uchun:
1. objection_text: Mijozning aniq so'zlari (2-5 so'z, qisqa)
2. objection_group: E'tiroz turi - O'ZING ANIQLANG (masalan: "Narx qimmat", "Vaqt yo'q", "Sifat shubhasi", "Ishonchsizlik" va h.k.)
3. handling_score: Operator qanchalik yaxshi javob berdi (0-100)
4. was_resolved: Mijoz qoniqtirildimi (true/false)
5. clarifying_questions: Operator nechta aniqlashtiruvchi savol berdi (0-5)

BAHOLASH:
90-100: Ajoyib - Mijoz to'liq ishontirildi
70-89: Yaxshi - Asosli argumentlar
50-69: O'rtacha - Javob berildi lekin hal qilinmadi
30-49: Zaif - Minimal javob
0-29: Yomon - E'tiborsiz qoldirildi

MUHIM: Faqat JSON formatida javob bering!
Javob:
{{
  "objections": [
    {{
      "objection_text": "Narx juda qimmat",
      "objection_group": "Narx qimmat",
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

# ============================================================================
# PHASE 2 PROMPT: Category discovery from collected phrases
# ============================================================================
CATEGORY_DISCOVERY_PROMPT = """YOU ARE A DATA SCIENTIST specializing in customer behavior analysis.

Below are ALL customer objections/concerns extracted from {call_count} sales calls for a business.
Your task: GROUP them into 5-15 meaningful categories.

RULES:
1. Each category must have at least 3 objections
2. Category name must be SHORT (1-3 words, UPPERCASE English code + localized names)
3. Merge similar objections (e.g., "narxi qimmat" and "juda qimmat narx" = same category)
4. Categories must be specific to THIS business, not generic
5. Return 5-15 categories (fewer if data is sparse)

RAW OBJECTION PHRASES:
{objection_phrases}

Return JSON:
{{
  "categories": [
    {{
      "name": "PRICE",
      "name_uz": "Narx",
      "name_ru": "Цена",
      "name_en": "Price",
      "description": "All objections related to pricing, cost, budget",
      "example_phrases": ["Narx qimmat", "Byudjetim yetmaydi", "Arzonroq bor"],
      "count": 42
    }}
  ]
}}
"""

# ============================================================================
# PHASE 3 PROMPT: Categorized extraction (with discovered categories)
# ============================================================================
PHASE3_PROMPT_TEMPLATE = """YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.

Quyidagi qo'ng'iroq yozuvini tahlil qilib, mijoz tomonidan aytilgan barcha E'TIROZLARNI aniqlang.

E'tiroz kategoriyalari:
{category_list}

Har bir e'tiroz uchun:
1. objection_text: Mijozning aniq so'zlari (2-5 so'z, qisqa)
2. objection_group: Kategoriya (yuqoridagilardan biri)
3. handling_score: Operator qanchalik yaxshi javob berdi (0-100), NATIJAGA qarab baholang
4. was_resolved: Mijoz qoniqtirildimi va oldinga yurildimi (true/false)
5. clarifying_questions: Operator nechta aniqlashtiruvchi savol berdi (0-5)

BAHOLASH MEZONLARI:
90-100: Ajoyib - Mijoz to'liq ishontirildi
70-89: Yaxshi - Asosli argumentlar
50-69: O'rtacha - Javob berildi lekin hal qilinmadi
30-49: Zaif - Minimal javob
0-29: Yomon - E'tiborsiz qoldirildi

MUHIM: Faqat JSON formatida javob bering!
Javob:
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
    """
    3-Phase Objection Analysis System:
    Phase 1: Free extraction (no categories yet)
    Phase 2: Auto-discover categories from 250 calls
    Phase 3: Categorized extraction using discovered categories
    """

    def __init__(self):
        self.client = None
        self._category_cache: Dict[int, List[str]] = {}  # user_id -> [category_names]
        self._phase_cache: Dict[int, int] = {}  # user_id -> phase (1, 2, or 3)
        self._discovery_in_progress: Dict[int, bool] = {}  # prevent double trigger
        self._category_descriptions: Dict[str, str] = {}
        try:
            self.client = get_gemini_client()
            logger.info("ObjectionAnalyzer initialized")
        except Exception as e:
            logger.warning(f"ObjectionAnalyzer init failed: {e}")

    def is_available(self) -> bool:
        return self.client is not None

    async def _get_phase(self, user_id: int) -> int:
        """Determine which phase this user is in. Never cache Phase 1 — recheck each time."""
        cached = self._phase_cache.get(user_id)
        if cached and cached == 3:
            return 3  # Phase 3 is permanent — safe to cache

        async with get_async_db() as session:
            # Check if user has discovered categories (Phase 3)
            cat_count = await session.execute(
                select(func.count(ObjectionCategory.id)).where(
                    ObjectionCategory.user_id == user_id
                )
            )
            if (cat_count.scalar() or 0) > 0:
                self._phase_cache[user_id] = 3
                return 3

            # Check call count for this user
            call_count = await session.execute(
                select(func.count(Call.id)).where(
                    Call.user_id == user_id,
                    Call.transcription.isnot(None),
                    Call.transcription != ''
                )
            )
            count = call_count.scalar() or 0

            if count >= CATEGORY_DISCOVERY_THRESHOLD:
                self._phase_cache[user_id] = 2  # Ready for discovery
                return 2
            else:
                self._phase_cache[user_id] = 1
                return 1

    async def _get_user_categories(self, user_id: int) -> List[str]:
        """Get discovered category names for Phase 3 prompt."""
        if user_id in self._category_cache:
            return self._category_cache[user_id]

        async with get_async_db() as session:
            result = await session.execute(
                select(ObjectionCategory.name, ObjectionCategory.description)
                .where(ObjectionCategory.user_id == user_id)
                .order_by(ObjectionCategory.total_count.desc())
            )
            categories = result.all()
            names = [r[0] for r in categories]
            self._category_cache[user_id] = names

            # Build prompt-friendly list
            self._category_descriptions = {
                r[0]: r[1] for r in categories
            }
            return names

    def _build_phase3_prompt(self, transcription: str, categories: List[str]) -> str:
        """Build Phase 3 prompt with discovered categories."""
        cat_lines = []
        for name in categories:
            desc = self._category_descriptions.get(name, "")
            cat_lines.append(f"- {name}: {desc}")
        category_list = "\n".join(cat_lines)

        return PHASE3_PROMPT_TEMPLATE.format(
            category_list=category_list,
            transcription=transcription[:8000]
        )

    def analyze_transcription(self, transcription: str, categories: List[str] = None) -> List[Dict[str, Any]]:
        """
        Analyze transcription and extract objections.
        Phase 1: Free extraction (categories=None)
        Phase 3: Categorized extraction (categories=list)
        """
        if not self.is_available() or not transcription:
            return []

        try:
            if len(transcription) > 8000:
                print(f"⚠️ Objection analyzer: transcription truncated from {len(transcription)} to 8000 chars")

            if categories:
                # Phase 3: Use discovered categories
                prompt = self._build_phase3_prompt(transcription, categories)
            else:
                # Phase 1: Free extraction
                prompt = PHASE1_PROMPT.format(transcription=transcription[:8000])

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

            # Validate
            validated = []
            for obj in objections:
                if not obj.get("objection_text"):
                    continue

                group = obj.get("objection_group", "OTHER")

                # Phase 3: validate against discovered categories
                if categories and group not in categories:
                    # Try to find closest match
                    group_upper = group.upper()
                    matched = False
                    for cat in categories:
                        if cat.upper() in group_upper or group_upper in cat.upper():
                            group = cat
                            matched = True
                            break
                    if not matched:
                        group = "OTHER"

                validated.append({
                    "objection_text": str(obj.get("objection_text", ""))[:500],
                    "objection_group": group,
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

    async def discover_categories(self, user_id: int) -> List[Dict[str, Any]]:
        """
        PHASE 2: Discover categories from all collected objection phrases.
        Called when call count reaches CATEGORY_DISCOVERY_THRESHOLD.
        """
        print(f"\n{'='*60}")
        print(f"🔍 PHASE 2: Discovering objection categories for user {user_id}")
        print(f"{'='*60}")

        async with get_async_db() as session:
            # Collect all objection texts
            result = await session.execute(
                select(ObjectionInstance.objection_text, ObjectionInstance.objection_group)
                .where(ObjectionInstance.user_id == user_id)
                .order_by(ObjectionInstance.id)
            )
            rows = result.all()

        if len(rows) < 10:
            print(f"⚠️ Only {len(rows)} objections found, need more data")
            return []

        # Build phrase list (deduplicate similar ones)
        phrases = []
        seen = set()
        for text, group in rows:
            key = text.lower().strip()[:50]
            if key not in seen:
                seen.add(key)
                label = f"{text}"
                if group:
                    label += f" [{group}]"
                phrases.append(label)

        print(f"📊 Collected {len(phrases)} unique objection phrases from {len(rows)} total")

        # Send to Gemini for clustering
        phrases_text = "\n".join(f"- {p}" for p in phrases)

        prompt = CATEGORY_DISCOVERY_PROMPT.format(
            call_count=CATEGORY_DISCOVERY_THRESHOLD,
            objection_phrases=phrases_text
        )

        try:
            response = self.client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.1,
                    max_output_tokens=16000,
                    response_mime_type="application/json",
                    thinking_config=genai_types.ThinkingConfig(thinking_budget=0)
                )
            )

            response_text = response.text.strip()
            # Clean markdown wrappers if present
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0].strip()
            elif "```" in response_text:
                response_text = response_text.split("```")[1].split("```")[0].strip()

            result = json.loads(response_text)
            categories = result.get("categories", [])

            print(f"✅ Discovered {len(categories)} categories:")
            for cat in categories:
                print(f"   {cat['name']}: {cat.get('name_uz', '')} ({cat.get('count', 0)} matches)")

            # Save categories to DB
            await self._save_discovered_categories(user_id, categories)

            # Log to activity
            from backend.activity import log_activity
            await log_activity(user_id, "PHASE2", "activityLog.phaseTwo", {
                "categories": len(categories),
                "names": [c["name"] for c in categories]
            })

            # Re-assign existing objections to new categories
            await self._reassign_objections(user_id)

            # Clear caches
            self._phase_cache.pop(user_id, None)
            self._category_cache.pop(user_id, None)

            return categories

        except Exception as e:
            logger.error(f"Category discovery failed: {e}")
            import traceback
            traceback.print_exc()
            return []

    async def _save_discovered_categories(self, user_id: int, categories: List[Dict]):
        """Save discovered categories to DB."""
        # Color palette for categories
        colors = ["#ef4444", "#f59e0b", "#10b981", "#8b5cf6", "#06b6d4",
                  "#ec4899", "#f97316", "#64748b", "#3b82f6", "#14b8a6",
                  "#a855f7", "#e11d48", "#0891b2", "#65a30d", "#d97706"]
        icons = [
            "solar:wallet-money-outline", "solar:clock-circle-outline",
            "solar:verified-check-outline", "solar:shield-check-outline",
            "solar:map-point-outline", "solar:document-text-outline",
            "solar:users-group-rounded-outline", "solar:hand-shake-outline",
            "solar:chat-round-warning-outline", "solar:question-circle-outline",
            "solar:delivery-outline", "solar:phone-calling-outline",
            "solar:star-outline", "solar:settings-outline", "solar:tag-outline"
        ]

        async with get_async_db() as session:
            # Delete old categories for this user (fresh start)
            old_cats = await session.execute(
                select(ObjectionCategory).where(ObjectionCategory.user_id == user_id)
            )
            for cat in old_cats.scalars().all():
                await session.delete(cat)
            await session.flush()

            for i, cat in enumerate(categories):
                new_cat = ObjectionCategory(
                    user_id=user_id,
                    name=cat["name"],
                    name_uz=cat.get("name_uz", cat["name"]),
                    name_ru=cat.get("name_ru", cat["name"]),
                    name_en=cat.get("name_en", cat["name"]),
                    description=cat.get("description", ""),
                    example_phrases=cat.get("example_phrases", []),
                    color=colors[i % len(colors)],
                    icon=icons[i % len(icons)],
                    is_system=False,
                    total_count=0,
                    avg_score=0.0,
                )
                session.add(new_cat)

            print(f"✅ Saved {len(categories)} categories to DB")

    async def _reassign_objections(self, user_id: int):
        """Re-assign all existing objections to newly discovered categories using Gemini."""
        async with get_async_db() as session:
            # Get new category mapping
            cat_result = await session.execute(
                select(ObjectionCategory.id, ObjectionCategory.name, ObjectionCategory.description)
                .where(ObjectionCategory.user_id == user_id)
            )
            categories = cat_result.all()
            cat_map = {r[1]: r[0] for r in categories}
            cat_names = [r[1] for r in categories]
            cat_descriptions = {r[1]: r[2] for r in categories}

            # Get all uncategorized objections
            obj_result = await session.execute(
                select(ObjectionInstance.id, ObjectionInstance.objection_text, ObjectionInstance.objection_group)
                .where(ObjectionInstance.user_id == user_id)
            )
            objections = obj_result.all()

            if not objections:
                return

            # Build batch reassignment prompt
            obj_list = "\n".join(f"{obj[0]}|{obj[1]}" for obj in objections[:500])
            cat_list = "\n".join(f"- {name}: {cat_descriptions.get(name, '')}" for name in cat_names)

            reassign_prompt = f"""Assign each objection to the best matching category.

CATEGORIES:
{cat_list}

OBJECTIONS (format: id|text):
{obj_list}

Return JSON:
{{"assignments": [{{"id": 1, "category": "PRICE"}}, ...]}}
"""

            try:
                response = self.client.models.generate_content(
                    model=GEMINI_MODEL,
                    contents=reassign_prompt,
                    config=genai_types.GenerateContentConfig(
                        temperature=0, max_output_tokens=32000,
                        response_mime_type="application/json",
                        thinking_config=genai_types.ThinkingConfig(thinking_budget=0)
                    )
                )

                text = response.text.strip()
                if "```json" in text:
                    text = text.split("```json")[1].split("```")[0].strip()
                elif "```" in text:
                    text = text.split("```")[1].split("```")[0].strip()

                data = json.loads(text)
                assignments = data.get("assignments", [])

                updated = 0
                for a in assignments:
                    obj_id = a.get("id")
                    cat_name = a.get("category")
                    cat_id = cat_map.get(cat_name)
                    if obj_id and cat_id:
                        await session.execute(
                            update(ObjectionInstance)
                            .where(ObjectionInstance.id == obj_id)
                            .values(category_id=cat_id, objection_group=cat_name)
                        )
                        updated += 1

                # Update category stats
                for cat_id in cat_map.values():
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
                        .values(total_count=count or 0, avg_score=float(avg_score or 0))
                    )

                print(f"✅ Re-assigned {updated}/{len(objections)} objections to new categories")

            except Exception as e:
                logger.error(f"Reassignment failed: {e}")
                import traceback
                traceback.print_exc()

    async def save_objections(
        self,
        user_id: int,
        call_id: int,
        operator_name: Optional[str],
        objections: List[Dict[str, Any]]
    ) -> int:
        """Save analyzed objections to database."""
        if not objections:
            return 0

        saved = 0
        async with get_async_db() as session:
            # Get operator_id
            call_result = await session.execute(
                select(Call.responsible_user_id, Call.operator_id).where(Call.id == call_id)
            )
            call_row = call_result.one_or_none()
            operator_id = None
            if call_row:
                operator_id = call_row[1] or call_row[0]

            # Check duplicates
            existing = await session.execute(
                select(func.count(ObjectionInstance.id)).where(
                    ObjectionInstance.call_id == call_id,
                    ObjectionInstance.user_id == user_id
                )
            )
            if (existing.scalar() or 0) > 0:
                return 0

            # Get category mapping (may be empty in Phase 1)
            cat_result = await session.execute(
                select(ObjectionCategory.id, ObjectionCategory.name)
                .where(ObjectionCategory.user_id == user_id)
            )
            category_map = {row[1]: row[0] for row in cat_result.all()}

            for obj in objections:
                try:
                    category_id = category_map.get(obj["objection_group"])

                    instance = ObjectionInstance(
                        user_id=user_id,
                        call_id=call_id,
                        category_id=category_id,  # NULL in Phase 1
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

                # Update category stats (only if categories exist)
                if category_map:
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
        Full pipeline: determine phase → analyze → save → maybe discover categories.
        """
        phase = await self._get_phase(user_id)
        logger.info(f"[user:{user_id}] Analyzing call {call_id} (Phase {phase})")

        if phase == 1:
            # Free extraction
            objections = self.analyze_transcription(transcription, categories=None)
        elif phase == 2:
            # Discovery needed! First extract freely, then trigger discovery
            objections = self.analyze_transcription(transcription, categories=None)
        else:
            # Phase 3: Use discovered categories
            categories = await self._get_user_categories(user_id)
            objections = self.analyze_transcription(transcription, categories=categories)

        saved = 0
        if objections:
            saved = await self.save_objections(user_id, call_id, operator_name, objections)
            logger.info(f"[user:{user_id}] Phase {phase}: {saved} objections saved for call {call_id}")

        # Check if we should trigger Phase 2 → Phase 3 transition
        if phase == 2 and not self._discovery_in_progress.get(user_id):
            self._discovery_in_progress[user_id] = True
            logger.info(f"[user:{user_id}] PHASE 2 TRIGGER: Starting category discovery")
            print(f"🔄 Triggering category discovery for user {user_id}...")
            try:
                await self.discover_categories(user_id)
                # Success — lock stays (Phase 3 now)
            except Exception as e:
                logger.error(f"[user:{user_id}] Category discovery failed: {e}")
                print(f"❌ Category discovery failed: {e}")
                # Release lock — retry on next call
                self._discovery_in_progress.pop(user_id, None)

        return saved


# Singleton instance
_analyzer_instance = None

def get_objection_analyzer() -> ObjectionAnalyzer:
    """Get or create singleton ObjectionAnalyzer instance"""
    global _analyzer_instance
    if _analyzer_instance is None:
        _analyzer_instance = ObjectionAnalyzer()
    return _analyzer_instance
