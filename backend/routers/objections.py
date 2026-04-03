#!/usr/bin/env python3
"""
Objection Analysis Routes
- List objection categories with stats (matrix view)
- List objections by operator (performance view)
- Get individual objection instances
- Analyze calls for objections
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import json

from sqlalchemy import select, func, and_, or_, case, distinct, literal, text, cast, Numeric
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from backend.dependencies import get_current_user
from backend.db.session import get_async_db
from backend.db.models import Call, ObjectionInstance, ObjectionCategory

router = APIRouter(prefix="/api/objections", tags=["Objections"])


# ============================================================================
# Pydantic Schemas
# ============================================================================

class ObjectionCategoryResponse(BaseModel):
    """Objection category with stats"""
    id: int
    name: str
    name_uz: Optional[str] = None
    name_ru: Optional[str] = None
    name_en: Optional[str] = None
    description: Optional[str] = None
    example_phrases: Optional[List[str]] = None
    recommendation: Optional[str] = None
    color: str = "#6366f1"
    icon: str = "solar:chat-round-warning-outline"
    is_system: bool = False

    # Stats
    total_count: int = 0
    avg_score: Optional[float] = 0
    success_rate: Optional[float] = 0  # % of was_resolved
    ignored_rate: Optional[float] = 0  # % of was_ignored


class ObjectionInstanceResponse(BaseModel):
    """Single objection instance"""
    id: int
    call_id: int
    category_id: Optional[int] = None
    operator_id: Optional[int] = None
    operator_name: Optional[str] = None
    objection_text: str
    objection_group: Optional[str] = None
    start_time_sec: Optional[float] = None
    end_time_sec: Optional[float] = None
    duration_sec: Optional[float] = None
    was_handled: bool = False
    handling_score: int = 0
    was_resolved: bool = False
    clarifying_questions: int = 0
    was_ignored: bool = False
    analyzed_at: Optional[str] = None


class OperatorObjectionStats(BaseModel):
    """Operator's objection handling stats per category"""
    operator_name: str
    operator_id: Optional[int] = None
    category_name: str
    category_name_localized: Optional[str] = None
    total_objections: int = 0
    percentage_of_calls: float = 0  # % of operator's calls with this objection
    avg_handling_score: float = 0
    success_rate: float = 0  # % resolved
    ignored_rate: float = 0  # % ignored
    avg_clarifying_questions: float = 0


class CategoryMatrixRow(BaseModel):
    """One row in the category matrix (aggregated stats)"""
    category_id: int
    category_name: str
    category_name_uz: Optional[str] = None
    category_name_ru: Optional[str] = None
    category_name_en: Optional[str] = None
    color: str = "#6366f1"
    icon: str = "solar:chat-round-warning-outline"
    example_phrase: Optional[str] = None

    # Stats
    total_count: int = 0
    percentage_of_all: float = 0  # % of all objections
    avg_handling_score: float = 0
    success_rate: float = 0
    avg_duration_sec: float = 0
    repeat_rate: float = 0  # % that occurred multiple times in same call

    # Localized fields
    description: Optional[str] = None
    description_uz: Optional[str] = None
    description_ru: Optional[str] = None
    description_en: Optional[str] = None
    recommendation: Optional[str] = None
    recommendation_uz: Optional[str] = None
    recommendation_ru: Optional[str] = None
    recommendation_en: Optional[str] = None


class OperatorPerformanceRow(BaseModel):
    """One row in operator performance table"""
    operator_name: str
    operator_id: Optional[int] = None
    category_name: str
    category_name_localized: Optional[str] = None
    color: str = "#6366f1"

    # Stats
    objection_count: int = 0
    percentage_of_calls: float = 0
    avg_handling_score: float = 0
    success_rate: float = 0
    ignored_rate: float = 0
    avg_clarifying_questions: float = 0


class CategoryMatrixResponse(BaseModel):
    """Full category matrix response"""
    categories: List[CategoryMatrixRow]
    total_objections: int
    total_calls_with_objections: int
    avg_objections_per_call: float


class OperatorPerformanceResponse(BaseModel):
    """Operator performance response"""
    data: List[OperatorPerformanceRow]
    operators: List[str]
    categories: List[str]


class ObjectionListResponse(BaseModel):
    """Paginated objection instances"""
    data: List[ObjectionInstanceResponse]
    total: int
    page: int
    limit: int


# ============================================================================
# Helper Functions
# ============================================================================

def get_date_filter(time_range: str) -> Optional[int]:
    """Convert time range to Unix timestamp for filtering by call created_at"""
    now = datetime.now()

    if time_range == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif time_range == "week":
        start = now - timedelta(days=7)
    elif time_range == "month":
        start = now - timedelta(days=30)
    elif time_range == "year":
        start = now - timedelta(days=365)
    elif time_range == "all":
        return None
    else:
        return None

    return int(start.timestamp())


# ============================================================================
# API Endpoints
# ============================================================================

@router.get("/categories", response_model=List[ObjectionCategoryResponse])
async def get_objection_categories(
    user: dict = Depends(get_current_user)
):
    """Get all objection categories for the user with stats"""
    async with get_async_db() as session:
        # Subqueries for stats
        count_subq = (
            select(func.count())
            .select_from(ObjectionInstance)
            .where(ObjectionInstance.category_id == ObjectionCategory.id)
            .correlate(ObjectionCategory)
            .scalar_subquery()
        )

        avg_score_subq = (
            select(func.avg(ObjectionInstance.handling_score))
            .where(ObjectionInstance.category_id == ObjectionCategory.id)
            .correlate(ObjectionCategory)
            .scalar_subquery()
        )

        success_rate_subq = (
            select(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)))
            .where(ObjectionInstance.category_id == ObjectionCategory.id)
            .correlate(ObjectionCategory)
            .scalar_subquery()
        )

        ignored_rate_subq = (
            select(func.avg(case((ObjectionInstance.was_ignored == True, 100.0), else_=0)))
            .where(ObjectionInstance.category_id == ObjectionCategory.id)
            .correlate(ObjectionCategory)
            .scalar_subquery()
        )

        result = await session.execute(
            select(
                ObjectionCategory,
                func.coalesce(count_subq, 0).label('total_count'),
                func.coalesce(avg_score_subq, 0).label('avg_score'),
                func.coalesce(success_rate_subq, 0).label('success_rate'),
                func.coalesce(ignored_rate_subq, 0).label('ignored_rate')
            )
            .where(ObjectionCategory.user_id == user['id'])
            .order_by(count_subq.desc())
        )
        rows = result.all()

        result_list = []
        for row in rows:
            cat = row[0]
            example_phrases = []
            if cat.example_phrases:
                try:
                    example_phrases = json.loads(cat.example_phrases) if isinstance(cat.example_phrases, str) else cat.example_phrases
                except:
                    example_phrases = []

            result_list.append(ObjectionCategoryResponse(
                id=cat.id,
                name=cat.name,
                name_uz=cat.name_uz,
                name_ru=cat.name_ru,
                name_en=cat.name_en,
                description=cat.description,
                example_phrases=example_phrases,
                recommendation=cat.recommendation,
                color=cat.color or "#6366f1",
                icon=cat.icon or "solar:chat-round-warning-outline",
                is_system=cat.is_system if hasattr(cat, 'is_system') else False,
                total_count=row.total_count,
                avg_score=float(row.avg_score) if row.avg_score else 0,
                success_rate=float(row.success_rate) if row.success_rate else 0,
                ignored_rate=float(row.ignored_rate) if row.ignored_rate else 0
            ))

        # If no real categories (Phase 1), generate virtual categories from objection_group
        if not result_list:
            group_result = await session.execute(
                select(
                    ObjectionInstance.objection_group,
                    func.count(ObjectionInstance.id).label('cnt'),
                    func.round(cast(func.avg(ObjectionInstance.handling_score), Numeric), 1).label('avg_sc'),
                    func.round(cast(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)), Numeric), 1).label('succ'),
                    func.round(cast(func.avg(case((ObjectionInstance.was_ignored == True, 100.0), else_=0)), Numeric), 1).label('ign'),
                )
                .where(
                    ObjectionInstance.user_id == user['id'],
                    ObjectionInstance.category_id.is_(None),
                    ObjectionInstance.objection_group.isnot(None),
                )
                .group_by(ObjectionInstance.objection_group)
                .order_by(func.count(ObjectionInstance.id).desc())
            )
            groups = group_result.all()

            VIRTUAL_COLORS = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#06b6d4", "#ec4899", "#10b981", "#6366f1"]
            for i, g in enumerate(groups):
                if not g.objection_group:
                    continue
                result_list.append(ObjectionCategoryResponse(
                    id=-(i + 1),  # negative ID = virtual
                    name=g.objection_group,
                    name_ru=g.objection_group,
                    name_uz=g.objection_group,
                    name_en=g.objection_group,
                    description=None,
                    example_phrases=[],
                    recommendation=None,
                    color=VIRTUAL_COLORS[i % len(VIRTUAL_COLORS)],
                    icon="solar:chat-round-warning-outline",
                    is_system=False,
                    total_count=g.cnt or 0,
                    avg_score=float(g.avg_sc or 0),
                    success_rate=float(g.succ or 0),
                    ignored_rate=float(g.ign or 0),
                ))

        return result_list


@router.get("/matrix", response_model=CategoryMatrixResponse)
async def get_category_matrix(
    time_range: str = Query("all", description="Time range: today, week, month, year, all"),
    operator_name: Optional[str] = Query(None, description="Filter by single operator (deprecated)"),
    operator_names: Optional[str] = Query(None, description="Filter by multiple operators (comma-separated)"),
    column_filters: Optional[str] = Query(None, description="JSON string with column filters: {column: {min, max}}"),
    user: dict = Depends(get_current_user)
):
    """Get objection category matrix with aggregated stats"""
    async with get_async_db() as session:
        # Build conditions
        conditions = [ObjectionInstance.user_id == user['id']]

        date_filter = get_date_filter(time_range)
        if date_filter:
            conditions.append(Call.call_created_at >= date_filter)

        # Support multiple operators (comma-separated) or single operator
        if operator_names:
            ops = [op.strip() for op in operator_names.split(',') if op.strip()]
            if ops:
                conditions.append(ObjectionInstance.operator_name.in_(ops))
        elif operator_name:
            conditions.append(ObjectionInstance.operator_name == operator_name)

        # Get total stats
        result = await session.execute(
            select(
                func.count().label('total_objections'),
                func.count(distinct(ObjectionInstance.call_id)).label('total_calls')
            )
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(*conditions)
        )
        totals = result.one()
        total_objections = totals.total_objections or 0
        total_calls = totals.total_calls or 1

        # Get category stats
        result = await session.execute(
            select(
                ObjectionCategory.id.label('category_id'),
                ObjectionCategory.name.label('category_name'),
                ObjectionCategory.name_uz.label('category_name_uz'),
                ObjectionCategory.name_ru.label('category_name_ru'),
                ObjectionCategory.name_en.label('category_name_en'),
                ObjectionCategory.color,
                ObjectionCategory.icon,
                ObjectionCategory.description,
                ObjectionCategory.description_uz,
                ObjectionCategory.description_ru,
                ObjectionCategory.description_en,
                ObjectionCategory.recommendation,
                ObjectionCategory.recommendation_uz,
                ObjectionCategory.recommendation_ru,
                ObjectionCategory.recommendation_en,
                ObjectionCategory.example_phrases,
                func.count(ObjectionInstance.id).label('total_count'),
                func.round(cast(func.count(ObjectionInstance.id) * 100.0 / func.nullif(literal(total_objections), 0), Numeric), 1).label('percentage_of_all'),
                func.round(cast(func.avg(ObjectionInstance.handling_score), Numeric), 1).label('avg_handling_score'),
                func.round(cast(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)), Numeric), 1).label('success_rate'),
                func.round(cast(func.avg(func.coalesce(ObjectionInstance.duration_sec, 0)), Numeric), 1).label('avg_duration_sec')
            )
            .select_from(ObjectionCategory)
            .outerjoin(ObjectionInstance, and_(
                ObjectionInstance.category_id == ObjectionCategory.id,
                ObjectionInstance.user_id == ObjectionCategory.user_id
            ))
            .outerjoin(Call, Call.id == ObjectionInstance.call_id)
            .where(ObjectionCategory.user_id == user['id'])
            .group_by(ObjectionCategory.id)
            .having(func.count(ObjectionInstance.id) > 0)
            .order_by(func.count(ObjectionInstance.id).desc())
        )
        rows = result.all()

        categories = []
        for row in rows:
            example_phrase = None
            if row.example_phrases:
                try:
                    phrases = json.loads(row.example_phrases) if isinstance(row.example_phrases, str) else row.example_phrases
                    example_phrase = phrases[0] if phrases else None
                except:
                    example_phrase = None

            cat_dict = {
                'category_id': row.category_id,
                'category_name': row.category_name,
                'category_name_uz': row.category_name_uz,
                'category_name_ru': row.category_name_ru,
                'category_name_en': row.category_name_en,
                'color': row.color or "#6366f1",
                'icon': row.icon or "solar:chat-round-warning-outline",
                'description': row.description,
                'description_uz': row.description_uz,
                'description_ru': row.description_ru,
                'description_en': row.description_en,
                'recommendation': row.recommendation,
                'recommendation_uz': row.recommendation_uz,
                'recommendation_ru': row.recommendation_ru,
                'recommendation_en': row.recommendation_en,
                'example_phrase': example_phrase,
                'total_count': row.total_count or 0,
                'percentage_of_all': float(row.percentage_of_all or 0),
                'avg_handling_score': float(row.avg_handling_score or 0),
                'success_rate': float(row.success_rate or 0),
                'avg_duration_sec': float(row.avg_duration_sec or 0),
                'repeat_rate': 0
            }
            categories.append(cat_dict)

        # Phase 1 fallback: if no real categories, group by objection_group
        if not categories and total_objections > 0:
            grp_conds = [
                ObjectionInstance.user_id == user['id'],
                ObjectionInstance.category_id.is_(None),
                ObjectionInstance.objection_group.isnot(None),
            ]
            if date_filter:
                grp_conds.append(Call.call_created_at >= date_filter)

            grp_result = await session.execute(
                select(
                    ObjectionInstance.objection_group,
                    func.count(ObjectionInstance.id).label('cnt'),
                    func.round(cast(func.count(ObjectionInstance.id) * 100.0 / func.nullif(literal(total_objections), 0), Numeric), 1).label('pct'),
                    func.round(cast(func.avg(ObjectionInstance.handling_score), Numeric), 1).label('avg_hs'),
                    func.round(cast(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)), Numeric), 1).label('sr'),
                    func.round(cast(func.avg(func.coalesce(ObjectionInstance.duration_sec, 0)), Numeric), 1).label('dur'),
                )
                .select_from(ObjectionInstance)
                .join(Call, Call.id == ObjectionInstance.call_id)
                .where(*grp_conds)
                .group_by(ObjectionInstance.objection_group)
                .order_by(func.count(ObjectionInstance.id).desc())
            )
            VCOLORS = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#06b6d4", "#ec4899", "#10b981", "#6366f1"]
            for i, g in enumerate(grp_result.all()):
                if not g.objection_group:
                    continue
                categories.append({
                    'category_id': -(i + 1),
                    'category_name': g.objection_group,
                    'category_name_uz': g.objection_group,
                    'category_name_ru': g.objection_group,
                    'category_name_en': g.objection_group,
                    'color': VCOLORS[i % len(VCOLORS)],
                    'icon': 'solar:chat-round-warning-outline',
                    'example_phrase': None,
                    'description': None, 'description_uz': None, 'description_ru': None, 'description_en': None,
                    'recommendation': None, 'recommendation_uz': None, 'recommendation_ru': None, 'recommendation_en': None,
                    'total_count': g.cnt or 0,
                    'percentage_of_all': float(g.pct or 0),
                    'avg_handling_score': float(g.avg_hs or 0),
                    'success_rate': float(g.sr or 0),
                    'avg_duration_sec': float(g.dur or 0),
                    'repeat_rate': 0,
                })

        # Apply number filters (min-max) from column_filters
        if column_filters:
            try:
                filters = json.loads(column_filters)
                filtered_categories = []
                for cat in categories:
                    include = True
                    for col_key, filter_val in filters.items():
                        if not filter_val:
                            continue
                        min_val = filter_val.get('min')
                        max_val = filter_val.get('max')
                        cat_val = cat.get(col_key)

                        if cat_val is not None:
                            if min_val is not None and min_val != '':
                                if float(cat_val) < float(min_val):
                                    include = False
                                    break
                            if max_val is not None and max_val != '':
                                if float(cat_val) > float(max_val):
                                    include = False
                                    break

                    if include:
                        filtered_categories.append(cat)
                categories = filtered_categories
            except Exception as e:
                print(f"Error parsing column_filters: {e}")

        # Convert to response model
        categories = [CategoryMatrixRow(**cat) for cat in categories]

        return CategoryMatrixResponse(
            categories=categories,
            total_objections=total_objections,
            total_calls_with_objections=total_calls,
            avg_objections_per_call=round(total_objections / total_calls, 2) if total_calls > 0 else 0
        )


@router.get("/by-operator", response_model=OperatorPerformanceResponse)
async def get_objections_by_operator(
    time_range: str = Query("all", description="Time range: today, week, month, year, all"),
    category: Optional[str] = Query(None, description="Filter by single category name (deprecated)"),
    categories: Optional[str] = Query(None, description="Filter by multiple categories (comma-separated)"),
    column_filters: Optional[str] = Query(None, description="JSON string with column filters: {column: {min, max}}"),
    user: dict = Depends(get_current_user),
    lang: str = Query("uz", description="Language for category names: uz, ru, en")
):
    """Get objection handling performance by operator"""
    async with get_async_db() as session:
        # Build conditions
        conditions = [ObjectionInstance.user_id == user['id']]

        date_filter = get_date_filter(time_range)
        if date_filter:
            conditions.append(Call.call_created_at >= date_filter)

        # Support multiple categories (comma-separated) or single category
        if categories:
            cats = [cat.strip().upper() for cat in categories.split(',') if cat.strip()]
            if cats:
                # Get category IDs for the given names
                cat_subq = select(ObjectionCategory.id).where(
                    ObjectionCategory.user_id == user['id'],
                    func.upper(ObjectionCategory.name).in_(cats)
                )
                conditions.append(ObjectionInstance.category_id.in_(cat_subq))
        elif category:
            cat_subq = select(ObjectionCategory.id).where(
                ObjectionCategory.user_id == user['id'],
                func.upper(ObjectionCategory.name) == func.upper(category)
            )
            conditions.append(ObjectionInstance.category_id.in_(cat_subq))

        # Language field mapping
        lang_field_map = {
            "uz": ObjectionCategory.name_uz,
            "ru": ObjectionCategory.name_ru,
            "en": ObjectionCategory.name_en
        }
        lang_field = lang_field_map.get(lang, ObjectionCategory.name_uz)

        # Get operator-category breakdown
        result = await session.execute(
            select(
                ObjectionInstance.operator_name,
                ObjectionInstance.operator_id,
                ObjectionCategory.name.label('category_name'),
                func.coalesce(lang_field, ObjectionCategory.name).label('category_name_localized'),
                ObjectionCategory.color,
                func.count(ObjectionInstance.id).label('objection_count'),
                func.round(cast(func.avg(ObjectionInstance.handling_score), Numeric), 1).label('avg_handling_score'),
                func.round(cast(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)), Numeric), 1).label('success_rate'),
                func.round(cast(func.avg(case((ObjectionInstance.was_ignored == True, 100.0), else_=0)), Numeric), 1).label('ignored_rate'),
                func.round(cast(func.avg(ObjectionInstance.clarifying_questions), Numeric), 1).label('avg_clarifying_questions')
            )
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .outerjoin(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
            .where(*conditions)
            .group_by(
                ObjectionInstance.operator_name,
                ObjectionInstance.operator_id,
                ObjectionCategory.id,
                ObjectionCategory.name,
                ObjectionCategory.color,
                lang_field
            )
            .order_by(ObjectionInstance.operator_name, func.count(ObjectionInstance.id).desc())
        )
        rows = result.all()

        # Get operator's total calls
        result = await session.execute(
            select(
                ObjectionInstance.operator_name,
                func.count(distinct(ObjectionInstance.call_id)).label('total_calls')
            )
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(*conditions)
            .group_by(ObjectionInstance.operator_name)
        )
        operator_calls = {row.operator_name: row.total_calls for row in result.all()}

        data = []
        operators = set()
        categories_set = set()

        for row in rows:
            operators.add(row.operator_name)
            if row.category_name:
                categories_set.add(row.category_name)

            # Calculate percentage of calls
            total_calls = operator_calls.get(row.operator_name, 1)
            percentage_of_calls = round(row.objection_count * 100.0 / total_calls, 1) if total_calls > 0 else 0

            data.append({
                'operator_name': row.operator_name,
                'operator_id': row.operator_id,
                'category_name': row.category_name or "Unknown",
                'category_name_localized': row.category_name_localized,
                'color': row.color or "#6366f1",
                'objection_count': row.objection_count,
                'percentage_of_calls': percentage_of_calls,
                'avg_handling_score': float(row.avg_handling_score or 0),
                'success_rate': float(row.success_rate or 0),
                'ignored_rate': float(row.ignored_rate or 0),
                'avg_clarifying_questions': float(row.avg_clarifying_questions or 0)
            })

        # Apply number filters (min-max) from column_filters
        if column_filters:
            try:
                filters = json.loads(column_filters)
                filtered_data = []
                for item in data:
                    include = True
                    for col_key, filter_val in filters.items():
                        if not filter_val:
                            continue
                        min_val = filter_val.get('min')
                        max_val = filter_val.get('max')
                        item_val = item.get(col_key)

                        if item_val is not None:
                            if min_val is not None and min_val != '':
                                if float(item_val) < float(min_val):
                                    include = False
                                    break
                            if max_val is not None and max_val != '':
                                if float(item_val) > float(max_val):
                                    include = False
                                    break

                    if include:
                        filtered_data.append(item)
                data = filtered_data
            except Exception as e:
                print(f"Error parsing column_filters: {e}")

        # Get ALL categories for filter options
        result = await session.execute(
            select(distinct(ObjectionCategory.name))
            .select_from(ObjectionCategory)
            .join(ObjectionInstance, and_(
                ObjectionInstance.category_id == ObjectionCategory.id,
                ObjectionInstance.user_id == ObjectionCategory.user_id
            ))
            .where(ObjectionCategory.user_id == user['id'])
            .order_by(ObjectionCategory.name)
        )
        all_categories = [row[0] for row in result.all()]

        # Convert to response model
        data = [OperatorPerformanceRow(**item) for item in data]

        return OperatorPerformanceResponse(
            data=data,
            operators=sorted(list(operators)),
            categories=all_categories
        )


@router.get("/instances", response_model=ObjectionListResponse)
async def get_objection_instances(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    time_range: str = Query("all"),
    operator_name: Optional[str] = None,
    category: Optional[str] = None,
    call_id: Optional[int] = None,
    user: dict = Depends(get_current_user)
):
    """Get paginated list of objection instances"""
    async with get_async_db() as session:
        # Build conditions
        conditions = [ObjectionInstance.user_id == user['id']]

        date_filter = get_date_filter(time_range)
        if date_filter:
            conditions.append(Call.call_created_at >= date_filter)

        if operator_name:
            conditions.append(ObjectionInstance.operator_name == operator_name)

        if category:
            conditions.append(ObjectionInstance.objection_group == category)

        if call_id:
            conditions.append(ObjectionInstance.call_id == call_id)

        # Get total count
        result = await session.execute(
            select(func.count())
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(*conditions)
        )
        total = result.scalar() or 0

        # Get paginated data
        offset = (page - 1) * limit
        result = await session.execute(
            select(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(*conditions)
            .order_by(Call.call_created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = result.scalars().all()

        data = []
        for oi in rows:
            data.append(ObjectionInstanceResponse(
                id=oi.id,
                call_id=oi.call_id,
                category_id=oi.category_id,
                operator_id=oi.operator_id,
                operator_name=oi.operator_name,
                objection_text=oi.objection_text or "",
                objection_group=oi.objection_group,
                start_time_sec=oi.start_time_sec,
                end_time_sec=oi.end_time_sec,
                duration_sec=oi.duration_sec,
                was_handled=oi.was_handled if oi.was_handled is not None else False,
                handling_score=oi.handling_score or 0,
                was_resolved=oi.was_resolved if oi.was_resolved is not None else False,
                clarifying_questions=oi.clarifying_questions or 0,
                was_ignored=oi.was_ignored if oi.was_ignored is not None else False,
                analyzed_at=oi.analyzed_at.isoformat() if oi.analyzed_at else None
            ))

        return ObjectionListResponse(
            data=data,
            total=total,
            page=page,
            limit=limit
        )


@router.get("/operators")
async def get_operators_list(
    user: dict = Depends(get_current_user)
):
    """Get list of operators with objection data"""
    async with get_async_db() as session:
        result = await session.execute(
            select(
                ObjectionInstance.operator_name,
                ObjectionInstance.operator_id
            )
            .where(
                ObjectionInstance.user_id == user['id'],
                ObjectionInstance.operator_name != None
            )
            .distinct()
            .order_by(ObjectionInstance.operator_name)
        )

        operators = [{"name": row.operator_name, "id": row.operator_id} for row in result.all()]
        return operators


@router.get("/stats")
async def get_objection_stats(
    time_range: str = Query("all"),
    user: dict = Depends(get_current_user)
):
    """Get overall objection statistics"""
    async with get_async_db() as session:
        # Build conditions
        conditions = [ObjectionInstance.user_id == user['id']]

        date_filter = get_date_filter(time_range)
        if date_filter:
            conditions.append(Call.call_created_at >= date_filter)

        result = await session.execute(
            select(
                func.count().label('total_objections'),
                func.count(distinct(ObjectionInstance.call_id)).label('calls_with_objections'),
                func.count(distinct(ObjectionInstance.operator_name)).label('operators_count'),
                func.round(cast(func.avg(ObjectionInstance.handling_score), Numeric), 1).label('avg_handling_score'),
                func.round(cast(func.avg(case((ObjectionInstance.was_resolved == True, 100.0), else_=0)), Numeric), 1).label('overall_success_rate'),
                func.round(cast(func.avg(case((ObjectionInstance.was_ignored == True, 100.0), else_=0)), Numeric), 1).label('overall_ignored_rate')
            )
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(*conditions)
        )
        row = result.one()

        return {
            'total_objections': row.total_objections or 0,
            'calls_with_objections': row.calls_with_objections or 0,
            'operators_count': row.operators_count or 0,
            'avg_handling_score': float(row.avg_handling_score or 0),
            'overall_success_rate': float(row.overall_success_rate or 0),
            'overall_ignored_rate': float(row.overall_ignored_rate or 0)
        }


@router.post("/discover-categories")
async def discover_categories(user: dict = Depends(get_current_user)):
    """Manually trigger Phase 2 category discovery"""
    user_id = user['id']
    from backend.objection_analyzer import get_objection_analyzer
    analyzer = get_objection_analyzer()
    analyzer._discovery_in_progress.pop(user_id, None)  # Clear lock
    cats = await analyzer.discover_categories(user_id)
    return {"categories": len(cats), "data": cats}
