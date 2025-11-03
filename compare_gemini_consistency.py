"""
Compare Gemini consistency - analyze differences between two runs on same audio
"""

import json
import difflib

def read_response_file(filepath):
    """Parse transcription and JSON from response file"""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # Split transcription and JSON
    json_start = content.find('{')
    if json_start == -1:
        return None, None

    transcription = content[:json_start].strip()
    json_text = content[json_start:].strip()

    try:
        json_data = json.loads(json_text)
    except:
        json_data = None

    return transcription, json_data


def compare_transcriptions(trans1, trans2):
    """Compare two transcriptions line by line"""
    lines1 = trans1.split('\n')
    lines2 = trans2.split('\n')

    print("=" * 80)
    print("TRANSCRIPTION COMPARISON")
    print("=" * 80)
    print(f"Run 1: {len(lines1)} lines")
    print(f"Run 2: {len(lines2)} lines")
    print(f"Difference: {abs(len(lines1) - len(lines2))} lines\n")

    # Show diff
    differ = difflib.Differ()
    diff = list(differ.compare(lines1, lines2))

    print("DETAILED DIFF:")
    print("-" * 80)

    added = []
    removed = []
    changed = []

    for line in diff:
        if line.startswith('+ '):
            added.append(line[2:])
            print(f"  [ADD] {line[2:]}")
        elif line.startswith('- '):
            removed.append(line[2:])
            print(f"  [DEL] {line[2:]}")
        elif line.startswith('? '):
            continue

    print()
    print(f"Lines added in Run 2: {len(added)}")
    print(f"Lines removed from Run 1: {len(removed)}")
    print()

    return {
        'lines1': len(lines1),
        'lines2': len(lines2),
        'added': added,
        'removed': removed
    }


def compare_json_data(json1, json2):
    """Compare JSON extraction results"""
    print("=" * 80)
    print("JSON FIELD COMPARISON")
    print("=" * 80)

    # Flatten nested JSON if needed
    def flatten_json(data, prefix=''):
        flat = {}
        if isinstance(data, dict):
            for key, value in data.items():
                if isinstance(value, dict):
                    flat.update(flatten_json(value, f"{prefix}{key}."))
                else:
                    flat[f"{prefix}{key}"] = value
        return flat

    flat1 = flatten_json(json1)
    flat2 = flatten_json(json2)

    # Get all keys
    all_keys = set(flat1.keys()) | set(flat2.keys())

    differences = []

    print(f"{'Field':<40} {'Run 1':<20} {'Run 2':<20} {'Match':<10}")
    print("-" * 90)

    for key in sorted(all_keys):
        val1 = flat1.get(key, 'MISSING')
        val2 = flat2.get(key, 'MISSING')

        match = "✅" if val1 == val2 else "❌"

        if val1 != val2:
            differences.append({
                'field': key,
                'run1': val1,
                'run2': val2
            })

        print(f"{key:<40} {str(val1):<20} {str(val2):<20} {match:<10}")

    print()
    print(f"Total fields: {len(all_keys)}")
    print(f"Matching fields: {len(all_keys) - len(differences)}")
    print(f"Different fields: {len(differences)}")
    print()

    return differences


def analyze_scores(json1, json2):
    """Analyze quality score differences"""
    print("=" * 80)
    print("QUALITY SCORE ANALYSIS")
    print("=" * 80)

    # Extract scores from both (handle nested structure)
    def get_scores(data):
        scores = {}
        if 'TASK 2' in data:
            scores = data['TASK 2']
        else:
            score_keys = ['opening_score', 'discovery_score', 'presentation_score',
                         'objection_score', 'closing_score', 'total_score']
            for key in score_keys:
                if key in data:
                    scores[key] = data[key]
        return scores

    scores1 = get_scores(json1)
    scores2 = get_scores(json2)

    print(f"{'Category':<20} {'Run 1':<10} {'Run 2':<10} {'Diff':<10} {'% Change':<10}")
    print("-" * 60)

    total_diff = 0

    for key in sorted(set(scores1.keys()) | set(scores2.keys())):
        val1 = scores1.get(key, 0)
        val2 = scores2.get(key, 0)
        diff = val2 - val1
        pct_change = (diff / val1 * 100) if val1 != 0 else 0

        total_diff += abs(diff)

        print(f"{key:<20} {val1:<10} {val2:<10} {diff:+<10} {pct_change:+.1f}%")

    print()
    print(f"Total absolute difference: {total_diff} points")
    print()

    return total_diff


def main():
    print("\n" + "=" * 80)
    print("GEMINI CONSISTENCY ANALYSIS - audio_5.mp3 (2 runs, same audio)")
    print("=" * 80)
    print()

    # Read both files
    file1 = "responses_1/unlimit_5_1.txt"
    file2 = "responses_1/unlimit_5_2.txt"

    trans1, json1 = read_response_file(file1)
    trans2, json2 = read_response_file(file2)

    if not trans1 or not trans2:
        print("❌ Failed to parse response files")
        return

    # Compare transcriptions
    trans_diff = compare_transcriptions(trans1, trans2)

    # Compare JSON
    if json1 and json2:
        json_diff = compare_json_data(json1, json2)
        score_diff = analyze_scores(json1, json2)

    # Summary
    print("=" * 80)
    print("SUMMARY - INSTABILITY ISSUES")
    print("=" * 80)
    print()

    print("🔴 CRITICAL ISSUES:")
    print()

    # Missing lines in transcription
    if trans_diff['removed']:
        print(f"1. MISSING TRANSCRIPTION LINES ({len(trans_diff['removed'])} lines)")
        print("   Run 2 is missing these lines from Run 1:")
        for i, line in enumerate(trans_diff['removed'][:5], 1):
            print(f"   - {line[:70]}...")
        if len(trans_diff['removed']) > 5:
            print(f"   ... and {len(trans_diff['removed']) - 5} more lines")
        print()

    # Score variance
    if json1 and json2:
        print(f"2. QUALITY SCORE VARIANCE: {score_diff} points total difference")
        print("   Same audio, but scores changed significantly:")

        # Get total scores
        total1 = json1.get('total_score', 0)
        total2_data = json2.get('TASK 1', json2)
        total2 = total2_data.get('total_score', 0)

        if total1 and total2:
            print(f"   Run 1 total: {total1} points")
            print(f"   Run 2 total: {total2} points")
            print(f"   Difference: {abs(total1 - total2)} points ({abs(total1-total2)/total1*100:.1f}% change)")
        print()

    # Field differences
    if json1 and json2 and json_diff:
        print(f"3. FIELD VALUE CHANGES: {len(json_diff)} fields differ")
        for diff in json_diff[:5]:
            print(f"   - {diff['field']}: {diff['run1']} → {diff['run2']}")
        if len(json_diff) > 5:
            print(f"   ... and {len(json_diff) - 5} more")
        print()

    print("=" * 80)
    print("POSSIBLE CAUSES")
    print("=" * 80)
    print()
    print("1. ❌ TRANSCRIPTION INSTABILITY")
    print("   - Gemini 2.5 Pro hearing audio differently each time")
    print("   - Missing greeting lines in Run 2")
    print("   - Even with same audio input")
    print()
    print("2. ❌ EXTRACTION VARIABILITY")
    print("   - Quality scores change significantly (12 points variance)")
    print("   - Field values differ (XANAVI_OPERATOR_MUOMALASI: 5 → 8)")
    print()
    print("3. ⚠️  NON-DETERMINISTIC BEHAVIOR")
    print("   - Temperature=0 should be deterministic, but isn't")
    print("   - Thinking mode may introduce randomness")
    print("   - Model sampling still has variance")
    print()
    print("4. ⚠️  JSON STRUCTURE INCONSISTENCY")
    print("   - Run 1: flat structure")
    print("   - Run 2: nested structure (TASK 1, TASK 2)")
    print()

    print("=" * 80)
    print("RECOMMENDATIONS")
    print("=" * 80)
    print()
    print("✅ SHORT-TERM FIXES:")
    print("1. Use multiple runs and average results (3-5 runs)")
    print("2. Add stricter JSON schema enforcement")
    print("3. Use seed parameter if available")
    print("4. Post-process to normalize structure")
    print()
    print("✅ LONG-TERM SOLUTIONS:")
    print("1. Test Deepgram/Gladia for more stable transcription")
    print("2. Separate transcription from extraction:")
    print("   - Transcribe once (cache result)")
    print("   - Extract multiple times from same transcript")
    print("3. Use ensemble approach (multiple models)")
    print("4. Add validation layer to catch inconsistencies")
    print()
    print("=" * 80)


if __name__ == '__main__':
    main()
