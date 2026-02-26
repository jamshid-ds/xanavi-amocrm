#!/usr/bin/env python3
"""
Usage Tracker Service - Track token usage and API calls (Async + ORM)

Tracks:
- LLM tokens (input/output)
- Embedding tokens
- Voice transcription duration
- All API calls with costs
"""

from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from dataclasses import dataclass
from enum import Enum

from sqlalchemy import select, func, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db import get_async_db
from backend.db.models.usage import AIUsageLog
from backend.db.models.bot import Bot


class UsageType(str, Enum):
    LLM_CHAT = "llm_chat"
    LLM_CORRECTION = "llm_correction"  # Voice transcription correction
    EMBEDDING = "embedding"
    VOICE_TRANSCRIPTION = "voice_transcription"
    VOICE_UNDERSTANDING = "voice_understanding"  # Gemini 2.5 Pro audio understanding
    RAG_SEARCH = "rag_search"


@dataclass
class UsageLogEntry:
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
    created_at: Optional[datetime] = None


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
    """Track and log all API usage (async)"""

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

    async def log(self, entry: UsageLogEntry) -> int:
        """Log usage to database (async)"""
        # Calculate cost if not provided
        if entry.cost_usd == 0:
            entry.cost_usd = self.calculate_cost(
                entry.model, entry.input_tokens, entry.output_tokens, entry.duration_seconds
            )

        # Set total tokens
        if entry.total_tokens == 0:
            entry.total_tokens = entry.input_tokens + entry.output_tokens

        # Set timestamp
        if not entry.created_at:
            entry.created_at = datetime.utcnow()

        async with get_async_db() as session:
            log_entry = AIUsageLog(
                user_id=entry.user_id,
                bot_id=entry.bot_id,
                usage_type=entry.usage_type.value if isinstance(entry.usage_type, UsageType) else entry.usage_type,
                model=entry.model,
                input_tokens=entry.input_tokens,
                output_tokens=entry.output_tokens,
                total_tokens=entry.total_tokens,
                duration_seconds=entry.duration_seconds,
                cost_usd=entry.cost_usd,
                log_metadata=entry.metadata,
                created_at=entry.created_at
            )
            session.add(log_entry)
            await session.commit()
            await session.refresh(log_entry)
            log_id = log_entry.id

        # Print to console for real-time monitoring
        self._print_log(entry)

        return log_id

    def _print_log(self, entry: UsageLogEntry):
        """Print usage log to console"""
        tokens_str = ""
        if entry.input_tokens or entry.output_tokens:
            tokens_str = f"tokens: {entry.input_tokens}→{entry.output_tokens} ({entry.total_tokens} total)"

        duration_str = ""
        if entry.duration_seconds > 0:
            duration_str = f"duration: {entry.duration_seconds:.1f}s"

        cost_str = f"${entry.cost_usd:.6f}" if entry.cost_usd > 0 else "free"

        details = " | ".join(filter(None, [tokens_str, duration_str, cost_str]))

        print(f"  📊 [{entry.usage_type}] {entry.model}: {details}")

    async def log_llm_chat(self, user_id: int, bot_id: str, model: str,
                           input_tokens: int, output_tokens: int,
                           prompt_preview: str = "") -> int:
        """Log LLM chat completion"""
        return await self.log(UsageLogEntry(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.LLM_CHAT,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            metadata={"prompt_preview": prompt_preview[:100]} if prompt_preview else None
        ))

    async def log_embedding(self, user_id: int, bot_id: str,
                            text_length: int, model: str = "text-embedding-004") -> int:
        """Log embedding generation"""
        # Estimate tokens (~4 chars per token)
        estimated_tokens = text_length // 4
        return await self.log(UsageLogEntry(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.EMBEDDING,
            model=model,
            input_tokens=estimated_tokens,
            metadata={"text_length": text_length}
        ))

    async def log_voice_transcription(self, user_id: int, bot_id: str,
                                       duration_seconds: float) -> int:
        """Log voice transcription"""
        return await self.log(UsageLogEntry(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.VOICE_TRANSCRIPTION,
            model="azure-speech",
            duration_seconds=duration_seconds
        ))

    async def log_rag_search(self, user_id: int, bot_id: str,
                              query_length: int, chunks_found: int) -> int:
        """Log RAG search"""
        estimated_tokens = query_length // 4
        return await self.log(UsageLogEntry(
            user_id=user_id,
            bot_id=bot_id,
            usage_type=UsageType.RAG_SEARCH,
            model="text-embedding-004",
            input_tokens=estimated_tokens,
            metadata={"query_length": query_length, "chunks_found": chunks_found}
        ))

    async def get_user_stats(self, user_id: int, days: int = 30) -> Dict[str, Any]:
        """Get usage statistics for a user"""
        since = datetime.utcnow() - timedelta(days=days)

        async with get_async_db() as session:
            # Total stats
            result = await session.execute(
                select(
                    func.count().label('total_requests'),
                    func.coalesce(func.sum(AIUsageLog.input_tokens), 0).label('total_input_tokens'),
                    func.coalesce(func.sum(AIUsageLog.output_tokens), 0).label('total_output_tokens'),
                    func.coalesce(func.sum(AIUsageLog.total_tokens), 0).label('total_tokens'),
                    func.coalesce(func.sum(AIUsageLog.cost_usd), 0).label('total_cost'),
                    func.coalesce(func.sum(AIUsageLog.duration_seconds), 0).label('total_duration')
                )
                .where(AIUsageLog.user_id == user_id)
                .where(AIUsageLog.created_at >= since)
            )
            row = result.one()
            totals = {
                'total_requests': row.total_requests,
                'total_input_tokens': row.total_input_tokens,
                'total_output_tokens': row.total_output_tokens,
                'total_tokens': row.total_tokens,
                'total_cost': float(row.total_cost),
                'total_duration': float(row.total_duration)
            }

            # Stats by type
            result = await session.execute(
                select(
                    AIUsageLog.usage_type,
                    func.count().label('count'),
                    func.coalesce(func.sum(AIUsageLog.total_tokens), 0).label('tokens'),
                    func.coalesce(func.sum(AIUsageLog.cost_usd), 0).label('cost')
                )
                .where(AIUsageLog.user_id == user_id)
                .where(AIUsageLog.created_at >= since)
                .group_by(AIUsageLog.usage_type)
            )
            by_type = {
                row.usage_type: {
                    'usage_type': row.usage_type,
                    'count': row.count,
                    'tokens': row.tokens,
                    'cost': float(row.cost)
                }
                for row in result.all()
            }

            # Stats by bot (with bot names)
            result = await session.execute(
                select(
                    AIUsageLog.bot_id,
                    Bot.name.label('bot_name'),
                    func.count().label('count'),
                    func.coalesce(func.sum(AIUsageLog.total_tokens), 0).label('tokens'),
                    func.coalesce(func.sum(AIUsageLog.cost_usd), 0).label('cost')
                )
                .outerjoin(Bot, AIUsageLog.bot_id == Bot.id)
                .where(AIUsageLog.user_id == user_id)
                .where(AIUsageLog.created_at >= since)
                .where(AIUsageLog.bot_id.isnot(None))
                .group_by(AIUsageLog.bot_id, Bot.name)
            )
            by_bot = {
                row.bot_id: {
                    'bot_id': row.bot_id,
                    'bot_name': row.bot_name,
                    'count': row.count,
                    'tokens': row.tokens,
                    'cost': float(row.cost)
                }
                for row in result.all()
            }

            # Daily breakdown (using raw SQL for DATE function compatibility)
            result = await session.execute(
                text("""
                    SELECT
                        DATE(created_at) as date,
                        COUNT(*) as requests,
                        COALESCE(SUM(total_tokens), 0) as tokens,
                        COALESCE(SUM(cost_usd), 0) as cost
                    FROM ai_usage_logs
                    WHERE user_id = :user_id AND created_at >= :since
                    GROUP BY DATE(created_at)
                    ORDER BY date DESC
                    LIMIT 30
                """),
                {"user_id": user_id, "since": since}
            )
            daily = [
                {
                    'date': str(row.date),
                    'requests': row.requests,
                    'tokens': row.tokens,
                    'cost': float(row.cost)
                }
                for row in result.all()
            ]

            # Recent logs
            result = await session.execute(
                select(AIUsageLog)
                .where(AIUsageLog.user_id == user_id)
                .order_by(AIUsageLog.created_at.desc())
                .limit(50)
            )
            recent = [
                {
                    'id': log.id,
                    'bot_id': log.bot_id,
                    'usage_type': log.usage_type,
                    'model': log.model,
                    'input_tokens': log.input_tokens,
                    'output_tokens': log.output_tokens,
                    'total_tokens': log.total_tokens,
                    'duration_seconds': log.duration_seconds,
                    'cost_usd': log.cost_usd,
                    'metadata': log.log_metadata,
                    'created_at': log.created_at.isoformat() if log.created_at else None
                }
                for log in result.scalars().all()
            ]

        return {
            "period_days": days,
            "totals": totals,
            "by_type": by_type,
            "by_bot": by_bot,
            "daily": daily,
            "recent": recent
        }

    async def get_bot_stats(self, bot_id: str, days: int = 30) -> Dict[str, Any]:
        """Get usage statistics for a specific bot"""
        since = datetime.utcnow() - timedelta(days=days)

        async with get_async_db() as session:
            result = await session.execute(
                select(
                    AIUsageLog.usage_type,
                    func.count().label('type_count'),
                    func.coalesce(func.sum(AIUsageLog.total_tokens), 0).label('total_tokens'),
                    func.coalesce(func.sum(AIUsageLog.cost_usd), 0).label('total_cost')
                )
                .where(AIUsageLog.bot_id == bot_id)
                .where(AIUsageLog.created_at >= since)
                .group_by(AIUsageLog.usage_type)
            )

            results = result.all()

            total_requests = sum(r.type_count for r in results)
            total_tokens = sum(r.total_tokens for r in results)
            total_cost = sum(r.total_cost for r in results)
            by_type = {r.usage_type: {"count": r.type_count} for r in results}

        return {
            "bot_id": bot_id,
            "period_days": days,
            "total_requests": total_requests,
            "total_tokens": total_tokens,
            "total_cost": float(total_cost),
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
