"""
LiveKit Integration Router - Voice AI connectivity

Provides:
- Token generation for LiveKit room access
- Room management for voice sessions
"""

import os
import time
import logging
import jwt
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional

from backend.dependencies import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/livekit", tags=["LiveKit Voice"])


# ============================================
# Configuration
# ============================================

LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "API928be8273c68")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "CA8p8nJM0m49tQUMZZce/jMF/uKurBTGRPFgPzqD/rs=")
LIVEKIT_URL = os.getenv("LIVEKIT_URL", "ws://localhost:7880")


# ============================================
# Pydantic Models
# ============================================

class TokenRequest(BaseModel):
    """Request for LiveKit access token"""
    room_name: Optional[str] = None


class TokenResponse(BaseModel):
    """LiveKit access token response"""
    token: str
    room_name: str
    livekit_url: str
    identity: str


# ============================================
# Token Generation (Manual JWT - reliable)
# ============================================

def create_livekit_token(identity: str, name: str, room_name: str, ttl_seconds: int = 3600) -> str:
    """
    Create a LiveKit access token using manual JWT.
    This is more reliable than the livekit-api library.
    """
    now = datetime.now(timezone.utc)
    exp = now + timedelta(seconds=ttl_seconds)

    claims = {
        "iss": LIVEKIT_API_KEY,
        "sub": identity,
        "name": name,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "nbf": int(now.timestamp()),
        "video": {
            "roomJoin": True,
            "room": room_name,
            "canPublish": True,
            "canSubscribe": True,
            "canPublishData": True,
        }
    }

    return jwt.encode(claims, LIVEKIT_API_SECRET, algorithm="HS256")


# ============================================
# Endpoints
# ============================================

@router.post("/token", response_model=TokenResponse)
async def get_token(
    request: TokenRequest,
    user: dict = Depends(get_current_user)
):
    """Generate LiveKit access token for voice session."""
    try:
        user_id = user["id"]
        username = user.get("username", f"user_{user_id}")

        # Generate room name if not provided
        room_name = request.room_name
        if not room_name:
            room_name = f"voice-{user_id}-{int(time.time())}"

        # Create identity for this user
        identity = f"user-{user_id}"

        # Generate token
        jwt_token = create_livekit_token(
            identity=identity,
            name=username,
            room_name=room_name,
            ttl_seconds=3600
        )

        logger.info(f"Generated LiveKit token for user {user_id}, room: {room_name}")

        return TokenResponse(
            token=jwt_token,
            room_name=room_name,
            livekit_url=LIVEKIT_URL,
            identity=identity
        )

    except Exception as e:
        logger.error(f"Failed to generate LiveKit token: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/config")
async def get_config(_: dict = Depends(get_current_user)):
    """Get LiveKit configuration for the frontend."""
    return {
        "livekit_url": LIVEKIT_URL,
        "enabled": bool(LIVEKIT_API_KEY and LIVEKIT_API_SECRET)
    }
