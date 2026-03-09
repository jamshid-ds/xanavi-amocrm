#!/usr/bin/env python3
"""
Billing & Usage Routes - SQLAlchemy version
- Usage overview (monthly totals)
- Usage by feature (transcription, quality, objections)
- Usage by operator
- Invoices list
- Cost forecast
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import calendar

from sqlalchemy import select, func, and_, case, text, cast, Date
from sqlalchemy.ext.asyncio import AsyncSession

from backend.dependencies import get_current_user
from backend.db.session import get_async_db
from backend.db.models import Call, UsageLog, Invoice as InvoiceModel, AnalysisRule
from backend.db.base import USE_POSTGRES

router = APIRouter(prefix="/api/billing", tags=["Billing"])


# ============================================================================
# Pricing Constants
# ============================================================================

PRICING = {
    "transcription": 0.02,       # $0.02 per minute
    "quality_assessment": 0.03,  # $0.03 per call
    "objection_analysis": 0.05,  # $0.05 per call
}

UZS_RATE = 12600  # USD to UZS


# ============================================================================
# Pydantic Schemas
# ============================================================================

class UsageOverview(BaseModel):
    """Monthly usage overview"""
    total_cost_usd: float
    total_cost_uzs: float
    total_minutes: float
    total_calls: int
    avg_cost_per_call: float

    # Trends (vs previous period)
    cost_trend_percent: float = 0
    minutes_trend_percent: float = 0
    calls_trend_percent: float = 0


class FeatureUsage(BaseModel):
    """Usage breakdown by feature"""
    feature: str
    feature_name: str
    calls_count: int
    minutes: float
    cost_usd: float
    cost_percent: float


class OperatorUsage(BaseModel):
    """Usage breakdown by operator"""
    operator_id: Optional[int]
    operator_name: str
    calls_count: int
    minutes: float
    cost_usd: float
    cost_percent: float


class DailyCost(BaseModel):
    """Daily cost for chart"""
    date: str
    base_cost: float
    overage_cost: float
    total_cost: float


class Invoice(BaseModel):
    """Invoice record"""
    id: int
    invoice_number: str
    period_start: str
    period_end: str
    total_calls: int
    total_minutes: float
    total_cost_usd: float
    status: str
    paid_at: Optional[str] = None
    created_at: str


class CostForecast(BaseModel):
    """Cost forecast based on sampling rate"""
    rule_name: str
    sampling_rate: int
    estimated_daily_calls: int
    estimated_monthly_cost: float


# ============================================================================
# Helper Functions
# ============================================================================


def get_month_boundaries(year: int, month: int):
    """Get start and end timestamps for a month"""
    start = datetime(year, month, 1)
    _, last_day = calendar.monthrange(year, month)
    end = datetime(year, month, last_day, 23, 59, 59)
    return int(start.timestamp()), int(end.timestamp())


# ============================================================================
# Endpoints
# ============================================================================

@router.get("/overview", response_model=UsageOverview)
async def get_usage_overview(
    year: int = Query(default=None),
    month: int = Query(default=None, ge=1, le=12),
    user: dict = Depends(get_current_user)
):
    """Get monthly usage overview"""
    user_id = user["id"]

    # Default to current month
    now = datetime.now()
    year = year or now.year
    month = month or now.month

    async with get_async_db() as session:
        # Current period boundaries
        start_ts, end_ts = get_month_boundaries(year, month)
        start_dt = datetime.fromtimestamp(start_ts)
        end_dt = datetime.fromtimestamp(end_ts)

        # Previous period boundaries (for trends)
        prev_month = month - 1 if month > 1 else 12
        prev_year = year if month > 1 else year - 1
        prev_start_ts, prev_end_ts = get_month_boundaries(prev_year, prev_month)
        prev_start_dt = datetime.fromtimestamp(prev_start_ts)
        prev_end_dt = datetime.fromtimestamp(prev_end_ts)

        # Current period stats from usage_logs
        result = await session.execute(
            select(
                func.coalesce(func.sum(UsageLog.cost_usd), 0).label('total_cost'),
                func.coalesce(func.sum(
                    case((UsageLog.action_type == 'transcription', UsageLog.call_duration_minutes), else_=0)
                ), 0).label('total_minutes'),
                func.count(func.distinct(UsageLog.call_id)).label('total_calls')
            )
            .where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= start_dt,
                UsageLog.created_at <= end_dt
            )
        )
        current = result.one()

        # If no usage_logs, fallback to calls table
        if current.total_calls == 0:
            result = await session.execute(
                select(func.count()).select_from(Call)
                .where(
                    Call.user_id == user_id,
                    Call.call_created_at >= start_ts,
                    Call.call_created_at <= end_ts,
                    Call.transcription != None
                )
            )
            total_calls = result.scalar() or 0

            # Estimate cost based on calls
            total_minutes = total_calls * 4
            transcription_cost = total_minutes * PRICING["transcription"]
            quality_cost = total_calls * PRICING["quality_assessment"]
            objection_cost = total_calls * PRICING["objection_analysis"]
            total_cost = transcription_cost + quality_cost + objection_cost
        else:
            total_cost = float(current.total_cost)
            total_minutes = float(current.total_minutes)
            total_calls = current.total_calls

        # Previous period for trends
        result = await session.execute(
            select(
                func.coalesce(func.sum(UsageLog.cost_usd), 0).label('total_cost'),
                func.coalesce(func.sum(
                    case((UsageLog.action_type == 'transcription', UsageLog.call_duration_minutes), else_=0)
                ), 0).label('total_minutes'),
                func.count(func.distinct(UsageLog.call_id)).label('total_calls')
            )
            .where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= prev_start_dt,
                UsageLog.created_at <= prev_end_dt
            )
        )
        prev = result.one()

        # Calculate trends
        def calc_trend(current_val, prev_val):
            if prev_val == 0:
                return 0 if current_val == 0 else 100
            return round((current_val - prev_val) / prev_val * 100, 1)

        # Average cost per call
        avg_cost = total_cost / total_calls if total_calls > 0 else 0

        return UsageOverview(
            total_cost_usd=round(total_cost, 2),
            total_cost_uzs=round(total_cost * UZS_RATE, 0),
            total_minutes=round(total_minutes, 1),
            total_calls=total_calls,
            avg_cost_per_call=round(avg_cost, 2),
            cost_trend_percent=calc_trend(total_cost, float(prev.total_cost)),
            minutes_trend_percent=calc_trend(total_minutes, float(prev.total_minutes)),
            calls_trend_percent=calc_trend(total_calls, prev.total_calls)
        )


@router.get("/by-feature", response_model=List[FeatureUsage])
async def get_usage_by_feature(
    year: int = Query(default=None),
    month: int = Query(default=None, ge=1, le=12),
    user: dict = Depends(get_current_user)
):
    """Get usage breakdown by feature"""
    user_id = user["id"]

    now = datetime.now()
    year = year or now.year
    month = month or now.month

    async with get_async_db() as session:
        start_ts, end_ts = get_month_boundaries(year, month)
        start_dt = datetime.fromtimestamp(start_ts)
        end_dt = datetime.fromtimestamp(end_ts)

        # Get usage by action type
        result = await session.execute(
            select(
                UsageLog.action_type,
                func.count().label('count'),
                func.coalesce(func.sum(UsageLog.call_duration_minutes), 0).label('minutes'),
                func.coalesce(func.sum(UsageLog.cost_usd), 0).label('cost')
            )
            .where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= start_dt,
                UsageLog.created_at <= end_dt
            )
            .group_by(UsageLog.action_type)
        )
        rows = result.all()

        # If no logs, estimate from calls
        if not rows:
            result = await session.execute(
                select(func.count()).select_from(Call)
                .where(
                    Call.user_id == user_id,
                    Call.call_created_at >= start_ts,
                    Call.call_created_at <= end_ts,
                    Call.transcription != None
                )
            )
            total_calls = result.scalar() or 0

            # Estimate: all calls have transcription, 80% have quality, 60% have objections
            avg_minutes = total_calls * 4
            rows = [
                {"action_type": "transcription", "count": total_calls, "minutes": avg_minutes,
                 "cost": avg_minutes * PRICING["transcription"]},
                {"action_type": "quality_assessment", "count": int(total_calls * 0.8), "minutes": 0,
                 "cost": int(total_calls * 0.8) * PRICING["quality_assessment"]},
                {"action_type": "objection_analysis", "count": int(total_calls * 0.6), "minutes": 0,
                 "cost": int(total_calls * 0.6) * PRICING["objection_analysis"]},
            ]

        # Calculate total for percentages
        total_cost = sum(r["cost"] if isinstance(r, dict) else float(r.cost) for r in rows)

        feature_names = {
            "transcription": "Transcription",
            "quality_assessment": "Quality Assessment",
            "objection_analysis": "Objection Analysis"
        }

        features = []
        for row in rows:
            if isinstance(row, dict):
                action_type = row["action_type"]
                count = row["count"]
                minutes = row["minutes"]
                cost = row["cost"]
            else:
                action_type = row.action_type
                count = row.count
                minutes = float(row.minutes)
                cost = float(row.cost)

            features.append(FeatureUsage(
                feature=action_type,
                feature_name=feature_names.get(action_type, action_type),
                calls_count=count,
                minutes=round(minutes, 1),
                cost_usd=round(cost, 2),
                cost_percent=round(cost / total_cost * 100, 1) if total_cost > 0 else 0
            ))

        return features


@router.get("/by-operator", response_model=List[OperatorUsage])
async def get_usage_by_operator(
    year: int = Query(default=None),
    month: int = Query(default=None, ge=1, le=12),
    user: dict = Depends(get_current_user)
):
    """Get usage breakdown by operator"""
    user_id = user["id"]

    now = datetime.now()
    year = year or now.year
    month = month or now.month

    async with get_async_db() as session:
        start_ts, end_ts = get_month_boundaries(year, month)
        start_dt = datetime.fromtimestamp(start_ts)
        end_dt = datetime.fromtimestamp(end_ts)

        # Get usage by operator from usage_logs
        result = await session.execute(
            select(
                UsageLog.operator_id,
                UsageLog.operator_name,
                func.count().label('count'),
                func.coalesce(func.sum(UsageLog.call_duration_minutes), 0).label('minutes'),
                func.coalesce(func.sum(UsageLog.cost_usd), 0).label('cost')
            )
            .where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= start_dt,
                UsageLog.created_at <= end_dt
            )
            .group_by(UsageLog.operator_id, UsageLog.operator_name)
            .order_by(func.sum(UsageLog.cost_usd).desc())
        )
        rows = result.all()

        # If no logs, estimate from calls
        if not rows:
            result = await session.execute(
                select(
                    Call.responsible_user_id.label('operator_id'),
                    Call.operator_name,
                    func.count().label('count')
                )
                .where(
                    Call.user_id == user_id,
                    Call.call_created_at >= start_ts,
                    Call.call_created_at <= end_ts,
                    Call.transcription != None
                )
                .group_by(Call.responsible_user_id, Call.operator_name)
                .order_by(func.count().desc())
            )

            rows = []
            for row in result.all():
                # Estimate cost: 4 min avg, all analysis types
                minutes = row.count * 4
                cost = (minutes * PRICING["transcription"] +
                        row.count * PRICING["quality_assessment"] +
                        row.count * PRICING["objection_analysis"])
                rows.append({
                    "operator_id": row.operator_id,
                    "operator_name": row.operator_name or "Unknown",
                    "count": row.count,
                    "minutes": minutes,
                    "cost": cost
                })

        # Calculate total for percentages
        total_cost = sum(r["cost"] if isinstance(r, dict) else float(r.cost) for r in rows)

        operators = []
        for row in rows:
            if isinstance(row, dict):
                operator_id = row["operator_id"]
                operator_name = row["operator_name"]
                count = row["count"]
                minutes = row["minutes"]
                cost = row["cost"]
            else:
                operator_id = row.operator_id
                operator_name = row.operator_name or "Unknown"
                count = row.count
                minutes = float(row.minutes)
                cost = float(row.cost)

            operators.append(OperatorUsage(
                operator_id=operator_id,
                operator_name=operator_name,
                calls_count=count,
                minutes=round(minutes, 1),
                cost_usd=round(cost, 2),
                cost_percent=round(cost / total_cost * 100, 1) if total_cost > 0 else 0
            ))

        return operators


@router.get("/daily-costs", response_model=List[DailyCost])
async def get_daily_costs(
    year: int = Query(default=None),
    month: int = Query(default=None, ge=1, le=12),
    user: dict = Depends(get_current_user)
):
    """Get daily cost breakdown for chart"""
    user_id = user["id"]

    now = datetime.now()
    year = year or now.year
    month = month or now.month

    async with get_async_db() as session:
        start_ts, end_ts = get_month_boundaries(year, month)
        start_dt = datetime.fromtimestamp(start_ts)
        end_dt = datetime.fromtimestamp(end_ts)

        # Get daily costs from usage_logs
        # Use cast to Date for cross-database compatibility
        result = await session.execute(
            select(
                cast(UsageLog.created_at, Date).label('date'),
                func.coalesce(func.sum(UsageLog.cost_usd), 0).label('total_cost')
            )
            .where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= start_dt,
                UsageLog.created_at <= end_dt
            )
            .group_by(cast(UsageLog.created_at, Date))
            .order_by(cast(UsageLog.created_at, Date))
        )

        results = {str(row.date): float(row.total_cost) for row in result.all()}

        # If no logs, estimate from calls
        if not results:
            # For calls, we need to convert Unix timestamp to date
            if USE_POSTGRES:
                # PostgreSQL: to_timestamp + date casting
                date_expr = func.date(func.to_timestamp(Call.call_created_at))
            else:
                # SQLite: date with 'unixepoch'
                date_expr = func.date(Call.call_created_at, 'unixepoch')

            result = await session.execute(
                select(
                    date_expr.label('date'),
                    func.count().label('count')
                )
                .where(
                    Call.user_id == user_id,
                    Call.call_created_at >= start_ts,
                    Call.call_created_at <= end_ts,
                    Call.transcription != None
                )
                .group_by(date_expr)
                .order_by(date_expr)
            )

            for row in result.all():
                count = row.count
                # Estimate cost
                cost = (count * 4 * PRICING["transcription"] +
                        count * PRICING["quality_assessment"] +
                        count * PRICING["objection_analysis"])
                results[str(row.date)] = cost

        # Build full month array
        _, last_day = calendar.monthrange(year, month)
        daily_costs = []

        for day in range(1, last_day + 1):
            date_str = f"{year}-{month:02d}-{day:02d}"
            cost = results.get(date_str, 0)
            daily_costs.append(DailyCost(
                date=date_str,
                base_cost=round(cost, 2),
                overage_cost=0,  # No overage tracking yet
                total_cost=round(cost, 2)
            ))

        return daily_costs


@router.get("/invoices", response_model=List[Invoice])
async def get_invoices(
    limit: int = Query(default=12, ge=1, le=100),
    user: dict = Depends(get_current_user)
):
    """Get invoice history"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InvoiceModel)
            .where(InvoiceModel.user_id == user_id)
            .order_by(InvoiceModel.period_start.desc())
            .limit(limit)
        )
        invoice_rows = result.scalars().all()

        invoices = []
        for inv in invoice_rows:
            invoices.append(Invoice(
                id=inv.id,
                invoice_number=inv.invoice_number,
                period_start=str(inv.period_start),
                period_end=str(inv.period_end),
                total_calls=inv.total_calls,
                total_minutes=inv.total_minutes,
                total_cost_usd=inv.total_cost_usd,
                status=inv.status,
                paid_at=inv.paid_at.isoformat() if inv.paid_at else None,
                created_at=inv.created_at.isoformat() if inv.created_at else datetime.now().isoformat()
            ))

        # If no invoices, generate sample based on usage
        if not invoices:
            # Generate last 3 months of mock invoices
            now = datetime.now()
            for i in range(3):
                month = now.month - i
                year = now.year
                if month <= 0:
                    month += 12
                    year -= 1

                _, last_day = calendar.monthrange(year, month)

                invoices.append(Invoice(
                    id=i + 1,
                    invoice_number=f"INV-{year}-{month:02d}",
                    period_start=f"{year}-{month:02d}-01",
                    period_end=f"{year}-{month:02d}-{last_day:02d}",
                    total_calls=0,
                    total_minutes=0,
                    total_cost_usd=0,
                    status="paid" if i > 0 else "pending",
                    paid_at=now.isoformat() if i > 0 else None,
                    created_at=now.isoformat()
                ))

        return invoices


@router.get("/forecast", response_model=List[CostForecast])
async def get_cost_forecast(
    sampling_rate: int = Query(default=100, ge=0, le=100),
    user: dict = Depends(get_current_user)
):
    """Get cost forecast based on rules and sampling rate"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Get active rules
        result = await session.execute(
            select(AnalysisRule)
            .where(AnalysisRule.user_id == user_id, AnalysisRule.is_active == True)
            .order_by(AnalysisRule.priority.desc())
        )
        rules = result.scalars().all()

        forecasts = []
        week_ago = int((datetime.now() - timedelta(days=7)).timestamp())

        for rule in rules:
            # Build dynamic query for calls matching this rule
            conditions = [
                Call.user_id == user_id,
                Call.call_created_at >= week_ago
            ]

            if rule.source_type:
                conditions.append(Call.source_type == rule.source_type)

            if rule.call_direction:
                conditions.append(Call.call_direction == rule.call_direction)

            result = await session.execute(
                select(func.count()).select_from(Call).where(*conditions)
            )
            weekly_calls = result.scalar() or 0
            daily_calls = round(weekly_calls / 7)

            # Apply sampling rate (use provided or rule's rate)
            rate = sampling_rate if sampling_rate < 100 else rule.sampling_rate
            analyzed_daily = round(daily_calls * rate / 100)

            # Calculate monthly cost
            avg_minutes = 4  # Average call duration
            monthly_calls = analyzed_daily * 30

            transcription_cost = monthly_calls * avg_minutes * PRICING["transcription"] if rule.enable_transcription else 0
            quality_cost = monthly_calls * PRICING["quality_assessment"] if rule.enable_quality_assessment else 0
            objection_cost = monthly_calls * PRICING["objection_analysis"] if rule.enable_objection_analysis else 0

            monthly_cost = transcription_cost + quality_cost + objection_cost

            forecasts.append(CostForecast(
                rule_name=rule.name,
                sampling_rate=rate,
                estimated_daily_calls=analyzed_daily,
                estimated_monthly_cost=round(monthly_cost, 2)
            ))

        # If no rules, estimate based on all calls
        if not forecasts:
            result = await session.execute(
                select(func.count()).select_from(Call)
                .where(Call.user_id == user_id, Call.call_created_at >= week_ago)
            )
            weekly_calls = result.scalar() or 0
            daily_calls = round(weekly_calls / 7)
            analyzed_daily = round(daily_calls * sampling_rate / 100)
            monthly_calls = analyzed_daily * 30

            monthly_cost = (
                monthly_calls * 4 * PRICING["transcription"] +
                monthly_calls * PRICING["quality_assessment"] +
                monthly_calls * PRICING["objection_analysis"]
            )

            forecasts.append(CostForecast(
                rule_name="All Calls",
                sampling_rate=sampling_rate,
                estimated_daily_calls=analyzed_daily,
                estimated_monthly_cost=round(monthly_cost, 2)
            ))

        return forecasts


@router.get("/pricing")
async def get_pricing():
    """Get current pricing information"""
    return {
        "transcription": {
            "unit": "minute",
            "price_usd": PRICING["transcription"],
            "price_uzs": round(PRICING["transcription"] * UZS_RATE, 0)
        },
        "quality_assessment": {
            "unit": "call",
            "price_usd": PRICING["quality_assessment"],
            "price_uzs": round(PRICING["quality_assessment"] * UZS_RATE, 0)
        },
        "objection_analysis": {
            "unit": "call",
            "price_usd": PRICING["objection_analysis"],
            "price_uzs": round(PRICING["objection_analysis"] * UZS_RATE, 0)
        },
        "uzs_rate": UZS_RATE
    }
