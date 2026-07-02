#!/usr/bin/env python3
"""
NotebookLM Service - Real NotebookLM Integration via notebooklm-py

Bu service haqiqiy Google NotebookLM bilan ishlaydi.
2 ta tabiiy AI ovoz podcast yaratadi.

MUHIM:
- O'zbek tili QOLLAB-QUVVATLANMAYDI
- Norasmiy API - buzilishi mumkin
- Google account login kerak (bir marta)

O'rnatish:
    pip install "notebooklm-py[browser]"
    playwright install chromium
    notebooklm login  # Browser ochiladi

Author: AI Team
Created: 2026-02-05
"""

import os
import asyncio
import time
from pathlib import Path
from typing import Optional, Dict, Any, List
from dataclasses import dataclass
from datetime import datetime

# NotebookLM kutubxonasi
try:
    from notebooklm import NotebookLMClient
    NOTEBOOKLM_AVAILABLE = True
except ImportError:
    NOTEBOOKLM_AVAILABLE = False
    print("⚠️ notebooklm-py not installed. Run: pip install 'notebooklm-py[browser]'")


# Saqlash joyi
NOTEBOOKLM_OUTPUT_DIR = Path(__file__).parent.parent.parent / "uploads" / "notebooklm_courses"
NOTEBOOKLM_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# Qo'llab-quvvatlanadigan tillar (NotebookLM)
NOTEBOOKLM_LANGUAGES = {
    "ru": "ru-RU",   # Rus
    "en": "en-US",   # Ingliz
    "de": "de-DE",   # Nemis
    "fr": "fr-FR",   # Fransuz
    "es": "es-ES",   # Ispan
    "it": "it-IT",   # Italyan
    "pt": "pt-BR",   # Portugal
    "zh": "zh-CN",   # Xitoy
    "ja": "ja-JP",   # Yapon
    "ko": "ko-KR",   # Koreys
    "tr": "tr-TR",   # Turk
    "ar": "ar-SA",   # Arab
    "hi": "hi-IN",   # Hind
    # O'zbek tili YO'Q!
}

# Audio formatlari
AUDIO_FORMATS = {
    "deep-dive": "Chuqur tahlil (10-15 min)",
    "brief": "Qisqa xulosa (3-5 min)",
    "critique": "Tanqidiy tahlil",
    "debate": "Munozara format"
}


@dataclass
class NotebookLMCourse:
    """NotebookLM dan yaratilgan kurs"""
    id: str
    notebook_id: str
    title: str
    language: str
    audio_format: str
    audio_path: Optional[str] = None
    slides_path: Optional[str] = None
    created_at: str = ""


class NotebookLMService:
    """
    Haqiqiy NotebookLM bilan ishlash service.

    Foydalanish:
        service = NotebookLMService()
        course = await service.generate_podcast(
            title="Narx e'tirozi",
            content="...",
            language="ru",
            audio_format="deep-dive"
        )
    """

    def __init__(self):
        self.client = None
        self._initialized = False
        self._last_used: float = 0.0  # timestamp of last use

    async def initialize(self) -> bool:
        """
        NotebookLM clientni ishga tushirish.
        Avval 'notebooklm login' qilgan bo'lishingiz kerak.
        """
        if not NOTEBOOKLM_AVAILABLE:
            print("❌ notebooklm-py kutubxonasi o'rnatilmagan")
            return False

        try:
            self.client = await NotebookLMClient.from_storage()
            self._initialized = True
            self._last_used = time.time()
            print("✅ NotebookLM client initialized")
            return True
        except Exception as e:
            print(f"❌ NotebookLM initialization failed: {e}")
            print("   'notebooklm login' buyrug'ini ishga tushiring")
            return False

    def is_available(self) -> bool:
        """NotebookLM ishga tayyor yoki yo'qligini tekshirish"""
        return NOTEBOOKLM_AVAILABLE and self._initialized and self.client is not None

    def _is_session_expired(self) -> bool:
        """Check if session is older than 1 hour and needs refresh."""
        if self._last_used == 0.0:
            return False
        return (time.time() - self._last_used) > 3600

    async def _ensure_fresh_session(self) -> bool:
        """Reinitialize client if session has expired (>1 hour since last use)."""
        if self._is_session_expired():
            print("[NotebookLM] Session expired (>1h), reinitializing...")
            try:
                await self.close()
            except Exception:
                pass
            return await self.initialize()
        return True

    def is_language_supported(self, language: str) -> bool:
        """Til qo'llab-quvvatlanadimi?"""
        return language in NOTEBOOKLM_LANGUAGES

    def get_supported_languages(self) -> Dict[str, str]:
        """Qo'llab-quvvatlanadigan tillar ro'yxati"""
        return NOTEBOOKLM_LANGUAGES.copy()

    async def generate_podcast(
        self,
        title: str,
        content: str,
        language: str = "ru",
        audio_format: str = "deep-dive",
        instructions: Optional[str] = None
    ) -> Optional[NotebookLMCourse]:
        """
        NotebookLM orqali podcast yaratish.

        Args:
            title: Kurs nomi
            content: Kurs kontenti (e'tiroz ma'lumotlari, tavsiyalar va h.k.)
            language: Til kodi (ru, en, de, fr, ...)
            audio_format: deep-dive, brief, critique, debate
            instructions: Qo'shimcha ko'rsatmalar

        Returns:
            NotebookLMCourse yoki None (xato bo'lsa)
        """
        if not self.is_available():
            print("❌ NotebookLM not available. Run initialize() first.")
            return None

        # Refresh session if expired (Bug #8)
        if not await self._ensure_fresh_session():
            print("❌ NotebookLM session refresh failed")
            return None

        if not self.is_language_supported(language):
            print(f"❌ Til qo'llab-quvvatlanmaydi: {language}")
            print(f"   Mavjud tillar: {list(NOTEBOOKLM_LANGUAGES.keys())}")
            return None

        if audio_format not in AUDIO_FORMATS:
            print(f"❌ Noto'g'ri audio format: {audio_format}")
            print(f"   Mavjud formatlar: {list(AUDIO_FORMATS.keys())}")
            return None

        # Course ID yaratish
        course_id = f"nlm_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        output_dir = NOTEBOOKLM_OUTPUT_DIR / course_id
        output_dir.mkdir(parents=True, exist_ok=True)

        self._last_used = time.time()

        try:
            print(f"📝 NotebookLM notebook yaratilmoqda: {title}")

            # 1. Notebook yaratish
            notebook = await self.client.notebooks.create(title)
            notebook_id = notebook.id
            print(f"   ✅ Notebook yaratildi: {notebook_id}")

            # 2. Kontent qo'shish
            print(f"   📄 Kontent qo'shilmoqda...")
            await self.client.sources.add_text(
                notebook_id,
                "Training Content",  # Bug #7 fix: title was missing, content went to title position
                content,
                wait=True  # Qayta ishlash tugashini kutish
            )
            print(f"   ✅ Kontent qo'shildi")

            # 3. Audio yaratish
            print(f"   🎙️ Audio yaratilmoqda ({audio_format}, {language})...")
            lang_code = NOTEBOOKLM_LANGUAGES[language]

            generate_params = {
                "audio_format": audio_format,  # Bug #6 fix: was "format", library expects "audio_format"
                "language": lang_code
            }
            if instructions:
                generate_params["instructions"] = instructions

            status = await self.client.artifacts.generate_audio(
                notebook_id,
                **generate_params
            )

            # Tugashini kutish
            await self.client.artifacts.wait_for_completion(
                notebook_id,
                status.task_id
            )
            print(f"   ✅ Audio tayyor")

            # 4. Audio yuklash
            audio_path = output_dir / "podcast.mp3"
            print(f"   ⬇️ Audio yuklanmoqda...")
            await self.client.artifacts.download_audio(
                notebook_id,
                str(audio_path)
            )
            print(f"   ✅ Audio saqlandi: {audio_path}")

            # 5. Slaydlar yaratish (optional)
            # Bug #10: generate_slides / download_slides methods don't exist in notebooklm-py library.
            # Keeping the block in try/except so it fails gracefully.
            slides_path = None
            try:
                print(f"   📊 Slaydlar yaratilmoqda...")
                print(f"   ⚠️ Note: generate_slides/download_slides are not available in notebooklm-py library")
                await self.client.artifacts.generate_slides(notebook_id)
                slides_file = output_dir / "slides.pdf"
                await self.client.artifacts.download_slides(
                    notebook_id,
                    str(slides_file)
                )
                slides_path = str(slides_file)
                print(f"   ✅ Slaydlar saqlandi: {slides_path}")
            except AttributeError:
                print(f"   ⚠️ Slaydlar: generate_slides/download_slides not supported by notebooklm-py library")
            except Exception as e:
                print(f"   ⚠️ Slaydlar yaratilmadi: {e}")

            # Natija
            course = NotebookLMCourse(
                id=course_id,
                notebook_id=notebook_id,
                title=title,
                language=language,
                audio_format=audio_format,
                audio_path=str(audio_path),
                slides_path=slides_path,
                created_at=datetime.now().isoformat()
            )

            print(f"\n✅ NotebookLM podcast tayyor: {course_id}")
            return course

        except Exception as e:
            print(f"❌ NotebookLM error: {e}")
            import traceback
            traceback.print_exc()
            return None

    async def generate_from_objection(
        self,
        objection_name: str,
        objection_description: str,
        example_phrases: List[str],
        recommendation: str,
        language: str = "ru",
        audio_format: str = "deep-dive"
    ) -> Optional[NotebookLMCourse]:
        """
        E'tiroz ma'lumotlaridan podcast yaratish.

        Bu method e'tiroz datani to'g'ri formatda tayyorlab,
        NotebookLM ga yuboradi.
        """
        # E'tiroz uchun kontent tayyorlash
        content = f"""# {objection_name}

## Tavsif
{objection_description}

## Mijozlar qanday aytadi (misol iboralar):
{chr(10).join(f'- "{phrase}"' for phrase in example_phrases)}

## Tavsiya etiladigan yondashuv:
{recommendation}

## Maqsad:
Ushbu e'tiroz bilan ishlashni o'rgatadigan podcast yarating.
Podcast 2 kishi o'rtasidagi suhbat bo'lsin:
- Tajribali trener
- Sotuvchi (o'rganuvchi)

Qamrab olinishi kerak:
1. E'tiroz nima uchun paydo bo'ladi
2. Mijoz psixologiyasi
3. Samarali javob berish texnikalari
4. Amaliy misollar
"""

        return await self.generate_podcast(
            title=f"Kurs: {objection_name}",
            content=content,
            language=language,
            audio_format=audio_format,
            instructions="Samimiy, amaliy va qiziqarli podcast yarating. Real misollar keltiring."
        )

    async def close(self):
        """Client ni yopish"""
        if self.client:
            await self.client.__aexit__(None, None, None)
            self.client = None
            self._initialized = False


# Singleton
_service: Optional[NotebookLMService] = None


async def get_notebooklm_service() -> NotebookLMService:
    """NotebookLM service olish (with session expiry check)"""
    global _service
    if _service is None:
        _service = NotebookLMService()
        await _service.initialize()
    elif _service._is_session_expired():
        # Bug #8 fix: reinitialize if session expired (>1 hour)
        print("[NotebookLM] Singleton session expired, reinitializing...")
        try:
            await _service.close()
        except Exception:
            pass
        _service = NotebookLMService()
        await _service.initialize()
    return _service


# ============================================================================
# CLI Test
# ============================================================================

async def test_notebooklm():
    """NotebookLM test"""
    print("=" * 60)
    print("NOTEBOOKLM TEST")
    print("=" * 60)

    if not NOTEBOOKLM_AVAILABLE:
        print("\n❌ notebooklm-py o'rnatilmagan!")
        print("\nO'rnatish:")
        print("  pip install 'notebooklm-py[browser]'")
        print("  playwright install chromium")
        print("  notebooklm login")
        return

    service = NotebookLMService()

    print("\n1. Initializing...")
    success = await service.initialize()

    if not success:
        print("\n❌ NotebookLM initialize bo'lmadi")
        print("\nAvval login qiling:")
        print("  notebooklm login")
        return

    print("\n2. Qo'llab-quvvatlanadigan tillar:")
    for code, name in NOTEBOOKLM_LANGUAGES.items():
        print(f"   {code}: {name}")

    print("\n3. Test podcast yaratish (Rus tilida)...")
    course = await service.generate_from_objection(
        objection_name="Narx e'tirozi",
        objection_description="Mijoz mahsulot narxini yuqori deb hisoblaydi",
        example_phrases=["Bu juda qimmat", "Chegirma bormi?", "Boshqalarda arzonroq"],
        recommendation="Qiymatni ko'rsating, ROI haqida gapiring",
        language="ru",
        audio_format="brief"
    )

    if course:
        print(f"\n✅ TEST PASSED!")
        print(f"   Audio: {course.audio_path}")
    else:
        print(f"\n❌ TEST FAILED")

    await service.close()


if __name__ == "__main__":
    asyncio.run(test_notebooklm())
