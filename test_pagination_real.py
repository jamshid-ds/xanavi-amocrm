#!/usr/bin/env python3
"""
Test pagination with real instagram_sync.py code
"""

import sys
import asyncio

# Add backend to path
sys.path.insert(0, '/Users/jamshid/Desktop/xanavi/amocrm')

from backend.instagram_sync import InstagramSyncService

async def main():
    print("="*80)
    print("Testing Instagram Sync with Pagination")
    print("="*80)

    # Create sync service (use existing user or create test)
    # For now, let's test with user_id=5 (tashjetour)
    sync = InstagramSyncService(user_id=5)

    # Get chats
    chats = sync.get_inbox_chats()

    if not chats:
        print("❌ No chats found")
        return

    print(f"\n✅ Found {len(chats)} chats\n")

    # Test first chat with pagination
    chat = chats[0]
    lead_id = chat["lead_id"]
    contact_name = chat.get("contact_name", "Unknown")

    print(f"{'='*80}")
    print(f"Testing: {contact_name} (Lead {lead_id})")
    print(f"{'='*80}\n")

    # Get timeline with pagination
    timeline = sync.get_lead_timeline(lead_id)

    if not timeline:
        print("❌ Failed to get timeline")
        return

    # Extract messages
    messages = sync.extract_instagram_messages(timeline)

    print(f"\n{'='*80}")
    print(f"RESULTS")
    print(f"{'='*80}")
    print(f"Total timeline items: {len(timeline.get('_embedded', {}).get('items', []))}")
    print(f"Instagram messages: {len(messages)}")
    print(f"Incoming: {len([m for m in messages if m['type'] == 'incoming'])}")
    print(f"Outgoing: {len([m for m in messages if m['type'] == 'outgoing'])}")

    # Calculate response_time
    response_time = sync._calculate_response_time(messages)
    if response_time:
        print(f"Response time: {response_time}s ({response_time//60}m {response_time%60}s)")

    # Show first 10 messages
    print(f"\nFirst 10 messages:")
    for i, msg in enumerate(messages[:10], 1):
        direction = "📥" if msg["type"] == "incoming" else "📤"
        print(f"{i}. {direction} {msg['type']}: {msg['text'][:50]}")

if __name__ == "__main__":
    asyncio.run(main())
