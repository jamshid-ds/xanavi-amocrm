#!/usr/bin/env python3
"""
Migration: Add team-based training tables

Creates:
1. operator_teams - Team definitions
2. training_types - Training templates
3. training_type_categories - Junction table (training_types <-> objection_categories)
4. operator_team_trainings - Training assignments with completion tracking
5. operators.team_id column

Also seeds test data for user_id=13.

Usage: cd backend && python migrations/add_team_training_tables.py
"""

import os
import sys
import re
import asyncio

# Add backend directory to path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, backend_dir)

from dotenv import load_dotenv
project_root = os.path.dirname(backend_dir)
load_dotenv(os.path.join(project_root, '.env'))

import bcrypt
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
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


async def migrate():
    """Run migration to create team and training tables."""
    print("=" * 60)
    print("Migration: Add Team-Based Training Tables")
    print("=" * 60)
    print(f"\nConnecting to PostgreSQL...")

    async with get_async_db() as session:
        # 1. Create operator_teams table
        print("\n1. Creating operator_teams table...")
        await session.execute(text("""
            CREATE TABLE IF NOT EXISTS operator_teams (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                is_active BOOLEAN DEFAULT TRUE NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
            )
        """))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_operator_teams_user_id ON operator_teams(user_id)"
        ))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_operator_teams_is_active ON operator_teams(is_active)"
        ))
        print("   operator_teams table created")

        # 2. Create training_types table
        print("\n2. Creating training_types table...")
        await session.execute(text("""
            CREATE TABLE IF NOT EXISTS training_types (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                duration_minutes INTEGER DEFAULT 30 NOT NULL,
                content_type VARCHAR(50) DEFAULT 'course' NOT NULL,
                content_url VARCHAR(500),
                pass_threshold INTEGER DEFAULT 80 NOT NULL,
                is_active BOOLEAN DEFAULT TRUE NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
            )
        """))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_training_types_user_id ON training_types(user_id)"
        ))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_training_types_is_active ON training_types(is_active)"
        ))
        print("   training_types table created")

        # 3. Create training_type_categories junction table
        print("\n3. Creating training_type_categories table...")
        await session.execute(text("""
            CREATE TABLE IF NOT EXISTS training_type_categories (
                id SERIAL PRIMARY KEY,
                training_type_id INTEGER NOT NULL REFERENCES training_types(id) ON DELETE CASCADE,
                category_id INTEGER NOT NULL REFERENCES objection_categories(id) ON DELETE CASCADE,
                UNIQUE(training_type_id, category_id)
            )
        """))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_ttc_training_type_id ON training_type_categories(training_type_id)"
        ))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_ttc_category_id ON training_type_categories(category_id)"
        ))
        print("   training_type_categories table created")

        # 4. Create operator_team_trainings table
        print("\n4. Creating operator_team_trainings table...")
        await session.execute(text("""
            CREATE TABLE IF NOT EXISTS operator_team_trainings (
                id SERIAL PRIMARY KEY,
                team_id INTEGER NOT NULL REFERENCES operator_teams(id) ON DELETE CASCADE,
                training_type_id INTEGER NOT NULL REFERENCES training_types(id) ON DELETE CASCADE,
                triggered_by_category_id INTEGER REFERENCES objection_categories(id) ON DELETE SET NULL,
                trigger_reason VARCHAR(255),
                operator_status JSONB DEFAULT '{}',
                status VARCHAR(20) DEFAULT 'pending' NOT NULL,
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
                due_date TIMESTAMP,
                completed_at TIMESTAMP,
                UNIQUE(team_id, training_type_id, triggered_by_category_id)
            )
        """))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_ott_team_id ON operator_team_trainings(team_id)"
        ))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_ott_training_type_id ON operator_team_trainings(training_type_id)"
        ))
        await session.execute(text(
            "CREATE INDEX IF NOT EXISTS idx_ott_status ON operator_team_trainings(status)"
        ))
        print("   operator_team_trainings table created")

        # 5. Add team_id column to operators
        print("\n5. Adding team_id column to operators...")
        result = await session.execute(text("""
            SELECT EXISTS (
                SELECT FROM information_schema.columns
                WHERE table_name = 'operators' AND column_name = 'team_id'
            )
        """))
        col_exists = result.scalar()

        if not col_exists:
            await session.execute(text("""
                ALTER TABLE operators
                ADD COLUMN team_id INTEGER REFERENCES operator_teams(id) ON DELETE SET NULL
            """))
            await session.execute(text(
                "CREATE INDEX IF NOT EXISTS idx_operators_team_id ON operators(team_id)"
            ))
            print("   team_id column added")
        else:
            print("   team_id column already exists")

            # 6. Seed test data for user_id=13
        await seed_test_data(session)

        print("\n" + "=" * 60)
        print("Migration completed successfully!")


async def seed_test_data(session: AsyncSession):
    """Seed test data for user_id=13."""
    user_id = 13

    print("\n6. Seeding test data for user_id=13...")

    # Check if test data already exists
    result = await session.execute(text(
        "SELECT id FROM operator_teams WHERE user_id = :user_id AND name = 'Test Sales Team'"
    ), {"user_id": user_id})
    existing_team = result.scalar()

    if existing_team:
        print("   Test data already exists, skipping")
        return

    # Create test team
    result = await session.execute(text("""
        INSERT INTO operator_teams (user_id, name, description)
        VALUES (:user_id, 'Test Sales Team', 'Test team for training system development')
        RETURNING id
    """), {"user_id": user_id})
    team_id = result.scalar()
    print(f"   Created team: id={team_id}")

    # Get existing operators for this user
    result = await session.execute(text(
        "SELECT id, name FROM operators WHERE user_id = :user_id LIMIT 4"
    ), {"user_id": user_id})
    operators = result.fetchall()

    if len(operators) < 4:
        # Create test operators if needed
        import time
        for i in range(len(operators), 4):
            name = f"Test Operator {i + 1}"
            login = f"test_op_{user_id}_{i + 1}"
            password = bcrypt.hashpw("test123".encode(), bcrypt.gensalt()).decode()

            result = await session.execute(text("""
                INSERT INTO operators (user_id, team_id, name, login, password, is_active, created_at)
                VALUES (:user_id, :team_id, :name, :login, :password, TRUE, :created_at)
                RETURNING id
            """), {
                "user_id": user_id,
                "team_id": team_id,
                "name": name,
                "login": login,
                "password": password,
                "created_at": int(time.time())
            })
            op_id = result.scalar()
            print(f"   Created operator: {name} (id={op_id})")
    else:
        # Assign existing operators to team
        for op in operators:
            await session.execute(text(
                "UPDATE operators SET team_id = :team_id WHERE id = :op_id"
            ), {"team_id": team_id, "op_id": op[0]})
            print(f"   Assigned operator to team: {op[1]} (id={op[0]})")

    # Get objection categories for user
    result = await session.execute(text("""
        SELECT id, name FROM objection_categories
        WHERE user_id = :user_id OR is_system = TRUE
        ORDER BY id LIMIT 2
    """), {"user_id": user_id})
    categories = result.fetchall()

    if not categories:
        print("   Warning: No objection categories found, skipping training types")
        return

    # Create 2 training types
    cat1_id = categories[0][0] if categories else None
    cat2_id = categories[1][0] if len(categories) > 1 else cat1_id

    result = await session.execute(text("""
        INSERT INTO training_types (user_id, name, description, duration_minutes)
        VALUES (:user_id, 'Price Objection Mastery',
                'Learn to handle price objections effectively using value-based selling techniques.',
                45)
        RETURNING id
    """), {"user_id": user_id})
    training1_id = result.scalar()
    print(f"   Created training type: Price Objection Mastery (id={training1_id})")

    # Link training1 to category1
    if cat1_id:
        await session.execute(text("""
            INSERT INTO training_type_categories (training_type_id, category_id)
            VALUES (:training_id, :category_id)
        """), {"training_id": training1_id, "category_id": cat1_id})

    result = await session.execute(text("""
        INSERT INTO training_types (user_id, name, description, duration_minutes)
        VALUES (:user_id, 'Trust Building Workshop',
                'Master techniques to build customer trust and overcome skepticism.',
                60)
        RETURNING id
    """), {"user_id": user_id})
    training2_id = result.scalar()
    print(f"   Created training type: Trust Building Workshop (id={training2_id})")

    # Link training2 to category2
    if cat2_id:
        await session.execute(text("""
            INSERT INTO training_type_categories (training_type_id, category_id)
            VALUES (:training_id, :category_id)
        """), {"training_id": training2_id, "category_id": cat2_id})

    # Show summary
    result = await session.execute(text("""
        SELECT o.id, o.name, o.team_id
        FROM operators o
        WHERE o.team_id = :team_id
    """), {"team_id": team_id})
    team_ops = result.fetchall()
    print(f"\n   Team '{team_id}' has {len(team_ops)} operators:")
    for op in team_ops:
        print(f"      - {op[1]} (id={op[0]})")


if __name__ == "__main__":
    asyncio.run(migrate())
