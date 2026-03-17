#!/usr/bin/env python3
"""
NotebookLM - Mavjud notebook'dan Video va Slayd olish

Audio allaqachon yaratilgan notebook'dan video va slayd generatsiya qiladi.

Ishlatish:
    python scripts/notebooklm_video_slides.py
"""

import asyncio
import os
from datetime import datetime
from pathlib import Path

OUTPUT_DIR = Path.home() / "Downloads" / "NotebookLM_Demo"

def log(msg, level="INFO"):
    timestamp = datetime.now().strftime("%H:%M:%S")
    symbols = {"INFO": "ℹ️", "OK": "✅", "ERROR": "❌", "WARN": "⚠️", "DATA": "📊"}
    symbol = symbols.get(level, "")
    print(f"[{timestamp}] {symbol} [{level}] {msg}")

async def main():
    log("=" * 60)
    log("NOTEBOOKLM - VIDEO VA SLAYD GENERATSIYA")
    log("=" * 60)

    from notebooklm import NotebookLMClient
    from notebooklm.rpc.types import VideoStyle, VideoFormat, SlideDeckFormat, SlideDeckLength

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    async with await NotebookLMClient.from_storage() as client:
        log("NotebookLM ga ulandi", "OK")

        # Mavjud notebooklarni ko'rish
        log("")
        log("Mavjud notebooklar:")
        notebooks = await client.notebooks.list()

        for i, nb in enumerate(notebooks[:10], 1):
            title = nb.title or "(nomsiz)"
            log(f"  {i}. {title} - {nb.id}")

        # Audio bor notebook'ni topish
        target_notebook = None
        for nb in notebooks:
            if nb.title and "Условия_Оплаты" in nb.title:
                target_notebook = nb
                break
            if nb.title and "LMS" in nb.title:
                target_notebook = nb
                break

        if not target_notebook and notebooks:
            target_notebook = notebooks[0]

        if not target_notebook:
            log("Notebook topilmadi!", "ERROR")
            return

        notebook_id = target_notebook.id
        notebook_title = target_notebook.title or "notebook"
        log(f"\nTanlangan: {notebook_title}", "OK")
        log(f"ID: {notebook_id}")

        # Fayl nomi uchun
        safe_name = notebook_title.replace(" ", "_").replace("/", "_")[:50]

        # ================================================================
        # VIDEO
        # ================================================================
        log("")
        log("=" * 50)
        log("VIDEO GENERATSIYA")
        log("=" * 50)
        log("  Stil: CLASSIC")
        log("  Format: EXPLAINER")
        log("  Bu 5-10 daqiqa oladi...")

        try:
            video_status = await client.artifacts.generate_video(
                notebook_id,
                language="ru",
                video_style=VideoStyle.CLASSIC,
                video_format=VideoFormat.EXPLAINER,
                instructions="Professional trening video yarating."
            )

            if video_status.task_id:
                log(f"Video task: {video_status.task_id}")

                await client.artifacts.wait_for_completion(
                    notebook_id,
                    video_status.task_id,
                    timeout=900
                )

                video_path = OUTPUT_DIR / f"{safe_name}_video.mp4"
                await client.artifacts.download_video(notebook_id, str(video_path))

                size_mb = video_path.stat().st_size / (1024 * 1024)
                log(f"Video saqlandi: {video_path}", "OK")
                log(f"  Hajm: {size_mb:.2f} MB", "DATA")
            else:
                log("Video task boshlanmadi", "WARN")

        except Exception as e:
            log(f"Video xato: {e}", "ERROR")
            import traceback
            traceback.print_exc()

        # ================================================================
        # SLAYDLAR
        # ================================================================
        log("")
        log("=" * 50)
        log("SLAYD GENERATSIYA")
        log("=" * 50)
        log("  Format: DETAILED_DECK")

        try:
            slides_status = await client.artifacts.generate_slide_deck(
                notebook_id,
                language="ru",
                slide_format=SlideDeckFormat.DETAILED_DECK,
                slide_length=SlideDeckLength.DEFAULT,
                instructions="Trening uchun professional slaydlar."
            )

            if slides_status.task_id:
                log(f"Slides task: {slides_status.task_id}")

                await client.artifacts.wait_for_completion(
                    notebook_id,
                    slides_status.task_id,
                    timeout=300
                )

                slides_path = OUTPUT_DIR / f"{safe_name}_slides.pdf"
                await client.artifacts.download_slide_deck(notebook_id, str(slides_path))

                size_mb = slides_path.stat().st_size / (1024 * 1024)
                log(f"Slaydlar saqlandi: {slides_path}", "OK")
                log(f"  Hajm: {size_mb:.2f} MB", "DATA")
            else:
                log("Slides task boshlanmadi", "WARN")

        except Exception as e:
            log(f"Slayd xato: {e}", "ERROR")
            import traceback
            traceback.print_exc()

        log("")
        log("=" * 60)
        log("TUGADI")
        log("=" * 60)
        log(f"Fayllar: {OUTPUT_DIR}")

if __name__ == "__main__":
    asyncio.run(main())
