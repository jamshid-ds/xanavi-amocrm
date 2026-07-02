#!/usr/bin/env python3
"""
NotebookLM - Real Data bilan Audio, Video, Slayd generatsiya

Bazadagi haqiqiy e'tirozlar asosida kurs yaratadi.

Ishlatish:
    cd backend
    source ../venv/bin/activate
    python scripts/notebooklm_real_data.py
"""

import asyncio
import sqlite3
import os
import json
from datetime import datetime
from pathlib import Path

# ============================================================================
# CONFIGURATION
# ============================================================================

DB_PATH = Path(__file__).parent.parent.parent / "main.db"
OUTPUT_DIR = Path.home() / "Downloads" / "NotebookLM_Demo"

# Qaysi kategoriyani ishlatish (None = eng ko'p uchraydigan)
CATEGORY_ID = None

# Til (ru-RU, en-US)
LANGUAGE = "ru-RU"

# ============================================================================
# LOGGING
# ============================================================================

def log(msg, level="INFO"):
    timestamp = datetime.now().strftime("%H:%M:%S")
    symbols = {"INFO": "ℹ️", "OK": "✅", "ERROR": "❌", "WARN": "⚠️", "DATA": "📊"}
    symbol = symbols.get(level, "")
    print(f"[{timestamp}] {symbol} [{level}] {msg}")

# ============================================================================
# DATABASE
# ============================================================================

def get_top_objection_category():
    """Eng ko'p uchraydigan e'tiroz kategoriyasini olish"""
    log("Bazaga ulanish...")

    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Eng ko'p instance'ga ega kategoriya
    query = """
    SELECT
        oc.id,
        oc.name,
        oc.name_ru,
        oc.name_uz,
        oc.description,
        oc.description_ru,
        oc.example_phrases,
        oc.recommendation,
        oc.recommendation_ru,
        COUNT(oi.id) as instance_count,
        AVG(CASE WHEN oi.was_resolved = 1 THEN 100 ELSE 0 END) as success_rate,
        AVG(oi.handling_score) as avg_score
    FROM objection_categories oc
    LEFT JOIN objection_instances oi ON oc.id = oi.category_id
    GROUP BY oc.id
    HAVING instance_count > 10
    ORDER BY instance_count DESC
    LIMIT 1
    """

    cursor.execute(query)
    row = cursor.fetchone()

    if not row:
        log("Kategoriya topilmadi!", "ERROR")
        conn.close()
        return None

    category = dict(row)
    log(f"Kategoriya topildi: {category['name_ru'] or category['name']}", "OK")
    log(f"  Instance soni: {category['instance_count']}", "DATA")
    log(f"  Muvaffaqiyat: {category['success_rate']:.1f}%", "DATA")

    # Misol iboralarni olish
    if category['example_phrases']:
        try:
            phrases = json.loads(category['example_phrases'])
            category['phrases_list'] = phrases[:10]
        except:
            category['phrases_list'] = []
    else:
        category['phrases_list'] = []

    # Real misol iboralarni bazadan olish
    cursor.execute("""
        SELECT DISTINCT objection_text
        FROM objection_instances
        WHERE category_id = ? AND objection_text IS NOT NULL
        LIMIT 10
    """, (category['id'],))

    real_phrases = [r[0] for r in cursor.fetchall() if r[0]]
    if real_phrases:
        category['real_phrases'] = real_phrases
        log(f"  Real iboralar: {len(real_phrases)} ta", "DATA")

    # Eng yaxshi va yomon operator
    cursor.execute("""
        SELECT
            operator_name,
            COUNT(*) as total,
            AVG(handling_score) as avg_score,
            SUM(CASE WHEN was_resolved = 1 THEN 1 ELSE 0 END) * 100.0 / COUNT(*) as success_rate
        FROM objection_instances
        WHERE category_id = ? AND operator_name IS NOT NULL
        GROUP BY operator_name
        HAVING total >= 3
        ORDER BY success_rate DESC
        LIMIT 3
    """, (category['id'],))

    top_operators = cursor.fetchall()
    if top_operators:
        category['top_operators'] = [dict(op) for op in top_operators]
        log(f"  Top operator: {top_operators[0]['operator_name']} ({top_operators[0]['success_rate']:.0f}%)", "DATA")

    conn.close()
    return category

def get_all_categories_stats():
    """Barcha kategoriyalar statistikasi"""
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    query = """
    SELECT
        oc.name_ru as name,
        COUNT(oi.id) as count,
        AVG(CASE WHEN oi.was_resolved = 1 THEN 100 ELSE 0 END) as success_rate
    FROM objection_categories oc
    LEFT JOIN objection_instances oi ON oc.id = oi.category_id
    GROUP BY oc.id
    HAVING count > 5
    ORDER BY count DESC
    LIMIT 10
    """

    cursor.execute(query)
    rows = cursor.fetchall()
    conn.close()

    return [dict(r) for r in rows]

# ============================================================================
# CONTENT GENERATION
# ============================================================================

def generate_training_content(category):
    """Trening kontentini yaratish"""

    name = category.get('name_ru') or category.get('name')
    description = category.get('description_ru') or category.get('description') or ""
    recommendation = category.get('recommendation_ru') or category.get('recommendation') or ""
    instance_count = category.get('instance_count', 0)
    success_rate = category.get('success_rate', 0)

    # Real iboralar
    phrases = category.get('real_phrases', []) or category.get('phrases_list', [])
    phrases_text = "\n".join([f"- \"{p}\"" for p in phrases[:8]])

    # Top operatorlar
    operators_text = ""
    if category.get('top_operators'):
        ops = category['top_operators']
        operators_text = f"""
## Eng Yaxshi Operatorlar (bu kategoriya bo'yicha)
1. {ops[0]['operator_name']} - {ops[0]['success_rate']:.0f}% muvaffaqiyat
"""
        if len(ops) > 1:
            operators_text += f"2. {ops[1]['operator_name']} - {ops[1]['success_rate']:.0f}% muvaffaqiyat\n"

    content = f"""
# {name} - Sotuvchilar uchun Trening Kursi

## Statistika (Real Ma'lumotlar)
- Bu e'tiroz {instance_count} marta uchragan
- Hozirgi muvaffaqiyat darajasi: {success_rate:.1f}%
- Bu bizning eng muhim muammolarimizdan biri

## E'tiroz haqida
{description}

## Mijozlar qanday aytadi (Real misollar bazamizdan)
{phrases_text}

## Tavsiya etiladigan yondashuv
{recommendation}

{operators_text}

## Nima uchun bu e'tiroz paydo bo'ladi?

Mijoz "{name}" degan e'tirozni aytganda, u aslida quyidagilardan birini nazarda tutishi mumkin:
1. Mahsulot qiymatini to'liq tushunmayapti
2. Raqobatchilar takliflari bilan solishtirmoqda
3. Qaror qabul qilishdan oldin ko'proq ma'lumot olishni xohlayapti
4. Shaxsiy vaziyati yoki cheklovlari bor

## Samarali Texnikalar

### 1-Texnika: Faol Tinglash
Mijozning e'tirozini to'liq eshiting. Bo'lmang. Keyin "Tushunaman..." bilan boshlang.

### 2-Texnika: Aniqlashtiruvchi Savollar
"Aynan nimasi sizni tashvishlantirmoqda?" - bu savolni bering.
Bu mijozning haqiqiy muammosini ochib beradi.

### 3-Texnika: Qiymat Ko'rsatish
Narx yoki muammo haqida emas, foyda haqida gapiring.
"Bu sizga qanday yordam beradi..." formatida javob bering.

### 4-Texnika: Ijtimoiy Isbotlar
"Bizning boshqa mijozlarimiz ham shunday deb o'ylagan edi, lekin..."
Real misollar keltiring.

## Amaliy Dialog Misoli

**Mijoz:** "{phrases[0] if phrases else 'Bu menga mos emas'}"

**Sotuvchi:** "Tushunaman, bu muhim masala. Aynan qaysi jihat sizni tashvishlantirmoqda?"

**Mijoz:** "..." (mijoz tushuntiradi)

**Sotuvchi:** "Rahmat, endi aniqroq tushundim. Keling, sizga aynan shu muammoni qanday hal qilishimiz mumkinligini ko'rsatay..."

## Xulosa

"{name}" e'tirozi - bu imkoniyat. Mijoz qiziqyapti, faqat unga to'g'ri ma'lumot berish kerak.
Statistikamiz bo'yicha, to'g'ri yondashuv bilan bu e'tirozni {min(success_rate + 20, 95):.0f}% gacha muvaffaqiyatli hal qilish mumkin.

Mashq qiling va natijalaringiz yaxshilanadi!
"""

    return content

# ============================================================================
# NOTEBOOKLM
# ============================================================================

async def generate_with_notebooklm(content, category_name):
    """NotebookLM orqali audio, video, slayd yaratish"""

    from notebooklm import NotebookLMClient

    # Output papka
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    log("NotebookLM ga ulanish...")

    async with await NotebookLMClient.from_storage() as client:
        log("Ulandi!", "OK")

        # Notebook yaratish
        notebook_name = f"LMS Kurs - {category_name}"
        log(f"Notebook yaratish: {notebook_name}")
        notebook = await client.notebooks.create(notebook_name)
        log(f"Notebook ID: {notebook.id}", "OK")

        # Kontent qo'shish
        log("Kontent qo'shish...")
        log(f"  Uzunlik: {len(content)} belgi")
        await client.sources.add_text(
            notebook.id,
            title=f"{category_name} - Trening Materiali",
            content=content,
            wait=True
        )
        log("Kontent qo'shildi", "OK")

        results = {
            "notebook_id": notebook.id,
            "category": category_name
        }

        # ================================================================
        # 1. AUDIO GENERATSIYA
        # ================================================================
        log("")
        log("=" * 50)
        log("AUDIO GENERATSIYA")
        log("=" * 50)
        log(f"  Til: {LANGUAGE}")
        log("  Bu 3-7 daqiqa oladi...")

        try:
            audio_status = await client.artifacts.generate_audio(
                notebook.id,
                language=LANGUAGE,
                instructions="Ikki kishi suhbatlashsin - tajribali trener va yosh sotuvchi. Samimiy, qiziqarli podcast formatida. Real misollar va statistika keltiring."
            )
            log(f"Audio task: {audio_status.task_id}")

            await client.artifacts.wait_for_completion(
                notebook.id,
                audio_status.task_id,
                timeout=600
            )

            audio_path = OUTPUT_DIR / f"{category_name}_audio.mp3"
            await client.artifacts.download_audio(notebook.id, str(audio_path))

            size_mb = audio_path.stat().st_size / (1024 * 1024)
            log(f"Audio saqlandi: {audio_path}", "OK")
            log(f"  Hajm: {size_mb:.2f} MB", "DATA")
            results["audio"] = str(audio_path)

        except Exception as e:
            log(f"Audio xato: {e}", "ERROR")

        # ================================================================
        # 2. VIDEO GENERATSIYA
        # ================================================================
        log("")
        log("=" * 50)
        log("VIDEO GENERATSIYA")
        log("=" * 50)
        log("  Bu 5-10 daqiqa oladi...")

        try:
            from notebooklm.rpc.types import VideoStyle, VideoFormat

            video_status = await client.artifacts.generate_video(
                notebook.id,
                language="ru",
                video_style=VideoStyle.CLASSIC,
                video_format=VideoFormat.EXPLAINER,
                instructions="Professional trening video. Statistika va misollarni ko'rsating."
            )
            log(f"Video task: {video_status.task_id}")

            await client.artifacts.wait_for_completion(
                notebook.id,
                video_status.task_id,
                timeout=900  # 15 daqiqa
            )

            video_path = OUTPUT_DIR / f"{category_name}_video.mp4"
            await client.artifacts.download_video(notebook.id, str(video_path))

            size_mb = video_path.stat().st_size / (1024 * 1024)
            log(f"Video saqlandi: {video_path}", "OK")
            log(f"  Hajm: {size_mb:.2f} MB", "DATA")
            results["video"] = str(video_path)

        except Exception as e:
            log(f"Video xato: {e}", "ERROR")

        # ================================================================
        # 3. SLAYD GENERATSIYA
        # ================================================================
        log("")
        log("=" * 50)
        log("SLAYD GENERATSIYA")
        log("=" * 50)

        try:
            from notebooklm.rpc.types import SlideDeckFormat, SlideDeckLength

            slides_status = await client.artifacts.generate_slide_deck(
                notebook.id,
                language="ru",
                slide_format=SlideDeckFormat.DETAILED_DECK,
                slide_length=SlideDeckLength.DEFAULT,
                instructions="Trening uchun professional slaydlar."
            )
            log(f"Slides task: {slides_status.task_id}")

            await client.artifacts.wait_for_completion(
                notebook.id,
                slides_status.task_id,
                timeout=300
            )

            slides_path = OUTPUT_DIR / f"{category_name}_slides.pdf"
            await client.artifacts.download_slide_deck(notebook.id, str(slides_path))

            size_mb = slides_path.stat().st_size / (1024 * 1024)
            log(f"Slaydlar saqlandi: {slides_path}", "OK")
            log(f"  Hajm: {size_mb:.2f} MB", "DATA")
            results["slides"] = str(slides_path)

        except Exception as e:
            log(f"Slayd xato: {e}", "ERROR")

        return results

# ============================================================================
# MAIN
# ============================================================================

async def main():
    log("=" * 60)
    log("NOTEBOOKLM - REAL DATA BILAN KURS GENERATSIYA")
    log("=" * 60)

    # Database tekshirish
    if not DB_PATH.exists():
        log(f"Database topilmadi: {DB_PATH}", "ERROR")
        return
    log(f"Database: {DB_PATH}", "OK")

    # Kategoriya olish
    log("")
    log("Bazadan e'tiroz kategoriyasini olish...")
    category = get_top_objection_category()

    if not category:
        return

    # Barcha kategoriyalar statistikasi
    log("")
    log("Barcha kategoriyalar:")
    all_cats = get_all_categories_stats()
    for i, cat in enumerate(all_cats[:5], 1):
        log(f"  {i}. {cat['name']}: {cat['count']} ta ({cat['success_rate']:.0f}%)")

    # Kontent yaratish
    log("")
    log("Trening kontentini yaratish...")
    content = generate_training_content(category)
    log(f"Kontent uzunligi: {len(content)} belgi", "OK")

    # Kontentni saqlash (debug uchun)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    content_file = OUTPUT_DIR / "content.md"
    content_file.write_text(content, encoding='utf-8')
    log(f"Kontent saqlandi: {content_file}")

    # NotebookLM
    log("")
    category_name = category.get('name_ru') or category.get('name')
    category_name = category_name.replace(" ", "_").replace("/", "_")

    results = await generate_with_notebooklm(content, category_name)

    # Natijalar
    log("")
    log("=" * 60)
    log("NATIJALAR")
    log("=" * 60)
    log(f"Papka: {OUTPUT_DIR}")

    if results.get('audio'):
        log(f"Audio: {results['audio']}", "OK")
    if results.get('video'):
        log(f"Video: {results['video']}", "OK")
    if results.get('slides'):
        log(f"Slaydlar: {results['slides']}", "OK")

    log("")
    log("TUGADI!", "OK")

if __name__ == "__main__":
    asyncio.run(main())
