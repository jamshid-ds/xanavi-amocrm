"""
Dify AI Integration API Endpoints
These endpoints are designed to be called by Dify AI as tools.
They use API key authentication instead of JWT.
"""

from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, HTTPException, Header, Query
from pydantic import BaseModel
import os

from sqlalchemy import select, func, and_, or_, case, distinct
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.session import get_async_db
from backend.db.models import Call, CallQualityScore, ObjectionInstance, ObjectionCategory

router = APIRouter(prefix="/api/dify", tags=["Dify AI"])

# Simple API key for Dify (you can change this)
DIFY_API_KEY = os.getenv("DIFY_API_KEY", "dify-xanavi-secret-key-2024")


def verify_api_key(api_key: str = Header(..., alias="X-API-Key")):
    """Verify Dify API key"""
    if api_key != DIFY_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")
    return True


# Response models
class StatsResponse(BaseModel):
    total_calls: int
    calls_today: int
    calls_this_week: int
    total_operators: int
    avg_quality_score: float
    calls_with_objections: int
    success_message: str


class OperatorStats(BaseModel):
    operator_id: int
    operator_name: str
    total_calls: int
    avg_quality_score: float
    calls_today: int


class OperatorsResponse(BaseModel):
    operators: list[OperatorStats]
    total_operators: int
    best_operator: Optional[str]
    success_message: str


class CallSummary(BaseModel):
    call_id: int
    operator_name: str
    phone_number: str
    created_at: str
    quality_score: Optional[int]
    has_objections: bool


class RecentCallsResponse(BaseModel):
    calls: list[CallSummary]
    total_count: int
    success_message: str


class QualityStatsResponse(BaseModel):
    avg_total_score: float
    avg_opening: float
    avg_discovery: float
    avg_presentation: float
    avg_objection: float
    avg_closing: float
    assessed_calls: int
    success_message: str


class ObjectionStatsResponse(BaseModel):
    total_objections: int
    calls_with_objections: int
    success_rate: float
    top_categories: list[dict]
    success_message: str


# ============== ENDPOINTS ==============

@router.get("/stats", response_model=StatsResponse)
async def get_general_stats(
    user_id: int = Query(default=8, description="User ID"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get general statistics about calls and operators.
    Use this to answer questions like:
    - "Bugungi statistika qanday?"
    - "Jami qancha qo'ng'iroq bor?"
    - "Operatorlar soni qancha?"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        # Calculate timestamps
        now = datetime.now()
        today_start = int(datetime(now.year, now.month, now.day).timestamp())
        week_start = int((now - timedelta(days=7)).timestamp())

        # Total calls
        result = await session.execute(
            select(func.count()).select_from(Call).where(Call.user_id == user_id)
        )
        total_calls = result.scalar() or 0

        # Calls today
        result = await session.execute(
            select(func.count()).select_from(Call)
            .where(Call.user_id == user_id, Call.call_created_at >= today_start)
        )
        calls_today = result.scalar() or 0

        # Calls this week
        result = await session.execute(
            select(func.count()).select_from(Call)
            .where(Call.user_id == user_id, Call.call_created_at >= week_start)
        )
        calls_this_week = result.scalar() or 0

        # Total operators
        result = await session.execute(
            select(func.count(distinct(Call.responsible_user_id)))
            .where(Call.user_id == user_id, Call.responsible_user_id != None)
        )
        total_operators = result.scalar() or 0

        # Average quality score
        result = await session.execute(
            select(func.avg(CallQualityScore.total_score))
            .select_from(CallQualityScore)
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(Call.user_id == user_id, CallQualityScore.total_score != None)
        )
        avg_quality = result.scalar() or 0

        # Calls with objections
        result = await session.execute(
            select(func.count(distinct(ObjectionInstance.call_id)))
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(Call.user_id == user_id)
        )
        calls_with_objections = result.scalar() or 0

        return StatsResponse(
            total_calls=total_calls,
            calls_today=calls_today,
            calls_this_week=calls_this_week,
            total_operators=total_operators,
            avg_quality_score=round(float(avg_quality), 1),
            calls_with_objections=calls_with_objections,
            success_message=f"Statistika: Bugun {calls_today} ta qo'ng'iroq, jami {total_calls} ta, {total_operators} ta operator."
        )


@router.get("/operators", response_model=OperatorsResponse)
async def get_operators_stats(
    user_id: int = Query(default=8, description="User ID"),
    limit: int = Query(default=10, description="Number of operators to return"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get operator statistics and rankings.
    Use this to answer questions like:
    - "Eng yaxshi operator kim?"
    - "Operatorlar statistikasi"
    - "Kim ko'p qo'ng'iroq qilgan?"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        today_start = int(datetime.now().replace(hour=0, minute=0, second=0).timestamp())

        result = await session.execute(
            select(
                Call.responsible_user_id.label('operator_id'),
                Call.operator_name,
                func.count().label('total_calls'),
                func.avg(CallQualityScore.total_score).label('avg_score'),
                func.sum(case((Call.call_created_at >= today_start, 1), else_=0)).label('calls_today')
            )
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(Call.user_id == user_id, Call.responsible_user_id != None)
            .group_by(Call.responsible_user_id, Call.operator_name)
            .order_by(func.avg(CallQualityScore.total_score).desc().nulls_last())
            .limit(limit)
        )
        rows = result.all()

        operators = []
        best_operator = None

        for i, row in enumerate(rows):
            op = OperatorStats(
                operator_id=row.operator_id,
                operator_name=row.operator_name or f"Operator #{row.operator_id}",
                total_calls=row.total_calls,
                avg_quality_score=round(float(row.avg_score or 0), 1),
                calls_today=row.calls_today or 0
            )
            operators.append(op)
            if i == 0 and row.avg_score:
                best_operator = op.operator_name

        return OperatorsResponse(
            operators=operators,
            total_operators=len(operators),
            best_operator=best_operator,
            success_message=f"Eng yaxshi operator: {best_operator} ({operators[0].avg_quality_score} ball)" if best_operator else "Operatorlar ma'lumoti topildi."
        )


@router.get("/calls/recent", response_model=RecentCallsResponse)
async def get_recent_calls(
    user_id: int = Query(default=8, description="User ID"),
    limit: int = Query(default=10, description="Number of calls to return"),
    operator_name: Optional[str] = Query(default=None, description="Filter by operator name"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get recent calls with summary info.
    Use this to answer questions like:
    - "Oxirgi qo'ng'iroqlar"
    - "Bugungi qo'ng'iroqlar ro'yxati"
    - "[Operator] ning qo'ng'iroqlari"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        # Build conditions
        conditions = [Call.user_id == user_id]
        if operator_name:
            conditions.append(Call.operator_name.ilike(f"%{operator_name}%"))

        # Subquery for objections count
        objection_subq = (
            select(func.count())
            .select_from(ObjectionInstance)
            .where(ObjectionInstance.call_id == Call.id)
            .correlate(Call)
            .scalar_subquery()
        )

        result = await session.execute(
            select(
                Call.id,
                Call.operator_name,
                Call.phone_number,
                Call.call_created_at,
                CallQualityScore.total_score,
                (objection_subq > 0).label('has_objections')
            )
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(*conditions)
            .order_by(Call.call_created_at.desc())
            .limit(limit)
        )
        rows = result.all()

        # Get total count
        result = await session.execute(
            select(func.count()).select_from(Call).where(Call.user_id == user_id)
        )
        total = result.scalar() or 0

        calls = []
        for row in rows:
            calls.append(CallSummary(
                call_id=row.id,
                operator_name=row.operator_name or "Noma'lum",
                phone_number=row.phone_number or "Noma'lum",
                created_at=datetime.fromtimestamp(row.call_created_at).strftime("%Y-%m-%d %H:%M") if row.call_created_at else "Noma'lum",
                quality_score=row.total_score,
                has_objections=bool(row.has_objections)
            ))

        return RecentCallsResponse(
            calls=calls,
            total_count=total,
            success_message=f"Oxirgi {len(calls)} ta qo'ng'iroq ko'rsatildi. Jami {total} ta qo'ng'iroq mavjud."
        )


@router.get("/quality", response_model=QualityStatsResponse)
async def get_quality_stats(
    user_id: int = Query(default=8, description="User ID"),
    days: int = Query(default=30, description="Number of days to analyze"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get call quality assessment statistics.
    Use this to answer questions like:
    - "Qo'ng'iroqlar sifati qanday?"
    - "O'rtacha ball qancha?"
    - "Qaysi bosqichda muammo bor?"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        start_date = int((datetime.now() - timedelta(days=days)).timestamp())

        result = await session.execute(
            select(
                func.avg(CallQualityScore.total_score).label('avg_total'),
                func.avg(CallQualityScore.opening_score).label('avg_opening'),
                func.avg(CallQualityScore.discovery_score).label('avg_discovery'),
                func.avg(CallQualityScore.presentation_score).label('avg_presentation'),
                func.avg(CallQualityScore.objection_score).label('avg_objection'),
                func.avg(CallQualityScore.closing_score).label('avg_closing'),
                func.count().label('count')
            )
            .select_from(CallQualityScore)
            .join(Call, Call.id == CallQualityScore.call_id)
            .where(Call.user_id == user_id, Call.call_created_at >= start_date)
        )
        row = result.one()

        return QualityStatsResponse(
            avg_total_score=round(float(row.avg_total or 0), 1),
            avg_opening=round(float(row.avg_opening or 0), 1),
            avg_discovery=round(float(row.avg_discovery or 0), 1),
            avg_presentation=round(float(row.avg_presentation or 0), 1),
            avg_objection=round(float(row.avg_objection or 0), 1),
            avg_closing=round(float(row.avg_closing or 0), 1),
            assessed_calls=row.count,
            success_message=f"O'rtacha sifat balli: {round(float(row.avg_total or 0), 1)}. {row.count} ta qo'ng'iroq baholangan."
        )


@router.get("/objections", response_model=ObjectionStatsResponse)
async def get_objection_stats(
    user_id: int = Query(default=8, description="User ID"),
    days: int = Query(default=30, description="Number of days to analyze"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get objection handling statistics.
    Use this to answer questions like:
    - "E'tirozlar statistikasi"
    - "Qaysi e'tirozlar ko'p?"
    - "E'tirozlar bilan ishlash qanday?"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        start_date = int((datetime.now() - timedelta(days=days)).timestamp())

        # Total objections
        result = await session.execute(
            select(func.count())
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(Call.user_id == user_id, Call.call_created_at >= start_date)
        )
        total_objections = result.scalar() or 0

        # Calls with objections
        result = await session.execute(
            select(func.count(distinct(ObjectionInstance.call_id)))
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(Call.user_id == user_id, Call.call_created_at >= start_date)
        )
        calls_with_objections = result.scalar() or 0

        # Success rate
        result = await session.execute(
            select(
                func.count(case((ObjectionInstance.was_resolved == True, 1))).label('resolved'),
                func.count().label('total')
            )
            .select_from(ObjectionInstance)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(Call.user_id == user_id, Call.call_created_at >= start_date)
        )
        row = result.one()
        success_rate = (row.resolved / row.total * 100) if row.total > 0 else 0

        # Top categories
        result = await session.execute(
            select(
                ObjectionCategory.name.label('category'),
                func.count().label('count')
            )
            .select_from(ObjectionInstance)
            .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
            .join(Call, Call.id == ObjectionInstance.call_id)
            .where(Call.user_id == user_id, Call.call_created_at >= start_date)
            .group_by(ObjectionCategory.id, ObjectionCategory.name)
            .order_by(func.count().desc())
            .limit(5)
        )
        top_categories = [{"category": r.category, "count": r.count} for r in result.all()]

        return ObjectionStatsResponse(
            total_objections=total_objections,
            calls_with_objections=calls_with_objections,
            success_rate=round(success_rate, 1),
            top_categories=top_categories,
            success_message=f"Jami {total_objections} ta e'tiroz, {round(success_rate, 1)}% hal qilindi."
        )


@router.get("/search")
async def search_data(
    query: str = Query(..., description="Search query"),
    user_id: int = Query(default=8, description="User ID"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Search for operators or phone numbers.
    Use this to answer questions like:
    - "[Operator ismi] haqida ma'lumot"
    - "[Telefon raqami] qo'ng'irog'i"
    """
    verify_api_key(api_key)

    async with get_async_db() as session:
        results = {
            "operators": [],
            "calls": []
        }

        # Search operators
        result = await session.execute(
            select(
                Call.operator_name,
                func.count().label('call_count'),
                func.avg(CallQualityScore.total_score).label('avg_score')
            )
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(Call.user_id == user_id, Call.operator_name.ilike(f"%{query}%"))
            .group_by(Call.operator_name)
            .limit(5)
        )

        for row in result.all():
            results["operators"].append({
                "name": row.operator_name,
                "calls": row.call_count,
                "avg_score": round(float(row.avg_score or 0), 1)
            })

        # Search by phone
        result = await session.execute(
            select(
                Call.id,
                Call.phone_number,
                Call.operator_name,
                Call.call_created_at,
                CallQualityScore.total_score
            )
            .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
            .where(Call.user_id == user_id, Call.phone_number.ilike(f"%{query}%"))
            .order_by(Call.call_created_at.desc())
            .limit(5)
        )

        for row in result.all():
            results["calls"].append({
                "id": row.id,
                "phone": row.phone_number,
                "operator": row.operator_name,
                "date": datetime.fromtimestamp(row.call_created_at).strftime("%Y-%m-%d %H:%M") if row.call_created_at else None,
                "score": row.total_score
            })

        return {
            "query": query,
            "results": results,
            "success_message": f"'{query}' bo'yicha {len(results['operators'])} ta operator va {len(results['calls'])} ta qo'ng'iroq topildi."
        }
