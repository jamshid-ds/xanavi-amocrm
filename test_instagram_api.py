#!/usr/bin/env python3
"""Test Instagram API to understand message structure for response_time calculation"""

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

print("="*80)
print("1. INSTAGRAM CHATS - Inbox API")
print("="*80)

# Get Instagram chats
response = requests.get(
    f"{BASE_URL}/ajax/v4/inbox/list",
    headers=HEADERS,
    params={"page": 1, "limit": 2, "chat_source": "instagram_business"}
)

if response.status_code == 200:
    data = response.json()
    talks = data.get("_embedded", {}).get("talks", [])
    print(f"\n✅ Found {len(talks)} chats\n")

    if talks:
        # Show first chat structure
        chat = talks[0]
        print(f"Chat ID: {chat.get('chat_id')}")
        print(f"Lead ID: {chat.get('entity', {}).get('id')}")
        print(f"Category: {chat.get('category')}")
        print(f"Updated at: {chat.get('updated_at')}")
        print(f"\nLast message:")
        print(json.dumps(chat.get('last_message', {}), indent=2))

        # Get lead_id for timeline test
        lead_id = chat.get('entity', {}).get('id')

        if lead_id:
            print("\n" + "="*80)
            print(f"2. LEAD TIMELINE - Lead {lead_id}")
            print("="*80)

            # Get timeline
            timeline_response = requests.get(
                f"{BASE_URL}/ajax/v3/leads/{lead_id}/events_timeline",
                headers=HEADERS
            )

            if timeline_response.status_code == 200:
                timeline = timeline_response.json()
                items = timeline.get("_embedded", {}).get("items", [])

                # Filter Instagram messages (type 89 incoming, 90 outgoing)
                messages = []
                for item in items:
                    event_type = item.get("type")
                    if event_type in [89, 90]:
                        data = item.get("data", {})
                        dialog_data = data.get("dialog", {})

                        # Only direct messages
                        if dialog_data.get("category") == "main":
                            message_data = data.get("message", {})
                            author_data = data.get("author", {})

                            messages.append({
                                "id": item.get("id"),
                                "type": "incoming" if event_type == 89 else "outgoing",
                                "text": message_data.get("text", "")[:50],
                                "timestamp": item.get("date_create"),
                                "author": author_data.get("name", ""),
                                "bot": author_data.get("bot", False)
                            })

                # Sort by timestamp
                messages.sort(key=lambda x: x["timestamp"])

                print(f"\n✅ Found {len(messages)} Instagram messages\n")
                print("First 10 messages:")
                for i, msg in enumerate(messages[:10], 1):
                    direction = "📥" if msg["type"] == "incoming" else "📤"
                    bot_marker = " (BOT)" if msg["bot"] else ""
                    print(f"{i}. {direction} {msg['type'].upper()}{bot_marker} @ {msg['timestamp']}")
                    print(f"   {msg['author']}: {msg['text']}")

                print("\n" + "="*80)
                print("3. RESPONSE TIME CALCULATION LOGIC")
                print("="*80)

                # Calculate response times
                print("\nLooking for first operator responses to client messages:\n")

                for i, msg in enumerate(messages):
                    if msg["type"] == "incoming" and not msg["bot"]:
                        # Find next outgoing message from operator (not bot)
                        for j in range(i+1, len(messages)):
                            next_msg = messages[j]
                            if next_msg["type"] == "outgoing" and not next_msg["bot"]:
                                response_time = next_msg["timestamp"] - msg["timestamp"]
                                print(f"Client message @ {msg['timestamp']}: {msg['text']}")
                                print(f"Operator reply @ {next_msg['timestamp']}: {next_msg['text']}")
                                print(f"⏱️  Response time: {response_time} seconds ({response_time//60} min {response_time%60} sec)\n")
                                break

            else:
                print(f"❌ Timeline error: {timeline_response.status_code}")
else:
    print(f"❌ API Error: {response.status_code}")
    print(response.text)
