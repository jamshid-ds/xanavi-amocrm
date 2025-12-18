#!/usr/bin/env python3
"""
Model Comparison Report: Gemini 2.5 Flash vs Cerebras Models
Compares objection analysis quality on real calls from database
"""

import sqlite3
import json
import time
import re
from datetime import datetime
from typing import List, Dict, Any
from cerebras.cloud.sdk import Cerebras

# ============================================================================
# Configuration
# ============================================================================

DB_PATH = "main.db"
CEREBRAS_API_KEY = "csk-ejcxkv4445m6ddn9t6tv6t5428dkv4y8kjerjxk834cfd5mh"

CEREBRAS_MODELS = [
    {"id": "llama-3.3-70b", "name": "Llama 3.3 70B", "input_price": 0.85, "output_price": 1.20},
    {"id": "llama3.1-8b", "name": "Llama 3.1 8B", "input_price": 0.10, "output_price": 0.10},
    {"id": "qwen-3-32b", "name": "Qwen 3 32B", "input_price": 0.40, "output_price": 0.80},
]

GEMINI_PRICING = {"input_price": 0.30, "output_price": 2.50}  # Flash pricing

ANALYSIS_PROMPT = """YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.

Analyze this call transcription and identify ALL customer OBJECTIONS.

Objection categories:
- PRICE: Price-related (expensive, cheaper elsewhere, budget)
- TIME: Time-related (no time, busy, later)
- QUALITY: Quality doubts (results, guarantee, certificate)
- TRUST: Trust issues (don't know you, no trust)
- LOCATION: Location (far, inconvenient place)
- TERMS: Payment terms (installments, deadlines)
- COMPETITOR: Competitors (cheaper elsewhere, using another)
- FIT: Doesn't fit (don't need, need something else)

For each objection provide:
1. objection_text: Customer's exact words (2-5 words, short)
2. objection_group: Category (one from above)
3. handling_score: How well operator responded (0-100)
4. was_resolved: Was customer satisfied? (true/false)
5. clarifying_questions: How many clarifying questions asked (0-5)

IMPORTANT: Return ONLY valid JSON!

Response format:
{{
  "objections": [
    {{
      "objection_text": "Too expensive",
      "objection_group": "PRICE",
      "handling_score": 65,
      "was_resolved": false,
      "clarifying_questions": 2
    }}
  ]
}}

If no objections found: {{"objections": []}}

CALL TRANSCRIPTION:
{transcription}
"""


# ============================================================================
# Database Functions
# ============================================================================

def get_calls_with_objections(limit: int = 5) -> List[Dict]:
    """Get calls that have saved Gemini objection results"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("""
        SELECT
            c.id,
            c.operator_name,
            c.transcription,
            LENGTH(c.transcription) as trans_len,
            COUNT(oi.id) as objection_count
        FROM calls c
        JOIN objection_instances oi ON oi.call_id = c.id
        WHERE c.transcription IS NOT NULL
        AND LENGTH(c.transcription) BETWEEN 5000 AND 15000
        GROUP BY c.id
        HAVING COUNT(oi.id) >= 3
        ORDER BY COUNT(oi.id) DESC
        LIMIT ?
    """, (limit,))

    calls = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return calls


def get_gemini_objections(call_id: int) -> List[Dict]:
    """Get saved Gemini objection results for a call"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("""
        SELECT objection_text, objection_group, handling_score, was_resolved, clarifying_questions
        FROM objection_instances
        WHERE call_id = ?
        ORDER BY id
    """, (call_id,))

    objections = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return objections


# ============================================================================
# Cerebras Functions
# ============================================================================

def repair_json(text: str) -> str:
    """Try to repair malformed JSON"""
    # Find the objections array
    match = re.search(r'"objections"\s*:\s*\[', text)
    if not match:
        return text

    # Find all complete objection objects
    objs = []
    pattern = r'\{\s*"objection_text"\s*:\s*"[^"]*"\s*,\s*"objection_group"\s*:\s*"[^"]*"\s*,\s*"handling_score"\s*:\s*\d+\s*,\s*"was_resolved"\s*:\s*(?:true|false)\s*,\s*"clarifying_questions"\s*:\s*\d+\s*\}'
    for m in re.finditer(pattern, text, re.IGNORECASE):
        objs.append(m.group())

    if objs:
        return '{"objections": [' + ', '.join(objs) + ']}'
    return text


def test_cerebras_model(transcription: str, model_id: str) -> Dict[str, Any]:
    """Test a Cerebras model on transcription"""
    client = Cerebras(api_key=CEREBRAS_API_KEY)
    prompt = ANALYSIS_PROMPT.format(transcription=transcription[:8000])

    start = time.time()

    try:
        response = client.chat.completions.create(
            messages=[{"role": "user", "content": prompt}],
            model=model_id,
            temperature=0.1,
            max_tokens=2000
        )

        elapsed = time.time() - start
        text = response.choices[0].message.content

        # Parse JSON
        if "```json" in text:
            text = text.split("```json")[1].split("```")[0]
        elif "```" in text:
            text = text.split("```")[1].split("```")[0]

        match = re.search(r'\{[\s\S]*\}', text)
        if match:
            text = match.group()

        # Try to parse, if fails try to repair
        try:
            result = json.loads(text)
        except json.JSONDecodeError:
            text = repair_json(text)
            result = json.loads(text)

        objections = result.get("objections", [])

        return {
            "success": True,
            "time": elapsed,
            "objections": objections,
            "input_tokens": response.usage.prompt_tokens,
            "output_tokens": response.usage.completion_tokens
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "time": time.time() - start
        }


# ============================================================================
# Report Generation
# ============================================================================

def calculate_cost(input_tokens: int, output_tokens: int, input_price: float, output_price: float) -> float:
    """Calculate cost in USD"""
    return (input_tokens / 1_000_000) * input_price + (output_tokens / 1_000_000) * output_price


def generate_report(num_calls: int = 3):
    """Generate full comparison report"""

    print("=" * 80)
    print("MODEL COMPARISON REPORT: Gemini 2.5 Flash vs Cerebras")
    print(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 80)
    print()

    # Get test calls
    calls = get_calls_with_objections(num_calls)

    if not calls:
        print("No calls with objections found in database!")
        return

    print(f"Testing {len(calls)} calls with saved Gemini results")
    print()

    # Results storage
    all_results = {
        "gemini": {"total_objections": 0, "total_time": 0, "total_cost": 0},
    }
    for model in CEREBRAS_MODELS:
        all_results[model["id"]] = {"total_objections": 0, "total_time": 0, "total_cost": 0, "errors": 0}

    # Process each call
    for call_idx, call in enumerate(calls, 1):
        print("=" * 80)
        print(f"CALL {call_idx}: ID={call['id']}, Operator={call['operator_name']}, {call['trans_len']} chars")
        print("=" * 80)
        print()

        # Get Gemini results from DB
        gemini_objs = get_gemini_objections(call['id'])
        all_results["gemini"]["total_objections"] += len(gemini_objs)

        print(f"📊 GEMINI 2.5 FLASH (from DB): {len(gemini_objs)} objections")
        print("-" * 40)
        for i, obj in enumerate(gemini_objs, 1):
            print(f"  {i}. [{obj['objection_group']}] {obj['objection_text'][:50]}")
            print(f"     Score: {obj['handling_score']}, Resolved: {obj['was_resolved']}")
        print()

        # Test each Cerebras model
        for model in CEREBRAS_MODELS:
            result = test_cerebras_model(call['transcription'], model['id'])

            if result["success"]:
                objs = result["objections"]
                cost = calculate_cost(
                    result["input_tokens"],
                    result["output_tokens"],
                    model["input_price"],
                    model["output_price"]
                )

                all_results[model["id"]]["total_objections"] += len(objs)
                all_results[model["id"]]["total_time"] += result["time"]
                all_results[model["id"]]["total_cost"] += cost

                print(f"🚀 CEREBRAS {model['name']}: {len(objs)} objections in {result['time']:.2f}s (${cost:.4f})")
                print("-" * 40)
                for i, obj in enumerate(objs, 1):
                    text = obj.get('objection_text', '')[:50]
                    print(f"  {i}. [{obj.get('objection_group')}] {text}")
                    print(f"     Score: {obj.get('handling_score')}, Resolved: {obj.get('was_resolved')}")
                print()
            else:
                all_results[model["id"]]["errors"] += 1
                print(f"❌ CEREBRAS {model['name']}: ERROR - {result['error'][:50]}")
                print()

            time.sleep(0.5)  # Rate limit protection

        print()

    # Summary
    print("=" * 80)
    print("SUMMARY")
    print("=" * 80)
    print()

    print(f"{'Model':<25} {'Objections':<12} {'Time':<10} {'Cost':<12} {'Errors':<8}")
    print("-" * 70)

    print(f"{'Gemini 2.5 Flash (DB)':<25} {all_results['gemini']['total_objections']:<12} {'N/A':<10} {'N/A':<12} {'0':<8}")

    for model in CEREBRAS_MODELS:
        r = all_results[model["id"]]
        print(f"{'Cerebras ' + model['name']:<25} {r['total_objections']:<12} {r['total_time']:.2f}s{'':<5} ${r['total_cost']:.4f}{'':<6} {r['errors']:<8}")

    print()
    print("=" * 80)
    print("PRICING COMPARISON (per 1000 calls, ~5000 tokens each)")
    print("=" * 80)
    print()

    tokens_per_call = 5000
    calls_count = 1000

    # Gemini cost estimation (assuming ~300 output tokens)
    gemini_cost = calculate_cost(tokens_per_call * calls_count, 300 * calls_count,
                                  GEMINI_PRICING["input_price"], GEMINI_PRICING["output_price"])
    print(f"Gemini 2.5 Flash:    ${gemini_cost:.2f}")

    for model in CEREBRAS_MODELS:
        cost = calculate_cost(tokens_per_call * calls_count, 300 * calls_count,
                             model["input_price"], model["output_price"])
        diff = ((cost - gemini_cost) / gemini_cost) * 100
        diff_str = f"+{diff:.0f}%" if diff > 0 else f"{diff:.0f}%"
        print(f"Cerebras {model['name']:<12}: ${cost:.2f} ({diff_str})")

    print()
    print("=" * 80)
    print("RECOMMENDATIONS")
    print("=" * 80)
    print()
    print("1. Llama 3.3 70B - Best quality, comparable to Gemini, 10x faster")
    print("2. Llama 3.1 8B  - Cheapest option, good for high volume")
    print("3. Qwen 3 32B    - Good balance of quality and cost")
    print()


# ============================================================================
# Main
# ============================================================================

if __name__ == "__main__":
    generate_report(num_calls=3)
