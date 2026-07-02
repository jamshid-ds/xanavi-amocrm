#!/usr/bin/env python3
"""
Course Generator Service - NotebookLM Alternative

Generates training courses from objection data:
1. Uses Gemini to generate course script (dialog/lecture format)
2. Uses Azure TTS to synthesize audio (supports uz-UZ, ru-RU)
3. Generates slides content (HTML/JSON format)
4. Creates practice scenarios for chat simulation

Author: AI Team
Created: 2026-02-05
"""

import os
import json
import asyncio
import hashlib
import tempfile
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple
from dataclasses import dataclass, asdict
from enum import Enum

from google.genai import types as genai_types
from backend.gemini_client import get_gemini_client

# Azure Speech SDK
try:
    import azure.cognitiveservices.speech as speechsdk
    AZURE_TTS_AVAILABLE = True
except ImportError:
    AZURE_TTS_AVAILABLE = False
    print("Warning: Azure Speech SDK not available - TTS will not work")

# Gemini model name
GEMINI_MODEL = "gemini-2.5-flash"


# ============================================================================
# Configuration
# ============================================================================

COURSES_DIR = Path(__file__).parent.parent.parent / "uploads" / "courses"
COURSES_DIR.mkdir(parents=True, exist_ok=True)

# Course length options (in approximate words for script)
COURSE_LENGTHS = {
    "short": {"words": 500, "duration_min": 3, "slides": 5},
    "medium": {"words": 1200, "duration_min": 8, "slides": 10},
    "long": {"words": 2500, "duration_min": 15, "slides": 15}
}

# Supported languages
SUPPORTED_LANGUAGES = {
    "uz": {"tts_code": "uz-UZ", "voice": "uz-UZ-MadinaNeural", "name": "O'zbek"},
    "ru": {"tts_code": "ru-RU", "voice": "ru-RU-SvetlanaNeural", "name": "Русский"},
    "en": {"tts_code": "en-US", "voice": "en-US-JennyNeural", "name": "English"}
}


# ============================================================================
# Data Classes
# ============================================================================

class CourseType(str, Enum):
    LECTURE = "lecture"      # One speaker explaining
    DIALOG = "dialog"        # Two speakers discussing (podcast style)
    SCENARIO = "scenario"    # Practice roleplay scenarios


@dataclass
class CourseSlide:
    """Single slide in the course"""
    order: int
    title: str
    content: str           # Main text content
    bullets: List[str]     # Bullet points
    speaker_notes: str     # What to say for this slide
    image_prompt: Optional[str] = None  # For AI image generation


@dataclass
class PracticeScenario:
    """Single practice scenario for chat simulation"""
    id: str
    title: str
    description: str
    client_persona: str           # Who the client is
    client_opening: str           # First message from client
    objection_triggers: List[str] # Phrases that trigger objection
    ideal_responses: List[str]    # Good response examples
    tips: List[str]               # Tips for handling


@dataclass
class CourseContent:
    """Complete generated course content"""
    id: str
    objection_category_id: int
    objection_name: str

    # Metadata
    title: str
    description: str
    language: str
    course_type: CourseType
    length: str  # short, medium, long
    duration_minutes: int

    # Content
    script: str                      # Full text script
    slides: List[CourseSlide]        # Slide content
    practice_scenarios: List[PracticeScenario]

    # Generated files
    audio_path: Optional[str] = None
    audio_url: Optional[str] = None

    # Owner user for isolation
    user_id: Optional[int] = None

    # Timestamps
    created_at: str = ""
    generated_by: str = "gemini-2.5-flash"

    def to_dict(self) -> Dict[str, Any]:
        return {
            **asdict(self),
            "slides": [asdict(s) for s in self.slides],
            "practice_scenarios": [asdict(p) for p in self.practice_scenarios],
            "course_type": self.course_type.value
        }


@dataclass
class ObjectionData:
    """Input data for course generation"""
    id: int
    name: str
    name_uz: Optional[str] = None
    name_ru: Optional[str] = None
    name_en: Optional[str] = None
    description: Optional[str] = None
    description_uz: Optional[str] = None
    description_ru: Optional[str] = None
    description_en: Optional[str] = None
    example_phrases: Optional[List[str]] = None
    recommendation: Optional[str] = None
    recommendation_uz: Optional[str] = None
    recommendation_ru: Optional[str] = None
    recommendation_en: Optional[str] = None

    # Statistics (optional, for context)
    total_count: Optional[int] = None
    avg_score: Optional[float] = None
    success_rate: Optional[float] = None


# ============================================================================
# Course Generator Service
# ============================================================================

class CourseGeneratorService:
    """
    Service for generating training courses from objection data.

    Usage:
        service = CourseGeneratorService()
        course = await service.generate_course(
            objection=objection_data,
            language="uz",
            course_type=CourseType.DIALOG,
            length="medium"
        )
    """

    def __init__(self):
        # Initialize Gemini client (Vertex AI or Gemini API)
        try:
            self.client = get_gemini_client()
            self.model_name = GEMINI_MODEL
            print(f"Course Generator initialized with {self.model_name}")
        except Exception as e:
            self.client = None
            self.model_name = None
            print(f"Warning: Gemini client not available: {e}")

        # Azure TTS config
        self.speech_key = os.getenv("AZURE_SPEECH_KEY")
        self.speech_region = os.getenv("AZURE_SPEECH_REGION")

    # ========================================================================
    # Main Generation Methods
    # ========================================================================

    async def generate_course(
        self,
        objection: ObjectionData,
        language: str = "ru",
        course_type: CourseType = CourseType.DIALOG,
        length: str = "medium",
        generate_audio: bool = True,
        user_id: Optional[int] = None
    ) -> CourseContent:
        """
        Generate a complete course for an objection.

        Args:
            objection: Objection data (name, description, examples)
            language: Target language (uz, ru, en)
            course_type: Type of course content
            length: Course length (short, medium, long)
            generate_audio: Whether to generate TTS audio

        Returns:
            CourseContent with all generated materials
        """
        if not self.client:
            raise ValueError("Gemini API not configured")

        if language not in SUPPORTED_LANGUAGES:
            raise ValueError(f"Unsupported language: {language}")

        if length not in COURSE_LENGTHS:
            raise ValueError(f"Invalid length: {length}")

        # Generate unique course ID
        course_id = self._generate_course_id(objection.id, language, course_type.value)

        # Get localized objection name
        objection_name = self._get_localized_name(objection, language)

        print(f"Generating {course_type.value} course for '{objection_name}' in {language}...")

        # Step 1: Generate course script
        script, title, description = await self._generate_script(
            objection, language, course_type, length
        )

        # Step 2: Generate slides
        slides = await self._generate_slides(
            objection, script, language, length
        )

        # Step 3: Generate practice scenarios
        scenarios = await self._generate_practice_scenarios(
            objection, language
        )

        # Step 4: Generate audio (optional)
        audio_path = None
        audio_url = None
        if generate_audio and AZURE_TTS_AVAILABLE:
            audio_path = await self._generate_audio(
                script, language, course_id
            )
            if audio_path:
                audio_url = f"/api/lms/courses/{course_id}/audio"

        # Create course content
        course = CourseContent(
            id=course_id,
            objection_category_id=objection.id,
            objection_name=objection_name,
            user_id=user_id,
            title=title,
            description=description,
            language=language,
            course_type=course_type,
            length=length,
            duration_minutes=COURSE_LENGTHS[length]["duration_min"],
            script=script,
            slides=slides,
            practice_scenarios=scenarios,
            audio_path=audio_path,
            audio_url=audio_url,
            created_at=datetime.now().isoformat()
        )

        # Save course metadata
        await self._save_course_metadata(course)

        return course

    # ========================================================================
    # Script Generation
    # ========================================================================

    async def _generate_script(
        self,
        objection: ObjectionData,
        language: str,
        course_type: CourseType,
        length: str
    ) -> Tuple[str, str, str]:
        """Generate course script using Gemini"""

        word_count = COURSE_LENGTHS[length]["words"]
        lang_name = SUPPORTED_LANGUAGES[language]["name"]

        # Build context from objection data
        context = self._build_objection_context(objection, language)

        if course_type == CourseType.DIALOG:
            prompt = self._get_dialog_prompt(context, lang_name, word_count)
        elif course_type == CourseType.LECTURE:
            prompt = self._get_lecture_prompt(context, lang_name, word_count)
        else:
            prompt = self._get_scenario_prompt(context, lang_name, word_count)

        response = await asyncio.to_thread(
            self.client.models.generate_content,
            model=self.model_name,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.7,
                max_output_tokens=4096
            )
        )

        script = response.text

        # Extract title and description from script
        title, description = await self._extract_title_description(
            script, objection, language
        )

        return script, title, description

    def _build_objection_context(self, objection: ObjectionData, language: str) -> str:
        """Build context string from objection data, using localized fields"""

        name = self._get_localized_name(objection, language)

        # Get localized description
        desc = objection.description
        if language == "uz" and objection.description_uz:
            desc = objection.description_uz
        elif language == "ru" and objection.description_ru:
            desc = objection.description_ru
        elif language == "en" and objection.description_en:
            desc = objection.description_en

        # Get localized recommendation
        rec = objection.recommendation
        if language == "uz" and objection.recommendation_uz:
            rec = objection.recommendation_uz
        elif language == "ru" and objection.recommendation_ru:
            rec = objection.recommendation_ru
        elif language == "en" and objection.recommendation_en:
            rec = objection.recommendation_en

        parts = [f"E'tiroz nomi: {name}"]

        if desc:
            parts.append(f"Tavsif: {desc}")

        if objection.example_phrases:
            examples = "\n".join(f"  - {p}" for p in objection.example_phrases[:5])
            parts.append(f"Misol iboralar:\n{examples}")

        if rec:
            parts.append(f"Tavsiya: {rec}")

        if objection.total_count:
            parts.append(f"Statistika: {objection.total_count} marta uchralgan")

        if objection.success_rate:
            parts.append(f"Muvaffaqiyat darajasi: {objection.success_rate:.1f}%")

        return "\n".join(parts)

    def _get_dialog_prompt(self, context: str, lang_name: str, word_count: int) -> str:
        """Get prompt for dialog/podcast style course"""
        return f"""Sen tajribali sotuv bo'yicha trener va podcast hostisan.

VAZIFA: Mijoz e'tirozlari bilan ishlash bo'yicha o'quv podcast yarat.

E'TIROZ MA'LUMOTLARI:
{context}

TALABLAR:
1. Til: {lang_name}
2. Format: Ikki kishi suhbati (Trener va Sotuvchi)
3. Uzunlik: taxminan {word_count} so'z
4. Uslub: Samimiy, amaliy, real misollar bilan

STRUKTURA:
1. KIRISH (10%): Mavzuni tanishtirish, nega muhim
2. TUSHUNTIRISH (30%): E'tiroz sabablari, mijoz psixologiyasi
3. TEXNIKALAR (40%): 3-4 ta aniq texnika, har biri misol bilan
4. PRAKTIKA (15%): Qisqa dialog misoli
5. XULOSA (5%): Asosiy fikrlar

FORMAT:
Trener: [matn]
Sotuvchi: [matn]

Dialogni {lang_name} tilida yoz. Natural, jonli suhbat bo'lsin."""

    def _get_lecture_prompt(self, context: str, lang_name: str, word_count: int) -> str:
        """Get prompt for lecture style course"""
        return f"""Sen tajribali sotuv bo'yicha trenersan.

VAZIFA: Mijoz e'tirozlari bilan ishlash bo'yicha ma'ruza yoz.

E'TIROZ MA'LUMOTLARI:
{context}

TALABLAR:
1. Til: {lang_name}
2. Format: Bir kishilik ma'ruza
3. Uzunlik: taxminan {word_count} so'z
4. Uslub: Professional, ammo tushunarli

STRUKTURA:
1. KIRISH: Mavzuni tanishtirish
2. NAZARIYA: E'tiroz sabablari tushuntirish
3. TEXNIKALAR: Amaliy usullar
4. MISOLLAR: Real vaziyatlar
5. XULOSA: Asosiy xulosalar

Ma'ruzani {lang_name} tilida yoz."""

    def _get_scenario_prompt(self, context: str, lang_name: str, word_count: int) -> str:
        """Get prompt for scenario/roleplay course"""
        return f"""Sen sotuv treningini yaratayotgan ekspertsan.

VAZIFA: Praktika uchun roleplay ssenariylar yarat.

E'TIROZ MA'LUMOTLARI:
{context}

TALABLAR:
1. Til: {lang_name}
2. Format: 3 ta turli ssenariy
3. Har bir ssenariy: vaziyat + dialog + tahlil

HAR BIR SSENARIY UCHUN:
- Vaziyat tavsifi (mijoz kim, nima sotmoqchi)
- Mijoz birinchi xabari
- Yaxshi javob varianti
- Yomon javob varianti
- Tahlil: nima to'g'ri, nima noto'g'ri

Ssenariylarni {lang_name} tilida yoz."""

    async def _extract_title_description(
        self,
        script: str,
        objection: ObjectionData,
        language: str
    ) -> Tuple[str, str]:
        """Extract title and description from generated script"""

        objection_name = self._get_localized_name(objection, language)

        prompt = f"""Quyidagi kurs skripti uchun sarlavha va qisqa tavsif yoz.

SKRIPT (birinchi 500 so'z):
{script[:2000]}

E'TIROZ: {objection_name}

FORMAT (JSON):
{{
    "title": "Kurs sarlavhasi (10 so'zgacha)",
    "description": "Qisqa tavsif (30 so'zgacha)"
}}

Faqat JSON qaytar, boshqa hech narsa yo'q."""

        response = await asyncio.to_thread(
            self.client.models.generate_content,
            model=self.model_name,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.3,
                max_output_tokens=256
            )
        )

        try:
            # Clean and parse JSON
            text = response.text.strip()
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0].strip()
            elif "```" in text:
                text = text.split("```")[1].split("```")[0].strip()

            data = json.loads(text)
            return data.get("title", f"Kurs: {objection_name}"), data.get("description", "")
        except Exception:
            return f"Kurs: {objection_name}", f"{objection_name} e'tirozi bilan ishlash"

    # ========================================================================
    # Slides Generation
    # ========================================================================

    async def _generate_slides(
        self,
        objection: ObjectionData,
        script: str,
        language: str,
        length: str
    ) -> List[CourseSlide]:
        """Generate slide content from script"""

        num_slides = COURSE_LENGTHS[length]["slides"]
        objection_name = self._get_localized_name(objection, language)

        prompt = f"""Quyidagi kurs skripti asosida prezentatsiya slaydlari yarat.

SKRIPT:
{script[:8000]}

E'TIROZ: {objection_name}

TALABLAR:
- {num_slides} ta slayd
- Har bir slayd: sarlavha, asosiy matn, bullet pointlar (3-5 ta)

FORMAT (JSON array):
[
    {{
        "order": 1,
        "title": "Slayd sarlavhasi",
        "content": "Asosiy matn (1-2 gap)",
        "bullets": ["Punkt 1", "Punkt 2", "Punkt 3"],
        "speaker_notes": "Bu slayd uchun nima aytish kerak (1 paragraf)"
    }}
]

Faqat JSON array qaytar."""

        response = await asyncio.to_thread(
            self.client.models.generate_content,
            model=self.model_name,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.4,
                max_output_tokens=4096
            )
        )

        try:
            text = response.text.strip()
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0].strip()
            elif "```" in text:
                text = text.split("```")[1].split("```")[0].strip()

            slides_data = json.loads(text)

            slides = []
            for s in slides_data:
                slides.append(CourseSlide(
                    order=s.get("order", len(slides) + 1),
                    title=s.get("title", ""),
                    content=s.get("content", ""),
                    bullets=s.get("bullets", []),
                    speaker_notes=s.get("speaker_notes", "")
                ))

            return slides
        except Exception as e:
            print(f"Error parsing slides: {e}")
            return [CourseSlide(
                order=1,
                title=objection_name,
                content="Slaydlar generatsiya qilinmadi",
                bullets=[],
                speaker_notes=""
            )]

    # ========================================================================
    # Practice Scenarios Generation
    # ========================================================================

    async def _generate_practice_scenarios(
        self,
        objection: ObjectionData,
        language: str
    ) -> List[PracticeScenario]:
        """Generate practice scenarios for chat simulation"""

        context = self._build_objection_context(objection, language)
        lang_name = SUPPORTED_LANGUAGES[language]["name"]

        prompt = f"""Sotuvchilar uchun praktika ssenariylari yarat.

E'TIROZ MA'LUMOTLARI:
{context}

VAZIFA: 3 ta turli praktika ssenariysi yarat.
Har bir ssenariyda sotuvchi bot-mijoz bilan suhbatlashadi.
Ssenariylarni {lang_name} tilida yoz.

FORMAT (JSON array):
[
    {{
        "id": "scenario_1",
        "title": "Ssenariy nomi",
        "description": "Vaziyat tavsifi",
        "client_persona": "Mijoz kim (masalan: 35 yoshli erkak, avtoservis qidiryapti)",
        "client_opening": "Mijozning birinchi xabari (e'tiroz bilan)",
        "objection_triggers": ["e'tiroz tetiklash iboralari"],
        "ideal_responses": ["yaxshi javob namunalari"],
        "tips": ["maslahatlar"]
    }}
]

Faqat JSON array qaytar."""

        response = await asyncio.to_thread(
            self.client.models.generate_content,
            model=self.model_name,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.6,
                max_output_tokens=3000
            )
        )

        try:
            text = response.text.strip()
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0].strip()
            elif "```" in text:
                text = text.split("```")[1].split("```")[0].strip()

            scenarios_data = json.loads(text)

            scenarios = []
            for s in scenarios_data:
                scenarios.append(PracticeScenario(
                    id=s.get("id", f"scenario_{len(scenarios)+1}"),
                    title=s.get("title", ""),
                    description=s.get("description", ""),
                    client_persona=s.get("client_persona", ""),
                    client_opening=s.get("client_opening", ""),
                    objection_triggers=s.get("objection_triggers", []),
                    ideal_responses=s.get("ideal_responses", []),
                    tips=s.get("tips", [])
                ))

            return scenarios
        except Exception as e:
            print(f"❌ Error parsing scenarios: {e}")
            print(f"   Raw response: {response.text[:500] if hasattr(response, 'text') else 'N/A'}")
            return []

    # ========================================================================
    # Audio Generation (Azure TTS)
    # ========================================================================

    async def _generate_audio(
        self,
        script: str,
        language: str,
        course_id: str
    ) -> Optional[str]:
        """Generate audio using Azure TTS"""

        if not AZURE_TTS_AVAILABLE:
            print("Azure TTS not available")
            return None

        if not self.speech_key or not self.speech_region:
            print("Azure Speech credentials not configured")
            return None

        lang_config = SUPPORTED_LANGUAGES[language]

        # Clean script for TTS (remove speaker labels for dialog)
        clean_script = self._clean_script_for_tts(script)

        # Create output file path
        audio_dir = COURSES_DIR / course_id
        audio_dir.mkdir(parents=True, exist_ok=True)
        audio_path = audio_dir / "audio.mp3"

        try:
            # Configure Azure Speech
            speech_config = speechsdk.SpeechConfig(
                subscription=self.speech_key,
                region=self.speech_region
            )
            speech_config.speech_synthesis_voice_name = lang_config["voice"]
            speech_config.set_speech_synthesis_output_format(
                speechsdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3
            )

            # Use file output
            audio_config = speechsdk.audio.AudioOutputConfig(filename=str(audio_path))

            # Create synthesizer
            synthesizer = speechsdk.SpeechSynthesizer(
                speech_config=speech_config,
                audio_config=audio_config
            )

            # Synthesize
            print(f"Generating audio ({len(clean_script)} chars)...")
            result = await asyncio.to_thread(
                lambda: synthesizer.speak_text_async(clean_script).get()
            )

            if result.reason == speechsdk.ResultReason.SynthesizingAudioCompleted:
                print(f"Audio saved to: {audio_path}")
                return str(audio_path)
            else:
                print(f"TTS failed: {result.reason}")
                if result.cancellation_details:
                    print(f"Error: {result.cancellation_details.error_details}")
                return None

        except Exception as e:
            print(f"TTS error: {e}")
            return None

    # Known speaker labels used in generated dialog scripts
    _SPEAKER_LABELS = {
        "trener", "sotuvchi", "trainer", "seller", "salesperson",
        "тренер", "продавец", "оператор", "клиент", "operator", "client",
        "mijoz", "speaker 1", "speaker 2", "host", "guest",
    }

    def _clean_script_for_tts(self, script: str) -> str:
        """Clean script for TTS synthesis — only strip known speaker labels"""

        lines = []
        for line in script.split("\n"):
            line = line.strip()

            # Skip empty lines
            if not line:
                continue

            # Only remove known speaker labels (e.g., "Trener:", "Sotuvchi:")
            if ":" in line:
                prefix = line.split(":", 1)[0].strip().lower()
                if prefix in self._SPEAKER_LABELS:
                    line = line.split(":", 1)[1].strip()

            if line:
                lines.append(line)

        return " ".join(lines)

    # ========================================================================
    # Helper Methods
    # ========================================================================

    def _generate_course_id(
        self,
        objection_id: int,
        language: str,
        course_type: str
    ) -> str:
        """Generate unique course ID"""
        data = f"{objection_id}_{language}_{course_type}_{datetime.now().isoformat()}"
        hash_val = hashlib.md5(data.encode()).hexdigest()[:8]
        return f"course_{objection_id}_{language}_{hash_val}"

    def _get_localized_name(self, objection: ObjectionData, language: str) -> str:
        """Get objection name in specified language"""
        if language == "uz" and objection.name_uz:
            return objection.name_uz
        elif language == "ru" and objection.name_ru:
            return objection.name_ru
        elif language == "en" and objection.name_en:
            return objection.name_en
        return objection.name

    async def _save_course_metadata(self, course: CourseContent):
        """Save course metadata to JSON file"""
        course_dir = COURSES_DIR / course.id
        course_dir.mkdir(parents=True, exist_ok=True)

        metadata_path = course_dir / "metadata.json"
        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump(course.to_dict(), f, ensure_ascii=False, indent=2)

        print(f"Course metadata saved: {metadata_path}")

    # ========================================================================
    # Load/List Courses
    # ========================================================================

    async def get_course(self, course_id: str) -> Optional[CourseContent]:
        """Load course by ID"""
        course_dir = COURSES_DIR / course_id
        metadata_path = course_dir / "metadata.json"

        if not metadata_path.exists():
            return None

        with open(metadata_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        # Convert back to dataclass
        slides = [CourseSlide(**s) for s in data.get("slides", [])]
        scenarios = [PracticeScenario(**p) for p in data.get("practice_scenarios", [])]

        return CourseContent(
            id=data["id"],
            objection_category_id=data["objection_category_id"],
            objection_name=data["objection_name"],
            user_id=data.get("user_id"),
            title=data["title"],
            description=data["description"],
            language=data["language"],
            course_type=CourseType(data["course_type"]),
            length=data["length"],
            duration_minutes=data["duration_minutes"],
            script=data["script"],
            slides=slides,
            practice_scenarios=scenarios,
            audio_path=data.get("audio_path"),
            audio_url=data.get("audio_url"),
            created_at=data.get("created_at", ""),
            generated_by=data.get("generated_by", "gemini-2.5-flash")
        )

    async def list_courses(
        self,
        objection_id: Optional[int] = None,
        language: Optional[str] = None,
        user_id: Optional[int] = None
    ) -> List[Dict[str, Any]]:
        """List all generated courses, optionally filtered by user"""
        courses = []

        if not COURSES_DIR.exists():
            return courses

        for course_dir in COURSES_DIR.iterdir():
            if not course_dir.is_dir():
                continue

            metadata_path = course_dir / "metadata.json"
            if not metadata_path.exists():
                continue

            with open(metadata_path, "r", encoding="utf-8") as f:
                data = json.load(f)

            # Apply filters
            if user_id is not None and data.get("user_id") is not None and data.get("user_id") != user_id:
                continue
            if objection_id and data.get("objection_category_id") != objection_id:
                continue
            if language and data.get("language") != language:
                continue

            courses.append({
                "id": data["id"],
                "objection_category_id": data["objection_category_id"],
                "objection_name": data["objection_name"],
                "title": data["title"],
                "description": data.get("description", ""),
                "language": data["language"],
                "course_type": data["course_type"],
                "length": data.get("length", "medium"),
                "duration_minutes": data["duration_minutes"],
                "has_audio": bool(data.get("audio_path")),
                "slides_count": len(data.get("slides", [])),
                "scenarios_count": len(data.get("practice_scenarios", [])),
                "created_at": data.get("created_at")
            })

        return sorted(courses, key=lambda x: x.get("created_at", ""), reverse=True)


# ============================================================================
# Singleton Instance
# ============================================================================

_service_instance: Optional[CourseGeneratorService] = None


def get_course_generator() -> CourseGeneratorService:
    """Get singleton instance of CourseGeneratorService"""
    global _service_instance
    if _service_instance is None:
        _service_instance = CourseGeneratorService()
    return _service_instance
