#!/usr/bin/env python3
"""
AmoCRM Sync Service
Manages custom fields synchronization between admin panel and AmoCRM
"""

import os
import requests
from typing import Dict, List, Optional, Any
from dotenv import load_dotenv

load_dotenv()

AMOCRM_ACCESS_TOKEN = os.getenv("AMOCRM_ACCESS_TOKEN")
AMOCRM_DOMAIN = os.getenv("AMOCRM_DOMAIN", "xanavi")


class AmoCRMSyncService:
    """Service for syncing custom fields with AmoCRM"""

    def __init__(self):
        self.domain = AMOCRM_DOMAIN
        self.token = AMOCRM_ACCESS_TOKEN
        self.base_url = f"https://{self.domain}.amocrm.ru/api/v4"
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }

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

        payload = {
            "name": title,
            "code": column_name,
            "type": amocrm_type,
            "sort": 500
        }

        # For select type, add enums
        if amocrm_type == "select" and list_options:
            payload["enums"] = [
                {"value": option, "sort": idx * 10}
                for idx, option in enumerate(list_options)
            ]

        try:
            url = f"{self.base_url}/leads/custom_fields"
            print(f"🔍 Creating AmoCRM field with payload: {payload}")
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
                    print(f"✅ Created AmoCRM field: {title} (ID: {field_id})")
                    return field_id
                else:
                    print(f"⚠️  No field_id in response for {title}")
                    return None
            else:
                print(f"❌ Failed to create AmoCRM field: {response.status_code}")
                print(f"   Response: {response.text}")
                return None

        except Exception as e:
            print(f"❌ Error creating AmoCRM field '{title}': {e}")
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
        field_values: List[Dict[str, Any]]
    ) -> bool:
        """
        Update custom field values on a lead

        Args:
            lead_id: AmoCRM lead ID
            field_values: [{"field_id": 123, "value": "BYD"}, ...]

        Returns:
            True if successful
        """
        # Build custom_fields_values array
        custom_fields_values = []

        for field_value in field_values:
            field_id = field_value.get("field_id")
            value = field_value.get("value")

            if field_id and value is not None:
                # Convert boolean strings to actual booleans for checkbox fields
                if isinstance(value, str):
                    value_lower = value.lower()
                    if value_lower in ['true', '1', 'yes', 'да', 'да,']:
                        value = True
                    elif value_lower in ['false', '0', 'no', 'нет', 'нет,']:
                        value = False
                    else:
                        # Truncate long text fields (AmoCRM text limit is 256 chars)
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
            response = requests.patch(
                url,
                headers=self.headers,
                json=payload,
                timeout=30
            )

            if response.status_code == 200:
                print(f"✅ Updated {len(custom_fields_values)} fields for lead {lead_id}")
                return True
            else:
                print(f"❌ Failed to update lead {lead_id}: {response.status_code}")
                print(f"   Response: {response.text}")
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


# Global instance
_sync_service = None


def get_amocrm_sync() -> AmoCRMSyncService:
    """Get global sync service instance"""
    global _sync_service
    if _sync_service is None:
        _sync_service = AmoCRMSyncService()
    return _sync_service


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
