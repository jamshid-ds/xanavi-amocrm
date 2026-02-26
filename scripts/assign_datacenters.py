#!/usr/bin/env python3
"""
Assign Datacenters to Existing Users

This migration script assigns Vertex AI datacenter regions to existing users
who don't have one assigned yet. Uses round-robin distribution for even
load balancing across datacenters.

Usage:
    python scripts/assign_datacenters.py

    Or from project root:
    python -m scripts.assign_datacenters
"""

import sys
import os

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database import get_db
from backend.datacenter import PRIMARY_DATACENTERS, get_datacenter_stats


def assign_datacenters_to_existing_users():
    """
    Assign datacenters to users who don't have one.

    Uses round-robin assignment to evenly distribute users across
    PRIMARY_DATACENTERS (excluding the fallback datacenter).
    """
    print("=" * 60)
    print("Datacenter Assignment Migration")
    print("=" * 60)
    print(f"\nPrimary datacenters: {PRIMARY_DATACENTERS}")

    with get_db() as conn:
        cursor = conn.cursor()

        # Check current distribution
        print("\nCurrent datacenter distribution:")
        stats_before = get_datacenter_stats()
        if stats_before:
            for dc, count in stats_before.items():
                print(f"  {dc}: {count} users")
        else:
            print("  No users with datacenters assigned yet")

        # Get users without datacenter
        cursor.execute("""
            SELECT id, username FROM users
            WHERE datacenter IS NULL
            ORDER BY id
        """)
        users = cursor.fetchall()

        if not users:
            print("\nNo users without datacenter found. Nothing to do.")
            return

        print(f"\nFound {len(users)} users without datacenter:")

        # Round-robin assignment
        updated_count = 0
        for i, (user_id, username) in enumerate(users):
            dc = PRIMARY_DATACENTERS[i % len(PRIMARY_DATACENTERS)]
            cursor.execute(
                "UPDATE users SET datacenter = ? WHERE id = ?",
                (dc, user_id)
            )
            print(f"  User {user_id} ({username}) -> {dc}")
            updated_count += 1

        conn.commit()

        # Show final distribution
        print(f"\nUpdated {updated_count} users.")
        print("\nNew datacenter distribution:")
        stats_after = get_datacenter_stats()
        for dc, count in stats_after.items():
            print(f"  {dc}: {count} users")

    print("\nMigration complete!")
    print("=" * 60)


def show_current_stats():
    """Display current datacenter statistics without making changes."""
    print("=" * 60)
    print("Datacenter Statistics")
    print("=" * 60)

    with get_db() as conn:
        cursor = conn.cursor()

        # Total users
        cursor.execute("SELECT COUNT(*) FROM users")
        total = cursor.fetchone()[0]
        print(f"\nTotal users: {total}")

        # Users with datacenter
        cursor.execute("SELECT COUNT(*) FROM users WHERE datacenter IS NOT NULL")
        with_dc = cursor.fetchone()[0]
        print(f"Users with datacenter: {with_dc}")
        print(f"Users without datacenter: {total - with_dc}")

        # Distribution
        print("\nDistribution by datacenter:")
        stats = get_datacenter_stats()
        if stats:
            for dc, count in stats.items():
                pct = (count / total * 100) if total > 0 else 0
                print(f"  {dc}: {count} users ({pct:.1f}%)")
        else:
            print("  No users with datacenters assigned yet")

    print("=" * 60)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--stats":
        show_current_stats()
    else:
        assign_datacenters_to_existing_users()
