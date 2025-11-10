#!/usr/bin/env python3
"""
Count messages TODAY vs ALL TIME
"""

import requests
import time
from datetime import datetime, date
from collections import defaultdict

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("MESSAGES BY DATE ANALYSIS")
print("="*80)

# Get all chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 100, "chat_source": "instagram_business"}
)
time.sleep(1.3)

data = response.json()
talks = data.get("_embedded", {}).get("talks", [])

print(f"\nAnalyzing ALL {len(talks)} chats...\n")

messages_by_date = defaultdict(int)
today_str = date.today().strftime("%Y-%m-%d")

for idx, chat in enumerate(talks, 1):
    lead_id = chat.get('entity', {}).get('id')

    # Get timeline
    response = requests.get(
        f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
        headers=HEADERS
    )
    time.sleep(1.3)

    if response.status_code != 200:
        continue

    timeline = response.json()
    items = timeline.get("_embedded", {}).get("items", [])

    # Extract Instagram messages
    for item in items:
        event_type = item.get("type")
        if event_type in [89, 90]:
            data_obj = item.get("data", {})
            dialog_data = data_obj.get("dialog", {})
            if dialog_data.get("category") == "main":
                timestamp = item.get("date_create")
                date_str = datetime.fromtimestamp(timestamp).strftime("%Y-%m-%d")
                messages_by_date[date_str] += 1

    if idx % 10 == 0:
        print(f"  [{idx}/{len(talks)}] Processed... Today so far: {messages_by_date[today_str]}")

print(f"\n{'='*80}")
print(f"RESULTS")
print(f"{'='*80}")

# Sort by date
sorted_dates = sorted(messages_by_date.items(), reverse=True)

print(f"\nMessages by date (last 10 days):")
for date_str, count in sorted_dates[:10]:
    marker = " ← TODAY" if date_str == today_str else ""
    print(f"  {date_str}: {count:3} messages{marker}")

total_messages = sum(messages_by_date.values())
today_messages = messages_by_date[today_str]

print(f"\n{'='*80}")
print(f"SUMMARY")
print(f"{'='*80}")
print(f"Total messages (all time): {total_messages}")
print(f"Messages TODAY ({today_str}): {today_messages}")
print(f"Average per day: {total_messages / len(messages_by_date):.1f}")

print(f"\n{'='*80}")
print(f"CONCLUSION")
print(f"{'='*80}")

if today_messages >= 250:
    print(f"✅ {today_messages} messages today - 250+ confirmed!")
elif today_messages >= 100:
    print(f"ℹ️  {today_messages} messages today")
    print(f"   Approaching 250+ goal")
else:
    print(f"ℹ️  {today_messages} messages today")
    print(f"   Less than 250+ (may be slow day or filtering issue)")

print(f"\n📊 Peak day: {sorted_dates[0][0]} with {sorted_dates[0][1]} messages")
