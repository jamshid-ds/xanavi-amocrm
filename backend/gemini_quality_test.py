#!/usr/bin/env python3
"""
Gemini Quality Test: Pro vs Flash on 10 Real Calls
Tests column extraction accuracy to determine which model is better
"""

import os
import json
import time
import asyncio
import sqlite3
from typing import Dict, Any, List, Optional
from datetime import datetime
from dotenv import load_dotenv
import google.genai as genai
from google.genai import types as genai_types

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
UZS_RATE = 12800


class QualityComparison:
    """Compare Pro vs Flash on real calls"""

    def __init__(self):
        if not GEMINI_API_KEY:
            raise ValueError("GEMINI_API_KEY not found")

        self.client = genai.Client(api_key=GEMINI_API_KEY)
        self.db_path = os.path.join(os.path.dirname(__file__), '..', 'main.db')

    def get_test_calls(self, limit: int = 10) -> List[Dict]:
        """Get diverse test calls from database"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        # Get 10 recent calls with audio and transcription
        cursor.execute("""
            SELECT id, audio_url, transcription, created_at,
                   phone_number, responsible_user_id
            FROM calls
            WHERE audio_url IS NOT NULL
              AND audio_url != ''
              AND transcription IS NOT NULL
              AND LENGTH(transcription) > 300
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))

        calls = [dict(row) for row in cursor.fetchall()]
        conn.close()

        print(f"✅ Found {len(calls)} test calls")
        return calls

    def get_active_columns(self) -> List[Dict]:
        """Get active columns for extraction"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        cursor.execute("""
            SELECT column_name, description, data_type, list_options
            FROM dynamic_columns
            WHERE is_active = 1
            ORDER BY created_at
        """)

        columns = []
        for row in cursor.fetchall():
            col = {
                "column_name": row[0],
                "description": row[1],
                "data_type": row[2]
            }
            if row[3]:
                col["list_options"] = json.loads(row[3])
            columns.append(col)

        conn.close()
        return columns

    async def download_audio(self, url: str) -> Optional[str]:
        """Download audio file"""
        import httpx
        import tempfile

        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.get(url)
                if response.status_code == 200:
                    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.mp3')
                    temp_file.write(response.content)
                    temp_file.close()
                    return temp_file.name
        except Exception as e:
            print(f"  ❌ Download error: {e}")
        return None

    async def test_transcription(
        self,
        model_name: str,
        model_config: str,
        audio_path: str
    ) -> Dict[str, Any]:
        """Test transcription with specific model"""

        try:
            with open(audio_path, 'rb') as f:
                audio_data = f.read()

            prompt = """Transcribe this phone conversation in this EXACT format:
Operator (00:10-00:12): message text
Client (00:12-00:16): message text

IMPORTANT:
- Plain text with line breaks only
- NO JSON, arrays, or dictionaries
- Each line: Speaker (time): text"""

            # Build config
            if model_name == "gemini-2.5-pro":
                gen_config = genai_types.GenerateContentConfig(
                    temperature=0,
                    thinking_config={'thinking_budget': 400}
                )
            else:
                gen_config = genai_types.GenerateContentConfig(temperature=0)

            start_time = time.time()

            response = await asyncio.to_thread(
                self.client.models.generate_content,
                model=model_name,
                contents=[
                    prompt,
                    genai_types.Part.from_bytes(
                        data=audio_data,
                        mime_type="audio/mp3"
                    )
                ],
                config=gen_config
            )

            elapsed = time.time() - start_time
            transcription = response.text.strip()
            usage = response.usage_metadata

            # Calculate cost
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            thinking_tokens = getattr(usage, 'thoughts_token_count', 0) or 0

            if model_name == "gemini-2.5-pro":
                input_cost = (input_tokens / 1_000_000) * 1.25
                output_cost = (output_tokens / 1_000_000) * 10.00
            else:
                input_cost = (input_tokens / 1_000_000) * 0.075
                output_cost = (output_tokens / 1_000_000) * 0.30

            total_cost_usd = input_cost + output_cost
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            return {
                "success": True,
                "transcription": transcription,
                "transcription_length": len(transcription),
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "thinking_tokens": thinking_tokens,
                "cost_usd": total_cost_usd,
                "cost_uzs": total_cost_uzs,
                "elapsed_time": elapsed
            }

        except Exception as e:
            print(f"  ❌ Transcription error: {e}")
            return {
                "success": False,
                "error": str(e)
            }

    async def extract_columns(
        self,
        model_name: str,
        transcription: str,
        columns: List[Dict]
    ) -> Dict[str, Any]:
        """Extract columns from transcription"""

        try:
            # Build columns JSON
            columns_json = {}
            for col in columns:
                columns_json[col['column_name']] = {
                    "description": col['description'],
                    "type": col['data_type']
                }
                if 'list_options' in col:
                    columns_json[col['column_name']]["options"] = col['list_options']

            prompt = f"""Analyze this call transcription and extract ALL fields in JSON format.

TRANSCRIPTION:
{transcription}

FIELDS TO EXTRACT:
{json.dumps(columns_json, ensure_ascii=False, indent=2)}

CRITICAL INSTRUCTIONS:
1. Read the ENTIRE transcription carefully
2. Extract each field's value accurately
3. Return ONLY valid JSON
4. If field not found, use null
5. For boolean: use "Да" or "Нет"
6. For numbers: extract exact values mentioned

Return JSON only:"""

            start_time = time.time()

            # Build config based on model
            if model_name == "gemini-2.5-pro":
                gen_config = genai_types.GenerateContentConfig(
                    temperature=0,
                    thinking_config={'thinking_budget': 400}
                )
            else:
                gen_config = genai_types.GenerateContentConfig(temperature=0)

            response = self.client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=gen_config
            )

            elapsed = time.time() - start_time

            # Parse response
            response_text = response.text.strip()
            if response_text.startswith('```json'):
                response_text = response_text[7:-3]
            elif response_text.startswith('```'):
                response_text = response_text[3:-3]

            extracted = json.loads(response_text)

            # Calculate cost
            usage = response.usage_metadata
            input_tokens = usage.prompt_token_count or 0
            output_tokens = usage.candidates_token_count or 0
            thinking_tokens = getattr(usage, 'thoughts_token_count', 0) or 0

            if model_name == "gemini-2.5-pro":
                input_cost = (input_tokens / 1_000_000) * 1.25
                output_cost = (output_tokens / 1_000_000) * 10.00
            else:
                input_cost = (input_tokens / 1_000_000) * 0.075
                output_cost = (output_tokens / 1_000_000) * 0.30

            total_cost_usd = input_cost + output_cost
            total_cost_uzs = int(total_cost_usd * UZS_RATE)

            return {
                "success": True,
                "extracted": extracted,
                "extracted_count": len(extracted),
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "thinking_tokens": thinking_tokens,
                "cost_usd": total_cost_usd,
                "cost_uzs": total_cost_uzs,
                "elapsed_time": elapsed
            }

        except Exception as e:
            print(f"  ❌ Extraction error: {e}")
            import traceback
            traceback.print_exc()
            return {
                "success": False,
                "error": str(e)
            }

    async def test_call(
        self,
        call: Dict,
        call_num: int,
        columns: List[Dict]
    ) -> Dict[str, Any]:
        """Test single call with both models"""

        print(f"\n{'='*80}")
        print(f"CALL #{call_num}: ID {call['id']}")
        print(f"Transcription preview: {call['transcription'][:100]}...")
        print(f"{'='*80}")

        # Download audio
        print(f"  📥 Downloading audio...")
        audio_path = await self.download_audio(call['audio_url'])
        if not audio_path:
            return {"call_id": call['id'], "error": "Failed to download audio"}

        try:
            results = {
                "call_id": call['id'],
                "original_transcription": call['transcription'],
                "models": {}
            }

            # Test Pro
            print(f"\n  🧠 Testing PRO model...")
            pro_trans = await self.test_transcription(
                "gemini-2.5-pro",
                "thinking 400",
                audio_path
            )

            if pro_trans['success']:
                print(f"    ✅ Transcription: {pro_trans['transcription_length']} chars, {pro_trans['cost_uzs']} so'm")

                pro_extract = await self.extract_columns(
                    "gemini-2.5-pro",
                    pro_trans['transcription'],
                    columns
                )

                if pro_extract['success']:
                    print(f"    ✅ Extraction: {pro_extract['extracted_count']} fields, {pro_extract['cost_uzs']} so'm")

                results['models']['pro'] = {
                    "transcription": pro_trans,
                    "extraction": pro_extract
                }

            # Test Flash
            print(f"\n  ⚡ Testing FLASH model...")
            flash_trans = await self.test_transcription(
                "gemini-2.5-flash",
                "standard",
                audio_path
            )

            if flash_trans['success']:
                print(f"    ✅ Transcription: {flash_trans['transcription_length']} chars, {flash_trans['cost_uzs']} so'm")

                flash_extract = await self.extract_columns(
                    "gemini-2.5-flash",
                    flash_trans['transcription'],
                    columns
                )

                if flash_extract['success']:
                    print(f"    ✅ Extraction: {flash_extract['extracted_count']} fields, {flash_extract['cost_uzs']} so'm")

                results['models']['flash'] = {
                    "transcription": flash_trans,
                    "extraction": flash_extract
                }

            return results

        finally:
            # Cleanup
            if os.path.exists(audio_path):
                os.unlink(audio_path)

    def generate_report(
        self,
        results: List[Dict],
        columns: List[Dict]
    ) -> str:
        """Generate detailed comparison report"""

        report = []
        report.append("\n" + "="*100)
        report.append("GEMINI QUALITY TEST: PRO vs FLASH (10 CALLS)")
        report.append(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        report.append("="*100 + "\n")

        # Summary statistics
        pro_total_cost = 0
        flash_total_cost = 0
        pro_success = 0
        flash_success = 0

        for r in results:
            if 'pro' in r.get('models', {}):
                pro_trans = r['models']['pro'].get('transcription', {})
                pro_extract = r['models']['pro'].get('extraction', {})
                if pro_trans.get('success') and pro_extract.get('success'):
                    pro_total_cost += pro_trans.get('cost_uzs', 0) + pro_extract.get('cost_uzs', 0)
                    pro_success += 1

            if 'flash' in r.get('models', {}):
                flash_trans = r['models']['flash'].get('transcription', {})
                flash_extract = r['models']['flash'].get('extraction', {})
                if flash_trans.get('success') and flash_extract.get('success'):
                    flash_total_cost += flash_trans.get('cost_uzs', 0) + flash_extract.get('cost_uzs', 0)
                    flash_success += 1

        # Cost summary
        report.append("💰 COST SUMMARY:")
        report.append("-" * 100)
        report.append(f"PRO (Thinking 400):  {pro_total_cost:,} so'm for {pro_success} calls")
        report.append(f"FLASH 2.5:           {flash_total_cost:,} so'm for {flash_success} calls")
        report.append(f"Savings with Flash:  {pro_total_cost - flash_total_cost:,} so'm ({((pro_total_cost - flash_total_cost) / pro_total_cost * 100):.1f}%)")
        report.append("")

        # Detailed call-by-call comparison
        report.append("\n📊 CALL-BY-CALL COMPARISON:")
        report.append("="*100)

        for i, r in enumerate(results, 1):
            report.append(f"\n{'='*100}")
            report.append(f"CALL #{i} (ID: {r['call_id']})")
            report.append(f"{'='*100}")

            if 'pro' in r.get('models', {}) and 'flash' in r.get('models', {}):
                pro_trans = r['models']['pro']['transcription']
                flash_trans = r['models']['flash']['transcription']
                pro_extract = r['models']['pro']['extraction']
                flash_extract = r['models']['flash']['extraction']

                # Transcription comparison
                report.append("\n📝 TRANSCRIPTION:")
                report.append(f"  PRO:   {pro_trans.get('transcription_length', 0):,} chars, {pro_trans.get('cost_uzs', 0)} so'm, {pro_trans.get('elapsed_time', 0):.1f}s")
                report.append(f"  FLASH: {flash_trans.get('transcription_length', 0):,} chars, {flash_trans.get('cost_uzs', 0)} so'm, {flash_trans.get('elapsed_time', 0):.1f}s")

                # Column extraction comparison
                report.append("\n🔍 COLUMN EXTRACTION:")
                report.append(f"  PRO:   {pro_extract.get('extracted_count', 0)} fields, {pro_extract.get('cost_uzs', 0)} so'm")
                report.append(f"  FLASH: {flash_extract.get('extracted_count', 0)} fields, {flash_extract.get('cost_uzs', 0)} so'm")

                # Compare extracted values
                if pro_extract.get('success') and flash_extract.get('success'):
                    pro_data = pro_extract.get('extracted', {})
                    flash_data = flash_extract.get('extracted', {})

                    differences = []
                    for col in columns:
                        col_name = col['column_name']
                        pro_val = pro_data.get(col_name)
                        flash_val = flash_data.get(col_name)

                        if pro_val != flash_val:
                            differences.append({
                                "column": col_name,
                                "pro": pro_val,
                                "flash": flash_val
                            })

                    if differences:
                        report.append("\n⚠️  DIFFERENCES IN EXTRACTED VALUES:")
                        for diff in differences:
                            report.append(f"  • {diff['column']}:")
                            report.append(f"      PRO:   {diff['pro']}")
                            report.append(f"      FLASH: {diff['flash']}")
                    else:
                        report.append("\n✅ All extracted values are IDENTICAL!")

        report.append("\n" + "="*100)
        return "\n".join(report)

    async def run_test(self):
        """Run full quality test"""

        print("\n🚀 Starting Gemini Quality Test: Pro vs Flash")
        print("="*80)

        # Get test calls
        calls = self.get_test_calls(10)
        if not calls:
            print("❌ No test calls found")
            return

        # Get columns
        columns = self.get_active_columns()
        print(f"✅ Testing {len(columns)} active columns\n")

        # Test each call
        results = []
        for i, call in enumerate(calls, 1):
            result = await self.test_call(call, i, columns)
            results.append(result)

            # Small delay between calls
            await asyncio.sleep(1)

        # Generate report
        report = self.generate_report(results, columns)
        print(report)

        # Save report
        timestamp = int(time.time())
        report_file = f"gemini_quality_test_{timestamp}.txt"
        with open(report_file, 'w', encoding='utf-8') as f:
            f.write(report)
        print(f"\n📄 Report saved: {report_file}")

        # Save raw data
        json_file = f"gemini_quality_test_{timestamp}.json"
        with open(json_file, 'w', encoding='utf-8') as f:
            json.dump(results, f, ensure_ascii=False, indent=2, default=str)
        print(f"📄 Raw data saved: {json_file}")


async def main():
    """Main entry point"""
    test = QualityComparison()
    await test.run_test()


if __name__ == "__main__":
    asyncio.run(main())
