#!/usr/bin/env python3
"""
Test script for Course Generator API

Usage:
    cd /Users/jamshid/Desktop/xanavi/amocrm
    PYTHONPATH=. python backend/scripts/test_course_generator.py
"""

import asyncio
import os
import sys
from dotenv import load_dotenv

# Load env
load_dotenv()

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from backend.services.course_generator import (
    CourseGeneratorService,
    ObjectionData,
    CourseType,
    SUPPORTED_LANGUAGES,
    COURSE_LENGTHS
)


async def test_course_generation():
    """Test full course generation workflow"""

    print("=" * 60)
    print("COURSE GENERATOR TEST")
    print("=" * 60)

    # Initialize service
    service = CourseGeneratorService()

    print(f"\n1. Service initialized:")
    print(f"   Gemini: {'OK' if service.client else 'NOT CONFIGURED'}")
    print(f"   Azure TTS: {'OK' if service.speech_key else 'NOT CONFIGURED'}")
    print(f"   Supported languages: {list(SUPPORTED_LANGUAGES.keys())}")
    print(f"   Course lengths: {list(COURSE_LENGTHS.keys())}")

    # Create test objection data
    objection = ObjectionData(
        id=1,
        name="Narx e'tirozi",
        name_uz="Bu juda qimmat",
        name_ru="Это слишком дорого",
        name_en="It's too expensive",
        description="Mijoz mahsulot yoki xizmat narxiga e'tiroz bildiradi",
        example_phrases=[
            "Bu juda qimmat",
            "Boshqalarda arzonroq",
            "Chegirma bormi?",
            "Byudjetimga sig'mayapti"
        ],
        recommendation="Qiymatni ko'rsating, narxni emas. ROI va uzoq muddatli foyda haqida gapiring.",
        total_count=150,
        avg_score=65.5,
        success_rate=45.2
    )

    print(f"\n2. Test objection data:")
    print(f"   Name: {objection.name}")
    print(f"   Examples: {len(objection.example_phrases)} phrases")
    print(f"   Stats: {objection.total_count} occurrences, {objection.success_rate}% success rate")

    # Test course generation (SHORT to be quick)
    print(f"\n3. Generating SHORT course in Russian (dialog format)...")
    print("   This may take 30-60 seconds...")

    try:
        course = await service.generate_course(
            objection=objection,
            language="ru",
            course_type=CourseType.DIALOG,
            length="short",
            generate_audio=False  # Skip audio for quick test
        )

        print(f"\n4. Course generated successfully!")
        print(f"   ID: {course.id}")
        print(f"   Title: {course.title}")
        print(f"   Description: {course.description}")
        print(f"   Duration: {course.duration_minutes} min")
        print(f"   Script length: {len(course.script)} chars")
        print(f"   Slides: {len(course.slides)}")
        print(f"   Practice scenarios: {len(course.practice_scenarios)}")

        # Show first slide
        if course.slides:
            print(f"\n5. First slide preview:")
            slide = course.slides[0]
            print(f"   Title: {slide.title}")
            print(f"   Content: {slide.content[:100]}...")
            print(f"   Bullets: {len(slide.bullets)}")

        # Show first scenario
        if course.practice_scenarios:
            print(f"\n6. First practice scenario:")
            scenario = course.practice_scenarios[0]
            print(f"   Title: {scenario.title}")
            print(f"   Client opening: {scenario.client_opening[:100]}...")

        # Show script preview
        print(f"\n7. Script preview (first 500 chars):")
        print("-" * 40)
        print(course.script[:500])
        print("-" * 40)

        print(f"\n✅ TEST PASSED!")

        return course

    except Exception as e:
        print(f"\n❌ TEST FAILED: {e}")
        import traceback
        traceback.print_exc()
        return None


async def test_audio_generation():
    """Test audio generation (requires Azure TTS)"""

    print("\n" + "=" * 60)
    print("AUDIO GENERATION TEST")
    print("=" * 60)

    service = CourseGeneratorService()

    if not service.speech_key:
        print("⚠️ Azure TTS not configured, skipping audio test")
        return

    # Simple test
    objection = ObjectionData(
        id=99,
        name="Test",
        name_uz="Test e'tiroz",
        name_ru="Тестовое возражение",
        description="Test"
    )

    print("\nGenerating SHORT course with audio...")

    try:
        course = await service.generate_course(
            objection=objection,
            language="uz",  # Test Uzbek TTS
            course_type=CourseType.LECTURE,
            length="short",
            generate_audio=True
        )

        if course.audio_path:
            print(f"✅ Audio generated: {course.audio_path}")
            import os
            if os.path.exists(course.audio_path):
                size = os.path.getsize(course.audio_path)
                print(f"   File size: {size / 1024:.1f} KB")
        else:
            print("⚠️ Audio not generated")

    except Exception as e:
        print(f"❌ Audio test failed: {e}")


if __name__ == "__main__":
    print("\nStarting Course Generator tests...\n")

    # Run main test
    asyncio.run(test_course_generation())

    # Optionally run audio test
    # asyncio.run(test_audio_generation())

    print("\nTests completed.")
