#!/usr/bin/env python3
"""
Objection Analyzer Service
Detects and analyzes customer objections in call transcriptions using AI
"""

import os
import json
import sqlite3
from typing import List, Dict, Any, Optional
from datetime import datetime
from google.genai import types as genai_types
from dotenv import load_dotenv

from backend.gemini_client import get_gemini_client

load_dotenv()
GEMINI_MODEL = "gemini-2.5-flash"

# Objection categories
OBJECTION_CATEGORIES = [
    "PRICE",      # Narx bilan bog'liq
    "TIME",       # Vaqt bilan bog'liq
    "QUALITY",    # Sifat shubhalari
    "TRUST",      # Ishonch masalalari
    "LOCATION",   # Joylashuv bilan bog'liq
    "TERMS",      # To'lov shartlari
    "COMPETITOR", # Raqobatchilar bilan taqqoslash
    "FIT"         # Mahsulot/xizmat mos kelmaydi
]

ANALYSIS_PROMPT = """YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Quyidagi qo'ng'iroq yozuvini tahlil qilib, mijoz tomonidan aytilgan barcha E'TIROZLARNI aniqlang.

E'tiroz kategoriyalari:
- PRICE: Narx bilan bog'liq (qimmat, arzonroq bor, byudjet yetmaydi)
- TIME: Vaqt bilan bog'liq (vaqtim yo'q, band, keyinroq)
- QUALITY: Sifat shubhalari (natija bormi, kafolat, sertifikat)
- TRUST: Ishonch masalalari (sizlarni bilmayman, ishonch yo'q)
- LOCATION: Joylashuv (uzoq, noqulay joy)
- TERMS: To'lov shartlari (bo'lib to'lash, muddat)
- COMPETITOR: Raqobatchilar (boshqa joyda arzonroq, boshqasini ko'ryapman)
- FIT: Mos kelmaydi (menga kerak emas, boshqa narsa kerak)

Har bir e'tiroz uchun quyidagilarni aniqlang:
1. objection_text: Mijozning aniq so'zlari (2-5 so'z, qisqa)
2. objection_group: Kategoriya (yuqoridagilardan biri)
3. handling_score: Operator qanchalik yaxshi javob berdi (0-100), NATIJAGA qarab baholang
4. was_resolved: Mijoz qoniqtirildimi va oldinga yurildimi (true/false)
5. clarifying_questions: Operator nechta aniqlashtiruvchi savol berdi (0-5)

BAHOLASH MEZONLARI (NATIJAGA QARAB):
90-100: Ajoyib - Mijoz to'liq ishontirildi, muammo hal qilindi
70-89: Yaxshi - Asosli argumentlar, mijoz qisman ishontirildi
50-69: O'rtacha - Javob berildi lekin asosiy muammo hal qilinmadi
30-49: Zaif - Minimal javob, mijoz norozilik bildirdi
0-29: Yomon - E'tiborsiz qoldirildi yoki vaziyatni yomonlashtirdi

MUHIM: Faqat JSON formatida javob bering!

Javob formati:
{{
  "objections": [
    {{
      "objection_text": "Narx juda qimmat",
      "objection_group": "PRICE",
      "handling_score": 65,
      "was_resolved": false,
      "clarifying_questions": 2
    }}
  ]
}}

Agar e'tiroz topilmasa: {{"objections": []}}

QONG'IROQ YOZUVI:
{transcription}
"""


class ObjectionAnalyzer:
    """Analyzes call transcriptions for customer objections"""

    def __init__(self):
        self.client = None
        try:
            self.client = get_gemini_client()
            print("✅ ObjectionAnalyzer initialized")
        except Exception as e:
            print(f"⚠️ ObjectionAnalyzer init failed: {e}")

    def is_available(self) -> bool:
        return self.client is not None

    def analyze_transcription(self, transcription: str) -> List[Dict[str, Any]]:
        """
        Analyze transcription and extract objections

        Returns list of objection dicts with all required fields
        """
        if not self.is_available() or not transcription:
            return []

        try:
            prompt = ANALYSIS_PROMPT.format(transcription=transcription[:8000])  # Limit length

            response = self.client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.1,
                    max_output_tokens=2000
                )
            )

            response_text = response.text.strip()

            # Clean JSON from markdown
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0].strip()
            elif "```" in response_text:
                response_text = response_text.split("```")[1].split("```")[0].strip()

            result = json.loads(response_text)
            objections = result.get("objections", [])

            # Validate and clean each objection
            validated = []
            for obj in objections:
                if obj.get("objection_text") and obj.get("objection_group") in OBJECTION_CATEGORIES:
                    validated.append({
                        "objection_text": str(obj.get("objection_text", ""))[:500],
                        "objection_group": obj.get("objection_group"),
                        "handling_score": min(100, max(0, int(obj.get("handling_score", 50)))),
                        "was_resolved": bool(obj.get("was_resolved", False)),
                        "clarifying_questions": min(10, max(0, int(obj.get("clarifying_questions", 0))))
                    })

            return validated

        except json.JSONDecodeError as e:
            print(f"⚠️ JSON parse error: {e}")
            return []
        except Exception as e:
            print(f"⚠️ Objection analysis error: {e}")
            return []

    def save_objections(
        self,
        db_path: str,
        user_id: int,
        call_id: int,
        operator_name: Optional[str],
        objections: List[Dict[str, Any]]
    ) -> int:
        """
        Save analyzed objections to database

        Returns number of saved objections
        """
        if not objections:
            return 0

        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()

        # Get operator_id (responsible_user_id) from calls table
        operator_id = None
        cursor.execute("SELECT responsible_user_id FROM calls WHERE id = ?", (call_id,))
        row = cursor.fetchone()
        if row:
            operator_id = row[0]

        saved = 0
        for obj in objections:
            try:
                # Get category_id
                cursor.execute(
                    "SELECT id FROM objection_categories WHERE user_id = ? AND name = ?",
                    (user_id, obj["objection_group"])
                )
                row = cursor.fetchone()
                category_id = row[0] if row else None

                # Insert objection instance
                cursor.execute("""
                    INSERT INTO objection_instances
                    (user_id, call_id, category_id, operator_id, operator_name, objection_text, objection_group,
                     handling_score, was_resolved, clarifying_questions)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    user_id,
                    call_id,
                    category_id,
                    operator_id,
                    operator_name,
                    obj["objection_text"],
                    obj["objection_group"],
                    obj["handling_score"],
                    1 if obj["was_resolved"] else 0,
                    obj["clarifying_questions"]
                ))
                saved += 1

            except Exception as e:
                print(f"⚠️ Error saving objection: {e}")

        # Update category stats
        if saved > 0:
            cursor.execute("""
                UPDATE objection_categories
                SET
                    total_count = (
                        SELECT COUNT(*) FROM objection_instances
                        WHERE objection_instances.category_id = objection_categories.id
                    ),
                    avg_score = (
                        SELECT AVG(handling_score) FROM objection_instances
                        WHERE objection_instances.category_id = objection_categories.id
                    ),
                    updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            """, (user_id,))

        conn.commit()
        conn.close()

        return saved

    def analyze_call(
        self,
        db_path: str,
        user_id: int,
        call_id: int,
        transcription: str,
        operator_name: Optional[str] = None
    ) -> int:
        """
        Full pipeline: analyze transcription and save results

        Returns number of objections found and saved
        """
        print(f"🔍 Analyzing call {call_id} for objections...")

        objections = self.analyze_transcription(transcription)

        if objections:
            saved = self.save_objections(db_path, user_id, call_id, operator_name, objections)
            print(f"✅ Found and saved {saved} objections for call {call_id}")
            return saved
        else:
            print(f"ℹ️ No objections found in call {call_id}")
            return 0


# Singleton instance
_analyzer_instance = None

def get_objection_analyzer() -> ObjectionAnalyzer:
    """Get or create singleton ObjectionAnalyzer instance"""
    global _analyzer_instance
    if _analyzer_instance is None:
        _analyzer_instance = ObjectionAnalyzer()
    return _analyzer_instance
