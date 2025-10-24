#!/usr/bin/env python3
"""
Simple Authentication System
- Plain text password and token storage
- JWT for session management
"""

import os
import sqlite3
import requests
from datetime import datetime, timedelta
from typing import Optional, Dict, Tuple
from dotenv import load_dotenv
import jwt

load_dotenv()

DB_PATH = "main.db"
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "default-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_DAYS = 7


def get_db():
    """Get database connection"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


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

    # Generate JWT AFTER database commit
    jwt_token = generate_jwt(user_id, username)
    return user_id, jwt_token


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


def get_user_by_id(user_id: int) -> Optional[Dict]:
    """Get user by ID"""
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

        return dict(user)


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
