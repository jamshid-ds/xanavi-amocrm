"""
Usage Router - API endpoints for usage statistics and token tracking
"""

from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, func

from backend.dependencies import get_current_user
from backend.services.usage_tracker import get_usage_tracker
from backend.db import get_async_db
from backend.db.models import Bot, AIUsageLog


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
    stats = await tracker.get_user_stats(user["id"], days)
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
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Bot not found")

    tracker = get_usage_tracker()
    stats = await tracker.get_bot_stats(bot_id, days)
    return stats


@router.get("/recent")
async def get_recent_usage(
    limit: int = Query(50, ge=1, le=200),
    user: dict = Depends(get_current_user)
):
    """
    Get recent usage logs
    """
    async with get_async_db() as session:
        result = await session.execute(
            select(AIUsageLog, Bot.name.label("bot_name"))
            .outerjoin(Bot, AIUsageLog.bot_id == Bot.id)
            .where(AIUsageLog.user_id == user["id"])
            .order_by(AIUsageLog.created_at.desc())
            .limit(limit)
        )

        logs = []
        for row in result.fetchall():
            log, bot_name = row
            logs.append({
                "id": log.id,
                "user_id": log.user_id,
                "bot_id": log.bot_id,
                "usage_type": log.usage_type,
                "model": log.model,
                "input_tokens": log.input_tokens,
                "output_tokens": log.output_tokens,
                "total_tokens": log.total_tokens,
                "duration_seconds": log.duration_seconds,
                "cost_usd": log.cost_usd,
                "metadata": log.log_metadata,
                "created_at": log.created_at.isoformat() if log.created_at else None,
                "bot_name": bot_name
            })

    return {"logs": logs}


@router.get("/today")
async def get_today_usage(user: dict = Depends(get_current_user)):
    """
    Get today's usage summary
    """
    today = datetime.now().strftime("%Y-%m-%d")

    async with get_async_db() as session:
        today_start = datetime.strptime(today, "%Y-%m-%d")
        today_end = today_start + timedelta(days=1)

        result = await session.execute(
            select(
                func.count().label("requests"),
                func.coalesce(func.sum(AIUsageLog.input_tokens), 0).label("input_tokens"),
                func.coalesce(func.sum(AIUsageLog.output_tokens), 0).label("output_tokens"),
                func.coalesce(func.sum(AIUsageLog.total_tokens), 0).label("total_tokens"),
                func.coalesce(func.sum(AIUsageLog.cost_usd), 0).label("cost")
            )
            .where(
                AIUsageLog.user_id == user["id"],
                AIUsageLog.created_at >= today_start,
                AIUsageLog.created_at < today_end
            )
        )

        row = result.fetchone()
        result_dict = {
            "requests": row[0] or 0,
            "input_tokens": row[1] or 0,
            "output_tokens": row[2] or 0,
            "total_tokens": row[3] or 0,
            "cost": float(row[4] or 0)
        }

    return {
        "date": today,
        **result_dict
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
