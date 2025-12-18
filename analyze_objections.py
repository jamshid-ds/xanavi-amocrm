#!/usr/bin/env python3
"""
Objection Analyzer - Universal script for any account
Usage: python analyze_objections.py <username> [target_calls]
Example: python analyze_objections.py tashjetour 250
"""

import sqlite3
import json
import os
import re
import sys
import google.genai as genai
from google.genai import types as genai_types
from datetime import datetime

# Config
DB_PATH = "main.db"
PROMPT_FILE = "prompt.txt"
MODEL = "gemini-2.5-flash"
THINKING_BUDGET = 300
DEFAULT_TARGET = 250

def get_user_id(username):
    """Get user_id from username"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM users WHERE username = ?", (username,))
    result = cursor.fetchone()
    conn.close()
    return result[0] if result else None

def init_output_db(output_db):
    """Create output database with full schema"""
    conn = sqlite3.connect(output_db)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS objection_analysis (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            call_id INTEGER,
            operator_name TEXT,
            objection_text TEXT,
            objection_group TEXT,
            handling_score INTEGER,
            was_resolved BOOLEAN DEFAULT 0,
            clarifying_questions INTEGER DEFAULT 0,
            analyzed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()

def get_all_calls(user_id):
    """Get all calls for user with operator name"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, transcription, operator_name, length(transcription) as len
        FROM calls
        WHERE transcription IS NOT NULL
          AND length(transcription) BETWEEN 2000 AND 30000
          AND user_id = ?
        ORDER BY RANDOM()
    """, (user_id,))
    calls = cursor.fetchall()
    conn.close()
    return calls

def load_prompt():
    """Load prompt from file"""
    if os.path.exists(PROMPT_FILE):
        with open(PROMPT_FILE, 'r', encoding='utf-8') as f:
            return f.read()
    else:
        raise FileNotFoundError(f"Prompt file not found: {PROMPT_FILE}")

def clean_transcription(text):
    """Remove XANAVI tags"""
    return re.sub(r'<<<XANAVI_[A-Z_]+>>>(.*?)<<</XANAVI_[A-Z_]+>>>', r'\1', text)

def analyze_call(client, system_prompt, call_id, transcription):
    """Analyze a single call"""
    clean_trans = clean_transcription(transcription)

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[
                genai_types.Content(
                    role="user",
                    parts=[genai_types.Part(text=clean_trans)]
                )
            ],
            config=genai_types.GenerateContentConfig(
                system_instruction=system_prompt,
                thinking_config=genai_types.ThinkingConfig(
                    thinking_budget=THINKING_BUDGET
                ),
                temperature=0.2,
            )
        )

        # Extract response
        response_text = None
        if response.candidates and len(response.candidates) > 0:
            for part in response.candidates[0].content.parts:
                if hasattr(part, 'text') and part.text and not (hasattr(part, 'thought') and part.thought):
                    response_text = part.text
                    break

        if not response_text:
            return None

        # Parse JSON
        json_match = re.search(r'```json\s*(.*?)\s*```', response_text, re.DOTALL)
        if json_match:
            json_str = json_match.group(1)
        else:
            json_str = response_text.strip()

        result = json.loads(json_str)

        # Parse objections with full fields
        objections = []
        for obj in result.get("objections", []):
            objections.append({
                "text": obj.get("objection_text", ""),
                "group": obj.get("objection_group", ""),
                "score": obj.get("handling_score", 0),
                "was_resolved": obj.get("was_resolved", False),
                "clarifying_questions": obj.get("clarifying_questions", 0)
            })

        return objections

    except Exception as e:
        print(f"      Error: {e}")
        return None

def save_objections(output_db, call_id, operator_name, objections):
    """Save objections to output database"""
    conn = sqlite3.connect(output_db)
    cursor = conn.cursor()

    for obj in objections:
        cursor.execute("""
            INSERT INTO objection_analysis
            (call_id, operator_name, objection_text, objection_group, handling_score, was_resolved, clarifying_questions)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            call_id,
            operator_name,
            obj["text"],
            obj["group"],
            obj["score"],
            1 if obj["was_resolved"] else 0,
            obj["clarifying_questions"]
        ))

    conn.commit()
    conn.close()

def main():
    # Parse arguments
    if len(sys.argv) < 2:
        print("Usage: python analyze_objections.py <username> [target_calls]")
        print("Example: python analyze_objections.py tashjetour 250")
        print("\nAvailable users:")
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute("SELECT id, username FROM users")
        for uid, uname in cursor.fetchall():
            print(f"  {uid}: {uname}")
        conn.close()
        return

    username = sys.argv[1]
    target_calls = int(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_TARGET

    # Get user ID
    user_id = get_user_id(username)
    if not user_id:
        print(f"ERROR: User '{username}' not found!")
        return

    output_db = f"objections_{username}.db"

    print("=" * 70)
    print("OBJECTION ANALYZER")
    print(f"Account: {username} (user_id: {user_id})")
    print(f"Target: {target_calls} calls with objections")
    print(f"Model: {MODEL}")
    print(f"Output: {output_db}")
    print("=" * 70)

    # Initialize
    init_output_db(output_db)

    # API key
    api_key = None
    if os.path.exists(".env"):
        with open(".env") as f:
            for line in f:
                if "GEMINI_API_KEY=" in line or "GOOGLE_API_KEY=" in line:
                    api_key = line.split("=", 1)[1].strip().strip('"\'')
                    break

    if not api_key:
        print("ERROR: No API key found in .env!")
        return

    client = genai.Client(api_key=api_key)
    system_prompt = load_prompt()

    # Get calls
    print("\nFetching calls...")
    calls = get_all_calls(user_id)
    print(f"Found {len(calls)} calls in database")

    # Analyze
    calls_with_objections = 0
    total_objections = 0
    analyzed = 0

    print("\n" + "=" * 70)
    print("ANALYZING...")
    print("=" * 70)

    for call_id, transcription, operator_name, length in calls:
        if calls_with_objections >= target_calls:
            break

        analyzed += 1
        operator = operator_name or "Unknown"

        print(f"\n[{calls_with_objections}/{target_calls}] Call #{call_id} | {operator} | {length} chars")

        objections = analyze_call(client, system_prompt, call_id, transcription)

        if objections is None:
            print("  ✗ Failed")
            continue

        if len(objections) > 0:
            calls_with_objections += 1
            total_objections += len(objections)

            # Save to DB
            save_objections(output_db, call_id, operator, objections)

            print(f"  ✓ {len(objections)} objections")
            for obj in objections:
                resolved = "✓" if obj["was_resolved"] else "✗"
                print(f"      [{obj['group']}] {obj['text']} → {obj['score']}% (R:{resolved} Q:{obj['clarifying_questions']})")
        else:
            print("  ⊘ No objections")

    # Summary
    print("\n" + "=" * 70)
    print("SUMMARY")
    print("=" * 70)
    print(f"Analyzed: {analyzed} calls")
    print(f"With objections: {calls_with_objections}")
    print(f"Total objections: {total_objections}")
    print(f"Saved to: {output_db}")

    # Show stats from output DB
    conn = sqlite3.connect(output_db)
    cursor = conn.cursor()

    cursor.execute("""
        SELECT objection_group, COUNT(*), AVG(handling_score),
               SUM(was_resolved)*100.0/COUNT(*), AVG(clarifying_questions)
        FROM objection_analysis
        GROUP BY objection_group
        ORDER BY COUNT(*) DESC
    """)
    groups = cursor.fetchall()

    print("\nBy category:")
    print(f"  {'Category':<12} {'Count':>6} {'Avg Score':>10} {'Success%':>10} {'Avg Q':>8}")
    print("  " + "-" * 48)
    for g, count, avg, success_pct, avg_q in groups:
        print(f"  {g:<12} {count:>6} {avg:>9.0f}% {success_pct:>9.0f}% {avg_q:>7.1f}")

    cursor.execute("""
        SELECT operator_name, COUNT(*), AVG(handling_score), SUM(was_resolved)*100.0/COUNT(*), AVG(clarifying_questions)
        FROM objection_analysis
        GROUP BY operator_name
        ORDER BY COUNT(*) DESC
        LIMIT 10
    """)
    operators = cursor.fetchall()

    print("\nTop operators by objection count:")
    print(f"  {'Operator':<20} {'Count':>6} {'Avg Score':>10} {'Success%':>10} {'Avg Q':>8}")
    print("  " + "-" * 56)
    for op, count, avg, success_pct, avg_q in operators:
        print(f"  {op:<20} {count:>6} {avg:>9.0f}% {success_pct:>9.0f}% {avg_q:>7.1f}")

    conn.close()

if __name__ == "__main__":
    main()
