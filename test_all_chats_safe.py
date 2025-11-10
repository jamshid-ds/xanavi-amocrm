#!/usr/bin/env python3
"""
Test ALL chats from JNS account with RATE LIMITING
50 req/min = 1.2s delay minimum
"""

import requests
import time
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

# RATE LIMITING: 50 req/min = 1.2s, use 1.3s for safety
RATE_LIMIT_DELAY = 1.3

def rate_limit_sleep():
    """Sleep to respect rate limits"""
    time.sleep(RATE_LIMIT_DELAY)

def get_all_timeline_items(lead_id):
    """Get ALL timeline items with pagination and rate limiting"""
    url = f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline"

    response = requests.get(url, headers=HEADERS, params={"limit": 100})
    rate_limit_sleep()

    if response.status_code != 200:
        return []

    data = response.json()
    all_items = data.get("_embedded", {}).get("items", [])

    # Pagination
    if len(all_items) >= 100:
        for page in range(1, 20):
            before_id = all_items[-1].get("id")
            if not before_id:
                break

            response = requests.get(url, headers=HEADERS, params={"limit": 100, "before_id": before_id})
            rate_limit_sleep()

            if response.status_code != 200:
                break

            next_data = response.json()
            next_items = next_data.get("_embedded", {}).get("items", [])

            if not next_items or next_items[0].get("id") == before_id:
                break

            all_items.extend(next_items)

            if len(next_items) < 100:
                break

    return all_items

def extract_instagram_messages(items):
    """Extract Instagram direct messages"""
    messages = []

    for item in items:
        event_type = item.get("type")

        if event_type in [89, 90]:
            data = item.get("data", {})
            dialog_data = data.get("dialog", {})

            if dialog_data.get("category") == "main":
                messages.append({
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "timestamp": item.get("date_create"),
                    "date": datetime.fromtimestamp(item.get("date_create")).strftime("%Y-%m-%d")
                })

    return messages

print("="*80)
print("JNS ACCOUNT - ALL CHATS ANALYSIS (with rate limiting)")
print("="*80)
print(f"⏱️  Rate limit: {RATE_LIMIT_DELAY}s per request (50 req/min)")

# Get ALL Instagram chats with pagination
print("\n1. Getting ALL Instagram chats...")
all_talks = []
page = 1

while page <= 5:  # Max 5 pages (250 chats)
    response = requests.get(
        f"{BASE_URL}/ajax/v4/inbox/list",
        headers=HEADERS,
        params={"page": page, "limit": 100, "chat_source": "instagram_business"}
    )
    rate_limit_sleep()

    if response.status_code != 200:
        print(f"  ⚠️  API error on page {page}: {response.status_code}")
        break

    data = response.json()
    talks = data.get("_embedded", {}).get("talks", [])

    if not talks:
        break

    all_talks.extend(talks)
    print(f"  Page {page}: {len(talks)} chats (total: {len(all_talks)})")

    if len(talks) < 100:
        break

    page += 1

print(f"\n✅ Total Instagram chats: {len(all_talks)}")
print(f"⏱️  Estimated time: {len(all_talks) * RATE_LIMIT_DELAY / 60:.1f} minutes\n")

# Process ALL chats
all_messages_by_day = defaultdict(int)
total_messages = 0
total_incoming = 0
total_outgoing = 0

print("="*80)
print("PROCESSING ALL CHATS...")
print("="*80)

start_time = time.time()

for idx, chat in enumerate(all_talks, 1):
    lead_id = chat.get('entity', {}).get('id')
    contact_name = chat.get('contact', {}).get('name', 'Unknown')

    # Get timeline items with rate limiting
    timeline_items = get_all_timeline_items(lead_id)

    # Extract messages
    messages = extract_instagram_messages(timeline_items)

    if len(messages) > 0:
        # Count by day
        for msg in messages:
            all_messages_by_day[msg["date"]] += 1

        total_messages += len(messages)
        total_incoming += len([m for m in messages if m['type'] == 'incoming'])
        total_outgoing += len([m for m in messages if m['type'] == 'outgoing'])

        # Show progress every 5 chats
        if idx % 5 == 0:
            elapsed = time.time() - start_time
            remaining = (len(all_talks) - idx) * RATE_LIMIT_DELAY
            print(f"  [{idx}/{len(all_talks)}] Processed... (messages: {total_messages}, elapsed: {elapsed/60:.1f}m, remaining: ~{remaining/60:.1f}m)")

print(f"\n{'='*80}")
print(f"FINAL STATISTICS")
print(f"{'='*80}")
print(f"Total chats analyzed: {len(all_talks)}")
print(f"Total messages: {total_messages}")
print(f"  📥 Incoming: {total_incoming}")
print(f"  📤 Outgoing: {total_outgoing}")

print(f"\n📅 Messages by day (last 7 days):")
today = datetime.now().date()

for i in range(7):
    date = (today - timedelta(days=i)).strftime("%Y-%m-%d")
    count = all_messages_by_day[date]
    if count > 0:
        print(f"   {date}: {count} messages")

print(f"\n{'='*80}")
print(f"CONCLUSION")
print(f"{'='*80}")

today_str = today.strftime("%Y-%m-%d")
today_count = all_messages_by_day[today_str]

print(f"Today ({today_str}): {today_count} messages")

if today_count >= 250:
    print(f"✅ SUCCESS! Getting {today_count} messages today (250+ confirmed)")
    print(f"✅ Message extraction is working correctly!")
elif today_count >= 100:
    print(f"✅ Getting {today_count} messages today")
    print(f"ℹ️  May reach 250+ during peak hours")
else:
    print(f"ℹ️  Got {today_count} messages today")

# Show top 5 days
print(f"\n📊 Top message days:")
sorted_days = sorted(all_messages_by_day.items(), key=lambda x: x[1], reverse=True)
for date, count in sorted_days[:5]:
    print(f"   {date}: {count} messages")

print(f"\n⏱️  Total time: {(time.time() - start_time) / 60:.1f} minutes")
