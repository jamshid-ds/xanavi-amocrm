#!/usr/bin/env python3
"""
Simple Authentication System
- Plain text password and token storage
- JWT for session management
"""

import os
import sqlite3
import requests
import time
from datetime import datetime, timedelta
from typing import Optional, Dict, Tuple
from dotenv import load_dotenv
import jwt

load_dotenv()

DB_PATH = "main.db"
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


def get_db():
    """Get database connection"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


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
        "list_options": '["call", "instagram"]',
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


def create_quality_columns_for_user(user_id: int, username: str):
    """Create default quality assessment columns for a new user"""
    print(f"📊 Creating quality columns for user: {username} (ID: {user_id})")

    with get_db() as conn:
        cursor = conn.cursor()

        for col in QUALITY_COLUMNS:
            # Check if column already exists (safety check)
            cursor.execute("""
                SELECT id FROM dynamic_columns
                WHERE column_name = ? AND user_id = ?
            """, (col["column_name"], user_id))

            if cursor.fetchone():
                print(f"  ⏭️  {col['column_name']} already exists, skipping...")
                continue

            # Insert quality column
            cursor.execute("""
                INSERT INTO dynamic_columns (
                    column_name, title, title_en, title_ru, title_uz, description,
                    summary, summary_en, summary_ru, summary_uz,
                    data_type, list_options, is_active, is_system,
                    user_id, icon, color
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
            """, (
                col["column_name"],
                col["title"],
                col["title_en"],
                col["title_ru"],
                col["title_uz"],
                col["description"],
                col["summary_en"],  # Default to English
                col["summary_en"],
                col["summary_ru"],
                col["summary_uz"],
                col["data_type"],
                col.get("list_options"),  # For list type columns (like source_type)
                user_id,
                col["icon"],
                col["color"]
            ))

            print(f"  ✅ Created {col['column_name']}: {col['title']}")

        conn.commit()
        print(f"✅ Quality columns created successfully!")


def fetch_amocrm_account_info(access_token: str, subdomain: str) -> Dict:
    """
    Fetch account info from AmoCRM API
    Tries both kommo.com and amocrm.ru domains

    Returns:
        {
            'subdomain': 'xanavi',
            'account_id': 123456,
            'account_name': 'Xanavi',
            'user_id': 789,  # current user ID from API
            'user_name': 'Admin User',
            'user_email': 'admin@xanavi.com'
        }

    Raises:
        ValueError: If API call fails
    """
    # Headers for API requests
    headers = {"Authorization": f"Bearer {access_token}"}
    import base64
    import json

    # Extract base_domain from JWT
    base_domain = 'amocrm.ru'  # Default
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
            print(f"🔍 JWT base_domain: {base_domain}")
    except Exception as e:
        print(f"⚠️  JWT parse warning: {e}, using default: {base_domain}")

    # Build API URL using subdomain parameter
    # Format: https://{subdomain}.{base_domain}/api/v4/account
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


def register_user(username: str, password: str, amocrm_token: str) -> Tuple[int, str]:
    """
    Register new user with plain text storage
    Validates AmoCRM token and fetches account info

    Args:
        username: Username (min 3 chars)
        password: Password (min 6 chars)
        amocrm_token: AmoCRM access token

    Returns:
        (user_id, jwt_token)

    Raises:
        ValueError: If validation fails or username exists
    """
    # Validate
    if not username or len(username) < 3:
        raise ValueError("Username must be at least 3 characters")

    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters")

    if not amocrm_token:
        raise ValueError("AmoCRM access token is required")

    # Fetch and validate AmoCRM account info (username = subdomain)
    print(f"🔍 Validating AmoCRM token for subdomain: {username}")
    account_info = fetch_amocrm_account_info(amocrm_token, subdomain=username)
    print(f"✅ AmoCRM validated: {account_info['subdomain']} (Account: {account_info['account_name']})")

    with get_db() as conn:
        cursor = conn.cursor()

        # Check if username exists
        cursor.execute("SELECT id FROM users WHERE username = ?", (username,))
        if cursor.fetchone():
            raise ValueError("Username already exists")

        # Insert user with AmoCRM data
        cursor.execute("""
            INSERT INTO users (
                username, password_hash, amocrm_token,
                amocrm_domain, amocrm_account_id, amocrm_user_id,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            username,
            password,
            amocrm_token,
            account_info['subdomain'],
            account_info['account_id'],
            account_info['user_id'],
            int(datetime.now().timestamp())
        ))

        user_id = cursor.lastrowid
        conn.commit()

        print(f"✅ User registered: {username} (ID: {user_id}, Domain: {account_info['subdomain']})")

    # Create default quality columns for the new user
    create_quality_columns_for_user(user_id, username)

    # Generate JWT AFTER database commit
    jwt_token = generate_jwt(user_id, username)
    return user_id, jwt_token


def register_demo_user(username: str, password: str, folder_path: str) -> Tuple[int, str, int]:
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
    import os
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

    with get_db() as conn:
        cursor = conn.cursor()

        # Check if username exists
        cursor.execute("SELECT id FROM users WHERE username = ?", (username,))
        if cursor.fetchone():
            raise ValueError("Username already exists")

        # Insert demo user (with special "DEMO" token and folder path as domain)
        cursor.execute("""
            INSERT INTO users (
                username, password_hash, amocrm_token,
                amocrm_domain, amocrm_account_id, amocrm_user_id,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            username,
            password,
            "DEMO_MODE",  # Special marker for demo mode
            folder_path,  # Store folder path in domain field
            0,  # No account ID
            0,  # No user ID
            int(datetime.now().timestamp())
        ))

        user_id = cursor.lastrowid
        conn.commit()

        print(f"✅ Demo user registered: {username} (ID: {user_id})")

    # Create default quality columns for the new user
    create_quality_columns_for_user(user_id, username)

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


def login_user(username: str, password: str) -> Tuple[Dict, str]:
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
    with get_db() as conn:
        cursor = conn.cursor()

        # Get user
        cursor.execute("""
            SELECT id, username, password_hash, amocrm_token, amocrm_domain,
                   amocrm_account_id, amocrm_user_id, is_active
            FROM users
            WHERE username = ?
        """, (username,))

        user = cursor.fetchone()

        if not user:
            raise ValueError("Invalid username or password")

        if not user['is_active']:
            raise ValueError("Account is disabled")

        # Check password (plain text comparison)
        if user['password_hash'] != password:
            raise ValueError("Invalid username or password")

        # Skip AmoCRM refresh for demo users
        if user['amocrm_token'] == 'DEMO_MODE':
            print(f"🎭 Demo user login: {username}")
            cursor.execute("""
                UPDATE users SET last_login = ? WHERE id = ?
            """, (int(datetime.now().timestamp()), user['id']))
            conn.commit()

            user_dict = {
                'id': user['id'],
                'username': user['username'],
                'amocrm_domain': user['amocrm_domain'],
                'amocrm_account_id': user['amocrm_account_id'],
                'is_demo': True
            }
            jwt_token = generate_jwt(user['id'], user['username'])
            return user_dict, jwt_token

        # Refresh AmoCRM account info on login (username = subdomain)
        try:
            print(f"🔍 Refreshing AmoCRM info for subdomain: {username}")
            account_info = fetch_amocrm_account_info(user['amocrm_token'], subdomain=username)

            # Update AmoCRM data in DB
            cursor.execute("""
                UPDATE users
                SET amocrm_domain = ?, amocrm_account_id = ?, amocrm_user_id = ?, last_login = ?
                WHERE id = ?
            """, (
                account_info['subdomain'],
                account_info['account_id'],
                account_info['user_id'],
                int(datetime.now().timestamp()),
                user['id']
            ))
            conn.commit()

            # Invalidate cache since we updated amocrm_domain (P0.3 optimization)
            invalidate_user_cache(user['id'])

            print(f"✅ AmoCRM info refreshed: {account_info['subdomain']} (Account: {account_info['account_name']})")

            # Use refreshed data
            amocrm_domain = account_info['subdomain']
            amocrm_account_id = account_info['account_id']

        except ValueError as e:
            # If token invalid, keep old data but update last_login
            print(f"⚠️  Failed to refresh AmoCRM info: {e}")
            cursor.execute("""
                UPDATE users SET last_login = ? WHERE id = ?
            """, (int(datetime.now().timestamp()), user['id']))
            conn.commit()

            amocrm_domain = user['amocrm_domain']
            amocrm_account_id = user['amocrm_account_id']

        user_dict = {
            'id': user['id'],
            'username': user['username'],
            'amocrm_domain': amocrm_domain,
            'amocrm_account_id': amocrm_account_id
        }

        print(f"✅ User logged in: {username} (ID: {user['id']}, Domain: {amocrm_domain})")

    # Generate JWT AFTER database operations
    jwt_token = generate_jwt(user['id'], user['username'])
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


def decode_token(token: str) -> Dict:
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
    user = get_user_by_id(user_id)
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


def get_user_by_id(user_id: int) -> Optional[Dict]:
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

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT id, username, amocrm_domain, is_active
            FROM users
            WHERE id = ?
        """, (user_id,))

        user = cursor.fetchone()
        if not user:
            return None

        user_dict = dict(user)

        # Update cache
        _user_cache[user_id] = {
            'data': user_dict,
            'timestamp': current_time
        }

        return user_dict


def get_user_token(user_id: int) -> str:
    """
    Get user's AmoCRM token

    Args:
        user_id: User ID

    Returns:
        AmoCRM access token

    Raises:
        ValueError: If user not found
    """
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT amocrm_token, is_active
            FROM users
            WHERE id = ?
        """, (user_id,))

        user = cursor.fetchone()

        if not user:
            raise ValueError("User not found")

        if not user['is_active']:
            raise ValueError("User account is disabled")

        return user['amocrm_token']


if __name__ == "__main__":
    # Test
    print("🧪 Testing auth system...")

    try:
        # Register test user
        user_id, token = register_user("testuser", "password123", "test_token_123")
        print(f"✅ Registered: user_id={user_id}, token={token[:50]}...")

        # Login
        user, login_token = login_user("testuser", "password123")
        print(f"✅ Logged in: {user}")

        # Verify token
        payload = verify_jwt(login_token)
        print(f"✅ Token verified: {payload}")

        # Get token
        amocrm_token = get_user_token(user_id)
        print(f"✅ AmoCRM token: {amocrm_token}")

    except ValueError as e:
        print(f"❌ Error: {e}")
