#!/usr/bin/env python3
"""Test chat with many messages to check pagination"""

import requests
from datetime import datetime

# Read token
with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("Testing chat with most messages")
print("="*80)

# Get Instagram chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 10, "chat_source": "instagram_business"}
)

data = response.json()
talks = data.get("_embedded", {}).get("talks", [])

# Test first 3 chats to find one with most messages
max_messages = 0
best_chat = None

for chat in talks[:5]:
    lead_id = chat.get('entity', {}).get('id')
    contact_name = chat.get('contact', {}).get('name', 'Unknown')

    # Get timeline
    timeline_response = requests.get(
        f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
        headers=HEADERS
    )

    if timeline_response.status_code == 200:
        timeline = timeline_response.json()
        items = timeline.get("_embedded", {}).get("items", [])

        # Count Instagram messages
        instagram_count = 0
        for item in items:
            event_type = item.get("type")
            if event_type in [89, 90]:
                data_obj = item.get("data", {})
                dialog_data = data_obj.get("dialog", {})
                if dialog_data.get("category") == "main":
                    instagram_count += 1

        print(f"Chat: {contact_name} (Lead {lead_id})")
        print(f"  Timeline items: {len(items)}")
        print(f"  Instagram messages: {instagram_count}\n")

        if instagram_count > max_messages:
            max_messages = instagram_count
            best_chat = {
                'lead_id': lead_id,
                'contact_name': contact_name,
                'total_items': len(items),
                'instagram_messages': instagram_count,
                'timeline': timeline
            }

if not best_chat:
    print("❌ No chats found")
    exit(1)

print(f"\n{'='*80}")
print(f"DETAILED ANALYSIS: {best_chat['contact_name']}")
print(f"Lead ID: {best_chat['lead_id']}")
print(f"{'='*80}\n")

# Extract all messages with full details
items = best_chat['timeline'].get("_embedded", {}).get("items", [])
all_messages = []

for item in items:
    event_type = item.get("type")
    if event_type in [89, 90]:
        data_obj = item.get("data", {})
        dialog_data = data_obj.get("dialog", {})

        if dialog_data.get("category") == "main":
            message_data = data_obj.get("message", {})
            author_data = data_obj.get("author", {})

            all_messages.append({
                "id": item.get("id"),
                "type": "incoming" if event_type == 89 else "outgoing",
                "text": message_data.get("text", "")[:100],
                "timestamp": item.get("date_create"),
                "date": datetime.fromtimestamp(item.get("date_create")).strftime("%Y-%m-%d %H:%M:%S"),
                "author": author_data.get("name", ""),
                "bot": author_data.get("bot", False)
            })

# Sort by timestamp
all_messages.sort(key=lambda x: x["timestamp"])

# Messages by day
messages_by_day = {}
for msg in all_messages:
    date = msg["date"].split(" ")[0]
    if date not in messages_by_day:
        messages_by_day[date] = 0
    messages_by_day[date] += 1

print(f"📅 Messages by day:")
for date, count in sorted(messages_by_day.items()):
    print(f"   {date}: {count} messages")

print(f"\n{'='*80}")
print(f"FIRST 20 MESSAGES (ierarxiya)")
print(f"{'='*80}\n")

for i, msg in enumerate(all_messages[:20], 1):
    direction = "📥" if msg["type"] == "incoming" else "📤"
    bot = " [BOT]" if msg["bot"] else ""

    print(f"{i}. {direction} {msg['type'].upper()}{bot} @ {msg['date']}")
    print(f"   {msg['author']}: {msg['text']}")
    print()

print(f"\n{'='*80}")
print(f"SUMMARY")
print(f"{'='*80}")
print(f"Total messages: {len(all_messages)}")
print(f"Incoming: {len([m for m in all_messages if m['type'] == 'incoming'])}")
print(f"Outgoing: {len([m for m in all_messages if m['type'] == 'outgoing'])}")
print(f"Bot: {len([m for m in all_messages if m['bot']])}")
print(f"Human operator: {len([m for m in all_messages if m['type'] == 'outgoing' and not m['bot']])}")
print(f"\n⚠️  Timeline API returned {best_chat['total_items']} total items")
print(f"✅ Extracted {len(all_messages)} Instagram direct messages")

if best_chat['total_items'] >= 50:
    print(f"\n⚠️  WARNING: Timeline may be paginated! Check if there are more messages.")
