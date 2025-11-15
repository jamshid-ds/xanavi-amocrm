"""
DATABASE SCHEMA FOR AI CODE GENERATION
This file documents the complete database structure for generating dynamic Python code.
"""

SCHEMA_INFO = """
# ============================================================================
# DATABASE SCHEMA
# ============================================================================

## Table: calls
Main table containing call/Instagram message records.

Columns:
- id (INTEGER): Primary key
- amocrm_lead_id (TEXT): AmoCRM lead ID
- note_id (TEXT): Unique note ID from AmoCRM
- created_at (INTEGER): Unix timestamp when record created
- call_created_at (INTEGER): Unix timestamp when call/message was created
- audio_url (TEXT): URL to audio recording
- transcription (TEXT): Full transcription of call/message
- phone_number (TEXT): Client phone number
- responsible_user_id (INTEGER): Operator's AmoCRM user ID
- operator_name (TEXT): Operator's name (e.g., "Zahro", "Softproducts")
- token_count (INTEGER): Number of tokens used for transcription
- source_type (TEXT): 'call' or 'instagram'
- user_id (INTEGER): System user ID (for multi-user support)
- call_direction (TEXT): 'incoming' or 'outgoing'
- response_time (INTEGER): Operator response time in seconds

## Table: dynamic_columns
Metadata for dynamic columns (quality scores, custom fields).

Columns:
- id (INTEGER): Primary key
- column_name (TEXT): Technical name (e.g., "total_score", "XANAVI_НАЗВАНИЕ_ПРОДУКТА")
- title (TEXT): Display title
- title_en (TEXT): English title (e.g., "Total Score")
- title_ru (TEXT): Russian title (e.g., "Общий балл")
- title_uz (TEXT): Uzbek title (e.g., "Umumiy ball")
- description (TEXT): Column description
- data_type (TEXT): 'text', 'number', 'boolean', 'list', 'date'
- list_options (TEXT): JSON array for list type (e.g., '["call", "instagram"]')
- is_active (BOOLEAN): Whether column is active
- user_id (INTEGER): System user ID

## Table: dynamic_column_values
Actual values for dynamic columns, linked to calls.

Columns:
- id (INTEGER): Primary key
- call_id (INTEGER): Foreign key to calls.id
- column_id (INTEGER): Foreign key to dynamic_columns.id
- value (TEXT): Stored as text (convert based on data_type)
- confidence (REAL): AI confidence score (0.0-1.0)

## Table: call_quality_scores
Quality assessment scores for calls (may be empty for some users).

Columns:
- id (INTEGER): Primary key
- call_id (INTEGER): Foreign key to calls.id
- total_score (INTEGER): Total quality score (0-100)
- opening_score (INTEGER): Opening score (0-10)
- discovery_score (INTEGER): Discovery/needs identification score (0-25)
- presentation_score (INTEGER): Product presentation score (0-30)
- objection_score (INTEGER): Objection handling score (0-20)
- closing_score (INTEGER): Closing/deal conclusion score (0-15)
- opening_data (TEXT): JSON with detailed opening analysis
- discovery_data (TEXT): JSON with detailed discovery analysis
- presentation_data (TEXT): JSON with detailed presentation analysis
- objection_data (TEXT): JSON with detailed objection handling analysis
- closing_data (TEXT): JSON with detailed closing analysis
- top_strengths (TEXT): JSON array of top strengths
- top_improvements (TEXT): JSON array of improvement areas
- analyzed_at (INTEGER): Unix timestamp of analysis

# ============================================================================
# AVAILABLE DATAFRAMES
# ============================================================================

When generating code, you can request these DataFrames:

1. **calls** - Main calls table
   Example filters: {"time_range": "this_week", "operator_id": 6648760}
   Columns: id, created_at, operator_name, responsible_user_id, transcription,
            source_type, call_direction, response_time, phone_number

2. **column_values** - Dynamic column values joined with calls and columns metadata
   Example filters: {"column_name": "total_score", "time_range": "this_month"}
   Columns: id, call_id, column_id, value, confidence, created_at,
            responsible_user_id, operator_name, column_name, title, data_type

3. **columns_meta** - Metadata about available columns
   No filters needed
   Columns: id, column_name, title, title_en, title_ru, title_uz, data_type,
            list_options, description

4. **operators** - List of operators with call counts
   No filters needed
   Columns: operator_id (= responsible_user_id), operator_name, total_calls

# ============================================================================
# IMPORTANT NOTES FOR CODE GENERATION
# ============================================================================

1. **Data Types:**
   - Timestamps are INTEGER (Unix timestamps), use pd.to_datetime(df['created_at'], unit='s')
   - dynamic_column_values.value is TEXT - convert using:
     * number: pd.to_numeric(df['value'], errors='coerce')
     * boolean: df['value'].map({'true': True, 'false': False, '1': True, '0': False})
     * list/text: use as-is

2. **Multi-language:**
   - Columns have title_en, title_ru, title_uz
   - Detect user's language from question and use appropriate title

3. **Available Libraries:**
   - pandas as pd
   - numpy as np
   - datetime, timedelta

4. **Common Operations:**
   - Filter by date: df[pd.to_datetime(df['created_at'], unit='s') >= datetime.now() - timedelta(days=7)]
   - Group by operator: df.groupby('operator_name')
   - Convert column values: pd.to_numeric(df['value'], errors='coerce')
   - Calculate percentages: (count / total * 100).round(2)

5. **Return Format:**
   Your function MUST return a dictionary with:
   - 'result': Main result (number, string, list, dict)
   - 'details': Optional detailed breakdown
   - 'chart_data': Optional data for charting (not used yet but good to have)

   Example:
   return {
       'result': 68,
       'details': {
           'below_30': 68,
           '30_to_50': 84,
           '50_to_70': 97,
           'above_70': 23
       }
   }

# ============================================================================
# EXAMPLE QUERIES
# ============================================================================

**Example 1:** "Zahroda 30 dan kam balllar nechta?"
Data needed: column_values (column_name='total_score', operator_id=6648760)
Code:
```python
def analyze_zahro_low_scores(column_values):
    # Filter for Zahro and total_score
    df = column_values[
        (column_values['operator_name'] == 'Zahro') &
        (column_values['column_name'] == 'total_score')
    ]

    # Convert value to numeric
    df['score'] = pd.to_numeric(df['value'], errors='coerce')

    # Count scores below 30
    below_30 = (df['score'] < 30).sum()

    return {
        'result': below_30,
        'details': {
            'below_30': below_30,
            '30_to_50': ((df['score'] >= 30) & (df['score'] < 50)).sum(),
            '50_to_70': ((df['score'] >= 50) & (df['score'] < 70)).sum(),
            'above_70': (df['score'] >= 70).sum()
        }
    }
```

**Example 2:** "Show operators whose average score improved this month vs last month"
Data needed: calls, column_values (column_name='total_score')
Code:
```python
def analyze_score_improvement(calls, column_values):
    import datetime

    # Merge calls with scores
    df = pd.merge(
        column_values[column_values['column_name'] == 'total_score'],
        calls[['id', 'created_at', 'operator_name']],
        left_on='call_id',
        right_on='id'
    )

    # Convert timestamp and score
    df['date'] = pd.to_datetime(df['created_at'], unit='s')
    df['score'] = pd.to_numeric(df['value'], errors='coerce')

    # Define time periods
    now = datetime.datetime.now()
    this_month_start = now.replace(day=1)
    last_month_end = this_month_start - datetime.timedelta(days=1)
    last_month_start = last_month_end.replace(day=1)

    # Calculate averages
    this_month = df[df['date'] >= this_month_start].groupby('operator_name')['score'].mean()
    last_month = df[(df['date'] >= last_month_start) & (df['date'] < this_month_start)].groupby('operator_name')['score'].mean()

    # Find improvements
    improvements = []
    for op in this_month.index:
        if op in last_month.index:
            change = this_month[op] - last_month[op]
            if change > 10:
                improvements.append({
                    'operator': op,
                    'last_month_avg': round(last_month[op], 2),
                    'this_month_avg': round(this_month[op], 2),
                    'improvement': round(change, 2)
                })

    return {
        'result': len(improvements),
        'details': {'operators': improvements}
    }
```

"""

# Export schema info for AI prompt
def get_schema_info():
    return SCHEMA_INFO
