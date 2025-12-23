#!/usr/bin/env python3
"""Debug script to analyze Instagram screen elements"""
import uiautomator2 as u2
import xml.etree.ElementTree as ET
import time
import sys

def main():
    d = u2.connect()
    print(f'Device: {d.info["productName"]}')

    # Open Instagram
    d.app_start('com.instagram.android')
    time.sleep(3)

    # Dump and parse
    xml = d.dump_hierarchy()

    # Parse elements
    root = ET.fromstring(xml)
    elements = []
    for node in root.iter():
        text = node.get('text', '').strip()
        content_desc = node.get('content-desc', '').strip()
        resource_id = node.get('resource-id', '').strip()
        bounds = node.get('bounds', '')
        clickable = node.get('clickable', 'false')

        if text or content_desc or 'button' in resource_id.lower() or 'tab' in resource_id.lower():
            elements.append({
                'text': text,
                'content_desc': content_desc,
                'resource_id': resource_id,
                'bounds': bounds,
                'clickable': clickable
            })

    print(f'\nTotal elements: {len(elements)}')
    print('\n=== ELEMENTS WITH TEXT/DESC ===')
    for e in elements:
        info = []
        if e['text']: info.append(f'text="{e["text"][:40]}"')
        if e['content_desc']: info.append(f'desc="{e["content_desc"][:40]}"')
        if e['resource_id']: info.append(f'id="{e["resource_id"].split("/")[-1]}"')
        if e['clickable'] == 'true': info.append('CLICKABLE')
        print(f'  {" | ".join(info)}')
        print(f'    bounds={e["bounds"]}')

if __name__ == "__main__":
    main()
