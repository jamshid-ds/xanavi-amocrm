"""
Activity Logger — writes real-time events for UI dashboard widget.
Fire-and-forget: errors don't break the caller.
"""

from typing import Optional, Dict, Any
from backend.db import get_async_db
from backend.db.models.activity import ActivityLog


async def log_activity(
    user_id: int,
    event_type: str,
    message: str,
    details: Optional[Dict[str, Any]] = None
):
    """Log an activity event. Non-blocking, swallows errors."""
    try:
        async with get_async_db() as session:
            session.add(ActivityLog(
                user_id=user_id,
                event_type=event_type,
                message=message,
                details=details,
            ))
    except Exception:
        pass  # Never break the caller
