#!/usr/bin/env python3
"""
Seed realistic demo data for the Learning Portal.
Creates training types with content blocks and assigns them to operators.
"""
import asyncio
import json
import sys
import os
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))

from backend.db import get_async_db
from sqlalchemy import text


# ============================================================================
# Training content templates
# ============================================================================
TRAININGS = [
    {
        "name": "Обработка ценовых возражений",
        "description": "Научитесь переводить разговор с цены на ценность продукта. Включает техники работы с возражениями «слишком дорого» и «у конкурентов дешевле».",
        "duration_minutes": 25,
        "content_blocks": json.dumps([
            {
                "type": "text",
                "title": "Теоретический разбор",
                "content": "Ценовое возражение — одно из самых частых в B2B-продажах. Важно понимать, что за словами «слишком дорого» часто скрываются другие причины.\n\nПочему клиенты говорят «дорого»:\n• Не видят ценности в предложении\n• Сравнивают с более дешёвыми альтернативами\n• Не имеют достаточного бюджета\n• Используют как переговорную тактику\n\nКлючевые принципы ответа:\n• Не спорьте с ценой — переводите на ценность\n• Задавайте уточняющие вопросы\n• Используйте конкретные цифры и кейсы\n• Предлагайте варианты, а не скидки"
            },
            {
                "type": "infographic",
                "title": "Структура ответа на возражение",
                "steps": [
                    {"num": 1, "title": "Принять", "desc": "Покажите, что услышали"},
                    {"num": 2, "title": "Уточнить", "desc": "Задайте вопрос"},
                    {"num": 3, "title": "Переформулировать", "desc": "Цена → инвестиция"},
                    {"num": 4, "title": "Доказать", "desc": "Кейс или ROI"},
                    {"num": 5, "title": "Закрыть", "desc": "Следующий шаг"}
                ]
            },
            {
                "type": "checklist",
                "title": "Чеклист подготовки",
                "items": [
                    "Подготовить 3 кейса с ROI для разных сегментов",
                    "Выписать конкурентные преимущества",
                    "Составить список уточняющих вопросов",
                    "Рассчитать стоимость бездействия для клиента",
                    "Подготовить варианты гибкой оплаты"
                ]
            },
            {
                "type": "phrases",
                "title": "Примеры фраз",
                "items": [
                    {"label": "Принятие возражения", "text": "Понимаю, вопрос бюджета важен. Давайте разберёмся..."},
                    {"label": "Принятие возражения", "text": "Ценю вашу прямоту. Расскажите, с чем сравниваете?"},
                    {"label": "Переформулирование", "text": "Если посмотреть на стоимость владения за год..."},
                    {"label": "Переформулирование", "text": "Давайте посчитаем, сколько вы сэкономите на..."},
                    {"label": "Закрытие", "text": "Что если мы начнём с пилотного проекта?"},
                    {"label": "Закрытие", "text": "Предлагаю встретиться с нашим клиентом из вашей отрасли."}
                ]
            }
        ]),
    },
    {
        "name": "Выявление потребностей клиента",
        "description": "Техники задавания открытых вопросов, активного слушания и выявления истинных потребностей клиента.",
        "duration_minutes": 20,
        "content_blocks": json.dumps([
            {
                "type": "text",
                "title": "Основы выявления потребностей",
                "content": "Выявление потребностей — ключевой этап продажи. Без понимания истинных потребностей клиента невозможно сделать релевантное предложение.\n\nОсновные техники:\n• SPIN-вопросы (Ситуация, Проблема, Извлечение, Направление)\n• Активное слушание — повторение ключевых фраз клиента\n• Парафраз — пересказ своими словами для подтверждения\n• Уточняющие вопросы — углубление в детали\n\nЧастые ошибки:\n• Переход к презентации без выявления потребностей\n• Задавание закрытых вопросов (да/нет)\n• Игнорирование невербальных сигналов"
            },
            {
                "type": "checklist",
                "title": "Чеклист SPIN-вопросов",
                "items": [
                    "Подготовить 3 ситуационных вопроса",
                    "Сформулировать 2 проблемных вопроса",
                    "Записать извлекающие вопросы для усиления боли",
                    "Подготовить направляющие вопросы к решению",
                    "Практиковать активное слушание"
                ]
            },
            {
                "type": "phrases",
                "title": "Примеры вопросов",
                "items": [
                    {"label": "Ситуационный", "text": "Расскажите, как сейчас у вас организован процесс...?"},
                    {"label": "Проблемный", "text": "С какими трудностями вы сталкиваетесь при...?"},
                    {"label": "Извлекающий", "text": "Как это влияет на общие показатели бизнеса?"},
                    {"label": "Направляющий", "text": "Если бы можно было решить эту проблему, как бы это повлияло на...?"}
                ]
            }
        ]),
    },
    {
        "name": "Эффективная презентация продукта",
        "description": "Как структурировать презентацию, фокусируясь на выгодах клиента, а не на функциях продукта.",
        "duration_minutes": 30,
        "content_blocks": json.dumps([
            {
                "type": "text",
                "title": "Принципы эффективной презентации",
                "content": "Ключ к успешной презентации — говорить на языке клиента.\n\nСтруктура FAB:\n• Feature (Функция) — что делает продукт\n• Advantage (Преимущество) — чем это лучше альтернатив\n• Benefit (Выгода) — что это даёт конкретно клиенту\n\nВажно:\n• Связывайте каждую функцию с выявленной потребностью\n• Используйте цифры и конкретные примеры\n• Рассказывайте истории успеха похожих клиентов\n• Делайте паузы для вопросов"
            },
            {
                "type": "infographic",
                "title": "Структура презентации",
                "steps": [
                    {"num": 1, "title": "Резюме", "desc": "Повторите потребности"},
                    {"num": 2, "title": "Решение", "desc": "Как продукт помогает"},
                    {"num": 3, "title": "Доказательства", "desc": "Кейсы и цифры"},
                    {"num": 4, "title": "Сравнение", "desc": "Почему мы лучше"},
                    {"num": 5, "title": "Призыв", "desc": "Следующий шаг"}
                ]
            },
            {
                "type": "checklist",
                "title": "Подготовка к презентации",
                "items": [
                    "Изучить бизнес клиента",
                    "Подготовить 3 релевантных кейса",
                    "Адаптировать слайды под потребности",
                    "Подготовить ответы на возможные вопросы",
                    "Определить следующий шаг после презентации"
                ]
            },
            {
                "type": "phrases",
                "title": "Ключевые фразы",
                "items": [
                    {"label": "Связка с потребностью", "text": "Вы упомянули, что для вас важно... Именно поэтому..."},
                    {"label": "Кейс", "text": "Наш клиент из вашей отрасли увеличил продажи на 35% за 3 месяца"},
                    {"label": "Призыв к действию", "text": "Предлагаю на следующей неделе провести пилот с вашей командой"}
                ]
            }
        ]),
    },
    {
        "name": "Техники закрытия сделки",
        "description": "Методы определения готовности клиента к покупке и приёмы для успешного завершения переговоров.",
        "duration_minutes": 15,
        "content_blocks": json.dumps([
            {
                "type": "text",
                "title": "Когда и как закрывать",
                "content": "Закрытие — естественный итог правильно проведённой продажи.\n\nСигналы готовности клиента:\n• Задаёт вопросы о деталях внедрения\n• Спрашивает о сроках и условиях\n• Обсуждает с коллегами при вас\n• Просит кейсы из своей отрасли\n\nТехники закрытия:\n• Альтернативный вопрос — «Начнём с пилота или сразу полное внедрение?»\n• Предположительное закрытие — «Когда вам удобнее начать?»\n• Метод Бена Франклина — плюсы и минусы на бумаге"
            },
            {
                "type": "phrases",
                "title": "Фразы для закрытия",
                "items": [
                    {"label": "Альтернативный", "text": "Вам удобнее начать на этой неделе или на следующей?"},
                    {"label": "Предположительный", "text": "Давайте я подготовлю договор к среде?"},
                    {"label": "Мягкий", "text": "Что нам нужно сделать, чтобы вы были готовы начать?"}
                ]
            }
        ]),
    },
    {
        "name": "Работа с возражением «Нет времени»",
        "description": "Как создать ощущение срочности и показать клиенту ценность инвестирования времени в ваше решение.",
        "duration_minutes": 12,
        "content_blocks": json.dumps([
            {
                "type": "text",
                "title": "Почему клиенты говорят «нет времени»",
                "content": "«Нет времени» обычно означает «недостаточно приоритетно».\n\nСтратегии:\n• Покажите стоимость бездействия\n• Предложите минимальный первый шаг\n• Привяжите к текущим целям компании\n• Используйте FOMO (страх упущенной возможности)"
            },
            {
                "type": "checklist",
                "title": "План действий",
                "items": [
                    "Выяснить истинную причину отказа",
                    "Подготовить расчёт потерь от ожидания",
                    "Предложить 15-минутный экспресс-обзор",
                    "Привязать решение к квартальным целям клиента"
                ]
            },
            {
                "type": "phrases",
                "title": "Примеры ответов",
                "items": [
                    {"label": "Эмпатия", "text": "Понимаю, время — самый ценный ресурс. Именно поэтому..."},
                    {"label": "Срочность", "text": "Каждый месяц ожидания стоит вашей компании примерно X рублей"},
                    {"label": "Минимум", "text": "Давайте начнём с 15-минутного звонка — этого хватит, чтобы понять, стоит ли углубляться"}
                ]
            }
        ]),
    },
]

# Per-operator statuses for each training
# Format: (status, score, completed_days_ago or None)
ASSIGNMENT_TEMPLATES = [
    # Training 1: 2 completed, 2 in-progress, rest pending
    [("completed", 88, 5), ("completed", 76, 3), ("in_progress", None, None), ("in_progress", None, None), ("pending", None, None)],
    # Training 2: 3 completed, 1 in-progress
    [("completed", 92, 7), ("completed", 82, 4), ("completed", 71, 2), ("in_progress", None, None), ("pending", None, None)],
    # Training 3: 1 completed, rest pending
    [("completed", 85, 1), ("pending", None, None), ("pending", None, None), ("pending", None, None), ("pending", None, None)],
    # Training 4: all pending (newly assigned)
    [("pending", None, None), ("pending", None, None), ("pending", None, None), ("pending", None, None), ("pending", None, None)],
    # Training 5: mixed — 1 completed, 2 in-progress, 2 pending
    [("completed", 79, 2), ("in_progress", None, None), ("in_progress", None, None), ("pending", None, None), ("pending", None, None)],
]


async def seed():
    async with get_async_db() as s:
        # 1. Find user
        r = await s.execute(text("SELECT id FROM users WHERE username='tashjetour'"))
        user_row = r.fetchone()
        if not user_row:
            print("ERROR: User 'tashjetour' not found")
            return
        user_id = user_row[0]
        print(f"User ID: {user_id}")

        # 2. Find team
        r = await s.execute(text("SELECT id, name FROM operator_teams WHERE user_id = :uid"), {"uid": user_id})
        team_row = r.fetchone()
        if not team_row:
            print("ERROR: No team found")
            return
        team_id, team_name = team_row[0], team_row[1]
        print(f"Team: id={team_id} name={team_name}")

        # 3. Find operators
        r = await s.execute(text(
            "SELECT id, name, last_name FROM operators WHERE user_id = :uid AND is_active = true ORDER BY id"
        ), {"uid": user_id})
        ops = r.fetchall()
        if not ops:
            print("ERROR: No operators found")
            return
        op_ids = [o[0] for o in ops]
        print(f"Operators ({len(ops)}):")
        for o in ops:
            print(f"  id={o[0]} {o[1]} {o[2]}")

        # 4. Check existing training types — skip if already seeded
        r = await s.execute(text(
            "SELECT count(*) FROM training_types WHERE user_id = :uid AND name LIKE '%возражен%'"
        ), {"uid": user_id})
        existing = r.scalar()
        if existing > 0:
            print(f"Already have {existing} seeded trainings. Skipping creation.")
        else:
            # 5. Create training types
            print("\nCreating training types...")
            for tr in TRAININGS:
                await s.execute(text("""
                    INSERT INTO training_types (user_id, name, description, duration_minutes, content_type, is_active, content_blocks, created_at)
                    VALUES (:uid, :name, :desc, :dur, 'course', true, :blocks, now())
                """), {
                    "uid": user_id,
                    "name": tr["name"],
                    "desc": tr["description"],
                    "dur": tr["duration_minutes"],
                    "blocks": tr["content_blocks"],
                })
                print(f"  Created: {tr['name']}")

        await s.commit()

        # 6. Get training type IDs
        r = await s.execute(text(
            "SELECT id, name FROM training_types WHERE user_id = :uid ORDER BY id"
        ), {"uid": user_id})
        tt_rows = r.fetchall()
        print(f"\nTraining types ({len(tt_rows)}):")
        for t in tt_rows:
            print(f"  id={t[0]} {t[1]}")

        # 7. Create assignments
        tt_ids = [t[0] for t in tt_rows]

        # Check existing assignments
        r = await s.execute(text("SELECT count(*) FROM operator_team_trainings WHERE team_id = :tid"), {"tid": team_id})
        existing_assignments = r.scalar()

        if existing_assignments > 0:
            print(f"\nAlready have {existing_assignments} assignments. Deleting and recreating...")
            await s.execute(text("DELETE FROM operator_team_trainings WHERE team_id = :tid"), {"tid": team_id})
            await s.commit()

        print("\nCreating assignments...")
        now = datetime.utcnow()

        for idx, tt_id in enumerate(tt_ids):
            template = ASSIGNMENT_TEMPLATES[idx % len(ASSIGNMENT_TEMPLATES)]

            # Build operator_status JSON
            op_status = {}
            overall_status = "pending"
            has_completed = False
            has_in_progress = False
            all_completed = True

            for i, op_id in enumerate(op_ids):
                tmpl = template[i % len(template)]
                status, score, days_ago = tmpl

                completed_at = None
                if status == "completed" and days_ago is not None:
                    completed_at = (now - timedelta(days=days_ago)).isoformat()
                    has_completed = True
                elif status == "in_progress":
                    has_in_progress = True
                    all_completed = False
                else:
                    all_completed = False

                op_status[str(op_id)] = {
                    "status": status,
                    "score": score,
                    "completed_at": completed_at,
                    "auto_passed": score is not None and score >= 80,
                }

            if all_completed:
                overall_status = "completed"
            elif has_completed or has_in_progress:
                overall_status = "in_progress"

            due_date = (now + timedelta(days=14 + idx * 7)).strftime("%Y-%m-%d") if idx < 3 else None
            assigned_days_ago = 10 - idx * 2
            assigned_at = (now - timedelta(days=max(0, assigned_days_ago))).isoformat()

            await s.execute(text("""
                INSERT INTO operator_team_trainings (team_id, training_type_id, operator_status, status, assigned_at, due_date)
                VALUES (:tid, :ttid, :ops, :status, :assigned_at, :due_date)
            """), {
                "tid": team_id,
                "ttid": tt_id,
                "ops": json.dumps(op_status),
                "status": overall_status,
                "assigned_at": assigned_at,
                "due_date": due_date,
            })

            training_name = next((t[1] for t in tt_rows if t[0] == tt_id), f"#{tt_id}")
            print(f"  Assigned: {training_name} → status={overall_status}")

        await s.commit()
        print("\nDone! Seed data created successfully.")


if __name__ == "__main__":
    asyncio.run(seed())
