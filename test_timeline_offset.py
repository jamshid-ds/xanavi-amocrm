#!/usr/bin/env python3
"""Test timeline API with offset parameter"""

import requests
from datetime import datetime

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

lead_id = 31524847

print("="*80)
print("Timeline API - Testing offset parameter")
print("="*80)

# Test 1: Get first 10
print("\n1. Get first 10 items (limit=10, offset=0):")
response1 = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
    headers=HEADERS,
    params={"limit": 10, "offset": 0}
)
data1 = response1.json()
items1 = data1.get('_embedded', {}).get('items', [])
print(f"Items: {len(items1)}")
if items1:
    first_item = items1[0]
    # Extract Instagram message if it exists
    if first_item.get('type') in [89, 90]:
        msg_data = first_item.get('data', {}).get('message', {})
        print(f"First message: {msg_data.get('text', '')[:50]}")
        print(f"Timestamp: {datetime.fromtimestamp(first_item.get('date_create')).strftime('%Y-%m-%d %H:%M:%S')}")

# Test 2: Get next 10 with offset
print("\n2. Get next 10 items (limit=10, offset=10):")
response2 = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
    headers=HEADERS,
    params={"limit": 10, "offset": 10}
)
data2 = response2.json()
items2 = data2.get('_embedded', {}).get('items', [])
print(f"Items: {len(items2)}")
if items2:
    first_item = items2[0]
    if first_item.get('type') in [89, 90]:
        msg_data = first_item.get('data', {}).get('message', {})
        print(f"First message: {msg_data.get('text', '')[:50]}")
        print(f"Timestamp: {datetime.fromtimestamp(first_item.get('date_create')).strftime('%Y-%m-%d %H:%M:%S')}")

# Compare IDs
print("\n3. Comparing item IDs:")
if items1 and items2:
    id1 = items1[0].get('id')
    id2 = items2[0].get('id')
    print(f"First batch first ID: {id1}")
    print(f"Second batch first ID: {id2}")

    if id1 != id2:
        print("✅ OFFSET IS WORKING - different items returned!")
    else:
        print("❌ Same items - offset doesn't work")

# Test 3: Try with before_id parameter
print("\n4. Try with before_id parameter:")
if items1:
    last_id = items1[-1].get('id')
    print(f"Using before_id: {last_id}")

    response3 = requests.get(
        f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
        headers=HEADERS,
        params={"limit": 10, "before_id": last_id}
    )
    data3 = response3.json()
    items3 = data3.get('_embedded', {}).get('items', [])
    print(f"Items: {len(items3)}")

    if items3:
        first_item = items3[0]
        print(f"First item ID: {first_item.get('id')}")
        if first_item.get('id') != last_id:
            print("✅ before_id parameter works!")
        else:
            print("⚠️  before_id returned same item")

print("\n" + "="*80)
print("CONCLUSION")
print("="*80)
print("Timeline API default limit: 100 items")
print("For chats with 100+ messages, need to implement pagination")
print("Check if offset or before_id parameters work")
