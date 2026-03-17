#!/usr/bin/env python3
"""
Generate audio content for trainings using NotebookLM.
Creates 2-trainer Russian dialogue for each training.
"""
import asyncio
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))


def build_audio_prompt(training_name: str, description: str, content_blocks: list) -> str:
    """Build a comprehensive prompt for NotebookLM from training content."""

    # Extract text content from blocks
    text_parts = []
    phrases = []
    checklist_items = []
    infographic_steps = []

    for block in content_blocks:
        btype = block.get("type", "")
        if btype == "text":
            text_parts.append(block.get("content", ""))
        elif btype == "phrases":
            for item in block.get("items", []):
                if isinstance(item, dict):
                    phrases.append(f"[{item.get('label', '')}] {item.get('text', '')}")
                else:
                    phrases.append(str(item))
        elif btype == "checklist":
            for item in block.get("items", []):
                checklist_items.append(str(item))
        elif btype == "infographic":
            for step in block.get("steps", []):
                infographic_steps.append(f"Шаг {step.get('num', '')}: {step.get('title', '')} — {step.get('desc', '')}")

    prompt = f"""# ТРЕНИНГ: {training_name}

## Описание
{description}

## Теоретический материал
{chr(10).join(text_parts)}

"""

    if infographic_steps:
        prompt += f"""## Пошаговая структура
{chr(10).join(infographic_steps)}

"""

    if phrases:
        prompt += f"""## Примеры фраз для оператора
{chr(10).join(phrases)}

"""

    if checklist_items:
        prompt += f"""## Чеклист подготовки
{chr(10).join('- ' + item for item in checklist_items)}

"""

    prompt += """
---
## ИНСТРУКЦИИ ДЛЯ АУДИО

Создайте короткий (3-5 минут) аудио-тренинг в формате диалога двух русскоязычных тренеров.

Формат:
- Тренер 1 (ведущий) задаёт вопросы и ведёт беседу
- Тренер 2 (эксперт) даёт советы и разбирает примеры
- БЕЗ долгих приветствий, шуток и воды. Сразу к сути.
- Используйте конкретные примеры фраз из материала выше
- Разыграйте 1-2 мини-диалога "оператор-клиент" как примеры
- Завершите 3 ключевыми выводами

Стиль: профессиональный, энергичный, практичный.
Язык: ТОЛЬКО русский.
"""
    return prompt


async def generate_audio_for_training(training_id: int, training_name: str,
                                       description: str, content_blocks: list):
    """Generate audio for a single training via NotebookLM."""
    from notebooklm import NotebookLMClient

    media_dir = os.path.join(
        os.path.dirname(os.path.dirname(__file__)),
        "media", "trainings", str(training_id), "audio"
    )
    os.makedirs(media_dir, exist_ok=True)
    audio_path = os.path.join(media_dir, "training.mp3")

    # Skip if already exists
    if os.path.exists(audio_path) and os.path.getsize(audio_path) > 100000:
        print(f"  ✅ Audio already exists: {audio_path} ({os.path.getsize(audio_path) // 1024}KB)")
        return audio_path

    prompt = build_audio_prompt(training_name, description, content_blocks)
    print(f"  📝 Prompt length: {len(prompt)} chars")

    try:
        async with await NotebookLMClient.from_storage() as client:
            # Create notebook
            title = f"Training: {training_name[:50]}"
            print(f"  📓 Creating notebook: {title}")
            notebook = await client.notebooks.create(title)
            notebook_id = notebook.id
            print(f"  📓 Notebook ID: {notebook_id}")

            # Add source text
            print(f"  📄 Adding source text...")
            await client.sources.add_text(
                notebook_id=notebook_id,
                content=prompt,
                wait=True
            )

            # Generate audio
            print(f"  🎵 Generating audio (this takes 3-7 minutes)...")
            start = time.time()
            task = await client.artifacts.generate_audio(
                notebook_id=notebook_id,
                language="ru-RU"
            )
            print(f"  ⏳ Audio task started, waiting for completion...")

            # Wait for completion
            await client.artifacts.wait_for_completion(
                notebook_id=notebook_id,
                task_id=task.id,
                timeout=1200
            )
            elapsed = time.time() - start
            print(f"  ✅ Audio generated in {elapsed:.0f}s")

            # Download
            print(f"  💾 Downloading to {audio_path}...")
            await client.artifacts.download_audio(notebook_id, audio_path)
            size = os.path.getsize(audio_path) // 1024
            print(f"  ✅ Downloaded: {size}KB")

            # Cleanup notebook
            try:
                await client.notebooks.delete(notebook_id)
                print(f"  🗑️ Notebook deleted")
            except Exception:
                pass

            return audio_path

    except Exception as e:
        print(f"  ❌ Error: {e}")
        import traceback
        traceback.print_exc()
        return None


async def update_training_content_blocks(training_id: int, audio_url: str):
    """Add audio block to training's content_blocks in DB."""
    from backend.db import get_async_db
    from sqlalchemy import text

    audio_block = {
        "type": "audio",
        "title": "Аудио-тренинг (2 тренера)",
        "description": "Два тренера разбирают тему и дают конкретные советы",
        "url": audio_url,
        "source": "notebooklm"
    }

    async with get_async_db() as session:
        # Get current blocks
        r = await session.execute(
            text("SELECT content_blocks FROM training_types WHERE id = :id"),
            {"id": training_id}
        )
        row = r.fetchone()
        if not row:
            print(f"  ❌ Training {training_id} not found in DB")
            return

        blocks = row[0] or []
        if isinstance(blocks, str):
            blocks = json.loads(blocks)

        # Check if audio already exists
        if any(b.get("type") == "audio" for b in blocks):
            print(f"  ⚠️ Audio block already in content_blocks, skipping DB update")
            return

        # Insert audio as first block (most prominent position)
        blocks.insert(0, audio_block)

        await session.execute(
            text("UPDATE training_types SET content_blocks = :blocks WHERE id = :id"),
            {"id": training_id, "blocks": json.dumps(blocks, ensure_ascii=False)}
        )
        await session.commit()
        print(f"  ✅ DB updated: audio block added to training {training_id}")


async def main():
    from backend.db import get_async_db
    from sqlalchemy import text as sql_text

    print("=" * 60)
    print("🎵 Training Audio Generator via NotebookLM")
    print("=" * 60)

    # Get all trainings for user_id=10 (xurshid_10's team)
    async with get_async_db() as session:
        r = await session.execute(sql_text("""
            SELECT id, name, description, content_blocks
            FROM training_types
            WHERE user_id = (SELECT user_id FROM operators WHERE login='xurshid_10' LIMIT 1)
            ORDER BY id
        """))
        trainings = r.fetchall()

    print(f"\nFound {len(trainings)} trainings\n")

    for tr in trainings:
        tid, name, desc, blocks = tr[0], tr[1], tr[2] or "", tr[3] or []
        if isinstance(blocks, str):
            blocks = json.loads(blocks)

        # Check if already has audio block
        has_audio = any(b.get("type") == "audio" for b in blocks)
        if has_audio:
            print(f"[{tid}] {name} — ✅ already has audio, skipping")
            continue

        print(f"\n[{tid}] {name}")
        print(f"  📋 {len(blocks)} content blocks, no audio")

        # Generate audio
        audio_path = await generate_audio_for_training(tid, name, desc, blocks)

        if audio_path:
            # Build URL
            audio_url = f"/api/notebooklm/media/{tid}/audio/training.mp3"
            await update_training_content_blocks(tid, audio_url)
            print(f"  ✅ DONE: {name}")
        else:
            print(f"  ❌ FAILED: {name}")

    print("\n" + "=" * 60)
    print("🎵 Audio generation complete!")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
