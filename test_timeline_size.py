#!/usr/bin/env python3
"""
Quick test: Check timeline item counts to understand if pagination is needed
"""

import requests
import time

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("TIMELINE SIZE ANALYSIS")
print("="*80)

# Get first 20 chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 20, "chat_source": "instagram_business"}
)
time.sleep(1.3)

data = response.json()
talks = data.get("_embedded", {}).get("talks", [])

print(f"\nAnalyzing first {len(talks)} chats...\n")

timeline_sizes = []
instagram_message_counts = []

for idx, chat in enumerate(talks, 1):
    lead_id = chat.get('entity', {}).get('id')
    contact_name = chat.get('contact', {}).get('name', 'Unknown')

    # Get timeline WITHOUT pagination (default behavior)
    response = requests.get(
        f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
        headers=HEADERS
    )
    time.sleep(1.3)

    if response.status_code != 200:
        print(f"{idx}. {contact_name}: ERROR {response.status_code}")
        continue

    timeline = response.json()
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

    timeline_sizes.append(len(items))
    instagram_message_counts.append(instagram_count)

    needs_pagination = "⚠️ PAGINATION NEEDED" if len(items) >= 100 else ""
    print(f"{idx}. {contact_name[:30]:30} | Timeline: {len(items):3} items | Messages: {instagram_count:3} {needs_pagination}")

# Statistics
print(f"\n{'='*80}")
print(f"STATISTICS")
print(f"{'='*80}")
print(f"Chats analyzed: {len(timeline_sizes)}")
print(f"Total timeline items: {sum(timeline_sizes)}")
print(f"Total Instagram messages: {sum(instagram_message_counts)}")
print(f"\nTimeline size distribution:")
print(f"  Max: {max(timeline_sizes)} items")
print(f"  Average: {sum(timeline_sizes) / len(timeline_sizes):.1f} items")
print(f"  Chats with 100+ items: {len([s for s in timeline_sizes if s >= 100])}")

print(f"\n{'='*80}")
print(f"CONCLUSION")
print(f"{'='*80}")

if max(timeline_sizes) < 100:
    print("✅ NO PAGINATION NEEDED!")
    print("   All chats have < 100 timeline items")
    print("   1 request per chat is enough")
else:
    needs_pagination = len([s for s in timeline_sizes if s >= 100])
    print(f"⚠️  {needs_pagination} out of {len(timeline_sizes)} chats need pagination")
    print(f"   Most chats: 1 request")
    print(f"   Large chats: multiple requests needed")

# Estimate total messages from all chats
if instagram_message_counts:
    avg_messages = sum(instagram_message_counts) / len(instagram_message_counts)
    # We saw 50 total chats earlier
    estimated_total = avg_messages * 50
    print(f"\nEstimated total messages from all 50 chats: ~{estimated_total:.0f}")
