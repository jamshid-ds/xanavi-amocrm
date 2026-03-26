#!/usr/bin/env python3
"""
Rules Matcher - Matches calls against analysis rules
Determines which analysis types should be applied based on active rules

Uses async SQLAlchemy ORM (PostgreSQL).
"""

import json
import random
from typing import Dict, List, Optional, Any
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select, update
from backend.db import get_async_db
from backend.db.models.analysis import AnalysisRule


@dataclass
class AnalysisConfig:
    """Configuration for which analysis types to run on a call"""
    should_analyze: bool = False
    enable_transcription: bool = False
    enable_quality_assessment: bool = False
    enable_objection_analysis: bool = False
    matched_rules: List[int] = None  # IDs of matched rules

    def __post_init__(self):
        if self.matched_rules is None:
            self.matched_rules = []


class RulesMatcher:
    """
    Matches calls against analysis rules.
    Supports union of rules (all matching rules contribute their analysis types).
    Uses async ORM for PostgreSQL.
    """

    def __init__(self, user_id: int):
        self.user_id = user_id
        self._rules_cache = None
        self._cache_time = None
        self._cache_ttl = 60  # Cache rules for 60 seconds

    async def get_active_rules(self) -> List[Dict]:
        """
        Fetch active analysis rules for the user.
        Caches rules for efficiency during batch processing.
        """
        now = datetime.now()

        # Check cache validity
        if self._rules_cache is not None and self._cache_time is not None:
            elapsed = (now - self._cache_time).total_seconds()
            if elapsed < self._cache_ttl:
                return self._rules_cache

        # Fetch fresh rules via async ORM
        try:
            async with get_async_db() as session:
                result = await session.execute(
                    select(AnalysisRule)
                    .where(
                        AnalysisRule.user_id == self.user_id,
                        AnalysisRule.is_active == True
                    )
                    .order_by(AnalysisRule.priority.desc(), AnalysisRule.id.asc())
                )
                rows = result.scalars().all()

                rules = []
                for row in rows:
                    rule = {
                        'id': row.id,
                        'user_id': row.user_id,
                        'name': row.name,
                        'duration_min': row.duration_min,
                        'duration_max': row.duration_max,
                        'operators': row.operators,  # JSONB — already parsed
                        'call_direction': row.call_direction,
                        'source_type': row.source_type,
                        'enable_transcription': row.enable_transcription,
                        'enable_quality_assessment': row.enable_quality_assessment,
                        'enable_objection_analysis': row.enable_objection_analysis,
                        'sampling_rate': row.sampling_rate,
                        'is_active': row.is_active,
                        'priority': row.priority,
                    }
                    rules.append(rule)

                self._rules_cache = rules
                self._cache_time = now
                return rules

        except Exception as e:
            print(f"⚠️  Failed to fetch rules: {e}")
            return self._rules_cache or []

    def invalidate_cache(self):
        """Invalidate the rules cache (call when rules are updated)"""
        self._rules_cache = None
        self._cache_time = None

    async def match_call(self, call_data: Dict) -> AnalysisConfig:
        """
        Match a call against all active rules.
        Returns AnalysisConfig with union of all matched rules' analysis types.
        """
        rules = await self.get_active_rules()

        # If no rules configured, analyze all calls with all features
        if not rules:
            return AnalysisConfig(
                should_analyze=True,
                enable_transcription=True,
                enable_quality_assessment=True,
                enable_objection_analysis=True,
                matched_rules=[]
            )

        # Initialize result
        config = AnalysisConfig(
            should_analyze=False,
            enable_transcription=False,
            enable_quality_assessment=False,
            enable_objection_analysis=False,
            matched_rules=[]
        )

        # Normalize call data
        duration = call_data.get('duration', 0)
        operator_id = call_data.get('responsible_user_id')
        source_type = call_data.get('source_type', 'call')

        note_type = call_data.get('type')
        call_direction = 'incoming' if note_type == 'call_in' else 'outgoing'

        for rule in rules:
            if self._rule_matches(rule, duration, operator_id, call_direction, source_type):
                if self._passes_sampling(rule.get('sampling_rate', 100)):
                    config.matched_rules.append(rule['id'])

                    if rule.get('enable_transcription', True):
                        config.enable_transcription = True
                    if rule.get('enable_quality_assessment', False):
                        config.enable_quality_assessment = True
                    if rule.get('enable_objection_analysis', False):
                        config.enable_objection_analysis = True

        config.should_analyze = (
            config.enable_transcription or
            config.enable_quality_assessment or
            config.enable_objection_analysis
        )

        return config

    def _rule_matches(
        self,
        rule: Dict,
        duration: int,
        operator_id: Optional[int],
        call_direction: str,
        source_type: str
    ) -> bool:
        """Check if a call matches a single rule's filters."""
        duration_min = rule.get('duration_min', 0)
        duration_max = rule.get('duration_max')

        if duration_min and duration < duration_min:
            return False
        if duration_max and duration > duration_max:
            return False

        operators = rule.get('operators')
        if operators and operator_id not in operators:
            return False

        rule_direction = rule.get('call_direction')
        if rule_direction and rule_direction != call_direction:
            return False

        rule_source = rule.get('source_type')
        if rule_source and rule_source != source_type:
            return False

        return True

    def _passes_sampling(self, sampling_rate: int) -> bool:
        """Check if call passes sampling rate (0-100%)."""
        if sampling_rate >= 100:
            return True
        if sampling_rate <= 0:
            return False
        return random.randint(1, 100) <= sampling_rate

    async def update_rule_stats(self, rule_ids: List[int], analyzed: bool = True):
        """Update matched/analyzed counts for rules."""
        if not rule_ids:
            return

        try:
            async with get_async_db() as session:
                for rule_id in rule_ids:
                    await session.execute(
                        update(AnalysisRule)
                        .where(AnalysisRule.id == rule_id)
                        .values(
                            calls_matched=AnalysisRule.calls_matched + 1,
                            calls_analyzed=AnalysisRule.calls_analyzed + (1 if analyzed else 0),
                            last_matched_at=datetime.utcnow()
                        )
                    )
        except Exception as e:
            print(f"⚠️  Failed to update rule stats: {e}")


# Singleton instance per user
_matchers: Dict[int, RulesMatcher] = {}


def get_rules_matcher(user_id: int) -> RulesMatcher:
    """Get or create RulesMatcher instance for user"""
    if user_id not in _matchers:
        _matchers[user_id] = RulesMatcher(user_id)
    return _matchers[user_id]


def invalidate_rules_cache(user_id: int):
    """Invalidate rules cache for user (call when rules are updated)"""
    if user_id in _matchers:
        _matchers[user_id].invalidate_cache()
