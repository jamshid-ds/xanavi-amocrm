"""
Usage Router - API endpoints for usage statistics and token tracking
"""

from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel

from backend.dependencies import get_current_user
from backend.services.usage_tracker import get_usage_tracker


router = APIRouter(prefix="/api/usage", tags=["Usage & Billing"])


# ============================================
# Response Models
# ============================================

class UsageTotals(BaseModel):
    total_requests: int
    total_input_tokens: int
    total_output_tokens: int
    total_tokens: int
    total_cost: float
    total_duration: float


class UsageByType(BaseModel):
    usage_type: str
    count: int
    tokens: int
    cost: float


class DailyUsage(BaseModel):
    date: str
    requests: int
    tokens: int
    cost: float


class RecentLog(BaseModel):
    id: int
    usage_type: str
    model: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    cost_usd: float
    duration_seconds: float
    created_at: str
    bot_id: Optional[str] = None


class UsageStatsResponse(BaseModel):
    period_days: int
    totals: UsageTotals
    by_type: dict
    by_bot: dict
    daily: List[DailyUsage]
    recent: List[dict]


class BotUsageResponse(BaseModel):
    bot_id: str
    period_days: int
    total_requests: int
    total_tokens: int
    total_cost: float
    by_type: dict


# ============================================
# Endpoints
# ============================================

@router.get("/stats", response_model=UsageStatsResponse)
async def get_usage_stats(
    days: int = Query(30, ge=1, le=365, description="Number of days to look back"),
    user: dict = Depends(get_current_user)
):
    """
    Get usage statistics for the current user

    Returns token usage, costs, and breakdown by type and bot.
    """
    tracker = get_usage_tracker()
    stats = tracker.get_user_stats(user["id"], days)
    return stats


@router.get("/bot/{bot_id}", response_model=BotUsageResponse)
async def get_bot_usage(
    bot_id: str,
    days: int = Query(30, ge=1, le=365),
    user: dict = Depends(get_current_user)
):
    """
    Get usage statistics for a specific bot
    """
    # Verify bot belongs to user
    from backend.database import get_db
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

    tracker = get_usage_tracker()
    stats = tracker.get_bot_stats(bot_id, days)
    return stats


@router.get("/recent")
async def get_recent_usage(
    limit: int = Query(50, ge=1, le=200),
    user: dict = Depends(get_current_user)
):
    """
    Get recent usage logs
    """
    from backend.database import get_db
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT ul.*, b.name as bot_name
            FROM ai_usage_logs ul
            LEFT JOIN bots b ON ul.bot_id = b.id
            WHERE ul.user_id = ?
            ORDER BY ul.created_at DESC
            LIMIT ?
        """, (user["id"], limit))

        logs = []
        for row in cursor.fetchall():
            log = dict(row)
            logs.append(log)

    return {"logs": logs}


@router.get("/today")
async def get_today_usage(user: dict = Depends(get_current_user)):
    """
    Get today's usage summary
    """
    from backend.database import get_db
    today = datetime.now().strftime("%Y-%m-%d")

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT
                COUNT(*) as requests,
                COALESCE(SUM(input_tokens), 0) as input_tokens,
                COALESCE(SUM(output_tokens), 0) as output_tokens,
                COALESCE(SUM(total_tokens), 0) as total_tokens,
                COALESCE(SUM(cost_usd), 0) as cost
            FROM ai_usage_logs
            WHERE user_id = ? AND DATE(created_at) = ?
        """, (user["id"], today))

        result = dict(cursor.fetchone())

    return {
        "date": today,
        **result
    }


@router.get("/pricing")
async def get_pricing():
    """
    Get current pricing information for all models
    """
    from backend.services.usage_tracker import PRICING

    return {
        "pricing": PRICING,
        "note": "Prices are per 1 million tokens (USD)",
        "source": "https://ai.google.dev/gemini-api/docs/pricing",
        "last_updated": "2025-12"
    }
