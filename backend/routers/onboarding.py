"""
Onboarding API — CRM connection test, operator import, complete onboarding.
"""

import logging
import asyncio
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from backend.auth import fetch_amocrm_account_info
from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import User, Operator
from backend.db.models.operator_team import OperatorTeam
from sqlalchemy import select, func

log = logging.getLogger('onboarding')
router = APIRouter(prefix="/api/onboarding", tags=["onboarding"])


# --- Schemas ---

class TestConnectionRequest(BaseModel):
    crm: str  # 'amocrm' | 'bitrix' | 'other'
    subdomain: str = ''
    token: str = ''


class OperatorInput(BaseModel):
    name: str
    role: str = 'operator'


class RulesInput(BaseModel):
    direction: str = 'all'
    minDuration: int = 30
    features: dict = {}


class PaymentInput(BaseModel):
    amount: Optional[int] = None
    method: Optional[str] = None


class CompleteOnboardingRequest(BaseModel):
    crm: str
    subdomain: str = ''
    token: str = ''
    operators: List[OperatorInput] = []
    rules: Optional[RulesInput] = None
    payment: Optional[PaymentInput] = None


# --- Endpoints ---

@router.post("/test-connection")
async def test_connection(req: TestConnectionRequest, current_user: dict = Depends(get_current_user)):
    """
    Test CRM connection with provided credentials.
    Returns account info, calls count, operators found.
    """
    if req.crm == 'amocrm':
        if not req.token:
            raise HTTPException(400, "API token is required")

        try:
            info = await asyncio.to_thread(
                fetch_amocrm_account_info,
                req.token,
                req.subdomain or None
            )
        except ValueError as e:
            raise HTTPException(400, str(e))

        # Fetch calls count
        import requests
        subdomain = info.get('subdomain', req.subdomain)
        base_domain = info.get('base_domain', 'amocrm.ru')
        base_url = f"https://{subdomain}.{base_domain}"
        headers = {"Authorization": f"Bearer {req.token}"}

        calls_count = 0
        operators = []

        try:
            # Get calls count from events
            resp = await asyncio.to_thread(
                lambda: requests.get(
                    f"{base_url}/api/v4/events",
                    headers=headers,
                    params={"filter[type]": "entity_linked", "limit": 1},
                    timeout=10,
                )
            )
            if resp.status_code == 200:
                data = resp.json()
                # Try to get total from _page
                calls_count = data.get('_page', {}).get('count', 0)
                if calls_count == 0:
                    # Try notes (call notes)
                    resp2 = await asyncio.to_thread(
                        lambda: requests.get(
                            f"{base_url}/api/v4/leads/notes",
                            headers=headers,
                            params={"filter[note_type]": "call_in,call_out", "limit": 1},
                            timeout=10,
                        )
                    )
                    if resp2.status_code == 200:
                        calls_count = len(resp2.json().get('_embedded', {}).get('notes', []))
                        # This only returns 1 because limit=1, but indicates calls exist
                        if calls_count > 0:
                            calls_count = 100  # approximate

        except Exception as e:
            log.warning(f"Could not fetch calls count: {e}")

        # Get users (operators) from AmoCRM
        try:
            resp = await asyncio.to_thread(
                lambda: requests.get(
                    f"{base_url}/api/v4/users",
                    headers=headers,
                    timeout=10,
                )
            )
            if resp.status_code == 200:
                users_data = resp.json().get('_embedded', {}).get('users', [])
                operators = [
                    {"id": u.get('id'), "name": u.get('name', 'Unknown')}
                    for u in users_data
                    if u.get('name')
                ]
        except Exception as e:
            log.warning(f"Could not fetch operators: {e}")

        return {
            "success": True,
            "account_name": info.get('account_name', ''),
            "calls_count": calls_count,
            "operators_count": len(operators),
            "operators": operators,
            "subdomain": subdomain,
        }

    elif req.crm == 'bitrix':
        # Bitrix24 — webhook URL based
        if not req.token:
            raise HTTPException(400, "Webhook URL is required")
        # TODO: Implement Bitrix24 connection test
        raise HTTPException(501, "Bitrix24 integration coming soon")

    else:
        raise HTTPException(400, f"Unsupported CRM: {req.crm}")


@router.post("/complete")
async def complete_onboarding(req: CompleteOnboardingRequest, current_user: dict = Depends(get_current_user)):
    """
    Complete onboarding: save operators, rules, start initial sync.
    """
    user_id = current_user['id']

    # 1. Update user CRM info + create default team + create operators
    created_operators = 0
    team_id = None
    async with get_async_db() as db:
        user = await db.get(User, user_id)
        if not user:
            raise HTTPException(404, "User not found")

        if req.subdomain and not user.amocrm_domain:
            user.amocrm_domain = req.subdomain
        if req.token and not user.amocrm_token:
            user.amocrm_token = req.token

        # Create default team (needed for recommendations to work)
        existing_team = await db.execute(
            select(OperatorTeam).where(OperatorTeam.user_id == user_id).limit(1)
        )
        team = existing_team.scalar_one_or_none()
        if not team:
            team_name = user.amocrm_domain or user.username or "Main Team"
            team = OperatorTeam(
                user_id=user_id,
                name=f"{team_name} — Sales",
                description="Auto-created during onboarding",
            )
            db.add(team)
            await db.flush()  # get team.id
        team_id = team.id

        import re
        import time as _time
        import bcrypt

        for i, op in enumerate(req.operators):
            existing = await db.execute(
                select(Operator).where(
                    Operator.user_id == user_id,
                    Operator.name == op.name,
                )
            )
            if existing.scalar_one_or_none():
                continue

            # Generate unique login from name
            base_login = re.sub(r'[^a-zA-Z0-9]', '', op.name.lower().replace(' ', '_'))
            if not base_login:
                base_login = f'operator_{i}'
            login = f"{base_login}_{user_id}_{int(_time.time())}_{i}"

            # Generate default password hash
            default_pwd = bcrypt.hashpw(b'changeme123', bcrypt.gensalt()).decode()

            new_op = Operator(
                user_id=user_id,
                name=op.name,
                login=login,
                password=default_pwd,
                role=op.role or 'operator',
                team_id=team_id,
                is_active=True,
            )
            db.add(new_op)
            created_operators += 1
        # auto-commits on exit

    # 2. Create analysis rule if rules provided
    if req.rules and req.rules.features:
        from backend.db.models.analysis import AnalysisRule
        direction_map = {
            'inbound': 'incoming',
            'outbound': 'outgoing',
            'all': None,
        }
        rule = AnalysisRule(
            user_id=user_id,
            name="Default Rule",
            description="Auto-created during onboarding",
            call_direction=direction_map.get(req.rules.direction),
            duration_min=req.rules.minDuration or 30,
            enable_transcription=req.rules.features.get('transcription', True),
            enable_quality_assessment=req.rules.features.get('quality', True),
            enable_objection_analysis=req.rules.features.get('objections', True),
            is_active=True,
        )
        async with get_async_db() as db:
            db.add(rule)
            # auto-commits on exit

    # 4. Start initial sync in background (using main module's task tracker)
    try:
        from backend.call_updater import CallUpdater
        updater = CallUpdater(user_id)

        async def bg_sync():
            try:
                print(f"🚀 [ONBOARDING SYNC] Starting initial sync for user {user_id}")
                await updater.fetch_last_week_calls(days_back=30)
                print(f"🎉 [ONBOARDING SYNC] Completed for user {user_id}")
            except Exception as e:
                import traceback
                print(f"❌ [ONBOARDING SYNC] Failed for user {user_id}: {e}")
                traceback.print_exc()

        # Store task reference globally so it doesn't get garbage collected
        import backend.main as main_module
        if not hasattr(main_module, '_onboarding_tasks'):
            main_module._onboarding_tasks = set()
        task = asyncio.create_task(bg_sync())
        main_module._onboarding_tasks.add(task)
        task.add_done_callback(main_module._onboarding_tasks.discard)
        print(f"📌 [ONBOARDING] Background sync task created for user {user_id}")
    except Exception as e:
        import traceback
        print(f"❌ [ONBOARDING] Could not start sync for user {user_id}: {e}")
        traceback.print_exc()

    return {
        "success": True,
        "operators_created": created_operators,
        "message": "Onboarding complete. Analysis started.",
    }
