#!/usr/bin/env python3
"""
Objection Analysis Routes
- List objection categories with stats (matrix view)
- List objections by operator (performance view)
- Get individual objection instances
- Analyze calls for objections
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import sqlite3
import json

from backend.dependencies import get_current_user
from backend.database import DB_PATH

router = APIRouter(prefix="/api/objections", tags=["Objections"])


# ============================================================================
# Pydantic Schemas
# ============================================================================

class ObjectionCategoryResponse(BaseModel):
    """Objection category with stats"""
    id: int
    name: str
    name_uz: Optional[str] = None
    name_ru: Optional[str] = None
    name_en: Optional[str] = None
    description: Optional[str] = None
    example_phrases: Optional[List[str]] = None
    recommendation: Optional[str] = None
    color: str = "#6366f1"
    icon: str = "solar:chat-round-warning-outline"
    is_system: bool = False

    # Stats
    total_count: int = 0
    avg_score: Optional[float] = 0
    success_rate: Optional[float] = 0  # % of was_resolved
    ignored_rate: Optional[float] = 0  # % of was_ignored


class ObjectionInstanceResponse(BaseModel):
    """Single objection instance"""
    id: int
    call_id: int
    category_id: Optional[int] = None
    operator_id: Optional[int] = None
    operator_name: Optional[str] = None
    objection_text: str
    objection_group: Optional[str] = None
    start_time_sec: Optional[float] = None
    end_time_sec: Optional[float] = None
    duration_sec: Optional[float] = None
    was_handled: bool = False
    handling_score: int = 0
    was_resolved: bool = False
    clarifying_questions: int = 0
    was_ignored: bool = False
    analyzed_at: Optional[str] = None


class OperatorObjectionStats(BaseModel):
    """Operator's objection handling stats per category"""
    operator_name: str
    operator_id: Optional[int] = None
    category_name: str
    category_name_localized: Optional[str] = None
    total_objections: int = 0
    percentage_of_calls: float = 0  # % of operator's calls with this objection
    avg_handling_score: float = 0
    success_rate: float = 0  # % resolved
    ignored_rate: float = 0  # % ignored
    avg_clarifying_questions: float = 0


class CategoryMatrixRow(BaseModel):
    """One row in the category matrix (aggregated stats)"""
    category_id: int
    category_name: str
    category_name_uz: Optional[str] = None
    category_name_ru: Optional[str] = None
    category_name_en: Optional[str] = None
    color: str = "#6366f1"
    icon: str = "solar:chat-round-warning-outline"
    example_phrase: Optional[str] = None

    # Stats
    total_count: int = 0
    percentage_of_all: float = 0  # % of all objections
    avg_handling_score: float = 0
    success_rate: float = 0
    avg_duration_sec: float = 0
    repeat_rate: float = 0  # % that occurred multiple times in same call

    # Localized fields
    description: Optional[str] = None
    description_uz: Optional[str] = None
    description_ru: Optional[str] = None
    description_en: Optional[str] = None
    recommendation: Optional[str] = None
    recommendation_uz: Optional[str] = None
    recommendation_ru: Optional[str] = None
    recommendation_en: Optional[str] = None


class OperatorPerformanceRow(BaseModel):
    """One row in operator performance table"""
    operator_name: str
    operator_id: Optional[int] = None
    category_name: str
    category_name_localized: Optional[str] = None
    color: str = "#6366f1"

    # Stats
    objection_count: int = 0
    percentage_of_calls: float = 0
    avg_handling_score: float = 0
    success_rate: float = 0
    ignored_rate: float = 0
    avg_clarifying_questions: float = 0


class CategoryMatrixResponse(BaseModel):
    """Full category matrix response"""
    categories: List[CategoryMatrixRow]
    total_objections: int
    total_calls_with_objections: int
    avg_objections_per_call: float


class OperatorPerformanceResponse(BaseModel):
    """Operator performance response"""
    data: List[OperatorPerformanceRow]
    operators: List[str]
    categories: List[str]


class ObjectionListResponse(BaseModel):
    """Paginated objection instances"""
    data: List[ObjectionInstanceResponse]
    total: int
    page: int
    limit: int


# ============================================================================
# Helper Functions
# ============================================================================

def get_date_filter(time_range: str) -> Optional[int]:
    """Convert time range to Unix timestamp for filtering by call created_at"""
    now = datetime.now()

    if time_range == "today":
        start = now - timedelta(days=1)
    elif time_range == "week":
        start = now - timedelta(days=7)
    elif time_range == "month":
        start = now - timedelta(days=30)
    elif time_range == "year":
        start = now - timedelta(days=365)
    elif time_range == "all":
        return None
    else:
        return None

    return int(start.timestamp())


# ============================================================================
# API Endpoints
# ============================================================================

@router.get("/categories", response_model=List[ObjectionCategoryResponse])
async def get_objection_categories(
    user: dict = Depends(get_current_user)
):
    """Get all objection categories for the user with stats"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("""
        SELECT
            oc.*,
            COALESCE(
                (SELECT COUNT(*) FROM objection_instances oi WHERE oi.category_id = oc.id),
                0
            ) as total_count,
            COALESCE(
                (SELECT AVG(handling_score) FROM objection_instances oi WHERE oi.category_id = oc.id),
                0
            ) as avg_score,
            COALESCE(
                (SELECT AVG(CASE WHEN was_resolved = 1 THEN 100.0 ELSE 0 END) FROM objection_instances oi WHERE oi.category_id = oc.id),
                0
            ) as success_rate,
            COALESCE(
                (SELECT AVG(CASE WHEN was_ignored = 1 THEN 100.0 ELSE 0 END) FROM objection_instances oi WHERE oi.category_id = oc.id),
                0
            ) as ignored_rate
        FROM objection_categories oc
        WHERE oc.user_id = ?
        ORDER BY total_count DESC
    """, (user['id'],))

    rows = cursor.fetchall()
    conn.close()

    result = []
    for row in rows:
        cat = dict(row)
        # Parse example_phrases JSON
        if cat.get('example_phrases'):
            try:
                cat['example_phrases'] = json.loads(cat['example_phrases'])
            except:
                cat['example_phrases'] = []
        result.append(ObjectionCategoryResponse(**cat))

    return result


@router.get("/matrix", response_model=CategoryMatrixResponse)
async def get_category_matrix(
    time_range: str = Query("all", description="Time range: today, week, month, year, all"),
    operator_name: Optional[str] = Query(None, description="Filter by single operator (deprecated)"),
    operator_names: Optional[str] = Query(None, description="Filter by multiple operators (comma-separated)"),
    column_filters: Optional[str] = Query(None, description="JSON string with column filters: {column: {min, max}}"),
    user: dict = Depends(get_current_user)
):
    """Get objection category matrix with aggregated stats"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Build WHERE clause - filter by call's created_at
    where_clauses = ["oi.user_id = ?"]
    params = [user['id']]

    date_filter = get_date_filter(time_range)
    if date_filter:
        where_clauses.append("c.created_at >= ?")
        params.append(date_filter)

    # Support multiple operators (comma-separated) or single operator
    if operator_names:
        ops = [op.strip() for op in operator_names.split(',') if op.strip()]
        if ops:
            placeholders = ','.join(['?' for _ in ops])
            where_clauses.append(f"oi.operator_name IN ({placeholders})")
            params.extend(ops)
    elif operator_name:
        where_clauses.append("oi.operator_name = ?")
        params.append(operator_name)

    where_sql = " AND ".join(where_clauses)

    # Get total stats - join with calls table
    cursor.execute(f"""
        SELECT
            COUNT(*) as total_objections,
            COUNT(DISTINCT oi.call_id) as total_calls
        FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        WHERE {where_sql}
    """, params)

    totals = cursor.fetchone()
    total_objections = totals['total_objections'] or 0
    total_calls = totals['total_calls'] or 1

    # Get category stats - join with calls table for date filtering
    category_where = where_sql.replace('oi.user_id = ?', 'oi.user_id = oc.user_id')
    cursor.execute(f"""
        SELECT
            oc.id as category_id,
            oc.name as category_name,
            oc.name_uz as category_name_uz,
            oc.name_ru as category_name_ru,
            oc.name_en as category_name_en,
            oc.color,
            oc.icon,
            oc.description,
            oc.description_uz,
            oc.description_ru,
            oc.description_en,
            oc.recommendation,
            oc.recommendation_uz,
            oc.recommendation_ru,
            oc.recommendation_en,
            oc.example_phrases,
            COUNT(oi.id) as total_count,
            ROUND(COUNT(oi.id) * 100.0 / NULLIF(?, 0), 1) as percentage_of_all,
            ROUND(AVG(oi.handling_score), 1) as avg_handling_score,
            ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 1) as success_rate,
            ROUND(AVG(COALESCE(oi.duration_sec, 0)), 1) as avg_duration_sec
        FROM objection_categories oc
        LEFT JOIN objection_instances oi ON oi.category_id = oc.id AND oi.user_id = oc.user_id
        LEFT JOIN calls c ON c.id = oi.call_id
        WHERE oc.user_id = ? AND ({category_where} OR oi.id IS NULL)
        GROUP BY oc.id
        HAVING COUNT(oi.id) > 0
        ORDER BY total_count DESC
    """, [total_objections] + [user['id']] + params[1:])

    categories = []
    for row in cursor.fetchall():
        cat = dict(row)
        # Get example phrase
        if cat.get('example_phrases'):
            try:
                phrases = json.loads(cat['example_phrases'])
                cat['example_phrase'] = phrases[0] if phrases else None
            except:
                cat['example_phrase'] = None
        del cat['example_phrases']
        categories.append(cat)

    conn.close()

    # Apply number filters (min-max) from column_filters
    if column_filters:
        try:
            filters = json.loads(column_filters)
            filtered_categories = []
            for cat in categories:
                include = True
                for col_key, filter_val in filters.items():
                    if not filter_val:
                        continue
                    min_val = filter_val.get('min')
                    max_val = filter_val.get('max')
                    cat_val = cat.get(col_key)

                    if cat_val is not None:
                        if min_val is not None and min_val != '':
                            if float(cat_val) < float(min_val):
                                include = False
                                break
                        if max_val is not None and max_val != '':
                            if float(cat_val) > float(max_val):
                                include = False
                                break

                if include:
                    filtered_categories.append(cat)
            categories = filtered_categories
        except Exception as e:
            print(f"Error parsing column_filters: {e}")

    # Convert to response model
    categories = [CategoryMatrixRow(**cat) for cat in categories]

    return CategoryMatrixResponse(
        categories=categories,
        total_objections=total_objections,
        total_calls_with_objections=total_calls,
        avg_objections_per_call=round(total_objections / total_calls, 2) if total_calls > 0 else 0
    )


@router.get("/by-operator", response_model=OperatorPerformanceResponse)
async def get_objections_by_operator(
    time_range: str = Query("all", description="Time range: today, week, month, year, all"),
    category: Optional[str] = Query(None, description="Filter by single category name (deprecated)"),
    categories: Optional[str] = Query(None, description="Filter by multiple categories (comma-separated)"),
    column_filters: Optional[str] = Query(None, description="JSON string with column filters: {column: {min, max}}"),
    user: dict = Depends(get_current_user),
    lang: str = Query("uz", description="Language for category names: uz, ru, en")
):
    """Get objection handling performance by operator"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Build WHERE clause - filter by call's created_at
    where_clauses = ["oi.user_id = ?"]
    params = [user['id']]

    date_filter = get_date_filter(time_range)
    if date_filter:
        where_clauses.append("c.created_at >= ?")
        params.append(date_filter)

    # Support multiple categories (comma-separated) or single category
    # Note: Filter by category_id using subquery to match oc.name (what frontend sends)
    # Using UPPER() for case-insensitive matching
    if categories:
        cats = [cat.strip().upper() for cat in categories.split(',') if cat.strip()]
        if cats:
            placeholders = ','.join(['?' for _ in cats])
            where_clauses.append(f"oi.category_id IN (SELECT id FROM objection_categories WHERE user_id = ? AND UPPER(name) IN ({placeholders}))")
            params.append(user['id'])
            params.extend(cats)
    elif category:
        where_clauses.append("oi.category_id IN (SELECT id FROM objection_categories WHERE user_id = ? AND UPPER(name) = UPPER(?))")
        params.append(user['id'])
        params.append(category)

    where_sql = " AND ".join(where_clauses)

    # Language field mapping
    lang_field = f"name_{lang}" if lang in ["uz", "ru", "en"] else "name_uz"

    # Get operator-category breakdown - join with calls table
    cursor.execute(f"""
        SELECT
            oi.operator_name,
            oi.operator_id,
            oc.name as category_name,
            COALESCE(oc.{lang_field}, oc.name) as category_name_localized,
            oc.color,
            COUNT(oi.id) as objection_count,
            ROUND(AVG(oi.handling_score), 1) as avg_handling_score,
            ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 1) as success_rate,
            ROUND(AVG(CASE WHEN oi.was_ignored = 1 THEN 100.0 ELSE 0 END), 1) as ignored_rate,
            ROUND(AVG(oi.clarifying_questions), 1) as avg_clarifying_questions
        FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        LEFT JOIN objection_categories oc ON oc.id = oi.category_id
        WHERE {where_sql}
        GROUP BY oi.operator_name, oi.objection_group
        ORDER BY oi.operator_name, objection_count DESC
    """, params)

    rows = cursor.fetchall()

    # Calculate percentage_of_calls for each operator
    # First get operator's total calls - join with calls table
    cursor.execute(f"""
        SELECT oi.operator_name, COUNT(DISTINCT oi.call_id) as total_calls
        FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        WHERE {where_sql}
        GROUP BY oi.operator_name
    """, params)

    operator_calls = {row['operator_name']: row['total_calls'] for row in cursor.fetchall()}

    data = []
    operators = set()
    categories_set = set()

    for row in rows:
        r = dict(row)
        operators.add(r['operator_name'])
        categories_set.add(r['category_name'])

        # Calculate percentage of calls
        total_calls = operator_calls.get(r['operator_name'], 1)
        r['percentage_of_calls'] = round(r['objection_count'] * 100.0 / total_calls, 1) if total_calls > 0 else 0

        data.append(r)

    conn.close()

    # Apply number filters (min-max) from column_filters
    if column_filters:
        try:
            filters = json.loads(column_filters)
            filtered_data = []
            for item in data:
                include = True
                for col_key, filter_val in filters.items():
                    if not filter_val:
                        continue
                    min_val = filter_val.get('min')
                    max_val = filter_val.get('max')
                    item_val = item.get(col_key)

                    if item_val is not None:
                        if min_val is not None and min_val != '':
                            if float(item_val) < float(min_val):
                                include = False
                                break
                        if max_val is not None and max_val != '':
                            if float(item_val) > float(max_val):
                                include = False
                                break

                if include:
                    filtered_data.append(item)
            data = filtered_data
        except Exception as e:
            print(f"Error parsing column_filters: {e}")

    # Get ALL categories for filter options (not just filtered ones)
    # Need a new connection since previous cursor might be in use
    conn2 = sqlite3.connect(DB_PATH)
    cursor2 = conn2.cursor()
    cursor2.execute("""
        SELECT DISTINCT oc.name
        FROM objection_categories oc
        JOIN objection_instances oi ON oi.category_id = oc.id AND oi.user_id = oc.user_id
        WHERE oc.user_id = ?
        ORDER BY oc.name
    """, (user['id'],))
    all_categories = [row[0] for row in cursor2.fetchall()]
    conn2.close()

    conn.close()

    # Convert to response model
    data = [OperatorPerformanceRow(**item) for item in data]

    return OperatorPerformanceResponse(
        data=data,
        operators=sorted(list(operators)),
        categories=all_categories  # Return ALL categories for filter dropdown
    )


@router.get("/instances", response_model=ObjectionListResponse)
async def get_objection_instances(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    time_range: str = Query("all"),
    operator_name: Optional[str] = None,
    category: Optional[str] = None,
    call_id: Optional[int] = None,
    user: dict = Depends(get_current_user)
):
    """Get paginated list of objection instances"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Build WHERE clause - filter by call's created_at
    where_clauses = ["oi.user_id = ?"]
    params = [user['id']]

    date_filter = get_date_filter(time_range)
    if date_filter:
        where_clauses.append("c.created_at >= ?")
        params.append(date_filter)

    if operator_name:
        where_clauses.append("oi.operator_name = ?")
        params.append(operator_name)

    if category:
        where_clauses.append("oi.objection_group = ?")
        params.append(category)

    if call_id:
        where_clauses.append("oi.call_id = ?")
        params.append(call_id)

    where_sql = " AND ".join(where_clauses)

    # Get total count - join with calls table
    cursor.execute(f"""
        SELECT COUNT(*) as cnt
        FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        WHERE {where_sql}
    """, params)
    total = cursor.fetchone()['cnt']

    # Get paginated data - join with calls table
    offset = (page - 1) * limit
    cursor.execute(f"""
        SELECT oi.* FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        WHERE {where_sql}
        ORDER BY c.created_at DESC
        LIMIT ? OFFSET ?
    """, params + [limit, offset])

    data = [ObjectionInstanceResponse(**dict(row)) for row in cursor.fetchall()]
    conn.close()

    return ObjectionListResponse(
        data=data,
        total=total,
        page=page,
        limit=limit
    )


@router.get("/operators")
async def get_operators_list(
    user: dict = Depends(get_current_user)
):
    """Get list of operators with objection data"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("""
        SELECT DISTINCT operator_name, operator_id
        FROM objection_instances
        WHERE user_id = ? AND operator_name IS NOT NULL
        ORDER BY operator_name
    """, (user['id'],))

    operators = [{"name": row['operator_name'], "id": row['operator_id']} for row in cursor.fetchall()]
    conn.close()

    return operators


@router.get("/stats")
async def get_objection_stats(
    time_range: str = Query("all"),
    user: dict = Depends(get_current_user)
):
    """Get overall objection statistics"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    # Build WHERE clause - filter by call's created_at
    where_clauses = ["oi.user_id = ?"]
    params = [user['id']]

    date_filter = get_date_filter(time_range)
    if date_filter:
        where_clauses.append("c.created_at >= ?")
        params.append(date_filter)

    where_sql = " AND ".join(where_clauses)

    cursor.execute(f"""
        SELECT
            COUNT(*) as total_objections,
            COUNT(DISTINCT oi.call_id) as calls_with_objections,
            COUNT(DISTINCT oi.operator_name) as operators_count,
            ROUND(AVG(oi.handling_score), 1) as avg_handling_score,
            ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 1) as overall_success_rate,
            ROUND(AVG(CASE WHEN oi.was_ignored = 1 THEN 100.0 ELSE 0 END), 1) as overall_ignored_rate
        FROM objection_instances oi
        JOIN calls c ON c.id = oi.call_id
        WHERE {where_sql}
    """, params)

    row = cursor.fetchone()
    conn.close()

    return dict(row) if row else {}
