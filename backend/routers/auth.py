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

from backend.schemas import RegisterRequest, RegisterResponse, LoginRequest, LoginResponse, UserResponse, DemoRegisterRequest, DemoRegisterResponse
from backend.auth import register_user, login_user, register_demo_user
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
        user_id, jwt_token, username = await register_user(
            password=request.password,
            amocrm_token=request.amocrm_token,
            username=getattr(request, 'username', None) or None
        )

        # Start initial sync in SEPARATE THREAD - TRUE NON-BLOCKING!
        def run_sync():
            asyncio.run(initial_sync_for_new_user(user_id, username))

        sync_thread = threading.Thread(target=run_sync, daemon=True)
        sync_thread.start()

        # Return response IMMEDIATELY
        return RegisterResponse(
            user_id=user_id,
            username=username,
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


async def demo_import_for_new_user(user_id: int, username: str, folder_path: str):
    """
    Background task: Import audio files from local folder for demo user
    """
    try:
        print(f"\n{'='*80}")
        print(f"🎭 Demo Import Started for User: {username} (ID: {user_id})")
        print(f"📁 Folder: {folder_path}")
        print(f"{'='*80}\n")

        from backend.demo_importer import run_demo_import

        stats = await run_demo_import(user_id, folder_path)

        print(f"\n{'='*80}")
        print(f"✅ Demo Import Completed for User: {username}")
        print(f"   Processed: {stats['processed']}, Failed: {stats['failed']}")
        print(f"{'='*80}\n")

    except Exception as e:
        print(f"❌ Demo import failed for user {username}: {e}")
        import traceback
        traceback.print_exc()


@router.post("/demo-register", response_model=DemoRegisterResponse)
async def demo_register(request: DemoRegisterRequest):
    """Register demo user with local folder instead of AmoCRM"""
    try:
        user_id, jwt_token, total_files = await register_demo_user(
            username=request.username,
            password=request.password,
            folder_path=request.folder_path
        )

        # Start demo import in SEPARATE THREAD
        def run_import():
            asyncio.run(demo_import_for_new_user(user_id, request.username, request.folder_path))

        import_thread = threading.Thread(target=run_import, daemon=True)
        import_thread.start()

        return DemoRegisterResponse(
            user_id=user_id,
            username=request.username,
            token=jwt_token,
            total_files=total_files,
            message=f"Demo account created. Importing {total_files} audio files in background..."
        )

    except ValueError as e:
        print(f"❌ Demo registration failed: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"❌ Demo registration error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Demo registration failed: {str(e)}")


@router.post("/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    """
    Login with username and password.
    First checks users table, then operators table if user not found.
    """
    # Try login as user first
    try:
        user, jwt_token = await login_user(
            username=request.username,
            password=request.password
        )

        return LoginResponse(
            user_id=user['id'],
            username=user['username'],
            token=jwt_token,
            role="user"
        )

    except ValueError:
        # User not found or wrong password - try as operator
        pass
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Login failed: {str(e)}")

    # Try login as operator
    try:
        from backend.routers.operators import _verify_password, _generate_operator_jwt
        from backend.db.session import get_async_db
        from backend.db.models.operator import Operator
        from sqlalchemy import select

        async with get_async_db() as session:
            result = await session.execute(
                select(Operator).where(Operator.login == request.username)
            )
            op = result.scalar_one_or_none()

        if not op:
            raise HTTPException(status_code=401, detail="Invalid username or password")

        if not op.is_active:
            raise HTTPException(status_code=403, detail="Account is disabled")

        if not _verify_password(request.password, op.password):
            raise HTTPException(status_code=401, detail="Invalid username or password")

        token = _generate_operator_jwt(op.id, op.user_id)

        print(f"✅ Operator logged in via unified login: {op.name} (login: {op.login}, id: {op.id})")

        return LoginResponse(
            user_id=op.id,  # operator_id
            username=op.name,  # operator name for display
            token=token,
            role="operator"
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Login failed: {str(e)}")


@router.get("/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    """Get current user info"""
    return UserResponse(**user)
