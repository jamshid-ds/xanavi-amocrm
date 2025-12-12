#!/usr/bin/env python3
"""
Analysis Rules Routes
- CRUD operations for analysis rules
- Rule matching preview
- Rule statistics
"""

from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import sqlite3
import json

from backend.dependencies import get_current_user
from backend.database import DB_PATH
from backend.rules_matcher import invalidate_rules_cache

router = APIRouter(prefix="/api/rules", tags=["Rules"])


# ============================================================================
# Pydantic Schemas
# ============================================================================

class RuleOperator(BaseModel):
    """Operator in rule filter"""
    id: int
    name: str


class RuleCreate(BaseModel):
    """Create analysis rule request"""
    name: str = Field(..., min_length=1, max_length=100)
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: int = Field(default=30, ge=0)
    duration_max: Optional[int] = Field(default=None, ge=0)
    operators: Optional[List[int]] = None  # List of operator IDs
    call_direction: Optional[str] = None  # 'incoming', 'outgoing', or null
    source_type: Optional[str] = None  # 'call', 'instagram', or null

    # Analysis types
    enable_transcription: bool = True
    enable_quality_assessment: bool = False
    enable_objection_analysis: bool = False

    # Sampling
    sampling_rate: int = Field(default=100, ge=0, le=100)

    # Status
    is_active: bool = True
    priority: int = 0


class RuleUpdate(BaseModel):
    """Update analysis rule request"""
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: Optional[int] = Field(None, ge=0)
    duration_max: Optional[int] = Field(None, ge=0)
    operators: Optional[List[int]] = None
    call_direction: Optional[str] = None
    source_type: Optional[str] = None

    # Analysis types
    enable_transcription: Optional[bool] = None
    enable_quality_assessment: Optional[bool] = None
    enable_objection_analysis: Optional[bool] = None

    # Sampling
    sampling_rate: Optional[int] = Field(None, ge=0, le=100)

    # Status
    is_active: Optional[bool] = None
    priority: Optional[int] = None


class RuleResponse(BaseModel):
    """Analysis rule response"""
    id: int
    name: str
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    name_uz: Optional[str] = None
    description: Optional[str] = None

    # Filters
    duration_min: int = 30
    duration_max: Optional[int] = None
    operators: Optional[List[int]] = None
    call_direction: Optional[str] = None
    source_type: Optional[str] = None

    # Analysis types
    enable_transcription: bool = True
    enable_quality_assessment: bool = False
    enable_objection_analysis: bool = False

    # Sampling
    sampling_rate: int = 100

    # Status
    is_active: bool = True
    priority: int = 0

    # Stats
    calls_matched: int = 0
    calls_analyzed: int = 0
    last_matched_at: Optional[str] = None

    # Metadata
    created_at: str
    updated_at: str


class RulePreview(BaseModel):
    """Preview of calls matching a rule"""
    matching_calls_count: int
    estimated_daily_calls: int
    sample_calls: List[Dict[str, Any]]


class RulesStats(BaseModel):
    """Stats for rules dashboard"""
    total_calls_today: int
    analyzed_today: int
    estimated_daily_cost: float
    active_rules_count: int


# ============================================================================
# Helper Functions
# ============================================================================

def row_to_dict(row) -> dict:
    """Convert sqlite3.Row to dict"""
    if row is None:
        return None
    return dict(row)


def parse_operators(operators_json: str) -> Optional[List[int]]:
    """Parse operators JSON string to list"""
    if not operators_json:
        return None
    try:
        return json.loads(operators_json)
    except:
        return None


# ============================================================================
# Endpoints
# ============================================================================

@router.get("/stats", response_model=RulesStats)
async def get_rules_stats(user: dict = Depends(get_current_user)):
    """Get stats for rules dashboard KPI cards"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Today's date boundaries
        today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        today_timestamp = int(today_start.timestamp())

        # Total calls today
        cursor.execute("""
            SELECT COUNT(*) as count FROM calls
            WHERE user_id = ? AND call_created_at >= ?
        """, (user_id, today_timestamp))
        total_calls_today = cursor.fetchone()["count"]

        # Analyzed today (calls with transcription)
        cursor.execute("""
            SELECT COUNT(*) as count FROM calls
            WHERE user_id = ? AND call_created_at >= ?
            AND transcription IS NOT NULL AND transcription != ''
        """, (user_id, today_timestamp))
        analyzed_today = cursor.fetchone()["count"]

        # Estimated daily cost from usage_logs
        cursor.execute("""
            SELECT COALESCE(SUM(cost_usd), 0) as total_cost
            FROM usage_logs
            WHERE user_id = ? AND date(created_at) = date('now')
        """, (user_id,))
        result = cursor.fetchone()
        estimated_daily_cost = result["total_cost"] if result else 0

        # Active rules count
        cursor.execute("""
            SELECT COUNT(*) as count FROM analysis_rules
            WHERE user_id = ? AND is_active = 1
        """, (user_id,))
        active_rules_count = cursor.fetchone()["count"]

        return RulesStats(
            total_calls_today=total_calls_today,
            analyzed_today=analyzed_today,
            estimated_daily_cost=round(estimated_daily_cost, 2),
            active_rules_count=active_rules_count
        )

    finally:
        conn.close()


@router.get("", response_model=List[RuleResponse])
async def list_rules(user: dict = Depends(get_current_user)):
    """List all analysis rules for user"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute("""
            SELECT * FROM analysis_rules
            WHERE user_id = ?
            ORDER BY priority DESC, id ASC
        """, (user_id,))

        rules = []
        for row in cursor.fetchall():
            rule_dict = row_to_dict(row)
            rule_dict["operators"] = parse_operators(rule_dict.get("operators"))
            rules.append(RuleResponse(**rule_dict))

        return rules

    finally:
        conn.close()


@router.post("", response_model=RuleResponse)
async def create_rule(rule: RuleCreate, user: dict = Depends(get_current_user)):
    """Create a new analysis rule"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Convert operators list to JSON
        operators_json = json.dumps(rule.operators) if rule.operators else None

        cursor.execute("""
            INSERT INTO analysis_rules
            (user_id, name, name_en, name_ru, name_uz, description,
             duration_min, duration_max, operators, call_direction, source_type,
             enable_transcription, enable_quality_assessment, enable_objection_analysis,
             sampling_rate, is_active, priority)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            user_id,
            rule.name,
            rule.name_en,
            rule.name_ru,
            rule.name_uz,
            rule.description,
            rule.duration_min,
            rule.duration_max,
            operators_json,
            rule.call_direction,
            rule.source_type,
            rule.enable_transcription,
            rule.enable_quality_assessment,
            rule.enable_objection_analysis,
            rule.sampling_rate,
            rule.is_active,
            rule.priority
        ))
        conn.commit()
        rule_id = cursor.lastrowid

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        # Fetch and return created rule
        cursor.execute("SELECT * FROM analysis_rules WHERE id = ?", (rule_id,))
        created = row_to_dict(cursor.fetchone())
        created["operators"] = parse_operators(created.get("operators"))

        return RuleResponse(**created)

    finally:
        conn.close()


@router.get("/{rule_id}", response_model=RuleResponse)
async def get_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Get a single analysis rule"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute("""
            SELECT * FROM analysis_rules
            WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))

        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Rule not found")

        rule_dict = row_to_dict(row)
        rule_dict["operators"] = parse_operators(rule_dict.get("operators"))

        return RuleResponse(**rule_dict)

    finally:
        conn.close()


@router.patch("/{rule_id}", response_model=RuleResponse)
async def update_rule(
    rule_id: int,
    rule: RuleUpdate,
    user: dict = Depends(get_current_user)
):
    """Update an analysis rule"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Check rule exists
        cursor.execute("""
            SELECT * FROM analysis_rules WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))

        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Rule not found")

        # Build update query dynamically
        updates = []
        values = []

        update_fields = rule.model_dump(exclude_unset=True)

        for field, value in update_fields.items():
            if field == "operators":
                updates.append("operators = ?")
                values.append(json.dumps(value) if value else None)
            else:
                updates.append(f"{field} = ?")
                values.append(value)

        if updates:
            updates.append("updated_at = CURRENT_TIMESTAMP")
            values.extend([rule_id, user_id])

            cursor.execute(f"""
                UPDATE analysis_rules
                SET {', '.join(updates)}
                WHERE id = ? AND user_id = ?
            """, values)
            conn.commit()

            # Invalidate rules cache
            invalidate_rules_cache(user_id)

        # Fetch and return updated rule
        cursor.execute("SELECT * FROM analysis_rules WHERE id = ?", (rule_id,))
        updated = row_to_dict(cursor.fetchone())
        updated["operators"] = parse_operators(updated.get("operators"))

        return RuleResponse(**updated)

    finally:
        conn.close()


@router.delete("/{rule_id}")
async def delete_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Delete an analysis rule"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    try:
        # Check rule exists
        cursor.execute("""
            SELECT id FROM analysis_rules WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))

        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Rule not found")

        cursor.execute("""
            DELETE FROM analysis_rules WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))
        conn.commit()

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        return {"message": "Rule deleted successfully"}

    finally:
        conn.close()


@router.post("/{rule_id}/toggle")
async def toggle_rule(rule_id: int, user: dict = Depends(get_current_user)):
    """Toggle rule active/inactive status"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute("""
            UPDATE analysis_rules
            SET is_active = NOT is_active, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))
        conn.commit()

        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Rule not found")

        # Invalidate rules cache
        invalidate_rules_cache(user_id)

        cursor.execute("SELECT is_active FROM analysis_rules WHERE id = ?", (rule_id,))
        new_status = cursor.fetchone()["is_active"]

        return {"is_active": bool(new_status)}

    finally:
        conn.close()


@router.get("/{rule_id}/preview", response_model=RulePreview)
async def preview_rule(
    rule_id: int,
    user: dict = Depends(get_current_user)
):
    """Preview which calls would match this rule"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        # Get the rule
        cursor.execute("""
            SELECT * FROM analysis_rules WHERE id = ? AND user_id = ?
        """, (rule_id, user_id))

        rule = cursor.fetchone()
        if not rule:
            raise HTTPException(status_code=404, detail="Rule not found")

        rule = row_to_dict(rule)
        operators = parse_operators(rule.get("operators"))

        # Build matching query
        conditions = ["c.user_id = ?"]
        params = [user_id]

        # Duration filter
        if rule["duration_min"]:
            # Calculate duration from transcription or use response_time
            conditions.append("(c.response_time >= ? OR c.response_time IS NULL)")
            params.append(rule["duration_min"])

        if rule["duration_max"]:
            conditions.append("(c.response_time <= ? OR c.response_time IS NULL)")
            params.append(rule["duration_max"])

        # Operators filter
        if operators:
            placeholders = ",".join(["?" for _ in operators])
            conditions.append(f"c.responsible_user_id IN ({placeholders})")
            params.extend(operators)

        # Direction filter
        if rule["call_direction"]:
            conditions.append("c.call_direction = ?")
            params.append(rule["call_direction"])

        # Source type filter
        if rule["source_type"]:
            conditions.append("c.source_type = ?")
            params.append(rule["source_type"])

        where_clause = " AND ".join(conditions)

        # Count matching calls
        cursor.execute(f"""
            SELECT COUNT(*) as count FROM calls c WHERE {where_clause}
        """, params)
        matching_count = cursor.fetchone()["count"]

        # Estimate daily calls (last 7 days average)
        week_ago = int((datetime.now() - timedelta(days=7)).timestamp())
        cursor.execute(f"""
            SELECT COUNT(*) as count FROM calls c
            WHERE {where_clause} AND c.call_created_at >= ?
        """, params + [week_ago])
        weekly_count = cursor.fetchone()["count"]
        estimated_daily = round(weekly_count / 7)

        # Get sample calls
        cursor.execute(f"""
            SELECT c.id, c.phone_number, c.operator_name, c.call_created_at,
                   c.source_type, c.call_direction, c.response_time
            FROM calls c
            WHERE {where_clause}
            ORDER BY c.call_created_at DESC
            LIMIT 5
        """, params)

        sample_calls = [row_to_dict(row) for row in cursor.fetchall()]

        return RulePreview(
            matching_calls_count=matching_count,
            estimated_daily_calls=estimated_daily,
            sample_calls=sample_calls
        )

    finally:
        conn.close()


@router.get("/operators/list")
async def list_operators_for_rules(user: dict = Depends(get_current_user)):
    """Get list of operators for rule filter dropdown"""
    user_id = user["id"]

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute("""
            SELECT DISTINCT responsible_user_id as id, operator_name as name
            FROM calls
            WHERE user_id = ? AND operator_name IS NOT NULL AND operator_name != ''
            ORDER BY operator_name
        """, (user_id,))

        operators = [row_to_dict(row) for row in cursor.fetchall()]
        return operators

    finally:
        conn.close()
