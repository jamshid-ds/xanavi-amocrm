#!/usr/bin/env python3
"""
Instagram Bot with AI Builder Integration
==========================================
State Machine Architecture: Expected/Unexpected

Flow:
1. Instagram ochish → HOME state
2. Messages (Direct) iconni topish va bosish → DM_OSNOVNIE
3. Requests bo'limiga o'tish → ZAPROSIE
4. Select mode faollashtirish → ZAPROSIE_SELECT
5. Barcha requestlarni select qilish (scroll bilan)
6. Accept (Принять) tugmasini bosish → ZAPROSIE_DIALOG
7. "Общие" (General) papkasini tanlash → ZAPROSIE_EMPTY
8. Back tugmasini bosish → DM_OSNOVNIE
9. "Общие" tabiga o'tish → DM_OBSHIE
10. Yangi chatlarni topish va AI Builder bot bilan javob yuborish → CHAT ↔ DM_OBSHIE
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
from enum import Enum
from typing import Optional, List, Dict, Tuple, Set
from dataclasses import dataclass

# Add path dynamically
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
AMOCRM_PATH = os.path.dirname(SCRIPT_DIR)
if AMOCRM_PATH not in sys.path:
    sys.path.insert(0, AMOCRM_PATH)

try:
    import uiautomator2 as u2
except ImportError:
    u2 = None  # Allow importing for testing without device


# ==================== SCREEN STATES ====================

class ScreenState(Enum):
    HOME = "home"
    DM_OSNOVNIE = "dm_osnovnie"
    DM_OBSHIE = "dm_obshie"
    DM_SCROLLED = "dm_scrolled"
    ZAPROSIE = "zaprosie"
    ZAPROSIE_SELECT = "zaprosie_select"
    ZAPROSIE_DIALOG = "zaprosie_dialog"
    ZAPROSIE_EMPTY = "zaprosie_empty"
    CHAT = "chat"
    CHAT_REQUEST = "chat_request"
    REELS = "reels"
    UNEXPECTED = "unexpected"


@dataclass
class BotConfig:
    """Bot configuration"""
    bot_id: str
    user_id: int
    device_serial: Optional[str] = None
    db_path: str = os.path.join(SCRIPT_DIR, "main.db")
    max_scroll_attempts: int = 20
    max_days: int = 7
    reels_after_messages: Tuple[int, int] = (3, 7)
    reels_count: Tuple[int, int] = (2, 5)
    reels_watch_time: Tuple[float, float] = (4.0, 12.0)


class InstagramAutomation:
    """Instagram automation with AI Builder integration and state management"""

    PACKAGE = "com.instagram.android"
    MAIN_ACTIVITY = "com.instagram.mainactivity.MainActivity"

    def __init__(self, config: BotConfig):
        self.config = config
        self.device = None
        self.newly_accepted_users: Set[str] = set()
        self.messages_sent = 0
        self.last_reels_at: Optional[datetime] = None

        # State tracking
        self._last_dm_tab: ScreenState = ScreenState.DM_OSNOVNIE
        self._conversations: Dict[str, str] = {}  # username → conversation_id

        print("Instagram Automation - AI Builder [v4-arch]")
        print("=" * 50)

    # ==================== STATE IDENTIFICATION ====================

    def identify_state(self, xml: str, verbose: bool = False) -> ScreenState:
        """
        Identify current screen state from XML dump.

        Architecture-based fingerprinting:
        ===================================
        Instagram's bottom tab_bar has 5 tabs. Each tab's FrameLayout has
        selected="true" when active, EXCEPT feed_tab on home (always false).
        Inside each tab, a child tab_icon ImageView also gets selected.

        Tab bar structure (bounds Y: 2130-2265):
          feed_tab    → HOME     (selected=false always, detect by content)
          clips_tab   → REELS
          direct_tab  → DM pages (selected=true when on DM)
          search_tab  → Search/Explore
          profile_tab → Profile

        Full-screen views (CHAT, ZAPROSIE) have NO tab_bar at all.

        ViewPager WARNING: DM elements (direct_inbox_action_bar, row_inbox_container)
        remain in XML even on Profile/Search tabs. NEVER trust resource-ids alone
        for DM detection — ALWAYS verify direct_tab selected="true".
        """
        ig = "com.instagram.android"
        if ig not in xml:
            print("   [STATE] Instagram not in XML → UNEXPECTED")
            return ScreenState.UNEXPECTED

        # Parse XML once
        resource_ids = set()
        try:
            root = ET.fromstring(xml)
            for node in root.iter("node"):
                rid = node.get("resource-id", "")
                if rid:
                    short = rid.split("/")[-1] if "/" in rid else rid
                    resource_ids.add(short)
        except ET.ParseError:
            print("   [STATE] XML parse error → UNEXPECTED")
            return ScreenState.UNEXPECTED

        def has(name: str) -> bool:
            return name in resource_ids

        # ──────────────────────────────────────────────────────────
        # LAYER 1: Detect TAB BAR state
        # ──────────────────────────────────────────────────────────
        has_tab_bar = has("tab_bar")
        selected_tab = None

        if has_tab_bar:
            tab_names = ["feed_tab", "clips_tab", "direct_tab", "search_tab", "profile_tab"]
            for node in root.iter("node"):
                rid = node.get("resource-id", "")
                short = rid.split("/")[-1] if "/" in rid else ""
                if short in tab_names and node.get("selected", "false") == "true":
                    selected_tab = short.replace("_tab", "")
                    break

        if verbose:
            print(f"   [STATE] tab_bar={has_tab_bar}, selected_tab={selected_tab}")
            print(f"   [STATE] RIDs({len(resource_ids)}): {sorted(resource_ids)[:15]}")

        # ──────────────────────────────────────────────────────────
        # LAYER 2: Full-screen overlays (no tab bar needed)
        # ──────────────────────────────────────────────────────────

        # Dialog overlay — appears on top of everything
        if has("dialog_container"):
            if has("igds_alert_dialog_headline") or has("igds_alert_dialog_primary_button") or has("igds_alert_dialog_secondary_button"):
                return ScreenState.ZAPROSIE_DIALOG

        # ──────────────────────────────────────────────────────────
        # LAYER 3: Full-screen views (NO tab_bar present)
        #   - CHAT, CHAT_REQUEST, ZAPROSIE, ZAPROSIE_SELECT, ZAPROSIE_EMPTY
        # ──────────────────────────────────────────────────────────

        if not has_tab_bar:
            # Chat: has thread_fragment_container + message_composer_bar
            if has("thread_fragment_container"):
                if has("message_composer_bar") or has("row_thread_composer_edittext"):
                    return ScreenState.CHAT
                if has("banner_container") or has("disabled_composer_text_container"):
                    return ScreenState.CHAT_REQUEST
                # thread_fragment alone — probably chat variant
                return ScreenState.CHAT

            # Zaprosie empty: has empty_state_view_root
            if has("empty_state_view_root"):
                return ScreenState.ZAPROSIE_EMPTY

            # Zaprosie select: has toggle_redesign (checkboxes)
            if has("toggle_redesign"):
                return ScreenState.ZAPROSIE_SELECT

            # Zaprosie list: action_bar_title = "Запросы на переписку" or "Выбрано: N"
            if has("action_bar_title"):
                for node in root.iter("node"):
                    rid = node.get("resource-id", "")
                    if "action_bar_title" in rid:
                        t = node.get("text", "")
                        if "Запрос" in t or "запрос" in t:
                            return ScreenState.ZAPROSIE
                        if "Выбрано" in t:
                            # Select mode with 0 selected, or empty state
                            if has("empty_state_view_root"):
                                return ScreenState.ZAPROSIE_EMPTY
                            return ScreenState.ZAPROSIE_SELECT

            # No tab bar + no known elements = could be a transition or unknown screen
            print(f"   [STATE] No tab_bar, no known pattern → UNEXPECTED")
            print(f"   [STATE] RIDs: {sorted(resource_ids)[:15]}")
            return ScreenState.UNEXPECTED

        # ──────────────────────────────────────────────────────────
        # LAYER 4: Tab-based views (tab_bar IS present)
        # ──────────────────────────────────────────────────────────

        # DIRECT TAB selected → DM inbox pages
        if selected_tab == "direct":
            # Detect pill tab
            pill = self._detect_dm_pill_from_tree(root)
            if pill == "obshie":
                return ScreenState.DM_OBSHIE
            elif pill == "osnovnie":
                return ScreenState.DM_OSNOVNIE
            else:
                # Scrolled — pills not visible, use last known tab
                if self._last_dm_tab in (ScreenState.DM_OBSHIE, ScreenState.DM_OSNOVNIE):
                    return self._last_dm_tab
                return ScreenState.DM_SCROLLED

        # HOME: feed_tab never gets selected=true, detect by unique elements
        # home-only RIDs: title_logo, main_feed_action_bar, reels_tray_container,
        #                 row_feed_view_group_buttons
        if selected_tab is None:  # No tab selected = HOME
            if has("title_logo") or has("main_feed_action_bar") or \
               has("reels_tray_container") or has("row_feed_view_group_buttons"):
                return ScreenState.HOME
            # Tab bar exists, no tab selected, no home elements —
            # could be home in a weird state
            if has("feed_tab"):
                return ScreenState.HOME

        if selected_tab == "feed":
            return ScreenState.HOME

        # REELS
        if selected_tab == "clips":
            return ScreenState.REELS
        if has("clips_viewer") or has("reel_viewer"):
            return ScreenState.REELS

        # Any other tab (search, profile, etc.) → UNEXPECTED for our bot
        print(f"   [STATE] tab={selected_tab} → UNEXPECTED (not DM/HOME/REELS)")
        return ScreenState.UNEXPECTED

    def _detect_dm_pill_from_tree(self, root: ET.Element) -> Optional[str]:
        """Detect which DM pill tab is selected from parsed XML tree."""
        pills_found = []
        for node in root.iter("node"):
            rid = node.get("resource-id", "")
            if "inbox_header_pill" in rid:
                text = node.get("text", "").lower()
                selected = node.get("selected", "false") == "true"
                pills_found.append(f"{text}(sel={selected})")
                if selected:
                    if "общ" in text or "general" in text:
                        return "obshie"
                    if "основн" in text or "primary" in text:
                        return "osnovnie"
                    if "запрос" in text or "request" in text:
                        return "zaprosie"
        if pills_found:
            # Pills exist but none matched as selected — check content-desc too
            for node in root.iter("node"):
                rid = node.get("resource-id", "")
                if "inbox_header_pill" in rid:
                    desc = node.get("content-desc", "").lower()
                    selected = node.get("selected", "false") == "true"
                    if selected and desc:
                        if "общ" in desc:
                            return "obshie"
                        if "основн" in desc:
                            return "osnovnie"
        return None

    def _has_text_in_xml(self, xml: str, text: str) -> bool:
        """Check if any element has exact text match."""
        try:
            root = ET.fromstring(xml)
            for node in root.iter("node"):
                if node.get("text", "") == text:
                    return True
        except ET.ParseError:
            pass
        return False

    # ==================== STATE VALIDATION ====================

    def expect_state(self, expected: ScreenState, xml: str = None) -> Tuple[bool, str]:
        """
        Validate current screen matches expected state.
        Returns (is_match, xml_content).
        """
        if xml is None:
            xml = self.dump_ui()
        current = self.identify_state(xml)

        if current == expected:
            print(f"   ✓ STATE={current.value}")
            return True, xml

        # Scrolled DM — accept if internal tracking matches
        if current == ScreenState.DM_SCROLLED:
            if expected in (ScreenState.DM_OSNOVNIE, ScreenState.DM_OBSHIE):
                if self._last_dm_tab == expected:
                    print(f"   ✓ STATE={current.value} (tracked={expected.value})")
                    return True, xml

        print(f"   ✗ STATE MISMATCH: expected={expected.value}, actual={current.value}")
        return False, xml

    def expect_or_recover(self, expected: ScreenState, xml: str = None) -> Tuple[bool, str]:
        """
        Validate state. If wrong, wait and retry once. If still wrong, hard restart.
        Returns (success, xml_content).
        """
        ok, xml = self.expect_state(expected, xml)
        if ok:
            return True, xml

        # Retry once after short wait (loading/transition)
        print("   ⏳ Retrying after 2 sec...")
        time.sleep(2)
        ok, xml = self.expect_state(expected)
        if ok:
            return True, xml

        # Hard restart
        print("   🔄 State mismatch persists. Restarting Instagram...")
        if self.recover():
            # After restart we're at HOME — navigate to expected state
            return self._navigate_to(expected)

        print("   ❌ Recovery failed!")
        return False, ""

    def recover(self) -> bool:
        """Force restart Instagram app."""
        try:
            self.device.app_stop(self.PACKAGE)
            time.sleep(2)
            self.device.app_start(self.PACKAGE)
            time.sleep(4)

            # Verify Instagram is open
            current = self.device.app_current()
            if self.PACKAGE in current.get("package", ""):
                print("   Instagram restarted successfully")
                return True

            print("   Failed to restart Instagram")
            return False
        except Exception as e:
            print(f"   Restart error: {e}")
            return False

    def _navigate_to(self, target: ScreenState) -> Tuple[bool, str]:
        """After restart, navigate from HOME to target state."""
        # First verify we're at HOME
        xml = self.dump_ui()
        state = self.identify_state(xml)

        if state == ScreenState.HOME:
            if target == ScreenState.HOME:
                return True, xml

            # Tap DM tab
            elements = self.parse_elements(xml)
            coords = self.find_messages_icon(elements)
            if not coords:
                return False, xml
            self.tap(coords, delay=2)

            if target in (ScreenState.DM_OSNOVNIE, ScreenState.DM_SCROLLED):
                xml = self.dump_ui()
                return self.expect_state(ScreenState.DM_OSNOVNIE, xml)

            if target == ScreenState.DM_OBSHIE:
                xml = self.dump_ui()
                elements = self.parse_elements(xml)
                coords = self.find_obshiy_tab(elements)
                if coords:
                    self.tap(coords, delay=1)
                    self._last_dm_tab = ScreenState.DM_OBSHIE
                xml = self.dump_ui()
                return self.expect_state(ScreenState.DM_OBSHIE, xml)

        # Can't navigate to complex states (zaprosie, chat) — just return HOME
        if state == ScreenState.HOME:
            return True, xml

        return False, xml

    # ==================== DEVICE ====================

    def connect(self) -> bool:
        """Connect to Android device"""
        serial = self.config.device_serial
        print(f"Connecting to device{f' ({serial})' if serial else ''}...")
        try:
            if serial:
                self.device = u2.connect(serial)
            else:
                self.device = u2.connect()
            info = self.device.info
            print(f"Connected: {info.get('productName', 'Unknown')}")
            print(f"Screen: {info.get('displayWidth')}x{info.get('displayHeight')}")
            return True
        except Exception as e:
            print(f"Connection failed: {e}")
            return False

    def start_instagram(self) -> bool:
        """Start Instagram app"""
        print("\nStarting Instagram...")
        try:
            self.device.app_stop(self.PACKAGE)
            time.sleep(1)
        except Exception:
            pass

        for attempt in range(3):
            print(f"   Attempt {attempt + 1}/3...")
            self.device.app_start(self.PACKAGE)
            time.sleep(3)

            current = self.device.app_current()
            if self.PACKAGE in current.get("package", ""):
                print("Instagram opened successfully")
                return True
            if attempt < 2:
                time.sleep(2)

        print("Failed to open Instagram after 3 attempts")
        return False

    def close_instagram(self):
        """Close Instagram app (stop, not kill)"""
        try:
            self.device.app_stop(self.PACKAGE)
            print("Instagram closed")
        except Exception as e:
            print(f"Failed to close: {e}")

    def dump_ui(self) -> str:
        """Get UI XML hierarchy"""
        start = time.time()
        xml_content = self.device.dump_hierarchy()
        duration = time.time() - start
        if duration > 3:
            print(f"   [dump slow: {duration:.1f}s]")
        return xml_content

    def tap(self, coords: Tuple[int, int], delay: float = 1.0):
        """Tap at coordinates"""
        x, y = coords
        self.device.click(x, y)
        time.sleep(delay)

    def scroll_down(self, slow: bool = False):
        """Scroll down on screen"""
        w, h = self.device.window_size()
        duration = 1.5 if slow else 1.0
        self.device.swipe(w // 2, int(h * 0.55), w // 2, int(h * 0.40), duration=duration)
        time.sleep(2.0)

    def type_message(self, text: str):
        """Type text"""
        self.device.send_keys(text)
        time.sleep(0.5)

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
        except Exception as e:
            print(f"Parse error: {e}")
        return elements

    def parse_checkboxes(self, xml_content: str) -> List[Dict]:
        """Parse checkbox elements in zaprosie select mode"""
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
            print(f"Parse checkboxes error: {e}")
        return checkboxes

    def parse_time_from_desc(self, content_desc: str) -> Optional[int]:
        """Parse time from content_desc, return hours."""
        if re.search(r'\d+\s*(с\.|сек\.)', content_desc):
            return 0
        if re.search(r'\d+\s*мин\.', content_desc):
            return 0
        match = re.search(r'(\d+)\s*ч\.', content_desc)
        if match:
            return int(match.group(1))
        match = re.search(r'(\d+)\s*дн\.', content_desc)
        if match:
            return int(match.group(1)) * 24
        match = re.search(r'(\d+)\s*нед\.', content_desc)
        if match:
            return int(match.group(1)) * 24 * 7
        return None

    def parse_all_chats(self, xml_content: str) -> List[Dict]:
        """Parse ALL chat elements"""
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
            print(f"Parse chats error: {e}")
        return chats

    def parse_unread_chats(self, xml_content: str, max_days: int = 3) -> Tuple[List[Dict], int, bool]:
        """Parse unread chat elements (within max_days)"""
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
                    hours = self.parse_time_from_desc(content_desc)
                    if hours is not None and hours > max_hours:
                        reached_old = True
                        if 'не прочитано' in content_desc.lower():
                            skipped_old += 1
                        continue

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
            print(f"Parse unread error: {e}")
        return unread, skipped_old, reached_old

    def read_chat_messages(self, xml_content: str) -> List[Dict]:
        """
        Read messages from chat with sender detection.
        Uses sender_avatar to determine who sent each message.
        """
        messages = []
        try:
            root = ET.fromstring(xml_content)
            # Walk through message_content blocks in order
            for msg_node in root.iter('node'):
                rid = msg_node.get('resource-id', '')
                if 'message_content' not in rid:
                    continue
                # Only top-level message_content (not nested)
                if rid != 'com.instagram.android:id/message_content':
                    continue

                # Find text within this message block
                text = None
                has_sender_avatar = False
                for child in msg_node.iter('node'):
                    child_rid = child.get('resource-id', '')
                    if 'direct_text_message_text_view' in child_rid:
                        t = child.get('text', '').strip()
                        if t:
                            text = t
                    if 'sender_avatar' in child_rid:
                        has_sender_avatar = True

                if text:
                    messages.append({
                        'text': text,
                        'is_from_other': has_sender_avatar,
                        'is_from_me': not has_sender_avatar,
                    })
        except Exception as e:
            print(f"Parse messages error: {e}")
        return messages

    def get_chat_username(self, xml_content: str) -> Optional[str]:
        """Extract username from chat header (header_subtitle content-desc)."""
        try:
            root = ET.fromstring(xml_content)
            for node in root.iter('node'):
                rid = node.get('resource-id', '')
                if 'header_subtitle' in rid:
                    desc = node.get('content-desc', '').strip()
                    if desc:
                        return desc
                if 'network_attribution' in rid:
                    text = node.get('text', '').strip()
                    if text:
                        return text
        except ET.ParseError:
            pass
        return None

    # ==================== ELEMENT FINDERS ====================

    def find_messages_icon(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find messages/inbox icon (direct_tab)"""
        for elem in elements:
            if 'direct_tab' in elem['resource_id']:
                return elem['coords']
        for elem in elements:
            if 'inbox' in elem['resource_id'].lower():
                return elem['coords']
        keywords = ['сообщен', 'message', 'direct', 'непрочитан']
        for elem in elements:
            text_lower = elem['text'].lower()
            for keyword in keywords:
                if keyword in text_lower:
                    return elem['coords']
        return None

    def find_requests_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Requests/Запросы pill button"""
        for elem in elements:
            if 'inbox_header_pill' in elem['resource_id']:
                text_lower = elem['text'].lower()
                if 'запрос' in text_lower or 'request' in text_lower:
                    return elem['coords']
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'непрочитанн' in text_lower and 'запрос' in text_lower:
                return elem['coords']
        return None

    def find_select_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Select button (Выбрать несколько сообщений)"""
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'выбрать' in text_lower or 'select' in text_lower:
                return elem['coords']
        return None

    def find_accept_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Accept (Принять) button"""
        for elem in elements:
            if 'permissions_choice_button_right' in elem['resource_id']:
                return elem['coords']
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'принять' in text_lower and 'удалить' not in text_lower:
                return elem['coords']
        return None

    def find_obshiy_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Общие button in dialog"""
        for elem in elements:
            if 'igds_alert_dialog_secondary_button' in elem['resource_id']:
                return elem['coords']
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'общие' in text_lower or 'general' in text_lower:
                if 'dialog' not in elem['resource_id'].lower():
                    return elem['coords']
        return None

    def find_obshiy_tab(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Общие tab in messages list"""
        for elem in elements:
            if 'inbox_header_pill' in elem['resource_id']:
                text_lower = elem['text'].lower()
                if 'общ' in text_lower or 'general' in text_lower:
                    return elem['coords']
        return None

    def find_text_input(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find text input field (message composer)"""
        for elem in elements:
            if 'row_thread_composer_edittext' in elem['resource_id']:
                return elem['coords']
        return None

    def find_send_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find send button"""
        for elem in elements:
            if 'send_button' in elem['resource_id'].lower():
                return elem['coords']
        for elem in elements:
            if 'отправить' in elem['text'].lower():
                return elem['coords']
        return None

    def find_back_button(self, elements: List[Dict]) -> Optional[Tuple[int, int]]:
        """Find Back button"""
        # header_left_button (in chat screens)
        for elem in elements:
            if 'header_left_button' in elem['resource_id']:
                return elem['coords']
        # action_bar back button
        for elem in elements:
            if 'action_bar_button_back' in elem['resource_id']:
                return elem['coords']
        # By content-desc "Назад" (exclude system nav bar)
        for elem in elements:
            text_lower = elem['text'].lower()
            if 'назад' in text_lower or 'back' in text_lower:
                if 'systemui' not in elem['resource_id'].lower():
                    return elem['coords']
        return None

    # ==================== BOT BRIDGE ====================

    async def generate_response(self, messages: List[Dict], username: str) -> Optional[str]:
        """
        Generate response using AI Builder bot.
        Maintains conversation memory per username.
        """
        # Collect all unread messages from the other person
        other_messages = []
        for msg in reversed(messages):
            if msg['is_from_me']:
                break  # Stop at our last message
            if msg['is_from_other']:
                other_messages.insert(0, msg['text'])

        if not other_messages:
            # Fallback: use last message if sender detection unclear
            if messages:
                other_messages = [messages[-1]['text']]
            else:
                return None

        combined_message = "\n".join(other_messages)
        print(f"   User message: {combined_message[:80]}...")

        try:
            from backend.routers.execute import FlowExecutor

            conn = sqlite3.connect(self.config.db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            try:
                cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (self.config.bot_id,))
                flow = cursor.fetchone()

                if not flow:
                    print("   Bot flow not found")
                    return None

                # Reuse or create conversation
                if username in self._conversations:
                    conversation_id = self._conversations[username]
                else:
                    conversation_id = str(uuid.uuid4())
                    self._conversations[username] = conversation_id
                    cursor.execute("""
                        INSERT INTO bot_conversations (id, bot_id, user_id, external_user, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                    """, (conversation_id, self.config.bot_id, self.config.user_id, username,
                          datetime.now().isoformat(), datetime.now().isoformat()))

                cursor.execute("""
                    INSERT INTO bot_messages (conversation_id, role, content, created_at)
                    VALUES (?, 'user', ?, ?)
                """, (conversation_id, combined_message, datetime.now().isoformat()))

                # Load chat history from previous messages (parity with /api/bots/{id}/chat)
                cursor.execute("""
                    SELECT role, content FROM bot_messages
                    WHERE conversation_id = ?
                    ORDER BY created_at ASC
                """, (conversation_id,))
                history_msgs = cursor.fetchall()

                chat_history_lines = []
                for msg in history_msgs:
                    role = "User" if msg["role"] == "user" else "Assistant"
                    chat_history_lines.append(f"{role}: {msg['content']}")
                chat_history = "\n".join(chat_history_lines)

                nodes = json.loads(flow["nodes"] or "[]")
                edges = json.loads(flow["edges"] or "[]")
                variables = json.loads(flow["variables"]) if flow["variables"] else {}
                variables["username"] = username
                variables["chat_history"] = chat_history
                variables["chat_id"] = conversation_id

                executor = FlowExecutor(nodes, edges, variables, bot_id=self.config.bot_id)
                response = await executor.execute(combined_message, self.config.user_id)

                cursor.execute("""
                    INSERT INTO bot_messages (conversation_id, role, content, created_at)
                    VALUES (?, 'assistant', ?, ?)
                """, (conversation_id, response, datetime.now().isoformat()))

                # Update conversation timestamp
                cursor.execute("""
                    UPDATE bot_conversations SET updated_at = ? WHERE id = ?
                """, (datetime.now().isoformat(), conversation_id))

                conn.commit()
                print(f"   AI response: {response[:80]}...")
                return response

            finally:
                conn.close()

        except Exception as e:
            print(f"   Generate response error: {e}")
            import traceback
            traceback.print_exc()
            return None

    # ==================== ACTIONS ====================

    def select_all_checkboxes(self) -> bool:
        """Select all checkboxes with scrolling"""
        print("\n--- Select All Checkboxes ---")

        total_selected = 0
        max_scroll_attempts = 20
        scroll_count = 0
        no_new_found_count = 0
        previously_seen_usernames = set()

        while scroll_count < max_scroll_attempts:
            scroll_count += 1

            xml = self.dump_ui()

            # Verify we're still in select mode
            state = self.identify_state(xml)
            if state != ScreenState.ZAPROSIE_SELECT:
                print(f"   Left select mode (state={state.value}), stopping")
                break

            checkboxes = self.parse_checkboxes(xml)
            unchecked = [cb for cb in checkboxes if not cb['checked']]
            new_unchecked = [cb for cb in unchecked
                           if cb['username'] not in previously_seen_usernames]

            if not new_unchecked:
                no_new_found_count += 1
                if no_new_found_count >= 2:
                    print("   All checkboxes selected!")
                    break
                self.scroll_down(slow=True)
                continue

            no_new_found_count = 0

            for cb in new_unchecked:
                print(f"   Selecting: {cb['username'][:30]}...")
                self.tap(cb['coords'], delay=0.6)
                total_selected += 1
                previously_seen_usernames.add(cb['username'])

            self.scroll_down(slow=True)

        print(f"   Total selected: {total_selected}")
        self.newly_accepted_users = previously_seen_usernames
        return total_selected > 0

    def send_message(self, message_text: str) -> bool:
        """Send message in chat"""
        xml = self.dump_ui()

        # Verify we're in chat
        state = self.identify_state(xml)
        if state != ScreenState.CHAT:
            print(f"   Not in chat (state={state.value}), can't send")
            return False

        elements = self.parse_elements(xml)
        input_coords = self.find_text_input(elements)

        if not input_coords:
            print("   Text input not found")
            return False

        self.tap(input_coords, delay=0.5)
        time.sleep(0.5)

        self.type_message(message_text)
        time.sleep(0.5)

        xml_after = self.dump_ui()
        elements_after = self.parse_elements(xml_after)
        send_coords = self.find_send_button(elements_after)

        if not send_coords:
            self.device.press("enter")
        else:
            self.tap(send_coords, delay=0.5)

        time.sleep(1)
        print("   Message sent!")
        return True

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

    def watch_reels(self):
        """Watch some reels to appear human"""
        count = random.randint(*self.config.reels_count)
        print(f"\n   Anti-bot: Watching {count} reels...")

        try:
            xml = self.dump_ui()
            elements = self.parse_elements(xml)

            for elem in elements:
                if 'clips_tab' in elem['resource_id']:
                    self.tap(elem['coords'], delay=3)
                    break
            else:
                print("   Reels tab not found, skipping")
                return

            w, h = self.device.window_size()

            for i in range(count):
                watch_time = random.uniform(*self.config.reels_watch_time)
                print(f"   Reel {i+1}/{count} - {watch_time:.1f}s")
                time.sleep(watch_time)

                if random.random() < 0.1:
                    self.device.click(w // 2, h // 2)
                    time.sleep(0.1)
                    self.device.click(w // 2, h // 2)
                    time.sleep(0.5)

                if i < count - 1:
                    self.device.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.3), duration=0.3)
                    time.sleep(1)

            self.last_reels_at = datetime.now()
            self.messages_sent = 0
            print("   Done watching reels!")

        except Exception as e:
            print(f"   Reels error: {e}")

    # ==================== MAIN FLOW ====================

    async def run(self):
        """Main flow with state validation at every step"""

        if not self.connect():
            return False

        # ==================== STEP 1: Open Instagram ====================
        print("\n" + "=" * 50)
        print("STEP 1: Open Instagram & Navigate to DMs")
        print("=" * 50)

        if not self.start_instagram():
            return False
        time.sleep(2)

        ok, xml = self.expect_or_recover(ScreenState.HOME)
        if not ok:
            print("FAILED: Can't reach HOME screen")
            return False

        # Tap DM tab
        elements = self.parse_elements(xml)
        coords = self.find_messages_icon(elements)
        if not coords:
            print("FAILED: Messages icon not found")
            return False
        self.tap(coords, delay=2)
        self._last_dm_tab = ScreenState.DM_OSNOVNIE

        # ==================== STEP 2: Go to Requests ====================
        print("\n" + "=" * 50)
        print("STEP 2: Navigate to Requests")
        print("=" * 50)

        ok, xml = self.expect_or_recover(ScreenState.DM_OSNOVNIE)
        if not ok:
            print("FAILED: Can't reach DM list")
            return False

        elements = self.parse_elements(xml)
        requests_coords = self.find_requests_button(elements)

        if not requests_coords:
            print("Requests button not found — skipping to Общие tab")
        else:
            self.tap(requests_coords, delay=2)

            # ==================== STEP 3: Enter Select Mode ====================
            print("\n" + "=" * 50)
            print("STEP 3: Enter Select Mode")
            print("=" * 50)

            ok, xml = self.expect_state(ScreenState.ZAPROSIE)
            if not ok:
                # Maybe no requests exist
                state = self.identify_state(xml)
                if state == ScreenState.ZAPROSIE_EMPTY:
                    print("No requests — empty")
                    self.device.press("back")
                    time.sleep(2)
                else:
                    print(f"Unexpected state after tapping requests: {state.value}")
                    self.recover()
            else:
                elements = self.parse_elements(xml)
                select_coords = self.find_select_button(elements)

                if not select_coords:
                    print("No requests to select — skipping")
                    self.device.press("back")
                    time.sleep(2)
                else:
                    self.tap(select_coords, delay=1)

                    # ==================== STEP 4: Select All ====================
                    print("\n" + "=" * 50)
                    print("STEP 4: Select All Requests")
                    print("=" * 50)

                    ok, xml = self.expect_state(ScreenState.ZAPROSIE_SELECT)
                    if not ok:
                        print("Failed to enter select mode")
                        self.device.press("back")
                        time.sleep(2)
                    else:
                        self.select_all_checkboxes()

                        # ==================== STEP 5: Accept ====================
                        print("\n" + "=" * 50)
                        print("STEP 5: Accept All")
                        print("=" * 50)

                        ok, xml = self.expect_state(ScreenState.ZAPROSIE_SELECT)
                        if ok:
                            elements = self.parse_elements(xml)
                            accept_coords = self.find_accept_button(elements)

                            if accept_coords:
                                self.tap(accept_coords, delay=2)

                                # ==================== STEP 6: Choose folder ====================
                                print("\n" + "=" * 50)
                                print("STEP 6: Move to Общие folder")
                                print("=" * 50)

                                ok, xml = self.expect_state(ScreenState.ZAPROSIE_DIALOG)
                                if ok:
                                    elements = self.parse_elements(xml)
                                    obshiy_coords = self.find_obshiy_button(elements)
                                    if obshiy_coords:
                                        self.tap(obshiy_coords, delay=2)
                                else:
                                    print("Dialog didn't appear — may have auto-accepted")

                    # ==================== STEP 7: Go Back ====================
                    print("\n" + "=" * 50)
                    print("STEP 7: Return to DM List")
                    print("=" * 50)

                    xml = self.dump_ui()
                    state = self.identify_state(xml)

                    if state == ScreenState.ZAPROSIE_EMPTY:
                        self.device.press("back")
                        time.sleep(2)
                    elif state == ScreenState.ZAPROSIE or state == ScreenState.ZAPROSIE_SELECT:
                        elements = self.parse_elements(xml)
                        back = self.find_back_button(elements)
                        if back:
                            self.tap(back, delay=2)
                        else:
                            self.device.press("back")
                            time.sleep(2)
                    elif state in (ScreenState.DM_OSNOVNIE, ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED):
                        pass  # Already on DM list
                    else:
                        self.device.press("back")
                        time.sleep(2)

        # ==================== STEP 8: Open Общие Tab ====================
        print("\n" + "=" * 50)
        print("STEP 8: Open Общие Tab")
        print("=" * 50)

        # Make sure we're on DM list — MUST verify before any action
        ok, xml = self.expect_or_recover(ScreenState.DM_OSNOVNIE)
        if not ok:
            print("FAILED: Can't reach DM list for Общие tab")
            return False

        # Re-dump AFTER recovery to get fresh coordinates
        xml = self.dump_ui()
        state = self.identify_state(xml)
        print(f"   Step 8 state check: {state.value}")

        if state not in (ScreenState.DM_OSNOVNIE, ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED):
            print(f"FAILED: Wrong state for Общие tab: {state.value}")
            return False

        elements = self.parse_elements(xml)
        obshiy_tab_coords = self.find_obshiy_tab(elements)

        if obshiy_tab_coords:
            print(f"   Tapping Общие tab at {obshiy_tab_coords}")
            self.tap(obshiy_tab_coords, delay=2)
            self._last_dm_tab = ScreenState.DM_OBSHIE
        else:
            print("   Общие tab not found — scrolling up to reveal pills")
            w, h = self.device.window_size()
            self.device.swipe(w // 2, int(h * 0.3), w // 2, int(h * 0.7), duration=0.5)
            time.sleep(2)

            # Re-check state after scroll
            xml = self.dump_ui()
            state = self.identify_state(xml)
            print(f"   After scroll state: {state.value}")

            if state not in (ScreenState.DM_OSNOVNIE, ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED):
                print(f"FAILED: Lost DM list after scroll: {state.value}")
                return False

            elements = self.parse_elements(xml)
            obshiy_tab_coords = self.find_obshiy_tab(elements)
            if obshiy_tab_coords:
                print(f"   Tapping Общие tab at {obshiy_tab_coords}")
                self.tap(obshiy_tab_coords, delay=2)
                self._last_dm_tab = ScreenState.DM_OBSHIE
            else:
                print("WARNING: Still can't find Общие tab")

        # Verify we're on Общие
        ok, xml = self.expect_state(ScreenState.DM_OBSHIE)
        if not ok:
            state = self.identify_state(xml)
            if state == ScreenState.DM_SCROLLED:
                self._last_dm_tab = ScreenState.DM_OBSHIE
                print(f"   Accepted as DM_OBSHIE (scrolled)")
            elif state == ScreenState.DM_OSNOVNIE:
                print(f"   Still on Основные — Общие tab may not exist yet")
            else:
                print(f"WARNING: Expected DM_OBSHIE, got {state.value}")

        print("\nRequests processed, now on Общие tab")

        # ==================== STEP 9: Process Unread Chats ====================
        print("\n" + "=" * 50)
        print("STEP 9: Process Unread Chats")
        print("=" * 50)

        processed_count = 0
        scroll_attempts = 0
        max_scrolls = self.config.max_scroll_attempts
        processed_usernames = set()

        while scroll_attempts < max_scrolls:
            scroll_attempts += 1
            print(f"\n--- Iteration {scroll_attempts}/{max_scrolls} ---")

            xml = self.dump_ui()

            # Verify we're on DM list — CRITICAL CHECK
            state = self.identify_state(xml)
            print(f"   State check: {state.value}")
            if state not in (ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED,
                            ScreenState.DM_OSNOVNIE):
                print(f"   ✗ NOT on DM list (state={state.value}), recovering...")
                ok, xml = self.expect_or_recover(ScreenState.DM_OBSHIE)
                if not ok:
                    print("   ❌ Can't recover to DM list, STOPPING")
                    break
                # Re-dump after recovery
                xml = self.dump_ui()
                state = self.identify_state(xml)
                print(f"   After recovery state: {state.value}")
                if state not in (ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED,
                                ScreenState.DM_OSNOVNIE):
                    print(f"   ❌ Still not on DM list after recovery, STOPPING")
                    break

            all_chats = self.parse_all_chats(xml)
            if all_chats:
                print(f"   Visible chats: {len(all_chats)}")
                for chat in all_chats[:5]:
                    time_str = f"{chat['hours']}h" if chat['hours'] is not None else "?"
                    unread_mark = "*" if chat['is_unread'] else " "
                    print(f"     {unread_mark} {chat['username'][:25]} ({time_str})")

            visible_unread, skipped_old, reached_old = self.parse_unread_chats(xml, self.config.max_days)
            new_unread = [c for c in visible_unread if c['username'] not in processed_usernames]

            if skipped_old > 0:
                print(f"   Skipped {skipped_old} old unread (>{self.config.max_days} days)")
            print(f"   Unread: {len(visible_unread)} total, {len(new_unread)} new")

            if not new_unread:
                if reached_old:
                    print(f"   Reached old messages boundary. Stopping.")
                    break
                if not all_chats:
                    print("   No chats visible — list empty")
                    break
                # Verify state before scrolling
                if state not in (ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED,
                                ScreenState.DM_OSNOVNIE):
                    print(f"   Wrong state for scroll ({state.value}), skipping scroll")
                    continue
                self.scroll_down()
                continue

            loop_broken = False
            need_rescan = False
            for idx, chat in enumerate(new_unread):
                username = chat['username']
                print(f"\n   Processing ({idx+1}/{len(new_unread)}): {username}")
                processed_usernames.add(username)

                if idx > 0:
                    time.sleep(0.5)

                # BEFORE tapping: verify we're still on DM list
                if idx > 0:
                    pre_xml = self.dump_ui()
                    pre_state = self.identify_state(pre_xml)
                    if pre_state not in (ScreenState.DM_OBSHIE, ScreenState.DM_SCROLLED,
                                         ScreenState.DM_OSNOVNIE):
                        print(f"   Not on DM list anymore (state={pre_state.value}), recovering...")
                        ok, _ = self.expect_or_recover(ScreenState.DM_OBSHIE)
                        if not ok:
                            print("   Can't recover, stopping")
                            loop_broken = True
                            break
                        # Coordinates are stale — re-scan without scrolling
                        need_rescan = True
                        break

                # Open chat
                self.tap(chat['coords'], delay=1)
                time.sleep(2)

                ok, xml_chat = self.expect_state(ScreenState.CHAT)
                if not ok:
                    state = self.identify_state(xml_chat)
                    if state == ScreenState.CHAT_REQUEST:
                        print("   Request chat (not accepted) — skipping")
                        self.device.press("back")
                        time.sleep(2)
                        continue
                    else:
                        # Wrong page entirely — don't continue with stale coords
                        print(f"   Not in chat (state={state.value}) — recovering...")
                        ok, _ = self.expect_or_recover(ScreenState.DM_OBSHIE)
                        if not ok:
                            loop_broken = True
                        need_rescan = True
                        break  # break to re-scan with fresh XML

                # Get username from header
                header_username = self.get_chat_username(xml_chat) or username

                # Read messages with sender detection
                messages = self.read_chat_messages(xml_chat)
                print(f"   Messages: {len(messages)}")
                for msg in messages[-5:]:
                    sender = "THEM" if msg['is_from_other'] else "ME"
                    print(f"     [{sender}] {msg['text'][:60]}")

                # Only respond if last message is from other person
                if messages and messages[-1]['is_from_other']:
                    response_text = await self.generate_response(messages, header_username)
                    if response_text:
                        self.send_message(response_text)
                        self.messages_sent += 1
                        processed_count += 1
                    else:
                        print("   Could not generate response")
                else:
                    print("   Last message is from us — skipping")

                # Return to chat list
                # First back may only close keyboard if it was open
                self.device.press("back")
                time.sleep(1.5)

                # Check if we're still in chat (keyboard was closed, not navigated back)
                back_xml = self.dump_ui()
                back_state = self.identify_state(back_xml)
                if back_state == ScreenState.CHAT:
                    print("   Still in chat (keyboard closed), pressing back again...")
                    self.device.press("back")
                    time.sleep(2)

                # Verify we're back on DM list
                ok, _ = self.expect_state(ScreenState.DM_OBSHIE)
                if not ok:
                    ok, _ = self.expect_or_recover(ScreenState.DM_OBSHIE)
                    if not ok:
                        print("   Can't return to DM list, stopping")
                        loop_broken = True
                        break

                # Check reels
                if self.should_watch_reels():
                    self.watch_reels()
                    ok, _ = self.expect_or_recover(ScreenState.DM_OBSHIE)
                    if not ok:
                        print("   Can't return after reels, stopping")
                        loop_broken = True
                        break

            if loop_broken:
                break

            # Only scroll if we processed all visible chats normally
            # Don't scroll if we broke out for re-scan (stale coordinates)
            if not need_rescan:
                self.scroll_down(slow=True)
                time.sleep(0.5)

        print("\n" + "=" * 50)
        print(f"DONE! Processed {processed_count} chats.")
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
    parser.add_argument("--device", type=str, default=None, help="ADB device serial")
    parser.add_argument("--test", action="store_true", help="Test mode - analyze screen only")

    args = parser.parse_args()

    config = BotConfig(
        bot_id=args.bot_id,
        user_id=args.user_id,
        device_serial=args.device,
    )
    bot = InstagramAutomation(config)

    if args.test:
        if bot.connect():
            bot.start_instagram()
            time.sleep(2)
            xml = bot.dump_ui()
            state = bot.identify_state(xml)
            print(f"\nDetected state: {state.value}")
            elements = bot.parse_elements(xml)
            print(f"Elements with text:")
            for e in elements[:30]:
                if e['text']:
                    print(f"  {e['text'][:60]} | {e['resource_id'].split('/')[-1]}")
    else:
        try:
            success = await bot.run()
            if success:
                print("\nAll steps completed!")
            else:
                print("\nAutomation failed")
        except Exception as e:
            print(f"\nError: {e}")
            import traceback
            traceback.print_exc()


if __name__ == "__main__":
    asyncio.run(main())
