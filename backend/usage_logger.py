#!/usr/bin/env python3
"""
Usage Logger - Logs analysis usage for billing
Tracks transcription minutes, quality assessments, and objection analyses
"""

import sqlite3
from typing import Optional, Dict, Any
from datetime import datetime
from dataclasses import dataclass

from backend.database import DB_PATH


# Pricing constants (USD)
PRICING = {
    "transcription": 0.02,       # $0.02 per minute
    "quality_assessment": 0.03,  # $0.03 per call
    "objection_analysis": 0.05,  # $0.05 per call
}


@dataclass
class UsageLog:
    """Single usage log entry"""
    action_type: str  # 'transcription', 'quality_assessment', 'objection_analysis'
    call_id: int
    duration_minutes: Optional[float] = None  # For transcription
    cost_usd: float = 0.0
    metadata: Optional[Dict[str, Any]] = None


class UsageLogger:
    """
    Logs analysis usage for billing tracking.
    Records each analysis action with associated cost.
    """

    def __init__(self, user_id: int):
        self.user_id = user_id

    def log_transcription(
        self,
        call_id: int,
        duration_seconds: int,
        audio_url: Optional[str] = None,
        token_count: Optional[str] = None
    ) -> float:
        """
        Log transcription usage.
        Cost = $0.02 per minute (rounded up)

        Args:
            call_id: ID of the transcribed call
            duration_seconds: Duration of audio in seconds
            audio_url: Optional audio URL for reference
            token_count: Optional token count string from AI

        Returns:
            Cost in USD
        """
        # Calculate minutes (round up to nearest minute)
        duration_minutes = (duration_seconds + 59) // 60  # Ceiling division
        cost_usd = duration_minutes * PRICING["transcription"]

        metadata = {}
        if audio_url:
            metadata["audio_url"] = audio_url
        if token_count:
            metadata["token_count"] = token_count

        self._log_usage(
            action_type="transcription",
            call_id=call_id,
            duration_minutes=duration_minutes,
            cost_usd=cost_usd,
            metadata=metadata if metadata else None
        )

        return cost_usd

    def log_quality_assessment(
        self,
        call_id: int,
        total_score: Optional[int] = None
    ) -> float:
        """
        Log quality assessment usage.
        Cost = $0.03 per call (flat rate)

        Args:
            call_id: ID of the assessed call
            total_score: Optional quality score for reference

        Returns:
            Cost in USD
        """
        cost_usd = PRICING["quality_assessment"]

        metadata = {}
        if total_score is not None:
            metadata["total_score"] = total_score

        self._log_usage(
            action_type="quality_assessment",
            call_id=call_id,
            duration_minutes=None,
            cost_usd=cost_usd,
            metadata=metadata if metadata else None
        )

        return cost_usd

    def log_objection_analysis(
        self,
        call_id: int,
        objections_found: int = 0
    ) -> float:
        """
        Log objection analysis usage.
        Cost = $0.05 per call (flat rate)

        Args:
            call_id: ID of the analyzed call
            objections_found: Number of objections found

        Returns:
            Cost in USD
        """
        cost_usd = PRICING["objection_analysis"]

        metadata = {"objections_found": objections_found}

        self._log_usage(
            action_type="objection_analysis",
            call_id=call_id,
            duration_minutes=None,
            cost_usd=cost_usd,
            metadata=metadata
        )

        return cost_usd

    def _log_usage(
        self,
        action_type: str,
        call_id: int,
        duration_minutes: Optional[float],
        cost_usd: float,
        metadata: Optional[Dict[str, Any]] = None
    ):
        """
        Internal method to insert usage log entry.
        """
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        try:
            # Get operator info from call
            cursor.execute("""
                SELECT operator_name, responsible_user_id
                FROM calls WHERE id = ?
            """, (call_id,))
            call_row = cursor.fetchone()

            operator_name = call_row[0] if call_row else None
            operator_id = call_row[1] if call_row else None

            # Insert usage log
            import json
            metadata_json = json.dumps(metadata) if metadata else None

            cursor.execute("""
                INSERT INTO usage_logs
                (user_id, action_type, call_id, operator_name, operator_id,
                 duration_minutes, cost_usd, metadata)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                self.user_id,
                action_type,
                call_id,
                operator_name,
                operator_id,
                duration_minutes,
                cost_usd,
                metadata_json
            ))

            conn.commit()

        except Exception as e:
            print(f"⚠️  Failed to log usage: {e}")
        finally:
            conn.close()

    def get_daily_cost(self, date: Optional[str] = None) -> float:
        """
        Get total cost for a specific date.

        Args:
            date: Date string 'YYYY-MM-DD' (default: today)

        Returns:
            Total cost in USD
        """
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        try:
            if date:
                cursor.execute("""
                    SELECT COALESCE(SUM(cost_usd), 0)
                    FROM usage_logs
                    WHERE user_id = ? AND date(created_at) = ?
                """, (self.user_id, date))
            else:
                cursor.execute("""
                    SELECT COALESCE(SUM(cost_usd), 0)
                    FROM usage_logs
                    WHERE user_id = ? AND date(created_at) = date('now')
                """, (self.user_id,))

            return cursor.fetchone()[0]

        finally:
            conn.close()

    def get_monthly_cost(self, year: int = None, month: int = None) -> float:
        """
        Get total cost for a specific month.

        Args:
            year: Year (default: current)
            month: Month 1-12 (default: current)

        Returns:
            Total cost in USD
        """
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        try:
            if year and month:
                cursor.execute("""
                    SELECT COALESCE(SUM(cost_usd), 0)
                    FROM usage_logs
                    WHERE user_id = ?
                    AND strftime('%Y', created_at) = ?
                    AND strftime('%m', created_at) = ?
                """, (self.user_id, str(year), f"{month:02d}"))
            else:
                cursor.execute("""
                    SELECT COALESCE(SUM(cost_usd), 0)
                    FROM usage_logs
                    WHERE user_id = ?
                    AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')
                """, (self.user_id,))

            return cursor.fetchone()[0]

        finally:
            conn.close()


# Singleton instance per user
_loggers: Dict[int, UsageLogger] = {}


def get_usage_logger(user_id: int) -> UsageLogger:
    """Get or create UsageLogger instance for user"""
    if user_id not in _loggers:
        _loggers[user_id] = UsageLogger(user_id)
    return _loggers[user_id]
