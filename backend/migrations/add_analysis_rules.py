#!/usr/bin/env python3
"""
Migration: Add analysis rules tables
- analysis_rules: Rules for controlling which calls are analyzed
- rule_operators: Many-to-many mapping of rules to operators
"""

import sqlite3
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Use the correct main.db in the project root
DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "main.db")


def migrate():
    """Run migration"""
    print(f"Connecting to: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. Create analysis_rules table
    print("Creating analysis_rules table...")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS analysis_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,

            -- Rule info
            name TEXT NOT NULL,
            name_en TEXT,
            name_ru TEXT,
            name_uz TEXT,
            description TEXT,

            -- Filters (JSON for flexibility)
            duration_min INTEGER DEFAULT 30,          -- Minimum call duration in seconds
            duration_max INTEGER DEFAULT 600,         -- Maximum call duration (null = no limit)
            operators TEXT,                           -- JSON array of operator IDs
            call_direction TEXT,                      -- 'incoming', 'outgoing', or null (both)
            source_type TEXT,                         -- 'call', 'instagram', or null (both)

            -- Analysis types (what to analyze)
            enable_transcription BOOLEAN DEFAULT 1,   -- Transcription always needed
            enable_quality_assessment BOOLEAN DEFAULT 0,
            enable_objection_analysis BOOLEAN DEFAULT 0,

            -- Sampling
            sampling_rate INTEGER DEFAULT 100,        -- 0-100 percentage

            -- Status
            is_active BOOLEAN DEFAULT 1,
            priority INTEGER DEFAULT 0,               -- Higher priority rules checked first

            -- Stats (cached)
            calls_matched INTEGER DEFAULT 0,
            calls_analyzed INTEGER DEFAULT 0,
            last_matched_at TIMESTAMP,

            -- Metadata
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    """)

    # 2. Create indexes for performance
    print("Creating indexes...")

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_analysis_rules_user
        ON analysis_rules(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_analysis_rules_active
        ON analysis_rules(is_active, user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_analysis_rules_priority
        ON analysis_rules(priority DESC, id ASC)
    """)

    conn.commit()
    print("Migration completed successfully!")

    # Show table info
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'analysis%'")
    tables = cursor.fetchall()
    print(f"\nCreated tables: {[t[0] for t in tables]}")

    conn.close()


def seed_default_rule(user_id: int):
    """Seed default analysis rule for a user"""
    print(f"Seeding default rule for user {user_id}...")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Check if user already has rules
    cursor.execute("SELECT COUNT(*) FROM analysis_rules WHERE user_id = ?", (user_id,))
    if cursor.fetchone()[0] > 0:
        print(f"  User {user_id} already has rules, skipping")
        conn.close()
        return

    # Create default rule: Analyze all calls > 30s at 100%
    cursor.execute("""
        INSERT INTO analysis_rules
        (user_id, name, name_en, name_ru, name_uz, description,
         duration_min, duration_max, sampling_rate,
         enable_transcription, enable_quality_assessment, enable_objection_analysis,
         is_active, priority)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        user_id,
        "Default Rule",
        "Default Rule",
        "Стандартное правило",
        "Standart qoida",
        "Analyze all calls longer than 30 seconds",
        30,    # duration_min
        None,  # duration_max (no limit)
        100,   # sampling_rate
        1,     # enable_transcription
        1,     # enable_quality_assessment
        1,     # enable_objection_analysis
        1,     # is_active
        0      # priority
    ))

    conn.commit()
    conn.close()
    print(f"Created default rule for user {user_id}")


if __name__ == "__main__":
    migrate()

    # Optionally seed for specific users
    # seed_default_rule(user_id=1)
