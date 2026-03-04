#!/usr/bin/env python3
"""
AI Service - Gemini API integration
Extracts dynamic field values from call transcriptions
"""

import json
import re
import logging
from typing import Dict, Any, Optional, List
from google.genai import types as genai_types
from dotenv import load_dotenv

load_dotenv()

from backend.gemini_client import get_gemini_client, get_fallback_client
from backend.datacenter import FALLBACK_DATACENTER

logger = logging.getLogger(__name__)

GEMINI_MODEL = "gemini-2.5-flash"  # Flash model - fast and efficient for text extraction


class AIService:
    """AI service for extracting dynamic field values"""

    def __init__(self, model_name: str = GEMINI_MODEL, user_datacenter: Optional[str] = None):
        self.model_name = model_name
        self.user_datacenter = user_datacenter
        self.client = None

        try:
            self.client = get_gemini_client(location=user_datacenter)
            logger.info(f"AI Service initialized with {model_name} (datacenter: {user_datacenter or 'default'})")
        except Exception as e:
            logger.warning(f"AI Service initialization failed: {e}")
            self.client = None

    def is_available(self) -> bool:
        """Check if AI service is available"""
        return self.client is not None

    def _switch_to_fallback(self) -> bool:
        """
        Switch to fallback datacenter on quota errors.

        Returns:
            bool: True if switched successfully, False otherwise
        """
        try:
            self.client = get_fallback_client()
            logger.warning(f"Switched to fallback datacenter: {FALLBACK_DATACENTER}")
            return True
        except Exception as e:
            logger.error(f"Failed to switch to fallback: {e}")
            return False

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

        # Retry logic for API failures (rate limits, timeouts, etc)
        max_retries = 3
        for attempt in range(max_retries):
            try:
                # Build simple, direct prompt
                prompt = self._build_prompt(transcription, description, data_type, list_options)

                # Call Gemini API with new SDK
                response = self.client.models.generate_content( # type: ignore
                    model=self.model_name,
                    contents=prompt,
                    config=genai_types.GenerateContentConfig(temperature=0)
                )

                # Get text directly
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
                error_msg = str(e).lower()
                # Check if it's a quota/rate limit error
                is_quota_error = any(keyword in error_msg for keyword in [
                    'quota', 'rate', '429'
                ])
                # Check if it's a general retryable error
                is_retryable = is_quota_error or any(keyword in error_msg for keyword in [
                    'timeout', '503', '500', 'temporarily'
                ])

                if is_quota_error and attempt < max_retries - 1:
                    # Try switching to fallback datacenter
                    logger.warning(f"Quota error on attempt {attempt + 1}, switching to fallback datacenter")
                    if self._switch_to_fallback():
                        continue
                    # If switch failed, fall through to regular retry

                if is_retryable and attempt < max_retries - 1:
                    import time
                    wait_time = (attempt + 1) * 2  # 2s, 4s, 6s
                    logger.warning(f"Retryable error on attempt {attempt + 1}/{max_retries}: {e}")
                    logger.warning(f"Waiting {wait_time}s before retry...")
                    time.sleep(wait_time)
                    continue
                else:
                    # Not retryable or final attempt - log and return None
                    import traceback
                    logger.error(f"Error analyzing field (attempt {attempt + 1}/{max_retries}): {e}")
                    logger.error(f"Traceback: {traceback.format_exc()}")
                    logger.error(f"Description: {description[:100]}...")
                    logger.error(f"Transcription length: {len(transcription)} chars")
                    return {
                        "value": None,
                        "confidence": 0.0
                    }

        # Fallback (should never reach here)
        return {"value": None, "confidence": 0.0}

    def _build_prompt(
        self,
        transcription: str,
        description: str,
        data_type: str,
        list_options: Optional[List[str]]
    ) -> str:
        """Build simple extraction prompt (old working method)"""

        # Format hint based on data type
        format_hint = ""
        if data_type == 'boolean':
            # STANDARD: Always use Да/Нет, ignore list_options
            format_hint = "\nFormat: ONLY Да or Нет"
        elif data_type == 'list' and list_options:
            format_hint = f"\nFormat: ONLY ONE of: {', '.join(list_options)}"

        # Simple, direct prompt like old batch_analyzer.py
        prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

You are analyzing a call transcription.

{description}

Transcription:
{transcription}

CRITICAL INSTRUCTIONS:
1. Read the ENTIRE transcription carefully
2. Extract the requested information if it exists ANYWHERE in the conversation
3. Return ONLY the extracted value, nothing else
4. If information is truly NOT FOUND after reading the full transcription, return exactly: -
5. Do NOT return "not found", "no data", "unclear" - just return: -{format_hint}

Your answer (value only):"""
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
                # Remove common non-numeric words
                clean_value = value.lower()
                # Remove currency symbols and common words
                for word in ['so\'m', 'сум', 'dollar', 'доллар', '$', 'approximately', 'taxminan', 'примерно', 'около', 'about']:
                    clean_value = clean_value.replace(word, ' ')

                # Extract first number (with optional decimal)
                numbers = re.findall(r'-?\d+[.,]?\d*', clean_value)
                if numbers:
                    # Replace comma with dot for decimal numbers
                    num_str = numbers[0].replace(',', '.')
                    return float(num_str)
                return None
            except Exception as e:
                print(f"⚠️  Failed to parse number from '{value}': {e}")
                return None

        elif data_type == "boolean":
            # STANDARD: Always return "Да" or "Нет" for consistency
            value_clean = value.lower().strip().rstrip('.').rstrip(',')

            # Common boolean values mapping to standard format
            yes_values = {"да", "yes", "true", "ha", "1", "yes.", "да.", "ha.", "yes,", "да,", "ha,"}
            no_values = {"нет", "no", "false", "yo'q", "yoq", "0", "no.", "нет.", "yo'q.", "yoq.", "no,", "нет,", "yo'q,", "yoq,"}

            if value_clean in yes_values:
                return "Да"
            elif value_clean in no_values:
                return "Нет"

            # If unclear, return None (don't guess)
            return None

        elif data_type == "list" and list_options:
            # Find closest match (case-insensitive)
            value_lower = value.lower().strip()

            # Try exact match first
            for option in list_options:
                if option.lower().strip() == value_lower:
                    return option

            # Try substring match
            for option in list_options:
                if option.lower() in value_lower or value_lower in option.lower():
                    return option

            # No match found - return None (don't guess!)
            print(f"  ⚠️  List value '{value}' doesn't match any option: {list_options}")
            return None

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

    async def _get_rag_context(
        self,
        transcription: str,
        columns: List[Dict[str, Any]],
        user_id: int
    ) -> str:
        """
        Get RAG context from assigned documents

        Args:
            transcription: Call transcription to use as search query
            columns: List of columns with column_id
            user_id: User ID for filtering

        Returns:
            Formatted RAG context string to inject into prompt
        """
        vdb_async = None  # Track async connection for cleanup
        try:
            from backend.database import get_db
            import os

            # Get all column IDs with assigned documents
            column_ids = [col.get('column_id') for col in columns if col.get('column_id')]
            if not column_ids:
                return ""

            # Query database for assigned documents
            with get_db() as conn:
                cursor = conn.cursor()

                # Get unique document IDs assigned to any of these columns
                placeholders = ','.join('?' * len(column_ids))
                cursor.execute(f"""
                    SELECT DISTINCT document_id
                    FROM column_documents
                    WHERE column_id IN ({placeholders})
                """, column_ids)

                document_ids = [row[0] for row in cursor.fetchall()]

            if not document_ids:
                return ""

            # Generate query embedding from transcription
            # Use the transcription as the search query (truncate if too long)
            query_text = transcription[:2000]  # Limit to 2000 chars for embedding
            from google.genai import types as genai_types
            query_embedding_result = self.client.models.embed_content( # type: ignore
                model="gemini-embedding-001",
                contents=query_text,
                config=genai_types.EmbedContentConfig(output_dimensionality=768)
            )
            query_embedding = query_embedding_result.embeddings[0].values

            # Use CloudVectorDB directly in async context to avoid timeout issues
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                chunks = await vdb_async.search_documents(
                    query_embedding=query_embedding,
                    user_id=user_id,
                    document_ids=document_ids,
                    n_results=5  # Get top 5 relevant chunks
                )
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vdb = get_vector_db()
                if not vdb:
                    return ""
                chunks = vdb.search_documents(
                    query_embedding=query_embedding,
                    user_id=user_id,
                    document_ids=document_ids,
                    n_results=5  # Get top 5 relevant chunks
                )

            if not chunks:
                # Close async connection if used
                if vdb_async:
                    await vdb_async.close()
                return ""

            # Format chunks as context
            context_parts = ["\n\n📚 REFERENCE DOCUMENTS (use this information to help answer the questions):"]
            for i, chunk in enumerate(chunks, 1):
                source = chunk.get('metadata', {}).get('source', 'Unknown')
                text = chunk.get('text', '')
                context_parts.append(f"\nDocument {i} ({source}):\n{text}")

            # Close async connection if used
            if vdb_async:
                await vdb_async.close()

            return '\n'.join(context_parts) + "\n"

        except Exception as e:
            print(f"⚠️  Error getting RAG context: {e}")
            import traceback
            traceback.print_exc()
            # Close async connection on error
            if vdb_async:
                try:
                    await vdb_async.close()
                except:
                    pass
            return ""

    async def extract_all_dynamic_fields(
        self,
        transcription: str,
        columns: List[Dict[str, Any]],
        user_id: Optional[int] = None
    ) -> tuple[Dict[str, Dict[str, Any]], Dict[str, int]]:
        """
        Extract ALL dynamic fields in a single batch request (OPTIMIZED!)
        Now with RAG support - uses assigned documents for additional context

        Args:
            transcription: Call transcription
            columns: List of column dicts with keys:
                - column_id: int (required for RAG)
                - column_name: str
                - description: str
                - data_type: str
                - list_options: Optional[List[str]]
            user_id: User ID (required for RAG document filtering)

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
            # RAG: Get document context for columns
            rag_context = await self._get_rag_context(transcription, columns, user_id) if user_id else ""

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

            prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

You are analyzing a call transcription. Extract ALL of the following fields:

{chr(10).join([f"{i+1}. {desc}" for i, desc in enumerate(column_descriptions)])}
{rag_context}
Transcription:
{transcription}

IMPORTANT: Return ONLY a valid JSON object (no markdown, no extra text) with these exact keys:
{json.dumps(json_example, ensure_ascii=False, indent=2)}

If a field is not found or unclear, use "-" as the value.
For boolean fields, use "Да" or "Нет".
"""

            # Call Gemini with JSON response (new SDK)
            response = self.client.models.generate_content( # type: ignore
                model=self.model_name,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    response_mime_type="application/json"
                )
            )

            # Parse JSON response
            response_text = response.text.strip()

            # Get tokens from metadata (new SDK method)
            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0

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

    def extract_single_field_batch(
        self,
        batch_data: List[Dict[str, Any]],
        description: str,
        data_type: str,
        list_options: Optional[List[str]] = None
    ) -> Dict[int, Dict[str, Any]]:
        """
        Extract SINGLE field from MULTIPLE transcriptions in ONE request (BATCH!)

        Args:
            batch_data: List of dicts with keys:
                - call_id: int
                - transcription: str
            description: Field description
            data_type: Field type (text, number, boolean, list, date)
            list_options: List options for 'list' type

        Returns:
            Dict mapping call_id to {value, confidence}
            Example: {1: {"value": "BYD", "confidence": 0.85}, 2: {...}}
        """
        if not self.is_available():
            # Return mock values
            return {
                item['call_id']: self._mock_value(data_type, list_options)
                for item in batch_data
            }

        try:
            # Build format hint based on data type
            if data_type == 'boolean':
                # STANDARD: Always use Да/Нет, ignore list_options
                format_hint = "ТОЛЬКО: Да или Нет"
            elif data_type == 'number':
                format_hint = "ТОЛЬКО число"
            elif data_type == 'list' and list_options:
                format_hint = f"ТОЛЬКО ОДНО из: {', '.join(list_options)}"
            else:
                format_hint = "краткий текст"

            # Build batch prompt
            transcriptions_text = []
            for i, item in enumerate(batch_data, 1):
                # Use FULL transcription (no truncation!)
                trans = item['transcription']
                transcriptions_text.append(f"ID {item['call_id']}:\n{trans}\n")

            prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

Analyze {len(batch_data)} call transcriptions and extract the following field for each:

Field: {description}
Format: {format_hint}

Conversations:
{chr(10).join(transcriptions_text)}

Return ONLY a JSON object in this format:
{{
  "call_id": "value or -",
  ...
}}

IMPORTANT:
- If information is not found or unclear, use "-"
- Strictly follow the format: {format_hint}
- For list types, use EXACTLY one of the provided options (case-sensitive)
- For boolean types, use ONLY "Да" or "Нет"
"""

            # Call Gemini with JSON response (new SDK)
            response = self.client.models.generate_content( # type: ignore
                model=self.model_name,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0,
                    response_mime_type="application/json"
                )
            )

            # Parse JSON response
            response_text = response.text.strip()

            # Remove markdown if present
            if response_text.startswith('```'):
                lines = response_text.split('\n')
                response_text = '\n'.join(lines[1:-1]) if len(lines) > 2 else response_text
                response_text = response_text.replace('```json', '').replace('```', '').strip()

            # Parse JSON
            try:
                parsed_json = json.loads(response_text)
            except json.JSONDecodeError as e:
                print(f"⚠️  JSON parse error: {e}")
                print(f"   Response: {response_text[:200]}")
                return {}

            # Check if response is a list instead of dict (handle Gemini inconsistency)
            if isinstance(parsed_json, list):
                print(f"⚠️  Gemini returned list instead of dict, skipping batch")
                return {}

            # Convert to results format
            results = {}
            for item in batch_data:
                call_id = item['call_id']
                str_id = str(call_id)

                # Get value from JSON
                raw_value = parsed_json.get(str_id) or parsed_json.get(f"ID {call_id}")

                if raw_value:
                    parsed_value = self._parse_value(str(raw_value), data_type, list_options)
                    confidence = 0.85 if parsed_value is not None else 0.0

                    results[call_id] = {
                        "value": parsed_value,
                        "confidence": confidence
                    }

            print(f"  ✅ Batch extracted {len(results)}/{len(batch_data)} values")
            return results

        except Exception as e:
            print(f"⚠️  Error in single field batch extraction: {e}")
            import traceback
            traceback.print_exc()
            return {}

    async def extract_single_field_batch_async(
        self,
        batch_data: List[Dict[str, Any]],
        description: str,
        data_type: str,
        list_options: Optional[List[str]] = None
    ) -> Dict[int, Dict[str, Any]]:
        """
        Async version of extract_single_field_batch for parallel processing

        Args:
            batch_data: List of dicts with keys: call_id, transcription
            description: Field description
            data_type: Field type
            list_options: List options for 'list' type

        Returns:
            Dict mapping call_id to {value, confidence}
        """
        import asyncio

        # Run the synchronous batch extraction in a thread pool
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(
            None,
            self.extract_single_field_batch,
            batch_data,
            description,
            data_type,
            list_options
        )

    def improve_prompt(self, user_prompt: str, data_type: str) -> str:
        """
        Improve user's prompt using AI to make it more effective for field extraction

        Args:
            user_prompt: User's original prompt/description
            data_type: Field type (text, number, boolean, list, date)

        Returns:
            Improved prompt as string
        """
        if not self.is_available():
            return user_prompt  # Return original if AI not available

        # Retry logic for API failures
        max_retries = 2
        for attempt in range(max_retries):
            try:
                # Build improvement prompt
                improvement_prompt = f"""You are an AI assistant helping to create better field extraction prompts for call transcription analysis.

The user wants to extract a field of type: {data_type}

User's original prompt:
"{user_prompt}"

Your task: Rewrite this prompt to be more clear, specific, and effective for AI-based extraction from call transcriptions.

CRITICAL: Keep the response in the SAME LANGUAGE as the original prompt above!
- If original is in Russian, improve it in Russian
- If original is in Uzbek (Latin), improve it in Uzbek
- If original is in English, improve it in English
- DO NOT translate to another language

Guidelines:
1. Make it clear and unambiguous
2. Specify what to look for in the conversation (entire conversation, client words, operator words)
3. For boolean: clearly define what constitutes "yes" vs "no" with examples
4. For numbers: specify units if relevant (e.g., "price in so'm", "score 1-10"), handle approximations
5. For lists: clarify each category with examples
6. Keep it concise (2-4 sentences)
7. Use imperative form ("Extract...", "Identify...", "Determine..." or equivalent in the language)
8. Add concrete examples when helpful

Return ONLY the improved prompt text in the SAME LANGUAGE, nothing else."""

                # Call Gemini (new SDK)
                response = self.client.models.generate_content( # type: ignore
                    model=self.model_name,
                    contents=improvement_prompt,
                    config=genai_types.GenerateContentConfig(temperature=0.7)
                )

                improved = response.text.strip()

                # Remove quotes if present
                if improved.startswith('"') and improved.endswith('"'):
                    improved = improved[1:-1]
                if improved.startswith("'") and improved.endswith("'"):
                    improved = improved[1:-1]

                return improved

            except Exception as e:
                error_msg = str(e).lower()
                is_retryable = any(keyword in error_msg for keyword in [
                    'rate', 'quota', 'timeout', '429', '503', '500'
                ])

                if is_retryable and attempt < max_retries - 1:
                    import time
                    wait_time = 3
                    print(f"⚠️  Error improving prompt (attempt {attempt + 1}/{max_retries}): {e}")
                    print(f"⚠️  Waiting {wait_time}s before retry...")
                    time.sleep(wait_time)
                    continue
                else:
                    print(f"⚠️  Error improving prompt: {e}")
                    return user_prompt  # Return original on error

        return user_prompt  # Fallback


# Global instances cache: datacenter -> AIService
_ai_services: Dict[str, AIService] = {}


def get_ai_service(user_datacenter: Optional[str] = None) -> AIService:
    """
    Get AI service instance for a specific datacenter.

    Args:
        user_datacenter: User's assigned datacenter (e.g., 'asia-south1').
                        If None, uses default datacenter.

    Returns:
        AIService instance configured for the specified datacenter
    """
    global _ai_services

    cache_key = user_datacenter or "default"

    if cache_key not in _ai_services:
        _ai_services[cache_key] = AIService(user_datacenter=user_datacenter)

    return _ai_services[cache_key]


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
