#!/usr/bin/env python3
"""
Migration: Update quality column icons from emoji to iconify format
"""

import sqlite3
import sys
import os

# Add parent directory to path to import database module
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database import get_db


# Icon mapping from emoji to iconify
ICON_MAPPING = {
    "total_score": "solar:target-bold",
    "opening_score": "solar:hand-shake-bold",
    "discovery_score": "solar:magnifer-bold",
    "presentation_score": "solar:chart-bold",
    "objection_score": "solar:chat-round-dots-bold",
    "closing_score": "solar:check-circle-bold"
}


def migrate():
    """Update quality column icons"""
    print("🔄 Starting migration: update quality column icons")

    with get_db() as conn:
        cursor = conn.cursor()

        # Update each quality column's icon
        for column_name, icon in ICON_MAPPING.items():
            cursor.execute("""
                UPDATE dynamic_columns
                SET icon = ?
                WHERE column_name = ? AND is_system = 1
            """, (icon, column_name))

            updated = cursor.rowcount
            if updated > 0:
                print(f"  ✅ Updated {column_name}: {icon} ({updated} rows)")

        conn.commit()
        print("✅ Migration completed successfully!")


if __name__ == "__main__":
    migrate()
