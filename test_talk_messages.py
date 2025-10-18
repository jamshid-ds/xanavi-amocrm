#!/usr/bin/env python3
"""
Test script to find REST API v4 endpoints for talk messages using OAuth token
"""

import os
import requests
import json
import time
from datetime import datetime
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configuration
BASE_URL = "https://xanavi.amocrm.ru"
ACCESS_TOKEN = os.getenv('AMOCRM_ACCESS_TOKEN')

# From previous research
TALK_ID = 8342  # Latest Instagram talk
LEAD_ID = 20771325
CONVERSATION_UUID = "4f106d85-7c53-409f-b167-bd0d65b8c0ac"

# Rate limiting
REQUEST_INTERVAL = 1.3  # seconds (50 req/min = 1.2s, use 1.3 for safety)
request_count = 0
start_time = time.time()

def rate_limited_get(url, params=None):
    """Makes a rate-limited GET request"""
    global request_count, start_time

    elapsed = time.time() - start_time
    if elapsed >= 60:
        print(f"\n⏱️  Rate limit reset: {request_count} requests in last minute")
        request_count = 0
        start_time = time.time()

    time.sleep(REQUEST_INTERVAL)
    request_count += 1

    headers = {
        'Authorization': f'Bearer {ACCESS_TOKEN}',
        'Content-Type': 'application/json'
    }

    try:
        response = requests.get(url, headers=headers, params=params)
        return response
    except Exception as e:
        print(f"❌ Error: {e}")
        return None


def test_endpoint(description, url, params=None):
    """Test a single endpoint and print results"""
    print(f"\n{'='*80}")
    print(f"📝 {description}")
    print(f"🔗 {url}")
    if params:
        print(f"📋 Params: {params}")
    print(f"{'='*80}")

    response = rate_limited_get(url, params)

    if not response:
        print("❌ Request failed")
        return None

    print(f"Status: {response.status_code}")

    if response.status_code == 200:
        try:
            data = response.json()
            print(f"✅ SUCCESS!")

            # Pretty print first level
            if isinstance(data, dict):
                for key, value in data.items():
                    if isinstance(value, (list, dict)):
                        print(f"  {key}: {type(value).__name__} with {len(value)} items")
                    else:
                        print(f"  {key}: {value}")

            # Save to file
            filename = f"test_result_{description.replace(' ', '_').replace('/', '_')}.json"
            with open(filename, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            print(f"💾 Saved to: {filename}")

            return data
        except:
            print(f"Response text: {response.text[:500]}")
    else:
        print(f"❌ Error: {response.status_code}")
        print(f"Response: {response.text[:500]}")

    return None


def main():
    print("\n" + "="*80)
    print("🔍 SEARCHING FOR TALK MESSAGES IN REST API v4")
    print("="*80)
    print(f"Talk ID: {TALK_ID}")
    print(f"Lead ID: {LEAD_ID}")
    print(f"Conversation UUID: {CONVERSATION_UUID}")
    print("="*80)

    # Test 1: Get single talk with full details
    test_endpoint(
        "Get single talk by ID",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}"
    )

    # Test 2: Try /messages subresource
    test_endpoint(
        "Get talk messages (subresource)",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}/messages"
    )

    # Test 3: Try /history subresource
    test_endpoint(
        "Get talk history",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}/history"
    )

    # Test 4: Try with 'with' parameter to embed messages
    test_endpoint(
        "Get talk with embedded messages",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}",
        params={"with": "messages"}
    )

    # Test 5: Try /notes on the talk itself
    test_endpoint(
        "Get talk notes",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}/notes"
    )

    # Test 6: Try /feed on the talk
    test_endpoint(
        "Get talk feed",
        f"{BASE_URL}/api/v4/talks/{TALK_ID}/feed"
    )

    # Test 7: Get lead with talk messages embedded
    test_endpoint(
        "Get lead with embedded notes",
        f"{BASE_URL}/api/v4/leads/{LEAD_ID}",
        params={"with": "contacts,notes"}
    )

    # Test 8: Try events filtered by entity
    test_endpoint(
        "Get events for talk",
        f"{BASE_URL}/api/v4/events",
        params={"filter[entity]": "talk", "filter[entity_id]": TALK_ID}
    )

    # Test 9: Search in catalog for messages
    test_endpoint(
        "Search catalog elements",
        f"{BASE_URL}/api/v4/catalogs/elements",
        params={"filter[id]": TALK_ID}
    )

    # Test 10: Try to get lead notes with filter
    test_endpoint(
        "Get all lead notes",
        f"{BASE_URL}/api/v4/leads/{LEAD_ID}/notes"
    )

    print("\n" + "="*80)
    print("✅ TESTING COMPLETE")
    print(f"📊 Total requests made: {request_count}")
    print("="*80)


if __name__ == "__main__":
    if not ACCESS_TOKEN:
        print("❌ Error: AMOCRM_ACCESS_TOKEN environment variable not set")
        print("Check your .env file")
        exit(1)

    main()
