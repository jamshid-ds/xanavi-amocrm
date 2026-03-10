#!/usr/bin/env python3
"""
Migration: Add content fields to training_types table

Adds:
1. content_blocks JSONB - Array of content blocks (video, audio, text, etc.)
2. practice_goals JSONB - Array of practice goal strings
3. client_persona JSONB - Client persona for roleplay scenarios

Usage: cd backend && python migrations/add_training_content_fields.py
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


async def column_exists(session: AsyncSession, table: str, column: str) -> bool:
    """Check if a column exists in a table."""
    result = await session.execute(text("""
        SELECT EXISTS (
            SELECT FROM information_schema.columns
            WHERE table_name = :table AND column_name = :column
        )
    """), {"table": table, "column": column})
    return result.scalar()


async def migrate():
    """Run migration to add content fields to training_types."""
    print("=" * 60)
    print("Migration: Add Training Content Fields")
    print("=" * 60)
    print(f"\nConnecting to PostgreSQL...")

    async with get_async_db() as session:
        # 1. Add content_blocks column
        print("\n1. Adding content_blocks column...")
        if not await column_exists(session, "training_types", "content_blocks"):
            await session.execute(text("""
                ALTER TABLE training_types
                ADD COLUMN content_blocks JSONB
            """))
            print("   content_blocks column added")
        else:
            print("   content_blocks column already exists")

        # 2. Add practice_goals column
        print("\n2. Adding practice_goals column...")
        if not await column_exists(session, "training_types", "practice_goals"):
            await session.execute(text("""
                ALTER TABLE training_types
                ADD COLUMN practice_goals JSONB
            """))
            print("   practice_goals column added")
        else:
            print("   practice_goals column already exists")

        # 3. Add client_persona column
        print("\n3. Adding client_persona column...")
        if not await column_exists(session, "training_types", "client_persona"):
            await session.execute(text("""
                ALTER TABLE training_types
                ADD COLUMN client_persona JSONB
            """))
            print("   client_persona column added")
        else:
            print("   client_persona column already exists")

        # 4. Add test content to existing training types
        await add_test_content(session)

        print("\n" + "=" * 60)
        print("Migration completed successfully!")


async def add_test_content(session: AsyncSession):
    """Add test content to existing training types for user_id=13."""
    print("\n4. Adding test content to training types...")

    # Check if any training type already has content
    result = await session.execute(text("""
        SELECT id FROM training_types
        WHERE user_id = 13 AND content_blocks IS NOT NULL
        LIMIT 1
    """))
    if result.scalar():
        print("   Test content already exists, skipping")
        return

    # Test content for "Price Objection Mastery" training
    price_content_blocks = [
        {
            "id": "video",
            "type": "video",
            "title": "Видеоразбор техники",
            "duration": "8:24",
            "description": "Пошаговый разбор техники обработки ценового возражения на реальных примерах.",
            "video_url": None
        },
        {
            "id": "audio",
            "type": "audio",
            "title": "Аудиопример диалога",
            "duration": "4:15",
            "description": "Запись реального звонка с успешной обработкой возражения по цене.",
            "audio_url": None
        },
        {
            "id": "text",
            "type": "text",
            "title": "Теоретический разбор",
            "read_time": "5 мин",
            "content": {
                "intro": "Ценовое возражение — одно из самых частых в B2B-продажах. Важно понимать, что за словами «дорого» часто скрываются другие причины.",
                "sections": [
                    {
                        "title": "Почему клиенты говорят «дорого»",
                        "points": [
                            "Не видят ценности продукта",
                            "Сравнивают с более дешёвыми альтернативами",
                            "Не имеют бюджета прямо сейчас",
                            "Используют как переговорный приём"
                        ]
                    },
                    {
                        "title": "Ключевые принципы",
                        "points": [
                            "Никогда не спорьте о цене напрямую",
                            "Переводите разговор на ценность",
                            "Используйте конкретные цифры и кейсы"
                        ]
                    }
                ]
            }
        },
        {
            "id": "infographic",
            "type": "infographic",
            "title": "Структура ответа на возражение",
            "steps": [
                {"num": 1, "title": "Принять", "desc": "Покажите, что услышали клиента"},
                {"num": 2, "title": "Уточнить", "desc": "Задайте вопрос о причине"},
                {"num": 3, "title": "Переформулировать", "desc": "Цена → инвестиция"},
                {"num": 4, "title": "Доказать", "desc": "Приведите кейс или ROI"},
                {"num": 5, "title": "Закрыть", "desc": "Предложите следующий шаг"}
            ]
        },
        {
            "id": "checklist",
            "type": "checklist",
            "title": "Чеклист подготовки",
            "items": [
                {"id": 1, "text": "Подготовить 3 кейса с конкретными цифрами ROI"},
                {"id": 2, "text": "Выписать конкурентные преимущества продукта"},
                {"id": 3, "text": "Составить список уточняющих вопросов"},
                {"id": 4, "text": "Подготовить варианты гибкой оплаты"}
            ]
        },
        {
            "id": "phrases",
            "type": "phrases",
            "title": "Примеры фраз",
            "categories": [
                {
                    "name": "Принятие возражения",
                    "color": "blue",
                    "phrases": [
                        "Понимаю, вопрос бюджета важен для любого бизнеса.",
                        "Ценю вашу прямоту, давайте разберёмся."
                    ]
                },
                {
                    "name": "Уточняющие вопросы",
                    "color": "purple",
                    "phrases": [
                        "С чем сравниваете нашу цену?",
                        "Какой бюджет вы закладывали на это решение?"
                    ]
                },
                {
                    "name": "Переформулирование",
                    "color": "green",
                    "phrases": [
                        "Если посмотреть на стоимость владения за год...",
                        "Давайте посчитаем, сколько вы сэкономите."
                    ]
                }
            ]
        }
    ]

    price_practice_goals = [
        "Выслушать возражение, не перебивая",
        "Задать минимум 2 уточняющих вопроса",
        "Привести 1 конкретный кейс с цифрами",
        "Предложить следующий шаг"
    ]

    price_client_persona = {
        "name": "Игорь Петрович",
        "role": "Директор по закупкам",
        "company": "АвтоМир",
        "behavior": "Прагматичный, требует конкретных цифр",
        "pain_points": ["Ограниченный бюджет", "Давление от руководства"],
        "avatar_url": None
    }

    # Update first training type (Price Objection Mastery)
    import json
    blocks_json = json.dumps(price_content_blocks)
    goals_json = json.dumps(price_practice_goals)
    persona_json = json.dumps(price_client_persona)

    result = await session.execute(text("""
        UPDATE training_types
        SET content_blocks = cast(:blocks as jsonb),
            practice_goals = cast(:goals as jsonb),
            client_persona = cast(:persona as jsonb)
        WHERE user_id = 13 AND name LIKE :pattern
        RETURNING id
    """), {
        "blocks": blocks_json,
        "goals": goals_json,
        "persona": persona_json,
        "pattern": "%Price%"
    })
    updated = result.scalar()
    if updated:
        print(f"   Updated training type id={updated} with test content")
    else:
        print("   No matching training type found for Price Objection")

    # Simpler content for second training type
    trust_content_blocks = [
        {
            "id": "video",
            "type": "video",
            "title": "Основы построения доверия",
            "duration": "10:30",
            "description": "Как создать атмосферу доверия с первых секунд разговора.",
            "video_url": None
        },
        {
            "id": "text",
            "type": "text",
            "title": "Теория доверия в продажах",
            "read_time": "7 мин",
            "content": {
                "intro": "Доверие — фундамент любой успешной сделки. Без него даже лучший продукт останется непроданным.",
                "sections": [
                    {
                        "title": "Три компонента доверия",
                        "points": [
                            "Компетентность — знание продукта и рынка",
                            "Надёжность — выполнение обещаний",
                            "Искренность — честность в коммуникации"
                        ]
                    }
                ]
            }
        },
        {
            "id": "checklist",
            "type": "checklist",
            "title": "Чеклист доверия",
            "items": [
                {"id": 1, "text": "Изучить компанию клиента перед звонком"},
                {"id": 2, "text": "Подготовить релевантные кейсы из его отрасли"},
                {"id": 3, "text": "Записать имена ключевых контактов"}
            ]
        }
    ]

    trust_practice_goals = [
        "Установить контакт в первые 30 секунд",
        "Показать знание бизнеса клиента",
        "Получить согласие на следующий шаг"
    ]

    trust_blocks_json = json.dumps(trust_content_blocks)
    trust_goals_json = json.dumps(trust_practice_goals)

    result = await session.execute(text("""
        UPDATE training_types
        SET content_blocks = cast(:blocks as jsonb),
            practice_goals = cast(:goals as jsonb)
        WHERE user_id = 13 AND name LIKE :pattern
        RETURNING id
    """), {
        "blocks": trust_blocks_json,
        "goals": trust_goals_json,
        "pattern": "%Trust%"
    })
    updated = result.scalar()
    if updated:
        print(f"   Updated training type id={updated} with test content")
    else:
        print("   No matching training type found for Trust Building")

    # 5. Create training assignment for test team
    await create_test_assignment(session)


async def create_test_assignment(session: AsyncSession):
    """Create a training assignment for user_id=13's team."""
    print("\n5. Creating test training assignment...")

    # Get the team for user_id=13
    result = await session.execute(text("""
        SELECT id FROM operator_teams WHERE user_id = 13 LIMIT 1
    """))
    team_id = result.scalar()

    if not team_id:
        print("   No team found for user_id=13, skipping assignment creation")
        return

    # Get training type with content
    result = await session.execute(text("""
        SELECT id FROM training_types
        WHERE user_id = 13 AND content_blocks IS NOT NULL
        LIMIT 1
    """))
    training_type_id = result.scalar()

    if not training_type_id:
        print("   No training type with content found, skipping assignment creation")
        return

    # Check if assignment already exists
    result = await session.execute(text("""
        SELECT id FROM operator_team_trainings
        WHERE team_id = :team_id AND training_type_id = :training_type_id
        LIMIT 1
    """), {"team_id": team_id, "training_type_id": training_type_id})

    if result.scalar():
        print("   Assignment already exists, skipping")
        return

    # Get operators in team to set initial status
    result = await session.execute(text("""
        SELECT id FROM operators WHERE team_id = :team_id
    """), {"team_id": team_id})
    operator_ids = [row[0] for row in result.all()]

    import json
    operator_status = {}
    for op_id in operator_ids:
        operator_status[str(op_id)] = {
            "status": "pending",
            "score": None,
            "auto_passed": False,
            "completed_at": None
        }

    # Create assignment
    await session.execute(text("""
        INSERT INTO operator_team_trainings
        (team_id, training_type_id, operator_status, status, trigger_reason)
        VALUES (:team_id, :training_type_id, cast(:operator_status as jsonb), 'pending', 'manual_assignment')
    """), {
        "team_id": team_id,
        "training_type_id": training_type_id,
        "operator_status": json.dumps(operator_status)
    })

    print(f"   Created training assignment: team_id={team_id}, training_type_id={training_type_id}")
    print(f"   Operators with pending status: {operator_ids}")


if __name__ == "__main__":
    asyncio.run(migrate())
