#!/usr/bin/env python3
"""
Authentication Routes
- User registration
- User login
- Get current user info
"""

from fastapi import APIRouter, HTTPException, Depends
import asyncio
import threading

from backend.schemas import RegisterRequest, RegisterResponse, LoginRequest, LoginResponse, UserResponse
from backend.auth import register_user, login_user
from backend.dependencies import get_current_user


router = APIRouter(prefix="/api/auth", tags=["Authentication"])


async def initial_sync_for_new_user(user_id: int, username: str):
    """
    Background task: Fetch last week's calls and Instagram messages for new user
    """
    try:
        print(f"\n{'='*80}")
        print(f"🚀 Initial Sync Started for User: {username} (ID: {user_id})")
        print(f"{'='*80}\n")

        # Import here to avoid circular dependency
        from backend.call_updater import CallUpdater
        from backend.instagram_sync import get_instagram_sync

        # Fetch last week's calls
        print("📞 Fetching last week's calls...")
        call_updater = CallUpdater(user_id=user_id)
        await call_updater.fetch_last_week_calls()

        # Fetch Instagram messages
        print("📱 Fetching Instagram messages...")
        instagram_sync = get_instagram_sync(user_id=user_id)
        await instagram_sync.sync_for_user()

        print(f"\n{'='*80}")
        print(f"✅ Initial Sync Completed for User: {username}")
        print(f"{'='*80}\n")

    except Exception as e:
        print(f"❌ Initial sync failed for user {username}: {e}")
        import traceback
        traceback.print_exc()


@router.post("/register", response_model=RegisterResponse)
async def register(request: RegisterRequest):
    """Register new user with username, password, and AmoCRM token"""
    try:
        user_id, jwt_token = register_user(
            username=request.username,
            password=request.password,
            amocrm_token=request.amocrm_token
        )

        # Start initial sync in SEPARATE THREAD - TRUE NON-BLOCKING!
        def run_sync():
            asyncio.run(initial_sync_for_new_user(user_id, request.username))

        sync_thread = threading.Thread(target=run_sync, daemon=True)
        sync_thread.start()

        # Return response IMMEDIATELY
        return RegisterResponse(
            user_id=user_id,
            username=request.username,
            token=jwt_token
        )

    except ValueError as e:
        print(f"❌ Registration failed: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"❌ Registration error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Registration failed: {str(e)}")


@router.post("/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    """Login with username and password"""
    try:
        user, jwt_token = login_user(
            username=request.username,
            password=request.password
        )

        return LoginResponse(
            user_id=user['id'],
            username=user['username'],
            token=jwt_token
        )

    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Login failed: {str(e)}")


@router.get("/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    """Get current user info"""
    return UserResponse(**user)
