#!/usr/bin/env python3
"""
Migration: Generate icons and colors for existing columns
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db
from utils import generate_icon_for_column, generate_color_for_column, get_existing_icons

def migrate():
    """Generate icons and colors for existing columns"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Get all users
        cursor.execute("SELECT DISTINCT user_id FROM dynamic_columns")
        users = [row[0] for row in cursor.fetchall()]

        if not users:
            print("✓ No columns found")
            return

        print(f"Found {len(users)} users with columns")
        print()

        total_updated = 0

        # Process each user separately to ensure uniqueness per user
        for user_id in users:
            print(f"Processing user {user_id}...")

            # Get all columns for this user without icon/color
            cursor.execute("""
                SELECT id, column_name, title, data_type
                FROM dynamic_columns
                WHERE user_id = ? AND (icon IS NULL OR color IS NULL)
                ORDER BY id
            """, (user_id,))

            columns = cursor.fetchall()

            if not columns:
                print(f"  ✓ All columns already have icons and colors")
                print()
                continue

            # Get existing icons for this user
            existing_icons = get_existing_icons(user_id)
            print(f"  Existing icons: {', '.join(existing_icons) if existing_icons else 'none'}")

            # Generate and update
            for col in columns:
                col_id = col[0]
                col_name = col[1]
                title = col[2]
                data_type = col[3]

                # Generate unique icon and color
                icon = generate_icon_for_column(title, data_type, existing_icons)
                color = generate_color_for_column(title)

                # Update
                cursor.execute("""
                    UPDATE dynamic_columns
                    SET icon = ?, color = ?
                    WHERE id = ?
                """, (icon, color, col_id))

                print(f"  ✓ Column '{title}':")
                print(f"    Icon:  {icon}")
                print(f"    Color: {color}")

                # Add to existing icons to maintain uniqueness
                existing_icons.append(icon)
                total_updated += 1

            print()

        conn.commit()
        print(f"\n✅ Updated {total_updated} columns across {len(users)} users!")

if __name__ == "__main__":
    print("=" * 60)
    print("MIGRATION: Generate icons/colors for existing columns")
    print("=" * 60)
    migrate()
    print("=" * 60)
