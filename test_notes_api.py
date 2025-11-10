#!/usr/bin/env python3
"""
Test Notes API - maybe Instagram messages are stored as notes?
"""

import requests
import time
from datetime import datetime, timedelta

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

print("="*80)
print("NOTES API TEST - Looking for Instagram messages")
print("="*80)

# Calculate timestamps
now = int(time.time())
today_start = int(datetime.now().replace(hour=0, minute=0, second=0).timestamp())

print(f"\nToday: {datetime.fromtimestamp(today_start).strftime('%Y-%m-%d %H:%M:%S')} to now")

# Test Notes API with filters
print("\n1. Testing /api/v4/leads/notes with filters...")

# Try to get notes with Instagram filter
params = {
    "limit": 250,
    "page": 1,
    "order[updated_at]": "desc",
    "filter[updated_at][from]": today_start,
    "filter[updated_at][to]": now
}

response = requests.get(
    f"{BASE_URL}/api/v4/leads/notes",
    headers=HEADERS,
    params=params
)

print(f"Status: {response.status_code}")

if response.status_code == 200:
    data = response.json()
    notes = data.get("_embedded", {}).get("notes", [])

    print(f"Notes returned: {len(notes)}")

    if notes:
        # Check note types
        note_types = {}
        instagram_notes = []

        for note in notes:
            note_type = note.get("note_type")
            note_types[note_type] = note_types.get(note_type, 0) + 1

            # Check if it's Instagram related
            params = note.get("params", {})
            if "instagram" in str(params).lower() or note_type == "common":
                instagram_notes.append(note)

        print(f"\nNote types found:")
        for ntype, count in sorted(note_types.items(), key=lambda x: x[1], reverse=True):
            print(f"  {ntype}: {count}")

        print(f"\nPotential Instagram notes: {len(instagram_notes)}")

        if instagram_notes:
            print(f"\nFirst Instagram-related note:")
            note = instagram_notes[0]
            print(f"  Type: {note.get('note_type')}")
            print(f"  Params: {note.get('params')}")
            print(f"  Text: {note.get('params', {}).get('text', 'N/A')[:100]}")

# Test 2: Try different API endpoint
print(f"\n2. Testing if there's a specific Instagram messages API...")

# Try variations
endpoints_to_test = [
    "/api/v4/leads/instagram",
    "/ajax/v4/chats/messages",
    "/api/v4/chats",
]

for endpoint in endpoints_to_test:
    response = requests.get(f"{BASE_URL}{endpoint}", headers=HEADERS)
    time.sleep(1.3)
    print(f"  {endpoint}: {response.status_code}")
    if response.status_code == 200:
        print(f"    ✅ This endpoint exists!")

print(f"\n{'='*80}")
print(f"QUESTION")
print(f"{'='*80}")
print(f"Siz aytdingiz: '4-5 ta requestda bir kunlik calllarni olish mumkin'")
print(f"Qaysi API endpoint ishlatmoqchisiz?")
print(f"  - /api/v4/leads/notes?")
print(f"  - /ajax/v4/inbox/list + timeline?")
print(f"  - Boshqa endpoint?")
