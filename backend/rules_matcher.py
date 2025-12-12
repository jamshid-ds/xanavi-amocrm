#!/usr/bin/env python3
"""
Rules Matcher - Matches calls against analysis rules
Determines which analysis types should be applied based on active rules
"""

import json
import random
import sqlite3
from typing import Dict, List, Optional, Any
from dataclasses import dataclass
from datetime import datetime

from backend.database import DB_PATH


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
    """

    def __init__(self, user_id: int):
        self.user_id = user_id
        self._rules_cache = None
        self._cache_time = None
        self._cache_ttl = 60  # Cache rules for 60 seconds

    def get_active_rules(self) -> List[Dict]:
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

        # Fetch fresh rules
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        try:
            cursor.execute("""
                SELECT * FROM analysis_rules
                WHERE user_id = ? AND is_active = 1
                ORDER BY priority DESC, id ASC
            """, (self.user_id,))

            rules = []
            for row in cursor.fetchall():
                rule = dict(row)
                # Parse operators JSON
                if rule.get('operators'):
                    try:
                        rule['operators'] = json.loads(rule['operators'])
                    except:
                        rule['operators'] = None
                rules.append(rule)

            self._rules_cache = rules
            self._cache_time = now

            return rules

        finally:
            conn.close()

    def invalidate_cache(self):
        """Invalidate the rules cache (call when rules are updated)"""
        self._rules_cache = None
        self._cache_time = None

    def match_call(self, call_data: Dict) -> AnalysisConfig:
        """
        Match a call against all active rules.
        Returns AnalysisConfig with union of all matched rules' analysis types.

        Args:
            call_data: Dict with call properties:
                - duration: int (seconds)
                - responsible_user_id: int (operator ID)
                - call_direction: str ('incoming' or 'outgoing')
                - source_type: str ('call' or 'instagram')
                - type: str (note_type: 'call_in' or 'call_out')

        Returns:
            AnalysisConfig with analysis settings
        """
        rules = self.get_active_rules()

        # If no rules configured, analyze all calls with all features (backward compatibility)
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

        # Determine call direction from note_type
        note_type = call_data.get('type')
        call_direction = 'incoming' if note_type == 'call_in' else 'outgoing'

        # Check each rule
        for rule in rules:
            if self._rule_matches(rule, duration, operator_id, call_direction, source_type):
                # Apply sampling rate
                if self._passes_sampling(rule.get('sampling_rate', 100)):
                    config.matched_rules.append(rule['id'])

                    # Union of analysis types
                    if rule.get('enable_transcription', True):
                        config.enable_transcription = True
                    if rule.get('enable_quality_assessment', False):
                        config.enable_quality_assessment = True
                    if rule.get('enable_objection_analysis', False):
                        config.enable_objection_analysis = True

        # Set should_analyze if at least one analysis type is enabled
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
        """
        Check if a call matches a single rule's filters.
        All filters must match (AND logic).
        """
        # Duration filter
        duration_min = rule.get('duration_min', 0)
        duration_max = rule.get('duration_max')

        if duration_min and duration < duration_min:
            return False

        if duration_max and duration > duration_max:
            return False

        # Operators filter (if specified, operator must be in list)
        operators = rule.get('operators')
        if operators and operator_id not in operators:
            return False

        # Call direction filter (if specified, must match)
        rule_direction = rule.get('call_direction')
        if rule_direction and rule_direction != call_direction:
            return False

        # Source type filter (if specified, must match)
        rule_source = rule.get('source_type')
        if rule_source and rule_source != source_type:
            return False

        return True

    def _passes_sampling(self, sampling_rate: int) -> bool:
        """
        Check if call passes sampling rate.
        sampling_rate: 0-100 (percentage)
        """
        if sampling_rate >= 100:
            return True
        if sampling_rate <= 0:
            return False

        return random.randint(1, 100) <= sampling_rate

    def update_rule_stats(self, rule_ids: List[int], analyzed: bool = True):
        """
        Update matched/analyzed counts for rules.
        Called after processing a call.
        """
        if not rule_ids:
            return

        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        try:
            for rule_id in rule_ids:
                cursor.execute("""
                    UPDATE analysis_rules
                    SET calls_matched = calls_matched + 1,
                        calls_analyzed = calls_analyzed + ?,
                        last_matched_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                """, (1 if analyzed else 0, rule_id))

            conn.commit()
        finally:
            conn.close()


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
