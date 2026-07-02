#!/usr/bin/env python3
"""
Training ROP (Team Management) API Routes

Migrated from learning_portal.py ROP endpoints.
Uses main system auth (get_current_user) instead of operator auth.
Team ID is passed explicitly (user may have multiple teams).
"""

import csv
import io
import uuid
import logging
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, HTTPException, Depends, Query, BackgroundTasks
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, func, and_, or_, desc
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db import get_async_db
from backend.db.session import get_db_session
from backend.db.models import (
    Operator, Call, CallQualityScore, OperatorTeam,
    OperatorTeamTraining, TrainingType
)
from backend.dependencies import get_current_user
from backend.routers.operators import _hash_password
from backend.services.training_recommender import TrainingRecommenderService

router = APIRouter(prefix="/api/training/rop", tags=["Training ROP"])
logger = logging.getLogger(__name__)


# =============================================================================
# Pydantic Schemas
# =============================================================================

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


class ApproveRecommendationRequest(BaseModel):
    operator_ids: List[int]
    weakness_type: str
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
    existing_training_id: Optional[int] = None
    previous_training_id: Optional[int] = None


# =============================================================================
# Helpers
# =============================================================================

async def _verify_team_ownership(session, team_id: int, user_id: int) -> OperatorTeam:
    """Verify team belongs to user, return team or raise 404."""
    result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == team_id,
            OperatorTeam.user_id == user_id
        )
    )
    team = result.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    return team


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


# =============================================================================
# In-memory task store for recommendation generation
# =============================================================================

recommendation_tasks: Dict[str, Dict[str, Any]] = {}


# =============================================================================
# Team Dashboard
# =============================================================================

@router.get("/dashboard/{team_id}")
async def get_team_dashboard(
    team_id: int,
    user: dict = Depends(get_current_user),
):
    """Team KPI dashboard"""
    async with get_async_db() as session:
        team = await _verify_team_ownership(session, team_id, user['id'])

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

        # Build team call filter
        team_call_conditions = []
        if op_ids:
            team_call_conditions.append(Call.operator_id.in_(op_ids))
        if op_names:
            team_call_conditions.append(Call.operator_name.in_(op_names))
        team_call_filter = or_(*team_call_conditions) if team_call_conditions else Call.operator_id == -1

        # Avg score across team calls (last 30 days)
        cutoff = int((datetime.now() - timedelta(days=30)).timestamp())
        user_filter = Call.user_id == user['id']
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


# =============================================================================
# Team Operators
# =============================================================================

@router.get("/operators/{team_id}")
async def get_team_operators(
    team_id: int,
    user: dict = Depends(get_current_user),
):
    """List operators in team with scores"""
    cutoff = int((datetime.now() - timedelta(days=30)).timestamp())
    now_ts = int(datetime.now().timestamp())
    week_ago = now_ts - 7 * 86400
    two_weeks_ago = now_ts - 14 * 86400

    async with get_async_db() as session:
        team = await _verify_team_ownership(session, team_id, user['id'])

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

        # Compute trend per operator
        op_list = [r[0] for r in rows]
        trend_map = {}
        user_filter = Call.user_id == user['id']
        for op in op_list:
            call_match = or_(Call.operator_id == op.id, Call.operator_name == op.name) if op.name else (Call.operator_id == op.id)
            tw_result = await session.execute(
                select(func.avg(CallQualityScore.total_score))
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(call_match, user_filter, Call.call_created_at >= week_ago)
            )
            tw_avg = tw_result.scalar()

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

        def _get_operator_courses(op_id: int):
            names = []
            for ott, tt in training_rows:
                op_status = ott.operator_status or {}
                if str(op_id) in op_status:
                    names.append(tt.name)
            return names

        op_completed = {}
        op_last_training = {}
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

        # Get responsible_user_id mapping
        resp_result = await session.execute(
            select(
                Call.operator_name,
                func.max(Call.responsible_user_id),
            )
            .where(Call.user_id == user['id'])
            .group_by(Call.operator_name)
        )
        resp_map = {r[0]: r[1] for r in resp_result.all() if r[1]}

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


# =============================================================================
# Export CSV
# =============================================================================

@router.get("/export-csv/{team_id}")
async def export_team_csv(
    team_id: int,
    user: dict = Depends(get_current_user),
):
    """Export team operator data as CSV"""
    response = await get_team_operators(team_id, user)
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


# =============================================================================
# Training Types (for assignment dropdown)
# =============================================================================

@router.get("/training-types")
async def get_training_types(
    user: dict = Depends(get_current_user),
):
    """List available training types for assignment"""
    async with get_async_db() as session:
        result = await session.execute(
            select(TrainingType)
            .where(TrainingType.user_id == user['id'])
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


# =============================================================================
# Operator CRUD
# =============================================================================

@router.post("/operators/{team_id}", status_code=201)
async def create_team_operator(
    team_id: int,
    data: OperatorCreateRequest,
    user: dict = Depends(get_current_user),
):
    """Create operator and auto-assign to team"""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

        # Check login uniqueness
        dup = await session.execute(
            select(Operator).where(Operator.login == data.login)
        )
        if dup.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Login already exists")

        hashed = _hash_password(data.password)
        new_op = Operator(
            user_id=user['id'],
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


@router.patch("/operators/{team_id}/{op_id}")
async def update_team_operator(
    team_id: int,
    op_id: int,
    data: OperatorUpdateRequest,
    user: dict = Depends(get_current_user),
):
    """Update operator (only in user's own team)"""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

        result = await session.execute(
            select(Operator).where(
                Operator.id == op_id,
                Operator.team_id == team_id
            )
        )
        op = result.scalar_one_or_none()
        if not op:
            raise HTTPException(status_code=404, detail="Operator not found in this team")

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


# =============================================================================
# Team Trainings
# =============================================================================

@router.get("/trainings/{team_id}")
async def get_team_trainings(
    team_id: int,
    user: dict = Depends(get_current_user),
):
    """List trainings assigned to team"""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

        result = await session.execute(
            select(OperatorTeamTraining, TrainingType)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .where(OperatorTeamTraining.team_id == team_id)
            .order_by(desc(OperatorTeamTraining.assigned_at))
        )
        rows = result.all()

        # Build operator name map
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


@router.post("/trainings/{team_id}/assign")
async def assign_training(
    team_id: int,
    data: TrainingAssignRequest,
    user: dict = Depends(get_current_user),
):
    """Assign a training to team"""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

        # Verify training type exists and belongs to same user
        tt_result = await session.execute(
            select(TrainingType).where(
                TrainingType.id == data.training_type_id,
                TrainingType.user_id == user['id']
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


# =============================================================================
# Team Progress Matrix
# =============================================================================

@router.get("/progress/{team_id}")
async def get_team_progress(
    team_id: int,
    user: dict = Depends(get_current_user),
):
    """Get training progress matrix: operators x trainings"""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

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


# =============================================================================
# Recommendations
# =============================================================================

@router.get("/recommendations/{team_id}")
async def get_team_recommendations(
    team_id: int,
    user: dict = Depends(get_current_user),
    days: int = Query(30, ge=7, le=365),
    min_calls: int = Query(5, ge=1, le=50),
):
    """Get training recommendations for all operators in the team."""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

        service = TrainingRecommenderService()
        return await service.get_team_recommendations(
            session=session,
            team_id=team_id,
            user_id=user['id'],
            days=days,
            min_calls=min_calls,
        )


@router.post("/recommendations/{team_id}/approve")
async def approve_recommendation(
    team_id: int,
    req: ApproveRecommendationRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    """Approve a recommendation and start training content generation."""
    async with get_async_db() as session:
        await _verify_team_ownership(session, team_id, user['id'])

    # Cleanup old completed/failed tasks (>1 hour)
    now = datetime.utcnow()
    stale = [
        k for k, v in recommendation_tasks.items()
        if v.get("completed_at") and (now - datetime.fromisoformat(v["completed_at"])).total_seconds() > 3600
    ]
    for k in stale:
        del recommendation_tasks[k]

    # Deduplicate — check if there's already a running task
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

    # If existing training — just assign to operators
    if req.existing_training_id:
        async with get_async_db() as session:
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
        "_weakness_type": req.weakness_type,
        "_block": req.block,
        "_category_id": req.category_id,
        "_operator_ids": req.operator_ids,
    }

    # Get first operator name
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
        user_id=user['id'],
        operator_ids=req.operator_ids,
        operator_name=operator_name,
        weakness=weakness,
        call_ids=req.call_ids,
        generate_audio=req.generate_audio,
        generate_video=req.generate_video,
        previous_training_id=req.previous_training_id,
    )

    return {"task_id": task_id, "status": "pending", "message": f"Генерация начата ({len(req.operator_ids)} оператор)"}


@router.get("/recommendations/tasks/active")
async def get_active_recommendation_tasks(
    user: dict = Depends(get_current_user),
):
    """List all active (pending/running) recommendation tasks. Used to restore state after page refresh."""
    active = []
    for task_id, task in recommendation_tasks.items():
        if task.get("status") in ("pending", "running"):
            active.append({
                "task_id": task_id,
                "status": task["status"],
                "progress": task.get("progress", 0),
                "progress_message": task.get("progress_message", ""),
                "weakness_type": task.get("_weakness_type"),
                "block": task.get("_block"),
                "category_id": task.get("_category_id"),
                "operator_ids": task.get("_operator_ids", []),
            })
    return {"tasks": active}


@router.get("/recommendations/tasks/{task_id}")
async def get_recommendation_task_status(
    task_id: str,
    user: dict = Depends(get_current_user),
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
    previous_training_id: int = None,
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
                previous_training_id=previous_training_id,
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
