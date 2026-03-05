"""
Datacenter Load Balancing for Vertex AI

Distributes users across Vertex AI regions to avoid quota limits.
"""

import logging
from typing import Dict
from backend.db import get_async_db
from sqlalchemy import select, func

from backend.db.models import User

logger = logging.getLogger(__name__)

# Primary datacenters (assigned to users)
PRIMARY_DATACENTERS = [
    "europe-west9",      # Mumbai
    "europe-north1",  # Singapore
    "europe-central2",  # Tokyo
    "europe-west1",  # Seoul
    "europe-west4",
    "europe-west8"
]

# Fallback datacenter (NEVER assigned to users, only for quota errors)
FALLBACK_DATACENTER = "europe-southwest1"  # Sydney


async def get_least_used_datacenter() -> str:
    """
    Get the datacenter with the fewest users assigned.

    Returns:
        str: Datacenter region name (never returns FALLBACK_DATACENTER)
    """
    async with get_async_db() as session:
        # Count users per datacenter
        result = await session.execute(
            select(User.datacenter, func.count().label("user_count"))
            .where(User.datacenter.isnot(None))
            .group_by(User.datacenter)
        )

        counts = {row[0]: row[1] for row in result.fetchall()}

    # Find datacenter with minimum users
    min_count = float('inf')
    selected = PRIMARY_DATACENTERS[0]  # Default

    for dc in PRIMARY_DATACENTERS:
        count = counts.get(dc, 0)
        if count < min_count:
            min_count = count
            selected = dc

    logger.info(f"Selected datacenter: {selected} (users: {int(min_count) if min_count != float('inf') else 0})")
    return selected


async def get_datacenter_stats() -> Dict[str, int]:
    """
    Get user count per datacenter for monitoring.

    Returns:
        dict: Mapping of datacenter -> user count
    """
    async with get_async_db() as session:
        result = await session.execute(
            select(User.datacenter, func.count().label("user_count"))
            .where(User.datacenter.isnot(None))
            .group_by(User.datacenter)
            .order_by(func.count().desc())
        )

        return {
            row[0]: row[1]
            for row in result.fetchall()
        }
