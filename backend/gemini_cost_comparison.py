#!/usr/bin/env python3
"""
Gemini Model Cost & Quality Comparison Script
Tests different models and configurations to find optimal setup
"""

import os
import json
import time
import asyncio
from typing import Dict, Any, Optional, List
from datetime import datetime
from dotenv import load_dotenv
import google.genai as genai
from google.genai import types as genai_types

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
UZS_RATE = 12800  # 1 USD = 12,800 UZS


class GeminiComparison:
    """Compare different Gemini models and configurations"""

    def __init__(self):
        if not GEMINI_API_KEY:
            raise ValueError("GEMINI_API_KEY not found")

        self.client = genai.Client(api_key=GEMINI_API_KEY)

        # Model configurations to test (ONLY 2.5 models)
        # NOTE: gemini-2.5-pro ALWAYS uses thinking mode (cannot be disabled!)
        # Thinking budget range: 128 to 32768 tokens
        self.configs = [
            {
                "name": "Pro (Minimal Thinking)",
                "model": "gemini-2.5-pro",
                "thinking_budget": 128,  # Minimum allowed thinking budget
                "input_price": 1.25,   # per 1M tokens
                "output_price": 10.00,
                "description": "Pro with minimal thinking budget (128 tokens)"
            },
            {
                "name": "Pro (Thinking 400)",
                "model": "gemini-2.5-pro",
                "thinking_budget": 400,
                "input_price": 1.25,   # Same base price
                "output_price": 10.00,
                "description": "Pro with deep thinking (400 token budget)"
            },
            {
                "name": "Flash 2.5",
                "model": "gemini-2.5-flash",
                "thinking_budget": None,  # Flash doesn't use thinking_config
                "input_price": 0.075,
                "output_price": 0.30,
                "description": "Latest Flash model - fast & cheap, no thinking"
            }
        ]

    def find_test_call(self) -> Optional[Dict]:
        """Find a ~3 minute call from database"""
        import sqlite3

        db_path = os.path.join(os.path.dirname(__file__), '..', 'main.db')

        try:
            conn = sqlite3.connect(db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            # Find calls with audio between 2-4 minutes (120-240 seconds)
            cursor.execute("""
                SELECT id, audio_url, transcription, created_at, responsible_user_id
                FROM calls
                WHERE audio_url IS NOT NULL
                  AND audio_url != ''
                  AND LENGTH(transcription) > 500
                ORDER BY id DESC
                LIMIT 100
            """)

            calls = cursor.fetchall()

            # Find one with ~3 min duration
            for call in calls:
                duration = self._extract_duration_from_url(call['audio_url'])
                if 120 <= duration <= 240:  # 2-4 minutes
                    print(f"✅ Found test call #{call['id']} - Duration: {duration}s ({duration/60:.1f} min)")
                    return dict(call)

            # Fallback: use any recent call with transcription
            if calls:
                call = calls[0]
                duration = self._extract_duration_from_url(call['audio_url'])
                print(f"⚠️  Using call #{call['id']} - Duration: {duration}s ({duration/60:.1f} min)")
                return dict(call)

            print("❌ No suitable calls found in database")
            return None

        except Exception as e:
            print(f"❌ Database error: {e}")
            return None
        finally:
            conn.close()

    def _extract_duration_from_url(self, audio_url: str) -> int:
        """Extract audio duration from AmoCRM URL"""
        try:
            import base64

            if '_' in audio_url:
                base64_part = audio_url.split('/')[-2].split('_')[0]
            else:
                base64_part = audio_url.split('/')[-2].split('=')[0]

            decoded = base64.b64decode(base64_part + '==')
            data = json.loads(decoded)
            return data.get('d', 0)
        except:
            return 0

    async def download_audio(self, url: str) -> Optional[str]:
        """Download audio file temporarily"""
        import httpx
        import tempfile

        try:
            print(f"  📥 Downloading audio...")
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.get(url)

                if response.status_code == 200:
                    # Save to temp file
                    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.mp3')
                    temp_file.write(response.content)
                    temp_file.close()
                    print(f"  ✅ Downloaded: {len(response.content)/1024:.1f} KB")
                    return temp_file.name
                else:
                    print(f"  ❌ Download failed: {response.status_code}")
                    return None
        except Exception as e:
            print(f"  ❌ Download error: {e}")
            return None

    async def test_transcription(
        self,
        config: Dict,
        audio_path: str,
        audio_duration: int
    ) -> Dict[str, Any]:
        """Test transcription with specific model config"""

        print(f"\n{'='*70}")
        print(f"Testing: {config['name']}")
        print(f"Model: {config['model']}")
        print(f"Thinking Budget: {config['thinking_budget']}")
        print(f"{'='*70}")

        try:
            # Read audio
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            # Transcription prompt
            prompt = """Transcribe this phone conversation in this EXACT format:
Operator (00:10-00:12): message text
Client (00:12-00:16): message text

IMPORTANT:
- Plain text with line breaks only
- NO JSON, arrays, or dictionaries
- Each line: Speaker (time): text"""

            # Build config
            # Pro requires thinking_config, Flash doesn't support it
            if config['thinking_budget'] is not None:
                gen_config = genai_types.GenerateContentConfig(
                    temperature=0,
                    thinking_config={'thinking_budget': config['thinking_budget']}
                )
            else:
                gen_config = genai_types.GenerateContentConfig(temperature=0)

            # Time the request
            start_time = time.time()

            # Call API
            response = await asyncio.to_thread(
                self.client.models.generate_content,
                model=config['model'],
                contents=[
                    prompt,
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type="audio/mp3"
                    )
                ],
                config=gen_config
            )

            elapsed_time = time.time() - start_time

            transcription = response.text.strip()

            # Get usage metadata
            usage = response.usage_metadata

            # Print ALL metadata attributes
            print(f"\n📊 METADATA DUMP:")
            for attr in dir(usage):
                if not attr.startswith('_'):
                    val = getattr(usage, attr, None)
                    if val is not None and not callable(val):
                        print(f"  {attr}: {val}")

            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (input_tokens + output_tokens)

            # Check for thinking tokens
            thinking_tokens = (
                getattr(usage, 'thoughts_token_count', 0) or
                getattr(usage, 'thinking_token_count', 0) or
                getattr(usage, 'cached_content_token_count', 0)
            )

            # Calculate cost
            input_cost_usd = (input_tokens / 1_000_000) * config['input_price']
            output_cost_usd = (output_tokens / 1_000_000) * config['output_price']
            total_cost_usd = input_cost_usd + output_cost_usd
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            result = {
                "config_name": config['name'],
                "model": config['model'],
                "thinking_budget": config['thinking_budget'],
                "success": True,
                "transcription": transcription,
                "transcription_length": len(transcription),
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": total_tokens,
                "thinking_tokens": thinking_tokens,
                "input_cost_usd": input_cost_usd,
                "output_cost_usd": output_cost_usd,
                "total_cost_usd": total_cost_usd,
                "total_cost_uzs": total_cost_uzs,
                "elapsed_time": elapsed_time,
                "audio_duration": audio_duration
            }

            print(f"\n✅ RESULTS:")
            print(f"  Transcription: {len(transcription)} chars")
            print(f"  Input tokens: {input_tokens:,}")
            print(f"  Output tokens: {output_tokens:,}")
            print(f"  Total tokens: {total_tokens:,}")
            if thinking_tokens:
                print(f"  💭 Thinking tokens: {thinking_tokens:,}")
            print(f"  Cost: {total_cost_uzs:,} so'm (${total_cost_usd:.6f})")
            print(f"  Time: {elapsed_time:.1f}s")

            return result

        except Exception as e:
            print(f"❌ Error: {e}")
            import traceback
            traceback.print_exc()

            return {
                "config_name": config['name'],
                "model": config['model'],
                "success": False,
                "error": str(e)
            }

    async def test_column_extraction(
        self,
        config: Dict,
        transcription: str
    ) -> Dict[str, Any]:
        """Test column extraction with Flash model"""

        print(f"\n  🔍 Testing column extraction with {config['model']}...")

        try:
            # Get active columns from database
            import sqlite3
            db_path = os.path.join(os.path.dirname(__file__), '..', 'main.db')
            conn = sqlite3.connect(db_path)
            cursor = conn.cursor()

            cursor.execute("""
                SELECT column_name, description, data_type, list_options
                FROM dynamic_columns
                WHERE is_active = 1
                ORDER BY created_at
            """)
            columns = cursor.fetchall()
            conn.close()

            # Build extraction prompt (same as production)
            columns_json = {}
            for col_name, desc, data_type, list_opts in columns:
                columns_json[col_name] = {
                    "description": desc,
                    "type": data_type
                }
                if list_opts:
                    columns_json[col_name]["options"] = json.loads(list_opts)

            prompt = f"""Analyze this call transcription and extract ALL fields in JSON format.

TRANSCRIPTION:
{transcription}

FIELDS TO EXTRACT:
{json.dumps(columns_json, ensure_ascii=False, indent=2)}

CRITICAL INSTRUCTIONS:
1. Read the ENTIRE transcription
2. Extract each field's value
3. Return ONLY valid JSON
4. If field not found, use null
5. For boolean: use "Да" or "Нет"

Return JSON only:"""

            start_time = time.time()

            # Use Flash for extraction (cheaper)
            response = self.client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config=genai_types.GenerateContentConfig(temperature=0)
            )

            elapsed = time.time() - start_time

            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            total_tokens = usage.total_token_count or (input_tokens + output_tokens)

            # Flash pricing
            input_cost = (input_tokens / 1_000_000) * 0.075
            output_cost = (output_tokens / 1_000_000) * 0.30
            total_cost_usd = input_cost + output_cost
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            # Parse response
            response_text = response.text.strip()
            if response_text.startswith('```json'):
                response_text = response_text[7:-3]
            elif response_text.startswith('```'):
                response_text = response_text[3:-3]

            extracted = json.loads(response_text)

            print(f"  ✅ Extracted {len(extracted)} fields")
            print(f"  Cost: {total_cost_uzs} so'm")

            return {
                "success": True,
                "extracted_count": len(extracted),
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": total_tokens,
                "cost_usd": total_cost_usd,
                "cost_uzs": total_cost_uzs,
                "elapsed_time": elapsed
            }

        except Exception as e:
            print(f"  ❌ Extraction error: {e}")
            return {
                "success": False,
                "error": str(e)
            }

    def generate_report(self, results: List[Dict]) -> str:
        """Generate comparison report"""

        report = []
        report.append("\n" + "="*100)
        report.append("GEMINI MODEL COMPARISON REPORT")
        report.append(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        report.append("="*100 + "\n")

        # Successful results only
        successful = [r for r in results if r.get('success')]

        if not successful:
            report.append("❌ No successful tests!")
            return "\n".join(report)

        # Summary table
        report.append("TRANSCRIPTION COMPARISON:")
        report.append("-" * 100)
        report.append(f"{'Model':<25} {'Time':<10} {'Tokens':<15} {'Cost (UZS)':<15} {'Cost (USD)':<15} {'$/min':<10}")
        report.append("-" * 100)

        for r in successful:
            audio_min = r['audio_duration'] / 60
            cost_per_min = r['total_cost_usd'] / audio_min if audio_min > 0 else 0

            report.append(
                f"{r['config_name']:<25} "
                f"{r['elapsed_time']:<10.1f} "
                f"{r['total_tokens']:<15,} "
                f"{r['total_cost_uzs']:<15,} "
                f"${r['total_cost_usd']:<14.6f} "
                f"${cost_per_min:<10.4f}"
            )

        report.append("-" * 100)

        # Cost comparison
        report.append("\n\nCOST ANALYSIS (for 500 calls):")
        report.append("-" * 100)

        for r in successful:
            cost_500_uzs = r['total_cost_uzs'] * 500
            cost_500_usd = r['total_cost_usd'] * 500

            report.append(f"{r['config_name']:<25} {cost_500_uzs:>15,} so'm  (${cost_500_usd:>8.2f})")

        # Find cheapest and fastest
        cheapest = min(successful, key=lambda x: x['total_cost_usd'])
        fastest = min(successful, key=lambda x: x['elapsed_time'])

        report.append("\n\nRECOMMENDATIONS:")
        report.append("-" * 100)
        report.append(f"💰 CHEAPEST: {cheapest['config_name']}")
        report.append(f"   Cost: {cheapest['total_cost_uzs']:,} so'm per call")
        report.append(f"   For 500 calls: {cheapest['total_cost_uzs'] * 500:,} so'm (${cheapest['total_cost_usd'] * 500:.2f})")

        report.append(f"\n⚡ FASTEST: {fastest['config_name']}")
        report.append(f"   Time: {fastest['elapsed_time']:.1f}s per call")

        # Quality note
        report.append("\n\n📋 QUALITY ASSESSMENT:")
        report.append("-" * 100)
        report.append("Transcription lengths (longer = more detailed):")
        for r in sorted(successful, key=lambda x: x['transcription_length'], reverse=True):
            report.append(f"  {r['config_name']:<25} {r['transcription_length']:,} characters")

        # Token analysis
        report.append("\n\n🔢 TOKEN ANALYSIS:")
        report.append("-" * 100)
        for r in successful:
            if r.get('thinking_tokens'):
                report.append(f"{r['config_name']:<25} Input: {r['input_tokens']:,} | Output: {r['output_tokens']:,} | Thinking: {r['thinking_tokens']:,}")
            else:
                report.append(f"{r['config_name']:<25} Input: {r['input_tokens']:,} | Output: {r['output_tokens']:,}")

        # Full transcriptions
        report.append("\n\n📝 FULL TRANSCRIPTIONS:")
        report.append("="*100)
        for r in successful:
            report.append(f"\n{'='*100}")
            report.append(f"MODEL: {r['config_name']}")
            report.append(f"Length: {r['transcription_length']:,} characters")
            report.append(f"{'='*100}")
            report.append(r['transcription'])
            report.append("")

        report.append("\n" + "="*100)

        return "\n".join(report)

    async def run_comparison(self):
        """Run full comparison test"""

        print("\n🚀 Starting Gemini Model Comparison")
        print("="*70)

        # Find test call
        call = self.find_test_call()
        if not call:
            print("❌ No test call found")
            return

        audio_duration = self._extract_duration_from_url(call['audio_url'])
        print(f"\n📞 Test Call: #{call['id']}")
        print(f"   Duration: {audio_duration}s ({audio_duration/60:.1f} min)")
        print(f"   Existing transcription: {len(call['transcription'])} chars")

        # Download audio
        audio_path = await self.download_audio(call['audio_url'])
        if not audio_path:
            print("❌ Failed to download audio")
            return

        try:
            results = []

            # Test each configuration
            for config in self.configs:
                result = await self.test_transcription(config, audio_path, audio_duration)
                results.append(result)

                # Test column extraction with successful transcription
                if result.get('success') and result.get('transcription'):
                    extraction = await self.test_column_extraction(
                        config,
                        result['transcription']
                    )
                    result['extraction'] = extraction

                # Small delay between tests
                await asyncio.sleep(2)

            # Generate and display report
            report = self.generate_report(results)
            print(report)

            # Save report
            report_file = f"gemini_comparison_{int(time.time())}.txt"
            with open(report_file, 'w', encoding='utf-8') as f:
                f.write(report)
            print(f"\n📄 Report saved: {report_file}")

            # Save raw data as JSON
            json_file = f"gemini_comparison_{int(time.time())}.json"
            with open(json_file, 'w', encoding='utf-8') as f:
                json.dump(results, f, ensure_ascii=False, indent=2, default=str)
            print(f"📄 Raw data saved: {json_file}")

        finally:
            # Cleanup
            if os.path.exists(audio_path):
                os.unlink(audio_path)


async def main():
    """Main entry point"""
    comparison = GeminiComparison()
    await comparison.run_comparison()


if __name__ == "__main__":
    asyncio.run(main())
