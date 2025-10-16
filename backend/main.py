#!/usr/bin/env python3
"""
FastAPI Backend - Call Analysis System
Single-user version (multi-user qo'shiladi keyinchalik)
"""

from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from typing import List, Optional
import uuid
import tempfile
import requests
import asyncio
from datetime import datetime, timedelta

from backend.schemas import (
    CallResponse, CallCreate, PaginatedCallsResponse,
    ColumnCreate, ColumnUpdate, ColumnResponse,
    TestResponse, TestCallResult,
    AnalyzeRequest, AnalyzeResponse,
    TaskResponse, StatsResponse,
    TimeRange,
    LoginRequest, LoginResponse,
    OperatorResponse, OperatorAnalytics, OperatorMetric, OperatorsAnalyticsResponse
)
from backend.database import get_db
from backend.ai_service import get_ai_service

app = FastAPI(
    title="Call Analysis API",
    description="AI-powered call analysis with dynamic columns",
    version="2.0.0"
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================================
# AUTHENTICATION
# ============================================================================

@app.post("/api/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    """
    Simple login endpoint (demo version)
    Accept any credentials for now
    """
    # Demo credentials - accept anything
    # TODO: Add proper authentication later

    return LoginResponse(
        token=f"demo_token_{uuid.uuid4().hex[:16]}",
        email=request.email,
        name="Admin User"
    )


# ============================================================================
# STATISTICS
# ============================================================================

@app.get("/api/stats", response_model=StatsResponse)
async def get_stats():
    """
    Get system statistics
    - Total incoming/outgoing/attended
    - Weekly incoming/outgoing/attended
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Total calls
        cursor.execute("SELECT COUNT(*) FROM calls")
        total_calls = cursor.fetchone()[0]

        # Analyzed calls (with at least one dynamic value)
        cursor.execute("""
            SELECT COUNT(DISTINCT call_id)
            FROM dynamic_column_values
        """)
        analyzed_calls = cursor.fetchone()[0]

        # Total columns (all)
        cursor.execute("SELECT COUNT(*) FROM dynamic_columns")
        total_columns = cursor.fetchone()[0]

        # Active columns only
        cursor.execute("SELECT COUNT(*) FROM dynamic_columns WHERE is_active = 1")
        total_active_columns = cursor.fetchone()[0]

        # Total analyzed values
        cursor.execute("SELECT COUNT(*) FROM dynamic_column_values")
        total_analyzed_values = cursor.fetchone()[0]

        # Weekly calls (Monday to Sunday, 7 days)
        # Find the most recent Monday
        now = datetime.now()
        weekday = now.weekday()  # 0=Monday, 6=Sunday

        # Calculate Monday of current week
        monday = now - timedelta(days=weekday)
        monday_start = monday.replace(hour=0, minute=0, second=0, microsecond=0)

        weekly_calls = []
        weekly_incoming_daily = []  # Daily incoming counts (no decision tracking)

        for i in range(7):  # Monday to Sunday
            day_start = monday_start + timedelta(days=i)
            day_end = day_start + timedelta(days=1)

            # Convert to Unix timestamps
            day_start_ts = int(day_start.timestamp())
            day_end_ts = int(day_end.timestamp())

            # Count total calls for this day
            cursor.execute("""
                SELECT COUNT(*) FROM calls
                WHERE call_created_at >= ? AND call_created_at < ?
            """, (day_start_ts, day_end_ts))

            count = cursor.fetchone()[0]
            weekly_calls.append(count)
            weekly_incoming_daily.append(count)  # Same as total for now

        # Monthly calls (last 4 weeks)
        monthly_calls = []
        for i in range(4):
            week_end = now - timedelta(days=i*7)
            week_start = week_end - timedelta(days=7)

            week_start_ts = int(week_start.timestamp())
            week_end_ts = int(week_end.timestamp())

            cursor.execute("""
                SELECT COUNT(*) FROM calls
                WHERE call_created_at >= ? AND call_created_at < ?
            """, (week_start_ts, week_end_ts))

            count = cursor.fetchone()[0]
            monthly_calls.insert(0, count)

        # Weekly incoming clients (all calls for now, no decision tracking)
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE call_created_at >= ?
        """, (int(monday_start.timestamp()),))
        weekly_incoming = cursor.fetchone()[0]

        # Weekly conversion rate - set to 0 (no decision tracking)
        weekly_total = sum(weekly_calls)
        weekly_conversion = 0  # Disabled: no decision column

        # Monthly stats (last 30 days)
        thirty_days_ago = now - timedelta(days=30)
        thirty_days_ago_ts = int(thirty_days_ago.timestamp())

        # Total calls in last 30 days
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE call_created_at >= ?
        """, (thirty_days_ago_ts,))
        monthly_total_calls = cursor.fetchone()[0]

        # Incoming in last 30 days (all calls, no decision tracking)
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE call_created_at >= ?
        """, (thirty_days_ago_ts,))
        monthly_incoming = cursor.fetchone()[0]

        # Monthly conversion rate - disabled
        monthly_conversion = 0  # Disabled: no decision column

        # Conversion trend (10 points, each 3 days, last 30 days)
        conversion_trend = []
        for i in range(10):
            # Calculate 3-day window (newest first)
            period_end = now - timedelta(days=i*3)
            period_start = period_end - timedelta(days=3)

            period_start_ts = int(period_start.timestamp())
            period_end_ts = int(period_end.timestamp())

            # Total calls in this 3-day period
            cursor.execute("""
                SELECT COUNT(*) FROM calls
                WHERE call_created_at >= ? AND call_created_at < ?
            """, (period_start_ts, period_end_ts))
            period_calls = cursor.fetchone()[0]

            # Conversion disabled - just use 0
            period_conversion = 0  # Disabled: no decision column
            conversion_trend.insert(0, period_conversion)  # Insert at beginning to reverse order

        # TODO: Implement incoming/outgoing/attended logic
        # Hozircha mock data

        return StatsResponse(
            total={
                "incoming": total_calls,
                "outgoing": 0,
                "attended": 0
            },
            weekly={
                "incoming": 0,
                "outgoing": 0,
                "attended": 0
            },
            total_calls=total_calls,
            analyzed_calls=analyzed_calls,
            total_columns=total_columns,
            total_active_columns=total_active_columns,
            total_analyzed_values=total_analyzed_values,
            weekly_calls=weekly_calls,
            monthly_calls=monthly_calls,
            weekly_incoming=weekly_incoming,
            weekly_incoming_daily=weekly_incoming_daily,
            weekly_conversion=weekly_conversion,
            monthly_conversion=monthly_conversion,
            conversion_trend=conversion_trend
        )


# ============================================================================
# OPERATORS
# ============================================================================

@app.get("/api/operators", response_model=List[OperatorResponse])
async def get_operators():
    """
    Get all operators (users) from AmoCRM
    """
    from backend.amocrm_sync import get_amocrm_sync

    amocrm_sync = get_amocrm_sync()
    users = amocrm_sync.get_users()

    return [OperatorResponse(**user) for user in users]


@app.get("/api/operators/analytics", response_model=OperatorsAnalyticsResponse)
async def get_operators_analytics(start_date: Optional[int] = None, end_date: Optional[int] = None):
    """
    Get aggregated analytics for all operators
    Dynamically aggregates based on active columns:
    - number → avg(values)
    - boolean → count(True)/total*100
    - text → top 3 most common values
    - list → flatten, count, top 3
    """
    from backend.amocrm_sync import get_amocrm_sync
    import json
    from collections import Counter

    # Log received parameters for debugging
    print(f"📊 Operators analytics - start_date: {start_date}, end_date: {end_date}")

    # Get operators from AmoCRM
    amocrm_sync = get_amocrm_sync()
    operators = amocrm_sync.get_users()

    with get_db() as conn:
        cursor = conn.cursor()

        # Get all active columns
        cursor.execute("""
            SELECT id, column_name, title, data_type
            FROM dynamic_columns
            WHERE is_active = 1
            ORDER BY created_at
        """)
        active_columns = cursor.fetchall()

        result_operators = []

        for operator in operators:
            operator_id = operator['id']
            operator_name = operator['name']

            # Build WHERE clause for date filter
            where_clauses = ["responsible_user_id = ?"]
            params = [operator_id]

            if start_date is not None and end_date is not None and start_date > 0 and end_date > 0:
                where_clauses.append("(call_created_at >= ? AND call_created_at <= ?)")
                params.extend([start_date, end_date])
                print(f"  🔍 Filtering operator {operator_name}: {start_date} - {end_date}")

            where_clause = " AND ".join(where_clauses)

            # Get total calls for this operator
            cursor.execute(f"""
                SELECT COUNT(*)
                FROM calls
                WHERE {where_clause}
            """, params)
            total_calls = cursor.fetchone()[0]

            if total_calls == 0:
                continue  # Skip operators with no calls

            # Calculate metrics for each active column
            metrics = []

            for column in active_columns:
                column_id = column[0]
                column_name = column[1]
                column_title = column[2]
                data_type = column[3]

                # Get all values for this operator and column
                cursor.execute(f"""
                    SELECT dcv.value
                    FROM dynamic_column_values dcv
                    JOIN calls c ON dcv.call_id = c.id
                    WHERE dcv.column_id = ?
                    AND {where_clause}
                    AND dcv.value IS NOT NULL
                    AND dcv.value != ''
                """, [column_id] + params)

                values = [row[0] for row in cursor.fetchall()]

                # Aggregate based on data type
                aggregated_value = None

                if not values:
                    aggregated_value = "—"
                elif data_type == "number":
                    # Average
                    try:
                        numeric_values = [float(v) for v in values if v]
                        if numeric_values:
                            avg = sum(numeric_values) / len(numeric_values)
                            aggregated_value = round(avg, 1)
                    except:
                        aggregated_value = "—"

                elif data_type == "boolean":
                    # Percentage of "true" values
                    true_count = sum(1 for v in values if str(v).lower() in ['true', '1', 'yes', 'да', 'да,'])
                    percentage = int((true_count / total_calls) * 100)
                    aggregated_value = f"{percentage} %"

                elif data_type == "text":
                    # Top 3 most common values
                    counter = Counter(values)
                    top_3 = [item[0] for item in counter.most_common(3)]
                    aggregated_value = ", ".join(top_3) if top_3 else "—"

                elif data_type == "list":
                    # Flatten lists, count, show top 3
                    flattened = []
                    for v in values:
                        try:
                            # Try to parse as JSON list
                            parsed = json.loads(v) if isinstance(v, str) and v.startswith('[') else [v]
                            flattened.extend(parsed)
                        except:
                            # If not JSON, split by comma
                            flattened.extend([item.strip() for item in str(v).split(',')])

                    counter = Counter(flattened)
                    top_3 = [item[0] for item in counter.most_common(3)]
                    aggregated_value = ", ".join(top_3) if top_3 else "—"

                else:
                    aggregated_value = "—"

                metrics.append(OperatorMetric(
                    column_name=column_name,
                    column_title=column_title,
                    data_type=data_type,
                    value=aggregated_value
                ))

            result_operators.append(OperatorAnalytics(
                operator_id=operator_id,
                operator_name=operator_name,
                total_calls=total_calls,
                metrics=metrics
            ))

    return OperatorsAnalyticsResponse(operators=result_operators)


# ============================================================================
# CALLS
# ============================================================================

@app.get("/api/calls", response_model=PaginatedCallsResponse)
async def get_calls(
    page: int = 1,
    limit: int = 50,
    search: Optional[str] = None,
    start_date: Optional[int] = None,
    end_date: Optional[int] = None,
    operator_id: Optional[int] = None
):
    """
    Get paginated calls with dynamic columns
    Uses vector search when search query provided
    Filters by date range and operator if provided (Unix timestamps)
    """
    from datetime import datetime
    import math
    from backend.vector_db import get_vector_db

    offset = (page - 1) * limit

    with get_db() as conn:
        cursor = conn.cursor()

        # Build WHERE clause for search, date range, and operator
        where_clauses = []
        params = []

        # Operator filter
        if operator_id is not None:
            where_clauses.append("responsible_user_id = ?")
            params.append(operator_id)

        # Date range filter
        if start_date is not None and end_date is not None:
            where_clauses.append("(call_created_at >= ? AND call_created_at <= ?)")
            params.extend([start_date, end_date])

        # Check if search is provided and not empty/whitespace
        call_ids = []
        if search and search.strip():
            print(f"🔍 Searching for: '{search}'")

            # Use vector search for semantic matching
            vdb = get_vector_db()
            call_ids = vdb.search(search.strip(), limit=200)  # Limit to top 200 relevant results

            print(f"📊 Vector search returned {len(call_ids)} results")

            if call_ids:
                # Filter by vector search results
                # Keep the order from vector search (most relevant first)
                placeholders = ','.join(['?'] * len(call_ids))
                where_clauses.append(f"id IN ({placeholders})")
                params.extend(call_ids)
            else:
                # No vector results, try SQL LIKE fallback
                print(f"⚠️  No vector results, using SQL LIKE fallback")
                where_clauses.append("(phone_number LIKE ? OR transcription LIKE ?)")
                search_pattern = f"%{search.strip()}%"
                params.extend([search_pattern, search_pattern])

        # Combine WHERE clauses
        where_clause = ""
        if where_clauses:
            where_clause = "WHERE " + " AND ".join(where_clauses)

        # Get total count
        count_query = f"SELECT COUNT(*) FROM calls {where_clause}"
        cursor.execute(count_query, params)
        total = cursor.fetchone()[0]

        print(f"📈 Total matching calls: {total}")

        # Get calls with proper ordering
        if search and search.strip() and len(call_ids) > 0:
            # Preserve vector search order (relevance-based)
            # Use CASE to maintain the order from vector search
            order_cases = " ".join([f"WHEN {call_id} THEN {i}" for i, call_id in enumerate(call_ids)])
            query = f"""
                SELECT * FROM calls
                {where_clause}
                ORDER BY CASE id {order_cases} END
                LIMIT ? OFFSET ?
            """
        else:
            # Default: order by date
            query = f"""
                SELECT * FROM calls
                {where_clause}
                ORDER BY call_created_at DESC, created_at DESC
                LIMIT ? OFFSET ?
            """

        cursor.execute(query, params + [limit, offset])

        calls = cursor.fetchall()
        result = []

        for call in calls:
            call_dict = dict(call)

            # Convert Unix timestamp to ISO 8601 with timezone (Tashkent UTC+5)
            # Use call_created_at as fallback if created_at is NULL
            timestamp = call_dict['created_at'] or call_dict['call_created_at']
            if timestamp:
                from datetime import timezone, timedelta
                tashkent_tz = timezone(timedelta(hours=5))
                dt = datetime.fromtimestamp(timestamp, tz=tashkent_tz)
                call_dict['created_at'] = dt.isoformat()
            else:
                call_dict['created_at'] = None

            # Get dynamic column values
            cursor.execute("""
                SELECT dc.column_name, dcv.value
                FROM dynamic_column_values dcv
                JOIN dynamic_columns dc ON dcv.column_id = dc.id
                WHERE dcv.call_id = ?
            """, (call_dict['id'],))

            dynamic_values = cursor.fetchall()
            dynamic_columns = {row[0]: row[1] for row in dynamic_values}

            result.append(CallResponse(
                **call_dict,
                dynamic_columns=dynamic_columns
            ))

        total_pages = math.ceil(total / limit) if limit > 0 else 0

        return PaginatedCallsResponse(
            data=result,
            total=total,
            page=page,
            limit=limit,
            total_pages=total_pages
        )


@app.get("/api/calls/{call_id}", response_model=CallResponse)
async def get_call(call_id: int):
    """Get single call with dynamic columns"""
    from datetime import datetime

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT * FROM calls WHERE id = ?", (call_id,))
        call = cursor.fetchone()

        if not call:
            raise HTTPException(status_code=404, detail="Call not found")

        call_dict = dict(call)

        # Convert Unix timestamp to ISO 8601 with timezone (Tashkent UTC+5)
        # Use call_created_at as fallback if created_at is NULL
        timestamp = call_dict['created_at'] or call_dict['call_created_at']
        if timestamp:
            from datetime import timezone, timedelta
            tashkent_tz = timezone(timedelta(hours=5))
            dt = datetime.fromtimestamp(timestamp, tz=tashkent_tz)
            call_dict['created_at'] = dt.isoformat()
        else:
            call_dict['created_at'] = None

        # Get dynamic columns
        cursor.execute("""
            SELECT dc.column_name, dcv.value
            FROM dynamic_column_values dcv
            JOIN dynamic_columns dc ON dcv.column_id = dc.id
            WHERE dcv.call_id = ?
        """, (call_id,))

        dynamic_values = cursor.fetchall()
        dynamic_columns = {row[0]: row[1] for row in dynamic_values}

        return CallResponse(**call_dict, dynamic_columns=dynamic_columns)


@app.get("/api/calls/{call_id}/audio")
async def get_call_audio(call_id: int, background_tasks: BackgroundTasks):
    """
    Proxy audio from AmoCRM
    Downloads temporarily and deletes after 10 seconds of serving
    """
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT audio_url FROM calls WHERE id = ?", (call_id,))
        result = cursor.fetchone()

        if not result or not result[0]:
            raise HTTPException(status_code=404, detail="Audio not found")

        audio_url = result[0]

    # Download audio to temp file
    try:
        response = requests.get(audio_url, stream=True, timeout=30)
        if response.status_code != 200:
            raise HTTPException(status_code=404, detail="Failed to download audio from AmoCRM")

        # Detect content type from response headers
        content_type = response.headers.get('Content-Type', 'audio/mpeg')

        # Map content type to file extension
        ext_map = {
            'audio/mpeg': '.mp3',
            'audio/mp3': '.mp3',
            'audio/wav': '.wav',
            'audio/x-wav': '.wav',
            'audio/ogg': '.ogg',
            'audio/webm': '.webm',
            'audio/mp4': '.mp4',
            'audio/x-m4a': '.m4a',
        }

        file_ext = ext_map.get(content_type, '.mp3')
        print(f"🎵 Downloading audio: {content_type} → {file_ext}")

        # Create temp file with detected extension
        temp_file = tempfile.NamedTemporaryFile(suffix=file_ext, delete=False)
        for chunk in response.iter_content(chunk_size=8192):
            temp_file.write(chunk)
        temp_file.close()

        # Schedule deletion after 10 seconds
        async def delete_after_delay(file_path: str):
            await asyncio.sleep(10)
            try:
                import os
                if os.path.exists(file_path):
                    os.unlink(file_path)
                    print(f"🗑️  Deleted temp audio: {file_path}")
            except Exception as e:
                print(f"⚠️  Failed to delete temp audio: {e}")

        background_tasks.add_task(delete_after_delay, temp_file.name)

        # Return audio file with proper headers
        return FileResponse(
            temp_file.name,
            media_type=content_type,
            headers={
                "Accept-Ranges": "bytes",
                "Cache-Control": "no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, OPTIONS",
                "Access-Control-Allow-Headers": "Range"
            }
        )

    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch audio: {str(e)}")


@app.post("/api/calls", response_model=CallResponse, status_code=201)
async def create_call(call: CallCreate, background_tasks: BackgroundTasks):
    """
    Create new call
    Auto-analyze for all active columns
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Insert call - only static fields
        cursor.execute("""
            INSERT INTO calls (
                amocrm_lead_id, created_at, call_created_at,
                audio_url, transcription, phone_number
            ) VALUES (?, ?, ?, ?, ?, ?)
        """, (
            call.amocrm_lead_id, call.created_at, call.call_created_at,
            call.audio_url, call.transcription, call.phone_number
        ))

        call_id = cursor.lastrowid
        conn.commit()

    # Auto-analyze for active columns in background
    background_tasks.add_task(auto_analyze_call, call_id, call.transcription) # type: ignore

    return await get_call(call_id) # type: ignore


# ============================================================================
# DYNAMIC COLUMNS
# ============================================================================

@app.get("/api/columns", response_model=List[ColumnResponse])
async def get_columns():
    """Get all dynamic columns"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                dc.*,
                COUNT(dcv.id) as analyzed_calls
            FROM dynamic_columns dc
            LEFT JOIN dynamic_column_values dcv ON dc.id = dcv.column_id
            GROUP BY dc.id
            ORDER BY dc.created_at DESC
        """)

        columns = cursor.fetchall()
        result = []

        for col in columns:
            col_dict = dict(col)
            analyzed_calls = col_dict.pop('analyzed_calls', 0)

            # Parse list_options if exists
            if col_dict.get('list_options'):
                import json
                try:
                    col_dict['list_options'] = json.loads(col_dict['list_options'])
                except:
                    col_dict['list_options'] = None

            result.append(ColumnResponse(
                **col_dict,
                analyzed_calls=analyzed_calls
            ))

        return result


@app.post("/api/columns", response_model=ColumnResponse, status_code=201)
async def create_column(column: ColumnCreate):
    """
    Create new dynamic column + sync with AmoCRM
    is_active = False (faqat test qilgandan keyin active)
    """
    import json
    from backend.amocrm_sync import get_amocrm_sync

    with get_db() as conn:
        cursor = conn.cursor()

        # Generate column name with XANAVI_ prefix (required by AmoCRM)
        # Sanitize title: remove non-alphanumeric
        sanitized = ''.join(c if c.isalnum() else '_' for c in column.title.upper())
        sanitized = sanitized.strip('_')  # Remove leading/trailing underscores

        # If sanitized is empty or starts with number, prefix with FIELD
        if not sanitized or sanitized[0].isdigit():
            sanitized = f"FIELD_{sanitized}" if sanitized else "FIELD"

        column_name = f"XANAVI_{sanitized}"

        # Prepare list_options
        list_options_json = None
        if column.list_options:
            list_options_json = json.dumps(column.list_options)

        # Create field in AmoCRM first
        amocrm_sync = get_amocrm_sync()
        amocrm_field_id = amocrm_sync.create_custom_field(
            column_name=column_name,
            title=column.title,
            data_type=column.data_type.value,
            list_options=column.list_options
        )

        if not amocrm_field_id:
            raise HTTPException(
                status_code=500,
                detail="Failed to create field in AmoCRM"
            )

        # Insert to local database with amocrm_field_id
        cursor.execute("""
            INSERT INTO dynamic_columns (
                column_name, title, description, data_type, list_options, is_active, amocrm_field_id
            ) VALUES (?, ?, ?, ?, ?, 0, ?)
        """, (
            column_name, column.title, column.description,
            column.data_type.value, list_options_json, amocrm_field_id
        ))

        column_id = cursor.lastrowid
        conn.commit()

        print(f"✅ Created column '{column.title}' (local_id={column_id}, amocrm_id={amocrm_field_id})")

        # Get created column
        cursor.execute("SELECT * FROM dynamic_columns WHERE id = ?", (column_id,))
        result = cursor.fetchone()

        col_dict = dict(result)
        if col_dict.get('list_options'):
            col_dict['list_options'] = json.loads(col_dict['list_options'])

        return ColumnResponse(**col_dict, analyzed_calls=0)


@app.get("/api/columns/{column_id}", response_model=ColumnResponse)
async def get_column(column_id: int):
    """Get specific column"""
    import json

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                dc.*,
                COUNT(dcv.id) as analyzed_calls
            FROM dynamic_columns dc
            LEFT JOIN dynamic_column_values dcv ON dc.id = dcv.column_id
            WHERE dc.id = ?
            GROUP BY dc.id
        """, (column_id,))

        result = cursor.fetchone()

        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        col_dict = dict(result)
        analyzed_calls = col_dict.pop('analyzed_calls', 0)

        if col_dict.get('list_options'):
            col_dict['list_options'] = json.loads(col_dict['list_options'])

        return ColumnResponse(**col_dict, analyzed_calls=analyzed_calls)


@app.patch("/api/columns/{column_id}", response_model=ColumnResponse)
async def update_column(column_id: int, column_update: ColumnUpdate):
    """
    Update column description (faqat description edit qilish mumkin)
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Check exists
        cursor.execute("SELECT id FROM dynamic_columns WHERE id = ?", (column_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Column not found")

        # Update
        cursor.execute("""
            UPDATE dynamic_columns
            SET description = ?
            WHERE id = ?
        """, (column_update.description, column_id))

        conn.commit()

    return await get_column(column_id)


@app.delete("/api/columns/{column_id}", status_code=204)
async def delete_column(column_id: int):
    """Delete column + sync with AmoCRM (CASCADE delete values ham)"""
    from backend.amocrm_sync import get_amocrm_sync

    with get_db() as conn:
        cursor = conn.cursor()

        # Get amocrm_field_id before deletion
        cursor.execute("SELECT amocrm_field_id, title FROM dynamic_columns WHERE id = ?", (column_id,))
        result = cursor.fetchone()

        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        amocrm_field_id = result[0]
        title = result[1]

        # Delete from AmoCRM first
        if amocrm_field_id:
            amocrm_sync = get_amocrm_sync()
            amocrm_sync.delete_custom_field(amocrm_field_id)

        # Delete from local database
        cursor.execute("DELETE FROM dynamic_columns WHERE id = ?", (column_id,))
        conn.commit()

        print(f"✅ Deleted column '{title}' (local_id={column_id}, amocrm_id={amocrm_field_id})")


# ============================================================================
# TEST WORKFLOW
# ============================================================================

@app.post("/api/columns/{column_id}/test", response_model=TestResponse)
async def test_column(column_id: int):
    """
    Test column on random calls
    Try up to 10 calls, return first 3 successful results
    """
    import json

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column
        cursor.execute("SELECT * FROM dynamic_columns WHERE id = ?", (column_id,))
        column = cursor.fetchone()

        if not column:
            raise HTTPException(status_code=404, detail="Column not found")

        column_dict = dict(column)

        # Get 10 random calls with transcription
        cursor.execute("""
            SELECT * FROM calls
            WHERE transcription IS NOT NULL AND transcription != ''
            ORDER BY RANDOM()
            LIMIT 10
        """)

        calls = cursor.fetchall()

        if len(calls) == 0:
            raise HTTPException(
                status_code=400,
                detail="No calls with transcriptions available for testing"
            )

    # Analyze with AI
    ai_service = get_ai_service()
    test_results = []

    list_options = None
    if column_dict.get('list_options'):
        list_options = json.loads(column_dict['list_options'])

    # Test on first 3 calls
    for call in calls[:3]:
        call_dict = dict(call)
        transcription = call_dict['transcription']
        preview = transcription[:150] + "..." if len(transcription) > 150 else transcription

        result = ai_service.extract_dynamic_field(
            transcription,
            column_dict['description'],
            column_dict['data_type'],
            list_options
        )

        test_results.append(TestCallResult(
            call_id=call_dict['id'],
            phone_number=call_dict.get('phone_number'),
            transcription_preview=preview,
            extracted_value=result.get('value'),
            confidence=result.get('confidence', 0.0)
        ))

    return TestResponse(test_calls=test_results)


# ============================================================================
# ANALYSIS
# ============================================================================

@app.post("/api/columns/{column_id}/analyze", response_model=AnalyzeResponse)
async def analyze_column(
    column_id: int,
    analyze_request: AnalyzeRequest,
    background_tasks: BackgroundTasks
):
    """
    Start full analysis for time_range
    Make column active after submit
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Get column
        cursor.execute("SELECT * FROM dynamic_columns WHERE id = ?", (column_id,))
        column = cursor.fetchone()

        if not column:
            raise HTTPException(status_code=404, detail="Column not found")

        # Activate column
        cursor.execute("""
            UPDATE dynamic_columns
            SET is_active = 1
            WHERE id = ?
        """, (column_id,))

        # Get calls in time_range
        query = "SELECT COUNT(*) FROM calls WHERE transcription IS NOT NULL"
        params = []

        time_range = analyze_request.time_range.value
        if time_range != "all":
            cutoff = datetime.now()
            if time_range == "1day":
                cutoff -= timedelta(days=1)
            elif time_range == "3days":
                cutoff -= timedelta(days=3)
            elif time_range == "1week":
                cutoff -= timedelta(days=7)
            elif time_range == "1month":
                cutoff -= timedelta(days=30)

            query += " AND (created_at >= ? OR call_created_at >= ?)"
            cutoff_ts = int(cutoff.timestamp())
            params.append(cutoff_ts)
            params.append(cutoff_ts)

        cursor.execute(query, params)
        estimated_calls = cursor.fetchone()[0]

        # Create task
        task_id = str(uuid.uuid4())
        cursor.execute("""
            INSERT INTO analysis_tasks (
                id, column_id, task_type, status, total_items
            ) VALUES (?, ?, 'full_analysis', 'pending', ?)
        """, (task_id, column_id, estimated_calls))

        conn.commit()

    # Start background analysis
    background_tasks.add_task(
        run_full_analysis,
        task_id, column_id, time_range
    )

    return AnalyzeResponse(
        task_id=task_id,
        status="started",
        time_range=time_range,
        estimated_calls=estimated_calls
    )


@app.get("/api/tasks/{task_id}", response_model=TaskResponse)
async def get_task(task_id: str):
    """Get task progress"""
    import json

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT * FROM analysis_tasks WHERE id = ?", (task_id,))
        task = cursor.fetchone()

        if not task:
            raise HTTPException(status_code=404, detail="Task not found")

        task_dict = dict(task)

        # Parse result JSON
        if task_dict.get('result'):
            task_dict['result'] = json.loads(task_dict['result'])

        return TaskResponse(**task_dict)


# ============================================================================
# BACKGROUND TASKS
# ============================================================================

def auto_analyze_call(call_id: int, transcription: str):
    """
    Auto-analyze new call for all active columns + sync to AmoCRM + Vector DB
    OPTIMIZED: Uses batch extraction (1 request for all columns)
    """
    import json
    from backend.amocrm_sync import get_amocrm_sync
    from backend.vector_db import get_vector_db

    with get_db() as conn:
        cursor = conn.cursor()

        # Get all active columns
        cursor.execute("""
            SELECT * FROM dynamic_columns
            WHERE is_active = 1
        """)

        columns = cursor.fetchall()

        if not columns:
            # Still sync to vector DB even if no columns
            sync_call_to_vector_db(call_id)
            return

        # Prepare columns for batch extraction
        columns_for_batch = []
        column_id_map = {}

        for column in columns:
            col_dict = dict(column)

            list_options = None
            if col_dict.get('list_options'):
                list_options = json.loads(col_dict['list_options'])

            columns_for_batch.append({
                'column_name': col_dict['column_name'],
                'description': col_dict['description'],
                'data_type': col_dict['data_type'],
                'list_options': list_options
            })
            column_id_map[col_dict['column_name']] = col_dict['id']

        # OPTIMIZED: Batch extract ALL columns in ONE request
        ai_service = get_ai_service()
        results, token_stats = ai_service.extract_all_dynamic_fields(
            transcription,
            columns_for_batch
        )

        # Save all results
        for col_name, result in results.items():
            column_id = column_id_map.get(col_name)
            if column_id:
                cursor.execute("""
                    INSERT OR REPLACE INTO dynamic_column_values
                    (call_id, column_id, value, confidence)
                    VALUES (?, ?, ?, ?)
                """, (
                    call_id,
                    column_id,
                    str(result.get('value')) if result.get('value') is not None else None,
                    result.get('confidence', 0.0)
                ))

        conn.commit()
        print(f"✅ Auto-analyzed call {call_id} for {len(columns)} columns (tokens: {token_stats.get('total_tokens', 0)})")

        # Sync to AmoCRM immediately
        sync_call_to_amocrm(call_id)

        # Sync to Vector DB
        sync_call_to_vector_db(call_id)


def sync_call_to_amocrm(call_id: int):
    """
    Sync analyzed values for a single call to AmoCRM
    """
    from backend.amocrm_sync import get_amocrm_sync

    with get_db() as conn:
        cursor = conn.cursor()

        # Get call's lead_id
        cursor.execute("SELECT amocrm_lead_id FROM calls WHERE id = ?", (call_id,))
        result = cursor.fetchone()

        if not result or not result[0]:
            return  # No lead_id, skip

        lead_id = result[0]

        # Get analyzed values with amocrm_field_id
        cursor.execute("""
            SELECT dc.amocrm_field_id, dcv.value
            FROM dynamic_column_values dcv
            JOIN dynamic_columns dc ON dcv.column_id = dc.id
            WHERE dcv.call_id = ?
            AND dc.amocrm_field_id IS NOT NULL
            AND dcv.value IS NOT NULL
            AND dcv.value != ''
        """, (call_id,))

        values = cursor.fetchall()

        if not values:
            return  # No values to sync

        # Build field_values
        field_values = [
            {"field_id": field_id, "value": value}
            for field_id, value in values
        ]

        # Sync to AmoCRM
        amocrm_sync = get_amocrm_sync()
        success = amocrm_sync.update_lead_fields(lead_id, field_values)

        if success:
            print(f"  🔄 Synced {len(field_values)} fields to AmoCRM lead {lead_id}")
        else:
            print(f"  ⚠️  Failed to sync to AmoCRM lead {lead_id}")


def sync_call_to_vector_db(call_id: int):
    """
    Sync call to Vector DB with ALL columns as searchable text
    """
    from backend.vector_db import get_vector_db

    with get_db() as conn:
        cursor = conn.cursor()

        # Get call data
        cursor.execute("SELECT * FROM calls WHERE id = ?", (call_id,))
        call = cursor.fetchone()

        if not call:
            return

        call_dict = dict(call)

        # Get dynamic column values
        cursor.execute("""
            SELECT dc.column_name, dcv.value
            FROM dynamic_column_values dcv
            JOIN dynamic_columns dc ON dcv.column_id = dc.id
            WHERE dcv.call_id = ?
        """, (call_id,))

        dynamic_values = cursor.fetchall()
        dynamic_columns = {row[0]: row[1] for row in dynamic_values}

        # Prepare call data for vector DB
        call_data = {
            'transcription': call_dict.get('transcription'),
            'phone_number': call_dict.get('phone_number'),
            'amocrm_lead_id': call_dict.get('amocrm_lead_id'),
            'dynamic_columns': dynamic_columns
        }

        # Add to vector DB
        vdb = get_vector_db()
        success = vdb.add_call(call_id, call_data)

        if success:
            print(f"  📊 Synced call {call_id} to Vector DB")
        else:
            print(f"  ⚠️  Failed to sync call {call_id} to Vector DB")


def run_full_analysis(task_id: str, column_id: int, time_range: str):
    """
    Background task for full analysis
    """
    import json

    with get_db() as conn:
        cursor = conn.cursor()

        # Update task status
        cursor.execute("""
            UPDATE analysis_tasks
            SET status = 'running'
            WHERE id = ?
        """, (task_id,))
        conn.commit()

        try:
            # Get column
            cursor.execute("SELECT * FROM dynamic_columns WHERE id = ?", (column_id,))
            column = cursor.fetchone()
            col_dict = dict(column)

            list_options = None
            if col_dict.get('list_options'):
                list_options = json.loads(col_dict['list_options'])

            # Get calls in time_range
            query = "SELECT * FROM calls WHERE transcription IS NOT NULL"
            params = []

            if time_range != "all":
                cutoff = datetime.now()
                if time_range == "1day":
                    cutoff -= timedelta(days=1)
                elif time_range == "3days":
                    cutoff -= timedelta(days=3)
                elif time_range == "1week":
                    cutoff -= timedelta(days=7)
                elif time_range == "1month":
                    cutoff -= timedelta(days=30)

                query += " AND (created_at >= ? OR call_created_at >= ?)"
                cutoff_ts = int(cutoff.timestamp())
                params.append(cutoff_ts)
                params.append(cutoff_ts)

            cursor.execute(query, params)
            calls = cursor.fetchall()

            total = len(calls)
            processed = 0

            ai_service = get_ai_service()

            for i, call in enumerate(calls):
                call_dict = dict(call)

                # Extract value
                result = ai_service.extract_dynamic_field(
                    call_dict['transcription'],
                    col_dict['description'],
                    col_dict['data_type'],
                    list_options
                )

                # Save value
                cursor.execute("""
                    INSERT OR REPLACE INTO dynamic_column_values
                    (call_id, column_id, value, confidence)
                    VALUES (?, ?, ?, ?)
                """, (
                    call_dict['id'],
                    column_id,
                    str(result.get('value')) if result.get('value') is not None else None,
                    result.get('confidence', 0.0)
                ))

                processed += 1

                # Update progress
                progress = int((i + 1) / total * 100)
                cursor.execute("""
                    UPDATE analysis_tasks
                    SET progress = ?, processed_items = ?
                    WHERE id = ?
                """, (progress, processed, task_id))

                conn.commit()

            # Complete task
            result_data = {
                "processed": processed,
                "total": total,
                "column_id": column_id
            }

            cursor.execute("""
                UPDATE analysis_tasks
                SET status = 'completed',
                    progress = 100,
                    result = ?,
                    completed_at = ?
                WHERE id = ?
            """, (json.dumps(result_data), datetime.now().isoformat(), task_id))

            conn.commit()

            print(f"✅ Analysis completed: {processed}/{total} calls")

            # Sync all analyzed calls to AmoCRM and Vector DB
            print(f"🔄 Syncing analyzed calls to AmoCRM and Vector DB...")
            for call in calls:
                sync_call_to_amocrm(call['id'])
                sync_call_to_vector_db(call['id'])
            print(f"✅ Synced to AmoCRM and Vector DB")

        except Exception as e:
            # Fail task
            cursor.execute("""
                UPDATE analysis_tasks
                SET status = 'failed',
                    result = ?,
                    completed_at = ?
                WHERE id = ?
            """, (json.dumps({"error": str(e)}), datetime.now().isoformat(), task_id))

            conn.commit()

            print(f"❌ Analysis failed: {e}")


# ============================================================================
# STARTUP
# ============================================================================

def sync_columns_to_amocrm():
    """
    Auto-sync all columns without amocrm_field_id to AmoCRM
    Runs on startup to ensure DB and AmoCRM are in sync
    """
    import json
    from backend.amocrm_sync import get_amocrm_sync

    with get_db() as conn:
        cursor = conn.cursor()

        # Get columns without amocrm_field_id
        cursor.execute("""
            SELECT * FROM dynamic_columns
            WHERE amocrm_field_id IS NULL
        """)

        columns_to_sync = cursor.fetchall()

        if not columns_to_sync:
            print("✅ All columns already synced with AmoCRM")
            return

        print(f"🔄 Syncing {len(columns_to_sync)} columns to AmoCRM...")

        amocrm_sync = get_amocrm_sync()
        synced_count = 0

        for column in columns_to_sync:
            col_dict = dict(column)

            # Parse list_options
            list_options = None
            if col_dict.get('list_options'):
                try:
                    list_options = json.loads(col_dict['list_options'])
                except:
                    pass

            # Create in AmoCRM
            amocrm_field_id = amocrm_sync.create_custom_field(
                column_name=col_dict['column_name'],
                title=col_dict['title'],
                data_type=col_dict['data_type'],
                list_options=list_options
            )

            if amocrm_field_id:
                # Update database
                cursor.execute("""
                    UPDATE dynamic_columns
                    SET amocrm_field_id = ?
                    WHERE id = ?
                """, (amocrm_field_id, col_dict['id']))

                synced_count += 1
                print(f"  ✅ {col_dict['title']} → AmoCRM field #{amocrm_field_id}")
            else:
                print(f"  ❌ Failed to sync: {col_dict['title']}")

        conn.commit()
        print(f"✅ Synced {synced_count}/{len(columns_to_sync)} columns to AmoCRM")


def sync_calls_to_vector_db():
    """
    Auto-sync all calls to Vector DB on startup
    Only syncs calls that are not yet in vector DB
    """
    from backend.vector_db import get_vector_db

    print("🔄 Syncing calls to Vector DB...")

    vdb = get_vector_db()
    initial_count = vdb.get_count()

    with get_db() as conn:
        cursor = conn.cursor()

        # Get all calls
        cursor.execute("SELECT id FROM calls")
        all_calls = cursor.fetchall()

        if not all_calls:
            print("✅ No calls to sync")
            return

        synced_count = 0
        for call in all_calls:
            call_id = call[0]

            # Get call data
            cursor.execute("SELECT * FROM calls WHERE id = ?", (call_id,))
            call_data = cursor.fetchone()

            if not call_data:
                continue

            call_dict = dict(call_data)

            # Get dynamic column values
            cursor.execute("""
                SELECT dc.column_name, dcv.value
                FROM dynamic_column_values dcv
                JOIN dynamic_columns dc ON dcv.column_id = dc.id
                WHERE dcv.call_id = ?
            """, (call_id,))

            dynamic_values = cursor.fetchall()
            dynamic_columns = {row[0]: row[1] for row in dynamic_values}

            # Prepare call data for vector DB
            call_data_dict = {
                'transcription': call_dict.get('transcription'),
                'phone_number': call_dict.get('phone_number'),
                'amocrm_lead_id': call_dict.get('amocrm_lead_id'),
                'dynamic_columns': dynamic_columns
            }

            # Add to vector DB (upsert - will update if exists)
            if vdb.add_call(call_id, call_data_dict):
                synced_count += 1

    final_count = vdb.get_count()
    print(f"✅ Vector DB sync complete: {synced_count} calls processed, {final_count} total indexed")


@app.on_event("startup")
async def startup_event():
    """Initialize database and start call updater"""
    from backend.database import init_database, migrate_old_data
    from backend.call_updater import get_updater
    import asyncio

    print("=" * 60)
    print("🚀 Starting Call Analysis API")
    print("=" * 60)

    init_database()
    # migrate_old_data()  # Disabled: using new main.db

    # Auto-sync columns to AmoCRM
    sync_columns_to_amocrm()

    print("✅ Backend ready!")
    print("=" * 60)

    # Start call updater in background
    try:
        updater = get_updater()
        task = asyncio.create_task(updater.run_forever())
        # Keep reference to task to prevent garbage collection
        app.state.updater_task = task
        print("🤖 Call updater started in background")
    except Exception as e:
        print(f"❌ Failed to start call updater: {e}")
        import traceback
        traceback.print_exc()

    # Auto-sync calls to Vector DB in background (don't block startup)
    async def background_vector_sync():
        """Sync vector DB in background after startup"""
        await asyncio.sleep(5)  # Wait 5 seconds after startup
        try:
            await asyncio.to_thread(sync_calls_to_vector_db)
        except Exception as e:
            print(f"❌ Vector DB sync failed: {e}")

    asyncio.create_task(background_vector_sync())


@app.on_event("shutdown")
async def shutdown_event():
    """Stop call updater on shutdown"""
    from backend.call_updater import get_updater
    import asyncio

    updater = get_updater()
    updater.stop()

    # Cancel the background task
    if hasattr(app.state, 'updater_task'):
        app.state.updater_task.cancel()
        try:
            await app.state.updater_task
        except asyncio.CancelledError:
            pass

    print("🛑 Call updater stopped")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
