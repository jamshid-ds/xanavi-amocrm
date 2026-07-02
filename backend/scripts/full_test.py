#!/usr/bin/env python3
"""
Full test - Real objection dan kurs yaratish
"""

import asyncio
import json
import os
import sys
from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from backend.services.course_generator import (
    CourseGeneratorService,
    ObjectionData,
    CourseType
)

async def main():
    print("=" * 70)
    print("REAL TEST - E'TIROZDAN KURS YARATISH")
    print("=" * 70)

    # Real objection from database (ID: 35 - Narx va To'lov)
    objection = ObjectionData(
        id=35,
        name="Narx va To'lov",
        name_uz="Narx va To'lov",
        name_ru="Цена и Оплата",
        name_en="Price and Payment",
        description="Kurs narxining qimmatligi, to'lov usullari (bo'lib to'lash, chegirmalar), moliyaviy qiyinchiliklar yoki to'lov muddatlari bilan bog'liq e'tirozlar.",
        example_phrases=[
            "Bu juda qimmat",
            "Byudjetim yetmaydi",
            "Bo'lib to'lash bormi?",
            "Chegirma qilasizmi?",
            "Boshqa joyda arzonroq"
        ],
        recommendation="Qiymatni tushuntiring, ROI ko'rsating, bo'lib to'lash variantlari taklif qiling",
        total_count=130,
        avg_score=62.5,
        success_rate=48.0
    )

    print(f"\n📋 E'TIROZ MA'LUMOTLARI:")
    print(f"   ID: {objection.id}")
    print(f"   Nomi: {objection.name_uz}")
    print(f"   Statistika: {objection.total_count} marta, {objection.success_rate}% muvaffaqiyat")
    print(f"   Misollar: {objection.example_phrases}")

    # Initialize service
    service = CourseGeneratorService()

    print(f"\n⚙️ SERVICE STATUS:")
    print(f"   Gemini: {'✅ OK' if service.client else '❌ NOT CONFIGURED'}")
    print(f"   Azure TTS: {'✅ OK' if service.speech_key else '❌ NOT CONFIGURED'}")

    # Generate course
    print(f"\n🚀 KURS YARATISH BOSHLANDI...")
    print(f"   Til: O'zbek (uz)")
    print(f"   Format: Dialog (podcast)")
    print(f"   Uzunlik: Short (3 daqiqa)")
    print(f"   Audio: Ha")
    print(f"\n   ⏳ Kutilmoqda (30-90 soniya)...")

    try:
        course = await service.generate_course(
            objection=objection,
            language="uz",
            course_type=CourseType.DIALOG,
            length="short",
            generate_audio=True  # Audio ham yaratamiz
        )

        print(f"\n" + "=" * 70)
        print("✅ KURS MUVAFFAQIYATLI YARATILDI!")
        print("=" * 70)

        print(f"\n📦 KURS METADATA:")
        print(f"   ID: {course.id}")
        print(f"   Sarlavha: {course.title}")
        print(f"   Tavsif: {course.description}")
        print(f"   Davomiyligi: {course.duration_minutes} daqiqa")

        print(f"\n📝 SCRIPT ({len(course.script)} belgi):")
        print("-" * 50)
        # Show first 1500 chars
        print(course.script[:1500])
        if len(course.script) > 1500:
            print(f"\n... [yana {len(course.script) - 1500} belgi]")
        print("-" * 50)

        print(f"\n📊 SLAYDLAR ({len(course.slides)} ta):")
        for i, slide in enumerate(course.slides, 1):
            print(f"\n   SLAYD {i}: {slide.title}")
            print(f"   Kontent: {slide.content[:100]}..." if len(slide.content) > 100 else f"   Kontent: {slide.content}")
            print(f"   Bullet points: {len(slide.bullets)} ta")
            for b in slide.bullets[:3]:
                print(f"      • {b}")

        print(f"\n🎭 PRAKTIKA SSENARIYLARI ({len(course.practice_scenarios)} ta):")
        for i, scenario in enumerate(course.practice_scenarios, 1):
            print(f"\n   SSENARIY {i}: {scenario.title}")
            print(f"   Mijoz: {scenario.client_persona}")
            print(f"   Ochilish: {scenario.client_opening[:100]}...")
            print(f"   Tips: {len(scenario.tips)} ta")

        print(f"\n🎵 AUDIO:")
        if course.audio_path and os.path.exists(course.audio_path):
            size = os.path.getsize(course.audio_path)
            print(f"   ✅ Yaratildi: {course.audio_path}")
            print(f"   Hajmi: {size / 1024:.1f} KB")
            print(f"   URL: {course.audio_url}")
        else:
            print(f"   ❌ Audio yaratilmadi yoki topilmadi")

        print(f"\n📁 SAQLANGAN FAYLLAR:")
        course_dir = f"/Users/jamshid/Desktop/xanavi/amocrm/uploads/courses/{course.id}"
        print(f"   Papka: {course_dir}")
        if os.path.exists(course_dir):
            for f in os.listdir(course_dir):
                fpath = os.path.join(course_dir, f)
                size = os.path.getsize(fpath)
                print(f"   - {f} ({size/1024:.1f} KB)")

        print(f"\n" + "=" * 70)
        print("TEST YAKUNLANDI")
        print("=" * 70)

        return course

    except Exception as e:
        print(f"\n❌ XATO: {e}")
        import traceback
        traceback.print_exc()
        return None

if __name__ == "__main__":
    asyncio.run(main())
