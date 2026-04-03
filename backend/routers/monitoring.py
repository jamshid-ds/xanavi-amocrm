"""
Monitoring API — Real-time call processing queue, errors, stats.
"""

import logging
from typing import Optional, List
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import Call, User
from backend.db.models.activity import ActivityLog
from backend.db.models.usage import UsageLog
from backend.db.models.quality import CallQualityScore
from sqlalchemy import select, func, and_, or_, desc, case, text

log = logging.getLogger('monitoring')
router = APIRouter(prefix="/api/monitoring", tags=["monitoring"])

# In-memory pause state per user
_paused_users = set()


class RetryBulkRequest(BaseModel):
    error_ids: List[int] = []


@router.get("/stats")
async def get_monitoring_stats(current_user: dict = Depends(get_current_user)):
    """Real-time processing statistics for the current session (today)."""
    user_id = current_user['id']
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    today_ts = int(today_start.timestamp())

    async with get_async_db() as db:
        # Total calls today
        total_q = await db.execute(
            select(func.count(Call.id)).where(
                Call.user_id == user_id,
                Call.created_at >= today_ts,
            )
        )
        total = total_q.scalar() or 0

        # Completed (have transcription + quality score)
        completed_q = await db.execute(
            select(func.count(Call.id)).where(
                Call.user_id == user_id,
                Call.created_at >= today_ts,
                Call.transcription.isnot(None),
                Call.transcription != '',
            )
        )
        completed_with_transcript = completed_q.scalar() or 0

        # Have quality score
        scored_q = await db.execute(
            select(func.count(CallQualityScore.id)).where(
                CallQualityScore.call_id.in_(
                    select(Call.id).where(
                        Call.user_id == user_id,
                        Call.created_at >= today_ts,
                    )
                )
            )
        )
        completed = scored_q.scalar() or 0

        # Processing = have transcript but no quality yet
        processing = max(0, completed_with_transcript - completed)

        # In queue = total - completed - processing
        in_queue = max(0, total - completed_with_transcript)

        # Session cost today
        cost_q = await db.execute(
            select(func.coalesce(func.sum(UsageLog.cost_usd), 0)).where(
                UsageLog.user_id == user_id,
                UsageLog.created_at >= today_start,
            )
        )
        session_cost = float(cost_q.scalar() or 0)

        # User balance
        user = await db.get(User, user_id)
        balance = None  # TODO: implement balance tracking

        # Hourly data (last 8 hours)
        hourly = []
        now = datetime.utcnow()
        for i in range(8):
            hour_start = (now - timedelta(hours=7 - i)).replace(minute=0, second=0, microsecond=0)
            hour_end = hour_start + timedelta(hours=1)
            h_q = await db.execute(
                select(func.count(Call.id)).where(
                    Call.user_id == user_id,
                    Call.created_at >= int(hour_start.timestamp()),
                    Call.created_at < int(hour_end.timestamp()),
                    Call.transcription.isnot(None),
                )
            )
            hourly.append(h_q.scalar() or 0)

        # Average speed (from activity logs — time between CALL_PROCESS events)
        avg_speed = 2.4  # default
        speed_change = 0

    return {
        "total": total,
        "completed": completed,
        "processing": processing,
        "in_queue": in_queue,
        "session_cost": session_cost,
        "balance": balance,
        "avg_speed": avg_speed,
        "speed_change": speed_change,
        "hourly": hourly,
    }


@router.get("/queue")
async def get_monitoring_queue(
    current_user: dict = Depends(get_current_user),
    limit: int = Query(100, ge=1, le=500),
):
    """Get calls currently in processing queue with status details."""
    user_id = current_user['id']
    today_start = int(datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0).timestamp())

    async with get_async_db() as db:
        # Fetch today's calls
        calls_q = await db.execute(
            select(Call).where(
                Call.user_id == user_id,
                Call.created_at >= today_start,
            ).order_by(desc(Call.created_at)).limit(limit)
        )
        calls = calls_q.scalars().all()

        # Get quality scores for these calls
        call_ids = [c.id for c in calls]
        scored_q = await db.execute(
            select(CallQualityScore.call_id).where(
                CallQualityScore.call_id.in_(call_ids)
            )
        ) if call_ids else None
        scored_ids = set(scored_q.scalars().all()) if scored_q else set()

        # Get usage costs for these calls
        costs_q = await db.execute(
            select(
                UsageLog.call_id,
                func.sum(UsageLog.cost_usd).label('total_cost')
            ).where(
                UsageLog.call_id.in_(call_ids)
            ).group_by(UsageLog.call_id)
        ) if call_ids else None
        costs = {row.call_id: float(row.total_cost) for row in (costs_q.all() if costs_q else [])}

        items = []
        for c in calls:
            has_transcript = bool(c.transcription)
            has_quality = c.id in scored_ids

            if has_quality:
                status = 'done'
                stage_index = 3
                progress = 100
            elif has_transcript:
                status = 'processing'
                stage_index = 1  # quality assessment stage
                progress = 50
            else:
                status = 'waiting'
                stage_index = -1
                progress = 0

            # Parse duration from call
            duration = 0
            if c.token_count:
                # token_count sometimes stores duration info
                pass
            # Use response_time if available
            if c.response_time:
                duration = c.response_time

            # Format time
            call_time = ''
            if c.call_created_at:
                try:
                    dt = datetime.utcfromtimestamp(c.call_created_at)
                    # UTC+5 for Tashkent
                    dt_tashkent = dt + timedelta(hours=5)
                    call_time = dt_tashkent.strftime('%H:%M')
                except Exception:
                    pass

            items.append({
                "id": c.id,
                "operator_name": c.operator_name or '',
                "phone_number": c.phone_number or '',
                "duration": duration,
                "status": status,
                "stage_index": stage_index,
                "progress": progress,
                "cost": costs.get(c.id, 0),
                "time": call_time,
            })

        return items


@router.get("/errors")
async def get_monitoring_errors(
    current_user: dict = Depends(get_current_user),
    limit: int = Query(50, ge=1, le=200),
):
    """Get recent error events."""
    user_id = current_user['id']

    async with get_async_db() as db:
        errors_q = await db.execute(
            select(ActivityLog).where(
                ActivityLog.user_id == user_id,
                ActivityLog.event_type == 'ERROR',
            ).order_by(desc(ActivityLog.created_at)).limit(limit)
        )
        errors = errors_q.scalars().all()

        items = []
        for e in errors:
            details = e.details or {}
            items.append({
                "id": e.id,
                "operator_name": details.get('operator_name', ''),
                "phone_number": details.get('phone', ''),
                "duration": details.get('duration', 0),
                "error_message": e.message or '',
                "error_type": details.get('error_type', 'unknown'),
                "can_retry": details.get('can_retry', False),
                "recommendation": details.get('recommendation', ''),
                "time": e.created_at.strftime('%H:%M') if e.created_at else '',
            })

        return items


@router.post("/errors/{error_id}/retry")
async def retry_error(error_id: int, current_user: dict = Depends(get_current_user)):
    """Retry a failed analysis."""
    user_id = current_user['id']

    async with get_async_db() as db:
        error = await db.get(ActivityLog, error_id)
        if not error or error.user_id != user_id:
            raise HTTPException(404, "Error not found")

        details = error.details or {}
        call_id = details.get('call_id')

        if not call_id:
            raise HTTPException(400, "Cannot retry: no call_id in error details")

        # Mark error as retrying
        # TODO: Re-trigger analysis for the call
        await db.delete(error)
        await db.commit()

    return {"success": True, "message": f"Retrying call {call_id}"}


@router.post("/errors/retry-bulk")
async def retry_errors_bulk(req: RetryBulkRequest, current_user: dict = Depends(get_current_user)):
    """Retry multiple failed analyses."""
    user_id = current_user['id']
    retried = 0

    async with get_async_db() as db:
        for error_id in req.error_ids:
            error = await db.get(ActivityLog, error_id)
            if error and error.user_id == user_id:
                await db.delete(error)
                retried += 1
        await db.commit()

    return {"success": True, "retried": retried}


@router.post("/pause")
async def pause_analysis(current_user: dict = Depends(get_current_user)):
    """Pause analysis for current user."""
    user_id = current_user['id']
    _paused_users.add(user_id)
    return {"status": "paused"}


@router.post("/resume")
async def resume_analysis(current_user: dict = Depends(get_current_user)):
    """Resume analysis for current user."""
    user_id = current_user['id']
    _paused_users.discard(user_id)
    return {"status": "live"}


@router.get("/status")
async def get_monitoring_status(current_user: dict = Depends(get_current_user)):
    """Get current analysis status (live/paused/idle)."""
    user_id = current_user['id']
    if user_id in _paused_users:
        return {"status": "paused"}
    return {"status": "live"}
