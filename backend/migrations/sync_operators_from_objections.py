#!/usr/bin/env python3
"""
Migration: Sync operators from objection_instances

This script:
1. Finds all unique (user_id, operator_name) combinations from objection_instances
   where operator_id is NULL
2. Creates corresponding records in the operators table
3. Updates operator_id in objection_instances to link them

Usage: cd backend && python migrations/sync_operators_from_objections.py
"""

import os
import sys
import re
import time
import asyncio

# Add backend directory to path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, backend_dir)

from dotenv import load_dotenv
project_root = os.path.dirname(backend_dir)
load_dotenv(os.path.join(project_root, '.env'))

import bcrypt
from sqlalchemy import select, text, String, Integer, Boolean, BigInteger
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from contextlib import asynccontextmanager

# Database setup
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///main.db")

# Remove sslmode from URL (asyncpg uses 'ssl' in connect_args instead)
clean_url = re.sub(r'[?&]sslmode=[^&]*', '', DATABASE_URL)
clean_url = re.sub(r'\?$', '', clean_url)

# Configure engine with SSL for PostgreSQL
if DATABASE_URL.startswith("postgresql"):
    engine = create_async_engine(
        clean_url,
        echo=False,
        connect_args={"ssl": "require"} if "digitalocean" in DATABASE_URL.lower() else {}
    )
else:
    engine = create_async_engine(DATABASE_URL, echo=False)

AsyncSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Operator(Base):
    """Minimal Operator model for migration"""
    __tablename__ = "operators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    login: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)


@asynccontextmanager
async def get_async_db():
    session = AsyncSessionLocal()
    try:
        yield session
        await session.commit()
    except Exception:
        await session.rollback()
        raise
    finally:
        await session.close()


def generate_login(name: str, user_id: int) -> str:
    """Generate a unique login from operator name and user_id"""
    translit_map = {
        'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo',
        'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
        'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
        'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch',
        'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
        "'": '', "ʻ": '', "ʼ": '', "'": ''
    }

    name_lower = name.lower().strip()
    login = ""
    for char in name_lower:
        if char in translit_map:
            login += translit_map[char]
        elif char.isalnum():
            login += char
        elif char == ' ':
            login += '_'

    while '__' in login:
        login = login.replace('__', '_')
    login = login.strip('_')

    return f"{login}_{user_id}"


def generate_password_hash(name: str) -> str:
    """Generate bcrypt hash for temporary password"""
    temp_password = f"temp_{name.replace(' ', '_')[:8]}123"
    hashed = bcrypt.hashpw(temp_password.encode('utf-8'), bcrypt.gensalt())
    return hashed.decode('utf-8')


async def migrate():
    """Run migration to sync operators from objection_instances"""
    print(f"Connecting to PostgreSQL...")

    async with get_async_db() as session:
        # Step 1: Find unique (user_id, operator_name) combinations without operator_id
        print("\n1. Finding operators in objection_instances without operator_id...")
        result = await session.execute(text("""
            SELECT DISTINCT user_id, operator_name
            FROM objection_instances
            WHERE operator_id IS NULL
              AND operator_name IS NOT NULL
              AND operator_name != ''
            ORDER BY user_id, operator_name
        """))
        operators_to_create = result.fetchall()

        if not operators_to_create:
            print("   No operators to create - all objection_instances already have operator_id")
            return

        print(f"   Found {len(operators_to_create)} unique operators to create")

        # Step 2: Check existing operators to avoid duplicates
        print("\n2. Checking existing operators...")
        result = await session.execute(select(Operator))
        existing_operators = result.scalars().all()
        existing_map = {}  # (user_id, name) -> operator_id
        existing_logins = set()

        for op in existing_operators:
            existing_map[(op.user_id, op.name)] = op.id
            existing_logins.add(op.login)

        print(f"   Found {len(existing_operators)} existing operators")

        # Step 3: Create new operators
        print("\n3. Creating new operators...")
        created_count = 0
        operator_id_map = {}  # (user_id, operator_name) -> operator_id

        for row in operators_to_create:
            user_id, operator_name = row

            # Check if already exists
            if (user_id, operator_name) in existing_map:
                operator_id_map[(user_id, operator_name)] = existing_map[(user_id, operator_name)]
                print(f"   [EXISTS] {operator_name} (user_id={user_id})")
                continue

            # Generate unique login
            base_login = generate_login(operator_name, user_id)
            login = base_login
            counter = 1
            while login in existing_logins:
                login = f"{base_login}_{counter}"
                counter += 1

            # Generate password hash
            password_hash = generate_password_hash(operator_name)

            # Insert operator
            new_operator = Operator(
                user_id=user_id,
                name=operator_name,
                login=login,
                password=password_hash,
                is_active=True,
                created_at=int(time.time())
            )
            session.add(new_operator)
            await session.flush()  # Get the ID

            operator_id_map[(user_id, operator_name)] = new_operator.id
            existing_logins.add(login)

            print(f"   [CREATED] {operator_name} -> id={new_operator.id}, login={login}")
            created_count += 1

        print(f"\n   Created {created_count} new operators")

        # Step 4: Update objection_instances with operator_id
        print("\n4. Updating objection_instances with operator_id...")
        total_updated = 0

        for (user_id, operator_name), operator_id in operator_id_map.items():
            result = await session.execute(text("""
                UPDATE objection_instances
                SET operator_id = :operator_id
                WHERE user_id = :user_id
                  AND operator_name = :operator_name
                  AND operator_id IS NULL
            """), {"operator_id": operator_id, "user_id": user_id, "operator_name": operator_name})

            rows_updated = result.rowcount
            total_updated += rows_updated
            print(f"   Updated {rows_updated} instances for {operator_name} (user_id={user_id})")

        print(f"\n   Total instances updated: {total_updated}")

        # Step 5: Verify
        print("\n5. Verification:")
        result = await session.execute(text("""
            SELECT COUNT(*) FROM objection_instances WHERE operator_id IS NULL
        """))
        null_count = result.scalar()
        print(f"   Instances still without operator_id: {null_count}")

        result = await session.execute(text("""
            SELECT o.id, o.name, o.login, o.user_id, COUNT(oi.id) as instance_count
            FROM operators o
            LEFT JOIN objection_instances oi ON o.id = oi.operator_id
            GROUP BY o.id, o.name, o.login, o.user_id
            ORDER BY o.user_id, o.name
        """))
        print("\n   Operators summary:")
        for row in result.fetchall():
            print(f"      [{row[0]}] {row[1]} (login: {row[2]}, user_id: {row[3]}) - {row[4]} objection instances")

        print("\n" + "="*60)
        print("Migration completed successfully!")


if __name__ == "__main__":
    asyncio.run(migrate())
