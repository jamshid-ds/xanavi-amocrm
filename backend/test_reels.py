#!/usr/bin/env python3
"""
Test script for Reels navigation
"""
import uiautomator2 as u2
import xml.etree.ElementTree as ET
import time
import random
import re

def parse_bounds(bounds_str):
    """Parse bounds to center coordinates"""
    match = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', bounds_str)
    if match:
        x1, y1, x2, y2 = map(int, match.groups())
        return ((x1 + x2) // 2, (y1 + y2) // 2)
    return None

def find_element(xml_content, resource_id=None, content_desc=None):
    """Find element by resource_id or content_desc"""
    root = ET.fromstring(xml_content)
    for node in root.iter('node'):
        rid = node.get('resource-id', '')
        desc = node.get('content-desc', '')
        bounds = node.get('bounds', '')

        if resource_id and resource_id in rid:
            coords = parse_bounds(bounds)
            print(f"✅ Found by resource_id: {rid}")
            print(f"   content-desc: {desc}")
            print(f"   coords: {coords}")
            return coords

        if content_desc and content_desc.lower() in desc.lower():
            coords = parse_bounds(bounds)
            print(f"✅ Found by content-desc: {desc}")
            print(f"   resource_id: {rid}")
            print(f"   coords: {coords}")
            return coords

    return None

def main():
    print("=" * 50)
    print("🎬 REELS NAVIGATION TEST")
    print("=" * 50)

    # Connect
    print("\n📱 Connecting to device...")
    d = u2.connect()
    info = d.info
    print(f"✅ Connected: {info.get('productName')}")
    print(f"   Screen: {info.get('displayWidth')}x{info.get('displayHeight')}")

    w, h = d.window_size()

    # Open Instagram
    print("\n📸 Opening Instagram...")
    d.app_start('com.instagram.android')
    time.sleep(3)

    # Current screen
    print("\n📄 Analyzing current screen...")
    xml = d.dump_hierarchy()

    # Find Reels tab
    print("\n🔍 Searching for Reels tab...")

    # Method 1: by resource_id
    coords = find_element(xml, resource_id='clips_tab')

    # Method 2: by content_desc
    if not coords:
        coords = find_element(xml, content_desc='Reels')

    if not coords:
        print("❌ Reels tab not found!")
        print("\n📋 Available navigation elements:")
        root = ET.fromstring(xml)
        for node in root.iter('node'):
            rid = node.get('resource-id', '')
            desc = node.get('content-desc', '')
            if '_tab' in rid or 'Tab' in desc:
                print(f"   - {rid} | {desc}")
        return

    # Tap Reels
    print(f"\n👆 Tapping Reels at {coords}...")
    d.click(coords[0], coords[1])
    time.sleep(3)

    # Watch reels
    reels_count = random.randint(2, 4)
    print(f"\n📺 Watching {reels_count} reels...")

    for i in range(reels_count):
        watch_time = random.uniform(3.0, 8.0)
        print(f"\n   👀 Reel {i+1}/{reels_count} - watching {watch_time:.1f}s")
        time.sleep(watch_time)

        # Random like (10% chance)
        if random.random() < 0.1:
            print("   ❤️ Double-tap like!")
            d.click(w // 2, h // 2)
            time.sleep(0.1)
            d.click(w // 2, h // 2)
            time.sleep(0.5)

        # Swipe to next reel
        if i < reels_count - 1:
            print("   ⬆️ Swiping to next reel...")
            d.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.3), duration=0.3)
            time.sleep(1)

    print("\n✅ Done watching reels!")

    # Go back to messages
    print("\n🔙 Returning to Messages...")

    # Method 1: Find direct_tab (messages icon)
    xml = d.dump_hierarchy()
    coords = find_element(xml, resource_id='direct_tab')
    if not coords:
        coords = find_element(xml, content_desc='Сообщен')

    if coords:
        print(f"👆 Tapping Messages at {coords}...")
        d.click(coords[0], coords[1])
        time.sleep(2)
    else:
        print("⚠️ Messages tab not found, using back button...")
        d.press("back")
        time.sleep(1)
        d.press("back")
        time.sleep(1)

    # Verify we're back
    print("\n📄 Verifying current screen...")
    xml = d.dump_hierarchy()

    # Check if we see inbox elements
    root = ET.fromstring(xml)
    inbox_found = False
    for node in root.iter('node'):
        rid = node.get('resource-id', '')
        if 'row_inbox' in rid or 'direct' in rid.lower():
            inbox_found = True
            break

    if inbox_found:
        print("✅ Successfully returned to Messages!")
    else:
        print("⚠️ May not be in Messages screen")
        # Try to find and click messages again
        coords = find_element(xml, resource_id='direct_tab')
        if coords:
            d.click(coords[0], coords[1])
            time.sleep(2)
            print("✅ Clicked Messages tab again")

    print("\n" + "=" * 50)
    print("🎉 TEST COMPLETE!")
    print("=" * 50)

if __name__ == "__main__":
    main()
