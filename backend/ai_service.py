#!/usr/bin/env python3
"""
AI Service - Gemini API integration
Extracts dynamic field values from call transcriptions
"""

import os
import json
import re
from typing import Dict, Any, Optional, List
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

# Configure Gemini
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)

GEMINI_MODEL = "gemini-2.5-pro"  # Pro model - better quality, less RECITATION


class AIService:
    """AI service for extracting dynamic field values"""

    def __init__(self, model_name: str = GEMINI_MODEL):
        self.model_name = model_name
        self.model = None

        if GEMINI_API_KEY:
            try:
                # Simple model without system instruction (old working method)
                self.model = genai.GenerativeModel(model_name)
                print(f"✅ AI Service initialized with {model_name}")
            except Exception as e:
                print(f"⚠️  AI Service initialization failed: {e}")
                self.model = None
        else:
            print("⚠️  GEMINI_API_KEY not found")

    def is_available(self) -> bool:
        """Check if AI service is available"""
        return self.model is not None

    def extract_dynamic_field(
        self,
        transcription: str,
        description: str,
        data_type: str,
        list_options: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Extract dynamic field value from transcription
        EXACT copy of old batch_analyzer.py logic

        Args:
            transcription: Call transcription (FULL text)
            description: Field description (AI instruction)
            data_type: text, number, boolean, list, date
            list_options: Options for list type

        Returns:
            {
                "value": extracted_value,
                "confidence": 0.0-1.0
            }
        """
        if not self.is_available():
            return self._mock_value(data_type, list_options)

        try:
            # Build simple, direct prompt (old method)
            prompt = self._build_prompt(transcription, description, data_type, list_options)

            # Call Gemini API (old method - no config, no checks!)
            response = self.model.generate_content(prompt) # type: ignore

            # Get text directly (old method)
            value = response.text.strip()

            # Clean up the value (old method)
            if not value or value.lower() in ['not found', 'no data', 'n/a', 'none', '']:
                value = '-'

            # Parse value
            parsed_value = self._parse_value(value, data_type, list_options)

            # Return
            confidence = 0.85 if parsed_value is not None else 0.0
            return {
                "value": parsed_value,
                "confidence": confidence
            }

        except Exception as e:
            print(f"⚠️  Error analyzing field: {e}")
            return {
                "value": None,
                "confidence": 0.0
            }

    def _build_prompt(
        self,
        transcription: str,
        description: str,
        data_type: str,
        list_options: Optional[List[str]]
    ) -> str:
        """Build simple extraction prompt (old working method)"""

        # Simple, direct prompt like old batch_analyzer.py
        prompt = f"""You are analyzing a call transcription.

{description}

Transcription:
{transcription}

IMPORTANT: Return ONLY the extracted value, nothing else. If the information is not found or not clear, return exactly: -
"""
        return prompt

    def _parse_value(
        self,
        raw_value: str,
        data_type: str,
        list_options: Optional[List[str]]
    ) -> Any:
        """Parse AI response based on data type"""

        # Clean up
        value = raw_value.strip()

        # Check for "not found" indicators
        if not value or value.lower() in ['not found', 'no data', 'n/a', 'none', '', '-']:
            return None

        if data_type == "number":
            try:
                # Extract first number
                numbers = re.findall(r'-?\d+\.?\d*', value)
                return float(numbers[0]) if numbers else None
            except:
                return None

        elif data_type == "boolean":
            # Map AI response to boolean value from list_options
            # STRICT matching to avoid false positives
            value_clean = value.lower().strip().rstrip('.')

            # Try exact match with list_options first (case insensitive)
            if list_options and len(list_options) > 0:
                for i, option in enumerate(list_options):
                    if value_clean == option.lower():
                        return option

            # Common boolean values mapping
            yes_values = {"да", "yes", "true", "ha", "1", "yes.", "да.", "ha."}
            no_values = {"нет", "no", "false", "yo'q", "yoq", "0", "no.", "нет.", "yo'q.", "yoq."}

            if value_clean in yes_values:
                return list_options[0] if list_options and len(list_options) > 0 else "Yes"
            elif value_clean in no_values:
                return list_options[1] if list_options and len(list_options) > 1 else "No"

            # Default to first option (yes) if unclear - assume positive
            return list_options[0] if list_options and len(list_options) > 0 else "Yes"

        elif data_type == "list" and list_options:
            # Find closest match
            value_lower = value.lower()
            for option in list_options:
                if option.lower() in value_lower or value_lower in option.lower():
                    return option
            # If no match, return first option
            return list_options[0] if list_options else None

        else:  # text or date
            return value if value != '-' else None

    def _mock_value(self, data_type: str, list_options: Optional[List[str]]) -> Dict[str, Any]:
        """Mock value for testing (when API not available)"""
        import random

        if data_type == "boolean":
            value = random.choice(["Да", "Нет"])
        elif data_type == "number":
            value = random.randint(1, 10)
        elif data_type == "list" and list_options:
            value = random.choice(list_options)
        else:
            value = "Mock value"

        return {
            "value": value,
            "confidence": 0.5
        }

    def extract_all_dynamic_fields(
        self,
        transcription: str,
        columns: List[Dict[str, Any]]
    ) -> tuple[Dict[str, Dict[str, Any]], Dict[str, int]]:
        """
        Extract ALL dynamic fields in a single batch request (OPTIMIZED!)

        Args:
            transcription: Call transcription
            columns: List of column dicts with keys:
                - column_name: str
                - description: str
                - data_type: str
                - list_options: Optional[List[str]]

        Returns:
            Tuple of (results, token_stats)
            - results: Dict mapping column_name to {value, confidence}
            - token_stats: Dict with keys: input_tokens, output_tokens, total_tokens
            Example: (
                {"brand": {"value": "BYD", "confidence": 0.85}, ...},
                {"input_tokens": 1200, "output_tokens": 80, "total_tokens": 1280}
            )
        """
        if not self.is_available():
            # Return mock values for all columns
            mock_results = {
                col['column_name']: self._mock_value(col['data_type'], col.get('list_options'))
                for col in columns
            }
            mock_stats = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
            return mock_results, mock_stats

        try:
            # Build batch prompt
            column_descriptions = []
            for col in columns:
                desc = f"{col['column_name']}: {col['description']}"
                if col['data_type'] == 'list' and col.get('list_options'):
                    desc += f" (Options: {', '.join(col['list_options'])})"
                column_descriptions.append(desc)

            # Build JSON structure for response
            json_example = {}
            for col in columns:
                if col['data_type'] == 'boolean':
                    json_example[col['column_name']] = "Да or Нет"
                elif col['data_type'] == 'number':
                    json_example[col['column_name']] = "number or -"
                else:
                    json_example[col['column_name']] = "value or -"

            prompt = f"""You are analyzing a call transcription. Extract ALL of the following fields:

{chr(10).join([f"{i+1}. {desc}" for i, desc in enumerate(column_descriptions)])}

Transcription:
{transcription}

IMPORTANT: Return ONLY a valid JSON object (no markdown, no extra text) with these exact keys:
{json.dumps(json_example, ensure_ascii=False, indent=2)}

If a field is not found or unclear, use "-" as the value.
For boolean fields, use "Да" or "Нет".
"""

            # Count input tokens
            input_tokens = self.model.count_tokens(prompt).total_tokens # type: ignore

            # Call Gemini with JSON response
            response = self.model.generate_content( # type: ignore
                prompt,
                generation_config={
                    "temperature": 0,
                }
            )

            # Parse JSON response
            response_text = response.text.strip()

            # Count output tokens
            output_tokens = self.model.count_tokens(response_text).total_tokens # type: ignore

            # Remove markdown code blocks if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            try:
                parsed_json = json.loads(response_text)
            except json.JSONDecodeError as e:
                print(f"⚠️  JSON parse error: {e}")
                print(f"   Response was: {response_text[:200]}")
                # Fallback to individual extraction - return empty with token stats
                token_stats = {
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "total_tokens": input_tokens + output_tokens
                }
                return {}, token_stats

            # Process each column's value
            results = {}
            for col in columns:
                col_name = col['column_name']
                raw_value = parsed_json.get(col_name, '-')

                # Parse value using existing logic
                parsed_value = self._parse_value(
                    str(raw_value),
                    col['data_type'],
                    col.get('list_options')
                )

                confidence = 0.85 if parsed_value is not None else 0.0
                results[col_name] = {
                    "value": parsed_value,
                    "confidence": confidence
                }

            # Calculate token stats
            token_stats = {
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": input_tokens + output_tokens
            }

            return results, token_stats

        except Exception as e:
            print(f"⚠️  Error in batch extraction: {e}")
            import traceback
            traceback.print_exc()
            # Return empty dict with zero tokens
            empty_stats = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
            return {}, empty_stats


# Global instance
_ai_service = None


def get_ai_service() -> AIService:
    """Get global AI service instance"""
    global _ai_service
    if _ai_service is None:
        _ai_service = AIService()
    return _ai_service


if __name__ == "__main__":
    # Test
    ai = AIService()

    test_transcription = """
    Клиент: Здравствуйте, меня зовут Алишер.
    Оператор: Здравствуйте, Алишер! Чем могу помочь?
    Клиент: Мне нужна диагностика для моего BYD Seal.
    """

    result = ai.extract_dynamic_field(
        test_transcription,
        "Оператор поприветствовал клиента?",
        "boolean"
    )

    print(json.dumps(result, ensure_ascii=False, indent=2))
