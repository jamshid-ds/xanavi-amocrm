#!/usr/bin/env python3
"""
AmoCRM Sync Service
Manages custom fields synchronization between admin panel and AmoCRM
"""

import os
import requests
import time
import threading
import asyncio
from typing import Dict, List, Optional, Any
from dotenv import load_dotenv
from collections import deque

load_dotenv()

AMOCRM_ACCESS_TOKEN = os.getenv("AMOCRM_ACCESS_TOKEN")
AMOCRM_DOMAIN = os.getenv("AMOCRM_DOMAIN", "xanavi")


class RateLimiter:
    """
    Rate limiter for AmoCRM API - 50 requests/minute limit
    We use 45 requests/minute to be safe

    SYNC version for backward compatibility
    """
    def __init__(self, max_requests: int = 45, time_window: int = 60):
        self.max_requests = max_requests
        self.time_window = time_window  # seconds
        self.requests = deque()
        self.lock = threading.Lock()

    def wait_if_needed(self):
        """Wait if rate limit would be exceeded (SYNC)"""
        with self.lock:
            now = time.time()

            # Remove old requests outside time window
            while self.requests and self.requests[0] < now - self.time_window:
                self.requests.popleft()

            # If at limit, wait
            if len(self.requests) >= self.max_requests:
                sleep_time = self.requests[0] + self.time_window - now
                if sleep_time > 0:
                    print(f"⏳ Rate limit: waiting {sleep_time:.1f}s...")
                    time.sleep(sleep_time)
                    # Clean up old requests after waiting
                    while self.requests and self.requests[0] < time.time() - self.time_window:
                        self.requests.popleft()

            # Record this request
            self.requests.append(time.time())


class AsyncRateLimiter:
    """
    ASYNC Rate limiter for AmoCRM API - safe for parallel async operations
    """
    def __init__(self, max_requests: int = 45, time_window: int = 60):
        self.max_requests = max_requests
        self.time_window = time_window
        self.requests = deque()
        self.lock = asyncio.Lock()

    async def wait_if_needed(self):
        """Wait if rate limit would be exceeded (ASYNC)"""
        async with self.lock:
            now = time.time()

            # Remove old requests outside time window
            while self.requests and self.requests[0] < now - self.time_window:
                self.requests.popleft()

            # If at limit, wait
            if len(self.requests) >= self.max_requests:
                sleep_time = self.requests[0] + self.time_window - now
                if sleep_time > 0:
                    print(f"⏳ AmoCRM rate limit: waiting {sleep_time:.1f}s (45/min limit)...")
                    await asyncio.sleep(sleep_time)
                    # Clean up old requests after waiting
                    while self.requests and self.requests[0] < time.time() - self.time_window:
                        self.requests.popleft()

            # Record this request
            self.requests.append(time.time())


class AmoCRMSyncService:
    """Service for syncing custom fields with AmoCRM"""

    def __init__(self, token: str = None, domain: str = None):
        # Use provided token/domain or fall back to env variables (for backward compatibility)
        self.domain = domain or AMOCRM_DOMAIN
        self.token = token or AMOCRM_ACCESS_TOKEN

        if not self.token:
            raise ValueError("AmoCRM token is required")

        self.base_url = f"https://{self.domain}.amocrm.ru/api/v4"
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }

        # Rate limiter - 45 req/min (AmoCRM limit is 50)
        self.rate_limiter = RateLimiter(max_requests=45, time_window=60)

    def create_custom_field(
        self,
        column_name: str,
        title: str,
        data_type: str,
        list_options: Optional[List[str]] = None
    ) -> Optional[int]:
        """
        Create custom field in AmoCRM leads

        Args:
            column_name: Field code (unique identifier)
            title: Display name
            data_type: text, number, boolean, list
            list_options: Options for list type

        Returns:
            field_id or None if failed
        """
        # Map our types to AmoCRM types
        type_mapping = {
            "text": "text",
            "number": "numeric",
            "boolean": "checkbox",
            "list": "select",
            "date": "date"
        }

        amocrm_type = type_mapping.get(data_type, "text")

        # AmoCRM code validation: only uppercase letters, numbers, underscore
        # Remove all invalid characters
        import re
        sanitized_code = re.sub(r'[^A-Z0-9_]', '_', column_name.upper())
        # Remove consecutive underscores
        sanitized_code = re.sub(r'_+', '_', sanitized_code)
        # Remove leading/trailing underscores
        sanitized_code = sanitized_code.strip('_')
        # Ensure minimum length
        if len(sanitized_code) < 3:
            sanitized_code = f"{sanitized_code}_FLD"

        payload = {
            "name": title,
            "type": amocrm_type,
            "sort": 500
        }

        # Only add code if it's valid
        if sanitized_code and len(sanitized_code) >= 3:
            payload["code"] = sanitized_code

        # For select type, add enums
        if amocrm_type == "select" and list_options:
            payload["enums"] = [
                {"value": option, "sort": idx * 10}
                for idx, option in enumerate(list_options)
            ]

        try:
            url = f"{self.base_url}/leads/custom_fields"
            print(f"🔍 Creating AmoCRM field: {title}")
            print(f"   Payload: {payload}")

            # Rate limiting
            self.rate_limiter.wait_if_needed()

            response = requests.post(
                url,
                headers=self.headers,
                json=[payload],  # AmoCRM expects array
                timeout=30
            )

            if response.status_code in [200, 201]:
                data = response.json()
                embedded = data.get("_embedded", {})
                custom_fields = embedded.get("custom_fields", [])

                if custom_fields:
                    field_id = custom_fields[0].get("id")
                    actual_code = custom_fields[0].get("code", sanitized_code)
                    print(f"✅ Created AmoCRM field: {title}")
                    print(f"   Field ID: {field_id}, Code: {actual_code}")
                    return field_id
                else:
                    print(f"⚠️  No field_id in response for {title}")
                    return None
            else:
                # If code validation error, try without code (let AmoCRM generate it)
                if response.status_code == 400 and ("code" in response.text.lower() or "notsupportedchoice" in response.text.lower()):
                    print(f"⚠️  AmoCRM doesn't accept custom code. Retrying without code...")

                    # Remove code from payload
                    payload_no_code = {k: v for k, v in payload.items() if k != "code"}

                    # Rate limiting
                    self.rate_limiter.wait_if_needed()

                    retry_response = requests.post(
                        url,
                        headers=self.headers,
                        json=[payload_no_code],
                        timeout=30
                    )

                    if retry_response.status_code in [200, 201]:
                        data = retry_response.json()
                        custom_fields = data.get("_embedded", {}).get("custom_fields", [])
                        if custom_fields:
                            field_id = custom_fields[0].get("id")
                            auto_code = custom_fields[0].get("code", "AUTO")
                            print(f"✅ Created AmoCRM field: {title}")
                            print(f"   Field ID: {field_id}, Code: {auto_code or 'auto-generated'}")
                            return field_id

                    # If still failing, try to find existing field
                    print(f"   🔍 Checking for existing field by name...")
                    existing = self._find_field_by_name(title)
                    if existing:
                        print(f"   ✅ Found existing field: {existing}")
                        return existing

                    print(f"   ❌ Failed to create field after retry")
                    return None
                else:
                    # Other errors (not code-related)
                    print(f"❌ Failed to create AmoCRM field: {response.status_code}")
                    print(f"   Response: {response.text}")
                    return None

        except Exception as e:
            print(f"❌ Error creating AmoCRM field '{title}': {e}")
            return None

    def _find_field_by_name(self, title: str) -> Optional[int]:
        """Find custom field by name"""
        try:
            url = f"{self.base_url}/leads/custom_fields"

            # Rate limiting
            self.rate_limiter.wait_if_needed()

            response = requests.get(url, headers=self.headers, timeout=30)

            if response.status_code == 200:
                data = response.json()
                fields = data.get("_embedded", {}).get("custom_fields", [])

                for field in fields:
                    if field.get("name") == title:
                        return field.get("id")

            return None
        except:
            return None

    def delete_custom_field(self, field_id: int) -> bool:
        """
        Delete custom field from AmoCRM

        Args:
            field_id: AmoCRM field ID

        Returns:
            True if successful
        """
        try:
            url = f"{self.base_url}/leads/custom_fields/{field_id}"

            # Rate limiting
            self.rate_limiter.wait_if_needed()

            response = requests.delete(
                url,
                headers=self.headers,
                timeout=30
            )

            if response.status_code == 204:
                print(f"✅ Deleted AmoCRM field: {field_id}")
                return True
            else:
                print(f"⚠️  Failed to delete field {field_id}: {response.status_code}")
                return False

        except Exception as e:
            print(f"❌ Error deleting AmoCRM field {field_id}: {e}")
            return False

    def update_lead_fields(
        self,
        lead_id: int,
        field_values: List[Dict[str, Any]],
        field_types: Optional[Dict[int, str]] = None
    ) -> bool:
        """
        Update custom field values on a lead

        Args:
            lead_id: AmoCRM lead ID
            field_values: [{"field_id": 123, "value": "BYD", "field_type": "text"}, ...]
            field_types: Optional dict mapping field_id to field_type

        Returns:
            True if successful
        """
        # Build custom_fields_values array
        custom_fields_values = []

        for field_value in field_values:
            field_id = field_value.get("field_id")
            value = field_value.get("value")
            field_type = field_value.get("field_type")  # Get field type from field_value

            # If field_type not provided in field_value, try field_types dict
            if not field_type and field_types:
                field_type = field_types.get(field_id)

            if field_id and value is not None:
                # Convert value based on field type
                if field_type == 'checkbox' or field_type == 'boolean':
                    # For checkbox/boolean: convert to actual boolean
                    if isinstance(value, str):
                        value_lower = value.lower().strip().rstrip(',').rstrip('.')
                        # TRUE values: English, Russian, Uzbek
                        if value_lower in ['true', '1', 'yes', 'да', 'ha', 'yes,', 'да,', 'ha,']:
                            value = True
                        # FALSE values: English, Russian, Uzbek
                        elif value_lower in ['false', '0', 'no', 'нет', "yo'q", 'yoq', 'no,', 'нет,', "yo'q,", 'yoq,']:
                            value = False
                        elif value == '-':
                            continue  # Skip "-" values for booleans
                        else:
                            # Unknown value, skip
                            print(f"⚠️  Invalid boolean value '{value}' for field {field_id}, skipping")
                            continue
                    elif isinstance(value, bool):
                        pass  # Already boolean
                    else:
                        # Try to convert to boolean
                        value = bool(value)

                elif isinstance(value, str):
                    # For text fields: truncate if too long (AmoCRM text limit is 256 chars)
                    if len(value) > 256:
                        value = value[:253] + "..."

                custom_fields_values.append({
                    "field_id": field_id,
                    "values": [{"value": value}]
                })

        if not custom_fields_values:
            print(f"⚠️  No values to update for lead {lead_id}")
            return False

        payload = {
            "custom_fields_values": custom_fields_values
        }

        try:
            url = f"{self.base_url}/leads/{lead_id}"

            # Retry logic for rate limiting (429)
            max_retries = 3
            for attempt in range(max_retries):
                # Rate limiting
                self.rate_limiter.wait_if_needed()

                response = requests.patch(
                    url,
                    headers=self.headers,
                    json=payload,
                    timeout=30
                )

                if response.status_code == 200:
                    if attempt > 0:
                        print(f"✅ Updated {len(custom_fields_values)} fields for lead {lead_id} (retry {attempt})")
                    else:
                        print(f"✅ Updated {len(custom_fields_values)} fields for lead {lead_id}")
                    return True

                elif response.status_code == 429:
                    # Rate limit hit, wait and retry
                    if attempt < max_retries - 1:
                        wait_time = (attempt + 1) * 2  # Exponential backoff: 2s, 4s, 6s
                        print(f"⏳ Rate limit (429), waiting {wait_time}s before retry {attempt + 1}/{max_retries}...")
                        time.sleep(wait_time)
                        continue
                    else:
                        print(f"❌ Failed to update lead {lead_id}: 429 (max retries reached)")
                        return False

                else:
                    # Other errors - don't retry
                    print(f"❌ Failed to update lead {lead_id}: {response.status_code}")
                    print(f"   Response: {response.text}")
                    return False

            return False

        except Exception as e:
            print(f"❌ Error updating lead {lead_id}: {e}")
            return False

    def get_custom_fields(self) -> List[Dict]:
        """
        Get all custom fields for leads

        Returns:
            List of field definitions
        """
        try:
            url = f"{self.base_url}/leads/custom_fields"

            # Rate limiting
            self.rate_limiter.wait_if_needed()

            response = requests.get(
                url,
                headers=self.headers,
                timeout=30
            )

            if response.status_code == 200:
                data = response.json()
                embedded = data.get("_embedded", {})
                return embedded.get("custom_fields", [])
            else:
                print(f"❌ Failed to fetch fields: {response.status_code}")
                return []

        except Exception as e:
            print(f"❌ Error fetching fields: {e}")
            return []

    def get_users(self) -> List[Dict]:
        """
        Get all users (operators) from AmoCRM

        Returns:
            List of users with id, name, email
        """
        try:
            url = f"{self.base_url}/users"
            response = requests.get(
                url,
                headers=self.headers,
                timeout=30
            )

            if response.status_code == 200:
                data = response.json()
                embedded = data.get("_embedded", {})
                users = embedded.get("users", [])

                # Format users for easy consumption
                return [
                    {
                        "id": user.get("id"),
                        "name": user.get("name"),
                        "email": user.get("email"),
                        "lang": user.get("lang"),
                    }
                    for user in users
                ]
            else:
                print(f"❌ Failed to fetch users: {response.status_code}")
                return []

        except Exception as e:
            print(f"❌ Error fetching users: {e}")
            return []


def get_amocrm_sync(user_id: int = None) -> AmoCRMSyncService:
    """
    Get AmoCRM sync service instance with user-specific token

    Args:
        user_id: User ID to fetch AmoCRM token from database. If None, uses env variable token.

    Returns:
        AmoCRMSyncService instance
    """
    if user_id is not None:
        # Fetch user's AmoCRM token from database via async ORM
        import asyncio
        from backend.db import get_async_db
        from backend.db.models.user import User
        from sqlalchemy import select

        async def _fetch_user():
            async with get_async_db() as session:
                result = await session.execute(
                    select(User.amocrm_token, User.amocrm_domain)
                    .where(User.id == user_id)
                )
                return result.first()

        # This function is called from sync context (e.g. call_updater thread)
        # Use new event loop in thread if needed
        try:
            asyncio.get_running_loop()
            # Already in async loop — run in new thread
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                user_data = pool.submit(lambda: asyncio.run(_fetch_user())).result(timeout=10)
        except RuntimeError:
            user_data = asyncio.run(_fetch_user())

        if not user_data:
            raise ValueError(f"User {user_id} not found")

        token = user_data[0]
        domain = user_data[1]

        if not token:
            raise ValueError(f"User {user_id} does not have AmoCRM token")

        print(f"🔑 Using user {user_id}'s AmoCRM token (domain: {domain})")
        return AmoCRMSyncService(token=token, domain=domain)
    else:
        # Fallback to env variable token (for backward compatibility)
        print("⚠️  Using global AmoCRM token from env variable")
        return AmoCRMSyncService()


if __name__ == "__main__":
    # Test
    sync = AmoCRMSyncService()

    # Create test field
    field_id = sync.create_custom_field(
        column_name="test_brand",
        title="Тестовый Бренд",
        data_type="text"
    )

    print(f"Created field ID: {field_id}")

    # List all fields
    fields = sync.get_custom_fields()
    print(f"\nTotal fields: {len(fields)}")
    for field in fields[:5]:
        print(f"  - {field.get('name')} (ID: {field.get('id')}, Code: {field.get('code')})")
