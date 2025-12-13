"""
Dify AI Integration API Endpoints
These endpoints are designed to be called by Dify AI as tools.
They use API key authentication instead of JWT.
"""

import sqlite3
from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, HTTPException, Header, Query
from pydantic import BaseModel
import os

router = APIRouter(prefix="/api/dify", tags=["Dify AI"])

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "main.db")

# Simple API key for Dify (you can change this)
DIFY_API_KEY = os.getenv("DIFY_API_KEY", "dify-xanavi-secret-key-2024")


def verify_api_key(api_key: str = Header(..., alias="X-API-Key")):
    """Verify Dify API key"""
    if api_key != DIFY_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")
    return True


def get_db():
    """Get database connection"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


# Response models
class StatsResponse(BaseModel):
    total_calls: int
    calls_today: int
    calls_this_week: int
    total_operators: int
    avg_quality_score: float
    calls_with_objections: int
    success_message: str


class OperatorStats(BaseModel):
    operator_id: int
    operator_name: str
    total_calls: int
    avg_quality_score: float
    calls_today: int


class OperatorsResponse(BaseModel):
    operators: list[OperatorStats]
    total_operators: int
    best_operator: Optional[str]
    success_message: str


class CallSummary(BaseModel):
    call_id: int
    operator_name: str
    phone_number: str
    created_at: str
    quality_score: Optional[int]
    has_objections: bool


class RecentCallsResponse(BaseModel):
    calls: list[CallSummary]
    total_count: int
    success_message: str


class QualityStatsResponse(BaseModel):
    avg_total_score: float
    avg_opening: float
    avg_discovery: float
    avg_presentation: float
    avg_objection: float
    avg_closing: float
    assessed_calls: int
    success_message: str


class ObjectionStatsResponse(BaseModel):
    total_objections: int
    calls_with_objections: int
    success_rate: float
    top_categories: list[dict]
    success_message: str


# ============== ENDPOINTS ==============

@router.get("/stats", response_model=StatsResponse)
async def get_general_stats(
    user_id: int = Query(default=8, description="User ID"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get general statistics about calls and operators.
    Use this to answer questions like:
    - "Bugungi statistika qanday?"
    - "Jami qancha qo'ng'iroq bor?"
    - "Operatorlar soni qancha?"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    # Calculate timestamps
    now = datetime.now()
    today_start = int(datetime(now.year, now.month, now.day).timestamp())
    week_start = int((now - timedelta(days=7)).timestamp())

    # Total calls
    cursor.execute("SELECT COUNT(*) FROM calls WHERE user_id = ?", (user_id,))
    total_calls = cursor.fetchone()[0]

    # Calls today
    cursor.execute(
        "SELECT COUNT(*) FROM calls WHERE user_id = ? AND call_created_at >= ?",
        (user_id, today_start)
    )
    calls_today = cursor.fetchone()[0]

    # Calls this week
    cursor.execute(
        "SELECT COUNT(*) FROM calls WHERE user_id = ? AND call_created_at >= ?",
        (user_id, week_start)
    )
    calls_this_week = cursor.fetchone()[0]

    # Total operators
    cursor.execute(
        "SELECT COUNT(DISTINCT responsible_user_id) FROM calls WHERE user_id = ? AND responsible_user_id IS NOT NULL",
        (user_id,)
    )
    total_operators = cursor.fetchone()[0]

    # Average quality score
    cursor.execute("""
        SELECT AVG(cqs.total_score)
        FROM call_quality_scores cqs
        JOIN calls c ON c.id = cqs.call_id
        WHERE c.user_id = ? AND cqs.total_score IS NOT NULL
    """, (user_id,))
    avg_quality = cursor.fetchone()[0] or 0

    # Calls with objections
    cursor.execute("""
        SELECT COUNT(DISTINCT co.call_id)
        FROM objection_instances co
        JOIN calls c ON c.id = co.call_id
        WHERE c.user_id = ?
    """, (user_id,))
    calls_with_objections = cursor.fetchone()[0]

    conn.close()

    return StatsResponse(
        total_calls=total_calls,
        calls_today=calls_today,
        calls_this_week=calls_this_week,
        total_operators=total_operators,
        avg_quality_score=round(avg_quality, 1),
        calls_with_objections=calls_with_objections,
        success_message=f"Statistika: Bugun {calls_today} ta qo'ng'iroq, jami {total_calls} ta, {total_operators} ta operator."
    )


@router.get("/operators", response_model=OperatorsResponse)
async def get_operators_stats(
    user_id: int = Query(default=8, description="User ID"),
    limit: int = Query(default=10, description="Number of operators to return"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get operator statistics and rankings.
    Use this to answer questions like:
    - "Eng yaxshi operator kim?"
    - "Operatorlar statistikasi"
    - "Kim ko'p qo'ng'iroq qilgan?"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    today_start = int(datetime.now().replace(hour=0, minute=0, second=0).timestamp())

    cursor.execute("""
        SELECT
            c.responsible_user_id as operator_id,
            c.operator_name,
            COUNT(*) as total_calls,
            AVG(cqs.total_score) as avg_score,
            SUM(CASE WHEN c.call_created_at >= ? THEN 1 ELSE 0 END) as calls_today
        FROM calls c
        LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
        WHERE c.user_id = ? AND c.responsible_user_id IS NOT NULL
        GROUP BY c.responsible_user_id, c.operator_name
        ORDER BY avg_score DESC NULLS LAST
        LIMIT ?
    """, (today_start, user_id, limit))

    rows = cursor.fetchall()
    conn.close()

    operators = []
    best_operator = None

    for i, row in enumerate(rows):
        op = OperatorStats(
            operator_id=row['operator_id'],
            operator_name=row['operator_name'] or f"Operator #{row['operator_id']}",
            total_calls=row['total_calls'],
            avg_quality_score=round(row['avg_score'] or 0, 1),
            calls_today=row['calls_today']
        )
        operators.append(op)
        if i == 0 and row['avg_score']:
            best_operator = op.operator_name

    return OperatorsResponse(
        operators=operators,
        total_operators=len(operators),
        best_operator=best_operator,
        success_message=f"Eng yaxshi operator: {best_operator} ({operators[0].avg_quality_score} ball)" if best_operator else "Operatorlar ma'lumoti topildi."
    )


@router.get("/calls/recent", response_model=RecentCallsResponse)
async def get_recent_calls(
    user_id: int = Query(default=8, description="User ID"),
    limit: int = Query(default=10, description="Number of calls to return"),
    operator_name: Optional[str] = Query(default=None, description="Filter by operator name"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get recent calls with summary info.
    Use this to answer questions like:
    - "Oxirgi qo'ng'iroqlar"
    - "Bugungi qo'ng'iroqlar ro'yxati"
    - "[Operator] ning qo'ng'iroqlari"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    query = """
        SELECT
            c.id,
            c.operator_name,
            c.phone_number,
            c.call_created_at,
            cqs.total_score,
            (SELECT COUNT(*) FROM objection_instances co WHERE co.call_id = c.id) > 0 as has_objections
        FROM calls c
        LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
        WHERE c.user_id = ?
    """
    params = [user_id]

    if operator_name:
        query += " AND c.operator_name LIKE ?"
        params.append(f"%{operator_name}%")

    query += " ORDER BY c.call_created_at DESC LIMIT ?"
    params.append(limit)

    cursor.execute(query, params)
    rows = cursor.fetchall()

    # Get total count
    cursor.execute("SELECT COUNT(*) FROM calls WHERE user_id = ?", (user_id,))
    total = cursor.fetchone()[0]

    conn.close()

    calls = []
    for row in rows:
        calls.append(CallSummary(
            call_id=row['id'],
            operator_name=row['operator_name'] or "Noma'lum",
            phone_number=row['phone_number'] or "Noma'lum",
            created_at=datetime.fromtimestamp(row['call_created_at']).strftime("%Y-%m-%d %H:%M") if row['call_created_at'] else "Noma'lum",
            quality_score=row['total_score'],
            has_objections=bool(row['has_objections'])
        ))

    return RecentCallsResponse(
        calls=calls,
        total_count=total,
        success_message=f"Oxirgi {len(calls)} ta qo'ng'iroq ko'rsatildi. Jami {total} ta qo'ng'iroq mavjud."
    )


@router.get("/quality", response_model=QualityStatsResponse)
async def get_quality_stats(
    user_id: int = Query(default=8, description="User ID"),
    days: int = Query(default=30, description="Number of days to analyze"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get call quality assessment statistics.
    Use this to answer questions like:
    - "Qo'ng'iroqlar sifati qanday?"
    - "O'rtacha ball qancha?"
    - "Qaysi bosqichda muammo bor?"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    start_date = int((datetime.now() - timedelta(days=days)).timestamp())

    cursor.execute("""
        SELECT
            AVG(cqs.total_score) as avg_total,
            AVG(cqs.opening_score) as avg_opening,
            AVG(cqs.discovery_score) as avg_discovery,
            AVG(cqs.presentation_score) as avg_presentation,
            AVG(cqs.objection_score) as avg_objection,
            AVG(cqs.closing_score) as avg_closing,
            COUNT(*) as count
        FROM call_quality_scores cqs
        JOIN calls c ON c.id = cqs.call_id
        WHERE c.user_id = ? AND c.call_created_at >= ?
    """, (user_id, start_date))

    row = cursor.fetchone()
    conn.close()

    return QualityStatsResponse(
        avg_total_score=round(row['avg_total'] or 0, 1),
        avg_opening=round(row['avg_opening'] or 0, 1),
        avg_discovery=round(row['avg_discovery'] or 0, 1),
        avg_presentation=round(row['avg_presentation'] or 0, 1),
        avg_objection=round(row['avg_objection'] or 0, 1),
        avg_closing=round(row['avg_closing'] or 0, 1),
        assessed_calls=row['count'],
        success_message=f"O'rtacha sifat balli: {round(row['avg_total'] or 0, 1)}. {row['count']} ta qo'ng'iroq baholangan."
    )


@router.get("/objections", response_model=ObjectionStatsResponse)
async def get_objection_stats(
    user_id: int = Query(default=8, description="User ID"),
    days: int = Query(default=30, description="Number of days to analyze"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Get objection handling statistics.
    Use this to answer questions like:
    - "E'tirozlar statistikasi"
    - "Qaysi e'tirozlar ko'p?"
    - "E'tirozlar bilan ishlash qanday?"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    start_date = int((datetime.now() - timedelta(days=days)).timestamp())

    # Total objections
    cursor.execute("""
        SELECT COUNT(*) as total
        FROM objection_instances co
        JOIN calls c ON c.id = co.call_id
        WHERE c.user_id = ? AND c.call_created_at >= ?
    """, (user_id, start_date))
    total_objections = cursor.fetchone()['total']

    # Calls with objections
    cursor.execute("""
        SELECT COUNT(DISTINCT co.call_id) as count
        FROM objection_instances co
        JOIN calls c ON c.id = co.call_id
        WHERE c.user_id = ? AND c.call_created_at >= ?
    """, (user_id, start_date))
    calls_with_objections = cursor.fetchone()['count']

    # Success rate
    cursor.execute("""
        SELECT
            COUNT(CASE WHEN co.was_resolved = 1 THEN 1 END) as resolved,
            COUNT(*) as total
        FROM objection_instances co
        JOIN calls c ON c.id = co.call_id
        WHERE c.user_id = ? AND c.call_created_at >= ?
    """, (user_id, start_date))
    row = cursor.fetchone()
    success_rate = (row['resolved'] / row['total'] * 100) if row['total'] > 0 else 0

    # Top categories
    cursor.execute("""
        SELECT
            oc.name as category,
            COUNT(*) as count
        FROM objection_instances co
        JOIN objection_categories oc ON oc.id = co.category_id
        JOIN calls c ON c.id = co.call_id
        WHERE c.user_id = ? AND c.call_created_at >= ?
        GROUP BY oc.id, oc.name
        ORDER BY count DESC
        LIMIT 5
    """, (user_id, start_date))

    top_categories = [{"category": r['category'], "count": r['count']} for r in cursor.fetchall()]

    conn.close()

    return ObjectionStatsResponse(
        total_objections=total_objections,
        calls_with_objections=calls_with_objections,
        success_rate=round(success_rate, 1),
        top_categories=top_categories,
        success_message=f"Jami {total_objections} ta e'tiroz, {round(success_rate, 1)}% hal qilindi."
    )


@router.get("/search")
async def search_data(
    query: str = Query(..., description="Search query"),
    user_id: int = Query(default=8, description="User ID"),
    api_key: str = Header(..., alias="X-API-Key")
):
    """
    Search for operators or phone numbers.
    Use this to answer questions like:
    - "[Operator ismi] haqida ma'lumot"
    - "[Telefon raqami] qo'ng'irog'i"
    """
    verify_api_key(api_key)

    conn = get_db()
    cursor = conn.cursor()

    results = {
        "operators": [],
        "calls": []
    }

    # Search operators
    cursor.execute("""
        SELECT
            operator_name,
            COUNT(*) as call_count,
            AVG(cqs.total_score) as avg_score
        FROM calls c
        LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
        WHERE c.user_id = ? AND c.operator_name LIKE ?
        GROUP BY operator_name
        LIMIT 5
    """, (user_id, f"%{query}%"))

    for row in cursor.fetchall():
        results["operators"].append({
            "name": row['operator_name'],
            "calls": row['call_count'],
            "avg_score": round(row['avg_score'] or 0, 1)
        })

    # Search by phone
    cursor.execute("""
        SELECT
            c.id, c.phone_number, c.operator_name, c.call_created_at,
            cqs.total_score
        FROM calls c
        LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
        WHERE c.user_id = ? AND c.phone_number LIKE ?
        ORDER BY c.call_created_at DESC
        LIMIT 5
    """, (user_id, f"%{query}%"))

    for row in cursor.fetchall():
        results["calls"].append({
            "id": row['id'],
            "phone": row['phone_number'],
            "operator": row['operator_name'],
            "date": datetime.fromtimestamp(row['call_created_at']).strftime("%Y-%m-%d %H:%M") if row['call_created_at'] else None,
            "score": row['total_score']
        })

    conn.close()

    return {
        "query": query,
        "results": results,
        "success_message": f"'{query}' bo'yicha {len(results['operators'])} ta operator va {len(results['calls'])} ta qo'ng'iroq topildi."
    }
