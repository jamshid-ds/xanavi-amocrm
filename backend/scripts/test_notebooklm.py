#!/usr/bin/env python3
"""
NotebookLM Test Script
Real NotebookLM dan audio podcast generatsiya qilish

Ishlatish:
    cd backend
    source ../venv/bin/activate
    python scripts/test_notebooklm.py
"""

import asyncio
import os
import sys
from datetime import datetime

# Loglar uchun
def log(msg, level="INFO"):
    timestamp = datetime.now().strftime("%H:%M:%S")
    print(f"[{timestamp}] [{level}] {msg}")

async def main():
    log("=" * 60)
    log("NOTEBOOKLM TEST SCRIPT")
    log("=" * 60)

    # Import
    log("Kutubxonani yuklash...")
    try:
        from notebooklm import NotebookLMClient
        log("notebooklm-py yuklandi", "OK")
    except ImportError as e:
        log(f"notebooklm-py topilmadi: {e}", "ERROR")
        log("O'rnatish: pip install 'notebooklm-py[browser]'")
        return

    # Storage state tekshirish
    storage_path = os.path.expanduser("~/.notebooklm/storage_state.json")
    if not os.path.exists(storage_path):
        log(f"Login qilinmagan: {storage_path} topilmadi", "ERROR")
        log("Avval: notebooklm login")
        return
    log(f"Storage state topildi: {storage_path}", "OK")

    # Ulanish
    log("")
    log("NotebookLM ga ulanish...")
    try:
        async with await NotebookLMClient.from_storage() as client:
            log("Ulandi!", "OK")

            # Mavjud notebooklar
            log("")
            log("Mavjud notebooklar:")
            notebooks = await client.notebooks.list()
            for i, nb in enumerate(notebooks[:5]):
                log(f"  {i+1}. {nb.title or '(nomsiz)'} - {nb.id}")

            # Yangi notebook
            log("")
            log("Yangi notebook yaratish...")
            notebook = await client.notebooks.create("LMS Test - Narx E'tirozi")
            log(f"Notebook yaratildi: {notebook.id}", "OK")

            # Kontent
            content = """
# Narx E'tirozi bilan Ishlash - Sotuvchilar uchun Trening

## Kirish
Bugun biz eng ko'p uchraydigan e'tiroz - "Bu juda qimmat" bilan ishlashni o'rganamiz. Bu e'tiroz barcha e'tirozlarning 35 foizini tashkil qiladi.

## Mijoz Psixologiyasi
Mijoz "qimmat" deganda nima demokchi?
1. U mahsulot qiymatini to'liq ko'rmayapti
2. Raqobatchilar bilan solishtirmoqda
3. Byudjeti cheklangan
4. Qaror qabul qilishdan qo'rqmoqda

## 4 ta Samarali Texnika

### Texnika 1: Qiymatga Fokus
Narxdan emas, foydadan gapiring.
Misol: "Bu mahsulot sizga har oyda 2 million so'm tejaydi. Yiliga 24 million."

### Texnika 2: ROI Hisoblash
Investitsiya qaytimini ko'rsating.
Misol: "6 oyda o'zini oqlaydi, keyin faqat foyda olasiz."

### Texnika 3: Raqobatchilardan Farq
Noyob afzalliklarni ta'kidlang.
Misol: "Boshqalarda yo'q - 24/7 support, 2 yil garantiya, bepul o'rnatish."

### Texnika 4: Moslashuvchan To'lov
Rassrochka taklif qiling.
Misol: "12 oyga bo'lib to'lashingiz mumkin, oyiga atigi 500 ming so'm."

## Amaliy Dialog

Mijoz: "Bu juda qimmat, boshqa joyda arzonroq ko'rdim."

Sotuvchi: "Tushunaman, narx muhim masala. Lekin keling, bir narsani ko'rib chiqaylik. Siz bu mahsulotdan nima kutasiz?"

Mijoz: "Ishimni tezlashtirsin, vaqt tejab bersin."

Sotuvchi: "Ajoyib! Bizning mijozlarimiz o'rtacha kuniga 3 soat tejashadi. Oyiga 60 soat. Sizning soatingiz qancha turadi? 100 ming desak - oyiga 6 million tejaysiz. Mahsulot narxi esa 5 million. Birinchi oyda o'zini oqlaydi. Mantiqiymi?"

## Xulosa
Narx e'tirozi - bu imkoniyat. Mijoz qiziqyapti, faqat ishontirish kerak.
            """

            log("")
            log("Kontent qo'shish...")
            log(f"  Kontent uzunligi: {len(content)} belgi")
            source = await client.sources.add_text(
                notebook.id,
                title="Narx E'tirozi Trening Materiali",
                content=content,
                wait=True
            )
            log(f"Kontent qo'shildi: {source.id}", "OK")

            # Audio generatsiya
            log("")
            log("=" * 40)
            log("AUDIO GENERATSIYA BOSHLANMOQDA")
            log("=" * 40)
            log("  Til: Rus (ru-RU)")
            log("  Format: Deep-dive podcast")
            log("  Bu 3-7 daqiqa olishi mumkin...")
            log("")

            status = await client.artifacts.generate_audio(
                notebook.id,
                language="ru-RU",
                instructions="Ikki kishi - tajribali trener va yosh sotuvchi suhbatlashsin. Samimiy, qiziqarli, real misollar bilan podcast qiling."
            )

            log(f"Task boshlandi: {status.task_id}")
            log("Kutilmoqda...")

            # Uzoqroq timeout
            try:
                await client.artifacts.wait_for_completion(
                    notebook.id,
                    status.task_id,
                    timeout=600  # 10 daqiqa
                )
                log("Audio generatsiya tugadi!", "OK")
            except TimeoutError:
                log("Timeout - lekin audio tayyor bo'lgan bo'lishi mumkin", "WARN")

            # Yuklash
            log("")
            log("Audio yuklab olish...")
            output_path = os.path.expanduser("~/Downloads/NotebookLM_Real_Podcast.mp3")

            try:
                await client.artifacts.download_audio(notebook.id, output_path)

                if os.path.exists(output_path):
                    size_mb = os.path.getsize(output_path) / (1024 * 1024)
                    log(f"Audio saqlandi: {output_path}", "OK")
                    log(f"Hajm: {size_mb:.2f} MB")
                else:
                    log("Fayl saqlanmadi", "ERROR")
            except Exception as e:
                log(f"Yuklashda xato: {e}", "ERROR")

            log("")
            log("=" * 60)
            log("TUGADI")
            log("=" * 60)

    except Exception as e:
        log(f"Xato: {e}", "ERROR")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(main())
