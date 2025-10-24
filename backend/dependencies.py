#!/usr/bin/env python3
"""
FastAPI Dependencies for JWT Authentication
"""

from fastapi import Header, HTTPException
from typing import Optional, Dict
from backend.auth import verify_jwt, get_user_by_id


async def get_current_user(authorization: Optional[str] = Header(None)) -> Dict:
    """
    Extract user from JWT token in Authorization header

    Usage:
        @app.get("/api/protected")
        async def route(user: Dict = Depends(get_current_user)):
            user_id = user['id']
            username = user['username']

    Args:
        authorization: Authorization header (Bearer <token>)

    Returns:
        User dict

    Raises:
        HTTPException: If unauthorized
    """
    print(f"🔐 Authorization header: {authorization[:50] if authorization else 'MISSING'}...")

    if not authorization:
        print("❌ Missing authorization header")
        raise HTTPException(status_code=401, detail="Missing authorization header")

    if not authorization.startswith("Bearer "):
        print(f"❌ Invalid format: {authorization[:30]}")
        raise HTTPException(status_code=401, detail="Invalid authorization format")

    token = authorization.replace("Bearer ", "")
    print(f"🔑 Token: {token[:30]}...")

    try:
        # Verify JWT
        payload = verify_jwt(token)
        user_id = payload.get('user_id')
        print(f"✅ JWT verified, user_id: {user_id}")

        if not user_id:
            print("❌ No user_id in payload")
            raise HTTPException(status_code=401, detail="Invalid token")

        # Get user from DB
        user = get_user_by_id(user_id)
        print(f"📋 User from DB: {user}")

        if not user:
            print(f"❌ User {user_id} not found in DB")
            raise HTTPException(status_code=401, detail="User not found")

        if not user.get('is_active'):
            print(f"❌ User {user_id} is inactive")
            raise HTTPException(status_code=403, detail="Account disabled")

        print(f"✅ Auth OK: {user.get('username')}")
        return user

    except ValueError as e:
        print(f"❌ JWT error: {e}")
        raise HTTPException(status_code=401, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Unexpected error: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Authentication error")


async def get_current_user_id(user: Dict = None) -> int:
    """
    Get current user ID

    Usage:
        from fastapi import Depends
        from backend.dependencies import get_current_user, get_current_user_id

        @app.get("/api/calls")
        async def get_calls(
            user: Dict = Depends(get_current_user),
            user_id: int = Depends(lambda: get_current_user_id(user))
        ):
            # Use user_id
    """
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return user['id']
