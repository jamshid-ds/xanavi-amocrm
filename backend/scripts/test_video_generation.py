#!/usr/bin/env python3
"""
Test script to verify NotebookLM video generation works.
Run from project root: python -m backend.scripts.test_video_generation
"""
import asyncio
import sys
import os
import time

# Load env
env_path = os.path.join(os.path.dirname(__file__), '..', '..', '.env')
if os.path.exists(env_path):
    with open(env_path) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                os.environ.setdefault(k, v)


async def test_video():
    print("=" * 60)
    print("NotebookLM Video Generation Test")
    print("=" * 60)

    # 1. Check library
    try:
        from notebooklm import NotebookLMClient
        from notebooklm.rpc.types import VideoFormat, VideoStyle
        print("✅ notebooklm library imported")
    except ImportError as e:
        print(f"❌ notebooklm not installed: {e}")
        return

    # 2. Check storage state
    storage = os.path.expanduser("~/.notebooklm/storage_state.json")
    if os.path.exists(storage):
        print(f"✅ Storage state exists: {storage}")
    else:
        print(f"❌ Storage state missing: {storage}")
        return

    # 3. Initialize client
    try:
        client = await NotebookLMClient.from_storage()
        print("✅ Client initialized")
    except Exception as e:
        print(f"❌ Client init failed: {e}")
        return

    # 4. Test with minimal content
    test_content = """# Обучающий материал: Работа с возражениями о цене

## Введение
Данный материал предназначен для обучения оператора колл-центра.
Оператор получает низкие баллы в области "Работа с возражениями".

- Текущий балл: 45%
- Средний балл команды: 70%
- Разрыв: -25%

## Типичные ошибки оператора
- Оператор сразу соглашается с клиентом что цена высокая
- Не задаёт уточняющих вопросов о бюджете
- Не показывает ценность продукта перед обсуждением цены
- Переходит к скидкам без аргументации

## Рекомендации по улучшению
- Использовать технику "Цена-Ценность": сначала показать выгоды, потом цену
- Задавать вопрос: "Что для вас важнее — цена или качество результата?"
- Разбить стоимость на период: "Это всего 50 000 в месяц, что даёт вам..."
- Сравнить с альтернативами: "По сравнению с конкурентами наше решение включает..."

## Примеры правильных фраз
1. "Я понимаю, что стоимость — важный фактор. Давайте разберём, что входит в эту цену."
2. "Многие клиенты сначала думают о цене, но потом видят, сколько они экономят."
3. "Эта инвестиция окупается за 2-3 месяца благодаря..."

## Структура обучения
1. Проблема — оператор теряет клиентов из-за неправильной работы с ценовыми возражениями
2. Техника — 4 шага обработки возражения о цене
3. Примеры фраз — конкретные фразы для каждого шага
4. Ключевое правило — никогда не начинать со скидки
"""

    async with client:
        # Create notebook
        title = "Тест: Видео-тренинг по возражениям"
        print(f"\n📝 Creating notebook: {title}")
        notebook = await client.notebooks.create(title)
        print(f"✅ Notebook created: {notebook.id}")

        # Add source
        print("📄 Adding text source...")
        await client.sources.add_text(notebook.id, title, test_content, wait=True)
        print("✅ Source added and processed")

        # Generate video
        print("\n🎬 Starting video generation...")
        print(f"   Format: EXPLAINER, Style: CLASSIC, Language: ru")
        start_time = time.time()

        status = await client.artifacts.generate_video(
            notebook.id,
            language="ru",
            video_format=VideoFormat.EXPLAINER,
            video_style=VideoStyle.CLASSIC,
            instructions="Создай обучающее видео на русском языке для оператора колл-центра.",
        )
        print(f"✅ generate_video returned: task_id={status.task_id}, status={getattr(status, 'status', 'unknown')}")

        if not status.task_id:
            print("❌ No task_id — generation may have been rejected")
            await client.notebooks.delete(notebook.id)
            return

        # Wait for completion
        print("⏳ Waiting for video generation (up to 30 min)...")
        try:
            await client.artifacts.wait_for_completion(
                notebook.id, status.task_id, timeout=1800
            )
            elapsed = time.time() - start_time
            print(f"✅ Video ready after {elapsed:.0f}s ({elapsed/60:.1f} min)")
        except (TimeoutError, asyncio.TimeoutError):
            elapsed = time.time() - start_time
            print(f"⚠️ wait_for_completion timed out after {elapsed:.0f}s, trying download anyway...")

        # Download
        output_path = "/tmp/test_video.mp4"
        for attempt in range(10):
            try:
                await client.artifacts.download_video(notebook.id, output_path)
                file_size = os.path.getsize(output_path)
                elapsed = time.time() - start_time
                print(f"\n🎉 VIDEO DOWNLOADED SUCCESSFULLY!")
                print(f"   Path: {output_path}")
                print(f"   Size: {file_size:,} bytes ({file_size/1024/1024:.1f} MB)")
                print(f"   Total time: {elapsed:.0f}s ({elapsed/60:.1f} min)")
                break
            except Exception as e:
                if attempt < 9:
                    wait = 30 * (attempt + 1)
                    print(f"   Attempt {attempt+1}/10: not ready ({e}), waiting {wait}s...")
                    await asyncio.sleep(wait)
                else:
                    print(f"\n❌ VIDEO DOWNLOAD FAILED after 10 attempts: {e}")

        # Cleanup
        try:
            await client.notebooks.delete(notebook.id)
            print("🧹 Notebook cleaned up")
        except Exception:
            pass

    print("\n" + "=" * 60)
    print("Test complete!")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(test_video())
