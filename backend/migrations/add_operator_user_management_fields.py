"""
Migration: Add user management fields to operators table
- role (admin/rop/operator)
- email
- phone
- last_name
"""

import asyncio
import os
from dotenv import load_dotenv

load_dotenv()

from sqlalchemy import text
from backend.db.base import get_engine


async def migrate():
    engine = get_engine()
    async with engine.begin() as conn:
        # Check if columns already exist
        result = await conn.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name = 'operators'"
        ))
        existing = {row[0] for row in result}

        if 'role' not in existing:
            await conn.execute(text("ALTER TABLE operators ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'operator'"))
            print("  + Added 'role' column")
        else:
            print("  - 'role' already exists")

        if 'email' not in existing:
            await conn.execute(text("ALTER TABLE operators ADD COLUMN email VARCHAR(255)"))
            print("  + Added 'email' column")
        else:
            print("  - 'email' already exists")

        if 'phone' not in existing:
            await conn.execute(text("ALTER TABLE operators ADD COLUMN phone VARCHAR(50)"))
            print("  + Added 'phone' column")
        else:
            print("  - 'phone' already exists")

        if 'last_name' not in existing:
            await conn.execute(text("ALTER TABLE operators ADD COLUMN last_name VARCHAR(255)"))
            print("  + Added 'last_name' column")
        else:
            print("  - 'last_name' already exists")

        # Add index on role
        await conn.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_operators_role ON operators(role)"
        ))
        print("  + Index on role created")

    print("✅ Migration complete: operator user management fields")


if __name__ == "__main__":
    os.environ.setdefault("USE_POSTGRES", "true")
    asyncio.run(migrate())
