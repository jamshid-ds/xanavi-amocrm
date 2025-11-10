#!/usr/bin/env python3
"""
Test JNS account - check if we're getting ALL messages (250+/day)
"""

import requests
from datetime import datetime, timedelta
from collections import defaultdict

# Read token
with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

def get_all_timeline_items(lead_id):
    """Get ALL timeline items with pagination"""
    url = f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline"

    # First batch
    response = requests.get(url, headers=HEADERS, params={"limit": 100})
    if response.status_code != 200:
        return []

    data = response.json()
    all_items = data.get("_embedded", {}).get("items", [])

    # Pagination
    if len(all_items) >= 100:
        print(f"    📄 Paginating... (got {len(all_items)} items)")

        for page in range(1, 20):  # Max 20 pages (2000 items)
            before_id = all_items[-1].get("id")
            if not before_id:
                break

            response = requests.get(url, headers=HEADERS, params={"limit": 100, "before_id": before_id})
            if response.status_code != 200:
                break

            next_data = response.json()
            next_items = next_data.get("_embedded", {}).get("items", [])

            if not next_items:
                break

            # Check for duplicates
            first_new_id = next_items[0].get("id")
            if first_new_id == before_id:
                break

            all_items.extend(next_items)
            print(f"    📄 Page {page+1}: +{len(next_items)} items (total: {len(all_items)})")

            if len(next_items) < 100:
                break

    return all_items

def extract_instagram_messages(items):
    """Extract Instagram direct messages from timeline items"""
    messages = []

    for item in items:
        event_type = item.get("type")

        if event_type in [89, 90]:  # Instagram messages
            data = item.get("data", {})
            dialog_data = data.get("dialog", {})

            # Only direct messages (not comments)
            if dialog_data.get("category") == "main":
                message_data = data.get("message", {})
                author_data = data.get("author", {})

                messages.append({
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "timestamp": item.get("date_create"),
                    "date": datetime.fromtimestamp(item.get("date_create")).strftime("%Y-%m-%d"),
                    "text": message_data.get("text", "")[:50],
                    "bot": author_data.get("bot", False)
                })

    messages.sort(key=lambda x: x["timestamp"])
    return messages

print("="*80)
print("JNS ACCOUNT - FULL MESSAGE ANALYSIS")
print("="*80)

# Get all Instagram chats
print("\n1. Getting all Instagram chats...")
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 50, "chat_source": "instagram_business"}
)

if response.status_code != 200:
    print(f"❌ API Error: {response.status_code}")
    exit(1)

data = response.json()
talks = data.get("_embedded", {}).get("talks", [])

print(f"✅ Found {len(talks)} Instagram chats\n")

# Process all chats
all_messages_by_day = defaultdict(int)
total_messages = 0
total_incoming = 0
total_outgoing = 0

print("="*80)
print("ANALYZING EACH CHAT")
print("="*80)

for idx, chat in enumerate(talks[:10], 1):  # Test first 10 chats
    lead_id = chat.get('entity', {}).get('id')
    contact_name = chat.get('contact', {}).get('name', 'Unknown')

    print(f"\n{idx}. {contact_name} (Lead {lead_id})")

    # Get ALL timeline items with pagination
    timeline_items = get_all_timeline_items(lead_id)

    # Extract Instagram messages
    messages = extract_instagram_messages(timeline_items)

    # Count by day
    messages_by_day = defaultdict(int)
    for msg in messages:
        messages_by_day[msg["date"]] += 1
        all_messages_by_day[msg["date"]] += 1

    print(f"  📊 Timeline items: {len(timeline_items)}")
    print(f"  💬 Instagram messages: {len(messages)}")
    print(f"     📥 Incoming: {len([m for m in messages if m['type'] == 'incoming'])}")
    print(f"     📤 Outgoing: {len([m for m in messages if m['type'] == 'outgoing'])}")

    if messages_by_day:
        print(f"  📅 Messages by day:")
        for date, count in sorted(messages_by_day.items())[-5:]:  # Last 5 days
            print(f"     {date}: {count} messages")

    total_messages += len(messages)
    total_incoming += len([m for m in messages if m['type'] == 'incoming'])
    total_outgoing += len([m for m in messages if m['type'] == 'outgoing'])

print(f"\n{'='*80}")
print(f"TOTAL STATISTICS (first 10 chats)")
print(f"{'='*80}")
print(f"Total messages: {total_messages}")
print(f"Incoming: {total_incoming}")
print(f"Outgoing: {total_outgoing}")

print(f"\n📅 Total messages by day:")
today = datetime.now().date()
for i in range(7):  # Last 7 days
    date = (today - timedelta(days=i)).strftime("%Y-%m-%d")
    count = all_messages_by_day[date]
    if count > 0:
        print(f"   {date}: {count} messages")

print(f"\n{'='*80}")
print(f"CONCLUSION")
print(f"{'='*80}")

if total_messages >= 250:
    print(f"✅ Getting {total_messages} messages from 10 chats")
    print(f"✅ Pagination is working!")
elif len(talks) > 10:
    print(f"⚠️  Only tested 10 chats out of {len(talks)}")
    print(f"   Run full analysis on all chats to get 250+ messages/day")
else:
    print(f"ℹ️  Total messages: {total_messages}")
    print(f"   May need to check more chats or older dates")
