#!/usr/bin/env python3
"""
Migration: Add usage/billing tracking tables
- usage_logs: Track every analysis action for billing
- invoices: Monthly invoice records (UI mockup data)
"""

import sqlite3
import sys
import os
from datetime import datetime

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Use the correct main.db in the project root
DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "main.db")

# Pricing constants (USD)
PRICING = {
    "transcription": 0.02,      # $0.02 per minute
    "quality_assessment": 0.03,  # $0.03 per call
    "objection_analysis": 0.05,  # $0.05 per call
}


def migrate():
    """Run migration"""
    print(f"Connecting to: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. Create usage_logs table
    print("Creating usage_logs table...")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS usage_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            call_id INTEGER,
            rule_id INTEGER,                          -- Which rule triggered this analysis

            -- Action details
            action_type TEXT NOT NULL,                -- 'transcription', 'quality_assessment', 'objection_analysis'

            -- For transcription: duration-based pricing
            call_duration_seconds INTEGER,
            call_duration_minutes REAL,

            -- Pricing
            unit_price REAL NOT NULL,                 -- Price per unit (per minute or per call)
            quantity REAL DEFAULT 1,                  -- Minutes for transcription, 1 for others
            cost_usd REAL NOT NULL,                   -- Total cost in USD
            cost_uzs REAL,                            -- Total cost in UZS (optional)

            -- Metadata
            operator_id INTEGER,
            operator_name TEXT,
            model_used TEXT,                          -- 'gemini-2.5-flash', etc.

            -- Timestamps
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE SET NULL,
            FOREIGN KEY (rule_id) REFERENCES analysis_rules(id) ON DELETE SET NULL
        )
    """)

    # 2. Create invoices table (for UI mockup)
    print("Creating invoices table...")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,

            -- Invoice details
            invoice_number TEXT NOT NULL,             -- e.g., 'INV-2024-001'
            period_start DATE NOT NULL,
            period_end DATE NOT NULL,

            -- Totals
            total_calls INTEGER DEFAULT 0,
            total_minutes REAL DEFAULT 0,

            -- Cost breakdown
            transcription_cost REAL DEFAULT 0,
            quality_cost REAL DEFAULT 0,
            objection_cost REAL DEFAULT 0,
            total_cost_usd REAL DEFAULT 0,
            total_cost_uzs REAL DEFAULT 0,

            -- Status
            status TEXT DEFAULT 'paid',               -- 'pending', 'paid', 'overdue'
            paid_at TIMESTAMP,

            -- Metadata
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            UNIQUE(invoice_number, user_id)
        )
    """)

    # 3. Create indexes for performance
    print("Creating indexes...")

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_usage_logs_user
        ON usage_logs(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_usage_logs_action
        ON usage_logs(action_type)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_usage_logs_created
        ON usage_logs(created_at)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_usage_logs_operator
        ON usage_logs(operator_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_usage_logs_user_date
        ON usage_logs(user_id, created_at)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_invoices_user
        ON invoices(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_invoices_period
        ON invoices(period_start, period_end)
    """)

    conn.commit()
    print("Migration completed successfully!")

    # Show table info
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('usage_logs', 'invoices')")
    tables = cursor.fetchall()
    print(f"\nCreated tables: {[t[0] for t in tables]}")

    conn.close()


def seed_sample_invoices(user_id: int):
    """Seed sample invoices for UI mockup"""
    print(f"Seeding sample invoices for user {user_id}...")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Sample invoices for the last 3 months
    sample_invoices = [
        {
            "invoice_number": "INV-2024-012",
            "period_start": "2024-12-01",
            "period_end": "2024-12-31",
            "total_calls": 3205,
            "total_minutes": 12400,
            "transcription_cost": 248.00,
            "quality_cost": 96.15,
            "objection_cost": 160.25,
            "total_cost_usd": 504.40,
            "status": "pending"
        },
        {
            "invoice_number": "INV-2024-011",
            "period_start": "2024-11-01",
            "period_end": "2024-11-30",
            "total_calls": 2980,
            "total_minutes": 11200,
            "transcription_cost": 224.00,
            "quality_cost": 89.40,
            "objection_cost": 149.00,
            "total_cost_usd": 462.40,
            "status": "paid"
        },
        {
            "invoice_number": "INV-2024-010",
            "period_start": "2024-10-01",
            "period_end": "2024-10-31",
            "total_calls": 3100,
            "total_minutes": 11800,
            "transcription_cost": 236.00,
            "quality_cost": 93.00,
            "objection_cost": 155.00,
            "total_cost_usd": 484.00,
            "status": "paid"
        }
    ]

    for inv in sample_invoices:
        try:
            cursor.execute("""
                INSERT INTO invoices
                (user_id, invoice_number, period_start, period_end,
                 total_calls, total_minutes, transcription_cost, quality_cost,
                 objection_cost, total_cost_usd, status, paid_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                user_id,
                inv["invoice_number"],
                inv["period_start"],
                inv["period_end"],
                inv["total_calls"],
                inv["total_minutes"],
                inv["transcription_cost"],
                inv["quality_cost"],
                inv["objection_cost"],
                inv["total_cost_usd"],
                inv["status"],
                datetime.now().isoformat() if inv["status"] == "paid" else None
            ))
        except sqlite3.IntegrityError:
            print(f"  Invoice {inv['invoice_number']} already exists")

    conn.commit()
    conn.close()
    print(f"Seeded {len(sample_invoices)} sample invoices")


if __name__ == "__main__":
    migrate()

    # Optionally seed sample data
    # seed_sample_invoices(user_id=1)
