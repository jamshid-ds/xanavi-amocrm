#!/usr/bin/env python3
"""
Migration: Add icon and color columns to dynamic_columns table
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db

def migrate():
    """Add icon and color columns to dynamic_columns"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check if columns already exist
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        columns = [col[1] for col in cursor.fetchall()]

        if 'icon' not in columns:
            print("Adding 'icon' column...")
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN icon TEXT")
            conn.commit()
            print("✅ 'icon' column added")
        else:
            print("✓ 'icon' column already exists")

        if 'color' not in columns:
            print("Adding 'color' column...")
            cursor.execute("ALTER TABLE dynamic_columns ADD COLUMN color TEXT")
            conn.commit()
            print("✅ 'color' column added")
        else:
            print("✓ 'color' column already exists")

        print("\n✅ Migration completed successfully!")

if __name__ == "__main__":
    print("=" * 60)
    print("MIGRATION: Add icon and color columns")
    print("=" * 60)
    migrate()
    print("=" * 60)
