#!/usr/bin/env python3
"""
Usage Logger - Logs analysis usage for billing
Tracks transcription minutes, quality assessments, and objection analyses

Uses async SQLAlchemy ORM (PostgreSQL).
"""

import json
from typing import Optional, Dict, Any
from datetime import datetime, date
from dataclasses import dataclass

from sqlalchemy import select, func, cast, Date, extract
from backend.db import get_async_db
from backend.db.models.usage import UsageLog
from backend.db.models.call import Call


# Pricing constants (USD)
PRICING = {
    "transcription": 0.02,       # $0.02 per minute
    "quality_assessment": 0.03,  # $0.03 per call
    "objection_analysis": 0.05,  # $0.05 per call
}


@dataclass
class UsageLogEntry:
    """Single usage log entry"""
    action_type: str  # 'transcription', 'quality_assessment', 'objection_analysis'
    call_id: int
    duration_minutes: Optional[float] = None  # For transcription
    cost_usd: float = 0.0
    metadata: Optional[Dict[str, Any]] = None


class UsageLogger:
    """
    Logs analysis usage for billing tracking.
    Records each analysis action with associated cost.
    Uses async ORM for PostgreSQL.
    """

    def __init__(self, user_id: int):
        self.user_id = user_id

    def log_transcription(
        self,
        call_id: int,
        duration_seconds: int,
        audio_url: Optional[str] = None,
        token_count: Optional[str] = None
    ) -> float:
        """
        Log transcription usage (sync wrapper for backward compatibility).
        Cost = $0.02 per minute (rounded up)
        """
        import asyncio

        duration_minutes = (duration_seconds + 59) // 60
        cost_usd = duration_minutes * PRICING["transcription"]

        metadata = {}
        if audio_url:
            metadata["audio_url"] = audio_url
        if token_count:
            metadata["token_count"] = token_count

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None

        if loop and loop.is_running():
            # Already in async context — schedule as task
            loop.create_task(self._log_usage_async(
                action_type="transcription",
                call_id=call_id,
                duration_minutes=duration_minutes,
                cost_usd=cost_usd,
                metadata=metadata if metadata else None
            ))
        else:
            asyncio.run(self._log_usage_async(
                action_type="transcription",
                call_id=call_id,
                duration_minutes=duration_minutes,
                cost_usd=cost_usd,
                metadata=metadata if metadata else None
            ))

        return cost_usd

    def log_quality_assessment(
        self,
        call_id: int,
        total_score: Optional[int] = None
    ) -> float:
        """
        Log quality assessment usage (sync wrapper).
        Cost = $0.03 per call (flat rate)
        """
        import asyncio

        cost_usd = PRICING["quality_assessment"]
        metadata = {}
        if total_score is not None:
            metadata["total_score"] = total_score

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None

        if loop and loop.is_running():
            loop.create_task(self._log_usage_async(
                action_type="quality_assessment",
                call_id=call_id,
                duration_minutes=None,
                cost_usd=cost_usd,
                metadata=metadata if metadata else None
            ))
        else:
            asyncio.run(self._log_usage_async(
                action_type="quality_assessment",
                call_id=call_id,
                duration_minutes=None,
                cost_usd=cost_usd,
                metadata=metadata if metadata else None
            ))

        return cost_usd

    def log_objection_analysis(
        self,
        call_id: int,
        objections_found: int = 0
    ) -> float:
        """
        Log objection analysis usage (sync wrapper).
        Cost = $0.05 per call (flat rate)
        """
        import asyncio

        cost_usd = PRICING["objection_analysis"]
        metadata = {"objections_found": objections_found}

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None

        if loop and loop.is_running():
            loop.create_task(self._log_usage_async(
                action_type="objection_analysis",
                call_id=call_id,
                duration_minutes=None,
                cost_usd=cost_usd,
                metadata=metadata
            ))
        else:
            asyncio.run(self._log_usage_async(
                action_type="objection_analysis",
                call_id=call_id,
                duration_minutes=None,
                cost_usd=cost_usd,
                metadata=metadata
            ))

        return cost_usd

    async def _log_usage_async(
        self,
        action_type: str,
        call_id: int,
        duration_minutes: Optional[float],
        cost_usd: float,
        metadata: Optional[Dict[str, Any]] = None
    ):
        """Insert usage log entry via async ORM."""
        try:
            async with get_async_db() as session:
                # Get operator info from call
                result = await session.execute(
                    select(Call.operator_name, Call.responsible_user_id)
                    .where(Call.id == call_id)
                )
                call_row = result.first()

                operator_name = call_row[0] if call_row else None
                operator_id = call_row[1] if call_row else None

                # Compute unit_price and quantity (NOT NULL constraints)
                qty = float(duration_minutes) if duration_minutes else 1.0
                unit_p = float(cost_usd) / qty if qty > 0 else float(cost_usd)

                log = UsageLog(
                    user_id=self.user_id,
                    action_type=action_type,
                    call_id=call_id,
                    operator_name=operator_name,
                    operator_id=operator_id,
                    call_duration_minutes=duration_minutes,
                    unit_price=unit_p,
                    quantity=qty,
                    cost_usd=cost_usd,
                )
                session.add(log)

        except Exception as e:
            print(f"⚠️  Failed to log usage: {e}")

    async def get_daily_cost_async(self, target_date: Optional[str] = None) -> float:
        """Get total cost for a specific date via async ORM."""
        try:
            async with get_async_db() as session:
                query = select(func.coalesce(func.sum(UsageLog.cost_usd), 0.0)).where(
                    UsageLog.user_id == self.user_id
                )
                if target_date:
                    query = query.where(
                        cast(UsageLog.created_at, Date) == target_date
                    )
                else:
                    query = query.where(
                        cast(UsageLog.created_at, Date) == date.today()
                    )
                result = await session.execute(query)
                return float(result.scalar() or 0.0)
        except Exception as e:
            print(f"⚠️  Failed to get daily cost: {e}")
            return 0.0

    async def get_monthly_cost_async(self, year: int = None, month: int = None) -> float:
        """Get total cost for a specific month via async ORM."""
        try:
            async with get_async_db() as session:
                now = datetime.now()
                y = year or now.year
                m = month or now.month

                query = select(func.coalesce(func.sum(UsageLog.cost_usd), 0.0)).where(
                    UsageLog.user_id == self.user_id,
                    extract('year', UsageLog.created_at) == y,
                    extract('month', UsageLog.created_at) == m
                )
                result = await session.execute(query)
                return float(result.scalar() or 0.0)
        except Exception as e:
            print(f"⚠️  Failed to get monthly cost: {e}")
            return 0.0

    # Backward-compatible sync wrappers
    def get_daily_cost(self, date: Optional[str] = None) -> float:
        """Sync wrapper for get_daily_cost_async."""
        import asyncio
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop and loop.is_running():
            # Can't run sync in async — return 0, caller should use async version
            return 0.0
        return asyncio.run(self.get_daily_cost_async(date))

    def get_monthly_cost(self, year: int = None, month: int = None) -> float:
        """Sync wrapper for get_monthly_cost_async."""
        import asyncio
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop and loop.is_running():
            return 0.0
        return asyncio.run(self.get_monthly_cost_async(year, month))


# Singleton instance per user
_loggers: Dict[int, UsageLogger] = {}


def get_usage_logger(user_id: int) -> UsageLogger:
    """Get or create UsageLogger instance for user"""
    if user_id not in _loggers:
        _loggers[user_id] = UsageLogger(user_id)
    return _loggers[user_id]
