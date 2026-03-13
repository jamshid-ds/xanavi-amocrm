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
    # P1.2 OPTIMIZATION: Removed verbose logging that runs on every request
    # Kept only error logging for debugging

    if not authorization:
        # print("❌ Missing authorization header")  # Too verbose
        raise HTTPException(status_code=401, detail="Missing authorization header")

    if not authorization.startswith("Bearer "):
        # print(f"❌ Invalid format: {authorization[:30]}")  # Too verbose
        raise HTTPException(status_code=401, detail="Invalid authorization format")

    token = authorization.replace("Bearer ", "")

    try:
        # Verify JWT
        payload = verify_jwt(token)
        user_id = payload.get('user_id')

        if not user_id:
            print("❌ No user_id in payload")  # Critical error - keep
            raise HTTPException(status_code=401, detail="Invalid token")

        # Get user from DB (async ORM)
        user = await get_user_by_id(user_id)

        if not user:
            print(f"❌ User {user_id} not found in DB")  # Critical error - keep
            raise HTTPException(status_code=401, detail="User not found")

        if not user.get('is_active'):
            print(f"❌ User {user_id} is inactive")  # Critical error - keep
            raise HTTPException(status_code=403, detail="Account disabled")

        return user

    except ValueError as e:
        print(f"❌ JWT error: {e}")  # Critical error - keep
        raise HTTPException(status_code=401, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Unexpected error: {e}")  # Critical error - keep
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Authentication error")


async def require_rop(operator: Dict) -> Dict:
    """Require ROP or admin role. Use with Depends(get_current_operator) first."""
    if operator.get('role') not in ('rop', 'admin'):
        raise HTTPException(status_code=403, detail="ROP or admin access required")
    return operator


async def require_any_operator(operator: Dict) -> Dict:
    """Accept any operator role (operator, rop, admin)."""
    if operator.get('role') not in ('operator', 'rop', 'admin'):
        raise HTTPException(status_code=403, detail="Operator access required")
    return operator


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
