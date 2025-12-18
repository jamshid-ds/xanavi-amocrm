#!/usr/bin/env python3
"""Call Duration Statistics by Account"""

import sqlite3
import re

conn = sqlite3.connect("main.db")
cursor = conn.cursor()

cursor.execute("SELECT id, username FROM users")
users = cursor.fetchall()

for user_id, username in users:
    cursor.execute("""
        SELECT id, transcription
        FROM calls
        WHERE user_id = ? AND transcription IS NOT NULL AND source_type = 'call'
    """, (user_id,))
    calls = cursor.fetchall()

    if not calls:
        continue

    buckets = {
        "0-1 min": 0,
        "1-2 min": 0,
        "2-3 min": 0,
        "3-4 min": 0,
        "4-5 min": 0,
        "5+ min": 0
    }

    total = 0
    for call_id, transcription in calls:
        timestamps = re.findall(r'\((\d{1,2}:\d{2}(?::\d{2})?)', transcription or "")

        if not timestamps:
            continue

        last_ts = timestamps[-1]
        parts = last_ts.split(":")

        if len(parts) == 2:
            minutes = int(parts[0])
            seconds = int(parts[1])
        else:
            minutes = int(parts[0]) * 60 + int(parts[1])
            seconds = int(parts[2])

        total_minutes = minutes + seconds / 60
        total += 1

        if total_minutes < 1:
            buckets["0-1 min"] += 1
        elif total_minutes < 2:
            buckets["1-2 min"] += 1
        elif total_minutes < 3:
            buckets["2-3 min"] += 1
        elif total_minutes < 4:
            buckets["3-4 min"] += 1
        elif total_minutes < 5:
            buckets["4-5 min"] += 1
        else:
            buckets["5+ min"] += 1

    if total > 0:
        print(f"\n{'='*50}")
        print(f"{username.upper()} - {total} calls")
        print(f"{'='*50}")
        for bucket, count in buckets.items():
            pct = count * 100 / total
            bar = "█" * int(pct / 2)
            print(f"{bucket:>10}: {count:>5} ({pct:>5.1f}%) {bar}")

conn.close()
