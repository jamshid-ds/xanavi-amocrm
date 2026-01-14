#!/usr/bin/env python3
"""
Usage Tracker Service - Track token usage and API calls

Tracks:
- LLM tokens (input/output)
- Embedding tokens
- Voice transcription duration
- All API calls with costs
"""

import os
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from dataclasses import dataclass, asdict
from enum import Enum

from backend.database import get_db


class UsageType(str, Enum):
    LLM_CHAT = "llm_chat"
    LLM_CORRECTION = "llm_correction"  # Voice transcription correction
    EMBEDDING = "embedding"
    VOICE_TRANSCRIPTION = "voice_transcription"
    VOICE_UNDERSTANDING = "voice_understanding"  # Gemini 2.5 Pro audio understanding
    RAG_SEARCH = "rag_search"


@dataclass
class UsageLog:
    """Single usage log entry"""
    user_id: int
    bot_id: Optional[str]
    usage_type: UsageType
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    duration_seconds: float = 0.0
    cost_usd: float = 0.0
    metadata: Optional[Dict[str, Any]] = None
    created_at: Optional[str] = None


# Pricing per 1M tokens (as of Dec 2025)
# Source: https://ai.google.dev/gemini-api/docs/pricing
PRICING = {
    # Gemini models (per 1M tokens)
    "gemini-2.0-flash": {"input": 0.10, "output": 0.40},
    "gemini-2.5-flash": {"input": 0.30, "output": 2.50},
    "gemini-1.5-flash": {"input": 0.075, "output": 0.30},
    "gemini-1.5-pro": {"input": 1.25, "output": 10.00},
    "gemini-2.5-pro": {"input": 1.25, "output": 10.00},
    "gemini-3-flash": {"input": 0.50, "output": 3.00},
    # Embedding (free tier)
    "text-embedding-004": {"input": 0.00, "output": 0.00},
    # Azure Speech (per minute)
    "azure-speech": {"per_minute": 0.016},
}


class UsageTracker:
    """Track and log all API usage"""

    def __init__(self):
        self._ensure_table()

    def _ensure_table(self):
        """Create ai_usage_logs table if not exists"""
        with get_db() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS ai_usage_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    bot_id TEXT,
                    usage_type TEXT NOT NULL,
                    model TEXT NOT NULL,
                    input_tokens INTEGER DEFAULT 0,
                    output_tokens INTEGER DEFAULT 0,
                    total_tokens INTEGER DEFAULT 0,
                    duration_seconds REAL DEFAULT 0,
                    cost_usd REAL DEFAULT 0,
                    metadata TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id)
                )
            """)
            # Create index for faster queries
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_date
                ON ai_usage_logs(user_id, created_at)
            """)
            conn.commit()

    def calculate_cost(self, model: str, input_tokens: int, output_tokens: int,
                       duration_seconds: float = 0) -> float:
        """Calculate cost in USD"""
        pricing = PRICING.get(model, {"input": 0, "output": 0})

        if "per_minute" in pricing:
            # Voice transcription - per minute pricing
            minutes = duration_seconds / 60
            return minutes * pricing["per_minute"]
        else:
            # Token-based pricing (per 1M tokens)
            input_cost = (input_tokens / 1_000_000) * pricing.get("input", 0)
            output_cost = (output_tokens / 1_000_000) * pricing.get("output", 0)
            return input_cost + output_cost

    def log(self, log: UsageLog) -> int:
        """Log usage to database"""
        import json

        # Calculate cost if not provided
        if log.cost_usd == 0:
            log.cost_usd = self.calculate_cost(
                log.model, log.input_tokens, log.output_tokens, log.duration_seconds
            )

        # Set total tokens
        if log.total_tokens == 0:
            log.total_tokens = log.input_tokens + log.output_tokens

        # Set timestamp
        if not log.created_at:
            log.created_at = datetime.now().isoformat()

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO ai_usage_logs
                (user_id, bot_id, usage_type, model, input_tokens, output_tokens,
                 total_tokens, duration_seconds, cost_usd, metadata, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                log.user_id,
                log.bot_id,
                log.usage_type.value if isinstance(log.usage_type, UsageType) else log.usage_type,
                log.model,
                log.input_tokens,
                log.output_tokens,
                log.total_tokens,
                log.duration_seconds,
                log.cost_usd,
                json.dumps(log.metadata) if log.metadata else None,
                log.created_at
            ))
            conn.commit()
            log_id = cursor.lastrowid

        # Print to console for real-time monitoring
        self._print_log(log)

        return log_id

    def _print_log(self, log: UsageLog):
        """Print usage log to console"""
        tokens_str = ""
        if log.input_tokens or log.output_tokens:
            tokens_str = f"tokens: {log.input_tokens}→{log.output_tokens} ({log.total_tokens} total)"

        duration_str = ""
        if log.duration_seconds > 0:
            duration_str = f"duration: {log.duration_seconds:.1f}s"

        cost_str = f"${log.cost_usd:.6f}" if log.cost_usd > 0 else "free"

        details = " | ".join(filter(None, [tokens_str, duration_str, cost_str]))

        print(f"  📊 [{log.usage_type}] {log.model}: {details}")

    def log_llm_chat(self, user_id: int, bot_id: str, model: str,
                     input_tokens: int, output_tokens: int,
                     prompt_preview: str = "") -> int:
        """Log LLM chat completion"""
        return self.log(UsageLog(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.LLM_CHAT,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            metadata={"prompt_preview": prompt_preview[:100]} if prompt_preview else None
        ))

    def log_embedding(self, user_id: int, bot_id: str,
                      text_length: int, model: str = "text-embedding-004") -> int:
        """Log embedding generation"""
        # Estimate tokens (~4 chars per token)
        estimated_tokens = text_length // 4
        return self.log(UsageLog(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.EMBEDDING,
            model=model,
            input_tokens=estimated_tokens,
            metadata={"text_length": text_length}
        ))

    def log_voice_transcription(self, user_id: int, bot_id: str,
                                duration_seconds: float) -> int:
        """Log voice transcription"""
        return self.log(UsageLog(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.VOICE_TRANSCRIPTION,
            model="azure-speech",
            duration_seconds=duration_seconds
        ))

    def log_rag_search(self, user_id: int, bot_id: str,
                       query_length: int, chunks_found: int) -> int:
        """Log RAG search"""
        estimated_tokens = query_length // 4
        return self.log(UsageLog(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.RAG_SEARCH,
            model="text-embedding-004",
            input_tokens=estimated_tokens,
            metadata={"query_length": query_length, "chunks_found": chunks_found}
        ))

    def get_user_stats(self, user_id: int, days: int = 30) -> Dict[str, Any]:
        """Get usage statistics for a user"""
        since = (datetime.now() - timedelta(days=days)).isoformat()

        with get_db() as conn:
            cursor = conn.cursor()

            # Total stats
            cursor.execute("""
                SELECT
                    COUNT(*) as total_requests,
                    COALESCE(SUM(input_tokens), 0) as total_input_tokens,
                    COALESCE(SUM(output_tokens), 0) as total_output_tokens,
                    COALESCE(SUM(total_tokens), 0) as total_tokens,
                    COALESCE(SUM(cost_usd), 0) as total_cost,
                    COALESCE(SUM(duration_seconds), 0) as total_duration
                FROM ai_usage_logs
                WHERE user_id = ? AND created_at >= ?
            """, (user_id, since))
            totals = dict(cursor.fetchone())

            # Stats by type
            cursor.execute("""
                SELECT
                    usage_type,
                    COUNT(*) as count,
                    COALESCE(SUM(total_tokens), 0) as tokens,
                    COALESCE(SUM(cost_usd), 0) as cost
                FROM ai_usage_logs
                WHERE user_id = ? AND created_at >= ?
                GROUP BY usage_type
            """, (user_id, since))
            by_type = {row["usage_type"]: dict(row) for row in cursor.fetchall()}

            # Stats by bot (with bot names)
            cursor.execute("""
                SELECT
                    ul.bot_id,
                    b.name as bot_name,
                    COUNT(*) as count,
                    COALESCE(SUM(ul.total_tokens), 0) as tokens,
                    COALESCE(SUM(ul.cost_usd), 0) as cost
                FROM ai_usage_logs ul
                LEFT JOIN bots b ON ul.bot_id = b.id
                WHERE ul.user_id = ? AND ul.created_at >= ? AND ul.bot_id IS NOT NULL
                GROUP BY ul.bot_id
            """, (user_id, since))
            by_bot = {row["bot_id"]: dict(row) for row in cursor.fetchall()}

            # Daily breakdown
            cursor.execute("""
                SELECT
                    DATE(created_at) as date,
                    COUNT(*) as requests,
                    COALESCE(SUM(total_tokens), 0) as tokens,
                    COALESCE(SUM(cost_usd), 0) as cost
                FROM ai_usage_logs
                WHERE user_id = ? AND created_at >= ?
                GROUP BY DATE(created_at)
                ORDER BY date DESC
                LIMIT 30
            """, (user_id, since))
            daily = [dict(row) for row in cursor.fetchall()]

            # Recent logs
            cursor.execute("""
                SELECT *
                FROM ai_usage_logs
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT 50
            """, (user_id,))
            recent = [dict(row) for row in cursor.fetchall()]

        return {
            "period_days": days,
            "totals": totals,
            "by_type": by_type,
            "by_bot": by_bot,
            "daily": daily,
            "recent": recent
        }

    def get_bot_stats(self, bot_id: str, days: int = 30) -> Dict[str, Any]:
        """Get usage statistics for a specific bot"""
        since = (datetime.now() - timedelta(days=days)).isoformat()

        with get_db() as conn:
            cursor = conn.cursor()

            cursor.execute("""
                SELECT
                    COUNT(*) as total_requests,
                    COALESCE(SUM(total_tokens), 0) as total_tokens,
                    COALESCE(SUM(cost_usd), 0) as total_cost,
                    usage_type,
                    COUNT(*) as type_count
                FROM ai_usage_logs
                WHERE bot_id = ? AND created_at >= ?
                GROUP BY usage_type
            """, (bot_id, since))

            results = cursor.fetchall()

            total_requests = sum(r["type_count"] for r in results)
            total_tokens = sum(r["total_tokens"] for r in results)
            total_cost = sum(r["total_cost"] for r in results)
            by_type = {r["usage_type"]: {"count": r["type_count"]} for r in results}

        return {
            "bot_id": bot_id,
            "period_days": days,
            "total_requests": total_requests,
            "total_tokens": total_tokens,
            "total_cost": total_cost,
            "by_type": by_type
        }


# Global instance
_tracker: Optional[UsageTracker] = None


def get_usage_tracker() -> UsageTracker:
    """Get global usage tracker instance"""
    global _tracker
    if _tracker is None:
        _tracker = UsageTracker()
    return _tracker
