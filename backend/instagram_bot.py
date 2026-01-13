#!/usr/bin/env python3
"""
Instagram Bot with AI Builder Integration
==========================================
Based on step1_open_messages.py architecture

Flow:
1. Instagram ochish
2. Messages (Direct) iconni topish va bosish
3. Requests bo'limiga o'tish
4. Select mode faollashtirish
5. Barcha requestlarni select qilish (scroll bilan)
6. Accept (Принять) tugmasini bosish
7. "Общие" (General) papkasini tanlash (dialog)
8. Back tugmasini bosish
9. "Общие" tabiga o'tish
10. Yangi chatlarni topish va AI Builder bot bilan javob yuborish
"""

import asyncio
import json
import random
import time
import sys
import os
import re
import sqlite3
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Optional, List, Dict, Tuple, Set
from dataclasses import dataclass

# Add path
AMOCRM_PATH = "/Users/jamshid/Desktop/xanavi/amocrm"
if AMOCRM_PATH not in sys.path:
    sys.path.insert(0, AMOCRM_PATH)

import uiautomator2 as u2


@dataclass
class BotConfig:
    """Bot configuration"""
    bot_id: str
    user_id: int
    device_serial: Optional[str] = None  # ADB device serial (None = auto-detect)
    db_path: str = "backend/main.db"
    max_scroll_attempts: int = 20
    max_days: int = 7  # Only respond to messages within this many days
    reels_after_messages: Tuple[int, int] = (3, 7)
    reels_count: Tuple[int, int] = (2, 5)
    reels_watch_time: Tuple[float, float] = (4.0, 12.0)


class InstagramAutomation:
    """Instagram automation with AI Builder integration - follows step1 architecture exactly"""

    PACKAGE = "com.instagram.android"

    def __init__(self, config: BotConfig):
        self.config = config
        self.device = None
        self.newly_accepted_users: Set[str] = set()
        self.messages_sent = 0
        self.last_reels_at: Optional[datetime] = None

        print("🚀 Instagram Automation - AI Builder")
        print("=" * 50)

    # ==================== DEVICE ====================

    def connect(self) -> bool:
        """Connect to Android device"""
        serial = self.config.device_serial
        print(f"📱 Connecting to device{f' ({serial})' if serial else ''}...")
        try:
            if serial:
                self.device = u2.connect(serial)
            else:
                self.device = u2.connect()
            info = self.device.info
            print(f"✅ Connected: {info.get('productName', 'Unknown')}")
            print(f"   Screen: {info.get('displayWidth')}x{info.get('displayHeight')}")
            return True
        except Exception as e:
            print(f"❌ Connection failed: {e}")
            return False

    def start_instagram(self) -> bool:
        """Start Instagram app with retry logic"""
        print("\n📸 Starting Instagram...")

        # First, stop Instagram if it's running in background (clean start)
        try:
            self.device.app_stop(self.PACKAGE)
            time.sleep(1)
        except:
            pass

        # Try to start Instagram up to 3 times
        for attempt in range(3):
            print(f"   Attempt {attempt + 1}/3...")
            self.device.app_start(self.PACKAGE)
            time.sleep(3)  # Wait longer for app to fully load

            current = self.device.app_current()
            if self.PACKAGE in current.get('package', ''):
                print("✅ Instagram opened successfully")
                return True
            else:
                print(f"   ⚠️ Current app: {current.get('package', 'unknown')}")
                if attempt < 2:
                    print("   Retrying...")
                    time.sleep(2)

        print(f"❌ Failed to open Instagram after 3 attempts")
        return False

    def close_instagram(self):
        """Close Instagram app (stop, not kill) - for pause between cycles"""
        print("\n📴 Closing Instagram...")
        try:
            self.device.app_stop(self.PACKAGE)
            print("✅ Instagram closed")
        except Exception as e:
            print(f"⚠️ Failed to close Instagram: {e}")

    def kill_instagram(self):
        """Force kill Instagram app"""
        print("\n💀 Force killing Instagram...")
        try:
            self.device.app_clear(self.PACKAGE)
            print("✅ Instagram killed and data cleared")
        except Exception as e:
            print(f"⚠️ Failed to kill Instagram: {e}")

    def dump_ui(self, save_file: str = None) -> str:
        """Get UI XML hierarchy"""
        print(f"\n📄 Dumping UI hierarchy...")
        start = time.time()
        xml_content = self.device.dump_hierarchy()
        duration = time.time() - start
        print(f"✅ Dump complete ({duration:.2f}s)")

        if save_file:
            with open(save_file, 'w', encoding='utf-8') as f:
                f.write(xml_content)
        return xml_content

    def tap(self, coords: Tuple[int, int], delay: float = 1.0):
        """Tap at coordinates"""
        x, y = coords
        print(f"\n👆 Tapping at ({x}, {y})...")
        self.device.click(x, y)
        time.sleep(delay)
        print("✅ Tapped!")

    def scroll_down(self, slow: bool = False):
        """Scroll down on screen"""
        print("\n📜 Scrolling down...")
        w, h = self.device.window_size()
        # Small scroll distance to avoid missing users
        # Only scroll ~15% of screen height
        duration = 1.5 if slow else 1.0
        self.device.swipe(w // 2, int(h * 0.55), w // 2, int(h * 0.40), duration=duration)
        time.sleep(2.0)  # Wait for UI to settle
        print("✅ Scrolled!")

    def type_message(self, text: str):
        """Type text"""
        print(f"\n⌨️ Typing message: {text[:50]}...")
        self.device.send_keys(text)
        time.sleep(0.5)
        print("✅ Message typed!")

    # ==================== XML PARSING ====================

    def _parse_bounds(self, bounds_str: str) -> Optional[Dict]:
        """Parse bounds string to coordinates"""
        match = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', bounds_str)
        if match:
            x1, y1, x2, y2 = map(int, match.groups())
            return {
                'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2,
                'center': ((x1 + x2) // 2, (y1 + y2) // 2)
            }
        return None

    def parse_elements(self, xml_content: str) -> List[Dict]:
        """Parse all elements from XML"""
        elements = []
        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                text = node.get('text', '').strip()
                content_desc = node.get('content-desc', '').strip()
                resource_id = node.get('resource-id', '')
                bounds = node.get('bounds', '')
                clickable = node.get('clickable') == 'true'

                display_text = text or content_desc

                if bounds:
                    coords = self._parse_bounds(bounds)
                    if coords:
                        elements.append({
                            'text': display_text,
                            'resource_id': resource_id,
                            'coords': coords['center'],
                            'bounds': bounds,
                            'clickable': clickable
                        })

            print(f"📊 Parsed {len(elements)} elements")
        except Exception as e:
            print(f"❌ Parse error: {e}")
        return elements

    def parse_checkboxes(self, xml_content: str) -> List[Dict]:
        """Parse checkbox elements"""
        checkboxes = []
        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                class_name = node.get('class', '')
                resource_id = node.get('resource-id', '')
                checkable = node.get('checkable') == 'true'
                checked = node.get('checked') == 'true'
                bounds = node.get('bounds', '')
                content_desc = node.get('content-desc', '').strip()

                if (class_name == 'android.widget.CheckBox' and
                    'row_inbox_container' in resource_id and checkable):
                    coords = self._parse_bounds(bounds)
                    if coords:
                        username = content_desc.split(',')[0] if content_desc else 'Unknown'
                        checkboxes.append({
                            'username': username,
                            'checked': checked,
                            'coords': coords['center'],
                            'y_pos': coords['y1']
                        })
        except Exception as e:
            print(f"❌ Parse checkboxes error: {e}")
        return checkboxes

    def parse_time_from_desc(self, content_desc: str) -> Optional[int]:
        """
        Parse time from content_desc and return hours.
        Returns None if can't parse.

        Formats:
        - "X с." / "X сек." = X seconds → 0 hours
        - "X мин." = X minutes → 0 hours (< 1 hour)
        - "X ч." = X hours
        - "X дн." = X days
        - "X нед." = X weeks
        """
        # Seconds: "30 с." or "30 сек." → 0 hours (very recent)
        if re.search(r'\d+\s*(с\.|сек\.)', content_desc):
            return 0

        # Minutes: "5 мин." → 0 hours (< 1 hour, very recent)
        if re.search(r'\d+\s*мин\.', content_desc):
            return 0

        # Hours: "24 ч."
        match = re.search(r'(\d+)\s*ч\.', content_desc)
        if match:
            return int(match.group(1))

        # Days: "6 дн."
        match = re.search(r'(\d+)\s*дн\.', content_desc)
        if match:
            return int(match.group(1)) * 24

        # Weeks: "1 нед."
        match = re.search(r'(\d+)\s*нед\.', content_desc)
        if match:
            return int(match.group(1)) * 24 * 7

        return None

    def is_within_days(self, content_desc: str, max_days: int = 3) -> bool:
        """Check if message is within max_days"""
        hours = self.parse_time_from_desc(content_desc)
        if hours is None:
            return True  # Can't parse, include it
        max_hours = max_days * 24
        return hours <= max_hours

    def parse_all_chats(self, xml_content: str) -> List[Dict]:
        """
        Parse ALL chat elements (for checking oldest message time)
        """
        chats = []
        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                resource_id = node.get('resource-id', '')
                content_desc = node.get('content-desc', '').strip()
                bounds = node.get('bounds', '')
                clickable = node.get('clickable') == 'true'

                if 'row_inbox_container' in resource_id and clickable and content_desc:
                    coords = self._parse_bounds(bounds)
                    if coords:
                        username = content_desc.split(',')[0].strip()
                        hours = self.parse_time_from_desc(content_desc)
                        chats.append({
                            'username': username,
                            'content_desc': content_desc,
                            'coords': coords['center'],
                            'hours': hours,
                            'is_unread': 'не прочитано' in content_desc.lower()
                        })
        except Exception as e:
            print(f"❌ Parse chats error: {e}")
        return chats

    def parse_unread_chats(self, xml_content: str, max_days: int = 3) -> Tuple[List[Dict], int, bool]:
        """
        Parse unread chat elements (within max_days)
        Returns: (unread_list, skipped_old_count, reached_old_messages)
        """
        unread = []
        skipped_old = 0
        reached_old = False
        max_hours = max_days * 24

        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                resource_id = node.get('resource-id', '')
                content_desc = node.get('content-desc', '').strip()
                bounds = node.get('bounds', '')
                clickable = node.get('clickable') == 'true'

                if 'row_inbox_container' in resource_id and clickable and content_desc:
                    # Check time for ALL messages (not just unread)
                    hours = self.parse_time_from_desc(content_desc)
                    if hours is not None and hours > max_hours:
                        reached_old = True
                        # If it's also unread, count as skipped
                        if 'не прочитано' in content_desc.lower():
                            skipped_old += 1
                        continue

                    # Only add unread messages
                    if 'не прочитано' in content_desc.lower():
                        coords = self._parse_bounds(bounds)
                        if coords:
                            username = content_desc.split(',')[0].strip()
                            unread.append({
                                'username': username,
                                'content_desc': content_desc,
                                'coords': coords['center']
                            })

        except Exception as e:
            print(f"❌ Parse unread error: {e}")
        return unread, skipped_old, reached_old

    def read_chat_messages(self, xml_content: str) -> List[Dict]:
        """Read messages from chat"""
        messages = []
        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                resource_id = node.get('resource-id', '')
                text = node.get('text', '').strip()
                if 'direct_text_message_text_view' in resource_id and text:
                    messages.append({'text': text, 'resource_id': resource_id})
        except Exception as e:
            print(f"❌ Parse messages error: {e}")
        return messages

    # ==================== ELEMENT FINDERS ====================

    def find_messages_icon(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find messages/inbox icon"""
        print("\n🔍 Searching for Messages icon...")

        # 1-usul: Resource ID bo'yicha (eng ishonchli)
        for elem in elements:
            if 'inbox' in elem['resource_id'].lower() or 'direct_tab' in elem['resource_id'].lower():
                print(f"✅ Found by resource_id: {elem['resource_id']}")
                print(f"   Text/Desc: {elem['text']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        # 2-usul: Content-desc bo'yicha
        keywords = ['сообщен', 'message', 'direct', 'inbox', 'непрочитан']
        for elem in elements:
            text_lower = elem['text'].lower()
            for keyword in keywords:
                if keyword in text_lower:
                    print(f"✅ Found by keyword '{keyword}': {elem['text']}")
                    print(f"   Coords: {elem['coords']}")
                    return elem['coords']

        print("❌ Messages icon not found")
        return None

    def find_requests_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Requests/Запросы button"""
        print("\n🔍 Searching for Requests button...")

        keywords = ['запрос', 'request']
        exclude_text = ['meta ai', 'или поиска', 'основн', 'primary', 'general']
        exclude_resource = ['search', 'edit_text']

        # 1-usul: inbox_header_pill + "запрос" text
        for elem in elements:
            if 'inbox_header_pill' in elem['resource_id']:
                text_lower = elem['text'].lower()
                if any(kw in text_lower for kw in keywords):
                    print(f"✅ Found by resource_id + keyword:")
                    print(f"   Resource: {elem['resource_id']}")
                    print(f"   Text: {elem['text']}")
                    print(f"   Coords: {elem['coords']}")
                    return elem['coords']

        # 2-usul: Content-desc bo'yicha (Запросы, X непрочитанных)
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'непрочитанн' in text_lower and any(kw in text_lower for kw in keywords):
                print(f"✅ Found by content-desc: {elem['text'][:50]}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        # 3-usul: Oddiy text matching (exclude bilan)
        for elem in elements:
            if any(ex in elem['resource_id'].lower() for ex in exclude_resource):
                continue
            text_lower = elem['text'].lower()
            if any(ex in text_lower for ex in exclude_text):
                continue
            if any(kw in text_lower for kw in keywords):
                print(f"✅ Found by keyword: {elem['text']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        print("❌ Requests button not found")
        return None

    def find_select_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Select (Выбрать) button"""
        print("\n🔍 Searching for Select button...")

        keywords = ['выбрать', 'select', 'несколько']
        for elem in elements:
            text_lower = elem['text'].lower()
            if any(kw in text_lower for kw in keywords):
                print(f"✅ Found Select button: {elem['text'][:40]}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        print("❌ Select button not found")
        return None

    def find_accept_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Accept (Принять) button"""
        print("\n🔍 Searching for Accept button...")

        # 1-usul: Resource ID bo'yicha
        for elem in elements:
            if 'permissions_choice_button_right' in elem['resource_id']:
                print(f"✅ Found by resource_id: {elem['resource_id']}")
                print(f"   Text/Desc: {elem['text']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        # 2-usul: Text bo'yicha
        keywords = ['принять', 'accept']
        for elem in elements:
            text_lower = elem['text'].lower()
            if any(kw in text_lower for kw in keywords):
                if 'удалить' not in text_lower and 'delete' not in text_lower:
                    print(f"✅ Found by keyword: {elem['text']}")
                    print(f"   Coords: {elem['coords']}")
                    return elem['coords']

        print("❌ Accept button not found")
        return None

    def find_obshiy_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Общие (General) button in dialog"""
        print("\n🔍 Searching for 'Общие' button...")

        # 1-usul: Resource ID bo'yicha (secondary button)
        for elem in elements:
            if 'igds_alert_dialog_secondary_button' in elem['resource_id']:
                print(f"✅ Found by resource_id: {elem['resource_id']}")
                print(f"   Text: {elem['text']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        # 2-usul: Text bo'yicha
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'общие' in text_lower or 'general' in text_lower:
                print(f"✅ Found by keyword: {elem['text']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        print("❌ 'Общие' button not found")
        return None

    def find_obshiy_tab(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Общие tab in messages list"""
        print("\n🔍 Searching for 'Общие' tab...")

        # 1-usul: inbox_header_pill + "общ" text
        for elem in elements:
            if 'inbox_header_pill' in elem['resource_id']:
                text_lower = elem['text'].lower()
                if 'общ' in text_lower or 'general' in text_lower:
                    print(f"✅ Found by resource_id + keyword:")
                    print(f"   Resource: {elem['resource_id']}")
                    print(f"   Text: {elem['text']}")
                    print(f"   Coords: {elem['coords']}")
                    return elem['coords']

        # 2-usul: Faqat text bo'yicha (exclude bilan)
        exclude = ['основн', 'primary', 'запрос', 'request', 'dialog']
        for elem in elements:
            text_lower = elem['text'].lower()
            if ('общ' in text_lower or 'general' in text_lower):
                if not any(ex in text_lower for ex in exclude):
                    if 'dialog' not in elem['resource_id'].lower():
                        print(f"✅ Found by keyword: {elem['text']}")
                        print(f"   Coords: {elem['coords']}")
                        return elem['coords']

        print("❌ 'Общие' tab not found")
        return None

    def find_text_input(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find text input field"""
        print("\n🔍 Searching for text input...")
        for elem in elements:
            if 'row_thread_composer_edittext' in elem['resource_id']:
                print(f"✅ Found text input: {elem['resource_id']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']
        print("❌ Text input not found")
        return None

    def find_send_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find send button"""
        print("\n🔍 Searching for Send button...")
        for elem in elements:
            if 'send_button' in elem['resource_id'].lower():
                print(f"✅ Found Send button: {elem['resource_id']}")
                print(f"   Coords: {elem['coords']}")
                return elem['coords']

        for elem in elements:
            if 'отправить' in elem['text'].lower():
                print(f"✅ Found by keyword: {elem['text']}")
                return elem['coords']

        print("❌ Send button not found")
        return None

    def find_back_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Back button"""
        print("\n🔍 Searching for Back button...")
        for elem in elements:
            if 'action_bar_button_back' in elem['resource_id']:
                print(f"✅ Found by resource_id: {elem['resource_id']}")
                return elem['coords']

        for elem in elements:
            text_lower = elem['text'].lower()
            if 'назад' in text_lower or 'back' in text_lower:
                if 'systemui' not in elem['resource_id'].lower():
                    print(f"✅ Found by keyword: {elem['text']}")
                    return elem['coords']

        print("❌ Back button not found")
        return None

    # ==================== BOT BRIDGE ====================

    async def generate_response(self, messages: List[Dict], username: str) -> Optional[str]:
        """Generate response using AI Builder bot"""
        if not messages:
            return None

        last_message = messages[-1]['text']
        print(f"   💬 User message: {last_message[:50]}...")

        try:
            from backend.routers.execute import FlowExecutor

            conn = sqlite3.connect(self.config.db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (self.config.bot_id,))
            flow = cursor.fetchone()

            if not flow:
                print("   ❌ Bot flow not found")
                conn.close()
                return None

            conversation_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO bot_conversations (id, bot_id, user_id, external_user, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (conversation_id, self.config.bot_id, self.config.user_id, username,
                  datetime.now().isoformat(), datetime.now().isoformat()))

            cursor.execute("""
                INSERT INTO bot_messages (conversation_id, role, content, created_at)
                VALUES (?, 'user', ?, ?)
            """, (conversation_id, last_message, datetime.now().isoformat()))

            nodes = json.loads(flow["nodes"] or "[]")
            edges = json.loads(flow["edges"] or "[]")
            variables = json.loads(flow["variables"]) if flow["variables"] else {}

            executor = FlowExecutor(nodes, edges, variables)
            response = await executor.execute(last_message, self.config.user_id)

            cursor.execute("""
                INSERT INTO bot_messages (conversation_id, role, content, created_at)
                VALUES (?, 'assistant', ?, ?)
            """, (conversation_id, response, datetime.now().isoformat()))

            conn.commit()
            conn.close()

            print(f"   🤖 Generated response: {response[:50]}...")
            return response

        except Exception as e:
            print(f"   ❌ Generate response error: {e}")
            import traceback
            traceback.print_exc()
            return None

    # ==================== ACTIONS ====================

    def select_all_checkboxes(self) -> bool:
        """Select all checkboxes with scrolling"""
        print("\n" + "=" * 50)
        print("STEP 4: Select All Checkboxes")
        print("=" * 50)

        total_selected = 0
        max_scroll_attempts = 20
        scroll_count = 0
        no_new_found_count = 0
        previously_seen_usernames = set()

        while scroll_count < max_scroll_attempts:
            scroll_count += 1
            print(f"\n--- Iteration {scroll_count} ---")

            xml = self.dump_ui()
            checkboxes = self.parse_checkboxes(xml)
            print(f"📊 Found {len(checkboxes)} checkbox elements")

            unchecked = [cb for cb in checkboxes if not cb['checked']]
            new_unchecked = [cb for cb in unchecked
                           if cb['username'] not in previously_seen_usernames]

            print(f"   Unchecked: {len(unchecked)}, New: {len(new_unchecked)}")

            if not new_unchecked:
                no_new_found_count += 1
                print(f"   No new unchecked found (attempt {no_new_found_count})")

                if no_new_found_count >= 2:
                    print("\n✅ All checkboxes selected!")
                    break

                self.scroll_down(slow=True)
                continue

            no_new_found_count = 0

            for cb in new_unchecked:
                print(f"   Selecting: {cb['username'][:30]}...")
                self.tap(cb['coords'], delay=0.6)  # Slightly longer delay
                total_selected += 1
                previously_seen_usernames.add(cb['username'])

            self.scroll_down(slow=True)

        print(f"\n📊 Total selected: {total_selected}")
        self.newly_accepted_users = previously_seen_usernames
        print(f"✅ Stored {len(self.newly_accepted_users)} usernames for processing.")
        return total_selected > 0

    def send_message(self, message_text: str) -> bool:
        """Send message in chat"""
        print(f"\n📤 Sending message...")

        xml = self.dump_ui()
        elements = self.parse_elements(xml)
        input_coords = self.find_text_input(elements)

        if not input_coords:
            print("❌ Text input not found")
            return False

        self.tap(input_coords, delay=0.5)
        time.sleep(0.5)

        self.type_message(message_text)
        time.sleep(0.5)

        xml_after = self.dump_ui()
        elements_after = self.parse_elements(xml_after)
        send_coords = self.find_send_button(elements_after)

        if not send_coords:
            print("⚠️ Send button not found, pressing Enter...")
            self.device.press("enter")
        else:
            self.tap(send_coords, delay=0.5)

        time.sleep(1)
        print("✅ Message sent!")
        return True

    # ==================== STATE MANAGEMENT ====================

    def detect_screen(self, xml_content: str = None) -> str:
        """
        Detect current screen
        Returns: 'messages_list', 'chat', 'reels', 'home', 'requests', 'unknown'
        """
        if xml_content is None:
            xml_content = self.dump_ui()

        # Chat (inside a conversation)
        if 'row_thread_composer_edittext' in xml_content:
            return 'chat'

        # Messages list (inbox)
        if 'row_inbox_container' in xml_content:
            # Check if it's Requests or General
            if 'Запрос' in xml_content and 'inbox_header_pill' in xml_content:
                return 'requests'
            return 'messages_list'

        # Reels
        if 'clips_viewer' in xml_content or 'reel_viewer' in xml_content:
            return 'reels'

        # Home/Feed (has bottom navigation)
        if 'feed_tab' in xml_content and 'direct_tab' in xml_content:
            return 'home'

        return 'unknown'

    def restart_and_navigate(self, target: str = 'messages_list') -> bool:
        """
        Force stop Instagram and navigate to target screen
        target: 'messages_list', 'general_tab'
        """
        print("\n🔄 Restarting Instagram...")

        try:
            # Force stop Instagram
            self.device.app_stop(self.PACKAGE)
            time.sleep(2)

            # Reopen Instagram
            if not self.start_instagram():
                return False
            time.sleep(3)

            # Navigate to Messages
            xml = self.dump_ui()
            elements = self.parse_elements(xml)
            coords = self.find_messages_icon(elements)

            if coords:
                print("👆 Navigating to Messages...")
                self.tap(coords, delay=2)
            else:
                print("❌ Messages icon not found after restart")
                return False

            # If target is general_tab, go there
            if target == 'general_tab':
                xml = self.dump_ui()
                elements = self.parse_elements(xml)
                coords = self.find_obshiy_tab(elements)
                if coords:
                    print("👆 Navigating to Общие tab...")
                    self.tap(coords, delay=1)

            print("✅ Successfully restarted and navigated!")
            return True

        except Exception as e:
            print(f"❌ Restart failed: {e}")
            return False

    def ensure_on_screen(self, expected: str, max_attempts: int = 2) -> bool:
        """
        Ensure we're on expected screen, restart if not
        expected: 'messages_list', 'chat', 'general_tab'
        """
        for attempt in range(max_attempts):
            xml = self.dump_ui()
            current = self.detect_screen(xml)

            print(f"   📍 Current screen: {current}, expected: {expected}")

            # Check if we're on expected screen
            if expected == 'messages_list' and current in ['messages_list', 'requests']:
                return True
            if expected == 'chat' and current == 'chat':
                return True
            if expected == 'general_tab' and current == 'messages_list':
                # Check if we're on Общие tab specifically
                if 'Общие' in xml or 'общие' in xml.lower():
                    return True

            # Not on expected screen - try soft recovery first
            if attempt == 0:
                print(f"   ⚠️ Wrong screen! Attempting soft recovery...")

                if current == 'chat':
                    # Try back button
                    self.device.press("back")
                    time.sleep(1.5)
                    continue

                if current == 'reels' or current == 'home':
                    # Try to tap Messages tab
                    elements = self.parse_elements(xml)
                    coords = self.find_messages_icon(elements)
                    if coords:
                        self.tap(coords, delay=2)
                        continue

            # Soft recovery failed - hard restart
            print(f"   🔄 Soft recovery failed, restarting Instagram...")
            if self.restart_and_navigate('messages_list'):
                continue
            else:
                return False

        return False

    # ==================== ANTI-BOT ====================

    def should_watch_reels(self) -> bool:
        """Check if should watch reels"""
        threshold = random.randint(*self.config.reels_after_messages)
        if self.messages_sent >= threshold:
            if self.last_reels_at:
                elapsed = (datetime.now() - self.last_reels_at).total_seconds()
                if elapsed < 180:
                    return False
            return True
        return False

    def find_reels_tab(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Reels tab"""
        print("\n🔍 Searching for Reels tab...")

        # Method 1: by resource_id (clips_tab)
        for elem in elements:
            if 'clips_tab' in elem['resource_id']:
                print(f"✅ Found Reels by resource_id: {elem['resource_id']}")
                return elem['coords']

        # Method 2: by content_desc
        for elem in elements:
            if 'reels' in elem['text'].lower():
                print(f"✅ Found Reels by content_desc: {elem['text']}")
                return elem['coords']

        print("❌ Reels tab not found")
        return None

    def watch_reels(self):
        """Watch some reels to appear human"""
        count = random.randint(*self.config.reels_count)
        print(f"\n📺 Anti-bot: Watching {count} reels...")

        try:
            # Get current screen
            xml = self.dump_ui()
            elements = self.parse_elements(xml)

            # Find and tap Reels tab
            coords = self.find_reels_tab(elements)
            if not coords:
                print("⚠️ Reels tab not found, skipping...")
                return

            self.tap(coords, delay=3)

            w, h = self.device.window_size()

            # Watch reels
            for i in range(count):
                watch_time = random.uniform(*self.config.reels_watch_time)
                print(f"   👀 Reel {i+1}/{count} - watching {watch_time:.1f}s")
                time.sleep(watch_time)

                # Random like (10% chance)
                if random.random() < 0.1:
                    print("   ❤️ Double-tap like!")
                    self.device.click(w // 2, h // 2)
                    time.sleep(0.1)
                    self.device.click(w // 2, h // 2)
                    time.sleep(0.5)

                # Swipe to next reel (except last one)
                if i < count - 1:
                    print("   ⬆️ Swiping to next reel...")
                    self.device.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.3), duration=0.3)
                    time.sleep(1)

            self.last_reels_at = datetime.now()
            self.messages_sent = 0
            print("✅ Done watching reels!")

        except Exception as e:
            print(f"❌ Reels error: {e}")
            import traceback
            traceback.print_exc()

    def navigate_to_general(self):
        """Navigate back to General tab after reels (with state management)"""
        print("\n🔙 Returning to Messages (General tab)...")

        # Use state management to ensure we're on messages list
        if not self.ensure_on_screen('messages_list'):
            # If soft recovery failed, hard restart
            self.restart_and_navigate('general_tab')
            return

        # Now go to General tab
        xml = self.dump_ui()
        elements = self.parse_elements(xml)
        coords = self.find_obshiy_tab(elements)
        if coords:
            print("👆 Tapping Общие tab...")
            self.tap(coords, delay=1)

        print("✅ Successfully navigated to General tab!")

    # ==================== MAIN FLOW ====================

    async def run(self):
        """Main flow - exactly like step1_open_messages.py"""

        if not self.connect():
            return False

        # ==================== STEP 1 ====================
        print("\n" + "=" * 50)
        print("STEP 1: Open Instagram & Tap Messages")
        print("=" * 50)

        if not self.start_instagram():
            return False
        time.sleep(2)

        xml = self.dump_ui()
        elements = self.parse_elements(xml)
        coords = self.find_messages_icon(elements)

        if not coords:
            print("\n❌ FAILED: Could not find Messages icon")
            return False

        self.tap(coords)
        time.sleep(2)

        # ==================== STEP 2 ====================
        print("\n" + "=" * 50)
        print("STEP 2: Find & Tap Requests")
        print("=" * 50)

        xml_direct = self.dump_ui()
        elements_direct = self.parse_elements(xml_direct)
        requests_coords = self.find_requests_button(elements_direct)

        if not requests_coords:
            print("\n❌ FAILED: Could not find Requests button")
            print("   Checking available elements...")
            print("\n📋 Available clickable elements:")
            for i, elem in enumerate(elements_direct[:20]):
                if elem['clickable'] and elem['text']:
                    print(f"   {i+1}. {elem['text'][:50]}")
            # Skip to step 8
        else:
            self.tap(requests_coords)
            time.sleep(2)

            xml_requests = self.dump_ui()

            # ==================== STEP 3 ====================
            print("\n" + "=" * 50)
            print("STEP 3: Find & Tap Select Button")
            print("=" * 50)

            elements_requests = self.parse_elements(xml_requests)
            select_coords = self.find_select_button(elements_requests)

            if not select_coords:
                # ========== REQUESTLAR YO'Q - SKIP STEPS 4-7 ==========
                print("\n📭 No requests found (Select button not available)")
                print("   Skipping to Общие tab...")
                self.device.press("back")
                time.sleep(2)
            else:
                # ========== REQUESTLAR BOR - STEPS 4-7 ==========
                self.tap(select_coords)
                time.sleep(1)

                print("\n" + "=" * 50)
                print("✅ Select mode activated!")
                print("=" * 50)

                # ==================== STEP 4 ====================
                if not self.select_all_checkboxes():
                    print("\n⚠️ WARNING: Could not select checkboxes")

                # ==================== STEP 5 ====================
                print("\n" + "=" * 50)
                print("STEP 5: Accept All Selected Requests")
                print("=" * 50)

                xml_accept = self.dump_ui()
                elements_accept = self.parse_elements(xml_accept)
                accept_coords = self.find_accept_button(elements_accept)

                if accept_coords:
                    self.tap(accept_coords)
                    time.sleep(2)

                    # ==================== STEP 6 ====================
                    print("\n" + "=" * 50)
                    print("STEP 6: Select 'Общие' (General) folder")
                    print("=" * 50)

                    xml_dialog = self.dump_ui()
                    elements_dialog = self.parse_elements(xml_dialog)
                    obshiy_coords = self.find_obshiy_button(elements_dialog)

                    if obshiy_coords:
                        self.tap(obshiy_coords)
                        time.sleep(2)

                # ==================== STEP 7 ====================
                print("\n" + "=" * 50)
                print("STEP 7: Go Back to Messages List")
                print("=" * 50)

                xml_back = self.dump_ui()
                elements_back = self.parse_elements(xml_back)
                back_coords = self.find_back_button(elements_back)

                if not back_coords:
                    print("\n⚠️ WARNING: Back button not found")
                    print("   Trying device back button...")
                    self.device.press("back")
                    time.sleep(2)
                else:
                    self.tap(back_coords)
                    time.sleep(2)

        # ==================== STEP 8 ====================
        print("\n" + "=" * 50)
        print("STEP 8: Open 'Общие' (General) Tab")
        print("=" * 50)

        xml_messages = self.dump_ui()
        elements_messages = self.parse_elements(xml_messages)
        obshiy_tab_coords = self.find_obshiy_tab(elements_messages)

        if not obshiy_tab_coords:
            print("\n⚠️ WARNING: 'Общие' tab not found")
            print("   May need to scroll tabs or check UI")
        else:
            self.tap(obshiy_tab_coords)
            time.sleep(2)

        print("\n" + "=" * 50)
        print("✅ Requests accepted and moved to Общие!")
        print("=" * 50)

        # ==================== STEP 9 ====================
        print("\n" + "=" * 50)
        print("STEP 9: Process ALL Unread Chats")
        print("=" * 50)

        processed_count = 0
        scroll_attempts = 0
        max_scrolls = self.config.max_scroll_attempts
        no_new_found_in_a_row = 0
        processed_usernames = set()  # Track who we've already processed

        while scroll_attempts < max_scrolls:
            scroll_attempts += 1
            print(f"\n--- Scroll Iteration {scroll_attempts}/{max_scrolls} ---")

            xml_chats = self.dump_ui()

            # Debug: Show all visible chats
            all_chats = self.parse_all_chats(xml_chats)
            if all_chats:
                print(f"   👥 Visible chats ({len(all_chats)}):")
                for chat in all_chats[:5]:  # Show first 5
                    time_str = f"{chat['hours']}h" if chat['hours'] is not None else "?"
                    unread_mark = "📩" if chat['is_unread'] else "✓"
                    print(f"      {unread_mark} {chat['username'][:20]} ({time_str})")
                if len(all_chats) > 5:
                    print(f"      ... and {len(all_chats) - 5} more")

            visible_unread_chats, skipped_old, reached_old = self.parse_unread_chats(xml_chats, self.config.max_days)

            # Filter out already processed
            new_unread = [c for c in visible_unread_chats if c['username'] not in processed_usernames]

            # Log status
            if skipped_old > 0:
                print(f"   ⏭️ Skipped {skipped_old} old unread messages (>{self.config.max_days} days)")
            if reached_old:
                print(f"   📅 Reached messages older than {self.config.max_days} days")
            print(f"   📊 {len(visible_unread_chats)} recent unread, {len(new_unread)} new to process")

            # Stopping conditions
            if not new_unread:
                # If we've reached old messages (any message > max_days) - stop scrolling
                if reached_old:
                    print(f"   🛑 Reached old messages boundary (>{self.config.max_days} days). Stopping scroll.")
                    break

                # Check if we're at end of list (no chats visible or same chats as before)
                if not all_chats:
                    print("   📭 No chats visible - list is empty")
                    break

                no_new_found_in_a_row += 1
                print(f"   No unread found, continuing to scroll... (attempt {no_new_found_in_a_row})")

                # Keep scrolling until we reach max_days boundary (but respect max_scrolls limit)
                self.scroll_down()
                time.sleep(1)
                continue

            no_new_found_in_a_row = 0

            for idx, chat in enumerate(new_unread):
                username = chat['username']
                print(f"\n👤 Processing ({idx+1}/{len(new_unread)}): {username}")
                processed_usernames.add(username)

                # Small delay between users to avoid missing
                if idx > 0:
                    time.sleep(0.5)

                # ===== CHATNI QAYTA ISHLASH =====
                print(f"   📱 Opening chat...")
                self.tap(chat['coords'], delay=0.8)
                time.sleep(2.5)  # Wait longer for chat to fully load

                xml_chat = self.dump_ui()
                messages = self.read_chat_messages(xml_chat)
                print(f"   📖 Messages in chat ({len(messages)}):")
                for i, msg in enumerate(messages[-5:]):
                    print(f"      {i+1}. {msg['text'][:60]}...")

                if messages:
                    response_text = await self.generate_response(messages, username)
                    if response_text:
                        self.send_message(response_text)
                        self.messages_sent += 1
                        processed_count += 1
                    else:
                        print("   ⚠️ Could not generate response")
                else:
                    print("   ⚠️ No messages to respond to")

                # Return to chat list (with state verification)
                print("   🔙 Returning to chat list...")
                self.device.press("back")
                time.sleep(2)  # Wait longer for transition

                # Verify we're back in messages list
                if not self.ensure_on_screen('messages_list'):
                    print("   ⚠️ Failed to return to messages, restarting...")
                    self.restart_and_navigate('general_tab')
                # =================================

                # Check reels
                if self.should_watch_reels():
                    self.watch_reels()
                    self.navigate_to_general()

            # Scroll to find more unread (slow scroll to not miss users)
            self.scroll_down(slow=True)
            time.sleep(0.5)

        # Yakuniy hisobot
        print("\n" + "=" * 50)
        print(f"✅ SUCCESS! Processed {processed_count} unread chats.")
        print("=" * 50)

        return True


# ============================================================================
# CLI
# ============================================================================

async def main():
    import argparse

    parser = argparse.ArgumentParser(description="Instagram Bot with AI Builder")
    parser.add_argument("--bot-id", required=True, help="Bot ID from database")
    parser.add_argument("--user-id", type=int, required=True, help="User ID")
    parser.add_argument("--test", action="store_true", help="Test mode - analyze screen only")

    args = parser.parse_args()

    config = BotConfig(bot_id=args.bot_id, user_id=args.user_id)
    bot = InstagramAutomation(config)

    if args.test:
        if bot.connect():
            bot.start_instagram()
            time.sleep(2)
            xml = bot.dump_ui()
            elements = bot.parse_elements(xml)
            print(f"\nElements with text:")
            for e in elements[:30]:
                if e['text']:
                    print(f"  {e['text'][:60]} | {e['resource_id'].split('/')[-1]}")
    else:
        try:
            success = await bot.run()
            if success:
                print("\n🎉 All steps completed!")
            else:
                print("\n❌ Automation failed")
        except Exception as e:
            print(f"\n❌ Error: {e}")
            import traceback
            traceback.print_exc()


if __name__ == "__main__":
    asyncio.run(main())
