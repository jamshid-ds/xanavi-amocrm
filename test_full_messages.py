#!/usr/bin/env python3
"""
Test Instagram messages:
1. Barcha messagelarni olyapmizmi
2. Ketma-ketlikni to'liq olyapmizmi
3. 1 kunda nechta message bo'lgan
"""

import requests
import json
from datetime import datetime, timedelta

# Read token
with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("Instagram Messages Full Analysis")
print("="*80)

# Get Instagram chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 3, "chat_source": "instagram_business"}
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

# Test first chat in detail
chat = talks[0]
lead_id = chat.get('entity', {}).get('id')
contact_name = chat.get('contact', {}).get('name', 'Unknown')

print(f"{'='*80}")
print(f"Detailed Analysis: {contact_name} (Lead {lead_id})")
print(f"{'='*80}\n")

# Get timeline
timeline_response = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
    headers=HEADERS
)

if timeline_response.status_code != 200:
    print(f"❌ Timeline error: {timeline_response.status_code}")
    exit(1)

timeline = timeline_response.json()
items = timeline.get("_embedded", {}).get("items", [])

print(f"📊 Total timeline items: {len(items)}\n")

# Extract ALL Instagram messages (type 89 incoming, 90 outgoing)
all_messages = []
instagram_messages = []

for item in items:
    event_type = item.get("type")

    # Track all Instagram events
    if event_type in [89, 90]:
        all_messages.append(item)

        data_obj = item.get("data", {})
        dialog_data = data_obj.get("dialog", {})

        # Only direct messages (not comments)
        if dialog_data.get("category") == "main":
            message_data = data_obj.get("message", {})
            author_data = data_obj.get("author", {})

            instagram_messages.append({
                "id": item.get("id"),
                "type": "incoming" if event_type == 89 else "outgoing",
                "text": message_data.get("text", ""),
                "timestamp": item.get("date_create"),
                "date": datetime.fromtimestamp(item.get("date_create")).strftime("%Y-%m-%d %H:%M:%S"),
                "author": author_data.get("name", ""),
                "bot": author_data.get("bot", False)
            })

# Sort by timestamp
instagram_messages.sort(key=lambda x: x["timestamp"])

print(f"📥 Total Instagram events (type 89/90): {len(all_messages)}")
print(f"✅ Direct messages (category=main): {len(instagram_messages)}\n")

# Messages by day
messages_by_day = {}
for msg in instagram_messages:
    date = msg["date"].split(" ")[0]
    if date not in messages_by_day:
        messages_by_day[date] = []
    messages_by_day[date].append(msg)

print(f"📅 Messages by day:")
for date, msgs in sorted(messages_by_day.items()):
    print(f"   {date}: {len(msgs)} messages")

print(f"\n{'='*80}")
print(f"FULL MESSAGE HISTORY (ierarxiya)")
print(f"{'='*80}\n")

# Show all messages with full content
for i, msg in enumerate(instagram_messages, 1):
    direction = "📥 INCOMING" if msg["type"] == "incoming" else "📤 OUTGOING"
    bot_marker = " (BOT)" if msg["bot"] else ""

    print(f"{i}. {direction}{bot_marker}")
    print(f"   Time: {msg['date']}")
    print(f"   Author: {msg['author']}")
    print(f"   Text: {msg['text']}")
    print()

# Check if we're getting all messages
print(f"\n{'='*80}")
print(f"SUMMARY")
print(f"{'='*80}")
print(f"Total messages extracted: {len(instagram_messages)}")
print(f"Incoming (client): {len([m for m in instagram_messages if m['type'] == 'incoming'])}")
print(f"Outgoing (operator/bot): {len([m for m in instagram_messages if m['type'] == 'outgoing'])}")
print(f"Bot messages: {len([m for m in instagram_messages if m['bot']])}")
print(f"Human messages: {len([m for m in instagram_messages if not m['bot']])}")

# Timeline pagination check
print(f"\n{'='*80}")
print(f"PAGINATION CHECK")
print(f"{'='*80}")
print(f"Timeline API returns {len(items)} total items")
print(f"ℹ️  AmoCRM timeline API may paginate if there are many events")
print(f"ℹ️  Default limit is usually 50-100 items per request")

if len(items) >= 50:
    print(f"⚠️  WARNING: Timeline has {len(items)} items - may be paginated!")
    print(f"   Need to check if there's pagination support in timeline API")
