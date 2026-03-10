#!/usr/bin/env python3
"""
Analysis Rules Routes
- CRUD operations for analysis rules
- Rule matching preview
- Rule statistics
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import json

from sqlalchemy import select, func, and_, or_, case, text, update, delete, cast, Date
from sqlalchemy.ext.asyncio import AsyncSession

from backend.dependencies import get_current_user
from backend.db.session import get_async_db
from backend.db.models import Call, UsageLog, AnalysisRule
from backend.db.base import USE_POSTGRES
from backend.rules_matcher import invalidate_rules_cache

router = APIRouter(prefix="/api/rules", tags=["Rules"])


# ============================================================================
# Pydantic Schemas
# ============================================================================

class RuleOperator(BaseModel):
    """Operator in rule filter"""
    id: int
    name: str


class RuleCreate(BaseModel):
    """Create analysis rule request"""
    name: str = Field(..., min_length=1, max_length=100)
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: int = Field(default=30, ge=0)
    duration_max: Optional[int] = Field(default=None, ge=0)
    operators: Optional[List[int]] = None  # List of operator IDs
    call_direction: Optional[str] = None  # 'incoming', 'outgoing', or null
    source_type: Optional[str] = None  # 'call', 'instagram', or null

    # Analysis types
    enable_transcription: bool = True
    enable_quality_assessment: bool = False
    enable_objection_analysis: bool = False

    # Sampling
    sampling_rate: int = Field(default=100, ge=0, le=100)

    # Status
    is_active: bool = True
    priority: int = 0


class RuleUpdate(BaseModel):
    """Update analysis rule request"""
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: Optional[int] = Field(None, ge=0)
    duration_max: Optional[int] = Field(None, ge=0)
    operators: Optional[List[int]] = None
    call_direction: Optional[str] = None
    source_type: Optional[str] = None

    # Analysis types
    enable_transcription: Optional[bool] = None
    enable_quality_assessment: Optional[bool] = None
    enable_objection_analysis: Optional[bool] = None

    # Sampling
    sampling_rate: Optional[int] = Field(None, ge=0, le=100)

    # Status
    is_active: Optional[bool] = None
    priority: Optional[int] = None


class RuleResponse(BaseModel):
    """Analysis rule response"""
    id: int
    name: str
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: int = 30
    duration_max: Optional[int] = None
    operators: Optional[List[int]] = None
    call_direction: Optional[str] = None
    source_type: Optional[str] = None

    # Analysis types
    enable_transcription: bool = True
    enable_quality_assessment: bool = False
    enable_objection_analysis: bool = False

    # Sampling
    sampling_rate: int = 100

    # Status
    is_active: bool = True
    priority: int = 0

    # Stats
    calls_matched: int = 0
    calls_analyzed: int = 0
    last_matched_at: Optional[str] = None

    # Metadata
    created_at: str
    updated_at: str


class RulePreview(BaseModel):
    """Preview of calls matching a rule"""
    matching_calls_count: int
    estimated_daily_calls: int
    sample_calls: List[Dict[str, Any]]


class RulesStats(BaseModel):
    """Stats for rules dashboard"""
    total_calls_today: int
    analyzed_today: int
    estimated_daily_cost: float
    active_rules_count: int


# ============================================================================
# Helper Functions
# ============================================================================

def parse_operators(operators_json: str) -> Optional[List[int]]:
    """Parse operators JSON string to list"""
    if not operators_json:
        return None
    try:
        return json.loads(operators_json)
    except:
        return None


# ============================================================================
# Endpoints
# ============================================================================

@router.get("/stats", response_model=RulesStats)
async def get_rules_stats(user: dict = Depends(get_current_user)):
    """Get stats for rules dashboard KPI cards"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Today's date boundaries
        today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        today_timestamp = int(today_start.timestamp())

        # Total calls today
        result = await session.execute(
            select(func.count()).select_from(Call)
            .where(Call.user_id == user_id, Call.call_created_at >= today_timestamp)
        )
        total_calls_today = result.scalar() or 0

        # Analyzed today (calls with transcription)
        result = await session.execute(
            select(func.count()).select_from(Call)
            .where(
                Call.user_id == user_id,
                Call.call_created_at >= today_timestamp,
                Call.transcription != None,
                Call.transcription != ''
            )
        )
        analyzed_today = result.scalar() or 0

        # Estimated daily cost from usage_logs (today)
        result = await session.execute(
            select(func.coalesce(func.sum(UsageLog.cost_usd), 0))
            .where(
                UsageLog.user_id == user_id,
                cast(UsageLog.created_at, Date) == cast(func.now(), Date)
            )
        )
        estimated_daily_cost = result.scalar() or 0

        # Active rules count
        result = await session.execute(
            select(func.count()).select_from(AnalysisRule)
            .where(AnalysisRule.user_id == user_id, AnalysisRule.is_active == True)
        )
        active_rules_count = result.scalar() or 0

        return RulesStats(
            total_calls_today=total_calls_today,
            analyzed_today=analyzed_today,
            estimated_daily_cost=round(float(estimated_daily_cost), 2),
            active_rules_count=active_rules_count
        )


@router.get("", response_model=List[RuleResponse])
async def list_rules(user: dict = Depends(get_current_user)):
    """List all analysis rules for user"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.user_id == user_id)
            .order_by(AnalysisRule.priority.desc(), AnalysisRule.id.asc())
        )
        rule_rows = result.scalars().all()

        rules = []
        for rule in rule_rows:
            rules.append(RuleResponse(
                id=rule.id,
                name=rule.name,
                name_en=rule.name_en,
                name_ru=rule.name_ru,
                name_uz=rule.name_uz,
                description=rule.description,
                duration_min=rule.duration_min or 30,
                duration_max=rule.duration_max,
                operators=parse_operators(rule.operators) if isinstance(rule.operators, str) else rule.operators,
                call_direction=rule.call_direction,
                source_type=rule.source_type,
                enable_transcription=rule.enable_transcription,
                enable_quality_assessment=rule.enable_quality_assessment,
                enable_objection_analysis=rule.enable_objection_analysis,
                sampling_rate=rule.sampling_rate or 100,
                is_active=rule.is_active,
                priority=rule.priority or 0,
                calls_matched=rule.calls_matched or 0,
                calls_analyzed=rule.calls_analyzed or 0,
                last_matched_at=rule.last_matched_at.isoformat() if rule.last_matched_at else None,
                created_at=rule.created_at.isoformat() if rule.created_at else datetime.now().isoformat(),
                updated_at=rule.updated_at.isoformat() if rule.updated_at else datetime.now().isoformat()
            ))

        return rules


@router.post("", response_model=RuleResponse)
async def create_rule(rule: RuleCreate, user: dict = Depends(get_current_user)):
    """Create a new analysis rule"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Convert operators list to JSON string for storage
        operators_json = json.dumps(rule.operators) if rule.operators else None

        new_rule = AnalysisRule(
            user_id=user_id,
            name=rule.name,
            name_en=rule.name_en,
            name_ru=rule.name_ru,
            name_uz=rule.name_uz,
            description=rule.description,
            duration_min=rule.duration_min,
            duration_max=rule.duration_max,
            operators=operators_json,
            call_direction=rule.call_direction,
            source_type=rule.source_type,
            enable_transcription=rule.enable_transcription,
            enable_quality_assessment=rule.enable_quality_assessment,
            enable_objection_analysis=rule.enable_objection_analysis,
            sampling_rate=rule.sampling_rate,
            is_active=rule.is_active,
            priority=rule.priority
        )
        session.add(new_rule)
        await session.commit()
        await session.refresh(new_rule)

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        return RuleResponse(
            id=new_rule.id,
            name=new_rule.name,
            name_en=new_rule.name_en,
            name_ru=new_rule.name_ru,
            name_uz=new_rule.name_uz,
            description=new_rule.description,
            duration_min=new_rule.duration_min or 30,
            duration_max=new_rule.duration_max,
            operators=parse_operators(new_rule.operators) if isinstance(new_rule.operators, str) else new_rule.operators,
            call_direction=new_rule.call_direction,
            source_type=new_rule.source_type,
            enable_transcription=new_rule.enable_transcription,
            enable_quality_assessment=new_rule.enable_quality_assessment,
            enable_objection_analysis=new_rule.enable_objection_analysis,
            sampling_rate=new_rule.sampling_rate or 100,
            is_active=new_rule.is_active,
            priority=new_rule.priority or 0,
            calls_matched=new_rule.calls_matched or 0,
            calls_analyzed=new_rule.calls_analyzed or 0,
            last_matched_at=new_rule.last_matched_at.isoformat() if new_rule.last_matched_at else None,
            created_at=new_rule.created_at.isoformat() if new_rule.created_at else datetime.now().isoformat(),
            updated_at=new_rule.updated_at.isoformat() if new_rule.updated_at else datetime.now().isoformat()
        )


@router.get("/{rule_id}", response_model=RuleResponse)
async def get_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Get a single analysis rule"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        rule = result.scalar_one_or_none()

        if not rule:
            raise HTTPException(status_code=404, detail="Rule not found")

        return RuleResponse(
            id=rule.id,
            name=rule.name,
            name_en=rule.name_en,
            name_ru=rule.name_ru,
            name_uz=rule.name_uz,
            description=rule.description,
            duration_min=rule.duration_min or 30,
            duration_max=rule.duration_max,
            operators=parse_operators(rule.operators) if isinstance(rule.operators, str) else rule.operators,
            call_direction=rule.call_direction,
            source_type=rule.source_type,
            enable_transcription=rule.enable_transcription,
            enable_quality_assessment=rule.enable_quality_assessment,
            enable_objection_analysis=rule.enable_objection_analysis,
            sampling_rate=rule.sampling_rate or 100,
            is_active=rule.is_active,
            priority=rule.priority or 0,
            calls_matched=rule.calls_matched or 0,
            calls_analyzed=rule.calls_analyzed or 0,
            last_matched_at=rule.last_matched_at.isoformat() if rule.last_matched_at else None,
            created_at=rule.created_at.isoformat() if rule.created_at else datetime.now().isoformat(),
            updated_at=rule.updated_at.isoformat() if rule.updated_at else datetime.now().isoformat()
        )


@router.patch("/{rule_id}", response_model=RuleResponse)
async def update_rule(
    rule_id: int,
    rule: RuleUpdate,
    user: dict = Depends(get_current_user)
):
    """Update an analysis rule"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Fetch existing rule
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        db_rule = result.scalar_one_or_none()

        if not db_rule:
            raise HTTPException(status_code=404, detail="Rule not found")

        # Update fields dynamically
        update_fields = rule.model_dump(exclude_unset=True)
        for field, value in update_fields.items():
            if field == "operators":
                setattr(db_rule, field, json.dumps(value) if value else None)
            else:
                setattr(db_rule, field, value)

        db_rule.updated_at = datetime.now()
        await session.commit()
        await session.refresh(db_rule)

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        return RuleResponse(
            id=db_rule.id,
            name=db_rule.name,
            name_en=db_rule.name_en,
            name_ru=db_rule.name_ru,
            name_uz=db_rule.name_uz,
            description=db_rule.description,
            duration_min=db_rule.duration_min or 30,
            duration_max=db_rule.duration_max,
            operators=parse_operators(db_rule.operators) if isinstance(db_rule.operators, str) else db_rule.operators,
            call_direction=db_rule.call_direction,
            source_type=db_rule.source_type,
            enable_transcription=db_rule.enable_transcription,
            enable_quality_assessment=db_rule.enable_quality_assessment,
            enable_objection_analysis=db_rule.enable_objection_analysis,
            sampling_rate=db_rule.sampling_rate or 100,
            is_active=db_rule.is_active,
            priority=db_rule.priority or 0,
            calls_matched=db_rule.calls_matched or 0,
            calls_analyzed=db_rule.calls_analyzed or 0,
            last_matched_at=db_rule.last_matched_at.isoformat() if db_rule.last_matched_at else None,
            created_at=db_rule.created_at.isoformat() if db_rule.created_at else datetime.now().isoformat(),
            updated_at=db_rule.updated_at.isoformat() if db_rule.updated_at else datetime.now().isoformat()
        )


@router.delete("/{rule_id}")
async def delete_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Delete an analysis rule"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Check rule exists
        result = await session.execute(
            select(AnalysisRule.id)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Rule not found")

        # Delete the rule
        await session.execute(
            delete(AnalysisRule)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        await session.commit()

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        return {"message": "Rule deleted successfully"}


@router.post("/{rule_id}/toggle")
async def toggle_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Toggle rule active/inactive status"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Fetch the rule
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        rule = result.scalar_one_or_none()

        if not rule:
            raise HTTPException(status_code=404, detail="Rule not found")

        # Toggle the status
        rule.is_active = not rule.is_active
        rule.updated_at = datetime.now()
        await session.commit()

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        return {"is_active": rule.is_active}


@router.get("/{rule_id}/preview", response_model=RulePreview)
async def preview_rule(
    rule_id: int,
    user: dict = Depends(get_current_user)
):
    """Preview which calls would match this rule"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Get the rule
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.id == rule_id, AnalysisRule.user_id == user_id)
        )
        rule = result.scalar_one_or_none()

        if not rule:
            raise HTTPException(status_code=404, detail="Rule not found")

        operators = parse_operators(rule.operators) if isinstance(rule.operators, str) else rule.operators

        # Build matching conditions
        conditions = [Call.user_id == user_id]

        # Duration filter
        if rule.duration_min:
            conditions.append(or_(Call.response_time >= rule.duration_min, Call.response_time == None))

        if rule.duration_max:
            conditions.append(or_(Call.response_time <= rule.duration_max, Call.response_time == None))

        # Operators filter
        if operators:
            conditions.append(Call.responsible_user_id.in_(operators))

        # Direction filter
        if rule.call_direction:
            conditions.append(Call.call_direction == rule.call_direction)

        # Source type filter
        if rule.source_type:
            conditions.append(Call.source_type == rule.source_type)

        # Count matching calls
        result = await session.execute(
            select(func.count()).select_from(Call).where(*conditions)
        )
        matching_count = result.scalar() or 0

        # Estimate daily calls (last 7 days average)
        week_ago = int((datetime.now() - timedelta(days=7)).timestamp())
        result = await session.execute(
            select(func.count()).select_from(Call)
            .where(*conditions, Call.call_created_at >= week_ago)
        )
        weekly_count = result.scalar() or 0
        estimated_daily = round(weekly_count / 7)

        # Get sample calls
        result = await session.execute(
            select(
                Call.id,
                Call.phone_number,
                Call.operator_name,
                Call.call_created_at,
                Call.source_type,
                Call.call_direction,
                Call.response_time
            )
            .where(*conditions)
            .order_by(Call.call_created_at.desc())
            .limit(5)
        )
        sample_calls = [
            {
                "id": row.id,
                "phone_number": row.phone_number,
                "operator_name": row.operator_name,
                "call_created_at": row.call_created_at,
                "source_type": row.source_type,
                "call_direction": row.call_direction,
                "response_time": row.response_time
            }
            for row in result.all()
        ]

        return RulePreview(
            matching_calls_count=matching_count,
            estimated_daily_calls=estimated_daily,
            sample_calls=sample_calls
        )


@router.get("/operators/list")
async def list_operators_for_rules(user: dict = Depends(get_current_user)):
    """Get list of operators for rule filter dropdown"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(
                Call.responsible_user_id.label('id'),
                Call.operator_name.label('name')
            )
            .where(
                Call.user_id == user_id,
                Call.operator_name != None,
                Call.operator_name != ''
            )
            .distinct()
            .order_by(Call.operator_name)
        )

        operators = [{"id": row.id, "name": row.name} for row in result.all()]
        return operators
