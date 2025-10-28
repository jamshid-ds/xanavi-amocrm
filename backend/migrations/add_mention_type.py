#!/usr/bin/env python3
"""
Migration: Add mention_type column to dynamic_columns table
Values: 'single', 'context', 'analytical'
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db


def migrate():
    """Add mention_type column"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check if column already exists
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        columns = [row[1] for row in cursor.fetchall()]

        if 'mention_type' not in columns:
            print("Adding mention_type column...")
            cursor.execute("""
                ALTER TABLE dynamic_columns
                ADD COLUMN mention_type TEXT DEFAULT 'single'
            """)
            conn.commit()
            print("✅ Added mention_type column")
        else:
            print("✅ mention_type column already exists")


if __name__ == "__main__":
    migrate()
