#!/usr/bin/env python3
"""
Training Management API Routes

Endpoints for:
1. Team management (CRUD)
2. Training type management (CRUD)
3. Training assignments and completion tracking
4. Dashboard: trainings needed by team based on scores
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from backend.dependencies import get_current_user
from backend.db.session import get_db_session
from backend.db.models import (
    Operator, ObjectionCategory, ObjectionInstance,
    OperatorTeam, TrainingType, TrainingTypeCategory, OperatorTeamTraining
)

router = APIRouter(prefix="/api/training", tags=["Training Management"])

# =============================================================================
# Constants
# =============================================================================

SCORE_THRESHOLD_NEEDS_TRAINING = 70  # Team needs training if ANY member below this
SCORE_THRESHOLD_AUTO_PASS = 80       # Operators auto-pass if above this


# =============================================================================
# Pydantic Schemas
# =============================================================================

class TeamCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    operator_ids: List[int] = Field(default_factory=list)


class TeamResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    is_active: bool
    operator_count: int
    created_at: str


class TrainingTypeCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    target_categories: List[int] = Field(default_factory=list)
    duration_minutes: int = 30
    content_type: str = "course"
    content_url: Optional[str] = None
    pass_threshold: int = 80


class TrainingTypeResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    target_categories: List[int]
    duration_minutes: int
    content_type: str
    pass_threshold: int
    is_active: bool


class AssignTrainingRequest(BaseModel):
    team_id: int
    training_type_id: int
    category_id: Optional[int] = None
    due_date: Optional[datetime] = None


class CompleteTrainingRequest(BaseModel):
    score: int = Field(..., ge=0, le=100)


class TeamUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    operator_ids: Optional[List[int]] = None


# =============================================================================
# Training Dashboard - Core Logic
# =============================================================================

@router.get("/dashboard/{team_id}")
async def get_training_dashboard(
    team_id: int,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Get training needs for a team based on operator objection handling scores.

    Logic:
    1. For each objection category, calculate avg handling_score per operator
    2. If ANY operator has avg < 70 for a category, team needs training
    3. Operators with avg >= 80 auto-pass that training

    Returns list of categories with training status and operator breakdown.
    """
    # Verify team belongs to user
    team_result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == team_id,
            OperatorTeam.user_id == user['id']
        )
    )
    team = team_result.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    # Get team operators
    operators_result = await session.execute(
        select(Operator).where(Operator.team_id == team_id)
    )
    operators = operators_result.scalars().all()
    operator_ids = [op.id for op in operators]
    operator_map = {op.id: op.name for op in operators}

    if not operator_ids:
        return {
            "team_id": team_id,
            "team_name": team.name,
            "operator_count": 0,
            "categories": []
        }

    # Get all objection categories for user
    categories_result = await session.execute(
        select(ObjectionCategory).where(
            or_(
                ObjectionCategory.user_id == user['id'],
                ObjectionCategory.is_system == True
            )
        )
    )
    categories = categories_result.scalars().all()

    dashboard_items = []

    for category in categories:
        # Calculate average handling score per operator for this category
        scores_query = (
            select(
                ObjectionInstance.operator_id,
                func.avg(ObjectionInstance.handling_score).label('avg_score'),
                func.count(ObjectionInstance.id).label('instance_count')
            )
            .where(
                ObjectionInstance.category_id == category.id,
                ObjectionInstance.operator_id.in_(operator_ids)
            )
            .group_by(ObjectionInstance.operator_id)
        )

        scores_result = await session.execute(scores_query)
        operator_scores = {row[0]: (row[1] or 0, row[2]) for row in scores_result.all()}

        operators_below = []
        operators_auto_pass = []
        operators_need_training = []
        team_total_score = 0
        scored_count = 0

        for op in operators:
            if op.id in operator_scores:
                avg_score, count = operator_scores[op.id]
                team_total_score += avg_score
                scored_count += 1

                op_data = {
                    "id": op.id,
                    "name": op.name,
                    "avg_score": round(float(avg_score), 1),
                    "instance_count": count
                }

                if avg_score < SCORE_THRESHOLD_NEEDS_TRAINING:
                    operators_below.append(op_data)
                    operators_need_training.append(op_data)
                elif avg_score >= SCORE_THRESHOLD_AUTO_PASS:
                    operators_auto_pass.append(op_data)
                else:
                    # Between 70-80, needs training but not critical
                    operators_need_training.append(op_data)

        # Skip categories with no data for this team's operators
        if scored_count == 0:
            continue

        team_avg = round(team_total_score / scored_count, 1)
        needs_training = len(operators_below) > 0

        # Get recommended trainings for this category via junction table
        trainings_result = await session.execute(
            select(TrainingType)
            .join(TrainingTypeCategory, TrainingTypeCategory.training_type_id == TrainingType.id)
            .where(
                TrainingType.user_id == user['id'],
                TrainingType.is_active == True,
                TrainingTypeCategory.category_id == category.id
            )
        )
        recommended = [
            {
                "id": t.id,
                "name": t.name,
                "description": t.description,
                "duration_minutes": t.duration_minutes
            }
            for t in trainings_result.scalars().all()
        ]

        dashboard_items.append({
            "category_id": category.id,
            "category_name": category.name,
            "category_name_ru": category.name_ru,
            "category_name_en": category.name_en,
            "category_name_uz": category.name_uz,
            "category_color": category.color,
            "category_icon": category.icon,
            "team_avg_score": team_avg,
            "needs_training": needs_training,
            "operators_below_threshold": operators_below,
            "operators_auto_pass": operators_auto_pass,
            "operators_need_training": operators_need_training,
            "recommended_trainings": recommended
        })

    # Sort by needs_training first, then by team_avg_score ascending
    dashboard_items.sort(key=lambda x: (not x['needs_training'], x['team_avg_score']))

    return {
        "team_id": team_id,
        "team_name": team.name,
        "operator_count": len(operators),
        "categories": dashboard_items
    }


# =============================================================================
# Training Assignment
# =============================================================================

@router.post("/assign")
async def assign_training(
    data: AssignTrainingRequest,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Assign training to a team.

    Auto-passes operators with handling_score >= 80 for the target category.
    """
    # Verify team
    team_result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == data.team_id,
            OperatorTeam.user_id == user['id']
        )
    )
    team = team_result.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    # Verify training type
    training_result = await session.execute(
        select(TrainingType).where(
            TrainingType.id == data.training_type_id,
            TrainingType.user_id == user['id']
        )
    )
    training_type = training_result.scalar_one_or_none()
    if not training_type:
        raise HTTPException(status_code=404, detail="Training type not found")

    # Get operators
    operators_result = await session.execute(
        select(Operator).where(Operator.team_id == data.team_id)
    )
    operators = operators_result.scalars().all()

    if not operators:
        raise HTTPException(status_code=400, detail="Team has no operators")

    # Calculate auto-pass status based on category scores
    operator_status = {}
    for op in operators:
        if data.category_id:
            # Check if operator should auto-pass
            score_result = await session.execute(
                select(func.avg(ObjectionInstance.handling_score))
                .where(
                    ObjectionInstance.operator_id == op.id,
                    ObjectionInstance.category_id == data.category_id
                )
            )
            avg_score = score_result.scalar() or 0

            if avg_score >= SCORE_THRESHOLD_AUTO_PASS:
                operator_status[str(op.id)] = {
                    "status": "completed",
                    "score": round(float(avg_score), 1),
                    "auto_passed": True,
                    "completed_at": datetime.utcnow().isoformat()
                }
            else:
                operator_status[str(op.id)] = {
                    "status": "pending",
                    "score": None,
                    "auto_passed": False,
                    "completed_at": None
                }
        else:
            operator_status[str(op.id)] = {
                "status": "pending",
                "score": None,
                "auto_passed": False,
                "completed_at": None
            }

    # Check if assignment already exists
    existing_result = await session.execute(
        select(OperatorTeamTraining).where(
            OperatorTeamTraining.team_id == data.team_id,
            OperatorTeamTraining.training_type_id == data.training_type_id,
            OperatorTeamTraining.triggered_by_category_id == data.category_id
        )
    )
    existing = existing_result.scalar_one_or_none()

    if existing:
        # Update existing assignment
        existing.operator_status = operator_status
        existing.due_date = data.due_date
        assignment = existing
    else:
        # Create new assignment
        assignment = OperatorTeamTraining(
            team_id=data.team_id,
            training_type_id=data.training_type_id,
            triggered_by_category_id=data.category_id,
            trigger_reason="score_below_threshold" if data.category_id else "manual_assignment",
            operator_status=operator_status,
            status="in_progress",
            due_date=data.due_date
        )
        session.add(assignment)

    await session.flush()

    # Calculate completion status
    completed = sum(1 for s in operator_status.values() if s['status'] == 'completed')
    total = len(operator_status)

    if completed == total:
        assignment.status = "completed"
        assignment.completed_at = datetime.utcnow()

    return {
        "id": assignment.id,
        "team_id": data.team_id,
        "training_type_id": data.training_type_id,
        "status": assignment.status,
        "operators_auto_passed": completed,
        "operators_pending": total - completed,
        "total_operators": total
    }


@router.post("/complete/{assignment_id}/operator/{operator_id}")
async def mark_operator_completed(
    assignment_id: int,
    operator_id: int,
    data: CompleteTrainingRequest,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Mark an operator as having completed a training."""
    # Get assignment with team verification
    assignment_result = await session.execute(
        select(OperatorTeamTraining)
        .join(OperatorTeam, OperatorTeam.id == OperatorTeamTraining.team_id)
        .where(
            OperatorTeamTraining.id == assignment_id,
            OperatorTeam.user_id == user['id']
        )
    )
    assignment = assignment_result.scalar_one_or_none()

    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    # Update operator status
    operator_status = dict(assignment.operator_status or {})
    op_key = str(operator_id)

    if op_key not in operator_status:
        raise HTTPException(status_code=404, detail="Operator not in this assignment")

    operator_status[op_key] = {
        "status": "completed",
        "score": data.score,
        "auto_passed": False,
        "completed_at": datetime.utcnow().isoformat()
    }

    assignment.operator_status = operator_status

    # Check if all operators are done
    completed = sum(1 for s in operator_status.values() if s['status'] == 'completed')
    total = len(operator_status)

    if completed == total:
        assignment.status = "completed"
        assignment.completed_at = datetime.utcnow()

    return {
        "id": assignment.id,
        "operator_id": operator_id,
        "status": "completed",
        "score": data.score,
        "assignment_status": assignment.status,
        "progress": f"{completed}/{total}"
    }


@router.get("/team/{team_id}/trainings")
async def get_team_trainings(
    team_id: int,
    status: Optional[str] = Query(None, description="Filter by status: pending, in_progress, completed"),
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Get all training assignments for a team."""
    # Verify team
    team_result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == team_id,
            OperatorTeam.user_id == user['id']
        )
    )
    team = team_result.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    # Build query
    query = (
        select(OperatorTeamTraining)
        .where(OperatorTeamTraining.team_id == team_id)
    )

    if status:
        query = query.where(OperatorTeamTraining.status == status)

    query = query.order_by(OperatorTeamTraining.assigned_at.desc())

    result = await session.execute(query)
    assignments = result.scalars().all()

    # Get training types and categories for display
    training_ids = [a.training_type_id for a in assignments]
    category_ids = [a.triggered_by_category_id for a in assignments if a.triggered_by_category_id]

    trainings_result = await session.execute(
        select(TrainingType).where(TrainingType.id.in_(training_ids))
    ) if training_ids else None
    trainings_map = {t.id: t for t in (trainings_result.scalars().all() if trainings_result else [])}

    categories_result = await session.execute(
        select(ObjectionCategory).where(ObjectionCategory.id.in_(category_ids))
    ) if category_ids else None
    categories_map = {c.id: c for c in (categories_result.scalars().all() if categories_result else [])}

    # Get operators for status display
    operators_result = await session.execute(
        select(Operator).where(Operator.team_id == team_id)
    )
    operators_map = {op.id: op.name for op in operators_result.scalars().all()}

    response = []
    for a in assignments:
        training = trainings_map.get(a.training_type_id)
        category = categories_map.get(a.triggered_by_category_id)

        # Parse operator status
        op_status = a.operator_status or {}
        completed = sum(1 for s in op_status.values() if s.get('status') == 'completed')
        total = len(op_status)

        operators_detail = []
        for op_id_str, status_data in op_status.items():
            op_id = int(op_id_str)
            operators_detail.append({
                "operator_id": op_id,
                "operator_name": operators_map.get(op_id, f"Operator {op_id}"),
                "status": status_data.get('status', 'pending'),
                "score": status_data.get('score'),
                "auto_passed": status_data.get('auto_passed', False),
                "completed_at": status_data.get('completed_at')
            })

        response.append({
            "id": a.id,
            "team_id": a.team_id,
            "training_type_id": a.training_type_id,
            "training_name": training.name if training else None,
            "training_description": training.description if training else None,
            "triggered_by_category": category.name if category else None,
            "trigger_reason": a.trigger_reason,
            "status": a.status,
            "progress_percent": round(completed / total * 100) if total > 0 else 0,
            "operators": operators_detail,
            "assigned_at": a.assigned_at.isoformat() if a.assigned_at else None,
            "due_date": a.due_date.isoformat() if a.due_date else None,
            "completed_at": a.completed_at.isoformat() if a.completed_at else None
        })

    return {
        "team_id": team_id,
        "team_name": team.name,
        "trainings": response
    }


# =============================================================================
# Team CRUD
# =============================================================================

@router.get("/teams")
async def list_teams(
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """List all teams for current user."""
    result = await session.execute(
        select(OperatorTeam)
        .where(OperatorTeam.user_id == user['id'])
        .order_by(OperatorTeam.created_at.desc())
    )
    teams = result.scalars().all()

    # Get operator counts
    response = []
    for team in teams:
        count_result = await session.execute(
            select(func.count(Operator.id)).where(Operator.team_id == team.id)
        )
        op_count = count_result.scalar() or 0

        response.append({
            "id": team.id,
            "name": team.name,
            "description": team.description,
            "is_active": team.is_active,
            "operator_count": op_count,
            "created_at": team.created_at.isoformat() if team.created_at else None
        })

    return {"teams": response}


@router.post("/teams")
async def create_team(
    data: TeamCreate,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Create a new team and optionally assign operators."""
    team = OperatorTeam(
        user_id=user['id'],
        name=data.name,
        description=data.description,
        is_active=True
    )
    session.add(team)
    await session.flush()

    # Assign operators if provided
    if data.operator_ids:
        await session.execute(
            select(Operator).where(
                Operator.id.in_(data.operator_ids),
                Operator.user_id == user['id']
            )
        )
        for op_id in data.operator_ids:
            await session.execute(
                select(Operator).where(Operator.id == op_id, Operator.user_id == user['id'])
            )

        # Update operators' team_id
        from sqlalchemy import update
        await session.execute(
            update(Operator)
            .where(Operator.id.in_(data.operator_ids), Operator.user_id == user['id'])
            .values(team_id=team.id)
        )

    return {
        "id": team.id,
        "name": team.name,
        "description": team.description,
        "is_active": team.is_active,
        "operator_count": len(data.operator_ids),
        "created_at": team.created_at.isoformat() if team.created_at else None
    }


@router.patch("/teams/{team_id}")
async def update_team(
    team_id: int,
    data: TeamUpdate,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Update team info and operator assignments."""
    result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == team_id,
            OperatorTeam.user_id == user['id']
        )
    )
    team = result.scalar_one_or_none()

    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    if data.name is not None:
        team.name = data.name
    if data.description is not None:
        team.description = data.description

    # Update operator assignments
    if data.operator_ids is not None:
        from sqlalchemy import update

        # Remove all operators from this team
        await session.execute(
            update(Operator)
            .where(Operator.team_id == team_id)
            .values(team_id=None)
        )

        # Assign new operators
        if data.operator_ids:
            await session.execute(
                update(Operator)
                .where(Operator.id.in_(data.operator_ids), Operator.user_id == user['id'])
                .values(team_id=team.id)
            )

    # Get operator count
    count_result = await session.execute(
        select(func.count(Operator.id)).where(Operator.team_id == team.id)
    )
    op_count = count_result.scalar() or 0

    return {
        "id": team.id,
        "name": team.name,
        "description": team.description,
        "is_active": team.is_active,
        "operator_count": op_count,
        "created_at": team.created_at.isoformat() if team.created_at else None
    }


@router.delete("/teams/{team_id}")
async def delete_team(
    team_id: int,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Delete a team (operators are unassigned, not deleted)."""
    result = await session.execute(
        select(OperatorTeam).where(
            OperatorTeam.id == team_id,
            OperatorTeam.user_id == user['id']
        )
    )
    team = result.scalar_one_or_none()

    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    # Unassign operators
    from sqlalchemy import update
    await session.execute(
        update(Operator)
        .where(Operator.team_id == team_id)
        .values(team_id=None)
    )

    # Delete team (cascade will delete trainings)
    await session.delete(team)

    return {"status": "deleted", "team_id": team_id}


# =============================================================================
# Training Type CRUD
# =============================================================================

@router.get("/types")
async def list_training_types(
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """List all training types for current user."""
    result = await session.execute(
        select(TrainingType)
        .where(TrainingType.user_id == user['id'])
        .order_by(TrainingType.created_at.desc())
    )
    types = result.scalars().all()

    # Get category links for each training type
    response = []
    for t in types:
        cat_result = await session.execute(
            select(TrainingTypeCategory.category_id)
            .where(TrainingTypeCategory.training_type_id == t.id)
        )
        category_ids = [row[0] for row in cat_result.all()]

        response.append({
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "target_categories": category_ids,
            "duration_minutes": t.duration_minutes,
            "content_type": t.content_type,
            "content_url": t.content_url,
            "pass_threshold": t.pass_threshold,
            "is_active": t.is_active,
            "created_at": t.created_at.isoformat() if t.created_at else None
        })

    return {"training_types": response}


@router.post("/types")
async def create_training_type(
    data: TrainingTypeCreate,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Create a new training type."""
    training_type = TrainingType(
        user_id=user['id'],
        name=data.name,
        description=data.description,
        duration_minutes=data.duration_minutes,
        content_type=data.content_type,
        content_url=data.content_url,
        pass_threshold=data.pass_threshold,
        is_active=True
    )
    session.add(training_type)
    await session.flush()

    # Create category links
    for cat_id in data.target_categories:
        link = TrainingTypeCategory(
            training_type_id=training_type.id,
            category_id=cat_id
        )
        session.add(link)

    return {
        "id": training_type.id,
        "name": training_type.name,
        "description": training_type.description,
        "target_categories": data.target_categories,
        "duration_minutes": training_type.duration_minutes,
        "content_type": training_type.content_type,
        "pass_threshold": training_type.pass_threshold,
        "is_active": training_type.is_active
    }


@router.patch("/types/{type_id}")
async def update_training_type(
    type_id: int,
    data: TrainingTypeCreate,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Update training type."""
    result = await session.execute(
        select(TrainingType).where(
            TrainingType.id == type_id,
            TrainingType.user_id == user['id']
        )
    )
    training_type = result.scalar_one_or_none()

    if not training_type:
        raise HTTPException(status_code=404, detail="Training type not found")

    training_type.name = data.name
    training_type.description = data.description
    training_type.duration_minutes = data.duration_minutes
    training_type.content_type = data.content_type
    training_type.content_url = data.content_url
    training_type.pass_threshold = data.pass_threshold

    # Update category links: delete old, create new
    from sqlalchemy import delete
    await session.execute(
        delete(TrainingTypeCategory).where(TrainingTypeCategory.training_type_id == type_id)
    )

    for cat_id in data.target_categories:
        link = TrainingTypeCategory(
            training_type_id=type_id,
            category_id=cat_id
        )
        session.add(link)

    return {
        "id": training_type.id,
        "name": training_type.name,
        "description": training_type.description,
        "target_categories": data.target_categories,
        "duration_minutes": training_type.duration_minutes,
        "content_type": training_type.content_type,
        "pass_threshold": training_type.pass_threshold,
        "is_active": training_type.is_active
    }


@router.delete("/types/{type_id}")
async def delete_training_type(
    type_id: int,
    user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """Delete training type."""
    result = await session.execute(
        select(TrainingType).where(
            TrainingType.id == type_id,
            TrainingType.user_id == user['id']
        )
    )
    training_type = result.scalar_one_or_none()

    if not training_type:
        raise HTTPException(status_code=404, detail="Training type not found")

    await session.delete(training_type)

    return {"status": "deleted", "type_id": type_id}


# =============================================================================
# Operator-Facing Endpoints (for operator web interface)
# =============================================================================

# Import get_current_operator from operators router
from backend.routers.operators import get_current_operator


@router.get("/operator/dashboard")
async def get_operator_training_dashboard(
    operator: dict = Depends(get_current_operator),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Personal training dashboard for an operator.
    Shows their own scores per category with team comparison (anonymous).
    Also shows assigned trainings pending completion.
    """
    operator_id = operator['id']
    user_id = operator['user_id']

    # Get operator with team info
    op_result = await session.execute(
        select(Operator).where(Operator.id == operator_id)
    )
    op = op_result.scalar_one_or_none()

    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")

    team_name = None
    team_operator_ids = []

    # If operator is in a team, get team info and teammates
    if op.team_id:
        team_result = await session.execute(
            select(OperatorTeam).where(OperatorTeam.id == op.team_id)
        )
        team = team_result.scalar_one_or_none()
        if team:
            team_name = team.name

            # Get all operators in the team for comparison
            team_ops_result = await session.execute(
                select(Operator.id).where(
                    Operator.team_id == op.team_id,
                    Operator.is_active == True
                )
            )
            team_operator_ids = [row[0] for row in team_ops_result.all()]

    # Get all categories for this user
    categories_result = await session.execute(
        select(ObjectionCategory).where(
            or_(
                ObjectionCategory.user_id == user_id,
                ObjectionCategory.is_system == True
            )
        )
    )
    categories = categories_result.scalars().all()

    dashboard_items = []
    total_score = 0
    total_instances = 0
    categories_with_data = 0

    for category in categories:
        # Get operator's own scores for this category
        my_scores_result = await session.execute(
            select(
                func.avg(ObjectionInstance.handling_score),
                func.count(ObjectionInstance.id)
            ).where(
                ObjectionInstance.category_id == category.id,
                ObjectionInstance.operator_id == operator_id
            )
        )
        my_row = my_scores_result.one()
        my_avg_score = float(my_row[0]) if my_row[0] else None
        my_instance_count = my_row[1] or 0

        # Skip categories where operator has no data or no scores
        if my_instance_count == 0 or my_avg_score is None:
            continue

        categories_with_data += 1
        total_score += my_avg_score
        total_instances += my_instance_count

        # Get team average (anonymous comparison)
        team_avg_score = None
        if team_operator_ids:
            team_scores_result = await session.execute(
                select(func.avg(ObjectionInstance.handling_score)).where(
                    ObjectionInstance.category_id == category.id,
                    ObjectionInstance.operator_id.in_(team_operator_ids)
                )
            )
            team_avg = team_scores_result.scalar()
            team_avg_score = round(float(team_avg), 1) if team_avg else None

        # Determine if this category needs improvement
        needs_improvement = my_avg_score < SCORE_THRESHOLD_NEEDS_TRAINING

        dashboard_items.append({
            "category_id": category.id,
            "category_name": category.name,
            "category_name_ru": category.name_ru,
            "category_name_en": category.name_en,
            "category_name_uz": category.name_uz,
            "my_avg_score": round(my_avg_score, 1),
            "my_instance_count": my_instance_count,
            "team_avg_score": team_avg_score,
            "needs_improvement": needs_improvement
        })

    # Sort: categories needing improvement first, then by score ascending
    dashboard_items.sort(key=lambda x: (not x['needs_improvement'], x['my_avg_score']))

    # Get assigned trainings for this operator
    assigned_trainings = []

    if op.team_id:
        # Find team trainings where this operator hasn't completed
        trainings_result = await session.execute(
            select(OperatorTeamTraining, TrainingType, ObjectionCategory)
            .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
            .outerjoin(ObjectionCategory, ObjectionCategory.id == OperatorTeamTraining.triggered_by_category_id)
            .where(
                OperatorTeamTraining.team_id == op.team_id,
                OperatorTeamTraining.status.in_(['pending', 'in_progress'])
            )
        )

        for assignment, training_type, category in trainings_result.all():
            # Check this operator's status in the assignment
            operator_status = assignment.operator_status or {}
            op_status = operator_status.get(str(operator_id), {})

            # Show all trainings including completed ones
            assigned_trainings.append({
                "assignment_id": assignment.id,
                "training_type_id": training_type.id,
                "training_name": training_type.name,
                "training_description": training_type.description,
                "content_type": training_type.content_type,
                "content_url": training_type.content_url,
                "duration_minutes": training_type.duration_minutes,
                "pass_threshold": training_type.pass_threshold,
                "category_name": category.name if category else None,
                "category_name_ru": category.name_ru if category else None,
                "status": op_status.get('status', 'pending'),
                "score": op_status.get('score'),
                "passed": op_status.get('passed'),
                "completed_at": op_status.get('completed_at'),
                "due_date": assignment.due_date.isoformat() if assignment.due_date else None
            })

    # Calculate overall average
    overall_avg = round(total_score / categories_with_data, 1) if categories_with_data > 0 else 0

    return {
        "operator_id": operator_id,
        "operator_name": op.name,
        "team_name": team_name,
        "categories": dashboard_items,
        "overall_avg": overall_avg,
        "total_instances": total_instances,
        "assigned_trainings": assigned_trainings
    }


@router.post("/operator/training/{assignment_id}/complete")
async def operator_complete_training(
    assignment_id: int,
    data: CompleteTrainingRequest,
    operator: dict = Depends(get_current_operator),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Mark training as completed by operator.
    Score is the test result (0-100).
    """
    score = data.score
    operator_id = operator['id']

    # Get the assignment
    assignment_result = await session.execute(
        select(OperatorTeamTraining, TrainingType)
        .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
        .where(OperatorTeamTraining.id == assignment_id)
    )
    row = assignment_result.one_or_none()

    if not row:
        raise HTTPException(status_code=404, detail="Training assignment not found")

    assignment, training_type = row

    # Verify operator is in this team
    op_result = await session.execute(
        select(Operator).where(Operator.id == operator_id)
    )
    op = op_result.scalar_one_or_none()

    if not op or op.team_id != assignment.team_id:
        raise HTTPException(status_code=403, detail="You are not part of this training")

    # Update operator status
    operator_status = dict(assignment.operator_status or {})
    op_key = str(operator_id)

    if op_key not in operator_status:
        # Operator wasn't originally in the assignment, add them
        pass

    # Check if score meets pass threshold
    passed = score >= training_type.pass_threshold

    operator_status[op_key] = {
        "status": "completed",
        "score": score,
        "passed": passed,
        "auto_passed": False,
        "completed_at": datetime.utcnow().isoformat()
    }

    assignment.operator_status = operator_status

    # Check if all operators are done
    completed = sum(1 for s in operator_status.values() if s.get('status') == 'completed')
    total = len(operator_status)

    if completed == total and total > 0:
        assignment.status = "completed"
        assignment.completed_at = datetime.utcnow()

    await session.flush()

    return {
        "assignment_id": assignment.id,
        "training_name": training_type.name,
        "score": score,
        "passed": passed,
        "pass_threshold": training_type.pass_threshold,
        "status": "completed"
    }


@router.get("/operator/training/{assignment_id}")
async def get_operator_training_content(
    assignment_id: int,
    operator: dict = Depends(get_current_operator),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Get full training content for operator to complete.
    Returns all content blocks, practice goals, client persona, and current progress.
    """
    operator_id = operator['id']

    # Get the assignment with training type
    assignment_result = await session.execute(
        select(OperatorTeamTraining, TrainingType, ObjectionCategory)
        .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
        .outerjoin(ObjectionCategory, ObjectionCategory.id == OperatorTeamTraining.triggered_by_category_id)
        .where(OperatorTeamTraining.id == assignment_id)
    )
    row = assignment_result.one_or_none()

    if not row:
        raise HTTPException(status_code=404, detail="Training assignment not found")

    assignment, training_type, category = row

    # Verify operator is in this team
    op_result = await session.execute(
        select(Operator).where(Operator.id == operator_id)
    )
    op = op_result.scalar_one_or_none()

    if not op or op.team_id != assignment.team_id:
        raise HTTPException(status_code=403, detail="You are not part of this training")

    # Get operator's progress for this training
    operator_status = assignment.operator_status or {}
    op_status = operator_status.get(str(operator_id), {})

    # Get completed blocks and checklist state from progress
    completed_blocks = op_status.get('completed_blocks', [])
    current_block = op_status.get('current_block', None)
    checklist_state = op_status.get('checklist_state', {})

    # Build response with content blocks
    content_blocks = training_type.content_blocks or []

    return {
        "assignment_id": assignment.id,
        "training_type_id": training_type.id,
        "training_name": training_type.name,
        "training_description": training_type.description,
        "category_name": category.name if category else None,
        "category_name_ru": category.name_ru if category else None,
        "duration_minutes": training_type.duration_minutes,
        "content_type": training_type.content_type,
        "pass_threshold": training_type.pass_threshold,
        "content_blocks": content_blocks,
        "practice_goals": training_type.practice_goals or [],
        "client_persona": training_type.client_persona,
        "progress": {
            "status": op_status.get('status', 'pending'),
            "current_block": current_block,
            "completed_blocks": completed_blocks,
            "checklist_state": checklist_state,
            "total_blocks": len(content_blocks),
            "completed_count": len(completed_blocks)
        },
        "due_date": assignment.due_date.isoformat() if assignment.due_date else None
    }


class UpdateProgressRequest(BaseModel):
    block_id: str
    checklist_state: Optional[Dict[str, bool]] = None


@router.post("/operator/training/{assignment_id}/progress")
async def update_training_progress(
    assignment_id: int,
    data: UpdateProgressRequest,
    operator: dict = Depends(get_current_operator),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Update operator's progress on a training.
    Marks a block as viewed/completed and optionally updates checklist state.
    """
    operator_id = operator['id']

    # Get the assignment
    assignment_result = await session.execute(
        select(OperatorTeamTraining, TrainingType)
        .join(TrainingType, TrainingType.id == OperatorTeamTraining.training_type_id)
        .where(OperatorTeamTraining.id == assignment_id)
    )
    row = assignment_result.one_or_none()

    if not row:
        raise HTTPException(status_code=404, detail="Training assignment not found")

    assignment, training_type = row

    # Verify operator is in this team
    op_result = await session.execute(
        select(Operator).where(Operator.id == operator_id)
    )
    op = op_result.scalar_one_or_none()

    if not op or op.team_id != assignment.team_id:
        raise HTTPException(status_code=403, detail="You are not part of this training")

    # Update operator status with progress
    operator_status = dict(assignment.operator_status or {})
    op_key = str(operator_id)

    if op_key not in operator_status:
        operator_status[op_key] = {
            "status": "in_progress",
            "score": None,
            "auto_passed": False,
            "completed_at": None,
            "completed_blocks": [],
            "current_block": None,
            "checklist_state": {}
        }

    op_data = operator_status[op_key]

    # Ensure these fields exist
    if 'completed_blocks' not in op_data:
        op_data['completed_blocks'] = []
    if 'checklist_state' not in op_data:
        op_data['checklist_state'] = {}

    # Mark block as completed if not already
    if data.block_id and data.block_id not in op_data['completed_blocks']:
        op_data['completed_blocks'].append(data.block_id)

    # Update current block
    op_data['current_block'] = data.block_id

    # Update checklist state if provided
    if data.checklist_state:
        op_data['checklist_state'].update(data.checklist_state)

    # Update status to in_progress if pending
    if op_data.get('status') == 'pending':
        op_data['status'] = 'in_progress'

    operator_status[op_key] = op_data
    assignment.operator_status = operator_status

    # Update assignment status if needed
    if assignment.status == 'pending':
        assignment.status = 'in_progress'

    await session.flush()

    content_blocks = training_type.content_blocks or []

    return {
        "assignment_id": assignment.id,
        "block_id": data.block_id,
        "completed_blocks": op_data['completed_blocks'],
        "total_blocks": len(content_blocks),
        "progress_percent": round(len(op_data['completed_blocks']) / len(content_blocks) * 100) if content_blocks else 0
    }
