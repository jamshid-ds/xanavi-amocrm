#!/usr/bin/env python3
"""Test Instagram response_time calculation with real data"""

import requests
import json

# Read token
with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

def calculate_response_time(messages):
    """Calculate average response time"""
    response_times = []

    for i, msg in enumerate(messages):
        if msg["type"] == "incoming":
            for j in range(i + 1, len(messages)):
                next_msg = messages[j]
                if next_msg["type"] == "outgoing":
                    response_time = next_msg["timestamp"] - msg["timestamp"]
                    if response_time > 0:
                        response_times.append(response_time)
                    break

    if response_times:
        return int(sum(response_times) / len(response_times))
    return None

print("="*80)
print("Testing Instagram response_time with real AmoCRM data")
print("="*80)

# Get Instagram chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 5, "chat_source": "instagram_business"}
)

if response.status_code != 200:
    print(f"❌ API Error: {response.status_code}")
    exit(1)

data = response.json()
talks = data.get("_embedded", {}).get("talks", [])

if not talks:
    print("❌ No Instagram chats found")
    exit(1)

print(f"\n✅ Found {len(talks)} chats\n")

# Test first 3 chats
for idx, chat in enumerate(talks[:3], 1):
    lead_id = chat.get('entity', {}).get('id')
    contact_name = chat.get('contact', {}).get('name', 'Unknown')

    print(f"\n{'='*80}")
    print(f"Chat {idx}: {contact_name} (Lead {lead_id})")
    print(f"{'='*80}")

    # Get timeline
    timeline_response = requests.get(
        f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
        headers=HEADERS
    )

    if timeline_response.status_code != 200:
        print(f"❌ Timeline error: {timeline_response.status_code}")
        continue

    timeline = timeline_response.json()
    items = timeline.get("_embedded", {}).get("items", [])

    # Extract Instagram messages
    messages = []
    for item in items:
        event_type = item.get("type")
        if event_type in [89, 90]:
            data = item.get("data", {})
            dialog_data = data.get("dialog", {})

            if dialog_data.get("category") == "main":
                message_data = data.get("message", {})
                author_data = data.get("author", {})

                messages.append({
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "timestamp": item.get("date_create"),
                    "bot": author_data.get("bot", False)
                })

    # Sort by timestamp
    messages.sort(key=lambda x: x["timestamp"])

    print(f"Messages: {len(messages)} total")

    # Calculate response_time
    response_time = calculate_response_time(messages)

    if response_time:
        print(f"⏱️  Average response time: {response_time}s ({response_time//60}m {response_time%60}s)")
    else:
        print(f"⚠️  No response time (no operator replies)")

print(f"\n{'='*80}")
print("Test completed!")
print(f"{'='*80}")
