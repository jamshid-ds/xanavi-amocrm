#!/usr/bin/env python3
"""
Test if timeline API supports pagination
Check response for pagination metadata
"""

import requests
import json

with open('/Users/jamshid/Desktop/xanavi/amocrm/jns.txt', 'r') as f:
    TOKEN = f.read().strip()

BASE_URL = "https://jns.amocrm.ru"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "X-Requested-With": "XMLHttpRequest"
}

# Test lead with most messages
lead_id = 31524847

print("="*80)
print("Timeline API Pagination Test")
print("="*80)

# Test 1: Default request
print("\n1. Default timeline request (no params):")
response = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
    headers=HEADERS
)

data = response.json()
print(f"Status: {response.status_code}")
print(f"Items returned: {len(data.get('_embedded', {}).get('items', []))}")

# Check for pagination metadata
if '_page' in data or 'page' in data or '_links' in data:
    print(f"Pagination metadata found:")
    print(json.dumps({
        '_page': data.get('_page'),
        'page': data.get('page'),
        '_links': data.get('_links')
    }, indent=2))
else:
    print("No pagination metadata in response")

# Test 2: Try with page parameter
print("\n2. Try with ?page=1 parameter:")
response2 = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline?page=1",
    headers=HEADERS
)
data2 = response2.json()
print(f"Status: {response2.status_code}")
print(f"Items returned: {len(data2.get('_embedded', {}).get('items', []))}")

# Test 3: Try with limit parameter
print("\n3. Try with ?limit=10 parameter:")
response3 = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline?limit=10",
    headers=HEADERS
)
data3 = response3.json()
print(f"Status: {response3.status_code}")
print(f"Items returned: {len(data3.get('_embedded', {}).get('items', []))}")

# Test 4: Try with page and limit
print("\n4. Try with ?page=2&limit=10:")
response4 = requests.get(
    f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline?page=2&limit=10",
    headers=HEADERS
)
data4 = response4.json()
print(f"Status: {response4.status_code}")
print(f"Items returned: {len(data4.get('_embedded', {}).get('items', []))}")

# Compare first item IDs to see if pagination works
if data.get('_embedded', {}).get('items') and data4.get('_embedded', {}).get('items'):
    first_item_default = data['_embedded']['items'][0].get('id')
    first_item_page2 = data4['_embedded']['items'][0].get('id')

    print(f"\n5. Pagination working?")
    print(f"First item ID (default): {first_item_default}")
    print(f"First item ID (page 2): {first_item_page2}")

    if first_item_default != first_item_page2:
        print("✅ Pagination is working - different items returned")
    else:
        print("⚠️  Same items returned - pagination may not work")

# Print response structure
print(f"\n6. Response structure:")
print(f"Keys: {list(data.keys())}")
if '_embedded' in data:
    print(f"_embedded keys: {list(data['_embedded'].keys())}")
