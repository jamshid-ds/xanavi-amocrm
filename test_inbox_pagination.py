#!/usr/bin/env python3
"""
Test Inbox API pagination with large limit
"""

import requests
import time
from datetime import datetime

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("INBOX API PAGINATION TEST")
print("="*80)

# Test 1: Default (no limit)
print("\n1. Default request (no limit):")
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"chat_source": "instagram_business"}
)
data = response.json()
talks = data.get("_embedded", {}).get("talks", [])
print(f"   Chats returned: {len(talks)}")
time.sleep(1.3)

# Test 2: limit=250
print("\n2. Request with limit=250:")
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"chat_source": "instagram_business", "limit": 250}
)
data = response.json()
talks = data.get("_embedded", {}).get("talks", [])
print(f"   Chats returned: {len(talks)}")
time.sleep(1.3)

# Check if inbox API returns message info
if talks:
    chat = talks[0]
    print("\n3. Checking what inbox API returns:")
    print(f"   Chat keys: {list(chat.keys())}")

    if "last_message" in chat:
        print(f"   last_message: {chat['last_message']}")

    if "messages" in chat or "items" in chat:
        print("   ✅ Inbox API returns messages directly!")
    else:
        print("   ❌ Inbox API doesn't return full messages")
        print("      Need to fetch timeline for each chat separately")

print(f"\n{'='*80}")
print(f"CONCLUSION")
print(f"{'='*80}")
print(f"Inbox API can return up to {len(talks)} chats in one request")
print(f"But does inbox API have all message details?")
