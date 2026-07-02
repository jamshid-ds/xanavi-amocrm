"""
Training Recommender Service — Smart weakness analysis + content generation

Analyzes each operator's call quality scores relative to team average,
identifies weak areas, and generates personalized training content via Gemini + NotebookLM.
"""

import asyncio
import json
import logging
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional, Dict, Any

from sqlalchemy import select, func, and_, or_, case
from sqlalchemy.ext.asyncio import AsyncSession

from backend.gemini_client import get_gemini_client

logger = logging.getLogger(__name__)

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
class AffectedOperator:
    id: int
    name: str
    score_pct: float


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
    affected_operators: List[AffectedOperator] = field(default_factory=list)
    affected_count: int = 0
    existing_training_id: Optional[int] = None
    is_repeat: bool = False
    previous_training_id: Optional[int] = None


@dataclass
class OperatorRecommendation:
    operator_id: int
    operator_name: str
    calls_count: int
    avg_total: float
    responsible_user_id: Optional[int] = None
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

        # 2. Get AGGREGATED scores per operator via SQL (not raw rows)
        op_ids = [o[0] for o in operators]
        # Build name variants: both "name" and "name last_name" for matching
        op_names = set()
        op_full_names = {}  # full_name -> op_id
        for o in operators:
            op_names.add(o[1])  # first name
            full = f"{o[1]} {o[2] or ''}".strip()
            op_names.add(full)  # full name
            op_full_names[full.lower()] = o[0]
            op_full_names[o[1].lower()] = o[0]

        # 2a. Aggregated averages + counts — match by operator_id (FK) OR operator_name
        from sqlalchemy import or_, case
        agg_result = await session.execute(
            select(
                Call.operator_name,
                Call.operator_id,
                func.avg(CallQualityScore.opening_score).label("avg_opening"),
                func.avg(CallQualityScore.discovery_score).label("avg_discovery"),
                func.avg(CallQualityScore.presentation_score).label("avg_presentation"),
                func.avg(CallQualityScore.objection_score).label("avg_objection"),
                func.avg(CallQualityScore.closing_score).label("avg_closing"),
                func.avg(CallQualityScore.total_score).label("avg_total"),
                func.count(CallQualityScore.id).label("cnt"),
                func.max(Call.responsible_user_id).label("resp_uid"),
            )
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(
                Call.user_id == user_id,
                or_(
                    Call.operator_id.in_(op_ids),
                    Call.operator_name.in_(list(op_names)),
                ),
                Call.call_created_at >= cutoff,
            )
            .group_by(Call.operator_name, Call.operator_id)
        )
        agg_rows_list = agg_result.all()

        # Map results to op_id using both FK and name matching
        op_name_to_id = {}
        for o in operators:
            op_name_to_id[o[1].lower()] = o[0]
            full = f"{o[1]} {o[2] or ''}".strip().lower()
            op_name_to_id[full] = o[0]
        op_agg = {}  # op_id -> {avgs + count + resp_uid}
        for row in agg_rows_list:
            op_name_val = row[0]
            fk_op_id = row[1]
            # Resolve op_id: prefer FK, fallback to name match
            op_id = None
            if fk_op_id and fk_op_id in op_ids:
                op_id = fk_op_id
            elif op_name_val:
                op_id = op_name_to_id.get(op_name_val.lower())
            if op_id:
                resp_uid_val = None
                try:
                    resp_uid_val = row._mapping.get("resp_uid") or row[9]
                except (AttributeError, IndexError):
                    resp_uid_val = row[9] if len(row) > 9 else None
                data = {
                    "opening": float(row[2] or 0), "discovery": float(row[3] or 0),
                    "presentation": float(row[4] or 0), "objection": float(row[5] or 0),
                    "closing": float(row[6] or 0), "total": float(row[7] or 0),
                    "cnt": int(row[8]), "resp_uid": resp_uid_val,
                }
                # Merge if same op_id from multiple name variants
                if op_id in op_agg:
                    existing = op_agg[op_id]
                    total_cnt = existing["cnt"] + data["cnt"]
                    for b in BLOCK_MAX:
                        existing[b] = (existing[b] * existing["cnt"] + data[b] * data["cnt"]) / total_cnt
                    existing["total"] = (existing["total"] * existing["cnt"] + data["total"] * data["cnt"]) / total_cnt
                    existing["cnt"] = total_cnt
                    existing["resp_uid"] = data["resp_uid"] or existing["resp_uid"]
                else:
                    op_agg[op_id] = data

        # Debug: log aggregation results
        logger.info(f"[Recommendations] Team {team_id}: {len(operators)} operators, {len(agg_rows_list)} agg rows, {len(op_agg)} matched operators")
        for oid, a in op_agg.items():
            logger.info(f"  op_id={oid}: cnt={a['cnt']}, total={a['total']:.1f}")
        unmatched_ops = [o[0] for o in operators if o[0] not in op_agg]
        if unmatched_ops:
            logger.warning(f"  UNMATCHED operators (no calls found): {unmatched_ops}")

        # 2b. Get worst 3 call IDs per operator per block (for evidence)
        # Only fetch raw rows for operators that pass min_calls and have weaknesses
        # We'll determine weaknesses first using aggregates, then fetch evidence

        # 3. Compute team averages from aggregates (pure Python, no queries)
        team_block_sums = {b: 0.0 for b in BLOCK_MAX}
        team_count = 0
        for op_id, agg in op_agg.items():
            if agg["cnt"] < min_calls:
                continue
            team_count += 1
            for b in BLOCK_MAX:
                team_block_sums[b] += agg[b]

        team_avg = {}
        for b, mx in BLOCK_MAX.items():
            if team_count > 0:
                team_avg[b] = round((team_block_sums[b] / team_count) / mx * 100, 1)
            else:
                team_avg[b] = 50.0

        # 4. Detect weaknesses using aggregates (NO DB queries — just math)
        # Always pick top-2 weakest blocks per operator (mandatory)
        weak_operators = []  # operators that need evidence
        for op in operators:
            op_id, op_name, op_last = op
            agg = op_agg.get(op_id)
            if not agg or agg["cnt"] < min_calls:
                continue

            full_name = f"{op_name} {op_last or ''}".strip()
            all_blocks = []
            for b, mx in BLOCK_MAX.items():
                op_pct = round(agg[b] / mx * 100, 1)
                t_pct = team_avg.get(b, 50)
                all_blocks.append({
                    "block": b, "op_avg": round(agg[b], 1), "op_pct": op_pct,
                    "t_pct": t_pct, "mx": mx,
                })

            # Sort by gap (worst first) — take top 4 candidates (cooldown may remove some)
            all_blocks.sort(key=lambda w: w["op_pct"] - w["t_pct"])
            weaknesses = all_blocks[:4]
            if weaknesses:
                weak_operators.append((op_id, op_name, full_name, agg["cnt"], round(agg["total"], 1), agg.get("resp_uid"), weaknesses))

        # 4a-bis. 2-week cooldown check — load recent trainings for these operators
        from backend.db.models.operator_team_training import OperatorTeamTraining
        from backend.db.models.training_type import TrainingType as TT_Model

        cooldown_cutoff = datetime.utcnow() - timedelta(days=14)
        # Load all recommendation trainings for this team assigned in last 14 days
        cooldown_result = await session.execute(
            select(
                OperatorTeamTraining.id,
                OperatorTeamTraining.training_type_id,
                OperatorTeamTraining.assigned_at,
                OperatorTeamTraining.operator_status,
                TT_Model.name,
                TT_Model.is_active,
            )
            .join(TT_Model, TT_Model.id == OperatorTeamTraining.training_type_id)
            .where(
                OperatorTeamTraining.team_id == team_id,
                TT_Model.content_type == "recommendation",
            )
        )
        cooldown_rows = cooldown_result.all()

        # Build map: (op_id, weakness_key) -> (assigned_at, training_id, is_active)
        cooldown_map = {}  # (op_id, weakness_key) -> {assigned_at, training_id, is_active}
        for cd_row in cooldown_rows:
            ott_id, tt_id, assigned_at, op_status, tt_name, tt_is_active = cd_row
            if not op_status:
                continue
            # Determine weakness_key from training name
            tt_name_lower = (tt_name or "").lower()
            weakness_key = None
            for bk, bn_ru in BLOCK_NAMES_RU.items():
                if bn_ru.lower() in tt_name_lower:
                    weakness_key = f"block:{bk}"
                    break
            # Also check category trainings
            # (category trainings store category_name in name)
            if not weakness_key:
                weakness_key = f"name:{tt_name_lower}"

            for op_id_str in op_status.keys():
                try:
                    oid = int(op_id_str)
                except (ValueError, TypeError):
                    continue
                existing = cooldown_map.get((oid, weakness_key))
                if not existing or (assigned_at and assigned_at > existing["assigned_at"]):
                    cooldown_map[(oid, weakness_key)] = {
                        "assigned_at": assigned_at,
                        "training_id": tt_id,
                        "is_active": tt_is_active,
                    }

        # Filter weaknesses based on cooldown, then limit to top 2
        for i, (op_id, op_name, full_name, cnt, avg_total, resp_uid, weak_list) in enumerate(weak_operators):
            filtered = []
            for w in weak_list:
                wk = f"block:{w['block']}"
                cd = cooldown_map.get((op_id, wk))
                if cd and cd["assigned_at"]:
                    if cd["assigned_at"] > cooldown_cutoff:
                        # Within 14-day cooldown — skip this weakness
                        continue
                    else:
                        # Past cooldown + still weak → repeat recommendation
                        w["is_repeat"] = True
                        w["previous_training_id"] = cd["training_id"]
                filtered.append(w)
            # Limit to top 2 after cooldown filtering
            filtered = filtered[:2]
            weak_operators[i] = (op_id, op_name, full_name, cnt, avg_total, resp_uid, filtered)

        # Remove operators with no remaining weaknesses after cooldown
        weak_operators = [wo for wo in weak_operators if wo[6]]

        # 4b. For weak operators, get worst 3 call IDs per block — ONE query
        BLOCK_SCORE_COL = {
            "opening": CallQualityScore.opening_score,
            "discovery": CallQualityScore.discovery_score,
            "presentation": CallQualityScore.presentation_score,
            "objection": CallQualityScore.objection_score,
            "closing": CallQualityScore.closing_score,
        }
        weak_op_ids = [wo[0] for wo in weak_operators]
        # Build name set for weak operators (for name-based matching)
        weak_op_name_set = set()
        for wo in weak_operators:
            weak_op_name_set.add(wo[1])  # first name
            weak_op_name_set.add(wo[2])  # full name
        worst_calls_result = await session.execute(
            select(
                Call.operator_name, Call.operator_id, Call.id, Call.call_created_at,
                CallQualityScore.opening_score, CallQualityScore.discovery_score,
                CallQualityScore.presentation_score, CallQualityScore.objection_score,
                CallQualityScore.closing_score,
            )
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(
                Call.user_id == user_id,
                or_(
                    Call.operator_id.in_(weak_op_ids),
                    Call.operator_name.in_(list(weak_op_name_set)),
                ),
                Call.call_created_at >= cutoff,
            )
        ) if weak_op_ids else None

        # Group raw rows by operator for worst-call selection
        op_raw_rows = {}  # op_id -> [rows]
        if worst_calls_result:
            for row in worst_calls_result.all():
                # Resolve op_id: prefer FK, fallback to name match
                fk_id = row[1]
                name_val = row[0]
                oid = None
                if fk_id and fk_id in weak_op_ids:
                    oid = fk_id
                elif name_val:
                    oid = op_name_to_id.get(name_val.lower())
                if oid:
                    if oid not in op_raw_rows:
                        op_raw_rows[oid] = []
                    op_raw_rows[oid].append(row)

        # Find worst call IDs per operator per block
        # Indices: 0=operator_name, 1=operator_id, 2=call_id, 3=call_created_at, 4-8=scores
        BLOCK_RAW_COL = {"opening": 4, "discovery": 5, "presentation": 6, "objection": 7, "closing": 8}
        all_evidence_call_ids = set()
        op_worst_map = {}  # (op_id, block) -> [(call_id, score, date)]
        for op_id, op_name, full_name, cnt, avg_total, resp_uid, weak_list in weak_operators:
            raw_rows = op_raw_rows.get(op_id, [])
            for w in weak_list:
                ci = BLOCK_RAW_COL[w["block"]]
                sorted_rows = sorted(raw_rows, key=lambda r: r[ci] or 0)
                worst = sorted_rows[:3]
                calls_info = [(r[2], r[ci] or 0, r[3]) for r in worst]
                op_worst_map[(op_id, w["block"])] = calls_info
                all_evidence_call_ids.update(r[1] for r in worst)

        # 4c. BATCH evidence load — ONE query for ALL call IDs
        evidence_map = await self._batch_load_evidence(session, list(all_evidence_call_ids))

        # 4d. Build final recommendations
        recommendations = []
        for op_id, op_name, full_name, cnt, avg_total, resp_uid, weak_list in weak_operators:
            weaknesses = []
            for w in weak_list:
                calls_info = op_worst_map.get((op_id, w["block"]), [])
                evidence = []
                for cid, score, date in calls_info:
                    ev_data = evidence_map.get(cid, {})
                    block_data = ev_data.get(w["block"], {})
                    evidence.append(CallEvidence(
                        call_id=cid, call_date=date, score=score,
                        evidence_quotes=block_data.get("evidence", [])[:2],
                        coaching_tips=block_data.get("coaching", [])[:2],
                    ))
                weaknesses.append(Weakness(
                    type="quality_block",
                    block=w["block"],
                    operator_score=w["op_avg"],
                    operator_pct=w["op_pct"],
                    team_avg_pct=w["t_pct"],
                    max_possible=w["mx"],
                    gap_pct=round(w["t_pct"] - w["op_pct"], 1),
                    evidence=evidence,
                    is_repeat=w.get("is_repeat", False),
                    previous_training_id=w.get("previous_training_id"),
                ))

            # 4e. Also check objection category weaknesses
            try:
                obj_weaknesses = await self._get_objection_category_weaknesses(
                    session, user_id, op_id, op_name, team_id, cutoff, operators
                )
                weaknesses.extend(obj_weaknesses)
            except Exception as e:
                logger.warning(f"Objection category analysis failed for {op_name}: {e}")

            if weaknesses:
                recommendations.append(OperatorRecommendation(
                    operator_id=op_id,
                    operator_name=full_name,
                    calls_count=cnt,
                    avg_total=avg_total,
                    responsible_user_id=resp_uid,
                    weaknesses=weaknesses,
                ))

        # 5. Cross-reference: find shared weaknesses across operators
        # Build map: weakness_key -> [operators who have it]
        weakness_map: Dict[str, List[AffectedOperator]] = {}
        for rec in recommendations:
            for w in rec.weaknesses:
                key = f"block:{w.block}" if w.type == "quality_block" else f"cat:{w.category_id}"
                if key not in weakness_map:
                    weakness_map[key] = []
                weakness_map[key].append(AffectedOperator(
                    id=rec.operator_id, name=rec.operator_name, score_pct=w.operator_pct
                ))

        # 6. Check existing trainings for each weakness type
        existing_trainings = await self._find_existing_trainings(session, user_id, team_id)

        # 7. Enrich each weakness with affected_operators and existing_training_id
        for rec in recommendations:
            for w in rec.weaknesses:
                key = f"block:{w.block}" if w.type == "quality_block" else f"cat:{w.category_id}"
                all_affected = weakness_map.get(key, [])
                # Exclude current operator from the list
                w.affected_operators = [a for a in all_affected if a.id != rec.operator_id]
                w.affected_count = len(all_affected)
                # Check existing training
                w.existing_training_id = existing_trainings.get(key)

        # Sort operators by avg_total ascending (weakest first)
        recommendations.sort(key=lambda r: r.avg_total)

        return {
            "audio_available": self._check_notebooklm(),
            "team_avg": {f"{b}_pct": v for b, v in team_avg.items()},
            "operators": [self._serialize_recommendation(r) for r in recommendations],
        }

    async def _batch_load_evidence(
        self, session: AsyncSession, call_ids: List[int]
    ) -> Dict[int, Dict[str, dict]]:
        """Load evidence for ALL calls in ONE query. Returns {call_id: {block: {evidence, coaching}}}."""
        if not call_ids:
            return {}

        from backend.db.models.quality import CallQualityScore

        result = await session.execute(
            select(
                CallQualityScore.call_id,
                CallQualityScore.opening_data,
                CallQualityScore.discovery_data,
                CallQualityScore.presentation_data,
                CallQualityScore.objection_data,
                CallQualityScore.closing_data,
            )
            .where(CallQualityScore.call_id.in_(call_ids))
        )

        evidence_map = {}
        block_names = ["opening", "discovery", "presentation", "objection", "closing"]
        for row in result.all():
            cid = row[0]
            evidence_map[cid] = {}
            for i, block in enumerate(block_names):
                data = row[i + 1]
                if isinstance(data, str):
                    try:
                        data = json.loads(data)
                    except (json.JSONDecodeError, TypeError):
                        data = {}
                evidence_map[cid][block] = data if isinstance(data, dict) else {}

        return evidence_map

    async def _load_block_evidence(
        self, session: AsyncSession, block: str, call_ids: List[int],
        scores: List[float], dates: List, user_id: int
    ) -> List[CallEvidence]:
        """Load evidence data for specific calls and block (lazy load, only for weak blocks)."""
        from backend.db.models.call import Call
        from backend.db.models.quality import CallQualityScore

        BLOCK_DATA_COL = {
            "opening": CallQualityScore.opening_data,
            "discovery": CallQualityScore.discovery_data,
            "presentation": CallQualityScore.presentation_data,
            "objection": CallQualityScore.objection_data,
            "closing": CallQualityScore.closing_data,
        }
        col = BLOCK_DATA_COL.get(block)
        if not col or not call_ids:
            return [CallEvidence(call_id=cid, call_date=d, score=s)
                    for cid, s, d in zip(call_ids, scores, dates)]

        result = await session.execute(
            select(CallQualityScore.call_id, col)
            .where(CallQualityScore.call_id.in_(call_ids))
        )
        data_map = {}
        for row in result.all():
            block_data = row[1]
            if isinstance(block_data, str):
                try:
                    block_data = json.loads(block_data)
                except (json.JSONDecodeError, TypeError):
                    block_data = {}
            data_map[row[0]] = block_data if isinstance(block_data, dict) else {}

        evidence = []
        for cid, s, d in zip(call_ids, scores, dates):
            bd = data_map.get(cid, {})
            evidence.append(CallEvidence(
                call_id=cid, call_date=d, score=s,
                evidence_quotes=bd.get("evidence", [])[:2],
                coaching_tips=bd.get("coaching", [])[:2],
            ))
        return evidence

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

    async def _find_existing_trainings(
        self, session: AsyncSession, user_id: int, team_id: int
    ) -> Dict[str, int]:
        """Find existing recommendation trainings for this team."""
        from backend.db.models.training_type import TrainingType
        from backend.db.models.operator_team_training import OperatorTeamTraining

        result = await session.execute(
            select(TrainingType.id, TrainingType.name, TrainingType.content_type)
            .join(OperatorTeamTraining, OperatorTeamTraining.training_type_id == TrainingType.id)
            .where(
                TrainingType.user_id == user_id,
                TrainingType.content_type == "recommendation",
                TrainingType.is_active == True,
                OperatorTeamTraining.team_id == team_id,
            )
        )
        existing = {}
        for tt_id, tt_name, _ in result.all():
            # Match by name pattern: "Block Name — Operator" or "Category — Operator"
            name_lower = tt_name.lower()
            for block_key, block_name_ru in BLOCK_NAMES_RU.items():
                if block_name_ru.lower() in name_lower:
                    existing[f"block:{block_key}"] = tt_id
                    break

        # Also check for objection category trainings via TrainingTypeCategory junction
        from backend.db.models.training_type_category import TrainingTypeCategory
        cat_result = await session.execute(
            select(TrainingTypeCategory.category_id, TrainingType.id)
            .join(TrainingType, TrainingType.id == TrainingTypeCategory.training_type_id)
            .join(OperatorTeamTraining, OperatorTeamTraining.training_type_id == TrainingType.id)
            .where(
                TrainingType.user_id == user_id,
                TrainingType.is_active == True,
                OperatorTeamTraining.team_id == team_id,
            )
        )
        for cat_id, tt_id in cat_result.all():
            existing[f"cat:{cat_id}"] = tt_id

        return existing

    # ── Content generation (Gemini) ──────────────────────────────────────────

    async def generate_training_content(
        self,
        session: AsyncSession,
        user_id: int,
        operator_ids: List[int],
        operator_name: str,
        weakness: Dict[str, Any],
        call_ids: List[int],
        generate_audio: bool = True,
        generate_video: bool = False,
        on_progress: Optional[callable] = None,
        previous_training_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Generate training for a specific weakness, assign to multiple operators.
        Returns training_type_id + content_blocks.
        """
        from backend.db.models.training_type import TrainingType
        from backend.db.models.operator_team_training import OperatorTeamTraining
        from backend.db.models.operator import Operator

        def progress(pct: int, msg: str):
            if on_progress:
                on_progress(pct, msg)
            print(f"[Recommender][{pct}%] {msg}")

        # Deactivate previous training if this is a repeat
        if previous_training_id:
            old_tt = await session.get(TrainingType, previous_training_id)
            if old_tt:
                old_tt.is_active = False
                logger.info(f"Deactivated previous training {previous_training_id} (repeat)")

        weakness_type = weakness.get("type", "quality_block")
        block = weakness.get("block", "")
        category_name = weakness.get("category_name", "")

        # Name for the training (no operator name if multiple)
        if weakness_type == "quality_block":
            block_name_ru = BLOCK_NAMES_RU.get(block, block)
            if len(operator_ids) > 1:
                training_name = block_name_ru
            else:
                training_name = f"{block_name_ru} — {operator_name}"
        else:
            if len(operator_ids) > 1:
                training_name = category_name
            else:
                training_name = f"{category_name} — {operator_name}"

        progress(5, "Создание тренинга...")

        # 1. Create TrainingType
        training_type = TrainingType(
            user_id=user_id,
            name=training_name,
            description=f"Тренинг для {len(operator_ids)} оператор(ов)",
            duration_minutes=5,
            content_type="recommendation",
            pass_threshold=70,
            is_active=True,
            content_blocks=[],
        )
        session.add(training_type)
        await session.flush()
        tt_id = training_type.id

        # 2. Get operators and create assignment for ALL
        ops_result = await session.execute(
            select(Operator).where(Operator.id.in_(operator_ids))
        )
        ops = ops_result.scalars().all()
        team_id = None
        op_status = {}
        for op in ops:
            op_status[str(op.id)] = {"status": "pending"}
            if op.team_id:
                team_id = op.team_id

        if team_id:
            assignment = OperatorTeamTraining(
                team_id=team_id,
                training_type_id=tt_id,
                trigger_reason="recommendation_system",
                operator_status=op_status,
                status="pending",
            )
            session.add(assignment)

        await session.commit()

        progress(10, "Сбор данных из звонков...")

        # 3. Gather evidence from calls (use first operator's name for matching)
        first_op = ops[0] if ops else None
        evidence_data = await self._gather_evidence(
            session, user_id, operator_ids[0] if operator_ids else 0,
            first_op.name if first_op else operator_name,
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

        # 5. Save text/phrases/checklist content BEFORE attempting audio
        #    (so content is preserved even if audio generation fails or times out)
        progress(60, "Сохранение текстового контента...")
        training_type.content_blocks = list(content_blocks)
        await session.commit()

        # 6. Generate audio via NotebookLM (optional, slow)
        audio_block = None
        if generate_audio:
            progress(65, "Генерация аудио (NotebookLM)... может занять до 5 минут")
            audio_block = await self._generate_audio_block(
                tt_id, operator_name, weakness, evidence_data,
                on_progress=on_progress,
            )
            if audio_block:
                content_blocks.insert(0, audio_block)
                progress(90, "Аудио готово")
            else:
                progress(90, "Аудио недоступно, продолжаем без него")

        # 7. Generate video via NotebookLM (optional, slow)
        video_block = None
        if generate_video:
            progress(90, "Генерация видео (NotebookLM)... может занять до 10 минут")
            video_block = await self._generate_video_block(
                tt_id, operator_name, weakness, evidence_data,
                on_progress=on_progress,
            )
            if video_block:
                content_blocks.insert(0, video_block)
                progress(95, "Видео готово")
            else:
                progress(95, "Видео недоступно, продолжаем без него")

        # 8. Save final content_blocks
        progress(97, "Сохранение тренинга...")
        training_type.content_blocks = content_blocks
        await session.commit()

        progress(100, "Тренинг готов!")
        return {
            "training_type_id": tt_id,
            "content_blocks_count": len(content_blocks),
            "has_audio": audio_block is not None,
            "has_video": video_block is not None,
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
                # Extract relevant transcription section around evidence quotes
                if row[5]:
                    excerpt = self._extract_relevant_excerpt(
                        row[5], block_data.get("evidence", []) if isinstance(block_data, dict) else []
                    )
                    evidence["transcription_excerpts"].append(excerpt)
        else:
            # Objection category
            from backend.db.models.objection import ObjectionInstance, ObjectionCategory
            result = await session.execute(
                select(
                    ObjectionInstance.objection_text,
                    ObjectionInstance.handling_score,
                    ObjectionCategory.recommendation,
                    Call.transcription,
                    ObjectionInstance.was_handled,
                    ObjectionInstance.was_resolved,
                )
                .join(Call, Call.id == ObjectionInstance.call_id)
                .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
                .where(
                    ObjectionInstance.call_id.in_(call_ids),
                    ObjectionInstance.category_id == weakness.get("category_id"),
                )
            )
            for row in result.all():
                obj_text = row[0] or ""
                score = row[1] or 0
                handled = row[4]
                resolved = row[5]
                # Rich quote with handling context
                status = "обработано" if handled else "НЕ обработано"
                evidence["quotes"].append(
                    f'Возражение: "{obj_text}" (оценка: {score}/100, {status})'
                )
                evidence["coaching"].append(row[2] or "")
                if row[3]:
                    excerpt = self._extract_relevant_excerpt(row[3], [obj_text] if obj_text else [])
                    evidence["transcription_excerpts"].append(excerpt)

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
                config={"temperature": 0.3, "max_output_tokens": 2000},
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
                config={
                    "temperature": 0.3,
                    "max_output_tokens": 2000,
                    "response_mime_type": "application/json",
                },
            )
            raw = response.text.strip() if response.text else "[]"
            items = self._parse_json_array(raw)
            if not items:
                return None

            # Validate each item has label+text structure
            valid_items = []
            for item in items[:6]:
                if isinstance(item, dict) and item.get("text"):
                    valid_items.append({
                        "label": item.get("label", "Совет"),
                        "text": item["text"],
                    })
                elif isinstance(item, str) and len(item) > 5:
                    valid_items.append({"label": "Совет", "text": item})

            if not valid_items:
                return None

            return {
                "id": "rec_phrases",
                "type": "phrases",
                "title": "Готовые фразы",
                "items": valid_items,
                "source": "gemini",
            }
        except Exception as e:
            print(f"[Recommender] Phrases generation failed: {e}")
            import traceback; traceback.print_exc()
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
                config={
                    "temperature": 0.3,
                    "max_output_tokens": 1500,
                    "response_mime_type": "application/json",
                },
            )
            raw = response.text.strip() if response.text else "[]"
            items = self._parse_json_array(raw)
            if not items:
                return None

            # Normalize to clean strings
            str_items = []
            for item in items:
                if isinstance(item, str) and len(item.strip()) > 3:
                    str_items.append(item.strip())
                elif isinstance(item, dict):
                    text = item.get("text", "") or item.get("rule", "") or str(item)
                    if len(text.strip()) > 3:
                        str_items.append(text.strip())

            return {
                "id": "rec_checklist",
                "type": "checklist",
                "title": "Чеклист",
                "items": str_items[:7],
                "source": "gemini",
            }
        except Exception as e:
            print(f"[Recommender] Checklist generation failed: {e}")
            import traceback; traceback.print_exc()
            return None

    async def _generate_audio_block(
        self,
        training_type_id: int,
        operator_name: str,
        weakness: Dict,
        evidence: Dict,
        on_progress: Optional[callable] = None,
    ) -> Optional[Dict]:
        """Generate audio via NotebookLM with extended timeout."""
        AUDIO_TIMEOUT = 1800  # 30 minutes max for audio generation

        try:
            from backend.services.notebooklm_service import NOTEBOOKLM_AVAILABLE
            if not NOTEBOOKLM_AVAILABLE:
                print("[Recommender] NotebookLM not available, skipping audio")
                return None
        except ImportError:
            print("[Recommender] notebooklm_service not importable, skipping audio")
            return None

        try:
            from notebooklm import NotebookLMClient
        except ImportError:
            print("[Recommender] notebooklm package not installed, skipping audio")
            return None

        try:
            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            # Build prompt document
            content = self._build_audio_prompt(operator_name, weakness, evidence)
            if weakness_type == "quality_block":
                title = f"Тренинг: {BLOCK_NAMES_RU.get(block, block)} — {operator_name}"
            else:
                title = f"Тренинг: {weakness.get('category_name', '')} — {operator_name}"

            async def _do_audio_generation():
                client = await NotebookLMClient.from_storage()
                async with client:
                    notebook = await client.notebooks.create(title)
                    if on_progress:
                        on_progress(68, "Загрузка контента в NotebookLM...")
                    await client.sources.add_text(notebook.id, title, content, wait=True)

                    if on_progress:
                        on_progress(72, "Генерация аудио... ожидание ответа NotebookLM")
                    status = await client.artifacts.generate_audio(notebook.id, language="ru")

                    # Check if generation failed immediately (rate limit, etc.)
                    if hasattr(status, 'status') and status.status == 'failed':
                        error_msg = getattr(status, 'error', 'Unknown error')
                        print(f"[Recommender] Audio generation rejected: {error_msg}")
                        try:
                            await client.notebooks.delete(notebook.id)
                        except Exception:
                            pass
                        return None

                    if not status.task_id:
                        print("[Recommender] Audio: no task_id returned")
                        return None

                    try:
                        await client.artifacts.wait_for_completion(
                            notebook.id, status.task_id, timeout=AUDIO_TIMEOUT
                        )
                    except (TimeoutError, asyncio.TimeoutError):
                        print(f"[Recommender] Audio wait timed out, will retry download...")

                    if on_progress:
                        on_progress(85, "Скачивание аудио файла...")
                    audio_dir = MEDIA_DIR / str(training_type_id) / "audio"
                    audio_dir.mkdir(parents=True, exist_ok=True)
                    audio_path = audio_dir / "training.mp3"

                    # Retry download with delays — audio may still be processing
                    for attempt in range(20):
                        try:
                            await client.artifacts.download_audio(notebook.id, str(audio_path))
                            print(f"[Recommender] Audio downloaded on attempt {attempt + 1}")
                            break
                        except Exception as dl_err:
                            if attempt < 19:
                                wait_secs = 30  # 30s between retries, up to 10 min total
                                print(f"[Recommender] Audio not ready (attempt {attempt + 1}/20), waiting {wait_secs}s... ({dl_err})")
                                if on_progress:
                                    pct = min(85 + (attempt * 0.5), 89)
                                    on_progress(int(pct), f"Аудио генерируется... попытка {attempt + 2}/20 (~{(attempt+1)*30}с)")
                                await asyncio.sleep(wait_secs)
                            else:
                                raise

                    # Bug #4 fix: clean up notebook after audio download
                    try:
                        await client.notebooks.delete(notebook.id)
                        print(f"[Recommender] Cleaned up notebook {notebook.id}")
                    except Exception:
                        pass

                    return audio_path

            # Bug #1 fix: capture return value and verify file exists
            audio_result_path = await asyncio.wait_for(
                _do_audio_generation(), timeout=AUDIO_TIMEOUT + 120
            )
            if audio_result_path is None or not audio_result_path.exists():
                print(f"[Recommender] Audio file not found after generation")
                return None

            return {
                "id": "rec_audio",
                "type": "audio",
                "title": "Аудио-тренинг (2 тренера)",
                "description": "Два тренера разбирают ваши ошибки и дают конкретные советы",
                "url": f"/api/notebooklm/media/{training_type_id}/audio/training.mp3",
                "source": "notebooklm",
            }
        except asyncio.TimeoutError:
            print(f"[Recommender] Audio generation timed out after {AUDIO_TIMEOUT}s")
            if on_progress:
                on_progress(88, "Аудио: превышено время ожидания, продолжаем без аудио")
            return None
        except Exception as e:
            print(f"[Recommender] Audio generation failed: {e}")
            import traceback
            traceback.print_exc()
            if on_progress:
                on_progress(88, f"Аудио: ошибка генерации, продолжаем без аудио")
            return None

    async def _generate_video_block(
        self,
        training_type_id: int,
        operator_name: str,
        weakness: Dict,
        evidence: Dict,
        on_progress: Optional[callable] = None,
    ) -> Optional[Dict]:
        """Generate video via NotebookLM with extended timeout."""
        VIDEO_TIMEOUT = 3600  # 60 minutes — video takes 15-25 min typically

        try:
            from backend.services.notebooklm_service import NOTEBOOKLM_AVAILABLE
            if not NOTEBOOKLM_AVAILABLE:
                print("[Recommender] NotebookLM not available, skipping video")
                return None
        except ImportError:
            return None

        try:
            from notebooklm import NotebookLMClient
            from notebooklm.rpc.types import VideoFormat, VideoStyle
        except ImportError:
            print("[Recommender] notebooklm package not installed, skipping video")
            return None

        try:
            content = self._build_video_prompt(operator_name, weakness, evidence)
            block = weakness.get("block", "")
            weakness_type = weakness.get("type", "quality_block")

            if weakness_type == "quality_block":
                title = f"Видео: {BLOCK_NAMES_RU.get(block, block)} — {operator_name}"
            else:
                title = f"Видео: {weakness.get('category_name', '')} — {operator_name}"

            print(f"[Recommender] Video prompt length: {len(content)} chars, title: {title}")

            async def _do_video_generation():
                print("[Recommender] Initializing NotebookLM client for video...")
                client = await NotebookLMClient.from_storage()
                async with client:
                    notebook = await client.notebooks.create(title)
                    notebook_id = notebook.id
                    print(f"[Recommender] Created notebook {notebook_id} for video")
                    try:
                        if on_progress:
                            on_progress(91, "Загрузка контента для видео...")
                        await client.sources.add_text(notebook_id, title, content, wait=True)
                        print(f"[Recommender] Source added, starting video generation...")

                        if on_progress:
                            on_progress(92, "Генерация видео... ожидание NotebookLM (до 25 мин)")
                        status = await client.artifacts.generate_video(
                            notebook_id,
                            language="ru",
                            video_format=VideoFormat.EXPLAINER,
                            video_style=VideoStyle.CLASSIC,
                            instructions="Создай обучающее видео на русском языке для оператора колл-центра. Используй данные из предоставленного материала.",
                        )
                        print(f"[Recommender] generate_video returned: task_id={getattr(status, 'task_id', None)}, status={getattr(status, 'status', None)}")

                        if hasattr(status, 'status') and status.status == 'failed':
                            error_msg = getattr(status, 'error', 'Unknown error')
                            print(f"[Recommender] Video generation rejected: {error_msg}")
                            return None

                        if not status.task_id:
                            print("[Recommender] Video: no task_id returned")
                            return None

                        try:
                            await client.artifacts.wait_for_completion(
                                notebook_id, status.task_id, timeout=VIDEO_TIMEOUT
                            )
                        except (TimeoutError, asyncio.TimeoutError):
                            print(f"[Recommender] Video wait timed out, will retry download...")

                        if on_progress:
                            on_progress(94, "Скачивание видео файла...")
                        video_dir = MEDIA_DIR / str(training_type_id) / "video"
                        video_dir.mkdir(parents=True, exist_ok=True)
                        video_path = video_dir / "instruction.mp4"

                        # Retry download — video may still be processing (up to 30 min)
                        for attempt in range(40):
                            try:
                                await client.artifacts.download_video(notebook_id, str(video_path))
                                print(f"[Recommender] Video downloaded on attempt {attempt + 1}")
                                break
                            except Exception as dl_err:
                                if attempt < 39:
                                    wait_secs = 30  # 30s between retries, up to 20 min total
                                    print(f"[Recommender] Video not ready (attempt {attempt + 1}/40), waiting {wait_secs}s... ({dl_err})")
                                    if on_progress:
                                        pct = min(94 + (attempt * 0.15), 99)
                                        on_progress(int(pct), f"Видео генерируется... попытка {attempt + 2}/40 (~{(attempt+1)*30//60}мин)")
                                    await asyncio.sleep(wait_secs)
                                else:
                                    raise

                        return video_path
                    finally:
                        # Always clean up notebook, even on error
                        try:
                            await client.notebooks.delete(notebook_id)
                            print(f"[Recommender] Cleaned up video notebook {notebook_id}")
                        except Exception:
                            pass

            video_result_path = await asyncio.wait_for(
                _do_video_generation(), timeout=VIDEO_TIMEOUT + 120
            )
            if video_result_path is None or not video_result_path.exists():
                print("[Recommender] Video file not found after generation")
                return None

            file_size = video_result_path.stat().st_size
            print(f"[Recommender] Video file saved: {video_result_path} ({file_size} bytes)")

            return {
                "id": "rec_video",
                "type": "video",
                "title": "Видео-инструкция",
                "description": "Видеоразбор техники с конкретными примерами",
                "url": f"/api/notebooklm/media/{training_type_id}/video/instruction.mp4",
                "source": "notebooklm",
            }
        except asyncio.TimeoutError:
            print(f"[Recommender] Video generation timed out after {VIDEO_TIMEOUT}s")
            if on_progress:
                on_progress(95, "Видео: превышено время ожидания")
            return None
        except Exception as e:
            print(f"[Recommender] Video generation failed: {e}")
            import traceback
            traceback.print_exc()
            if on_progress:
                on_progress(95, "Видео: ошибка генерации")
            return None

    def _build_video_prompt(
        self, operator_name: str, weakness: Dict, evidence: Dict
    ) -> str:
        """Build NotebookLM document for video generation — rich content for quality video."""
        block = weakness.get("block", "")
        weakness_type = weakness.get("type", "quality_block")

        if weakness_type == "quality_block":
            block_name = BLOCK_NAMES_RU.get(block, block)
            criteria = "\n".join(f"- {c}" for c in BLOCK_CRITERIA_RU.get(block, []))
        else:
            block_name = weakness.get("category_name", "")
            criteria = ""

        quotes = "\n".join(f"- {q}" for q in evidence.get("quotes", [])[:8] if q)
        # Deduplicate coaching (objection recommendations are often identical)
        unique_coaching = list(dict.fromkeys(c for c in evidence.get("coaching", []) if c))
        coaching = "\n".join(f"- {c}" for c in unique_coaching[:4])
        excerpts = "\n---\n".join(evidence.get("transcription_excerpts", [])[:4])

        # Fallback: if evidence is too sparse, enrich with generic block criteria
        has_content = bool(quotes.strip()) or bool(coaching.strip()) or bool(excerpts.strip())

        if weakness_type != "quality_block":
            # Objection-specific prompt — richer context
            return f"""# Обучающий материал: Работа с возражениями — "{block_name}"

## Язык: РУССКИЙ (весь контент строго на русском языке)

## Введение
Данный материал предназначен для обучения оператора колл-центра {operator_name},
который получает низкие баллы при обработке возражений типа "{block_name}".

- Средняя оценка обработки: **{weakness.get('operator_pct', 0)}%** (из 100%)
- Средний балл команды: **{weakness.get('team_avg_pct', 50)}%**
- Разрыв: **-{weakness.get('gap_pct', 0)}%**

Цель тренинга: научить оператора правильно реагировать на возражения клиентов данного типа.

## Конкретные возражения клиентов, которые оператор не смог обработать
{quotes or "- Данные отсутствуют"}

## Рекомендации экспертов по обработке таких возражений
{coaching or "- Следовать стандартным рекомендациям"}

## Фрагменты реальных разговоров — примеры неправильной обработки

{excerpts[:4000] if excerpts else "Примеры разговоров отсутствуют."}

## Правильная техника обработки подобных возражений
1. **Принятие** — выслушать клиента, показать понимание: "Я вас прекрасно понимаю..."
2. **Уточнение** — задать вопрос, чтобы понять истинную причину: "А что именно вас смущает?"
3. **Аргументация** — привести ценность, выгоды, примеры других клиентов
4. **Конкретное предложение** — предложить следующий шаг: встречу, информацию, альтернативу

## Типичные ошибки оператора при работе с этим типом возражений
- Сразу соглашается с клиентом и прощается, не пытаясь работать с возражением
- Игнорирует возражение и продолжает продажу
- Не задаёт уточняющих вопросов о причине отказа
- Не предлагает альтернативных решений (рассрочка, другой срок, онлайн)
- Спорит с клиентом вместо того, чтобы показать ценность

## Структура обучения
1. **Проблема** — оператор теряет клиентов, не умея обрабатывать возражения "{block_name}"
2. **Техника** — 4 шага обработки: принятие → уточнение → аргументация → предложение
3. **Примеры** — реальные фразы из звонков с правильной и неправильной реакцией
4. **Ключевое правило** — возражение клиента — это запрос на дополнительную информацию, а не отказ

## Важно
- Контент должен быть максимально практическим
- Использовать данные из реальных звонков оператора
- Показать разницу между правильной и неправильной обработкой возражения
- Фокус только на типе возражений "{block_name}" """

        # Enrich with detailed criteria info if evidence is sparse (fallback for quality blocks)
        extra_section = ""
        if not has_content and criteria:
            # Build detailed criteria explanation to reach minimum prompt length
            criteria_list = BLOCK_CRITERIA_RU.get(block, [])
            detailed_criteria = []
            for i, c in enumerate(criteria_list, 1):
                detailed_criteria.append(f"""{i}. **{c}**
   - Почему важно: этот навык напрямую влияет на конверсию и удовлетворённость клиента
   - Типичная ошибка: оператор пропускает этот шаг или выполняет его формально
   - Правильный подход: чётко, уверенно, с конкретными примерами из практики""")
            extra_section = f"""
## Подробный разбор критериев оценки области "{block_name}"
{chr(10).join(detailed_criteria)}

## Типичные ошибки операторов в области "{block_name}"
- Пропуск ключевых шагов (оператор переходит к следующему этапу, не завершив текущий)
- Формальное выполнение без вовлечения клиента
- Отсутствие персонализации под конкретного клиента
- Неумение адаптировать подход в зависимости от реакции клиента
- Монотонная речь без энтузиазма и уверенности
"""

        return f"""# Обучающий материал: "{block_name}" — тренинг для оператора

## Язык: РУССКИЙ (весь контент строго на русском языке)

## Введение
Данный материал предназначен для обучения оператора колл-центра {operator_name},
который получает низкие баллы в области "{block_name}".

- Текущий балл оператора: **{weakness.get('operator_pct', 0)}%**
- Средний балл команды: **{weakness.get('team_avg_pct', 50)}%**
- Разрыв: **-{weakness.get('gap_pct', 0)}%**

Цель тренинга: повысить навыки оператора в области "{block_name}" до уровня команды и выше.

## Типичные ошибки оператора из реальных звонков
{quotes or "- Оператор не использует правильные техники в данной области"}

## Рекомендации по улучшению
{coaching or "- Следовать стандартным рекомендациям по данной области"}

{f"## Критерии оценки качества:{chr(10)}{criteria}" if criteria else ""}
{extra_section}
## Фрагменты реальных разговоров для анализа
{excerpts[:4000] if excerpts else "Примеры типичных диалогов в данной области отсутствуют."}

## Структура обучения
1. **Проблема** — что именно делает оператор неправильно в области "{block_name}"
2. **Техника** — пошаговый алгоритм правильного поведения (3-4 шага)
3. **Примеры фраз** — конкретные фразы, которые оператор должен использовать
4. **Ключевое правило** — одно главное правило для запоминания

## Важно
- Контент должен быть практическим, с конкретными примерами
- Использовать данные из реальных звонков оператора
- Фокус только на области "{block_name}", не отвлекаться на другие темы"""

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

    @staticmethod
    def _parse_json_array(raw: str) -> list:
        """Robustly parse a JSON array from Gemini response."""
        # Strip markdown code fences
        raw = raw.strip()
        if raw.startswith("```"):
            raw = re.sub(r'^```\w*\n?', '', raw)
            raw = re.sub(r'\n?```$', '', raw)
            raw = raw.strip()

        # 1. Try direct parse
        try:
            result = json.loads(raw)
            if isinstance(result, list):
                return result
        except json.JSONDecodeError:
            pass

        # 2. Try to extract JSON array from text
        match = re.search(r'\[[\s\S]*\]', raw)
        if match:
            candidate = match.group()
            try:
                result = json.loads(candidate)
                if isinstance(result, list):
                    return result
            except json.JSONDecodeError:
                pass

            # 2a. Fix common Gemini issues: trailing commas before ] or }
            fixed = re.sub(r',\s*([}\]])', r'\1', candidate)
            try:
                result = json.loads(fixed)
                if isinstance(result, list):
                    return result
            except json.JSONDecodeError:
                pass

            # 2b. Fix smart/curly quotes → straight quotes
            fixed2 = candidate.replace('\u201c', '"').replace('\u201d', '"')
            fixed2 = fixed2.replace('\u2018', "'").replace('\u2019', "'")
            try:
                result = json.loads(fixed2)
                if isinstance(result, list):
                    return result
            except json.JSONDecodeError:
                pass

        # 3. Try extracting individual JSON objects via regex
        obj_matches = re.findall(r'\{[^{}]*\}', raw)
        if obj_matches:
            items = []
            for obj_str in obj_matches:
                # Fix trailing commas inside object
                obj_str = re.sub(r',\s*\}', '}', obj_str)
                try:
                    obj = json.loads(obj_str)
                    if isinstance(obj, dict):
                        items.append(obj)
                except json.JSONDecodeError:
                    continue
            if items:
                return items

        # 4. Last resort: split by newlines and create simple items,
        #    but strip JSON artifacts (brackets, braces, quotes, commas)
        lines = []
        for line in raw.split('\n'):
            line = line.strip()
            if not line or line in ('[', ']', '{', '}', ','):
                continue
            # Strip leading list markers and JSON artifacts
            line = re.sub(r'^[\-\*•\d.]+\s*', '', line)
            line = line.strip('"\',[]{} \t')
            # Skip lines that look like JSON keys (e.g. "label": ...)
            if re.match(r'^"?\w+"?\s*:', line):
                continue
            if len(line) > 5:
                lines.append(line)

        if lines:
            return [{"label": "Совет", "text": line} for line in lines[:6]]

        return []

    def _extract_relevant_excerpt(self, transcription: str, evidence_quotes: List[str]) -> str:
        """Extract the section of transcription around evidence quotes instead of just first 500 chars."""
        if not transcription:
            return ""
        if not evidence_quotes:
            # No quotes — return beginning, middle, end samples
            length = len(transcription)
            parts = []
            parts.append(transcription[:300])
            if length > 800:
                mid = length // 2
                parts.append(transcription[mid - 150:mid + 150])
            if length > 600:
                parts.append(transcription[-300:])
            return "\n...\n".join(parts)

        # Find each quote in transcription and extract surrounding context
        excerpts = []
        for quote in evidence_quotes[:3]:
            if not quote or len(quote) < 5:
                continue
            # Search for the quote (partial match, first 20 chars)
            search = quote[:30].lower()
            pos = transcription.lower().find(search)
            if pos >= 0:
                start = max(0, pos - 200)
                end = min(len(transcription), pos + len(quote) + 200)
                excerpts.append(transcription[start:end])
            else:
                # Try shorter search
                search_short = quote[:15].lower()
                pos = transcription.lower().find(search_short)
                if pos >= 0:
                    start = max(0, pos - 200)
                    end = min(len(transcription), pos + 400)
                    excerpts.append(transcription[start:end])

        if excerpts:
            return "\n---\n".join(excerpts[:3])
        # Fallback: beginning + end
        return transcription[:400] + "\n...\n" + transcription[-400:] if len(transcription) > 800 else transcription[:800]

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
            "responsible_user_id": rec.responsible_user_id,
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
            "affected_count": w.affected_count,
            "affected_operators": [
                {"id": a.id, "name": a.name, "score_pct": a.score_pct}
                for a in w.affected_operators
            ],
            "existing_training_id": w.existing_training_id,
            "is_repeat": w.is_repeat,
            "previous_training_id": w.previous_training_id,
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
