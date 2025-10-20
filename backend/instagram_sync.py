#!/usr/bin/env python3
"""
Instagram Chat Sync Service
Daily sync: checks Instagram chats and analyzes new messages with Gemini 2.5 Flash
"""

import os
import time
import json
import requests
from datetime import datetime
from typing import List, Dict, Optional
import google.generativeai as genai
from dotenv import load_dotenv

from backend.database import get_db
from backend.ai_service import get_ai_service

load_dotenv()

AMOCRM_ACCESS_TOKEN = os.getenv("AMOCRM_ACCESS_TOKEN")
AMOCRM_DOMAIN = os.getenv("AMOCRM_DOMAIN", "xanavi")
RATE_LIMIT_DELAY = 1.3  # 50 req/min = 1.2s, safety margin


class InstagramSyncService:
    """Sync Instagram chats from AmoCRM and analyze with AI"""

    def __init__(self):
        self.domain = AMOCRM_DOMAIN
        self.token = AMOCRM_ACCESS_TOKEN
        self.base_url = f"https://{self.domain}.amocrm.ru"
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "X-Requested-With": "XMLHttpRequest",
        }
        self.ai_service = get_ai_service()

    def _rate_limit(self):
        """Sleep to respect rate limits (50 req/min)"""
        time.sleep(RATE_LIMIT_DELAY)

    def get_inbox_chats(self) -> List[Dict]:
        """
        Get Instagram chats from inbox
        Returns list of chats with lead_id, chat_id, contact info
        """
        print("\n📥 Fetching Instagram chats from inbox...")

        url = f"{self.base_url}/ajax/v4/inbox/list"
        params = {"page": 1, "limit": 250}

        all_chats = []
        seen_ids = set()

        while url and len(all_chats) < 100:  # Max 100 chats
            response = requests.get(url, headers=self.headers, params=params)
            self._rate_limit()

            if response.status_code != 200:
                print(f"❌ Error: {response.status_code}")
                break

            data = response.json()
            talks = data.get("_embedded", {}).get("talks", [])

            # Filter Instagram only & unique
            for talk in talks:
                if talk.get("chat_source") == "instagram_business":
                    talk_id = talk["id"]
                    if talk_id not in seen_ids:
                        all_chats.append({
                            "lead_id": talk["entity"]["id"],
                            "chat_id": talk["chat_id"],
                            "contact_id": talk.get("contact_id"),
                            "contact_name": talk.get("contact", {}).get("name"),
                            "last_message_at": talk.get("updated_at"),
                        })
                        seen_ids.add(talk_id)

            # Check for next page
            next_link = data.get("_links", {}).get("next")
            if next_link and len(talks) > 0:
                url = next_link.get("href")
                params = {}  # URL already has params
            else:
                break

        print(f"✅ Found {len(all_chats)} Instagram chats")
        return all_chats

    def sync_chats_to_db(self, chats: List[Dict]):
        """Save/update chats in database"""
        print(f"\n💾 Syncing {len(chats)} chats to database...")

        with get_db() as conn:
            cursor = conn.cursor()

            for chat in chats:
                # Check if exists
                cursor.execute(
                    "SELECT id, last_message_at FROM instagram_chats WHERE lead_id = ?",
                    (chat["lead_id"],)
                )
                existing = cursor.fetchone()

                if existing:
                    # Update if newer
                    if chat.get("last_message_at", 0) > existing[1]:
                        cursor.execute("""
                            UPDATE instagram_chats
                            SET chat_id = ?, contact_name = ?, last_message_at = ?, updated_at = CURRENT_TIMESTAMP
                            WHERE lead_id = ?
                        """, (
                            chat["chat_id"],
                            chat["contact_name"],
                            chat.get("last_message_at"),
                            chat["lead_id"]
                        ))
                else:
                    # Insert new
                    cursor.execute("""
                        INSERT INTO instagram_chats
                        (lead_id, chat_id, contact_id, contact_name, last_message_at)
                        VALUES (?, ?, ?, ?, ?)
                    """, (
                        chat["lead_id"],
                        chat["chat_id"],
                        chat.get("contact_id"),
                        chat["contact_name"],
                        chat.get("last_message_at"),
                    ))

            conn.commit()
            print(f"✅ Database synced")

    def get_lead_timeline(self, lead_id: int) -> Optional[Dict]:
        """Get full event timeline for a lead (includes all Instagram messages)"""
        url = f"{self.base_url}/ajax/v3/leads/{lead_id}/events_timeline"

        response = requests.get(url, headers=self.headers)
        self._rate_limit()

        if response.status_code == 200:
            return response.json()
        else:
            print(f"❌ Failed to get timeline for lead {lead_id}: {response.status_code}")
            return None

    def extract_instagram_messages(self, timeline: Dict) -> List[Dict]:
        """
        Extract Instagram DIRECT MESSAGES from timeline (not comments!)
        Returns sorted list (oldest first) with: id, type, text, author, timestamp
        """
        items = timeline.get("_embedded", {}).get("items", [])
        messages = []

        for item in items:
            event_type = item.get("type")

            # type 89 = incoming, type 90 = outgoing
            if event_type in [89, 90]:
                data = item.get("data", {})
                dialog_data = data.get("dialog", {})

                # FILTER: Only direct messages, not comments
                # dialog.category == 'main' → Direct Message
                # dialog.category == 'secondary' → Comment (skip!)
                if dialog_data.get("category") != "main":
                    continue

                message_data = data.get("message", {})
                author_data = data.get("author", {})

                messages.append({
                    "id": item.get("id"),
                    "type": "incoming" if event_type == 89 else "outgoing",
                    "text": message_data.get("text", ""),
                    "author_name": author_data.get("name", ""),
                    "author_username": author_data.get("origin_profile", ""),
                    "timestamp": item.get("date_create"),
                    "bot": author_data.get("bot", False),
                })

        # Sort by timestamp (oldest first for conversation flow)
        messages.sort(key=lambda x: x["timestamp"])

        return messages

    def analyze_chat_with_ai(self, lead_id: int, messages: List[Dict]) -> Optional[Dict]:
        """
        Analyze Instagram chat with Gemini 2.5 Flash
        Returns dict of {column_name: {value, confidence}}
        """
        if not messages:
            return None

        print(f"\n🤖 Analyzing chat for lead {lead_id} with Gemini 2.5 Flash...")

        # Build conversation transcript
        transcript_lines = []
        for msg in messages:
            role = "Клиент" if msg["type"] == "incoming" else "Оператор"
            if msg.get("bot"):
                role = "Бот"
            transcript_lines.append(f"{role}: {msg['text']}")

        transcript = "\n".join(transcript_lines)

        # Get active columns
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT column_name, description, data_type, list_options, short_description
                FROM dynamic_columns
                WHERE is_active = 1
            """)
            columns_data = cursor.fetchall()

        if not columns_data:
            print("  ℹ️  No active columns")
            return None

        # Build field list for AI
        field_list = []
        for row in columns_data:
            col_name, description, data_type, list_options, short_desc = row
            field_desc = short_desc if short_desc else description[:50]
            field_list.append(field_desc)

        # Ultra-minimal prompt for Gemini 2.5 Flash
        prompt = f"""Instagram чат транскрипт:
{transcript}

Извлеки поля:
{chr(10).join([f"{i+1}. {f}" for i, f in enumerate(field_list)])}

JSON: {{"{ '","'.join([row[0] for row in columns_data]) }":"..."}}
Нет инфо="-"."""

        try:
            model = genai.GenerativeModel("gemini-2.0-flash-exp")  # Fast & cheap

            response = model.generate_content(
                prompt,
                generation_config={"temperature": 0}
            )

            response_text = response.text.strip()

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            columns_json = json.loads(response_text)

            # Convert to standard format
            column_values = {}
            for col_name, raw_value in columns_json.items():
                col_info = None
                for row in columns_data:
                    if row[0] == col_name:
                        col_info = {
                            'data_type': row[2],
                            'list_options': json.loads(row[3]) if row[3] else None
                        }
                        break

                if col_info:
                    parsed_value = self.ai_service._parse_value(
                        str(raw_value),
                        col_info['data_type'],
                        col_info['list_options']
                    )
                    confidence = 0.80 if parsed_value is not None else 0.0
                    column_values[col_name] = {
                        "value": parsed_value,
                        "confidence": confidence
                    }

            print(f"  ✅ Analyzed {len(column_values)} fields")
            return column_values

        except Exception as e:
            print(f"  ❌ AI analysis error: {e}")
            return None

    def save_analysis_results(self, lead_id: int, column_values: Dict, last_message_id: str,
                            messages: List[Dict], chat_info: Dict):
        """Save AI analysis results to database and calls table"""
        if not column_values:
            return

        with get_db() as conn:
            cursor = conn.cursor()

            # Get column IDs
            cursor.execute("SELECT id, column_name FROM dynamic_columns WHERE is_active = 1")
            column_id_map = {row[1]: row[0] for row in cursor.fetchall()}

            # 1. Build transcript from messages
            transcript_lines = []
            for msg in messages:
                role = "Клиент" if msg["type"] == "incoming" else "Оператор"
                if msg.get("bot"):
                    role = "Бот"
                transcript_lines.append(f"{role}: {msg['text']}")
            transcript = "\n".join(transcript_lines)

            # Get Instagram username from messages
            instagram_username = None
            for msg in messages:
                if msg["type"] == "incoming" and msg.get("author_username"):
                    author_data = msg["author_username"]
                    # Extract username from JSON if present
                    if isinstance(author_data, str):
                        try:
                            import json
                            author_obj = json.loads(author_data)
                            instagram_username = author_obj.get("username", author_data)
                        except:
                            instagram_username = author_data
                    else:
                        instagram_username = str(author_data)
                    break

            # Fallback to contact name
            if not instagram_username:
                instagram_username = chat_info.get("contact_name", "Unknown")

            # 2. Check if Instagram chat already exists in calls
            cursor.execute("""
                SELECT id, call_created_at FROM calls
                WHERE amocrm_lead_id = ? AND source_type = 'instagram'
            """, (str(lead_id),))

            existing = cursor.fetchone()

            if existing:
                # Update existing record
                call_id, call_created_at = existing[0], existing[1]
                # Use message timestamp from messages, not current time
                message_timestamp = messages[-1]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    UPDATE calls
                    SET transcription = ?, phone_number = ?, created_at = ?, call_created_at = ?
                    WHERE id = ?
                """, (transcript, instagram_username, message_timestamp, message_timestamp, call_id))
            else:
                # Insert new record - use message timestamp, not current time
                message_timestamp = messages[-1]["timestamp"] if messages else int(time.time())
                cursor.execute("""
                    INSERT INTO calls (
                        amocrm_lead_id,
                        created_at,
                        call_created_at,
                        transcription,
                        phone_number,
                        source_type
                    ) VALUES (?, ?, ?, ?, ?, 'instagram')
                """, (
                    str(lead_id),
                    message_timestamp,
                    message_timestamp,
                    transcript,
                    instagram_username
                ))
                call_id = cursor.lastrowid

            # 3. Save dynamic column values
            for col_name, col_data in column_values.items():
                if col_name in column_id_map:
                    column_id = column_id_map[col_name]
                    cursor.execute("""
                        INSERT OR REPLACE INTO dynamic_column_values
                        (call_id, column_id, value, confidence)
                        VALUES (?, ?, ?, ?)
                    """, (
                        call_id,
                        column_id,
                        col_data.get("value"),
                        col_data.get("confidence", 0.8)
                    ))

            # 4. Update instagram_chats tracking
            cursor.execute("""
                UPDATE instagram_chats
                SET last_analyzed_message_id = ?, analyzed_at = ?
                WHERE lead_id = ?
            """, (last_message_id, int(time.time()), lead_id))

            conn.commit()

            print(f"  ✅ Saved to calls table (call_id={call_id}) with {len(column_values)} dynamic fields")

    def process_chat(self, chat_db_row: Dict):
        """Process single chat: get timeline, analyze if new messages"""
        lead_id = chat_db_row["lead_id"]
        last_analyzed_msg_id = chat_db_row.get("last_analyzed_message_id")

        print(f"\n{'='*80}")
        print(f"📱 Processing: {chat_db_row.get('contact_name')} (Lead {lead_id})")
        print(f"{'='*80}")

        # Get timeline
        timeline = self.get_lead_timeline(lead_id)
        if not timeline:
            return

        # Extract messages
        messages = self.extract_instagram_messages(timeline)
        if not messages:
            print("  ℹ️  No messages found")
            return

        print(f"  📨 Found {len(messages)} messages")

        # Check if new messages
        latest_msg_id = messages[-1]["id"]

        if latest_msg_id == last_analyzed_msg_id:
            print(f"  ✅ Already analyzed (no new messages)")
            return

        print(f"  🆕 New messages detected, analyzing...")

        # Analyze
        column_values = self.analyze_chat_with_ai(lead_id, messages)

        if column_values:
            self.save_analysis_results(lead_id, column_values, latest_msg_id, messages, chat_db_row)

    def run_daily_sync(self):
        """Main daily sync process"""
        print(f"\n{'='*80}")
        print(f"🚀 INSTAGRAM DAILY SYNC - {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print(f"{'='*80}")

        # Step 1: Get chats from inbox (weekly refresh)
        chats = self.get_inbox_chats()
        if chats:
            self.sync_chats_to_db(chats)

        # Step 2: Get chats from database
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT lead_id, chat_id, contact_name, last_analyzed_message_id
                FROM instagram_chats
                ORDER BY updated_at DESC
            """)
            db_chats = [dict(row) for row in cursor.fetchall()]

        print(f"\n📊 Processing {len(db_chats)} chats from database...")

        # Step 3: Process each chat
        for idx, chat in enumerate(db_chats, 1):
            print(f"\n[{idx}/{len(db_chats)}]", end=" ")
            self.process_chat(chat)

        print(f"\n{'='*80}")
        print(f"✅ INSTAGRAM SYNC COMPLETED")
        print(f"{'='*80}\n")


# Global instance
_instagram_sync = None


def get_instagram_sync() -> InstagramSyncService:
    """Get global sync instance"""
    global _instagram_sync
    if _instagram_sync is None:
        _instagram_sync = InstagramSyncService()
    return _instagram_sync


if __name__ == "__main__":
    # Run sync
    sync = InstagramSyncService()
    sync.run_daily_sync()
