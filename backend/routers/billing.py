#!/usr/bin/env python3
"""
Billing & Usage Routes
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
import sqlite3
import json
import calendar

from backend.dependencies import get_current_user
from backend.database import DB_PATH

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

def row_to_dict(row) -> dict:
    """Convert sqlite3.Row to dict"""
    if row is None:
        return None
    return dict(row)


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

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Current period boundaries
        start_ts, end_ts = get_month_boundaries(year, month)

        # Previous period boundaries (for trends)
        prev_month = month - 1 if month > 1 else 12
        prev_year = year if month > 1 else year - 1
        prev_start_ts, prev_end_ts = get_month_boundaries(prev_year, prev_month)

        # Current period stats from usage_logs
        cursor.execute("""
            SELECT
                COALESCE(SUM(cost_usd), 0) as total_cost,
                COALESCE(SUM(CASE WHEN action_type = 'transcription' THEN call_duration_minutes ELSE 0 END), 0) as total_minutes,
                COUNT(DISTINCT call_id) as total_calls
            FROM usage_logs
            WHERE user_id = ?
            AND created_at >= datetime(?, 'unixepoch')
            AND created_at <= datetime(?, 'unixepoch')
        """, (user_id, start_ts, end_ts))

        current = cursor.fetchone()

        # If no usage_logs, fallback to calls table
        if current["total_calls"] == 0:
            cursor.execute("""
                SELECT COUNT(*) as total_calls
                FROM calls
                WHERE user_id = ?
                AND call_created_at >= ? AND call_created_at <= ?
                AND transcription IS NOT NULL
            """, (user_id, start_ts, end_ts))
            calls_result = cursor.fetchone()
            total_calls = calls_result["total_calls"]

            # Estimate cost based on calls
            # Average 4 minutes per call
            total_minutes = total_calls * 4
            transcription_cost = total_minutes * PRICING["transcription"]
            quality_cost = total_calls * PRICING["quality_assessment"]
            objection_cost = total_calls * PRICING["objection_analysis"]
            total_cost = transcription_cost + quality_cost + objection_cost
        else:
            total_cost = current["total_cost"]
            total_minutes = current["total_minutes"]
            total_calls = current["total_calls"]

        # Previous period for trends
        cursor.execute("""
            SELECT
                COALESCE(SUM(cost_usd), 0) as total_cost,
                COALESCE(SUM(CASE WHEN action_type = 'transcription' THEN call_duration_minutes ELSE 0 END), 0) as total_minutes,
                COUNT(DISTINCT call_id) as total_calls
            FROM usage_logs
            WHERE user_id = ?
            AND created_at >= datetime(?, 'unixepoch')
            AND created_at <= datetime(?, 'unixepoch')
        """, (user_id, prev_start_ts, prev_end_ts))

        prev = cursor.fetchone()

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
            cost_trend_percent=calc_trend(total_cost, prev["total_cost"]),
            minutes_trend_percent=calc_trend(total_minutes, prev["total_minutes"]),
            calls_trend_percent=calc_trend(total_calls, prev["total_calls"])
        )

    finally:
        conn.close()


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

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        start_ts, end_ts = get_month_boundaries(year, month)

        # Get usage by action type
        cursor.execute("""
            SELECT
                action_type,
                COUNT(*) as count,
                COALESCE(SUM(call_duration_minutes), 0) as minutes,
                COALESCE(SUM(cost_usd), 0) as cost
            FROM usage_logs
            WHERE user_id = ?
            AND created_at >= datetime(?, 'unixepoch')
            AND created_at <= datetime(?, 'unixepoch')
            GROUP BY action_type
        """, (user_id, start_ts, end_ts))

        results = cursor.fetchall()

        # If no logs, estimate from calls
        if not results:
            cursor.execute("""
                SELECT COUNT(*) as total_calls
                FROM calls
                WHERE user_id = ?
                AND call_created_at >= ? AND call_created_at <= ?
                AND transcription IS NOT NULL
            """, (user_id, start_ts, end_ts))
            total_calls = cursor.fetchone()["total_calls"]

            # Estimate: all calls have transcription, 80% have quality, 60% have objections
            avg_minutes = total_calls * 4
            results = [
                {"action_type": "transcription", "count": total_calls, "minutes": avg_minutes,
                 "cost": avg_minutes * PRICING["transcription"]},
                {"action_type": "quality_assessment", "count": int(total_calls * 0.8), "minutes": 0,
                 "cost": int(total_calls * 0.8) * PRICING["quality_assessment"]},
                {"action_type": "objection_analysis", "count": int(total_calls * 0.6), "minutes": 0,
                 "cost": int(total_calls * 0.6) * PRICING["objection_analysis"]},
            ]

        # Calculate total for percentages
        total_cost = sum(r["cost"] if isinstance(r, dict) else r["cost"] for r in results)

        feature_names = {
            "transcription": "Transcription",
            "quality_assessment": "Quality Assessment",
            "objection_analysis": "Objection Analysis"
        }

        features = []
        for row in results:
            r = row if isinstance(row, dict) else row_to_dict(row)
            cost = r["cost"]
            features.append(FeatureUsage(
                feature=r["action_type"],
                feature_name=feature_names.get(r["action_type"], r["action_type"]),
                calls_count=r["count"],
                minutes=round(r["minutes"], 1),
                cost_usd=round(cost, 2),
                cost_percent=round(cost / total_cost * 100, 1) if total_cost > 0 else 0
            ))

        return features

    finally:
        conn.close()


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

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        start_ts, end_ts = get_month_boundaries(year, month)

        # Get usage by operator
        cursor.execute("""
            SELECT
                operator_id,
                operator_name,
                COUNT(*) as count,
                COALESCE(SUM(call_duration_minutes), 0) as minutes,
                COALESCE(SUM(cost_usd), 0) as cost
            FROM usage_logs
            WHERE user_id = ?
            AND created_at >= datetime(?, 'unixepoch')
            AND created_at <= datetime(?, 'unixepoch')
            GROUP BY operator_id, operator_name
            ORDER BY cost DESC
        """, (user_id, start_ts, end_ts))

        results = cursor.fetchall()

        # If no logs, estimate from calls
        if not results:
            cursor.execute("""
                SELECT
                    responsible_user_id as operator_id,
                    operator_name,
                    COUNT(*) as count
                FROM calls
                WHERE user_id = ?
                AND call_created_at >= ? AND call_created_at <= ?
                AND transcription IS NOT NULL
                GROUP BY responsible_user_id, operator_name
                ORDER BY count DESC
            """, (user_id, start_ts, end_ts))

            results = []
            for row in cursor.fetchall():
                r = row_to_dict(row)
                # Estimate cost: 4 min avg, all analysis types
                minutes = r["count"] * 4
                cost = (minutes * PRICING["transcription"] +
                        r["count"] * PRICING["quality_assessment"] +
                        r["count"] * PRICING["objection_analysis"])
                results.append({
                    "operator_id": r["operator_id"],
                    "operator_name": r["operator_name"] or "Unknown",
                    "count": r["count"],
                    "minutes": minutes,
                    "cost": cost
                })

        # Calculate total for percentages
        total_cost = sum(r["cost"] if isinstance(r, dict) else r["cost"] for r in results)

        operators = []
        for row in results:
            r = row if isinstance(row, dict) else row_to_dict(row)
            cost = r["cost"]
            operators.append(OperatorUsage(
                operator_id=r["operator_id"],
                operator_name=r["operator_name"] or "Unknown",
                calls_count=r["count"],
                minutes=round(r["minutes"], 1),
                cost_usd=round(cost, 2),
                cost_percent=round(cost / total_cost * 100, 1) if total_cost > 0 else 0
            ))

        return operators

    finally:
        conn.close()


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

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        start_ts, end_ts = get_month_boundaries(year, month)

        # Get daily costs
        cursor.execute("""
            SELECT
                date(created_at) as date,
                COALESCE(SUM(cost_usd), 0) as total_cost
            FROM usage_logs
            WHERE user_id = ?
            AND created_at >= datetime(?, 'unixepoch')
            AND created_at <= datetime(?, 'unixepoch')
            GROUP BY date(created_at)
            ORDER BY date
        """, (user_id, start_ts, end_ts))

        results = {row["date"]: row["total_cost"] for row in cursor.fetchall()}

        # If no logs, estimate from calls
        if not results:
            cursor.execute("""
                SELECT
                    date(call_created_at, 'unixepoch') as date,
                    COUNT(*) as count
                FROM calls
                WHERE user_id = ?
                AND call_created_at >= ? AND call_created_at <= ?
                AND transcription IS NOT NULL
                GROUP BY date(call_created_at, 'unixepoch')
                ORDER BY date
            """, (user_id, start_ts, end_ts))

            for row in cursor.fetchall():
                count = row["count"]
                # Estimate cost
                cost = (count * 4 * PRICING["transcription"] +
                        count * PRICING["quality_assessment"] +
                        count * PRICING["objection_analysis"])
                results[row["date"]] = cost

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

    finally:
        conn.close()


@router.get("/invoices", response_model=List[Invoice])
async def get_invoices(
    limit: int = Query(default=12, ge=1, le=100),
    user: dict = Depends(get_current_user)
):
    """Get invoice history"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute("""
            SELECT * FROM invoices
            WHERE user_id = ?
            ORDER BY period_start DESC
            LIMIT ?
        """, (user_id, limit))

        invoices = [Invoice(**row_to_dict(row)) for row in cursor.fetchall()]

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

    finally:
        conn.close()


@router.get("/forecast", response_model=List[CostForecast])
async def get_cost_forecast(
    sampling_rate: int = Query(default=100, ge=0, le=100),
    user: dict = Depends(get_current_user)
):
    """Get cost forecast based on rules and sampling rate"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Get active rules
        cursor.execute("""
            SELECT * FROM analysis_rules
            WHERE user_id = ? AND is_active = 1
            ORDER BY priority DESC
        """, (user_id,))

        rules = cursor.fetchall()

        forecasts = []

        for rule in rules:
            rule = row_to_dict(rule)

            # Estimate daily calls matching this rule (last 7 days average)
            week_ago = int((datetime.now() - timedelta(days=7)).timestamp())

            conditions = ["user_id = ?", "call_created_at >= ?"]
            params = [user_id, week_ago]

            if rule["source_type"]:
                conditions.append("source_type = ?")
                params.append(rule["source_type"])

            if rule["call_direction"]:
                conditions.append("call_direction = ?")
                params.append(rule["call_direction"])

            where_clause = " AND ".join(conditions)

            cursor.execute(f"""
                SELECT COUNT(*) as count FROM calls
                WHERE {where_clause}
            """, params)

            weekly_calls = cursor.fetchone()["count"]
            daily_calls = round(weekly_calls / 7)

            # Apply sampling rate (use provided or rule's rate)
            rate = sampling_rate if sampling_rate < 100 else rule["sampling_rate"]
            analyzed_daily = round(daily_calls * rate / 100)

            # Calculate monthly cost
            avg_minutes = 4  # Average call duration
            monthly_calls = analyzed_daily * 30

            transcription_cost = monthly_calls * avg_minutes * PRICING["transcription"] if rule["enable_transcription"] else 0
            quality_cost = monthly_calls * PRICING["quality_assessment"] if rule["enable_quality_assessment"] else 0
            objection_cost = monthly_calls * PRICING["objection_analysis"] if rule["enable_objection_analysis"] else 0

            monthly_cost = transcription_cost + quality_cost + objection_cost

            forecasts.append(CostForecast(
                rule_name=rule["name"],
                sampling_rate=rate,
                estimated_daily_calls=analyzed_daily,
                estimated_monthly_cost=round(monthly_cost, 2)
            ))

        # If no rules, estimate based on all calls
        if not forecasts:
            week_ago = int((datetime.now() - timedelta(days=7)).timestamp())
            cursor.execute("""
                SELECT COUNT(*) as count FROM calls
                WHERE user_id = ? AND call_created_at >= ?
            """, (user_id, week_ago))

            weekly_calls = cursor.fetchone()["count"]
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

    finally:
        conn.close()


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
