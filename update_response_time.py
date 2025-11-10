#!/usr/bin/env python3
"""
Update response_time for existing Instagram chats in database
Run this script once to populate response_time for existing Instagram messages
"""

import sqlite3
import sys

def calculate_response_time_from_transcript(transcript: str) -> int:
    """
    Parse transcript and calculate average response time
    Transcript format:
        Клиент: message text
        Оператор: reply text
        Бот: bot reply
    """
    lines = transcript.strip().split('\n')

    # This won't work because transcript doesn't have timestamps
    # We need to fetch messages from AmoCRM API again
    # For now, return None
    return None

def main():
    db_path = "main.db"

    print("="*80)
    print("Updating response_time for existing Instagram chats")
    print("="*80)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Get all Instagram chats without response_time
    cursor.execute("""
        SELECT id, amocrm_lead_id, transcription, user_id
        FROM calls
        WHERE source_type = 'instagram' AND response_time IS NULL
    """)

    instagram_chats = cursor.fetchall()

    print(f"\n📊 Found {len(instagram_chats)} Instagram chats without response_time\n")

    if len(instagram_chats) == 0:
        print("✅ All Instagram chats already have response_time!")
        return

    print("ℹ️  To calculate response_time for existing chats, you need to:")
    print("   1. Re-run Instagram sync for affected users")
    print("   2. The sync will update existing chats with response_time")
    print("\nExample:")
    print("   python3 -m backend.instagram_sync <user_id>")

    # Group by user_id
    user_ids = {}
    for chat in instagram_chats:
        user_id = chat['user_id']
        if user_id not in user_ids:
            user_ids[user_id] = 0
        user_ids[user_id] += 1

    print(f"\n📋 Chats by user:")
    for user_id, count in user_ids.items():
        print(f"   User {user_id}: {count} chats")

    conn.close()

if __name__ == "__main__":
    main()
