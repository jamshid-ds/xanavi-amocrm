#!/usr/bin/env python3
"""
Migration: Add datacenter column to users table

This column stores the Vertex AI datacenter region assigned to each user
for load balancing purposes.

Values: 'asia-south1', 'asia-southeast1', 'asia-northeast1', 'asia-northeast3'
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import get_db


def migrate():
    """Add datacenter column to users table"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check if column already exists
        cursor.execute("PRAGMA table_info(users)")
        columns = [row[1] for row in cursor.fetchall()]

        if 'datacenter' not in columns:
            print("Adding datacenter column to users table...")
            cursor.execute("""
                ALTER TABLE users
                ADD COLUMN datacenter TEXT DEFAULT NULL
            """)
            conn.commit()
            print("✅ Added datacenter column")
        else:
            print("✅ datacenter column already exists")


if __name__ == "__main__":
    migrate()
