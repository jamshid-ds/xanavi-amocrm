#!/usr/bin/env python3
"""
Simple Authentication System
- Plain text password and token storage
- JWT for session management
- PostgreSQL async support
"""

import os
import requests
import time
import logging
from datetime import datetime, timedelta

log = logging.getLogger('auth')
from typing import Optional, Dict, Tuple
from dotenv import load_dotenv
import jwt

from backend.db import get_async_db
from sqlalchemy import select, update
from backend.datacenter import get_least_used_datacenter
from backend.db.models import User, DynamicColumn

load_dotenv()

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "default-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_DAYS = 7

# ============================================================================
# AUTHENTICATION CACHE - P0.3 Performance Optimization
# ============================================================================
# In-memory cache to avoid database queries on every request
# Cache users for 5 minutes to balance freshness and performance

USER_CACHE_TTL = 300  # 5 minutes in seconds
_user_cache = {}  # {user_id: {'data': user_dict, 'timestamp': unix_timestamp}}


# Quality column definitions (system columns created for each new user)
QUALITY_COLUMNS = [
    {
        "column_name": "source_type",
        "title": "Source Type",
        "title_en": "Source Type",
        "title_ru": "Тип источника",
        "title_uz": "Manba turi",
        "description": "Source of the conversation (call or instagram)",
        "summary_en": "Where this conversation came from (call/instagram)",
        "summary_ru": "Источник разговора (звонок/instagram)",
        "summary_uz": "Suhbat manbai (qo'ng'iroq/instagram)",
        "data_type": "list",
        "list_options": ["call", "instagram"],
        "icon": "solar:tag-outline",
        "color": "#6366f1"
    },
    {
        "column_name": "total_score",
        "title": "Total Score",
        "title_en": "Total Score",
        "title_ru": "Общий балл",
        "title_uz": "Umumiy ball",
        "description": "Overall call quality score out of 100 points",
        "summary_en": "Total quality assessment score combining all blocks (0-100)",
        "summary_ru": "Общая оценка качества звонка, включающая все блоки (0-100)",
        "summary_uz": "Barcha bloklarni o'z ichiga olgan umumiy sifat baholash bali (0-100)",
        "data_type": "number",
        "icon": "solar:target-bold",
        "color": "#10b981"
    },
    {
        "column_name": "opening_score",
        "title": "Opening",
        "title_en": "Opening",
        "title_ru": "Открытие",
        "title_uz": "Ochilish",
        "description": "Opening and contact establishment score (0-10)",
        "summary_en": "Score for greeting, introduction, and establishing rapport (0-10)",
        "summary_ru": "Оценка приветствия, представления и установления контакта (0-10)",
        "summary_uz": "Salomlashish, tanishish va aloqa o'rnatish bali (0-10)",
        "data_type": "number",
        "icon": "solar:hand-shake-bold",
        "color": "#3b82f6"
    },
    {
        "column_name": "discovery_score",
        "title": "Discovery",
        "title_en": "Discovery",
        "title_ru": "Выявление",
        "title_uz": "Aniqlash",
        "description": "Needs discovery and diagnosis score (0-25)",
        "summary_en": "Score for asking questions, active listening, and understanding needs (0-25)",
        "summary_ru": "Оценка задавания вопросов, активного слушания и понимания потребностей (0-25)",
        "summary_uz": "Savol berish, faol tinglash va ehtiyojlarni tushunish bali (0-25)",
        "data_type": "number",
        "icon": "solar:magnifer-bold",
        "color": "#8b5cf6"
    },
    {
        "column_name": "presentation_score",
        "title": "Presentation",
        "title_en": "Presentation",
        "title_ru": "Презентация",
        "title_uz": "Taqdimot",
        "description": "Solution presentation and personalization score (0-30)",
        "summary_en": "Score for presenting solution, personalization, and value demonstration (0-30)",
        "summary_ru": "Оценка презентации решения, персонализации и демонстрации ценности (0-30)",
        "summary_uz": "Yechim taqdimoti, shaxsiylashtirish va qiymat namoyishi bali (0-30)",
        "data_type": "number",
        "icon": "solar:chart-bold",
        "color": "#f59e0b"
    },
    {
        "column_name": "objection_score",
        "title": "Objection Handling",
        "title_en": "Objection Handling",
        "title_ru": "Работа с возражениями",
        "title_uz": "E'tirozlar bilan ishlash",
        "description": "Objection handling score (0-20)",
        "summary_en": "Score for identifying, addressing, and resolving objections (0-20)",
        "summary_ru": "Оценка выявления, обработки и преодоления возражений (0-20)",
        "summary_uz": "E'tirozlarni aniqlash, hal qilish va bartaraf etish bali (0-20)",
        "data_type": "number",
        "icon": "solar:chat-round-dots-bold",
        "color": "#ef4444"
    },
    {
        "column_name": "closing_score",
        "title": "Closing",
        "title_en": "Closing",
        "title_ru": "Закрытие",
        "title_uz": "Yakunlash",
        "description": "Closing and next steps score (0-15)",
        "summary_en": "Score for call-to-action, next steps, and call closing (0-15)",
        "summary_ru": "Оценка призыва к действию, следующих шагов и закрытия звонка (0-15)",
        "summary_uz": "Harakatga chaqiriq, keyingi qadamlar va qo'ng'iroqni yakunlash bali (0-15)",
        "data_type": "number",
        "icon": "solar:check-circle-bold",
        "color": "#06b6d4"
    }
]


async def create_quality_columns_for_user(user_id: int, username: str):
    """Create default quality assessment columns for a new user"""
    print(f"📊 Creating quality columns for user: {username} (ID: {user_id})")

    async with get_async_db() as session:
        for col in QUALITY_COLUMNS:
            # Check if column already exists (safety check)
            result = await session.execute(
                select(DynamicColumn.id).where(
                    DynamicColumn.column_name == col["column_name"],
                    DynamicColumn.user_id == user_id
                )
            )

            if result.scalar_one_or_none():
                print(f"  ⏭️  {col['column_name']} already exists, skipping...")
                continue

            # Insert quality column
            new_col = DynamicColumn(
                column_name=col["column_name"],
                title=col["title"],
                title_en=col["title_en"],
                title_ru=col["title_ru"],
                title_uz=col["title_uz"],
                description=col["description"],
                summary=col["summary_en"],
                summary_en=col["summary_en"],
                summary_ru=col["summary_ru"],
                summary_uz=col["summary_uz"],
                data_type=col["data_type"],
                list_options=col.get("list_options"),
                is_active=True,
                is_system=True,
                user_id=user_id,
                icon=col["icon"],
                color=col["color"]
            )
            session.add(new_col)

            print(f"  ✅ Created {col['column_name']}: {col['title']}")

    log.info(f"[user:{user_id}] Quality columns created ({username})")
    print(f"✅ Quality columns created successfully!")


def fetch_amocrm_account_info(access_token: str, subdomain: str = None) -> Dict:
    """
    Fetch account info from AmoCRM API.
    If subdomain is not provided, extracts it from the JWT token.

    Returns:
        {
            'subdomain': 'xanavi',
            'account_id': 123456,
            'account_name': 'Xanavi',
            'user_id': 789,
            'base_url': 'https://xanavi.amocrm.ru',
            'base_domain': 'amocrm.ru'
        }

    Raises:
        ValueError: If API call fails
    """
    headers = {"Authorization": f"Bearer {access_token}"}
    import base64
    import json

    # Extract base_domain and subdomain from JWT
    base_domain = 'amocrm.ru'
    jwt_subdomain = None
    try:
        parts = access_token.split('.')
        if len(parts) == 3:
            payload_b64 = parts[1]
            padding = 4 - (len(payload_b64) % 4)
            if padding != 4:
                payload_b64 += '=' * padding
            payload = json.loads(base64.urlsafe_b64decode(payload_b64))
            extracted_domain = payload.get('base_domain')
            if extracted_domain and extracted_domain != 'null' and extracted_domain != 'None':
                base_domain = extracted_domain
            # Extract subdomain from JWT (account_subdomain or subdomain field)
            jwt_subdomain = payload.get('account_subdomain') or payload.get('subdomain')
            print(f"🔍 JWT: base_domain={base_domain}, subdomain={jwt_subdomain}")
    except Exception as e:
        print(f"⚠️  JWT parse warning: {e}, using default: {base_domain}")

    # Use provided subdomain or extracted from JWT
    if not subdomain:
        subdomain = jwt_subdomain
    if not subdomain:
        raise ValueError("Could not determine AmoCRM subdomain. Please provide username (your AmoCRM subdomain).")

    api_url = f"https://{subdomain}.{base_domain}/api/v4/account"
    print(f"🔄 Fetching account from: {api_url}")

    try:
        response = requests.get(api_url, headers=headers, timeout=10)
        print(f"   Status: {response.status_code}")

        if response.status_code == 401:
            raise ValueError("Invalid AmoCRM access token")

        if response.status_code != 200:
            raise ValueError(f"AmoCRM API error: {response.status_code}")

        account_data = response.json()
        base_url = f"https://{subdomain}.{base_domain}"
        print(f"✅ Success! Account: {account_data.get('name')}")

    except requests.RequestException as e:
        raise ValueError(f"Failed to connect to AmoCRM: {str(e)}")

    # Get current user info from account response (no extra request needed!)
    current_user_id = account_data.get('current_user_id')

    return {
        'subdomain': subdomain,  # From parameter
        'account_id': account_data.get('id'),
        'account_name': account_data.get('name'),
        'user_id': current_user_id,
        'user_name': None,  # Skip extra request for speed
        'user_email': None,  # Skip extra request for speed
        'base_url': base_url,  # https://subdomain.base_domain
        'base_domain': base_domain  # amocrm.ru or kommo.com
    }


DEFAULT_OBJECTION_CATEGORIES = [
    {"name": "PRICE", "name_uz": "Narx", "name_ru": "Цена", "name_en": "Price", "color": "#ef4444", "icon": "solar:wallet-money-outline"},
    {"name": "TIME", "name_uz": "Vaqt", "name_ru": "Время", "name_en": "Time", "color": "#f59e0b", "icon": "solar:clock-circle-outline"},
    {"name": "QUALITY", "name_uz": "Sifat", "name_ru": "Качество", "name_en": "Quality", "color": "#10b981", "icon": "solar:verified-check-outline"},
    {"name": "TRUST", "name_uz": "Ishonch", "name_ru": "Доверие", "name_en": "Trust", "color": "#8b5cf6", "icon": "solar:shield-check-outline"},
    {"name": "LOCATION", "name_uz": "Joylashuv", "name_ru": "Локация", "name_en": "Location", "color": "#06b6d4", "icon": "solar:map-point-outline"},
    {"name": "TERMS", "name_uz": "Shartlar", "name_ru": "Условия", "name_en": "Terms", "color": "#ec4899", "icon": "solar:document-text-outline"},
    {"name": "COMPETITOR", "name_uz": "Raqobat", "name_ru": "Конкурент", "name_en": "Competitor", "color": "#f97316", "icon": "solar:users-group-rounded-outline"},
    {"name": "FIT", "name_uz": "Moslik", "name_ru": "Совместимость", "name_en": "Fit", "color": "#64748b", "icon": "solar:hand-shake-outline"},
]


async def _seed_objection_categories(user_id: int):
    """Seed default objection categories for a new user via async ORM."""
    from backend.db.models.objection import ObjectionCategory

    async with get_async_db() as session:
        for cat in DEFAULT_OBJECTION_CATEGORIES:
            existing = await session.execute(
                select(ObjectionCategory.id).where(
                    ObjectionCategory.user_id == user_id,
                    ObjectionCategory.name == cat["name"]
                )
            )
            if not existing.first():
                session.add(ObjectionCategory(
                    user_id=user_id,
                    is_system=True,
                    total_count=0,
                    avg_score=0.0,
                    **cat
                ))


async def register_user(password: str, amocrm_token: str, username: str = None) -> Tuple[int, str, str]:
    """
    Register new user. Username is auto-extracted from AmoCRM token (subdomain).

    Args:
        password: Password (min 6 chars)
        amocrm_token: AmoCRM access token
        username: Optional override (if not provided, extracted from token)

    Returns:
        (user_id, jwt_token, username)

    Raises:
        ValueError: If validation fails or username exists
    """
    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters")

    if not amocrm_token:
        raise ValueError("AmoCRM access token is required")

    # Fetch and validate AmoCRM account info (run in thread to avoid blocking event loop)
    print(f"🔍 Validating AmoCRM token...")
    import asyncio
    account_info = await asyncio.to_thread(fetch_amocrm_account_info, amocrm_token, username)
    username = account_info['subdomain']  # Use extracted subdomain as username
    log.info(f"Registration: AmoCRM validated subdomain={username}, account={account_info['account_name']}")
    print(f"✅ AmoCRM validated: {username} (Account: {account_info['account_name']})")

    if not username or len(username) < 3:
        raise ValueError("Could not determine username from AmoCRM token")

    async with get_async_db() as session:
        # Check if username exists
        result = await session.execute(
            select(User.id).where(User.username == username)
        )
        if result.scalar_one_or_none():
            raise ValueError("Username already exists")

        # Get datacenter with least users (load balancing)
        datacenter = await get_least_used_datacenter()

        # Insert user with AmoCRM data and datacenter
        new_user = User(
            username=username,
            password_hash=password,
            amocrm_token=amocrm_token,
            amocrm_domain=account_info['subdomain'],
            amocrm_account_id=account_info['account_id'],
            amocrm_user_id=account_info['user_id'],
            created_at=int(datetime.now().timestamp()),
            datacenter=datacenter
        )
        session.add(new_user)
        await session.flush()

        user_id = new_user.id
        log.info(f"[user:{user_id}] Registered: {username} (domain: {account_info['subdomain']})")
        print(f"✅ User registered: {username} (ID: {user_id}, Domain: {account_info['subdomain']})")

    # Create default quality columns for the new user
    await create_quality_columns_for_user(user_id, username)

    # Objection categories are NOT seeded here — they are auto-discovered
    # from the first 150 calls (Phase 2 of ObjectionAnalyzer)
    print(f"ℹ️ Objection categories will be auto-discovered after 150 calls")

    # Generate JWT AFTER database commit
    jwt_token = generate_jwt(user_id, username)
    return user_id, jwt_token, username


async def register_demo_user(username: str, password: str, folder_path: str) -> Tuple[int, str, int]:
    """
    Register demo user with local folder instead of AmoCRM

    Args:
        username: Username (min 3 chars)
        password: Password (min 6 chars)
        folder_path: Path to audio files folder

    Returns:
        (user_id, jwt_token, total_files)

    Raises:
        ValueError: If validation fails
    """
    from pathlib import Path

    # Validate
    if not username or len(username) < 3:
        raise ValueError("Username must be at least 3 characters")

    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters")

    if not folder_path:
        raise ValueError("Folder path is required")

    # Check folder exists
    folder = Path(folder_path)
    if not folder.exists():
        raise ValueError(f"Folder not found: {folder_path}")

    # Count audio files
    audio_extensions = {'.mp3', '.m4a', '.wav', '.ogg', '.webm'}
    audio_files = [f for f in folder.iterdir() if f.suffix.lower() in audio_extensions]
    total_files = len(audio_files)

    if total_files == 0:
        raise ValueError(f"No audio files found in: {folder_path}")

    print(f"📁 Demo folder: {folder_path}")
    print(f"🎵 Audio files: {total_files}")

    async with get_async_db() as session:
        # Check if username exists
        result = await session.execute(
            select(User.id).where(User.username == username)
        )
        if result.scalar_one_or_none():
            raise ValueError("Username already exists")

        # Get datacenter with least users (load balancing)
        datacenter = await get_least_used_datacenter()

        # Insert demo user (with special "DEMO" token and folder path as domain)
        new_user = User(
            username=username,
            password_hash=password,
            amocrm_token="DEMO_MODE",
            amocrm_domain=folder_path,
            amocrm_account_id=0,
            amocrm_user_id=0,
            created_at=int(datetime.now().timestamp()),
            datacenter=datacenter
        )
        session.add(new_user)
        await session.flush()

        user_id = new_user.id
        print(f"✅ Demo user registered: {username} (ID: {user_id})")

    # Create default quality columns for the new user
    await create_quality_columns_for_user(user_id, username)

    # Create default objection categories for the new user
    try:
        from backend.migrations.add_objection_tables import seed_default_categories
        seed_default_categories(user_id)
        print(f"✅ Objection categories seeded for demo user {user_id}")
    except Exception as e:
        print(f"⚠️ Failed to seed objection categories: {e}")

    # Generate JWT
    jwt_token = generate_jwt(user_id, username)
    return user_id, jwt_token, total_files


async def login_user(username: str, password: str) -> Tuple[Dict, str]:
    """
    Login user with username and password
    Refreshes AmoCRM account info if needed

    Args:
        username: Username
        password: Password

    Returns:
        (user_dict, jwt_token)

    Raises:
        ValueError: If credentials are invalid
    """
    async with get_async_db() as session:
        # Get user
        result = await session.execute(
            select(User).where(User.username == username)
        )
        user_obj = result.scalar_one_or_none()

        if not user_obj:
            raise ValueError("Invalid username or password")

        if not user_obj.is_active:
            raise ValueError("Account is disabled")

        # Check password (plain text comparison)
        if user_obj.password_hash != password:
            raise ValueError("Invalid username or password")

        # Skip AmoCRM refresh for demo users
        if user_obj.amocrm_token == 'DEMO_MODE':
            print(f"🎭 Demo user login: {username}")
            user_obj.last_login = int(datetime.now().timestamp())
            await session.flush()

            user_dict = {
                'id': user_obj.id,
                'username': user_obj.username,
                'amocrm_domain': user_obj.amocrm_domain,
                'amocrm_account_id': user_obj.amocrm_account_id,
                'is_demo': True
            }
            jwt_token = generate_jwt(user_obj.id, user_obj.username)
            return user_dict, jwt_token

        # Refresh AmoCRM account info on login (run in thread to avoid blocking)
        try:
            print(f"🔍 Refreshing AmoCRM info for subdomain: {username}")
            import asyncio
            account_info = await asyncio.to_thread(
                fetch_amocrm_account_info, user_obj.amocrm_token, username
            )

            # Update AmoCRM data in DB
            user_obj.amocrm_domain = account_info['subdomain']
            user_obj.amocrm_account_id = account_info['account_id']
            user_obj.amocrm_user_id = account_info['user_id']
            user_obj.last_login = int(datetime.now().timestamp())
            await session.flush()

            # Invalidate cache since we updated amocrm_domain (P0.3 optimization)
            invalidate_user_cache(user_obj.id)

            print(f"✅ AmoCRM info refreshed: {account_info['subdomain']} (Account: {account_info['account_name']})")

            # Use refreshed data
            amocrm_domain = account_info['subdomain']
            amocrm_account_id = account_info['account_id']

        except ValueError as e:
            # If token invalid, keep old data but update last_login
            print(f"⚠️  Failed to refresh AmoCRM info: {e}")
            user_obj.last_login = int(datetime.now().timestamp())
            await session.flush()

            amocrm_domain = user_obj.amocrm_domain
            amocrm_account_id = user_obj.amocrm_account_id

        user_dict = {
            'id': user_obj.id,
            'username': user_obj.username,
            'amocrm_domain': amocrm_domain,
            'amocrm_account_id': amocrm_account_id
        }

        print(f"✅ User logged in: {username} (ID: {user_obj.id}, Domain: {amocrm_domain})")

    # Generate JWT AFTER database operations
    jwt_token = generate_jwt(user_dict['id'], user_dict['username'])
    return user_dict, jwt_token


def generate_jwt(user_id: int, username: str) -> str:
    """Generate JWT token"""
    payload = {
        'user_id': user_id,
        'username': username,
        'exp': datetime.utcnow() + timedelta(days=JWT_EXPIRATION_DAYS),
        'iat': datetime.utcnow()
    }

    # PyJWT 2.x returns string directly
    token = jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)

    # Handle both PyJWT 1.x (returns bytes) and 2.x (returns str)
    if isinstance(token, bytes):
        return token.decode('utf-8')
    return token


def verify_jwt(token: str) -> Dict:
    """
    Verify JWT token

    Returns:
        Payload dict with user_id and username

    Raises:
        ValueError: If token is invalid or expired
    """
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise ValueError("Token has expired")
    except jwt.InvalidTokenError:
        raise ValueError("Invalid token")


async def decode_token(token: str) -> Dict:
    """
    Decode and verify JWT token, return user dict.

    Used by WebSocket authentication where we need user info.

    Returns:
        Dict with 'id', 'username', and other user info

    Raises:
        ValueError: If token is invalid or expired
    """
    payload = verify_jwt(token)
    user_id = payload.get('user_id')

    if not user_id:
        raise ValueError("Invalid token: no user_id")

    # Get full user info
    user = await get_user_by_id(user_id)
    if not user:
        raise ValueError("User not found")

    if not user.get('is_active', True):
        raise ValueError("User account is disabled")

    return user


def invalidate_user_cache(user_id: Optional[int] = None):
    """
    Invalidate user cache

    Args:
        user_id: Specific user ID to invalidate, or None to clear entire cache

    Usage:
        invalidate_user_cache(5)  # Clear cache for user 5
        invalidate_user_cache()   # Clear entire cache
    """
    if user_id is None:
        # Clear entire cache
        _user_cache.clear()
        # print(f"🧹 Cleared entire user cache")
    elif user_id in _user_cache:
        # Clear specific user
        del _user_cache[user_id]
        # print(f"🧹 Cleared cache for user {user_id}")


async def get_user_by_id(user_id: int) -> Optional[Dict]:
    """
    Get user by ID with in-memory caching (P0.3 optimization)

    Cache TTL: 5 minutes
    Expected performance gain: 80-90% reduction in DB queries for active users
    """
    current_time = time.time()

    # Check cache first
    if user_id in _user_cache:
        cached_entry = _user_cache[user_id]
        cache_age = current_time - cached_entry['timestamp']

        # Return cached data if still fresh
        if cache_age < USER_CACHE_TTL:
            # print(f"🎯 Cache HIT: user {user_id} (age: {cache_age:.1f}s)")
            return cached_entry['data']
        else:
            # print(f"⏰ Cache EXPIRED: user {user_id} (age: {cache_age:.1f}s)")
            pass

    # Cache miss or expired - query database
    # print(f"💾 Cache MISS: user {user_id}, querying DB...")

    async with get_async_db() as session:
        result = await session.execute(
            select(User).where(User.id == user_id)
        )
        user_obj = result.scalar_one_or_none()

        if not user_obj:
            return None

        user_dict = {
            'id': user_obj.id,
            'username': user_obj.username,
            'amocrm_domain': user_obj.amocrm_domain,
            'is_active': user_obj.is_active,
            'datacenter': user_obj.datacenter
        }

        # Update cache
        _user_cache[user_id] = {
            'data': user_dict,
            'timestamp': current_time
        }

        return user_dict


async def get_user_token(user_id: int) -> str:
    """
    Get user's AmoCRM token

    Args:
        user_id: User ID

    Returns:
        AmoCRM access token

    Raises:
        ValueError: If user not found
    """
    async with get_async_db() as session:
        result = await session.execute(
            select(User.amocrm_token, User.is_active).where(User.id == user_id)
        )
        row = result.one_or_none()

        if not row:
            raise ValueError("User not found")

        if not row.is_active:
            raise ValueError("User account is disabled")

        return row.amocrm_token


if __name__ == "__main__":
    import asyncio

    async def test():
        print("🧪 Testing auth system...")

        try:
            # Register test user
            user_id, token = await register_user("testuser", "password123", "test_token_123")
            print(f"✅ Registered: user_id={user_id}, token={token[:50]}...")

            # Login
            user, login_token = await login_user("testuser", "password123")
            print(f"✅ Logged in: {user}")

            # Verify token
            payload = verify_jwt(login_token)
            print(f"✅ Token verified: {payload}")

            # Get token
            amocrm_token = await get_user_token(user_id)
            print(f"✅ AmoCRM token: {amocrm_token}")

        except ValueError as e:
            print(f"❌ Error: {e}")

    asyncio.run(test())
