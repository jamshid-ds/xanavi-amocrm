#!/usr/bin/env python3
"""
Learning Portal API Routes

Endpoints for operators (personal data) and ROPs (team management).
Used by learn.xanavi-ai.uz frontend.
"""

import csv
import io
import json
import uuid
import logging
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, HTTPException, Depends, Query, BackgroundTasks
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, func, and_, or_, desc
from sqlalchemy.orm import selectinload

from backend.db import get_async_db
from backend.db.models import (
    Operator, Call, CallQualityScore, OperatorTeam,
    OperatorTeamTraining, TrainingType
)
from backend.routers.operators import get_current_operator, _hash_password
from backend.services.training_recommender import TrainingRecommenderService

router = APIRouter(prefix="/api/portal", tags=["Learning Portal"])


def _build_operator_call_filter(operator: dict):
    """
    Build SQLAlchemy filter that matches calls to operator.
    AmoCRM calls have operator_name but NULL operator_id.
    Mobile calls have operator_id set.
    Match by EITHER operator_id OR operator_name (full name).
    """
    conditions = [Call.operator_id == operator['id']]
    # Build full name for matching AmoCRM calls
    first = operator.get('name') or ''
    last = operator.get('last_name') or ''
    full_name = f"{first} {last}".strip()
    if full_name:
        conditions.append(Call.operator_name == full_name)
    # Also match by first name only as fallback
    if first and first != full_name:
        conditions.append(Call.operator_name == first)
    return or_(*conditions)




# ============================================================================
# TEMP: Lower operator scores for testing recommendations
# ============================================================================
@router.post("/debug/lower-scores")
async def debug_lower_scores(
    operator_login: str = Query(...),
    count: int = Query(10),
    _current_operator: dict = Depends(get_current_operator),
):
    """Lower opening & objection scores for an operator to trigger recommendations."""
    import random
    random.seed(99)

    async with get_async_db() as session:
        # Find operator
        result = await session.execute(
            select(Operator).where(Operator.login == operator_login)
        )
        op = result.scalar_one_or_none()
        if not op:
            raise HTTPException(404, f"Operator {operator_login} not found")

        # Find their calls
        op_filter = or_(Call.operator_id == op.id)
        if op.name:
            full = f"{op.name or ''} {op.last_name or ''}".strip()
            op_filter = or_(Call.operator_id == op.id, Call.operator_name == full)

        result = await session.execute(
            select(Call.id).where(
                and_(Call.user_id == op.user_id, op_filter)
            ).order_by(desc(Call.call_created_at)).limit(count)
        )
        call_ids = [r[0] for r in result.all()]

        if not call_ids:
            return {"error": "No calls found"}

        # Lower their quality scores
        updated = 0
        for cid in call_ids:
            result = await session.execute(
                select(CallQualityScore).where(CallQualityScore.call_id == cid)
            )
            qs = result.scalar_one_or_none()
            if qs:
                # Make opening very low (1-3 out of 10 = 10-30%)
                qs.opening_score = random.randint(1, 3)
                # Make objection low (3-6 out of 20 = 15-30%)
                qs.objection_score = random.randint(3, 6)
                # Recalculate total
                qs.total_score = (
                    qs.opening_score + qs.discovery_score +
                    qs.presentation_score + qs.objection_score + qs.closing_score
                )
                updated += 1

        await session.commit()

    return {
        "operator": operator_login,
        "calls_updated": updated,
        "message": f"Lowered opening (1-3/10) and objection (3-6/20) scores for {updated} calls"
    }


# ============================================================================
# TEMP: Regenerate content for empty training
# ============================================================================
@router.post("/debug/fill-training/{training_id}")
async def debug_fill_training(training_id: int, _current_operator: dict = Depends(get_current_operator)):
    """Fill an empty training with content via Gemini."""
    from backend.gemini_client import get_gemini_client
    import json as _json

    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType).where(TrainingType.id == training_id)
        )
        tt = result.scalar_one_or_none()
        if not tt:
            raise HTTPException(404, "Training not found")

        if tt.content_blocks and len(tt.content_blocks) > 0:
            return {"message": "Training already has content", "blocks": len(tt.content_blocks)}

        training_name = tt.name
        description = tt.description or ""

        # Generate content via Gemini
        client = get_gemini_client()

        # 1. Text analysis
        text_prompt = f"""Ты тренер по продажам. Напиши обучающий текст для оператора колл-центра.
Тема: {training_name}
{description}

Напиши 3-4 абзаца на русском языке:
1. Почему эта тема важна
2. Основные ошибки операторов
3. Ключевые принципы и техники
4. Практические советы

Только текст, без заголовков и форматирования."""

        text_resp = client.models.generate_content(model="gemini-2.0-flash", contents=text_prompt)
        text_content = text_resp.text.strip()

        # 2. Phrases
        phrases_prompt = f"""Тема: {training_name}
Сгенерируй 6 готовых фраз для оператора колл-центра по этой теме.
Формат JSON массив: [{{"label": "Категория", "text": "Фраза оператора"}}]
Только JSON, без markdown."""

        phrases_resp = client.models.generate_content(model="gemini-2.0-flash", contents=phrases_prompt)
        phrases_raw = phrases_resp.text.strip()
        if phrases_raw.startswith("```"):
            phrases_raw = phrases_raw.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        try:
            phrases_items = _json.loads(phrases_raw)
        except Exception:
            phrases_items = [{"label": "Совет", "text": phrases_raw[:200]}]

        # 3. Checklist
        checklist_prompt = f"""Тема: {training_name}
Сгенерируй чеклист из 5 пунктов для подготовки оператора.
Формат: JSON массив строк ["пункт1", "пункт2", ...]
Только JSON."""

        checklist_resp = client.models.generate_content(model="gemini-2.0-flash", contents=checklist_prompt)
        checklist_raw = checklist_resp.text.strip()
        if checklist_raw.startswith("```"):
            checklist_raw = checklist_raw.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        try:
            checklist_items = _json.loads(checklist_raw)
        except Exception:
            checklist_items = ["Подготовиться к звонку", "Изучить материалы", "Практиковать фразы"]

        # Build content blocks
        blocks = [
            {"type": "text", "title": "Теоретический разбор", "content": text_content},
            {"type": "checklist", "title": "Чеклист подготовки", "items": checklist_items},
            {"type": "phrases", "title": "Готовые фразы", "items": phrases_items},
        ]

        tt.content_blocks = blocks
        await session.commit()

    return {
        "message": f"Generated {len(blocks)} content blocks for training {training_id}",
        "training_name": training_name,
        "blocks": [b["type"] for b in blocks],
    }


# ============================================================================
# Schemas
# ============================================================================

class PortalCallResponse(BaseModel):
    id: int
    phone_number: Optional[str] = None
    operator_name: Optional[str] = None
    call_created_at: Optional[int] = None
    source_type: str = 'call'
    call_direction: Optional[str] = None
    total_score: Optional[int] = None
    has_transcription: bool = False


class PortalCallDetailResponse(BaseModel):
    id: int
    phone_number: Optional[str] = None
    operator_name: Optional[str] = None
    call_created_at: Optional[int] = None
    source_type: str = 'call'
    call_direction: Optional[str] = None
    transcription: Optional[str] = None
    total_score: Optional[int] = None
    opening_score: Optional[int] = None
    discovery_score: Optional[int] = None
    presentation_score: Optional[int] = None
    objection_score: Optional[int] = None
    closing_score: Optional[int] = None
    top_strengths: Optional[list] = None
    top_improvements: Optional[list] = None


class ScoreCategoryResponse(BaseModel):
    category: str
    avg_score: float
    max_possible: int
    count: int


class MyScoresResponse(BaseModel):
    avg_total: float
    total_calls: int
    scored_calls: int
    categories: List[ScoreCategoryResponse]
    trend: List[dict]


class TeamDashboardResponse(BaseModel):
    team_name: str
    operator_count: int
    avg_score: float
    total_calls: int
    active_trainings: int
    norma_count: int = 0
    snizhen_count: int = 0
    kritichny_count: int = 0
    courses_on_time_pct: float = 0.0
    total_courses: int = 0


class TeamOperatorResponse(BaseModel):
    id: int
    name: str
    last_name: Optional[str] = None
    login: str
    email: Optional[str] = None
    phone: Optional[str] = None
    role: str = 'operator'
    is_active: bool = True
    avg_score: Optional[float] = None
    calls_count: int = 0
    trend: Optional[float] = None
    status: str = 'no_data'
    salary_impact: int = 0
    assigned_courses: List[str] = []
    completed_courses: int = 0
    total_assigned_courses: int = 0
    last_training_date: Optional[str] = None
    responsible_user_id: Optional[int] = None


class TrainingResponse(BaseModel):
    id: int
    training_name: str
    description: Optional[str] = None
    content_type: str = 'course'
    duration_minutes: int = 30
    status: str = 'pending'
    assigned_at: Optional[str] = None
    due_date: Optional[str] = None
    operator_status: Optional[dict] = None
    content_blocks: Optional[list] = None
    pass_threshold: int = 80


class TrainingAssignRequest(BaseModel):
    training_type_id: int
    due_date: Optional[str] = None


class OperatorCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    last_name: Optional[str] = Field(None, max_length=255)
    login: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6)
    email: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)


class OperatorUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    last_name: Optional[str] = Field(None, max_length=255)
    email: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    password: Optional[str] = Field(None, min_length=3, max_length=255)
    is_active: Optional[bool] = None


class ProgressMatrixResponse(BaseModel):
    operators: List[dict]
    trainings: List[dict]
    matrix: List[dict]


# ============================================================================
# Operator (personal) endpoints
# ============================================================================

@router.get("/my-calls")
async def get_my_calls(
    operator: dict = Depends(get_current_operator),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    date_from: Optional[int] = Query(None),
    date_to: Optional[int] = Query(None),
):
    """Get operator's own calls with pagination and date filter"""
    call_filter = _build_operator_call_filter(operator)
    # Also scope to user_id to prevent cross-account matches
    user_filter = Call.user_id == operator['user_id']

    async with get_async_db() as session:
        query = (
            select(Call, CallQualityScore.total_score)
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(call_filter, user_filter)
        )

        if date_from:
            query = query.where(Call.call_created_at >= date_from)
        if date_to:
            query = query.where(Call.call_created_at <= date_to)

        # Count total
        count_query = (
            select(func.count(Call.id))
            .where(call_filter, user_filter)
        )
        if date_from:
            count_query = count_query.where(Call.call_created_at >= date_from)
        if date_to:
            count_query = count_query.where(Call.call_created_at <= date_to)

        total_result = await session.execute(count_query)
        total = total_result.scalar() or 0

        # Paginate
        query = query.order_by(desc(Call.call_created_at))
        query = query.offset((page - 1) * per_page).limit(per_page)

        result = await session.execute(query)
        rows = result.all()

    calls = [
        PortalCallResponse(
            id=call.id,
            phone_number=call.phone_number,
            operator_name=call.operator_name,
            call_created_at=call.call_created_at,
            source_type=call.source_type,
            call_direction=call.call_direction,
            total_score=score,
            has_transcription=bool(call.transcription)
        )
        for call, score in rows
    ]

    return {
        "calls": [c.model_dump() for c in calls],
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page if per_page else 1
    }


@router.get("/my-calls/{call_id}")
async def get_my_call_detail(
    call_id: int,
    operator: dict = Depends(get_current_operator),
):
    """Get single call detail with quality scores"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Call, CallQualityScore)
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(
                Call.id == call_id,
                _build_operator_call_filter(operator),
                Call.user_id == operator['user_id']
            )
        )
        row = result.one_or_none()

    if not row:
        raise HTTPException(status_code=404, detail="Call not found")

    call, qs = row

    return PortalCallDetailResponse(
        id=call.id,
        phone_number=call.phone_number,
        operator_name=call.operator_name,
        call_created_at=call.call_created_at,
        source_type=call.source_type,
        call_direction=call.call_direction,
        transcription=call.transcription,
        total_score=qs.total_score if qs else None,
        opening_score=qs.opening_score if qs else None,
        discovery_score=qs.discovery_score if qs else None,
        presentation_score=qs.presentation_score if qs else None,
        objection_score=qs.objection_score if qs else None,
        closing_score=qs.closing_score if qs else None,
        top_strengths=qs.top_strengths if qs else None,
        top_improvements=qs.top_improvements if qs else None,
    )


@router.get("/my-scores")
async def get_my_scores(
    operator: dict = Depends(get_current_operator),
    days: int = Query(30, ge=7, le=365),
):
    """Get operator's scores breakdown by category + trend"""
    async with get_async_db() as session:
        cutoff = int((datetime.now() - timedelta(days=days)).timestamp())

        call_filter = _build_operator_call_filter(operator)
        user_filter = Call.user_id == operator['user_id']

        # Get all scored calls
        result = await session.execute(
            select(CallQualityScore)
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(call_filter, user_filter, Call.call_created_at >= cutoff)
            .order_by(Call.call_created_at)
        )
        scores = result.scalars().all()

        # Total calls count
        total_result = await session.execute(
            select(func.count(Call.id))
            .where(call_filter, user_filter, Call.call_created_at >= cutoff)
        )
        total_calls = total_result.scalar() or 0

    if not scores:
        return MyScoresResponse(
            avg_total=0, total_calls=total_calls, scored_calls=0,
            categories=[], trend=[]
        )

    scored_calls = len(scores)
    avg_total = sum(s.total_score or 0 for s in scores) / scored_calls

    categories = [
        ScoreCategoryResponse(
            category="opening", max_possible=10, count=scored_calls,
            avg_score=sum(s.opening_score or 0 for s in scores) / scored_calls
        ),
        ScoreCategoryResponse(
            category="discovery", max_possible=25, count=scored_calls,
            avg_score=sum(s.discovery_score or 0 for s in scores) / scored_calls
        ),
        ScoreCategoryResponse(
            category="presentation", max_possible=30, count=scored_calls,
            avg_score=sum(s.presentation_score or 0 for s in scores) / scored_calls
        ),
        ScoreCategoryResponse(
            category="objection", max_possible=20, count=scored_calls,
            avg_score=sum(s.objection_score or 0 for s in scores) / scored_calls
        ),
        ScoreCategoryResponse(
            category="closing", max_possible=15, count=scored_calls,
            avg_score=sum(s.closing_score or 0 for s in scores) / scored_calls
        ),
    ]

    # Trend: group by week
    trend = []
    week_scores = {}
    for s in scores:
        week_key = s.analyzed_at // (7 * 86400) if s.analyzed_at else 0
        if week_key not in week_scores:
            week_scores[week_key] = []
        week_scores[week_key].append(s.total_score or 0)

    for week_key in sorted(week_scores.keys()):
        vals = week_scores[week_key]
        trend.append({
            "week": week_key * 7 * 86400,
            "avg_score": round(sum(vals) / len(vals), 1),
            "count": len(vals)
        })

    return MyScoresResponse(
        avg_total=round(avg_total, 1),
        total_calls=total_calls,
        scored_calls=scored_calls,
        categories=categories,
        trend=trend
    )


# ============================================================================
# ROP (team) endpoints
# ============================================================================

@router.get("/team/dashboard")
async def get_team_dashboard(
    operator: dict = Depends(get_current_operator),
):
    """Team KPI dashboard for ROP"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    async with get_async_db() as session:
        # Get team info
        team_result = await session.execute(
            select(OperatorTeam).where(OperatorTeam.id == team_id)
        )
        team = team_result.scalar_one_or_none()
        if not team:
            raise HTTPException(status_code=404, detail="Team not found")

        # Count team operators
        op_count_result = await session.execute(
            select(func.count(Operator.id))
            .where(Operator.team_id == team_id, Operator.is_active == True)
        )
        operator_count = op_count_result.scalar() or 0

        # Get team operators (id + name for dual matching)
        ops_result = await session.execute(
            select(Operator.id, Operator.name).where(Operator.team_id == team_id)
        )
        ops_data = ops_result.all()
        op_ids = [r[0] for r in ops_data]
        op_names = [r[1] for r in ops_data if r[1]]

        # Build team call filter: operator_id IN (...) OR operator_name IN (...)
        team_call_conditions = []
        if op_ids:
            team_call_conditions.append(Call.operator_id.in_(op_ids))
        if op_names:
            team_call_conditions.append(Call.operator_name.in_(op_names))
        team_call_filter = or_(*team_call_conditions) if team_call_conditions else Call.operator_id == -1

        # Avg score across team calls (last 30 days)
        cutoff = int((datetime.now() - timedelta(days=30)).timestamp())
        user_filter = Call.user_id == operator['user_id']
        avg_result = await session.execute(
            select(func.avg(CallQualityScore.total_score))
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(team_call_filter, user_filter, Call.call_created_at >= cutoff)
        )
        avg_score = avg_result.scalar() or 0

        # Total calls
        calls_result = await session.execute(
            select(func.count(Call.id))
            .where(team_call_filter, user_filter, Call.call_created_at >= cutoff)
        )
        total_calls = calls_result.scalar() or 0

        # Active trainings
        training_result = await session.execute(
            select(func.count(OperatorTeamTraining.id))
            .where(
                OperatorTeamTraining.team_id == team_id,
                OperatorTeamTraining.status.in_(['pending', 'in_progress'])
            )
        )
        active_trainings = training_result.scalar() or 0

        # Per-operator avg scores for status classification
        per_op_result = await session.execute(
            select(
                Operator.id,
                func.avg(CallQualityScore.total_score).label('avg_score')
            )
            .outerjoin(Call, and_(
                or_(
                    Call.operator_id == Operator.id,
                    Call.operator_name == Operator.name
                ),
                Call.call_created_at >= cutoff
            ))
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(Operator.team_id == team_id, Operator.is_active == True)
            .group_by(Operator.id)
        )
        per_op_rows = per_op_result.all()

        norma_count = 0
        snizhen_count = 0
        kritichny_count = 0
        for _, op_avg in per_op_rows:
            if op_avg is None:
                continue
            avg_val = float(op_avg)
            if avg_val >= 60:
                norma_count += 1
            elif avg_val >= 40:
                snizhen_count += 1
            else:
                kritichny_count += 1

        # Courses stats: on-time completion percentage
        all_trainings_result = await session.execute(
            select(OperatorTeamTraining)
            .where(OperatorTeamTraining.team_id == team_id)
        )
        all_trainings = all_trainings_result.scalars().all()

        total_courses = 0
        on_time_count = 0
        for t in all_trainings:
            op_status = t.operator_status or {}
            for op_id_key, st_data in op_status.items():
                total_courses += 1
                if st_data.get("status") == "completed":
                    completed_at_str = st_data.get("completed_at")
                    if completed_at_str and t.due_date:
                        try:
                            completed_dt = datetime.fromisoformat(completed_at_str)
                            if completed_dt <= t.due_date:
                                on_time_count += 1
                        except (ValueError, TypeError):
                            pass
                    elif completed_at_str and not t.due_date:
                        # No due date means always on time
                        on_time_count += 1

        courses_on_time_pct = round((on_time_count / total_courses * 100), 1) if total_courses > 0 else 0.0

    return TeamDashboardResponse(
        team_name=team.name,
        operator_count=operator_count,
        avg_score=round(float(avg_score), 1),
        total_calls=total_calls,
        active_trainings=active_trainings,
        norma_count=norma_count,
        snizhen_count=snizhen_count,
        kritichny_count=kritichny_count,
        courses_on_time_pct=courses_on_time_pct,
        total_courses=total_courses
    )


@router.get("/team/operators")
async def get_team_operators(
    operator: dict = Depends(get_current_operator),
):
    """List operators in ROP's team with scores"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    cutoff = int((datetime.now() - timedelta(days=30)).timestamp())
    now_ts = int(datetime.now().timestamp())
    week_ago = now_ts - 7 * 86400
    two_weeks_ago = now_ts - 14 * 86400

    async with get_async_db() as session:
        # Get operators with avg score and call count
        # Match calls by operator_id OR operator_name (AmoCRM calls have no operator_id)
        result = await session.execute(
            select(
                Operator,
                func.avg(CallQualityScore.total_score).label('avg_score'),
                func.count(Call.id).label('calls_count'),
                func.max(Call.responsible_user_id).label('responsible_user_id'),
            )
            .outerjoin(Call, and_(
                or_(
                    Call.operator_id == Operator.id,
                    Call.operator_name == Operator.name
                ),
                Call.call_created_at >= cutoff
            ))
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(Operator.team_id == team_id)
            .group_by(Operator.id)
            .order_by(Operator.name)
        )
        rows = result.all()

        # Compute trend per operator: this week avg vs last week avg
        op_list = [r[0] for r in rows]
        trend_map = {}
        user_filter = Call.user_id == operator['user_id']
        for op in op_list:
            call_match = or_(Call.operator_id == op.id, Call.operator_name == op.name) if op.name else (Call.operator_id == op.id)
            # This week avg
            tw_result = await session.execute(
                select(func.avg(CallQualityScore.total_score))
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(call_match, user_filter, Call.call_created_at >= week_ago)
            )
            tw_avg = tw_result.scalar()

            # Last week avg
            lw_result = await session.execute(
                select(func.avg(CallQualityScore.total_score))
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(call_match, user_filter, Call.call_created_at >= two_weeks_ago, Call.call_created_at < week_ago)
            )
            lw_avg = lw_result.scalar()

            if tw_avg is not None and lw_avg is not None:
                trend_map[op.id] = round(float(tw_avg) - float(lw_avg), 1)
            else:
                trend_map[op.id] = None

        # Get team trainings for courses info
        trainings_result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(OperatorTeamTraining.team_id == team_id)
        )
        training_rows = trainings_result.all()

        # Build per-operator course data
        # Each operator may have different assigned courses based on operator_status
        def _get_operator_courses(op_id: int):
            """Get courses actually assigned to this operator (present in operator_status)"""
            names = []
            for ott, tt in training_rows:
                op_status = ott.operator_status or {}
                if str(op_id) in op_status:
                    names.append(tt.name)
            return names

        op_completed = {}  # op_id -> count of completed
        op_last_training = {}  # op_id -> latest completed_at ISO string
        for ott, tt in training_rows:
            op_status = ott.operator_status or {}
            for op_id_key, st_data in op_status.items():
                oid = int(op_id_key)
                if st_data.get("status") == "completed":
                    op_completed[oid] = op_completed.get(oid, 0) + 1
                    completed_at_str = st_data.get("completed_at")
                    if completed_at_str:
                        existing = op_last_training.get(oid)
                        if existing is None or completed_at_str > existing:
                            op_last_training[oid] = completed_at_str

        # Get responsible_user_id mapping (inside same session)
        resp_result = await session.execute(
            select(
                Call.operator_name,
                func.max(Call.responsible_user_id),
            )
            .where(Call.user_id == operator["user_id"])
            .group_by(Call.operator_name)
        )
        resp_map = {r[0]: r[1] for r in resp_result.all() if r[1]}

    def _derive_status(avg):
        if avg is None:
            return "no_data"
        if avg >= 60:
            return "norma"
        if avg >= 40:
            return "snizhen"
        return "kritichny"

    def _derive_salary_impact(avg):
        if avg is None:
            return 0
        if avg >= 80:
            return 5
        if avg >= 60:
            return 0
        if avg >= 40:
            return -5
        return -12

    operators = [
        TeamOperatorResponse(
            id=op.id,
            name=op.name,
            last_name=op.last_name,
            login=op.login,
            email=op.email,
            phone=op.phone,
            role=op.role,
            is_active=op.is_active,
            avg_score=round(float(avg), 1) if avg else None,
            calls_count=count or 0,
            trend=trend_map.get(op.id),
            status=_derive_status(float(avg) if avg else None),
            salary_impact=_derive_salary_impact(float(avg) if avg else None),
            assigned_courses=_get_operator_courses(op.id),
            completed_courses=op_completed.get(op.id, 0),
            total_assigned_courses=len(_get_operator_courses(op.id)),
            last_training_date=op_last_training.get(op.id),
            responsible_user_id=resp_map.get(op.name),
        )
        for op, avg, count, _resp_uid in rows
    ]

    return {"operators": [o.model_dump() for o in operators]}


@router.get("/team/export-csv")
async def export_team_csv(
    operator: dict = Depends(get_current_operator),
):
    """Export team operator data as CSV"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    # Reuse team operators logic
    response = await get_team_operators(operator)
    operators = response["operators"]

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Name", "Avg Score", "Status", "Completed Courses", "Total Courses", "Salary Impact"])

    for op in operators:
        full_name = op["name"]
        if op.get("last_name"):
            full_name += f" {op['last_name']}"
        writer.writerow([
            full_name,
            op.get("avg_score", ""),
            op.get("status", "no_data"),
            op.get("completed_courses", 0),
            op.get("total_assigned_courses", 0),
            op.get("salary_impact", 0),
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=team_operators.csv"}
    )


@router.get("/team/training-types")
async def get_team_training_types(
    operator: dict = Depends(get_current_operator),
):
    """List available training types for assignment"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType)
            .where(TrainingType.user_id == operator['user_id'])
            .order_by(TrainingType.name)
        )
        types = result.scalars().all()

    return {
        "training_types": [
            {
                "id": tt.id,
                "name": tt.name,
                "description": tt.description,
                "duration_minutes": tt.duration_minutes,
                "content_type": tt.content_type,
            }
            for tt in types
        ]
    }


@router.post("/team/operators", status_code=201)
async def create_team_operator(
    data: OperatorCreateRequest,
    operator: dict = Depends(get_current_operator),
):
    """Create operator and auto-assign to ROP's team"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    async with get_async_db() as session:
        # Check login uniqueness
        dup = await session.execute(
            select(Operator).where(Operator.login == data.login)
        )
        if dup.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Login already exists")

        hashed = _hash_password(data.password)
        new_op = Operator(
            user_id=operator['user_id'],
            team_id=team_id,
            name=data.name,
            last_name=data.last_name,
            login=data.login,
            password=hashed,
            email=data.email,
            phone=data.phone,
            role='operator',
            is_active=True,
            created_at=int(datetime.now().timestamp())
        )
        session.add(new_op)
        await session.flush()

        return {
            "id": new_op.id,
            "name": new_op.name,
            "login": new_op.login,
            "team_id": team_id
        }


@router.patch("/team/operators/{op_id}")
async def update_team_operator(
    op_id: int,
    data: OperatorUpdateRequest,
    operator: dict = Depends(get_current_operator),
):
    """Update operator (only in ROP's own team)"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')

    async with get_async_db() as session:
        result = await session.execute(
            select(Operator).where(
                Operator.id == op_id,
                Operator.team_id == team_id
            )
        )
        op = result.scalar_one_or_none()
        if not op:
            raise HTTPException(status_code=404, detail="Operator not found in your team")

        if data.name is not None:
            op.name = data.name
        if data.last_name is not None:
            op.last_name = data.last_name
        if data.email is not None:
            op.email = data.email
        if data.phone is not None:
            op.phone = data.phone
        if data.is_active is not None:
            op.is_active = data.is_active
        if data.password is not None:
            op.password = _hash_password(data.password)

        await session.flush()

    return {"status": "updated", "id": op_id}


@router.get("/team/trainings")
async def get_team_trainings(
    operator: dict = Depends(get_current_operator),
):
    """List trainings assigned to ROP's team"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    async with get_async_db() as session:
        result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(OperatorTeamTraining.team_id == team_id)
            .order_by(desc(OperatorTeamTraining.assigned_at))
        )
        rows = result.all()

        # Build operator name map for all operator IDs in statuses
        all_op_ids = set()
        for ott, tt in rows:
            if ott.operator_status:
                all_op_ids.update(int(k) for k in ott.operator_status.keys() if k.isdigit())
        op_name_map = {}
        if all_op_ids:
            ops_result = await session.execute(
                select(Operator.id, Operator.name, Operator.last_name)
                .where(Operator.id.in_(list(all_op_ids)))
            )
            for op_id, name, last_name in ops_result.all():
                op_name_map[str(op_id)] = f"{name} {last_name or ''}".strip()

    # Enrich operator_status with names
    trainings = []
    for ott, tt in rows:
        enriched_status = {}
        if ott.operator_status:
            for op_id_str, info in ott.operator_status.items():
                enriched_status[op_id_str] = {
                    **(info if isinstance(info, dict) else {}),
                    "name": op_name_map.get(op_id_str, f"#{op_id_str}"),
                }
        trainings.append(TrainingResponse(
            id=ott.id,
            training_name=tt.name,
            description=tt.description,
            content_type=tt.content_type,
            duration_minutes=tt.duration_minutes,
            status=ott.status,
            assigned_at=ott.assigned_at.isoformat() if ott.assigned_at else None,
            due_date=ott.due_date.isoformat() if ott.due_date else None,
            operator_status=enriched_status,
            content_blocks=tt.content_blocks,
            pass_threshold=tt.pass_threshold,
        ))

    return {"trainings": [t.model_dump() for t in trainings]}


@router.post("/team/trainings/assign")
async def assign_training(
    data: TrainingAssignRequest,
    operator: dict = Depends(get_current_operator),
):
    """Assign a training to ROP's team"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    async with get_async_db() as session:
        # Verify training type exists and belongs to same user
        tt_result = await session.execute(
            select(TrainingType).where(
                TrainingType.id == data.training_type_id,
                TrainingType.user_id == operator['user_id']
            )
        )
        tt = tt_result.scalar_one_or_none()
        if not tt:
            raise HTTPException(status_code=404, detail="Training type not found")

        # Check if already assigned
        existing = await session.execute(
            select(OperatorTeamTraining).where(
                OperatorTeamTraining.team_id == team_id,
                OperatorTeamTraining.training_type_id == data.training_type_id
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Training already assigned to this team")

        # Build initial operator_status
        ops_result = await session.execute(
            select(Operator.id).where(Operator.team_id == team_id, Operator.is_active == True)
        )
        op_ids = [row[0] for row in ops_result.all()]

        initial_status = {
            str(oid): {"status": "pending", "score": None, "completed_at": None}
            for oid in op_ids
        }

        due = None
        if data.due_date:
            try:
                due = datetime.fromisoformat(data.due_date)
            except ValueError:
                pass

        ott = OperatorTeamTraining(
            team_id=team_id,
            training_type_id=data.training_type_id,
            operator_status=initial_status,
            status='pending',
            due_date=due
        )
        session.add(ott)
        await session.flush()

        return {"id": ott.id, "status": "assigned"}


@router.get("/team/progress")
async def get_team_progress(
    operator: dict = Depends(get_current_operator),
):
    """Get training progress matrix: operators x trainings"""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP access required")

    team_id = operator.get('team_id')
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    async with get_async_db() as session:
        # Get operators
        ops_result = await session.execute(
            select(Operator)
            .where(Operator.team_id == team_id)
            .order_by(Operator.name)
        )
        operators = ops_result.scalars().all()

        # Get team trainings
        trainings_result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(OperatorTeamTraining.team_id == team_id)
            .order_by(desc(OperatorTeamTraining.assigned_at))
        )
        training_rows = trainings_result.all()

    operators_list = [
        {"id": op.id, "name": op.name, "last_name": op.last_name}
        for op in operators
    ]

    trainings_list = [
        {"id": ott.id, "name": tt.name, "status": ott.status}
        for ott, tt in training_rows
    ]

    # Build matrix
    matrix = []
    for ott, tt in training_rows:
        op_status = ott.operator_status or {}
        for op in operators:
            status_data = op_status.get(str(op.id), {"status": "not_assigned"})
            matrix.append({
                "operator_id": op.id,
                "training_id": ott.id,
                "status": status_data.get("status", "not_assigned"),
                "score": status_data.get("score"),
                "completed_at": status_data.get("completed_at")
            })

    return ProgressMatrixResponse(
        operators=operators_list,
        trainings=trainings_list,
        matrix=matrix
    )


# ============================================================================
# Shared: My trainings (for all roles)
# ============================================================================

@router.get("/my-trainings")
async def get_my_trainings(
    operator: dict = Depends(get_current_operator),
):
    """Get trainings assigned to operator's team"""
    team_id = operator.get('team_id')
    if not team_id:
        return {"trainings": []}

    async with get_async_db() as session:
        result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(OperatorTeamTraining.team_id == team_id)
            .order_by(desc(OperatorTeamTraining.assigned_at))
        )
        rows = result.all()

    trainings = []
    op_id_str = str(operator['id'])
    for ott, tt in rows:
        op_status_dict = ott.operator_status or {}
        # Only show trainings where this operator is actually assigned
        if op_id_str not in op_status_dict:
            continue
        op_status = op_status_dict[op_id_str]
        trainings.append({
            "id": ott.id,
            "training_type_id": tt.id,
            "training_name": tt.name,
            "description": tt.description,
            "content_type": tt.content_type,
            "duration_minutes": tt.duration_minutes,
            "pass_threshold": tt.pass_threshold,
            "content_blocks": tt.content_blocks,
            "practice_goals": tt.practice_goals,
            "my_status": op_status.get("status", "pending"),
            "my_score": op_status.get("score"),
            "assigned_at": ott.assigned_at.isoformat() if ott.assigned_at else None,
            "due_date": ott.due_date.isoformat() if ott.due_date else None,
        })

    return {"trainings": trainings}


@router.get("/training/{training_id}")
async def get_training_detail(
    training_id: int,
    operator: dict = Depends(get_current_operator),
):
    """Get single training detail with content blocks"""
    team_id = operator.get('team_id')

    async with get_async_db() as session:
        result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(
                OperatorTeamTraining.id == training_id,
                OperatorTeamTraining.team_id == team_id
            )
        )
        row = result.one_or_none()

    if not row:
        raise HTTPException(status_code=404, detail="Training not found")

    ott, tt = row
    op_id_str = str(operator['id'])
    op_status = (ott.operator_status or {}).get(op_id_str, {"status": "pending"})

    return {
        "id": ott.id,
        "training_type_id": tt.id,
        "training_name": tt.name,
        "description": tt.description,
        "content_type": tt.content_type,
        "duration_minutes": tt.duration_minutes,
        "pass_threshold": tt.pass_threshold,
        "content_blocks": tt.content_blocks,
        "practice_goals": tt.practice_goals,
        "client_persona": tt.client_persona,
        "my_status": op_status.get("status", "pending"),
        "my_score": op_status.get("score"),
        "assigned_at": ott.assigned_at.isoformat() if ott.assigned_at else None,
        "due_date": ott.due_date.isoformat() if ott.due_date else None,
    }


class TrainingCompleteRequest(BaseModel):
    score: Optional[int] = Field(None, ge=0, le=100)


@router.post("/training/{training_id}/complete")
async def complete_training(
    training_id: int,
    data: TrainingCompleteRequest = TrainingCompleteRequest(),
    operator: dict = Depends(get_current_operator),
):
    """Mark training as completed for current operator"""
    team_id = operator.get('team_id')
    op_id_str = str(operator['id'])

    async with get_async_db() as session:
        result = await session.execute(
            select(OperatorTeamTraining)
            .where(
                OperatorTeamTraining.id == training_id,
                OperatorTeamTraining.team_id == team_id
            )
        )
        ott = result.scalar_one_or_none()
        if not ott:
            raise HTTPException(status_code=404, detail="Training not found")

        # Update operator status in JSONB
        op_status = dict(ott.operator_status or {})
        op_status[op_id_str] = {
            "status": "completed",
            "score": data.score,
            "completed_at": datetime.utcnow().isoformat(),
        }
        ott.operator_status = op_status

        # Check if all operators completed → update overall status
        all_statuses = [v.get("status") for v in op_status.values()]
        if all(s == "completed" for s in all_statuses):
            ott.status = "completed"
            ott.completed_at = datetime.utcnow()
        elif any(s == "completed" for s in all_statuses):
            ott.status = "in_progress"

        await session.flush()

    return {"status": "completed", "training_id": training_id}


@router.post("/training/{training_id}/start")
async def start_training(
    training_id: int,
    operator: dict = Depends(get_current_operator),
):
    """Mark training as in_progress for current operator"""
    team_id = operator.get('team_id')
    op_id_str = str(operator['id'])

    async with get_async_db() as session:
        result = await session.execute(
            select(OperatorTeamTraining)
            .where(
                OperatorTeamTraining.id == training_id,
                OperatorTeamTraining.team_id == team_id
            )
        )
        ott = result.scalar_one_or_none()
        if not ott:
            raise HTTPException(status_code=404, detail="Training not found")

        op_status = dict(ott.operator_status or {})
        current = op_status.get(op_id_str, {})
        if current.get("status") != "completed":
            op_status[op_id_str] = {
                **current,
                "status": "in_progress",
            }
            ott.operator_status = op_status

            if ott.status == "pending":
                ott.status = "in_progress"

            await session.flush()

    return {"status": "in_progress", "training_id": training_id}


# ════════════════════════════════════════════════════════════════════════════
# TRAINING RECOMMENDATIONS
# ════════════════════════════════════════════════════════════════════════════

recommendation_tasks: Dict[str, Dict[str, Any]] = {}


class ApproveRecommendationRequest(BaseModel):
    operator_ids: List[int]  # can be multiple operators for shared training
    weakness_type: str  # "quality_block" or "objection_category"
    block: Optional[str] = None
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    operator_score: Optional[float] = None
    operator_pct: Optional[float] = None
    team_avg_pct: Optional[float] = None
    max_possible: Optional[float] = None
    gap_pct: Optional[float] = None
    call_ids: List[int] = []
    generate_audio: bool = True
    generate_video: bool = False
    existing_training_id: Optional[int] = None  # reuse existing training


@router.get("/team/recommendations")
async def get_team_recommendations(
    operator: dict = Depends(get_current_operator),
    days: int = Query(30, ge=7, le=365),
    min_calls: int = Query(5, ge=1, le=50),
):
    """Get training recommendations for all operators in the team."""
    if operator.get("role") not in ("rop", "admin"):
        raise HTTPException(status_code=403, detail="ROP or admin role required")
    team_id = operator.get("team_id")
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    service = TrainingRecommenderService()
    async with get_async_db() as session:
        return await service.get_team_recommendations(
            session=session,
            team_id=team_id,
            user_id=operator["user_id"],
            days=days,
            min_calls=min_calls,
        )


@router.post("/team/recommendations/approve")
async def approve_recommendation(
    req: ApproveRecommendationRequest,
    background_tasks: BackgroundTasks,
    operator: dict = Depends(get_current_operator),
):
    """Approve a recommendation and start training content generation."""
    if operator.get("role") not in ("rop", "admin"):
        raise HTTPException(status_code=403, detail="ROP or admin role required")
    team_id = operator.get("team_id")
    if not team_id:
        raise HTTPException(status_code=400, detail="Operator not assigned to a team")

    # Bug #20 fix: Cleanup old completed/failed tasks (>1 hour) to prevent memory leak
    now = datetime.utcnow()
    stale = [
        k for k, v in recommendation_tasks.items()
        if v.get("completed_at") and (now - datetime.fromisoformat(v["completed_at"])).total_seconds() > 3600
    ]
    for k in stale:
        del recommendation_tasks[k]

    # Bug #23 fix: Deduplicate — check if there's already a running task for the same weakness/operator combo
    for existing_task in recommendation_tasks.values():
        if existing_task.get("status") in ("pending", "running"):
            task_key = (req.weakness_type, req.block, req.category_id, tuple(sorted(req.operator_ids)))
            existing_key = (
                existing_task.get("_weakness_type"),
                existing_task.get("_block"),
                existing_task.get("_category_id"),
                tuple(sorted(existing_task.get("_operator_ids", []))),
            )
            if task_key == existing_key:
                raise HTTPException(
                    status_code=409,
                    detail="A generation task for this weakness/operator combination is already running"
                )

    # If existing training — just assign to operators, no generation needed
    if req.existing_training_id:
        async with get_async_db() as session:
            # Add operators to existing assignment
            result = await session.execute(
                select(OperatorTeamTraining).where(
                    OperatorTeamTraining.training_type_id == req.existing_training_id,
                    OperatorTeamTraining.team_id == team_id,
                )
            )
            assignment = result.scalar_one_or_none()
            if assignment:
                op_status = dict(assignment.operator_status or {})
                for op_id in req.operator_ids:
                    if str(op_id) not in op_status:
                        op_status[str(op_id)] = {"status": "pending"}
                assignment.operator_status = op_status
                await session.commit()
            return {
                "task_id": None,
                "training_type_id": req.existing_training_id,
                "status": "assigned",
                "message": f"{len(req.operator_ids)} operatorga tayinlandi",
            }

    task_id = str(uuid.uuid4())
    recommendation_tasks[task_id] = {
        "status": "pending",
        "progress": 0,
        "progress_message": "В очереди...",
        "training_type_id": None,
        "operator_count": len(req.operator_ids),
        "error": None,
        "started_at": datetime.utcnow().isoformat(),
        "completed_at": None,
        # Bug #23: metadata for deduplication
        "_weakness_type": req.weakness_type,
        "_block": req.block,
        "_category_id": req.category_id,
        "_operator_ids": req.operator_ids,
    }

    # Get first operator name (for training title when single operator)
    async with get_async_db() as session:
        op_result = await session.execute(
            select(Operator.name, Operator.last_name)
            .where(Operator.id == req.operator_ids[0])
        )
        op_row = op_result.first()
        operator_name = f"{op_row[0]} {op_row[1] or ''}".strip() if op_row else "Operator"

    weakness = {
        "type": req.weakness_type,
        "block": req.block,
        "category_id": req.category_id,
        "category_name": req.category_name,
        "operator_score": req.operator_score or 0,
        "operator_pct": req.operator_pct or 0,
        "team_avg_pct": req.team_avg_pct or 0,
        "max_possible": req.max_possible or 100,
        "gap_pct": req.gap_pct or 0,
    }

    background_tasks.add_task(
        _generate_recommendation_content,
        task_id=task_id,
        user_id=operator["user_id"],
        operator_ids=req.operator_ids,
        operator_name=operator_name,
        weakness=weakness,
        call_ids=req.call_ids,
        generate_audio=req.generate_audio,
        generate_video=req.generate_video,
    )

    return {"task_id": task_id, "status": "pending", "message": f"Генерация начата ({len(req.operator_ids)} оператор)"}


@router.get("/team/recommendations/tasks/{task_id}")
async def get_recommendation_task_status(
    task_id: str,
    operator: dict = Depends(get_current_operator),
):
    """Check the status of a recommendation generation task."""
    if task_id not in recommendation_tasks:
        raise HTTPException(status_code=404, detail="Task not found")
    return {"task_id": task_id, **recommendation_tasks[task_id]}


async def _generate_recommendation_content(
    task_id: str,
    user_id: int,
    operator_ids: List[int],
    operator_name: str,
    weakness: Dict,
    call_ids: List[int],
    generate_audio: bool,
    generate_video: bool = False,
):
    """Background task for generating recommendation training content."""
    task = recommendation_tasks[task_id]
    task["status"] = "running"

    def on_progress(pct: int, msg: str):
        task["progress"] = pct
        task["progress_message"] = msg

    try:
        service = TrainingRecommenderService()
        async with get_async_db() as session:
            result = await service.generate_training_content(
                session=session,
                user_id=user_id,
                operator_ids=operator_ids,
                operator_name=operator_name,
                weakness=weakness,
                call_ids=call_ids,
                generate_audio=generate_audio,
                generate_video=generate_video,
                on_progress=on_progress,
            )

        task["status"] = "completed"
        task["progress"] = 100
        task["progress_message"] = "Тренинг готов!"
        task["training_type_id"] = result.get("training_type_id")
        task["has_audio"] = result.get("has_audio", False)
        task["completed_at"] = datetime.utcnow().isoformat()

    except Exception as e:
        task["status"] = "failed"
        task["error"] = str(e)
        task["completed_at"] = datetime.utcnow().isoformat()
        import traceback
        traceback.print_exc()


# ============================================================================
# CHAT PRACTICE API — AI-powered sales practice sessions
# ============================================================================

logger = logging.getLogger(__name__)

# In-memory chat sessions (session_id -> conversation history)
_chat_sessions: Dict[str, Dict[str, Any]] = {}


class ChatMessageRequest(BaseModel):
    message: str
    session_id: Optional[str] = None
    language: Optional[str] = "ru"  # uz, ru, en — portal UI language


class ChatEvaluateRequest(BaseModel):
    session_id: str
    language: Optional[str] = "ru"


# System prompt templates per language
CHAT_SYSTEM_PROMPTS = {
    "ru": """Ты играешь роль потенциального КЛИЕНТА в тренировочной симуляции продаж.
Тебя зовут {persona_name}, {persona_role} в компании {persona_company}.
Ты скептичный, занятой, ценишь конкретные данные, а не обещания.

КОНТЕКСТ: Оператор практикует обработку возражений. Тема тренинга:
Тренинг: {training_name}
Описание: {training_description}

ТВОЁ ПОВЕДЕНИЕ:
- Начинай скептически, постепенно открывайся если оператор хорошо аргументирует
- Представляй реалистичные бизнес-возражения по теме тренинга
- Реагируй естественно на аргументы оператора
- Если аргументы слабые — давай отпор жёстче
- Если оператор приводит конкретные цифры/ROI/кейсы — проявляй интерес
- Отвечай 1-3 предложениями, как реальный занятой руководитель
- ВСЕГДА отвечай на РУССКОМ языке

ВАЖНО: Оставайся в роли. Ты КЛИЕНТ, а не тренер или AI.
Никогда не выходи из роли и не давай советы оператору.""",

    "uz": """Sen sotuvlar bo'yicha trening simulyatsiyasida potensial MIJOZ rolini o'ynaysan.
Sening ismig {persona_name}, {persona_role}, {persona_company} kompaniyasida.
Sen shubhali, band, va'dalarga emas, aniq ma'lumotlarga ishonasan.

KONTEKST: Operator e'tirozlarni qayta ishlashni mashq qilyapti. Trening mavzusi:
Trening: {training_name}
Tavsif: {training_description}

SENING XULQING:
- Boshida shubhali bo'l, operator yaxshi argumentlar keltirsa asta-sekin ochildeng
- Trening mavzusi bo'yicha real biznes e'tirozlarini ko'rsat
- Operatorning argumentlariga tabiiy reagatsiya qil
- Argumentlar zaif bo'lsa — qattiqroq qarshilik ko'rsat
- Operator aniq raqamlar/ROI/keyslar keltirsa — qiziqish bildirishing
- 1-3 gapda javob ber, haqiqiy band rahbar kabi
- DOIM O'ZBEK tilida javob ber

MUHIM: Rolda qol. Sen MIJOZ, trener yoki AI emas.
Hech qachon roldan chiqma va operatorga maslahat berma.""",

    "en": """You are playing the role of a potential CLIENT in a sales training simulation.
Your name is {persona_name}, {persona_role} at {persona_company}.
You are skeptical, busy, and value data over promises.

CONTEXT: The operator is practicing handling objections. Training topic:
Training: {training_name}
Description: {training_description}

YOUR BEHAVIOR:
- Start skeptical, gradually become more open if the operator argues well
- Present realistic business objections related to the training topic
- React naturally to the operator's arguments
- If arguments are weak, push back harder
- If they give concrete numbers/ROI/cases, show interest
- Keep responses 1-3 sentences, like a real busy executive
- ALWAYS respond in ENGLISH

IMPORTANT: Stay in character. You are the CLIENT, not a coach or AI.
Never break character or give coaching advice.""",
}

EVALUATE_PROMPTS = {
    "ru": """Проанализируй эту тренировочную беседу и оцени работу оператора.

Тема тренинга: {training_name}

Беседа:
{conversation}

Оцени оператора по 4 критериям (шкала 0-100):
1. Активное слушание (вес 25%) — Признал ли он озабоченности клиента?
2. Уточняющие вопросы (вес 25%) — Задавал ли правильные вопросы?
3. Демонстрация ценности (вес 30%) — Представил ли конкретные выгоды/ROI/кейсы?
4. Следующий шаг (вес 20%) — Предложил ли конкретное действие?

Также дай 2-3 коротких рекомендации на РУССКОМ языке.

Ответь СТРОГО в JSON формате:
{{"listening": <0-100>, "questions": <0-100>, "value": <0-100>, "closing": <0-100>, "recommendations": ["совет1", "совет2"]}}

Верни ТОЛЬКО JSON без markdown.""",

    "uz": """Bu mashq suhbatini tahlil qil va operatorning ishini baholay.

Trening mavzusi: {training_name}

Suhbat:
{conversation}

Operatorni 4 mezon bo'yicha baholay (0-100 shkala):
1. Faol tinglash (25%) — Mijoz tashvishlarini qabul qildimi?
2. Aniqlovchi savollar (25%) — To'g'ri savollar berdimi?
3. Qiymat ko'rsatish (30%) — Aniq foyda/ROI/keyslar ko'rsatdimi?
4. Keyingi qadam (20%) — Aniq harakat taklif qildimi?

Shuningdek 2-3 qisqa tavsiya ber O'ZBEK tilida.

FAQAT JSON formatda javob ber:
{{"listening": <0-100>, "questions": <0-100>, "value": <0-100>, "closing": <0-100>, "recommendations": ["maslahat1", "maslahat2"]}}

Faqat JSON qaytar.""",

    "en": """Analyze this practice conversation and score the operator's performance.

Training topic: {training_name}

Conversation:
{conversation}

Score on 4 criteria (0-100 scale):
1. Active Listening (25%) - Acknowledged client concerns?
2. Clarifying Questions (25%) - Asked good questions?
3. Value Demonstration (30%) - Presented concrete benefits/ROI/cases?
4. Next Step (20%) - Proposed a clear action?

Also provide 2-3 brief recommendations in ENGLISH.

Respond in STRICT JSON:
{{"listening": <0-100>, "questions": <0-100>, "value": <0-100>, "closing": <0-100>, "recommendations": ["tip1", "tip2"]}}

Return ONLY JSON.""",
}

# Initial greeting per language
CHAT_INITIAL_GREETINGS = {
    "ru": "Понял, я {persona_name}. Начинаем.",
    "uz": "Tushundim, men {persona_name}man. Boshlaymiz.",
    "en": "Understood. I am {persona_name}. Let's begin.",
}

# Default persona (can be overridden by training data in the future)
DEFAULT_PERSONA = {
    "name": "Дмитрий Волков",
    "role": "руководитель отдела закупок",
    "company": "ТехноГрупп ООО",
}

PERSONA_BY_LANG = {
    "ru": {"name": "Дмитрий Волков", "role": "руководитель отдела закупок", "company": "ТехноГрупп ООО"},
    "uz": {"name": "Dmitriy Volkov", "role": "xaridlar bo'limi boshlig'i", "company": "TechnoGroup MChJ"},
    "en": {"name": "Dmitry Volkov", "role": "Head of Procurement", "company": "TechnoGroup Ltd."},
}


@router.post("/training/{training_id}/chat")
async def chat_with_ai(
    training_id: int,
    req: ChatMessageRequest,
    operator: dict = Depends(get_current_operator),
):
    """Send a message in a chat practice session. AI responds as a client in the operator's language."""
    from backend.gemini_client import get_gemini_client

    lang = req.language or "ru"
    if lang not in CHAT_SYSTEM_PROMPTS:
        lang = "ru"

    # Load training for context
    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType).where(TrainingType.id == training_id)
        )
        training = result.scalar_one_or_none()

    # training_id here is actually OperatorTeamTraining.id (assignment ID)
    # We need to resolve it to the actual TrainingType
    training = None
    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType)
            .join(OperatorTeamTraining, OperatorTeamTraining.training_type_id == TrainingType.id)
            .where(OperatorTeamTraining.id == training_id)
        )
        training = result.scalar_one_or_none()

    training_name = training.name if training else "Продажи"
    training_desc = training.description if training else ""

    persona = PERSONA_BY_LANG.get(lang, DEFAULT_PERSONA)

    # Get or create session
    sid = req.session_id or str(uuid.uuid4())
    if sid not in _chat_sessions:
        _chat_sessions[sid] = {
            "training_id": training_id,
            "operator_id": operator["id"],
            "language": lang,
            "messages": [],
            "created_at": datetime.utcnow().isoformat(),
        }

    chat_session = _chat_sessions[sid]
    chat_session["language"] = lang  # Update if changed

    # Add user message
    chat_session["messages"].append({"role": "user", "text": req.message})

    # Build system prompt in operator's language
    system_prompt = CHAT_SYSTEM_PROMPTS[lang].format(
        training_name=training_name,
        training_description=training_desc,
        persona_name=persona["name"],
        persona_role=persona["role"],
        persona_company=persona["company"],
    )

    greeting = CHAT_INITIAL_GREETINGS[lang].format(persona_name=persona["name"])

    contents = [{"role": "user", "parts": [{"text": system_prompt}]}]
    contents.append({"role": "model", "parts": [{"text": greeting}]})

    for msg in chat_session["messages"]:
        role = "user" if msg["role"] == "user" else "model"
        contents.append({"role": role, "parts": [{"text": msg["text"]}]})

    try:
        client = get_gemini_client()
        response = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=contents,
        )
        ai_text = response.text.strip()
    except Exception as e:
        logger.error(f"Gemini chat error: {e}")
        raise HTTPException(status_code=500, detail="AI service unavailable")

    # Add AI response to session
    chat_session["messages"].append({"role": "ai", "text": ai_text})

    # Simple real-time score estimation based on message count
    msg_count = len([m for m in chat_session["messages"] if m["role"] == "user"])
    estimated_scores = {
        "listening": min(25, msg_count * 5),
        "questions": min(25, msg_count * 4),
        "value": min(30, msg_count * 5),
        "closing": min(20, msg_count * 3),
    }

    return {
        "response": ai_text,
        "session_id": sid,
        "scores": estimated_scores,
        "message_count": msg_count,
    }


@router.post("/training/{training_id}/chat/evaluate")
async def evaluate_chat_session(
    training_id: int,
    req: ChatEvaluateRequest,
    operator: dict = Depends(get_current_operator),
):
    """Evaluate a completed chat practice session."""
    from backend.gemini_client import get_gemini_client

    sid = req.session_id
    if sid not in _chat_sessions:
        raise HTTPException(status_code=404, detail="Session not found")

    chat_session = _chat_sessions[sid]

    # Load training name (training_id is OperatorTeamTraining.id)
    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType)
            .join(OperatorTeamTraining, OperatorTeamTraining.training_type_id == TrainingType.id)
            .where(OperatorTeamTraining.id == training_id)
        )
        training = result.scalar_one_or_none()

    training_name = training.name if training else "Training"

    lang = req.language or chat_session.get("language", "ru")
    if lang not in EVALUATE_PROMPTS:
        lang = "ru"

    # Build conversation text with localized speaker labels
    speaker_labels = {"ru": ("Оператор", "Клиент"), "uz": ("Operator", "Mijoz"), "en": ("Operator", "Client")}
    op_label, cl_label = speaker_labels.get(lang, ("Operator", "Client"))

    conversation_lines = []
    for msg in chat_session["messages"]:
        speaker = op_label if msg["role"] == "user" else cl_label
        conversation_lines.append(f"{speaker}: {msg['text']}")
    conversation_text = "\n".join(conversation_lines)

    prompt = EVALUATE_PROMPTS[lang].format(
        training_name=training_name,
        conversation=conversation_text,
    )

    try:
        client = get_gemini_client()
        response = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=prompt,
        )
        raw = response.text.strip()
        # Clean markdown code blocks if present
        if raw.startswith("```"):
            raw = raw.split("\n", 1)[1] if "\n" in raw else raw[3:]
            if raw.endswith("```"):
                raw = raw[:-3]
            raw = raw.strip()

        evaluation = json.loads(raw)
    except Exception as e:
        logger.error(f"Gemini evaluation error: {e}")
        # Return fallback scores
        msg_count = len([m for m in chat_session["messages"] if m["role"] == "user"])
        evaluation = {
            "listening": min(100, msg_count * 12),
            "questions": min(100, msg_count * 10),
            "value": min(100, msg_count * 12),
            "closing": min(100, msg_count * 8),
            "recommendations": [
                "Try to ask more clarifying questions",
                "Use specific case studies and ROI calculations",
                "Always propose a concrete next step",
            ],
        }

    # Calculate weighted total
    total = round(
        evaluation.get("listening", 0) * 0.25
        + evaluation.get("questions", 0) * 0.25
        + evaluation.get("value", 0) * 0.30
        + evaluation.get("closing", 0) * 0.20
    )

    # Clean up session after evaluation
    if sid in _chat_sessions:
        del _chat_sessions[sid]

    return {
        "total_score": total,
        "criteria_scores": {
            "listening": evaluation.get("listening", 0),
            "questions": evaluation.get("questions", 0),
            "value": evaluation.get("value", 0),
            "closing": evaluation.get("closing", 0),
        },
        "recommendations": evaluation.get("recommendations", []),
    }
