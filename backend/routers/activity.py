"""Activity Log API — GET recent events for dashboard widget"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from backend.dependencies import get_current_user
from backend.db.session import get_async_db
from backend.db.models.activity import ActivityLog

router = APIRouter(prefix="/api/activity-log", tags=["Activity"])


@router.get("")
async def get_activity_log(
    limit: int = Query(50, ge=1, le=200),
    user: dict = Depends(get_current_user)
):
    user_id = user['id']
    async with get_async_db() as session:
        result = await session.execute(
            select(ActivityLog)
            .where(ActivityLog.user_id == user_id)
            .order_by(ActivityLog.created_at.desc())
            .limit(limit)
        )
        rows = result.scalars().all()

    return [
        {
            "id": r.id,
            "event_type": r.event_type,
            "message": r.message,
            "details": r.details,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
