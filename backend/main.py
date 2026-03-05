#!/usr/bin/env python3
"""
FastAPI Backend - Call Analysis System
Single-user version (multi-user qo'shiladi keyinchalik)
"""

# Load environment variables from .env file
from dotenv import load_dotenv
from pathlib import Path

# Try to load from backend/.env first (when run from project root)
# then fall back to .env in current directory
env_path = Path(__file__).parent / '.env'
if env_path.exists():
    load_dotenv(env_path)
else:
    load_dotenv()

from fastapi import FastAPI, HTTPException, BackgroundTasks, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from typing import List, Optional
import uuid
import tempfile
import requests
import asyncio
import threading
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

from backend.schemas import (
    CallResponse, CallCreate, PaginatedCallsResponse,
    ColumnCreate, ColumnUpdate, ColumnResponse,
    TestResponse, TestCallResult,
    AnalyzeRequest, AnalyzeResponse,
    TaskResponse, StatsResponse,
    TimeRange,
    RegisterRequest, RegisterResponse, LoginRequest, LoginResponse, UserResponse,
    OperatorResponse, OperatorAnalytics, OperatorMetric, OperatorsAnalyticsResponse,
    DashboardStatsResponse, NumberColumnStats, BooleanColumnStats, ListColumnStats, TextColumnStats,
    TrendData, ListOptionStats,
    ChatRequest, ChatResponse, ChatFilters,
    TranscriptionChatRequest, TranscriptionChatResponse, TranscriptionChatMessage
)
from backend.database import get_db
from backend.ai_service import get_ai_service
from backend.instagram_sync import get_instagram_sync
from backend.dependencies import get_current_user
from backend.auth import register_user, login_user

from google.genai import types as genai_types
import os

from backend.gemini_client import get_gemini_client
import pandas as pd
import numpy as np
import inspect
import signal
from contextlib import contextmanager

# Scheduler for background tasks
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

app = FastAPI(
    title="Call Analysis API",
    description="AI-powered call analysis with dynamic columns",
    version="2.0.0"
)

# CORS middleware - Allow all origins (including production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# P2.1: Include routers (modular structure)
from backend.routers import auth, documents, objections, rules, billing, dify_api, chat_ai, bots, execute, instagram_runner, telegram_runner, instagram_graph, usage, payments, lms, agents, operators as operators_router
app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(objections.router)
app.include_router(rules.router)
app.include_router(billing.router)
app.include_router(dify_api.router)
app.include_router(chat_ai.router)
app.include_router(bots.router)
app.include_router(agents.router)  # AI Agents for multi-agent chatbots
app.include_router(execute.router)
app.include_router(instagram_runner.router)
app.include_router(telegram_runner.router)
app.include_router(instagram_graph.router)  # Instagram Graph API (official Meta webhooks)
app.include_router(usage.router)
app.include_router(payments.router)
app.include_router(lms.router)  # LMS - Course generation from objections
app.include_router(operators_router.router)  # Operator CRUD + mobile app endpoints


# Thread pool for blocking operations
executor = ThreadPoolExecutor(max_workers=10)

# Background scheduler
scheduler = AsyncIOScheduler()


# ============================================================================
# BACKGROUND JOBS - Instagram Daily Sync
# ============================================================================

async def run_instagram_sync_job():
    """Background job: Instagram daily sync (00:00) - async for voice transcription - Multi-user"""
    print(f"\n{'='*80}")
    print(f"🕐 Scheduled Instagram Sync Started - {datetime.now()}")
    print(f"{'='*80}\n")

    try:
        # Get all active users (include token for demo check)
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT id, username, amocrm_token FROM users WHERE is_active = 1")
            users = cursor.fetchall()

        if not users:
            print("⚠️  No active users found")
            return

        print(f"📋 Found {len(users)} active users")

        # Run sync for each user
        for user in users:
            user_id = user['id']
            username = user['username']
            amocrm_token = user['amocrm_token']

            # Skip disallowed usernames (from .env)
            disallowed = os.getenv("DISALLOWED_USERNAMES", "").split(",")
            disallowed = [u.strip() for u in disallowed if u.strip()]
            if username in disallowed:
                print(f"⏭️  Skipping Instagram sync for '{username}' (in DISALLOWED_USERNAMES)")
                continue

            # Skip demo users - no Instagram sync needed
            if amocrm_token == 'DEMO_MODE':
                print(f"🎭 Skipping demo user '{username}' (ID: {user_id}) - no Instagram sync needed")
                continue

            try:
                print(f"\n{'='*60}")
                print(f"👤 Syncing for user: {username} (ID: {user_id})")
                print(f"{'='*60}\n")

                instagram_sync = get_instagram_sync(user_id=user_id)
                await instagram_sync.run_daily_sync()

            except Exception as e:
                print(f"❌ Instagram sync failed for user {username}: {e}")
                import traceback
                traceback.print_exc()
                # Continue with next user even if one fails

        print(f"\n{'='*80}")
        print(f"✅ Instagram sync completed for all users")
        print(f"{'='*80}\n")

    except Exception as e:
        print(f"❌ Instagram sync job failed: {e}")
        import traceback
        traceback.print_exc()


# ============================================================================
# AUTHENTICATION
# ============================================================================

# P2.1: Auth routes moved to backend/routers/auth.py


# ============================================================================
# STATISTICS
# ============================================================================

@app.get("/api/stats", response_model=StatsResponse)
async def get_stats(current_user: dict = Depends(get_current_user)):
    """
    Get system statistics for current user
    - Total incoming/outgoing/attended
    - Weekly incoming/outgoing/attended
    """
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Total calls for this user (only conversational)
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE user_id = ? AND (is_conversational IS NULL OR is_conversational = 1)
        """, (user_id,))
        total_calls = cursor.fetchone()[0]

        # Analyzed calls (with at least one dynamic value) for this user (only conversational)
        cursor.execute("""
            SELECT COUNT(DISTINCT dcv.call_id)
            FROM dynamic_column_values dcv
            JOIN calls c ON dcv.call_id = c.id
            WHERE c.user_id = ? AND (c.is_conversational IS NULL OR c.is_conversational = 1)
        """, (user_id,))
        analyzed_calls = cursor.fetchone()[0]

        # Total columns for this user (all)
        cursor.execute("SELECT COUNT(*) FROM dynamic_columns WHERE user_id = ?", (user_id,))
        total_columns = cursor.fetchone()[0]

        # Active columns only for this user
        cursor.execute("SELECT COUNT(*) FROM dynamic_columns WHERE is_active = 1 AND user_id = ?", (user_id,))
        total_active_columns = cursor.fetchone()[0]

        # Total analyzed values for this user
        cursor.execute("""
            SELECT COUNT(*)
            FROM dynamic_column_values dcv
            JOIN calls c ON dcv.call_id = c.id
            WHERE c.user_id = ?
        """, (user_id,))
        total_analyzed_values = cursor.fetchone()[0]

        # Weekly calls (Monday to Sunday, 7 days)
        # P1.1 OPTIMIZATION: Use single GROUP BY query instead of 7 separate queries
        # Find the most recent Monday
        now = datetime.now()
        weekday = now.weekday()  # 0=Monday, 6=Sunday

        # Calculate Monday of current week
        monday = now - timedelta(days=weekday)
        monday_start = monday.replace(hour=0, minute=0, second=0, microsecond=0)
        sunday_end = monday_start + timedelta(days=7)

        monday_start_ts = int(monday_start.timestamp())
        sunday_end_ts = int(sunday_end.timestamp())

        # Single query to get all daily counts for the week (only conversational)
        cursor.execute("""
            SELECT
                DATE(call_created_at, 'unixepoch', 'localtime') as day,
                COUNT(*) as count
            FROM calls
            WHERE call_created_at >= ? AND call_created_at < ?
                AND (is_conversational IS NULL OR is_conversational = 1)
            GROUP BY day
            ORDER BY day
        """, (monday_start_ts, sunday_end_ts))

        daily_counts = {row[0]: row[1] for row in cursor.fetchall()}

        # Build weekly_calls array with 0 for days without calls
        weekly_calls = []
        weekly_incoming_daily = []
        for i in range(7):  # Monday to Sunday
            day_start = monday_start + timedelta(days=i)
            day_str = day_start.strftime('%Y-%m-%d')
            count = daily_counts.get(day_str, 0)
            weekly_calls.append(count)
            weekly_incoming_daily.append(count)  # Same as total for now

        # Monthly calls (last 4 weeks)
        # P1.1 OPTIMIZATION: Use single GROUP BY query instead of 4 separate queries
        four_weeks_ago = now - timedelta(days=28)
        four_weeks_ago_ts = int(four_weeks_ago.timestamp())

        # Single query to get weekly counts for last 4 weeks (only conversational)
        cursor.execute("""
            SELECT
                (call_created_at - ?) / (7 * 86400) as week_num,
                COUNT(*) as count
            FROM calls
            WHERE call_created_at >= ?
                AND (is_conversational IS NULL OR is_conversational = 1)
            GROUP BY week_num
            ORDER BY week_num
        """, (four_weeks_ago_ts, four_weeks_ago_ts))

        weekly_counts = {int(row[0]): row[1] for row in cursor.fetchall()}

        # Build monthly_calls array (oldest to newest)
        monthly_calls = []
        for i in range(4):
            count = weekly_counts.get(i, 0)
            monthly_calls.append(count)

        # Weekly incoming clients (all calls for now, no decision tracking) - only conversational
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE call_created_at >= ?
                AND (is_conversational IS NULL OR is_conversational = 1)
        """, (int(monday_start.timestamp()),))
        weekly_incoming = cursor.fetchone()[0]

        # Weekly conversion rate - set to 0 (no decision tracking)
        weekly_total = sum(weekly_calls)
        weekly_conversion = 0  # Disabled: no decision column

        # Monthly stats (last 30 days)
        # P1.1 OPTIMIZATION: Remove duplicate query
        thirty_days_ago = now - timedelta(days=30)
        thirty_days_ago_ts = int(thirty_days_ago.timestamp())

        # Total calls in last 30 days (same as monthly_incoming since no decision tracking) - only conversational
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE call_created_at >= ?
                AND (is_conversational IS NULL OR is_conversational = 1)
        """, (thirty_days_ago_ts,))
        monthly_total_calls = cursor.fetchone()[0]
        monthly_incoming = monthly_total_calls  # Same value (no decision tracking)

        # Monthly conversion rate - disabled
        monthly_conversion = 0  # Disabled: no decision column

        # Conversion trend (10 points, each 3-days, last 30 days)
        # P1.1 OPTIMIZATION: Conversion tracking disabled - skip queries
        # TODO: When conversion tracking is enabled, implement with single GROUP BY query
        conversion_trend = [0] * 10  # Disabled: no decision column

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


@app.get("/api/dashboard/stats", response_model=DashboardStatsResponse)
async def get_dashboard_stats(
    start_date: Optional[int] = None,
    end_date: Optional[int] = None,
    current_user: dict = Depends(get_current_user)
):
    """
    Dashboard analytics with trends
    Returns statistics for number/boolean/list columns with previous period comparison
    """
    user_id = current_user['id']

    # Run in thread pool to avoid blocking
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        executor,
        _calculate_dashboard_stats,
        user_id,
        start_date,
        end_date
    )


def _calculate_dashboard_stats(user_id: int, start_date: Optional[int], end_date: Optional[int]):
    """Calculate dashboard statistics with trends"""
    import math
    from datetime import datetime, timedelta

    with get_db() as conn:
        cursor = conn.cursor()

        # P1.2 OPTIMIZATION: Removed verbose logging on every dashboard request
        # print(f"📊 Dashboard Stats - start_date: {start_date}, end_date: {end_date}")
        # if start_date and end_date:
        #     print(f"   📅 Current period: {datetime.fromtimestamp(start_date)} to {datetime.fromtimestamp(end_date)}")

        # Determine if we should calculate trends
        # No trends for "All time" (when no date filter provided)
        calculate_trends = bool(start_date and end_date)

        # Calculate previous period (same duration) only if we have date filters
        prev_start = None
        prev_end = None
        if calculate_trends:
            period_duration = end_date - start_date

            # Smart period comparison:
            # For partial days (< 24h), compare same time of previous day
            # For full days/weeks/months, use standard duration-based comparison
            start_dt = datetime.fromtimestamp(start_date)
            end_dt = datetime.fromtimestamp(end_date)

            # Check if this is a "same day" comparison (start and end on same calendar day)
            is_partial_day = (start_dt.date() == end_dt.date()) and (period_duration < 86400)

            if is_partial_day:
                # Partial day: Compare same time window of previous day
                # E.g., Today 00:00-17:48 vs Yesterday 00:00-17:48
                prev_start_dt = start_dt - timedelta(days=1)
                prev_end_dt = end_dt - timedelta(days=1)
                prev_start = int(prev_start_dt.timestamp())
                prev_end = int(prev_end_dt.timestamp())
                # print(f"   🔄 Partial day comparison (same time of previous day)")  # P1.2: Too verbose
            else:
                # Standard: Previous period with same duration
                prev_start = start_date - period_duration
                prev_end = start_date

            # P1.2: Removed verbose logging
            # print(f"   📅 Previous period: {datetime.fromtimestamp(prev_start)} to {datetime.fromtimestamp(prev_end)}")
            # print(f"   ⏱️  Period duration: {period_duration} seconds ({period_duration / 3600:.1f} hours)")

        # Get total calls in current period (only conversational)
        if calculate_trends:
            cursor.execute("""
                SELECT COUNT(*) FROM calls
                WHERE user_id = ? AND call_created_at >= ? AND call_created_at <= ?
                AND (is_conversational IS NULL OR is_conversational = 1)
            """, (user_id, start_date, end_date))
        else:
            # All time - no date filter
            cursor.execute("""
                SELECT COUNT(*) FROM calls WHERE user_id = ?
                AND (is_conversational IS NULL OR is_conversational = 1)
            """, (user_id,))
        total_calls = cursor.fetchone()[0]

        # Get active columns
        cursor.execute("""
            SELECT id, column_name, title, data_type, list_options, is_system, icon, color, title_en, title_ru, title_uz
            FROM dynamic_columns
            WHERE is_active = 1 AND user_id = ?
            ORDER BY created_at
        """, (user_id,))
        columns = cursor.fetchall()

        number_columns = []
        boolean_columns = []
        list_columns = []
        text_columns = []

        for col in columns:
            col_id, col_name, col_title, col_type, list_options, is_system, col_icon, col_color, title_en, title_ru, title_uz = col

            # Special handling for response_time - get data from calls table, not dynamic_column_values
            if col_name == 'response_time' and col_type == 'number':
                if calculate_trends:
                    cursor.execute("""
                        SELECT
                            MIN(response_time) as min_val,
                            MAX(response_time) as max_val,
                            AVG(response_time) as avg_val,
                            GROUP_CONCAT(response_time) as all_values
                        FROM calls
                        WHERE user_id = ?
                          AND call_created_at >= ?
                          AND call_created_at <= ?
                          AND response_time IS NOT NULL
                          AND (is_conversational IS NULL OR is_conversational = 1)
                    """, (user_id, start_date, end_date))
                else:
                    cursor.execute("""
                        SELECT
                            MIN(response_time) as min_val,
                            MAX(response_time) as max_val,
                            AVG(response_time) as avg_val,
                            GROUP_CONCAT(response_time) as all_values
                        FROM calls
                        WHERE user_id = ?
                          AND response_time IS NOT NULL
                          AND (is_conversational IS NULL OR is_conversational = 1)
                    """, (user_id,))

                current_response = cursor.fetchone()

                if current_response and current_response[0] is not None:
                    min_val, max_val, avg_val, all_values = current_response

                    # Calculate std
                    values = [float(v) for v in all_values.split(',') if v]
                    n = len(values)

                    if n > 1 and avg_val:
                        variance = sum((x - avg_val) ** 2 for x in values) / n
                        std_val = math.sqrt(variance)
                    else:
                        std_val = 0

                    # Calculate trends
                    trends = None
                    if calculate_trends:
                        cursor.execute("""
                            SELECT AVG(response_time)
                            FROM calls
                            WHERE user_id = ?
                              AND call_created_at >= ?
                              AND call_created_at < ?
                              AND response_time IS NOT NULL
                              AND (is_conversational IS NULL OR is_conversational = 1)
                        """, (user_id, prev_start, prev_end))
                        prev_avg = cursor.fetchone()[0]

                        if prev_avg and avg_val:
                            avg_trend = round(((avg_val - prev_avg) / prev_avg) * 100, 1)
                            trends = TrendData(avg=avg_trend)

                    number_columns.append(NumberColumnStats(
                        column_name=col_name,
                        title=col_title,
                        title_en=title_en,
                        title_ru=title_ru,
                        title_uz=title_uz,
                        min=round(min_val, 1) if min_val else 0,
                        max=round(max_val, 1) if max_val else 0,
                        avg=round(avg_val, 1) if avg_val else 0,
                        std=round(std_val, 1) if std_val else 0,
                        trends=trends,
                        is_system=is_system,
                        icon=col_icon,
                        color=col_color
                    ))
                continue  # Skip normal number column processing

            if col_type == 'number':
                # Calculate current period stats
                if calculate_trends:
                    cursor.execute("""
                        SELECT
                            MIN(CAST(value AS REAL)) as min_val,
                            MAX(CAST(value AS REAL)) as max_val,
                            AVG(CAST(value AS REAL)) as avg_val,
                            GROUP_CONCAT(CAST(value AS REAL)) as all_values
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at <= ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                    """, (col_id, user_id, start_date, end_date))
                else:
                    # All time - no date filter
                    cursor.execute("""
                        SELECT
                            MIN(CAST(value AS REAL)) as min_val,
                            MAX(CAST(value AS REAL)) as max_val,
                            AVG(CAST(value AS REAL)) as avg_val,
                            GROUP_CONCAT(CAST(value AS REAL)) as all_values
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                    """, (col_id, user_id))
                current = cursor.fetchone()

                # Calculate previous period stats (only if calculating trends)
                previous = None
                if calculate_trends:
                    cursor.execute("""
                        SELECT
                            MIN(CAST(value AS REAL)) as min_val,
                            MAX(CAST(value AS REAL)) as max_val,
                            AVG(CAST(value AS REAL)) as avg_val,
                            GROUP_CONCAT(CAST(value AS REAL)) as all_values
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at < ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                    """, (col_id, user_id, prev_start, prev_end))
                    previous = cursor.fetchone()
                    print(f"   📈 Column '{col_name}': current={current[0] if current else None}, previous={previous[0] if previous else None}")

                if current and current[0] is not None:
                    # Calculate standard deviation for current period
                    values = [float(v) for v in current[3].split(',') if v]
                    if len(values) > 1:
                        mean = sum(values) / len(values)
                        variance = sum((x - mean) ** 2 for x in values) / len(values)
                        std = math.sqrt(variance)
                    else:
                        std = 0

                    # Calculate trends (only if we have date filters)
                    trends = None
                    if calculate_trends:
                        # Calculate standard deviation for previous period
                        prev_std = 0
                        if previous and previous[0] is not None and previous[3]:
                            prev_values = [float(v) for v in previous[3].split(',') if v]
                            if len(prev_values) > 1:
                                prev_mean = sum(prev_values) / len(prev_values)
                                prev_variance = sum((x - prev_mean) ** 2 for x in prev_values) / len(prev_values)
                                prev_std = math.sqrt(prev_variance)

                        trends = TrendData()
                        if previous and previous[0] is not None:
                            if previous[0] != 0:
                                trends.min = round(((current[0] - previous[0]) / previous[0]) * 100, 1)
                            if previous[1] != 0:
                                trends.max = round(((current[1] - previous[1]) / previous[1]) * 100, 1)
                            if previous[2] != 0:
                                trends.avg = round(((current[2] - previous[2]) / previous[2]) * 100, 1)
                            if prev_std != 0:
                                trends.std = round(((std - prev_std) / prev_std) * 100, 1)

                    number_columns.append(NumberColumnStats(
                        column_name=col_name,
                        title=col_title,
                        title_en=title_en,
                        title_ru=title_ru,
                        title_uz=title_uz,
                        min=round(current[0], 2),
                        max=round(current[1], 2),
                        avg=round(current[2], 2),
                        std=round(std, 2),
                        trends=trends,
                        is_system=is_system,
                        icon=col_icon,
                        color=col_color
                    ))

            elif col_type == 'boolean':
                # Get current period distribution (only conversational)
                if calculate_trends:
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at <= ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                    """, (col_id, user_id, start_date, end_date))
                else:
                    # All time - no date filter
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                    """, (col_id, user_id))
                current_dist = {row[0]: row[1] for row in cursor.fetchall()}

                # Get previous period distribution (only if calculating trends)
                prev_dist = {}
                if calculate_trends:
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at < ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                    """, (col_id, user_id, prev_start, prev_end))
                    prev_dist = {row[0]: row[1] for row in cursor.fetchall()}

                if current_dist:
                    # STANDARD: Always use Да/Нет (ignore list_options)
                    yes_val = "Да"
                    no_val = "Нет"

                    yes_count = current_dist.get(yes_val, 0)
                    no_count = current_dist.get(no_val, 0)
                    total = yes_count + no_count

                    yes_pct = round((yes_count / total) * 100, 1) if total > 0 else 0
                    no_pct = round((no_count / total) * 100, 1) if total > 0 else 0

                    # Calculate trends
                    yes_trend = None
                    no_trend = None
                    if prev_dist:
                        prev_yes = prev_dist.get(yes_val, 0)
                        prev_no = prev_dist.get(no_val, 0)
                        prev_total = prev_yes + prev_no

                        if prev_total > 0:
                            prev_yes_pct = (prev_yes / prev_total) * 100
                            prev_no_pct = (prev_no / prev_total) * 100
                            yes_trend = round(yes_pct - prev_yes_pct, 1)
                            no_trend = round(no_pct - prev_no_pct, 1)

                    boolean_columns.append(BooleanColumnStats(
                        column_name=col_name,
                        title=col_title,
                        title_en=title_en,
                        title_ru=title_ru,
                        title_uz=title_uz,
                        yes_count=yes_count,
                        no_count=no_count,
                        yes_percentage=yes_pct,
                        no_percentage=no_pct,
                        yes_trend=yes_trend,
                        no_trend=no_trend,
                        is_system=is_system,
                        icon=col_icon,
                        color=col_color
                    ))

            elif col_type == 'list':
                # Get current period distribution (only conversational)
                # Special handling for source_type to include direction
                if col_name == 'source_type':
                    if calculate_trends:
                        cursor.execute("""
                            SELECT
                                CASE
                                    WHEN c.source_type = 'call' THEN 'call-' || COALESCE(c.call_direction, 'unknown')
                                    WHEN c.source_type = 'instagram' THEN 'instagram-' || COALESCE(c.call_direction, 'unknown')
                                    ELSE c.source_type
                                END as source,
                                COUNT(*) as count
                            FROM calls c
                            WHERE c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                              AND c.call_created_at >= ?
                              AND c.call_created_at <= ?
                            GROUP BY source
                            ORDER BY count DESC
                        """, (user_id, start_date, end_date))
                    else:
                        cursor.execute("""
                            SELECT
                                CASE
                                    WHEN c.source_type = 'call' THEN 'call-' || COALESCE(c.call_direction, 'unknown')
                                    WHEN c.source_type = 'instagram' THEN 'instagram-' || COALESCE(c.call_direction, 'unknown')
                                    ELSE c.source_type
                                END as source,
                                COUNT(*) as count
                            FROM calls c
                            WHERE c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            GROUP BY source
                            ORDER BY count DESC
                        """, (user_id,))
                else:
                    if calculate_trends:
                        cursor.execute("""
                            SELECT value, COUNT(*) as count
                            FROM dynamic_column_values dcv
                            JOIN calls c ON dcv.call_id = c.id
                            WHERE dcv.column_id = ?
                              AND c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                              AND c.call_created_at >= ?
                              AND c.call_created_at <= ?
                              AND dcv.value IS NOT NULL
                              AND dcv.value != ''
                            GROUP BY value
                            ORDER BY count DESC
                        """, (col_id, user_id, start_date, end_date))
                    else:
                        # All time - no date filter
                        cursor.execute("""
                            SELECT value, COUNT(*) as count
                            FROM dynamic_column_values dcv
                            JOIN calls c ON dcv.call_id = c.id
                            WHERE dcv.column_id = ?
                              AND c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                              AND dcv.value IS NOT NULL
                              AND dcv.value != ''
                            GROUP BY value
                            ORDER BY count DESC
                        """, (col_id, user_id))
                current_dist = {row[0]: row[1] for row in cursor.fetchall()}

                # Get previous period distribution (only if calculating trends)
                prev_dist = {}
                if calculate_trends:
                    # Special handling for source_type to include direction
                    if col_name == 'source_type':
                        cursor.execute("""
                            SELECT
                                CASE
                                    WHEN c.source_type = 'call' THEN 'call-' || COALESCE(c.call_direction, 'unknown')
                                    WHEN c.source_type = 'instagram' THEN 'instagram-' || COALESCE(c.call_direction, 'unknown')
                                    ELSE c.source_type
                                END as source,
                                COUNT(*) as count
                            FROM calls c
                            WHERE c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                              AND c.call_created_at >= ?
                              AND c.call_created_at < ?
                            GROUP BY source
                        """, (user_id, prev_start, prev_end))
                    else:
                        cursor.execute("""
                            SELECT value, COUNT(*) as count
                            FROM dynamic_column_values dcv
                            JOIN calls c ON dcv.call_id = c.id
                            WHERE dcv.column_id = ?
                              AND c.user_id = ?
                              AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                              AND c.call_created_at >= ?
                              AND c.call_created_at < ?
                              AND dcv.value IS NOT NULL
                              AND dcv.value != ''
                            GROUP BY value
                        """, (col_id, user_id, prev_start, prev_end))
                    prev_dist = {row[0]: row[1] for row in cursor.fetchall()}

                if current_dist:
                    total = sum(current_dist.values())
                    prev_total = sum(prev_dist.values())

                    options = []
                    for label, count in current_dist.items():
                        pct = round((count / total) * 100, 1) if total > 0 else 0

                        # Calculate trend
                        trend = None
                        if prev_total > 0 and label in prev_dist:
                            prev_pct = (prev_dist[label] / prev_total) * 100
                            trend = round(pct - prev_pct, 1)

                        options.append(ListOptionStats(
                            label=label,
                            count=count,
                            percentage=pct,
                            trend=trend
                        ))

                    list_columns.append(ListColumnStats(
                        column_name=col_name,
                        title=col_title,
                        title_en=title_en,
                        title_ru=title_ru,
                        title_uz=title_uz,
                        options=options,
                        is_system=is_system,
                        icon=col_icon,
                        color=col_color
                    ))

            elif col_type == 'text':
                # Get current period distribution - ALL unique values (no limit, only conversational)
                if calculate_trends:
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at <= ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                        ORDER BY count DESC
                    """, (col_id, user_id, start_date, end_date))
                else:
                    # All time - no date filter
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                        ORDER BY count DESC
                    """, (col_id, user_id))
                current_dist = {row[0]: row[1] for row in cursor.fetchall()}

                # Get previous period distribution (only if calculating trends)
                prev_dist = {}
                if calculate_trends:
                    cursor.execute("""
                        SELECT value, COUNT(*) as count
                        FROM dynamic_column_values dcv
                        JOIN calls c ON dcv.call_id = c.id
                        WHERE dcv.column_id = ?
                          AND c.user_id = ?
                          AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                          AND c.call_created_at >= ?
                          AND c.call_created_at < ?
                          AND dcv.value IS NOT NULL
                          AND dcv.value != ''
                        GROUP BY value
                    """, (col_id, user_id, prev_start, prev_end))
                    prev_dist = {row[0]: row[1] for row in cursor.fetchall()}

                if current_dist:
                    total = sum(current_dist.values())
                    prev_total = sum(prev_dist.values())

                    options = []
                    for label, count in current_dist.items():
                        pct = round((count / total) * 100, 1) if total > 0 else 0

                        # Calculate trend
                        trend = None
                        if prev_total > 0 and label in prev_dist:
                            prev_pct = (prev_dist[label] / prev_total) * 100
                            trend = round(pct - prev_pct, 1)

                        options.append(ListOptionStats(
                            label=label,
                            count=count,
                            percentage=pct,
                            trend=trend
                        ))

                    text_columns.append(TextColumnStats(
                        column_name=col_name,
                        title=col_title,
                        title_en=title_en,
                        title_ru=title_ru,
                        title_uz=title_uz,
                        options=options,
                        is_system=is_system,
                        icon=col_icon,
                        color=col_color
                    ))

        # Add built-in metrics: Response Time (if not already in dynamic_columns, only conversational)
        has_response_time = any(col.column_name == 'response_time' for col in number_columns)
        if not has_response_time:
            if calculate_trends:
                cursor.execute("""
                    SELECT
                        MIN(response_time) as min_val,
                        MAX(response_time) as max_val,
                        AVG(response_time) as avg_val,
                        GROUP_CONCAT(response_time) as all_values
                    FROM calls
                    WHERE user_id = ?
                      AND (is_conversational IS NULL OR is_conversational = 1)
                      AND call_created_at >= ?
                      AND call_created_at <= ?
                      AND response_time IS NOT NULL
                      AND response_time > 0
                """, (user_id, start_date, end_date))
            else:
                cursor.execute("""
                    SELECT
                        MIN(response_time) as min_val,
                        MAX(response_time) as max_val,
                        AVG(response_time) as avg_val,
                        GROUP_CONCAT(response_time) as all_values
                    FROM calls
                    WHERE user_id = ?
                      AND (is_conversational IS NULL OR is_conversational = 1)
                      AND response_time IS NOT NULL
                      AND response_time > 0
                """, (user_id,))

            current_response = cursor.fetchone()

            if current_response and current_response[0] is not None:
                min_val, max_val, avg_val, all_values = current_response

                # Calculate std
                values = [float(v) for v in all_values.split(',') if v]
                n = len(values)

                if n > 1 and avg_val:
                    variance = sum((x - avg_val) ** 2 for x in values) / n
                    std_val = math.sqrt(variance)
                else:
                    std_val = 0

                # Calculate trends
                trends = None
                if calculate_trends:
                    cursor.execute("""
                        SELECT AVG(response_time)
                        FROM calls
                        WHERE user_id = ?
                          AND (is_conversational IS NULL OR is_conversational = 1)
                          AND call_created_at >= ?
                          AND call_created_at < ?
                          AND response_time IS NOT NULL
                          AND response_time > 0
                    """, (user_id, prev_start, prev_end))
                    prev_avg = cursor.fetchone()[0]

                    if prev_avg and avg_val:
                        avg_trend = round(((avg_val - prev_avg) / prev_avg) * 100, 1)
                        trends = TrendData(avg=avg_trend)

                number_columns.append(NumberColumnStats(
                    column_name='response_time',
                    title='Response Time',
                    title_en='Response Time',
                    title_ru='Время ответа',
                    title_uz='Javob vaqti',
                    min=round(min_val, 1) if min_val else 0,
                    max=round(max_val, 1) if max_val else 0,
                    avg=round(avg_val, 1) if avg_val else 0,
                    std=round(std_val, 1) if std_val else 0,
                    trends=trends,
                    is_system=True,
                    icon='clock',
                    color='#3B82F6'
                ))

        # Add built-in metrics: Source Type distribution (only conversational)
        has_source_type = any(col.column_name == 'source_type' for col in list_columns)
        if not has_source_type:
            if calculate_trends:
                cursor.execute("""
                    SELECT
                        CASE
                            WHEN source_type = 'call' THEN 'call-' || COALESCE(call_direction, 'unknown')
                            WHEN source_type = 'instagram' THEN 'instagram-' || COALESCE(call_direction, 'unknown')
                            ELSE source_type
                        END as source,
                        COUNT(*) as count
                    FROM calls
                    WHERE user_id = ?
                      AND (is_conversational IS NULL OR is_conversational = 1)
                      AND call_created_at >= ?
                      AND call_created_at <= ?
                    GROUP BY source
                    ORDER BY count DESC
                """, (user_id, start_date, end_date))
            else:
                cursor.execute("""
                    SELECT
                        CASE
                            WHEN source_type = 'call' THEN 'call-' || COALESCE(call_direction, 'unknown')
                            WHEN source_type = 'instagram' THEN 'instagram-' || COALESCE(call_direction, 'unknown')
                            ELSE source_type
                        END as source,
                        COUNT(*) as count
                    FROM calls
                    WHERE user_id = ?
                      AND (is_conversational IS NULL OR is_conversational = 1)
                    GROUP BY source
                    ORDER BY count DESC
                """, (user_id,))

            source_results = cursor.fetchall()

            if source_results:
                total_analyzed = sum(r[1] for r in source_results)
                distribution = []
                for row in source_results:
                    source_val, count_val = row
                    distribution.append(ListOptionStats(
                        label=source_val,
                        count=count_val,
                        percentage=round(count_val / total_analyzed * 100, 1) if total_analyzed > 0 else 0,
                        trend=None
                    ))

                list_columns.append(ListColumnStats(
                    column_name='source_type',
                    title='Source',
                    title_en='Source',
                    title_ru='Источник',
                    title_uz='Manba',
                    options=distribution,
                    is_system=True,
                    icon='source',
                    color='#10B981'
                ))

        return DashboardStatsResponse(
            total_calls=total_calls,
            date_range={"start": start_date, "end": end_date} if calculate_trends else None,
            number_columns=number_columns,
            boolean_columns=boolean_columns,
            list_columns=list_columns,
            text_columns=text_columns
        )


# ============================================================================
# DASHBOARD
# ============================================================================

@app.get("/api/dashboard")
async def get_dashboard(
    start_date: Optional[int] = None,
    end_date: Optional[int] = None,
    current_user: dict = Depends(get_current_user)
):
    """
    Dynamic dashboard statistics
    Returns aggregated stats for all active columns grouped by data type
    """
    user_id = current_user['id']

    # Run blocking DB operations in thread pool
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(executor, _get_dashboard_data, user_id, start_date, end_date)


def _get_dashboard_data(user_id: int, start_date: Optional[int], end_date: Optional[int]):
    """Blocking database operations in thread"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Build WHERE clause for user and date filtering (only conversational)
        where_clauses = ["user_id = ?", "(is_conversational IS NULL OR is_conversational = 1)"]
        params = [user_id]

        if start_date and end_date:
            where_clauses.append("call_created_at >= ?")
            where_clauses.append("call_created_at <= ?")
            params.extend([start_date, end_date])

        where_clause = " AND ".join(where_clauses)

        # Get total calls for this user
        cursor.execute(f"SELECT COUNT(*) FROM calls WHERE {where_clause}", params)
        total_calls = cursor.fetchone()[0]

        # Get active columns from DB for this user
        cursor.execute("""
            SELECT id, column_name, title, data_type
            FROM dynamic_columns
            WHERE is_active = 1 AND user_id = ?
            ORDER BY created_at
        """, (user_id,))
        active_columns = cursor.fetchall()

        # Initialize result
        result = {
            "total_calls": total_calls,
            "columns": {
                "number": [],
                "boolean": [],
                "list": [],
                "text": []
            }
        }

        # Add built-in metrics: Response Time
        cursor.execute(f"""
            SELECT
                COUNT(*) as count,
                MIN(response_time) as min_val,
                MAX(response_time) as max_val,
                AVG(response_time) as avg_val
            FROM calls
            WHERE {where_clause}
              AND response_time IS NOT NULL
              AND response_time > 0
        """, params)
        res = cursor.fetchone()

        if res and res['count'] > 0:
            result['columns']['number'].append({
                "id": "response_time",
                "name": "response_time",
                "title": "Response Time",
                "analyzed_count": res['count'],
                "stats": {
                    "min": round(res['min_val'], 2) if res['min_val'] else 0,
                    "max": round(res['max_val'], 2) if res['max_val'] else 0,
                    "avg": round(res['avg_val'], 2) if res['avg_val'] else 0
                }
            })

        # Add built-in metrics: Source Type distribution
        cursor.execute(f"""
            SELECT
                CASE
                    WHEN source_type = 'call' THEN 'call-' || COALESCE(call_direction, 'unknown')
                    WHEN source_type = 'instagram' THEN 'instagram-' || COALESCE(call_direction, 'unknown')
                    ELSE source_type
                END as source,
                COUNT(*) as count
            FROM calls
            WHERE {where_clause}
            GROUP BY source
            ORDER BY count DESC
        """, params)
        source_results = cursor.fetchall()

        total_analyzed = sum(r['count'] for r in source_results)
        source_distribution = []
        for row in source_results:
            source_distribution.append({
                "value": row['source'],
                "count": row['count'],
                "percent": round(row['count'] / total_analyzed * 100, 1) if total_analyzed > 0 else 0
            })

        if total_analyzed > 0:
            result['columns']['list'].append({
                "id": "source_type",
                "name": "source_type",
                "title": "Source",
                "analyzed_count": total_analyzed,
                "stats": {
                    "distribution": source_distribution
                }
            })

        # Aggregate each column by type
        for col in active_columns:
            col_id = col['id']
            col_name = col['column_name']
            col_title = col['title']
            col_type = col['data_type']

            if col_type == 'number':
                # Min, Max, Avg
                query = f"""
                    SELECT
                        COUNT(*) as count,
                        MIN(CAST(value AS REAL)) as min_val,
                        MAX(CAST(value AS REAL)) as max_val,
                        AVG(CAST(value AS REAL)) as avg_val
                    FROM dynamic_column_values dcv
                    JOIN calls c ON dcv.call_id = c.id
                    WHERE dcv.column_id = ?
                      AND dcv.value IS NOT NULL
                      AND dcv.value != ''
                      {f'AND {where_clause}' if where_clause else ''}
                """
                cursor.execute(query, [col_id] + params)
                res = cursor.fetchone()

                if res and res['count'] > 0:
                    result['columns']['number'].append({
                        "id": col_id,
                        "name": col_name,
                        "title": col_title,
                        "analyzed_count": res['count'],
                        "stats": {
                            "min": round(res['min_val'], 2) if res['min_val'] else 0,
                            "max": round(res['max_val'], 2) if res['max_val'] else 0,
                            "avg": round(res['avg_val'], 2) if res['avg_val'] else 0
                        }
                    })

            elif col_type == 'boolean':
                # Boolean values distribution (same as list)
                query = f"""
                    SELECT
                        value,
                        COUNT(*) as count
                    FROM dynamic_column_values dcv
                    JOIN calls c ON dcv.call_id = c.id
                    WHERE dcv.column_id = ?
                      AND dcv.value IS NOT NULL
                      AND dcv.value != ''
                      {f'AND {where_clause}' if where_clause else ''}
                    GROUP BY value
                    ORDER BY count DESC
                """
                cursor.execute(query, [col_id] + params)
                results = cursor.fetchall()

                total_analyzed = sum(r['count'] for r in results)
                distribution = []
                for row in results:
                    distribution.append({
                        "value": row['value'],
                        "count": row['count'],
                        "percent": round(row['count'] / total_analyzed * 100, 1) if total_analyzed > 0 else 0
                    })

                if total_analyzed > 0:
                    result['columns']['boolean'].append({
                        "id": col_id,
                        "name": col_name,
                        "title": col_title,
                        "analyzed_count": total_analyzed,
                        "stats": {
                            "distribution": distribution
                        }
                    })

            elif col_type == 'list':
                # Distribution of options
                query = f"""
                    SELECT
                        value,
                        COUNT(*) as count
                    FROM dynamic_column_values dcv
                    JOIN calls c ON dcv.call_id = c.id
                    WHERE dcv.column_id = ?
                      AND dcv.value IS NOT NULL
                      AND dcv.value != ''
                      {f'AND {where_clause}' if where_clause else ''}
                    GROUP BY value
                    ORDER BY count DESC
                """
                cursor.execute(query, [col_id] + params)
                results = cursor.fetchall()

                total_analyzed = sum(r['count'] for r in results)
                distribution = []
                for row in results:
                    distribution.append({
                        "value": row['value'],
                        "count": row['count'],
                        "percent": round(row['count'] / total_analyzed * 100, 1) if total_analyzed > 0 else 0
                    })

                if total_analyzed > 0:
                    result['columns']['list'].append({
                        "id": col_id,
                        "name": col_name,
                        "title": col_title,
                        "analyzed_count": total_analyzed,
                        "stats": {
                            "distribution": distribution
                        }
                    })

        return result


# ============================================================================
# OPERATORS
# ============================================================================

@app.get("/api/operators", response_model=List[OperatorResponse])
async def get_operators(current_user: dict = Depends(get_current_user)):
    """
    Get all operators (users) from calls table - unique operator names
    """
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get unique operators - group by operator_name to handle demo mode
        # where all calls share the same responsible_user_id
        cursor.execute("""
            SELECT
                MIN(responsible_user_id) as operator_id,
                COALESCE(operator_name, 'Operator ' || responsible_user_id) as op_name,
                COUNT(*) as call_count
            FROM calls
            WHERE user_id = ? AND responsible_user_id IS NOT NULL
            AND (is_conversational IS NULL OR is_conversational = 1)
            GROUP BY COALESCE(operator_name, 'Operator ' || responsible_user_id)
            ORDER BY call_count DESC
        """, (user_id,))

        operators_data = cursor.fetchall()

        operators = []
        for op in operators_data:
            operator_id = op[0]
            operator_name = op[1] or f"Operator {operator_id}"
            call_count = op[2]

            operators.append({
                "id": operator_id,
                "name": operator_name,
                "call_count": call_count
            })

        print(f"📋 Found {len(operators)} operators for user {user_id}")
        return operators


@app.get("/api/operators/analytics", response_model=OperatorsAnalyticsResponse)
async def get_operators_analytics(
    start_date: Optional[int] = None,
    end_date: Optional[int] = None,
    sort_by: Optional[str] = None,
    sort_order: Optional[str] = "desc",
    current_user: dict = Depends(get_current_user)
):
    """
    Get aggregated analytics for all operators
    Dynamically aggregates based on active columns:
    - number → avg(values)
    - boolean → count(True)/total*100
    - text → top 3 most common values
    - list → flatten, count, top 3

    Sorting:
    - sort_by: Column name to sort by (operator_name, total_calls, or any metric column_name)
    - sort_order: 'asc' or 'desc' (default: 'desc')
    """
    import json
    from collections import Counter

    # P1.2: Removed verbose logging on every operator analytics request
    # print(f"📊 Operators analytics - start_date: {start_date}, end_date: {end_date}, sort_by: {sort_by}, sort_order: {sort_order}")

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get unique operators - group by operator_name to handle demo mode
        # where all calls share the same responsible_user_id
        cursor.execute("""
            SELECT
                COALESCE(operator_name, 'Operator ' || responsible_user_id) as op_name,
                MIN(responsible_user_id) as operator_id,
                COUNT(*) as call_count
            FROM calls
            WHERE user_id = ? AND responsible_user_id IS NOT NULL
            AND (is_conversational IS NULL OR is_conversational = 1)
            GROUP BY COALESCE(operator_name, 'Operator ' || responsible_user_id)
            ORDER BY call_count DESC
        """, (user_id,))

        operators_data = cursor.fetchall()

        # Get all active columns
        cursor.execute("""
            SELECT id, column_name, title, data_type, summary_en, summary_ru, summary_uz, is_system, title_en, title_ru, title_uz
            FROM dynamic_columns
            WHERE is_active = 1 AND user_id = ?
            ORDER BY created_at
        """, (user_id,))
        active_columns = cursor.fetchall()

        # P1.2: Removed verbose debug logging
        # print(f"📋 Active columns from database:")
        # for col in active_columns:
        #     print(f"  - {col[1]} (id={col[0]}, title={col[2]})")
        # print(f"  Total: {len(active_columns)} columns")

        result_operators = []

        for op_row in operators_data:
            operator_name = op_row[0]
            operator_id = op_row[1]

            # Build WHERE clause - filter by operator_name for correct grouping
            where_clauses = ["user_id = ?", "COALESCE(operator_name, 'Operator ' || responsible_user_id) = ?", "(is_conversational IS NULL OR is_conversational = 1)"]
            params = [user_id, operator_name]

            if start_date is not None and end_date is not None and start_date > 0 and end_date > 0:
                where_clauses.append("(call_created_at >= ? AND call_created_at <= ?)")
                params.extend([start_date, end_date])
                # P1.2: Removed per-operator logging
                # print(f"  🔍 Filtering operator {operator_name}: {start_date} - {end_date}")

            where_clause = " AND ".join(where_clauses)

            # Get total calls for this operator
            cursor.execute(f"""
                SELECT COUNT(*)
                FROM calls
                WHERE {where_clause}
            """, params)
            total_calls = cursor.fetchone()[0]

            # Don't skip operators with 0 calls - show them with empty metrics
            # This ensures all operators are always visible regardless of filters

            # Calculate metrics for each active column
            metrics = []

            for column in active_columns:
                column_id = column[0]
                column_name = column[1]
                column_title = column[2]
                data_type = column[3]
                summary_en = column[4] if len(column) > 4 else None
                summary_ru = column[5] if len(column) > 5 else None
                summary_uz = column[6] if len(column) > 6 else None
                is_system = column[7] if len(column) > 7 else False
                title_en = column[8] if len(column) > 8 else None
                title_ru = column[9] if len(column) > 9 else None
                title_uz = column[10] if len(column) > 10 else None

                # Get values from dynamic_column_values table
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
                    # Percentage of "Да" values (STANDARD format)
                    # Now we only use "Да" or "Нет" format
                    true_count = sum(1 for v in values if v == 'Да')
                    # IMPORTANT: Divide by len(values), not total_calls!
                    # Because not all calls have a value for this column
                    percentage = int((true_count / len(values)) * 100) if len(values) > 0 else 0
                    aggregated_value = f"{percentage}%"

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
                    summary_en=summary_en,
                    summary_ru=summary_ru,
                    summary_uz=summary_uz,
                    title_en=title_en,
                    title_ru=title_ru,
                    title_uz=title_uz,
                    data_type=data_type,
                    value=aggregated_value,
                    is_system=is_system
                ))

            # Sort metrics: fixed order for system columns, then custom columns
            # Order: source_type → total_score → quality scores → custom
            fixed_order = [
                'source_type',
                'total_score',
                'opening_score',
                'discovery_score',
                'presentation_score',
                'objection_score',
                'closing_score'
            ]

            def metric_sort_key(m):
                try:
                    return (0, fixed_order.index(m.column_name))
                except ValueError:
                    # Custom columns come after fixed ones
                    return (1, 999)

            metrics.sort(key=metric_sort_key)

            result_operators.append(OperatorAnalytics(
                operator_id=operator_id,
                operator_name=operator_name,
                total_calls=total_calls,
                metrics=metrics
            ))

        # Sort operators based on sort_by and sort_order parameters
        if sort_by:
            reverse = (sort_order == 'desc')

            if sort_by == 'operator_name':
                # Sort by operator name (string)
                result_operators.sort(key=lambda op: op.operator_name.lower(), reverse=reverse)
                # P1.2: Removed verbose sort logging
                # print(f"🔄 Sorted by operator_name ({sort_order})")
            elif sort_by == 'total_calls':
                # Sort by total calls (number)
                result_operators.sort(key=lambda op: op.total_calls, reverse=reverse)
                # P1.2: Removed verbose sort logging
                # print(f"🔄 Sorted by total_calls ({sort_order})")
            else:
                # Sort by metric column
                def get_metric_sort_value(op):
                    # Find metric with matching column_name
                    for metric in op.metrics:
                        if metric.column_name == sort_by:
                            value = metric.value

                            # Handle different value types
                            if value == "—" or value is None:
                                # Put empty values at the end
                                return float('-inf') if reverse else float('inf')

                            # Try to convert to number for numeric sorting
                            try:
                                # Remove % sign if present
                                if isinstance(value, str) and value.endswith('%'):
                                    return float(value.rstrip('%'))
                                return float(value)
                            except (ValueError, TypeError):
                                # For text values, return as string for alphabetical sorting
                                return str(value).lower()

                    # If metric not found, put at end
                    return float('-inf') if reverse else float('inf')

                result_operators.sort(key=get_metric_sort_value, reverse=reverse)
                # P1.2: Removed verbose sort logging
                # print(f"🔄 Sorted by metric column '{sort_by}' ({sort_order})")
        else:
            # Default: Sort by total_calls descending
            result_operators.sort(key=lambda op: op.total_calls, reverse=True)
            # P1.2: Removed verbose sort logging
            # print(f"🔄 Default sort by total_calls (desc)")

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
    operator_id: Optional[int] = None,
    source_types: Optional[str] = None,
    column_filters: Optional[str] = None,
    sort_by: Optional[str] = None,
    sort_order: Optional[str] = "desc",
    objection_category: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    """
    Get paginated calls with dynamic columns
    Uses vector search when search query provided
    Supports sorting by column name (sort_by) and order (sort_order: asc/desc)
    Filters by date range and operator if provided (Unix timestamps)
    """
    from datetime import datetime
    import math

    # Try to import vector DB, fallback to SQL search if not available
    try:
        from backend.vector_db import get_vector_db
        vector_db_available = True
    except Exception:
        vector_db_available = False

    offset = (page - 1) * limit

    with get_db() as conn:
        cursor = conn.cursor()

        # Build WHERE clause for user, search, date range, and operator
        user_id = current_user['id']
        where_clauses = ["user_id = ?", "(is_conversational IS NULL OR is_conversational = 1)"]
        params = [user_id]

        # Operator filter
        if operator_id is not None:
            where_clauses.append("responsible_user_id = ?")
            params.append(operator_id)

        # Date range filter
        if start_date is not None and end_date is not None:
            where_clauses.append("(call_created_at >= ? AND call_created_at <= ?)")
            params.extend([start_date, end_date])

        # Source type filter (supports call-incoming, call-outgoing, instagram-incoming, instagram-outgoing)
        if source_types is not None and source_types.strip():
            source_list = [s.strip() for s in source_types.split(',') if s.strip()]
            if source_list:
                # Separate by source type and direction
                call_directions = []
                instagram_directions = []
                other_sources = []

                for source in source_list:
                    if source == 'call-incoming':
                        call_directions.append('incoming')
                    elif source == 'call-outgoing':
                        call_directions.append('outgoing')
                    elif source == 'instagram-incoming':
                        instagram_directions.append('incoming')
                    elif source == 'instagram-outgoing':
                        instagram_directions.append('outgoing')
                    else:
                        other_sources.append(source)

                # Build source_type filter
                source_conditions = []

                # Add call filter with direction
                if call_directions:
                    direction_placeholders = ','.join(['?'] * len(call_directions))
                    source_conditions.append(f"(source_type = 'call' AND call_direction IN ({direction_placeholders}))")
                    params.extend(call_directions)

                # Add instagram filter with direction
                if instagram_directions:
                    direction_placeholders = ','.join(['?'] * len(instagram_directions))
                    source_conditions.append(f"(source_type = 'instagram' AND call_direction IN ({direction_placeholders}))")
                    params.extend(instagram_directions)

                # Add other sources (telegram, etc.)
                if other_sources:
                    source_placeholders = ','.join(['?'] * len(other_sources))
                    source_conditions.append(f"source_type IN ({source_placeholders})")
                    params.extend(other_sources)

                # Combine with OR
                if source_conditions:
                    where_clauses.append(f"({' OR '.join(source_conditions)})")

        # Objection category filter - find calls that have objections in the specified category
        if objection_category is not None and objection_category.strip():
            where_clauses.append("""
                id IN (
                    SELECT DISTINCT oi.call_id
                    FROM objection_instances oi
                    WHERE oi.user_id = ? AND UPPER(oi.objection_group) = UPPER(?)
                )
            """)
            params.extend([user_id, objection_category.strip()])

        # Column filters
        if column_filters is not None and column_filters.strip():
            try:
                import json
                filters_dict = json.loads(column_filters)

                # Apply static column filters
                if 'id' in filters_dict and filters_dict['id']:
                    where_clauses.append("CAST(id AS TEXT) LIKE ?")
                    params.append(f"%{filters_dict['id']}%")

                if 'phone_number' in filters_dict and filters_dict['phone_number']:
                    where_clauses.append("phone_number LIKE ?")
                    params.append(f"%{filters_dict['phone_number']}%")

                if 'creation_date' in filters_dict and filters_dict['creation_date']:
                    # Filter by creation date (assumes YYYY-MM-DD format)
                    # Convert date string to Unix timestamp range
                    from datetime import datetime
                    try:
                        filter_date = datetime.strptime(filters_dict['creation_date'], '%Y-%m-%d')
                        start_ts = int(filter_date.replace(hour=0, minute=0, second=0).timestamp())
                        end_ts = int(filter_date.replace(hour=23, minute=59, second=59).timestamp())
                        where_clauses.append("(call_created_at >= ? AND call_created_at <= ?)")
                        params.extend([start_ts, end_ts])
                    except ValueError:
                        pass  # Invalid date format, skip

                if 'transcription' in filters_dict and filters_dict['transcription']:
                    where_clauses.append("transcription LIKE ?")
                    params.append(f"%{filters_dict['transcription']}%")

                # Operator name filter - filter by cached operator name
                if 'operator_name' in filters_dict and filters_dict['operator_name']:
                    where_clauses.append("operator_name = ?")
                    params.append(filters_dict['operator_name'])

                # Call direction filter - support multiple selections
                if 'call_direction' in filters_dict and filters_dict['call_direction']:
                    direction_filter = filters_dict['call_direction']
                    # Handle comma-separated values (e.g., "incoming, outgoing")
                    if ',' in direction_filter:
                        directions = [d.strip() for d in direction_filter.split(',') if d.strip()]
                        if directions:
                            placeholders = ','.join(['?'] * len(directions))
                            where_clauses.append(f"call_direction IN ({placeholders})")
                            params.extend(directions)
                    else:
                        # Single value
                        where_clauses.append("call_direction = ?")
                        params.append(direction_filter.strip())

                # Response time filter - support min-max range format: "10-100" or "10-" or "-100"
                if 'response_time' in filters_dict and filters_dict['response_time']:
                    response_time_filter = filters_dict['response_time']
                    if '-' in response_time_filter:
                        parts = response_time_filter.split('-')
                        min_val = parts[0].strip() if parts[0].strip() else None
                        max_val = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None

                        conditions = ["response_time IS NOT NULL"]  # Exclude NULL values
                        if min_val:
                            conditions.append("response_time >= ?")
                            params.append(int(min_val))
                        if max_val:
                            conditions.append("response_time <= ?")
                            params.append(int(max_val))

                        where_clauses.append(f"({' AND '.join(conditions)})")
                    else:
                        # Exact match (also exclude NULL)
                        where_clauses.append("(response_time IS NOT NULL AND response_time = ?)")
                        params.append(int(response_time_filter))

                # Special handling for computed columns (objection_success_rate, objection_count)
                # These are computed from objection_instances, not stored in dynamic_column_values
                if 'objection_success_rate' in filters_dict and filters_dict['objection_success_rate']:
                    filter_value = filters_dict['objection_success_rate']
                    # Support range format: "50-100" or "50-" or "-100"
                    if '-' in str(filter_value):
                        parts = str(filter_value).split('-')
                        min_val = parts[0].strip() if parts[0].strip() else None
                        max_val = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None

                        conditions = []
                        if min_val:
                            conditions.append(f"ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 0) >= {float(min_val)}")
                        if max_val:
                            conditions.append(f"ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 0) <= {float(max_val)}")

                        if conditions:
                            where_clauses.append(f"""
                                id IN (
                                    SELECT oi.call_id
                                    FROM objection_instances oi
                                    WHERE oi.user_id = {user_id}
                                    GROUP BY oi.call_id
                                    HAVING {' AND '.join(conditions)}
                                )
                            """)
                    else:
                        # Exact match
                        where_clauses.append(f"""
                            id IN (
                                SELECT oi.call_id
                                FROM objection_instances oi
                                WHERE oi.user_id = {user_id}
                                GROUP BY oi.call_id
                                HAVING ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 0) = {float(filter_value)}
                            )
                        """)
                    # Remove from filters_dict so it's not processed again
                    del filters_dict['objection_success_rate']

                if 'objection_count' in filters_dict and filters_dict['objection_count']:
                    filter_value = filters_dict['objection_count']
                    # Support range format
                    if '-' in str(filter_value):
                        parts = str(filter_value).split('-')
                        min_val = parts[0].strip() if parts[0].strip() else None
                        max_val = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None

                        conditions = []
                        if min_val:
                            conditions.append(f"COUNT(*) >= {int(min_val)}")
                        if max_val:
                            conditions.append(f"COUNT(*) <= {int(max_val)}")

                        if conditions:
                            where_clauses.append(f"""
                                id IN (
                                    SELECT oi.call_id
                                    FROM objection_instances oi
                                    WHERE oi.user_id = {user_id}
                                    GROUP BY oi.call_id
                                    HAVING {' AND '.join(conditions)}
                                )
                            """)
                    else:
                        # Exact match
                        where_clauses.append(f"""
                            id IN (
                                SELECT oi.call_id
                                FROM objection_instances oi
                                WHERE oi.user_id = {user_id}
                                GROUP BY oi.call_id
                                HAVING COUNT(*) = {int(filter_value)}
                            )
                        """)
                    # Remove from filters_dict so it's not processed again
                    del filters_dict['objection_count']

                # Dynamic column filters - need to join with dynamic_column_values table
                # Get all dynamic column names for this user
                cursor.execute("SELECT id, column_name, data_type FROM dynamic_columns WHERE is_active = 1 AND user_id = ?", (user_id,))
                dynamic_columns = {row[1].lower(): (row[0], row[2]) for row in cursor.fetchall()}

                # Check which dynamic columns have filters
                dynamic_filters = {}
                for col_name_lower, (col_id, data_type) in dynamic_columns.items():
                    # Match filter keys case-insensitively
                    matching_filter_key = next((k for k in filters_dict.keys() if k.lower() == col_name_lower), None)
                    if matching_filter_key and filters_dict[matching_filter_key]:
                        dynamic_filters[col_name_lower] = {
                            'id': col_id,
                            'type': data_type,
                            'value': filters_dict[matching_filter_key]
                        }

                # If there are dynamic filters, we need to add subqueries
                for col_name, filter_info in dynamic_filters.items():
                    col_id = filter_info['id']
                    data_type = filter_info['type']
                    filter_value = filter_info['value']

                    # Create subquery for this filter
                    if data_type == 'text':
                        where_clauses.append(f"""
                            id IN (
                                SELECT call_id FROM dynamic_column_values
                                WHERE column_id = ? AND value LIKE ?
                            )
                        """)
                        params.extend([col_id, f"%{filter_value}%"])
                    elif data_type == 'number':
                        # Number filter - support min-max range format: "10-100" or "10-" or "-100"
                        if '-' in filter_value:
                            parts = filter_value.split('-')
                            min_val = parts[0].strip() if parts[0].strip() else None
                            max_val = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None

                            conditions = []
                            range_params = []
                            if min_val:
                                conditions.append("CAST(value AS REAL) >= ?")
                                range_params.append(float(min_val))
                            if max_val:
                                conditions.append("CAST(value AS REAL) <= ?")
                                range_params.append(float(max_val))

                            if conditions:
                                where_clauses.append(f"""
                                    id IN (
                                        SELECT call_id FROM dynamic_column_values
                                        WHERE column_id = ? AND {' AND '.join(conditions)}
                                    )
                                """)
                                # Add params in correct order: first col_id, then range params
                                params.append(col_id)
                                params.extend(range_params)
                        else:
                            # Exact match for backward compatibility
                            where_clauses.append(f"""
                                id IN (
                                    SELECT call_id FROM dynamic_column_values
                                    WHERE column_id = ? AND CAST(value AS REAL) = ?
                                )
                            """)
                            params.extend([col_id, float(filter_value)])
                    elif data_type == 'boolean':
                        # Boolean filter - exact match
                        where_clauses.append(f"""
                            id IN (
                                SELECT call_id FROM dynamic_column_values
                                WHERE column_id = ? AND value = ?
                            )
                        """)
                        params.extend([col_id, filter_value])
                    elif data_type == 'list':
                        # List filter - support multiple selections (array or comma separated)
                        # Frontend sends array, convert to list
                        if isinstance(filter_value, list):
                            list_values = filter_value
                        elif ',' in filter_value:
                            # Multiple values - split and create OR conditions
                            list_values = [v.strip() for v in filter_value.split(',')]
                        else:
                            # Single value
                            list_values = [filter_value]

                        if len(list_values) > 1:
                            placeholders = ','.join(['?' for _ in list_values])
                            where_clauses.append(f"""
                                id IN (
                                    SELECT call_id FROM dynamic_column_values
                                    WHERE column_id = ? AND value IN ({placeholders})
                                )
                            """)
                            params.append(col_id)
                            params.extend(list_values)
                        else:
                            # Single value
                            where_clauses.append(f"""
                                id IN (
                                    SELECT call_id FROM dynamic_column_values
                                    WHERE column_id = ? AND value = ?
                                )
                            """)
                            params.extend([col_id, list_values[0]])
                    elif data_type == 'date':
                        # Filter by date value
                        try:
                            filter_date = datetime.strptime(filter_value, '%Y-%m-%d')
                            # Match date values that contain this date
                            where_clauses.append(f"""
                                id IN (
                                    SELECT call_id FROM dynamic_column_values
                                    WHERE column_id = ? AND value LIKE ?
                                )
                            """)
                            params.extend([col_id, f"%{filter_value}%"])
                        except ValueError:
                            pass  # Invalid date format, skip

            except json.JSONDecodeError:
                print(f"⚠️  Invalid column_filters JSON: {column_filters}")

        # Check if search is provided and not empty/whitespace
        call_ids = []
        if search and search.strip():
            # P1.2: Removed verbose search logging
            # print(f"🔍 Searching for: '{search}'")

            # Try vector search if available
            if vector_db_available:
                try:
                    vdb = get_vector_db() # type: ignore
                    call_ids = vdb.search(search.strip(), limit=200)  # Limit to top 200 relevant results
                    # P1.2: Removed verbose logging
                    # print(f"📊 Vector search returned {len(call_ids)} results")
                except Exception as e:
                    print(f"⚠️  Vector search failed: {e}, using SQL LIKE fallback")
                    vector_db_available = False

            # Fallback to SQL LIKE search
            if not vector_db_available or not call_ids:
                if not call_ids and vector_db_available:
                    print(f"⚠️  No vector results, using SQL LIKE fallback")
                where_clauses.append("(phone_number LIKE ? OR transcription LIKE ?)")
                search_pattern = f"%{search.strip()}%"
                params.extend([search_pattern, search_pattern])
            elif call_ids:
                # Filter by vector search results
                # Keep the order from vector search (most relevant first)
                placeholders = ','.join(['?'] * len(call_ids))
                where_clauses.append(f"id IN ({placeholders})")
                params.extend(call_ids)

        # Combine WHERE clauses
        where_clause = ""
        if where_clauses:
            where_clause = "WHERE " + " AND ".join(where_clauses)

        # Get total count
        count_query = f"SELECT COUNT(*) FROM calls {where_clause}"
        cursor.execute(count_query, params)
        total = cursor.fetchone()[0]

        # Build ORDER BY clause based on sort parameters
        order_by_clause = ""
        from_clause = "FROM calls"

        if search and search.strip() and len(call_ids) > 0 and not sort_by:
            # Preserve vector search order (relevance-based) only if no explicit sorting
            order_cases = " ".join([f"WHEN {call_id} THEN {i}" for i, call_id in enumerate(call_ids)])
            order_by_clause = f"ORDER BY CASE calls.id {order_cases} END"
        elif sort_by:
            # Map frontend column names to database columns
            column_mapping = {
                'id': 'calls.id',
                'phone_number': 'calls.phone_number',
                'operator_name': 'calls.operator_name',
                'creation_date': 'calls.call_created_at',
                'response_time': 'calls.response_time',
                'call_direction': 'calls.call_direction',
                'transcription': 'calls.transcription',
                'created_at': 'calls.call_created_at'
            }

            # Validate sort_order (handle None or empty string)
            sort_dir = "DESC" if (sort_order or "desc").lower() == "desc" else "ASC"

            # Check if it's a static column
            if sort_by in column_mapping:
                db_column = column_mapping[sort_by]
                order_by_clause = f"ORDER BY {db_column} {sort_dir} NULLS LAST, calls.call_created_at DESC"
            # Special handling for computed columns (not stored in dynamic_column_values)
            elif sort_by.lower() == 'objection_success_rate':
                # Computed from objection_instances table
                order_by_clause = f"""ORDER BY (
                    SELECT ROUND(AVG(CASE WHEN oi.was_resolved = 1 THEN 100.0 ELSE 0 END), 0)
                    FROM objection_instances oi
                    WHERE oi.call_id = calls.id AND oi.user_id = {user_id}
                ) {sort_dir} NULLS LAST, calls.call_created_at DESC"""
            elif sort_by.lower() == 'objection_count':
                # Computed from objection_instances table
                order_by_clause = f"""ORDER BY (
                    SELECT COUNT(*)
                    FROM objection_instances oi
                    WHERE oi.call_id = calls.id AND oi.user_id = {user_id}
                ) {sort_dir} NULLS LAST, calls.call_created_at DESC"""
            else:
                # It might be a dynamic column - check if it exists
                cursor.execute("SELECT id, data_type FROM dynamic_columns WHERE LOWER(column_name) = LOWER(?) AND user_id = ?", (sort_by, user_id))
                dynamic_col = cursor.fetchone()

                if dynamic_col:
                    col_id = dynamic_col[0]
                    data_type = dynamic_col[1]

                    # Special handling for source_type - sort by source_type + call_direction
                    if sort_by.lower() == 'source_type':
                        # Sort by combination of source_type and call_direction
                        # Format: "call-incoming" < "call-outgoing" < "instagram" < "telegram"
                        order_by_clause = f"""ORDER BY (
                            SELECT value FROM dynamic_column_values
                            WHERE call_id = calls.id AND column_id = {col_id}
                            LIMIT 1
                        ) COLLATE NOCASE {sort_dir},
                        calls.call_direction {sort_dir} NULLS LAST,
                        calls.call_created_at DESC"""
                    # For dynamic columns, we need to LEFT JOIN and sort by the value
                    # Use proper CAST based on data type for correct sorting
                    elif data_type == 'number':
                        # Cast to REAL for numeric sorting
                        order_by_clause = f"""ORDER BY (
                            SELECT CAST(value AS REAL) FROM dynamic_column_values
                            WHERE call_id = calls.id AND column_id = {col_id}
                            LIMIT 1
                        ) {sort_dir} NULLS LAST, calls.call_created_at DESC"""
                    elif data_type == 'date':
                        # Date values should be stored as YYYY-MM-DD, can sort as text
                        order_by_clause = f"""ORDER BY (
                            SELECT value FROM dynamic_column_values
                            WHERE call_id = calls.id AND column_id = {col_id}
                            LIMIT 1
                        ) {sort_dir} NULLS LAST, calls.call_created_at DESC"""
                    elif data_type == 'boolean':
                        # Boolean: map "Да" to 1, "Нет"/anything else to 0 for proper sorting
                        order_by_clause = f"""ORDER BY (
                            SELECT CASE WHEN value = 'Да' THEN 1 ELSE 0 END FROM dynamic_column_values
                            WHERE call_id = calls.id AND column_id = {col_id}
                            LIMIT 1
                        ) {sort_dir} NULLS LAST, calls.call_created_at DESC"""
                    else:
                        # Text, list - sort as text
                        order_by_clause = f"""ORDER BY (
                            SELECT value FROM dynamic_column_values
                            WHERE call_id = calls.id AND column_id = {col_id}
                            LIMIT 1
                        ) COLLATE NOCASE {sort_dir} NULLS LAST, calls.call_created_at DESC"""
                else:
                    # Unknown column, fall back to default
                    order_by_clause = "ORDER BY calls.call_created_at DESC, calls.created_at DESC"
        else:
            # Default: order by date
            order_by_clause = "ORDER BY calls.call_created_at DESC, calls.created_at DESC"

        # Build final query
        query = f"""
            SELECT calls.* {from_clause}
            {where_clause}
            {order_by_clause}
            LIMIT ? OFFSET ?
        """

        try:
            cursor.execute(query, params + [limit, offset])
        except Exception as e:
            print(f"❌ SQL Error in get_calls: {e}")
            print(f"   Query: {query}")
            print(f"   Params: {params + [limit, offset]}")
            print(f"   sort_by: {sort_by}, sort_order: {sort_order}")
            # Fall back to simple query without sorting
            fallback_query = f"""
                SELECT calls.* {from_clause}
                {where_clause}
                ORDER BY calls.call_created_at DESC
                LIMIT ? OFFSET ?
            """
            cursor.execute(fallback_query, params + [limit, offset])

        calls = cursor.fetchall()
        result = []
        dynamic_values_by_call = {}
        objection_stats_by_call = {}

        # OPTIMIZATION: Fix N+1 query problem
        # Fetch all dynamic values for all calls in ONE query instead of N queries
        if calls:
            call_ids = [dict(call)['id'] for call in calls]
            placeholders = ','.join(['?'] * len(call_ids))

            cursor.execute(f"""
                SELECT dcv.call_id, dc.column_name, dcv.value
                FROM dynamic_column_values dcv
                JOIN dynamic_columns dc ON dcv.column_id = dc.id
                WHERE dcv.call_id IN ({placeholders})
            """, call_ids)

            # Group dynamic values by call_id in memory
            all_dynamic_values = cursor.fetchall()
            dynamic_values_by_call = {}
            for row in all_dynamic_values:
                call_id, column_name, value = row
                if call_id not in dynamic_values_by_call:
                    dynamic_values_by_call[call_id] = {}
                dynamic_values_by_call[call_id][column_name] = value

            # Fetch objection stats for all calls in ONE query
            try:
                cursor.execute(f"""
                    SELECT
                        call_id,
                        COUNT(*) as total_objections,
                        ROUND(AVG(handling_score), 0) as avg_handling_score,
                        ROUND(AVG(CASE WHEN was_resolved = 1 THEN 100.0 ELSE 0 END), 0) as success_rate
                    FROM objection_instances
                    WHERE call_id IN ({placeholders}) AND user_id = ?
                    GROUP BY call_id
                """, call_ids + [user_id])

                for row in cursor.fetchall():
                    call_id, total_objections, avg_score, success_rate = row
                    objection_stats_by_call[call_id] = {
                        'total_objections': total_objections,
                        'avg_handling_score': int(avg_score) if avg_score else 0,
                        'success_rate': int(success_rate) if success_rate else 0
                    }
            except Exception as e:
                print(f"⚠️ Error fetching objection stats: {e}")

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

            # Get dynamic columns from pre-fetched data
            dynamic_columns = dynamic_values_by_call.get(call_dict['id'], {})

            # Add source_type as a dynamic column with direction for calls
            if call_dict.get('source_type'):
                source_type = call_dict['source_type']
                # For calls, append direction with pipe separator (call|incoming or call|outgoing)
                if source_type == 'call' and call_dict.get('call_direction'):
                    dynamic_columns['source_type'] = f"{source_type}|{call_dict['call_direction']}"
                else:
                    # For instagram/telegram, just use source_type
                    # But also append direction if available
                    if call_dict.get('call_direction'):
                        dynamic_columns['source_type'] = f"{source_type}|{call_dict['call_direction']}"
                    else:
                        dynamic_columns['source_type'] = source_type

            # Add objection stats if available
            obj_stats = objection_stats_by_call.get(call_dict['id'])
            if obj_stats:
                dynamic_columns['objection_count'] = str(obj_stats['total_objections'])
                dynamic_columns['objection_success_rate'] = str(obj_stats['success_rate'])

            # operator_name is already in call_dict from database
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
async def get_call(call_id: int, current_user: dict = Depends(get_current_user)):
    """Get single call with dynamic columns"""
    from datetime import datetime

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT * FROM calls WHERE id = ? AND user_id = ?", (call_id, user_id))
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
async def get_call_audio(
    call_id: int,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user)
):
    """
    Proxy audio from AmoCRM
    Downloads temporarily and deletes after 10 seconds of serving
    Only for phone calls, not Instagram chats
    """
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT audio_url, source_type FROM calls WHERE id = ? AND user_id = ?", (call_id, user_id))
        result = cursor.fetchone()

        if not result:
            print(f"❌ Call {call_id} not found")
            raise HTTPException(status_code=404, detail="Call not found")

        audio_url, source_type = result[0], result[1] if len(result) > 1 else 'call'

        # Instagram chats don't have audio
        if source_type == 'instagram':
            print(f"❌ Call {call_id} is Instagram chat (no audio)")
            raise HTTPException(status_code=404, detail="Instagram chats do not have audio")

        if not audio_url:
            print(f"❌ Call {call_id} has no audio URL")
            raise HTTPException(status_code=404, detail="Audio URL not found")

    # LOCAL FILE: serve from disk (absolute path or relative like uploads/recordings/...)
    import os
    if audio_url.startswith('/') or not audio_url.startswith('http'):
        # Resolve relative paths from project root
        if not audio_url.startswith('/'):
            audio_url = os.path.join(os.path.dirname(os.path.dirname(__file__)), audio_url)
        if not os.path.exists(audio_url):
            raise HTTPException(status_code=404, detail="Audio file not found on disk")

        ext = os.path.splitext(audio_url)[1].lower()
        mime_map = {
            '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
            '.ogg': 'audio/ogg', '.webm': 'audio/webm'
        }
        content_type = mime_map.get(ext, 'audio/mpeg')

        return FileResponse(
            audio_url,
            media_type=content_type,
            headers={
                "Accept-Ranges": "bytes",
                "Cache-Control": "no-cache",
                "Access-Control-Allow-Origin": "*",
            }
        )

    # REMOTE URL: AmoCRM - download and proxy
    print(f"🎵 Downloading audio for call {call_id} from: {audio_url[:50]}...")
    try:
        response = requests.get(audio_url, stream=True, timeout=30)
        if response.status_code != 200:
            print(f"❌ Failed to download audio: HTTP {response.status_code}")
            raise HTTPException(status_code=404, detail=f"Failed to download audio from AmoCRM (HTTP {response.status_code})")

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
        print(f"❌ Request error while downloading audio: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch audio: {str(e)}")
    except Exception as e:
        print(f"❌ Unexpected error in audio endpoint: {e}")
        raise HTTPException(status_code=500, detail=f"Unexpected error: {str(e)}")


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
# QUALITY ASSESSMENTS - REMOVED (Now using dynamic columns)
# ============================================================================
# Quality scores are now stored as dynamic columns (is_system=1)
# Use /api/calls endpoint with quality column filters instead


# ============================================================================
# DYNAMIC COLUMNS
# ============================================================================

@app.get("/api/columns", response_model=List[ColumnResponse])
async def get_columns(current_user: dict = Depends(get_current_user)):
    """Get all dynamic columns"""
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                dc.*,
                COUNT(dcv.id) as analyzed_calls
            FROM dynamic_columns dc
            LEFT JOIN dynamic_column_values dcv ON dc.id = dcv.column_id
            WHERE dc.user_id = ?
            GROUP BY dc.id
            ORDER BY dc.created_at DESC
        """, (user_id,))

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

            # For boolean and list columns, ALWAYS get actual unique values from DB
            # This is used for filtering and shows what values are actually stored
            actual_values = None
            if col_dict.get('data_type') in ['boolean', 'list']:
                cursor.execute("""
                    SELECT DISTINCT value
                    FROM dynamic_column_values
                    WHERE column_id = ? AND value IS NOT NULL AND value != ''
                    ORDER BY value
                """, (col_dict['id'],))
                actual_values = [row[0] for row in cursor.fetchall()]

                # If list_options is empty, use actual_values as fallback
                if not col_dict.get('list_options') and actual_values:
                    col_dict['list_options'] = actual_values

            column_response = ColumnResponse(
                **col_dict,
                analyzed_calls=analyzed_calls,
                actual_values=actual_values
            )

            result.append(column_response)

        # Add response_time as a virtual column
        cursor.execute("""
            SELECT COUNT(*) FROM calls
            WHERE response_time IS NOT NULL AND user_id = ?
            AND (is_conversational IS NULL OR is_conversational = 1)
        """, (user_id,))
        response_time_count = cursor.fetchone()[0]

        response_time_column = ColumnResponse(
            id=0,  # System column identifier
            column_name='response_time',
            title='Response Time',
            title_en='Response Time',
            title_ru='Время ответа',
            title_uz='Javob vaqti',
            description='Time taken by operator to answer the call (seconds)',
            data_type='number',
            number_format='plain',
            is_active=True,
            user_id=user_id,
            analyzed_calls=response_time_count,
            actual_values=None,
            list_options=None,
            icon='⏱️',
            color='#3498db',
            summary_en='Shows how quickly operators respond to incoming calls',
            summary_ru='Показывает, как быстро операторы отвечают на входящие звонки',
            summary_uz='Operatorlar kiruvchi qo\'ng\'iroqlarga qanchalik tez javob berishini ko\'rsatadi',
            is_system=True,
            created_at='2025-10-01T09:11:00'  # System column creation date
        )
        result.append(response_time_column)

        # Add objection_success_rate as virtual column (computed from objection_instances)
        # Only add if not already in result (could be added via migration)
        existing_column_names = [col.column_name for col in result]

        if 'objection_success_rate' not in existing_column_names:
            cursor.execute("""
                SELECT COUNT(DISTINCT call_id) FROM objection_instances
                WHERE user_id = ?
            """, (user_id,))
            objection_calls_count = cursor.fetchone()[0]

            objection_success_rate_column = ColumnResponse(
                id=0,  # System column identifier
                column_name='objection_success_rate',
                title='Success Rate',
                title_en='Success Rate',
                title_ru='Успешность',
                title_uz='Muvaffaqiyat %',
                description='Percentage of objections successfully resolved in this call',
                data_type='number',
                number_format='percentage',
                is_active=True,
                user_id=user_id,
                analyzed_calls=objection_calls_count,
                actual_values=None,
                list_options=None,
                icon='solar:check-circle-outline',
                color='#22c55e',
                summary_en='Objection handling success rate',
                summary_ru='Процент успешно обработанных возражений',
                summary_uz='Etirozlarni hal qilish muvaffaqiyati',
                is_system=True,
                created_at='2025-12-06T00:00:00'
            )
            result.append(objection_success_rate_column)

        # Sort columns: fixed order for system columns, then custom columns by created_at
        # Order: source_type → response_time → total_score → quality scores → objection_success_rate → custom
        fixed_order = [
            'source_type',
            'response_time',
            'total_score',
            'opening_score',
            'discovery_score',
            'presentation_score',
            'objection_score',
            'closing_score',
            'objection_success_rate'
        ]

        def sort_key(col):
            # Handle both dict and ColumnResponse objects
            column_name = col.get('column_name', '') if isinstance(col, dict) else getattr(col, 'column_name', '')
            created_at = col.get('created_at', '') if isinstance(col, dict) else getattr(col, 'created_at', '')

            try:
                # Fixed order columns come first
                return (0, fixed_order.index(column_name), '')
            except ValueError:
                # Custom columns: sort by created_at (oldest first)
                return (1, 999, created_at or '')

        result.sort(key=sort_key)

        return result


@app.post("/api/columns", response_model=ColumnResponse, status_code=201)
async def create_column(
    column: ColumnCreate,
    current_user: dict = Depends(get_current_user)
):
    """
    Create new dynamic column + sync with AmoCRM
    is_active = False (faqat test qilgandan keyin active)
    """
    import json
    from backend.amocrm_sync import get_amocrm_sync
    from backend.utils import generate_icon_for_column, generate_color_for_column, get_existing_icons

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
        elif column.data_type.value == 'boolean':
            # For boolean columns, use STANDARD format (ignore list_options)
            # Always use Да/Нет for consistency across system
            list_options_json = json.dumps(["Да", "Нет"])

        # Get Gemini client (centralized)
        client = get_gemini_client()

        # Prepare prompts for parallel execution
        summary_prompt = f"""Generate a very short 3-4 word summary for this data field.

Field Title: {column.title}
Field Description: {column.description}
Data Type: {column.data_type.value}

Return ONLY the 3-4 word summary, nothing else. Make it concise and descriptive.
Examples: "Customer satisfaction level", "Vehicle brand name", "Service completion date"
"""

        multilang_prompt = f"""Create 3 very short tooltip descriptions (3-5 words each) for this field:

Field Title: {column.title}
Field Purpose: {column.description[:200]}

Provide 3 translations on separate lines in this EXACT format:
EN: [3-5 word English description]
RU: [3-5 слова русское описание]
UZ: [3-5 so'zli o'zbekcha tavsif]

Keep each one concise and focused on what the field contains. Examples:
EN: Customer satisfaction level
RU: Уровень удовлетворенности
UZ: Qoniqish darajasi"""

        # Execute both AI calls in parallel
        async def generate_summary_async():
            try:
                loop = asyncio.get_running_loop()
                response = await loop.run_in_executor(
                    None,
                    lambda: client.models.generate_content(
                        model="gemini-2.5-flash",
                        contents=summary_prompt,
                        config=genai_types.GenerateContentConfig(temperature=0)
                    )
                )
                text = response.text if response.text else ""
                return text.strip()[:100] if text else column.title[:50]
            except Exception as e:
                print(f"⚠️  Failed to generate summary: {e}")
                return column.title[:50]

        async def generate_multilang_async():
            try:
                loop = asyncio.get_running_loop()
                response = await loop.run_in_executor(
                    None,
                    lambda: client.models.generate_content(
                        model="gemini-2.5-flash",
                        contents=multilang_prompt,
                        config=genai_types.GenerateContentConfig(temperature=0)
                    )
                )
                text = response.text if response.text else ""
                return text.strip() if text else None
            except Exception as e:
                print(f"⚠️  Failed to generate multilingual summaries: {e}")
                return None

        # Run both tasks in parallel
        summary, multilang_response = await asyncio.gather(
            generate_summary_async(),
            generate_multilang_async()
        )

        print(f"✨ Generated summary: '{summary}'")

        # NOTE: AmoCRM field NOT created automatically
        # User must enable sync via checkbox in UI
        # This makes sync optional and controlled by user
        amocrm_field_id = None

        # Parse multilingual summaries
        summary_en = column.title[:40]  # Default fallback
        summary_ru = column.title[:40]
        summary_uz = column.title[:40]

        if multilang_response:
            import re
            for line in multilang_response.split('\n'):
                line = line.strip()
                if line.startswith('EN:'):
                    summary_en = line[3:].strip()[:50]
                elif line.startswith('RU:'):
                    summary_ru = line[3:].strip()[:50]
                elif line.startswith('UZ:'):
                    summary_uz = line[3:].strip()[:50]

            print(f"✨ Generated multilingual summaries:")
            print(f"   EN: {summary_en}")
            print(f"   RU: {summary_ru}")
            print(f"   UZ: {summary_uz}")

        # Get existing icons for this user to ensure uniqueness
        user_id = current_user['id']
        existing_icons = get_existing_icons(user_id)
        print(f"📋 Existing icons for user: {', '.join(existing_icons) if existing_icons else 'none'}")

        # Generate icon and color
        icon = generate_icon_for_column(column.title, column.data_type.value, existing_icons)
        color = generate_color_for_column(column.title)
        print(f"✨ Generated unique icon: {icon}, color: {color}")

        # Insert to local database with amocrm_field_id, multilingual summaries, icon and color
        user_id = current_user['id']
        cursor.execute("""
            INSERT INTO dynamic_columns (
                column_name, title, description, summary, summary_en, summary_ru, summary_uz,
                data_type, list_options, number_format, is_active, amocrm_field_id, icon, color, user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        """, (
            column_name, column.title, column.description, summary,
            summary_en, summary_ru, summary_uz,
            column.data_type.value, list_options_json, column.number_format or 'plain', amocrm_field_id, icon, color, user_id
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
async def get_column(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Get specific column for current user"""
    import json
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                dc.*,
                COUNT(dcv.id) as analyzed_calls
            FROM dynamic_columns dc
            LEFT JOIN dynamic_column_values dcv ON dc.id = dcv.column_id
            WHERE dc.id = ? AND dc.user_id = ?
            GROUP BY dc.id
        """, (column_id, user_id))

        result = cursor.fetchone()

        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        col_dict = dict(result)
        analyzed_calls = col_dict.pop('analyzed_calls', 0)

        if col_dict.get('list_options'):
            col_dict['list_options'] = json.loads(col_dict['list_options'])

        return ColumnResponse(**col_dict, analyzed_calls=analyzed_calls)


@app.patch("/api/columns/{column_id}", response_model=ColumnResponse)
async def update_column(
    column_id: int,
    column_update: ColumnUpdate,
    current_user: dict = Depends(get_current_user)
):
    """
    Update column (title, description, icon, color)
    Only allows updating user's own columns
    """
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Check exists and belongs to user
        cursor.execute("SELECT id FROM dynamic_columns WHERE id = ? AND user_id = ?", (column_id, user_id))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Column not found")

        # Build UPDATE query dynamically based on provided fields
        update_fields = []
        update_values = []

        if column_update.title is not None:
            update_fields.append("title = ?")
            update_values.append(column_update.title)

        if column_update.description is not None:
            update_fields.append("description = ?")
            update_values.append(column_update.description)

        if column_update.icon is not None:
            update_fields.append("icon = ?")
            update_values.append(column_update.icon)

        if column_update.color is not None:
            update_fields.append("color = ?")
            update_values.append(column_update.color)

        if not update_fields:
            raise HTTPException(status_code=400, detail="No fields to update")

        # Add column_id and user_id to values
        update_values.extend([column_id, user_id])

        # Update
        query = f"UPDATE dynamic_columns SET {', '.join(update_fields)} WHERE id = ? AND user_id = ?"
        cursor.execute(query, update_values)

        conn.commit()

    return await get_column(column_id, current_user)


@app.delete("/api/columns/{column_id}", status_code=204)
async def delete_column(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Delete column + sync with AmoCRM (CASCADE delete values ham). Only allows deleting user's own columns"""
    from backend.amocrm_sync import get_amocrm_sync
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get amocrm_field_id before deletion and verify ownership
        cursor.execute("SELECT amocrm_field_id, title FROM dynamic_columns WHERE id = ? AND user_id = ?", (column_id, user_id))
        result = cursor.fetchone()

        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        amocrm_field_id = result[0]
        title = result[1]

        # Delete from AmoCRM first using user's token
        if amocrm_field_id:
            user_id = current_user['id']
            amocrm_sync = get_amocrm_sync(user_id=user_id)
            amocrm_sync.delete_custom_field(amocrm_field_id)

        # Delete from local database
        cursor.execute("DELETE FROM dynamic_columns WHERE id = ?", (column_id,))
        conn.commit()

        print(f"✅ Deleted column '{title}' (local_id={column_id}, amocrm_id={amocrm_field_id})")


@app.post("/api/columns/{column_id}/enable-amocrm-sync")
async def enable_amocrm_sync(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """
    Enable AmoCRM sync for a column
    Creates field in AmoCRM and saves field_id to database
    """
    from backend.amocrm_sync import get_amocrm_sync
    import json

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column and verify ownership
        cursor.execute("""
            SELECT id, column_name, title, data_type, list_options, amocrm_field_id
            FROM dynamic_columns
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        result = cursor.fetchone()
        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        col_dict = dict(result)

        # Check if already enabled and field exists in AmoCRM
        if col_dict['amocrm_field_id']:
            # Verify field still exists in AmoCRM
            amocrm_sync = get_amocrm_sync(user_id=user_id)
            existing_fields = amocrm_sync.get_custom_fields()
            field_exists = any(f['id'] == col_dict['amocrm_field_id'] for f in existing_fields)

            if field_exists:
                return {
                    "success": True,
                    "message": "AmoCRM sync already enabled",
                    "amocrm_field_id": col_dict['amocrm_field_id']
                }
            else:
                # Field was deleted from AmoCRM, reset to NULL and create new one
                print(f"⚠️  Field ID {col_dict['amocrm_field_id']} not found in AmoCRM, creating new field...")
                cursor.execute("""
                    UPDATE dynamic_columns
                    SET amocrm_field_id = NULL
                    WHERE id = ?
                """, (column_id,))
                conn.commit()

        # Parse list_options
        list_options = None
        if col_dict.get('list_options'):
            try:
                list_options = json.loads(col_dict['list_options'])
            except:
                pass

        # Create field in AmoCRM
        try:
            amocrm_sync = get_amocrm_sync(user_id=user_id)
            amocrm_field_id = amocrm_sync.create_custom_field(
                column_name=col_dict['column_name'],
                title=col_dict['title'],
                data_type=col_dict['data_type'],
                list_options=list_options
            )

            if not amocrm_field_id:
                raise HTTPException(
                    status_code=500,
                    detail="Failed to create field in AmoCRM"
                )

            # Save amocrm_field_id to database
            cursor.execute("""
                UPDATE dynamic_columns
                SET amocrm_field_id = ?
                WHERE id = ?
            """, (amocrm_field_id, column_id))

            conn.commit()

            print(f"✅ Enabled AmoCRM sync for column '{col_dict['title']}' (field_id={amocrm_field_id})")

            return {
                "success": True,
                "message": "AmoCRM sync enabled successfully",
                "amocrm_field_id": amocrm_field_id
            }

        except Exception as e:
            print(f"❌ Failed to enable AmoCRM sync: {e}")
            raise HTTPException(
                status_code=500,
                detail=f"Failed to enable AmoCRM sync: {str(e)}"
            )


@app.delete("/api/columns/{column_id}/disable-amocrm-sync", status_code=204)
async def disable_amocrm_sync(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """
    Disable AmoCRM sync for a column
    Deletes field from AmoCRM and sets field_id to NULL in database
    """
    from backend.amocrm_sync import get_amocrm_sync

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column and verify ownership
        cursor.execute("""
            SELECT id, title, amocrm_field_id
            FROM dynamic_columns
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        result = cursor.fetchone()
        if not result:
            raise HTTPException(status_code=404, detail="Column not found")

        col_dict = dict(result)
        amocrm_field_id = col_dict['amocrm_field_id']

        # Check if already disabled
        if not amocrm_field_id:
            return  # Already disabled, nothing to do

        # Delete field from AmoCRM
        try:
            amocrm_sync = get_amocrm_sync(user_id=user_id)
            amocrm_sync.delete_custom_field(amocrm_field_id)

            # Set amocrm_field_id to NULL
            cursor.execute("""
                UPDATE dynamic_columns
                SET amocrm_field_id = NULL
                WHERE id = ?
            """, (column_id,))

            conn.commit()

            print(f"✅ Disabled AmoCRM sync for column '{col_dict['title']}' (field_id={amocrm_field_id})")

        except Exception as e:
            print(f"❌ Failed to disable AmoCRM sync: {e}")
            raise HTTPException(
                status_code=500,
                detail=f"Failed to disable AmoCRM sync: {str(e)}"
            )


@app.post("/api/columns/{column_id}/regenerate-icon")
async def regenerate_icon(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """
    Generate new icon suggestions for column (excludes current icon)
    Returns 3 icon suggestions
    """
    from backend.utils import get_existing_icons, generate_icon_for_column
    import random

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column and verify ownership
        cursor.execute("""
            SELECT column_name, title, data_type, icon, description
            FROM dynamic_columns
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        column = cursor.fetchone()
        if not column:
            raise HTTPException(status_code=404, detail="Column not found")

        column_name = column[0]
        column_title = column[1]
        column_type = column[2]
        current_icon = column[3]
        description = column[4]

    # Get existing icons (including current one)
    existing_icons = get_existing_icons(user_id)

    # Generate 3 unique icon suggestions using AI (exclude current icon)
    suggestions = []
    excluded_icons = set(existing_icons)  # Start with all existing icons

    # Try to generate all 3 suggestions using AI
    try:
        from backend.utils import generate_icon_with_gemini
        import asyncio

        # Generate 3 icons in parallel using AI
        print(f"🎨 Generating 3 AI icon suggestions for '{column_title}' ({column_type})")
        print(f"   Description: {description[:100]}...")
        print(f"   Excluded icons: {', '.join(excluded_icons) if excluded_icons else 'none'}")

        async def generate_single_icon(variation: int):
            """Generate a single icon with variation"""
            # Different prompts for each variation to ensure diversity
            variation_prompts = [
                f"{description}\nFocus: Visual representation of the main purpose",
                f"{description}\nFocus: Symbolic meaning and business context",
                f"{description}\nFocus: User action or interaction perspective"
            ]

            prompt_variation = variation_prompts[variation] if variation < len(variation_prompts) else description

            return await generate_icon_with_gemini(
                f"{column_title}_v{variation}",  # Add variation to name for different hash
                column_type,
                prompt_variation,
                list(excluded_icons)
            )

        # Generate 3 icons in parallel
        ai_tasks = [generate_single_icon(i) for i in range(3)]
        ai_icons = await asyncio.gather(*ai_tasks, return_exceptions=True)

        # Process AI results
        for ai_icon in ai_icons:
            if isinstance(ai_icon, str) and ai_icon and ai_icon not in excluded_icons:
                suggestions.append(ai_icon)
                excluded_icons.add(ai_icon)
                print(f"   ✅ AI suggested: {ai_icon}")

    except Exception as e:
        print(f"⚠️  AI icon generation failed: {e}")

    # If AI didn't generate enough, use rule-based fallback
    if len(suggestions) < 3:
        print(f"⚠️  AI generated only {len(suggestions)} icons, using fallback...")
        attempts = 0
        max_attempts = 20

        while len(suggestions) < 3 and attempts < max_attempts:
            icon = generate_icon_for_column(
                f"{column_title}_{attempts}",  # Add variation to get different results
                column_type,
                list(excluded_icons)
            )

            if icon not in excluded_icons:
                suggestions.append(icon)
                excluded_icons.add(icon)
                print(f"   ✅ Fallback: {icon}")

            attempts += 1

    # Last resort: add generic icons if still not enough
    if len(suggestions) < 3:
        from backend.utils import GENERIC_ICONS
        for icon in GENERIC_ICONS:
            if len(suggestions) >= 3:
                break
            if icon not in excluded_icons:
                suggestions.append(icon)
                print(f"   ✅ Generic: {icon}")

    return {
        "suggestions": suggestions[:3],
        "current_icon": current_icon
    }


# ============================================================================
# TEST WORKFLOW
# ============================================================================

@app.post("/api/columns/improve-prompt")
async def improve_prompt(
    request: dict,
    current_user: dict = Depends(get_current_user)
):
    """
    Improve user's prompt using AI
    Request body: { "prompt": "...", "data_type": "..." }
    """
    prompt = request.get("prompt", "")
    data_type = request.get("data_type", "text")

    if not prompt:
        raise HTTPException(status_code=400, detail="Prompt is required")

    ai_service = get_ai_service()
    improved_prompt = ai_service.improve_prompt(prompt, data_type)

    return {
        "original": prompt,
        "improved": improved_prompt
    }


@app.post("/api/columns/{column_id}/test", response_model=TestResponse)
async def test_column(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """
    Test column on random calls
    Try up to 10 calls, return first 3 successful results
    """
    import json

    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column (verify belongs to user)
        cursor.execute("SELECT * FROM dynamic_columns WHERE id = ? AND user_id = ?", (column_id, user_id))
        column = cursor.fetchone()

        if not column:
            raise HTTPException(status_code=404, detail="Column not found")

        column_dict = dict(column)

        # Get 10 random calls with transcription for this user (only conversational)
        cursor.execute("""
            SELECT * FROM calls
            WHERE transcription IS NOT NULL AND transcription != '' AND user_id = ?
            AND (is_conversational IS NULL OR is_conversational = 1)
            ORDER BY RANDOM()
            LIMIT 10
        """, (user_id,))

        calls = cursor.fetchall()

        if len(calls) == 0:
            raise HTTPException(
                status_code=400,
                detail="No calls with transcriptions available for testing"
            )

    # Analyze with AI
    ai_service = get_ai_service()

    list_options = None
    if column_dict.get('list_options'):
        list_options = json.loads(column_dict['list_options'])

    # Test on first 3 calls - PARALLEL execution!
    async def test_single_call(call):
        """Test a single call asynchronously"""
        call_dict = dict(call)
        transcription = call_dict['transcription']
        preview = transcription[:150] + "..." if len(transcription) > 150 else transcription

        # Run in thread pool (extract_dynamic_field is blocking)
        loop = asyncio.get_running_loop()
        result = await loop.run_in_executor(
            None,
            ai_service.extract_dynamic_field,
            transcription,
            column_dict['description'],
            column_dict['data_type'],
            list_options
        )

        return TestCallResult(
            call_id=call_dict['id'],
            phone_number=call_dict.get('phone_number'),
            transcription_preview=preview,
            transcription=transcription,  # Full transcription for chat display
            extracted_value=result.get('value'),
            confidence=result.get('confidence', 0.0)
        )

    # Execute ALL 3 tests in PARALLEL
    test_tasks = [test_single_call(call) for call in calls[:3]]
    test_results = await asyncio.gather(*test_tasks)

    return TestResponse(test_calls=test_results)


# ============================================================================
# ANALYSIS
# ============================================================================

@app.post("/api/columns/{column_id}/analyze", response_model=AnalyzeResponse)
async def analyze_column(
    column_id: int,
    analyze_request: AnalyzeRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Start full analysis for time_range
    Make column active after submit
    """
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Get column (verify belongs to user)
        cursor.execute("SELECT * FROM dynamic_columns WHERE id = ? AND user_id = ?", (column_id, user_id))
        column = cursor.fetchone()

        if not column:
            raise HTTPException(status_code=404, detail="Column not found")

        # Activate column
        cursor.execute("""
            UPDATE dynamic_columns
            SET is_active = 1
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        # Get calls in time_range for this user (only conversational)
        query = "SELECT COUNT(*) FROM calls WHERE transcription IS NOT NULL AND user_id = ? AND (is_conversational IS NULL OR is_conversational = 1)"
        params = [user_id]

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

    # Start background analysis (async task)
    import asyncio
    asyncio.create_task(
        run_full_analysis(task_id, column_id, time_range)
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
# AI CHAT - DYNAMIC EXECUTION
# ============================================================================

@contextmanager
def timeout(seconds):
    """Timeout context manager for code execution"""
    def timeout_handler(signum, frame):
        raise TimeoutError(f"Execution exceeded {seconds} seconds")

    # Set the signal handler and alarm
    signal.signal(signal.SIGALRM, timeout_handler)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)


def sanitize_python_code(code: str) -> str:
    """
    Sanitize AI-generated Python code to ensure compatibility.
    1. Converts single-quoted strings to double-quoted strings to avoid
       issues with apostrophes (e.g., "month's" breaks in 'month\'s')
    2. Fixes DataFrame boolean checks (if not df: → if df.empty:)

    Uses Python tokenizer for accurate string detection.
    """
    import tokenize
    import io
    import token as token_module
    import re

    try:
        # Tokenize the code
        tokens = list(tokenize.generate_tokens(io.StringIO(code).readline))
        modified_tokens = []

        for tok in tokens:
            if tok.type == token_module.STRING:
                # This is a string token
                string_value = tok.string

                # Extract prefix and actual string
                # Valid prefixes: r, u, b, f and combinations like rb, br, rf, fr
                prefix = ''
                actual_string = string_value
                temp_string = string_value

                # Remove all valid prefix characters
                while temp_string and temp_string[0] in ('r', 'R', 'f', 'F', 'b', 'B', 'u', 'U'):
                    prefix += temp_string[0]
                    temp_string = temp_string[1:]

                actual_string = temp_string

                # Check if it's a single-quoted string (not triple-quoted)
                if (actual_string.startswith("'") and actual_string.endswith("'") and
                    not actual_string.startswith("'''") and len(actual_string) >= 2):
                    # Convert to double quotes
                    # Get content between quotes
                    content = actual_string[1:-1]
                    # Escape double quotes in content
                    content = content.replace('"', '\\"')
                    # Remove escape from single quotes (they don't need escaping in double quotes)
                    content = content.replace("\\'", "'")
                    # Build new string with double quotes
                    new_string = f'{prefix}"{content}"'
                    # Create new token with modified string
                    modified_tokens.append((tok.type, new_string, tok.start, tok.end, tok.line))
                else:
                    modified_tokens.append(tok)
            else:
                modified_tokens.append(tok)

        # Use untokenize to reconstruct code with proper spacing
        sanitized_bytes = tokenize.untokenize(modified_tokens)

        # untokenize returns bytes, need to decode to string for regex
        if isinstance(sanitized_bytes, bytes):
            sanitized = sanitized_bytes.decode('utf-8')
        else:
            sanitized = sanitized_bytes

        print(f"🔍 DEBUG: Code after tokenization (before DataFrame fixes):")
        print(f"🔍 FULL CODE:")
        print(sanitized)
        print(f"🔍 Length: {len(sanitized)} chars")

        # Check if the problematic pattern exists
        import re as re_check
        pattern1_match = re_check.search(r'if\s+not\s+\w+\s+or\s+not\s+\w+\[0\]', sanitized)
        pattern2_match = re_check.search(r'if\s+not\s+\w+:', sanitized)

        if pattern1_match:
            print(f"🔍 FOUND pattern 1: '{pattern1_match.group()}'")
        if pattern2_match:
            print(f"🔍 FOUND pattern 2: '{pattern2_match.group()}'")

        # Fix DataFrame boolean check patterns
        # Be aggressive: in AI-generated data analysis functions, most variables are DataFrames
        # Pattern matches any identifier (variable name)
        var_pattern = r'([a-zA-Z_]\w*)'

        # First, handle the specific pattern: if not VAR or not VAR[0]:
        # Replace with: if VAR.empty:
        before_len = len(sanitized)
        sanitized = re.sub(
            rf'if\s+not\s+{var_pattern}\s+or\s+not\s+\1\[0\]\s*:',
            r'if \1.empty:',
            sanitized
        )
        if len(sanitized) != before_len:
            print(f"🔧 Pattern 'if not VAR or not VAR[0]:' matched!")

        # Pattern 1: if not <var>: → if <var>.empty:
        before_len = len(sanitized)
        sanitized = re.sub(
            rf'if\s+not\s+{var_pattern}\s*:',
            r'if \1.empty:',
            sanitized
        )
        if len(sanitized) != before_len:
            print(f"🔧 Pattern 'if not VAR:' matched!")

        # Pattern 2: if not <var> or → if <var>.empty or
        before_len = len(sanitized)
        sanitized = re.sub(
            rf'if\s+not\s+{var_pattern}\s+or\b',
            r'if \1.empty or',
            sanitized
        )
        if len(sanitized) != before_len:
            print(f"🔧 Pattern 'if not VAR or' matched!")

        # Pattern 3: if not <var> and → if <var>.empty and
        before_len = len(sanitized)
        sanitized = re.sub(
            rf'if\s+not\s+{var_pattern}\s+and\b',
            r'if \1.empty and',
            sanitized
        )
        if len(sanitized) != before_len:
            print(f"🔧 Pattern 'if not VAR and' matched!")

        # Pattern 4: Remove any remaining "or not VAR[0]" checks
        before_len = len(sanitized)
        sanitized = re.sub(
            rf'\s+or\s+not\s+{var_pattern}\[0\]',
            r'',
            sanitized
        )
        if len(sanitized) != before_len:
            print(f"🔧 Pattern 'or not VAR[0]' matched!")

        print(f"🔍 DEBUG: Code after DataFrame fixes:")
        print(sanitized)
        print(f"🧹 Sanitized Python code ({len(code)} → {len(sanitized)} chars)")
        return sanitized

    except Exception as e:
        # If tokenization fails, return original code
        print(f"⚠️  Sanitization failed: {e}, using original code")
        return code


def compile_dynamic_function(function_text: str):
    """
    Compile AI-generated Python code into executable function
    """
    namespace = {
        'pd': pd,
        'np': np,
        'datetime': datetime,
        'timedelta': timedelta
    }

    try:
        # Sanitize code before compilation to avoid quote issues
        sanitized_code = sanitize_python_code(function_text)

        code = compile(sanitized_code, '<ai_generated>', 'exec')
        exec(code, namespace)

        # Find the function in namespace
        function_name = [name for name, obj in namespace.items()
                        if callable(obj) and not name.startswith('_')
                        and name not in ['pd', 'np', 'datetime', 'timedelta']][0]
        function_obj = namespace[function_name]
        function_obj.__module__ = "ai_function"

        return function_obj
    except Exception as e:
        print(f"❌ Code compilation failed: {e}")
        print(f"📝 Original code:\n{function_text[:500]}...")
        print(f"🧹 Sanitized code:\n{sanitized_code[:500]}...")
        raise ValueError(f"Failed to compile AI code: {str(e)}")


def execute_dynamic_function(function_obj, dataframes: dict, timeout_seconds=10):
    """
    Execute compiled function with provided dataframes.
    Flexibly matches parameter names with dataset names.
    """
    params = inspect.signature(function_obj).parameters
    args = []

    for param in params:
        # Try exact match first
        if param in dataframes:
            args.append(dataframes[param])
        else:
            # Try flexible matching (e.g., "calls_data" matches "calls", "call_quality_scores_data" matches "call_quality_scores")
            found = False

            # Try removing "_data" suffix
            if param.endswith('_data'):
                base_name = param[:-5]  # Remove "_data"
                if base_name in dataframes:
                    args.append(dataframes[base_name])
                    found = True

            # Try adding "_data" suffix
            if not found:
                data_name = f"{param}_data"
                if data_name in dataframes:
                    args.append(dataframes[data_name])
                    found = True

            # If still not found, check if there's only one dataset and use it
            if not found:
                if len(dataframes) == 1:
                    args.append(list(dataframes.values())[0])
                    print(f"⚠️  Parameter '{param}' not found, using only available dataset: {list(dataframes.keys())[0]}")
                    found = True

            if not found:
                print(f"❌ Available datasets: {list(dataframes.keys())}")
                print(f"❌ Function parameters: {list(params.keys())}")
                raise ValueError(f"Dataset not found for parameter: {param}")

    try:
        with timeout(timeout_seconds):
            result = function_obj(*args)

        # Convert numpy/pandas types to JSON-serializable Python types
        def convert_to_python_types(obj):
            """Recursively convert numpy/pandas types to Python native types"""
            if isinstance(obj, dict):
                return {k: convert_to_python_types(v) for k, v in obj.items()}
            elif isinstance(obj, (list, tuple)):
                return [convert_to_python_types(item) for item in obj]
            elif hasattr(obj, 'item'):  # numpy types (int64, float64, etc.)
                return obj.item()
            elif pd.isna(obj):  # pandas NaN/NaT
                return None
            else:
                return obj

        result = convert_to_python_types(result)
        return result

    except TimeoutError as e:
        raise TimeoutError(f"Code execution timeout: {str(e)}")
    except Exception as e:
        raise RuntimeError(f"Code execution error: {str(e)}")


def fetch_dataframes_for_chat(user_id: int, data_requirements: dict) -> dict:
    """
    Fetch data as pandas DataFrames based on AI's requirements

    data_requirements format:
    {
        "calls": {"filters": {"time_range": "1week", "operator_id": 123}, "columns": ["*"]},
        "column_values": {"filters": {"column_name": "total_score"}, "columns": ["*"]}
    }
    """
    dataframes = {}

    with get_db() as conn:
        # Fetch calls DataFrame
        if "calls" in data_requirements:
            req = data_requirements["calls"]
            filters = req.get("filters", {})

            query = "SELECT * FROM calls WHERE user_id = ? AND (is_conversational IS NULL OR is_conversational = 1)"
            params = [user_id]

            # Add filters
            if "time_range" in filters:
                days_map = {"today": 1, "this_week": 7, "this_month": 30}
                days = days_map.get(filters["time_range"], 7)
                query += f" AND created_at >= datetime('now', '-{days} days')"

            if "operator_id" in filters:
                query += " AND responsible_user_id = ?"
                params.append(filters["operator_id"])

            dataframes["calls"] = pd.read_sql_query(query, conn, params=params)

        # Fetch dynamic_column_values DataFrame
        if "column_values" in data_requirements:
            req = data_requirements["column_values"]
            filters = req.get("filters", {})

            query = """
                SELECT cv.*, c.created_at, c.responsible_user_id, c.operator_name,
                       dc.column_name, dc.title, dc.data_type
                FROM dynamic_column_values cv
                JOIN calls c ON cv.call_id = c.id
                JOIN dynamic_columns dc ON cv.column_id = dc.id
                WHERE c.user_id = ? AND (c.is_conversational IS NULL OR c.is_conversational = 1)
            """
            params = [user_id]

            if "column_name" in filters:
                query += " AND dc.column_name = ?"
                params.append(filters["column_name"])

            if "time_range" in filters:
                days_map = {"today": 1, "this_week": 7, "this_month": 30}
                days = days_map.get(filters["time_range"], 7)
                query += f" AND c.created_at >= datetime('now', '-{days} days')"

            dataframes["column_values"] = pd.read_sql_query(query, conn, params=params)

        # Fetch columns metadata
        if "columns_meta" in data_requirements:
            query = "SELECT * FROM dynamic_columns WHERE user_id = ? AND is_active = 1"
            dataframes["columns_meta"] = pd.read_sql_query(query, conn, params=[user_id])

        # Fetch operators list (only conversational calls)
        if "operators" in data_requirements:
            query = """
                SELECT MIN(responsible_user_id) as operator_id,
                       COALESCE(operator_name, 'Operator ' || responsible_user_id) as operator_name,
                       COUNT(*) as total_calls
                FROM calls
                WHERE user_id = ? AND responsible_user_id IS NOT NULL
                AND (is_conversational IS NULL OR is_conversational = 1)
                GROUP BY COALESCE(operator_name, 'Operator ' || responsible_user_id)
            """
            dataframes["operators"] = pd.read_sql_query(query, conn, params=[user_id])

    return dataframes


# ============================================================================
# AI CHAT
# ============================================================================

async def generate_dynamic_code_with_ai(
    question: str,
    operators: List[dict],
    columns: List[dict]
) -> dict:
    """
    Use Gemini AI to generate data requirements AND Python analysis code
    Returns: {"data_requirements": {...}, "code": "...", "use_code": bool}
    """
    import json

    client = get_gemini_client()

    # Build context
    operators_context = "\n".join([f"- ID: {op['id']}, Name: '{op['name']}'" for op in operators])
    columns_context = "\n".join([
        f"- {col['column_name']} ({col['data_type']}): EN='{col.get('title_en', '')}', RU='{col.get('title_ru', '')}', UZ='{col.get('title_uz', '')}'"
        for col in columns
    ])

    prompt = f"""You are an AI code generator for data analysis. Generate Python code to answer the user's question.

USER QUESTION: "{question}"

AVAILABLE OPERATORS:
{operators_context}

AVAILABLE COLUMNS:
{columns_context}

AVAILABLE DATAFRAMES:
1. **calls** - All call records
   Columns: id, created_at, transcription, phone_number, responsible_user_id, operator_name, source_type, call_direction, response_time, etc.

2. **column_values** - Dynamic column values joined with calls
   Columns: call_id, column_id, value, confidence, created_at, responsible_user_id, operator_name, column_name, title, data_type

3. **columns_meta** - Metadata about available columns
   Columns: id, column_name, title, title_en, title_ru, title_uz, description, data_type, list_options, is_active

4. **operators** - Operators summary
   Columns: operator_id, operator_name, total_calls

YOUR TASK:
1. Decide if this question needs custom Python code analysis (complex calculations, correlations, trends, etc.)
   - Simple questions like "How many calls?" → use_code: false
   - Complex questions like "Correlation between X and Y" → use_code: true

2. If use_code=true, generate:
   a) **data_requirements**: Which dataframes to fetch
   b) **Python function** that takes those dataframes and returns a result

RETURN JSON:
{{
  "use_code": true/false,
  "data_requirements": {{
    "calls": {{"filters": {{"time_range": "this_week"}}, "columns": ["*"]}},
    "column_values": {{"filters": {{"column_name": "total_score"}}, "columns": ["*"]}}
  }},
  "code": "def analyze_data(calls, column_values):\\n    # Your analysis code\\n    result = ...\\n    return result"
}}

IMPORTANT:
- Function name must be "analyze_data"
- Return a dict/list/number that can be JSON serialized
- Use pandas (pd) and numpy (np) operations
- Keep code simple and efficient
- ONLY return JSON, no markdown

Example code:
```python
def analyze_data(calls, column_values):
    # Filter for specific operator
    operator_calls = calls[calls['operator_name'] == 'Zahro']

    # Calculate average
    avg_score = column_values[column_values['column_name'] == 'total_score']['value'].astype(float).mean()

    return {{
        "total_calls": len(operator_calls),
        "average_score": round(avg_score, 2)
    }}
```
"""

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=2000
            )
        )

        response_text = response.text if response.text else ""
        if not response_text:
            print("❌ Gemini extract operator returned empty")
            return None

        response_text = response_text.strip()

        # Remove markdown if present
        if response_text.startswith("```"):
            response_text = response_text.split("```")[1]
            if response_text.startswith("json"):
                response_text = response_text[4:]
            response_text = response_text.strip()

        result = json.loads(response_text)
        return result

    except Exception as e:
        print(f"❌ AI code generation error: {e}")
        return {"use_code": False, "error": str(e)}


def get_database_schema(user_id: int) -> dict:
    """
    Dynamically discover complete database schema from sqlite_master.
    Returns structure with tables, columns, types, and sample data.
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Get all tables
        cursor.execute("""
            SELECT name, sql
            FROM sqlite_master
            WHERE type='table' AND name NOT LIKE 'sqlite_%'
        """)
        tables_info = cursor.fetchall()

        schema = {}

        for table_name, create_sql in tables_info:
            # Get column info
            cursor.execute(f"PRAGMA table_info({table_name})")
            columns_info = cursor.fetchall()

            columns = []
            for col_id, col_name, col_type, not_null, default_val, pk in columns_info:
                columns.append({
                    "name": col_name,
                    "type": col_type,
                    "nullable": not not_null,
                    "primary_key": bool(pk)
                })

            # Get sample data (3 rows) with user filter if user_id column exists
            col_names = [col["name"] for col in columns]
            has_user_id = "user_id" in col_names

            if has_user_id:
                cursor.execute(f"SELECT * FROM {table_name} WHERE user_id = ? LIMIT 3", (user_id,))
            else:
                cursor.execute(f"SELECT * FROM {table_name} LIMIT 3")

            sample_rows = cursor.fetchall()
            sample_data = [dict(zip(col_names, row)) for row in sample_rows]

            # Get row count
            if has_user_id:
                cursor.execute(f"SELECT COUNT(*) FROM {table_name} WHERE user_id = ?", (user_id,))
            else:
                cursor.execute(f"SELECT COUNT(*) FROM {table_name}")

            row_count = cursor.fetchone()[0]

            schema[table_name] = {
                "columns": columns,
                "sample_data": sample_data,
                "row_count": row_count,
                "has_user_filter": has_user_id,
                "create_sql": create_sql
            }

        return schema


async def generate_fully_dynamic_code(
    question: str,
    user_id: int
) -> dict:
    """
    FULLY DYNAMIC AI code generation:
    1. AI discovers database schema
    2. AI generates custom SQL queries
    3. AI generates analysis code

    NO HARDCODED TABLE/COLUMN NAMES - AI decides everything.
    """
    import json

    client = get_gemini_client()

    # Step 1: Discover database schema dynamically
    print("🔍 Discovering database schema...")
    schema = get_database_schema(user_id)

    # Fully dynamic schema description
    schema_description = f"""DATABASE SCHEMA (USER_ID: {user_id}):

"""

    # Dynamically build schema for all tables
    for table_name, table_info in schema.items():
        schema_description += f"TABLE: {table_name} ({table_info['row_count']} rows)\n"

        # Add relationship hints
        if table_name == 'calls':
            schema_description += "📞 CALLS TABLE: Phone calls data\n"
            schema_description += "  - call_created_at: Unix timestamp of when call was made\n"
            schema_description += "  - operator_name: Who made the call\n"
        elif table_name == 'instagram_chats':
            schema_description += "📱 INSTAGRAM CHATS TABLE: Instagram messages\n"
            schema_description += "  - last_message_at: Unix timestamp of last message\n"
            schema_description += "  - Use this for 'чаты в Instagram' or 'Instagram chats' questions\n"
        elif table_name == 'call_quality_scores':
            schema_description += "⚠️ CRITICAL: This table is EMPTY (0 rows)! DO NOT USE IT!\n"
            schema_description += "⚠️ Quality scores are in dynamic_column_values table instead!\n"
        elif table_name == 'call_quality':
            schema_description += "NOTE: Not all calls have quality data. Use LEFT JOIN.\n"
        elif table_name == 'dynamic_column_values':
            schema_description += "✅ IMPORTANT: Quality scores, products, custom fields are HERE!\n"
            schema_description += "  - Quality scores: opening_score, closing_score, total_score, discovery_score, presentation_score, objection_score\n"
            schema_description += "  - Products: XANAVI_НАЗВАНИЕ_ПРОДУКТА\n"
            schema_description += "  - Delivery: XANAVI_ДОСТАВКА\n"
            schema_description += "  - Source: source_type\n"
            schema_description += "✅ To get data: JOIN calls → dynamic_column_values (on call_id) → dynamic_columns (on column_id)\n"
            schema_description += "✅ Filter by: dynamic_columns.column_name = 'opening_score' etc. AND dynamic_columns.user_id = {user_id}\n"
        elif table_name == 'dynamic_columns':
            schema_description += "Column definitions for dynamic_column_values\n"

        schema_description += "Columns:\n"

        for col in table_info['columns']:
            col_desc = f"  - {col['name']} ({col['type']})"
            if col['primary_key']:
                col_desc += " [PK]"
            if col['name'] == 'user_id':
                col_desc += f" [FILTER: = {user_id}]"
            if col['name'] == 'call_created_at':
                col_desc += " [Unix timestamp]"
            if col['name'] == 'operator_name':
                col_desc += " [Use LIKE for fuzzy match]"
            if '_id' in col['name'] and not col['primary_key']:
                col_desc += " [Foreign key]"
            schema_description += col_desc + "\n"

        # Add sample data if available
        if table_info['sample_data'] and len(table_info['sample_data']) > 0:
            schema_description += f"Sample: {json.dumps(table_info['sample_data'][0], ensure_ascii=False, default=str)}\n"

        schema_description += "\n"

    # Comprehensive prompt with full database understanding
    prompt = f"""{schema_description}

QUESTION: "{question}"

=== DATABASE GUIDE ===

📞 CALLS (звонки):
- Table: calls
- Date field: call_created_at (Unix timestamp)
- IMPORTANT: Always filter by (is_conversational IS NULL OR is_conversational = 1) to exclude non-conversational chats
- Example: SELECT * FROM calls WHERE user_id = {user_id} AND (is_conversational IS NULL OR is_conversational = 1) AND call_created_at >= 1731628800

📱 INSTAGRAM CHATS (чаты в Instagram):
- Table: instagram_chats
- Date field: last_message_at (Unix timestamp) - when last message was sent
- Example: SELECT * FROM instagram_chats WHERE user_id = {user_id} AND last_message_at >= 1731628800

📊 QUALITY SCORES (баллы качества: opening_score, closing_score, total_score, etc.):
⚠️ CRITICAL: Quality scores are in dynamic_column_values, NOT in call_quality_scores (that table is EMPTY)!
- Tables: calls → dynamic_column_values → dynamic_columns
- Available scores: total_score, opening_score, discovery_score, presentation_score, objection_score, closing_score
- Example SQL:
  SELECT c.id, c.operator_name,
    dcv_opening.value as opening_score,
    dcv_closing.value as closing_score,
    dcv_total.value as total_score
  FROM calls c
  LEFT JOIN dynamic_column_values dcv_opening ON c.id = dcv_opening.call_id
  LEFT JOIN dynamic_columns dc_opening ON dcv_opening.column_id = dc_opening.id AND dc_opening.column_name = 'opening_score' AND dc_opening.user_id = {user_id}
  LEFT JOIN dynamic_column_values dcv_closing ON c.id = dcv_closing.call_id
  LEFT JOIN dynamic_columns dc_closing ON dcv_closing.column_id = dc_closing.id AND dc_closing.column_name = 'closing_score' AND dc_closing.user_id = {user_id}
  LEFT JOIN dynamic_column_values dcv_total ON c.id = dcv_total.call_id
  LEFT JOIN dynamic_columns dc_total ON dcv_total.column_id = dc_total.id AND dc_total.column_name = 'total_score' AND dc_total.user_id = {user_id}
  WHERE c.user_id = {user_id} AND (c.is_conversational IS NULL OR c.is_conversational = 1)

📦 CUSTOM FIELDS (продукты, доставка и т.д.):
- Table: dynamic_column_values joined with dynamic_columns
- Available: source_type, XANAVI_ДОСТАВКА, XANAVI_НАЗВАНИЕ_ПРОДУКТА
- Same join pattern as quality scores

⏰ TIME/DATE QUERIES:
- All dates are Unix timestamps (seconds since 1970)
- "Today" = last 24 hours from now
- Use Python datetime in analysis code: datetime.fromtimestamp(unix_time)

=== RULES ===
1. ALWAYS filter by user_id = {user_id} in SQL
2. ALWAYS add "(is_conversational IS NULL OR is_conversational = 1)" filter when querying calls table - this excludes non-conversational Instagram chats
3. Return valid JSON ONLY (no markdown, no explanations)
4. SQL query "name" MUST MATCH Python function parameter name
5. If question mentions "Instagram" or "чаты", query instagram_chats table
6. If question mentions "звонки" or "calls", query calls table
7. For quality/scores, use dynamic_column_values (NOT call_quality_scores)
8. ⚠️ CRITICAL: NO placeholders in SQL! Use actual Unix timestamp numbers or CAST/STRFTIME
   - WRONG: "WHERE call_created_at >= {{start_timestamp}}"
   - RIGHT Option 1: Use STRFTIME - "WHERE call_created_at >= CAST(STRFTIME('%s', 'now', '-30 days') AS INTEGER)"
   - RIGHT Option 2: Use actual number - "WHERE call_created_at >= 1731628800"
   - For "this month", "last week", etc., use SQLite date functions with STRFTIME
   - DO NOT generate SQL with curly braces {{}}
9. ⚠️ CRITICAL: DataFrame Boolean Checks - ABSOLUTELY FORBIDDEN PATTERNS!
   - ❌ NEVER WRITE: "if not instagram_chats_data:"
   - ❌ NEVER WRITE: "if not calls_data:"
   - ❌ NEVER WRITE: "if not data or not data[0]:"
   - ❌ NEVER WRITE: "if not <any_data_variable>:"
   - ✅ ALWAYS WRITE: "df = pd.DataFrame(data); if df.empty:"
   - REASON: Python raises "ValueError: truth value is ambiguous" when checking DataFrames with 'if not'
   - This is the MOST COMMON error - check your code BEFORE returning it!
   - Example FORBIDDEN: "if not instagram_chats_data or not instagram_chats_data[0]: return ..."
   - Example CORRECT: "df = pd.DataFrame(instagram_chats_data); if df.empty: return ..."

RETURN THIS JSON FORMAT:
{{
  "approach": "dynamic_code",
  "sql_queries": [
    {{
      "name": "calls_data",
      "sql": "SELECT id, operator_name, call_created_at FROM calls WHERE user_id = {user_id} AND (is_conversational IS NULL OR is_conversational = 1)",
      "description": "Fetch calls (only conversational)"
    }}
  ],
  "code": "def analyze(calls_data):\\n    import pandas as pd\\n    from datetime import datetime, timedelta\\n    df = pd.DataFrame(calls_data)\\n    if df.empty: return {{\"\"result\"\": \"\"No data\"\", \"\"details\"\": {{}}}}\\n    # analysis here\\n    return {{\"\"result\"\": \"\"answer\"\", \"\"details\"\": {{}}}}"
}}
"""

    try:
        print(f"🤖 AI analyzing question with full schema discovery...")
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=8000,  # Increased to handle complex questions
                thinking_config={"thinking_budget": 2048}  # Limit thinking tokens to save more for output
            )
        )

        # Handle case when Gemini returns None
        response_text = response.text if response.text else ""
        if not response_text:
            print("❌ Gemini returned empty response")
            print(f"Response object: {response}")
            print(f"Candidates: {getattr(response, 'candidates', 'N/A')}")
            print(f"Prompt feedback: {getattr(response, 'prompt_feedback', 'N/A')}")
            raise ValueError("Gemini API returned empty response. This may be due to: API rate limits, prompt being too long/complex, content safety filters, or model availability issues.")

        response_text = response_text.strip()
        if response_text.startswith("```"):
            response_text = response_text.split("```")[1]
            if response_text.startswith("json"):
                response_text = response_text[4:]
            response_text = response_text.strip()

        # Fix: AI generates Python code with \' which breaks JSON parsing
        # Replace \' with ' (Python doesn't need escaped quotes in JSON strings)
        response_text = response_text.replace("\\'", "'")

        # Try to parse JSON with better error handling
        try:
            result = json.loads(response_text)
        except json.JSONDecodeError as json_err:
            print(f"⚠️  JSON parse error: {json_err}")
            print(f"📄 Problematic JSON (first 500 chars):\n{response_text[:500]}")

            # Try to fix common issues
            # 1. Replace unescaped newlines in string values (but not in code blocks)
            import re

            # More aggressive fix: ask AI to regenerate with stricter format
            print("🔄 Retrying with stricter JSON format instruction...")
            retry_prompt = f"""{prompt}

CRITICAL: The response MUST be valid JSON. Previous attempt failed with: {str(json_err)}

Ensure:
1. All strings use DOUBLE quotes only
2. NO literal newlines inside string values - use \\n instead
3. Escape all special characters properly
4. Return ONLY the JSON object, no markdown, no explanations

Generate again:
"""
            retry_response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=retry_prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.0,  # More deterministic
                    max_output_tokens=8000,  # Increased to handle complex questions
                    thinking_config={"thinking_budget": 2048}  # Limit thinking tokens
                )
            )

            retry_text = retry_response.text if retry_response.text else ""
            if not retry_text:
                print("❌ Gemini retry also returned empty response")
                print(f"Retry Response: {retry_response}")
                print(f"Retry Candidates: {getattr(retry_response, 'candidates', 'N/A')}")
                raise ValueError("Gemini retry failed - empty response. API may be rate limited or unavailable.")

            retry_text = retry_text.strip()
            if retry_text.startswith("```"):
                retry_text = retry_text.split("```")[1]
                if retry_text.startswith("json"):
                    retry_text = retry_text[4:]
                retry_text = retry_text.strip()

            retry_text = retry_text.replace("\\'", "'")
            result = json.loads(retry_text)  # This will raise if still fails
            print("✅ Retry successful!")
        print(f"✅ AI decided approach: {result.get('approach')}")

        # DEBUG: Print generated SQL and code
        if result.get('sql_queries'):
            print(f"📋 Generated {len(result['sql_queries'])} SQL queries")
            for q in result['sql_queries']:
                print(f"   - {q.get('name')}: {q.get('sql', '')[:100]}...")
        if result.get('code'):
            print(f"🐍 Generated Python code ({len(result['code'])} chars)")
            print(f"   First 200 chars: {result['code'][:200]}")

        return result

    except Exception as e:
        print(f"❌ AI code generation error: {e}")
        print(f"❌ Response text was: {response_text if 'response_text' in locals() else 'N/A'}")
        import traceback
        traceback.print_exc()
        # Return error - don't fallback to simple_query (doesn't exist anymore)
        raise ValueError(f"AI code generation failed: {str(e)}")


def execute_dynamic_sql_queries(sql_queries: List[dict], user_id: int) -> dict:
    """
    Execute AI-generated SQL queries and return DataFrames.
    """
    dataframes = {}

    with get_db() as conn:
        for query_info in sql_queries:
            name = query_info["name"]
            sql = query_info["sql"]

            print(f"📊 Executing SQL query '{name}': {sql[:100]}...")

            try:
                # Execute SQL and convert to DataFrame
                df = pd.read_sql_query(sql, conn)
                dataframes[name] = df
                print(f"✅ Fetched {len(df)} rows for '{name}'")
            except Exception as e:
                print(f"❌ SQL query '{name}' failed: {e}")
                # Return empty DataFrame
                dataframes[name] = pd.DataFrame()

    return dataframes


async def extract_filters_for_url(question: str, user_id: int) -> ChatFilters:
    """
    Extract URL-compatible filters from user question.
    Determines if question can be mapped to dashboard URL parameters.

    Returns ChatFilters with is_filterable=True if question is:
    - Time-specific (this week, today, Nov 1 to Nov 10)
    - Operator-specific (Zebo operator)
    - Single-column specific (total score)

    Returns is_filterable=False if question is:
    - Aggregation (which week had most calls?)
    - Comparison (compare Nov 1 vs Nov 10)
    - Ranking (top 3 operators)
    - Trend analysis (weekly trend)
    """
    import json

    client = get_gemini_client()

    # Get operators for context
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT DISTINCT operator_name
            FROM calls
            WHERE user_id = ? AND operator_name IS NOT NULL
            LIMIT 20
        """, (user_id,))
        operators = [row[0] for row in cursor.fetchall()]

    operators_list = ", ".join(operators[:10])

    prompt = f"""Analyze this question and extract URL filters.

QUESTION: "{question}"

AVAILABLE OPERATORS: {operators_list}

TASK: Determine if this question can be filtered on a dashboard with URL parameters.

FILTERABLE questions (return is_filterable=true):
- Time-specific: "this week", "today", "last month", "Nov 1 to Nov 10"
- Operator-specific: "Zebo operator", "Zahro stats"
- Single column: "total score", "product names"
- Combined: "Zebo's calls this week"

NON-FILTERABLE questions (return is_filterable=false):
- Aggregations: "which week had most calls?", "how many operators?"
- Comparisons: "Nov 1 vs Nov 10", "Zebo vs Zahro"
- Rankings: "top 3 operators", "best performing"
- Trends: "weekly trend", "growth over time"
- Multiple columns: "total_score AND opening_score"

TIME FILTER MAPPING:
"today" → time_filter="today"
"yesterday" → time_filter="yesterday"
"this week" / "эта неделя" → time_filter="this_week"
"last week" / "прошлая неделя" → time_filter="last_week"
"this month" / "этот месяц" → time_filter="this_month"
"last month" / "прошлый месяц" → time_filter="last_month"
"Nov 1 to Nov 10" → time_filter="custom", start_date="2025-11-01", end_date="2025-11-10"

OPERATOR MATCHING:
- Fuzzy match: "Zebo" matches "Зебо operator"
- Return exact operator_name from available list
- Handle transliteration: Latin ↔ Cyrillic

RETURN JSON:
{{
  "operator_name": "exact name from list or null",
  "column_name": "single column name or null",
  "time_filter": "today|yesterday|this_week|last_week|this_month|last_month|custom|null",
  "start_date": "YYYY-MM-DD or null",
  "end_date": "YYYY-MM-DD or null",
  "is_filterable": true or false
}}

RULES:
- If multiple time ranges → is_filterable=false
- If ranking/comparison → is_filterable=false
- If no specific filter → is_filterable=false
- Use current year (2025) for dates without year

RETURN ONLY JSON.
"""

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.0,
                max_output_tokens=500,  # Increased for complex filter questions
                thinking_config={"thinking_budget": 256}  # Limit thinking for fast filter extraction
            )
        )

        response_text = response.text if response.text else ""
        if not response_text:
            print("⚠️ Filter extraction returned empty, using defaults")
            return ChatFilters(is_filterable=False)

        response_text = response_text.strip()
        if response_text.startswith("```"):
            response_text = response_text.split("```")[1]
            if response_text.startswith("json"):
                response_text = response_text[4:]
            response_text = response_text.strip()

        # Fix: Replace \' with ' to avoid JSON parsing errors
        response_text = response_text.replace("\\'", "'")

        result = json.loads(response_text)
        filters = ChatFilters(**result)

        print(f"🔍 Filter extraction: is_filterable={filters.is_filterable}, operator={filters.operator_name}, time={filters.time_filter}")

        return filters

    except Exception as e:
        print(f"❌ Filter extraction error: {e}")
        import traceback
        traceback.print_exc()
        return ChatFilters(is_filterable=False)


async def parse_user_question_with_ai(
    question: str,
    operators: List[dict],
    columns: List[dict],
    user_id: int
) -> ChatFilters:
    """
    Use Gemini AI to parse user question and extract structured filters.
    Handles fuzzy matching for operator names and multi-language column names.
    """
    import json

    # Get Gemini client
    client = get_gemini_client()

    # Build operators context
    operators_context = "\n".join([
        f"- ID: {op['id']}, Name: '{op['name']}'"
        for op in operators
    ])

    # Build columns context (with all language variants)
    columns_context = "\n".join([
        f"- column_name: '{col['column_name']}', "
        f"English: '{col.get('title_en', '')}', "
        f"Russian: '{col.get('title_ru', '')}', "
        f"Uzbek: '{col.get('title_uz', '')}'"
        for col in columns
    ])

    # Time ranges mapping (multi-language)
    time_ranges_context = """
- 'today': Сегодня | Today | Bugun
- 'yesterday': Вчера | Yesterday | Kecha
- 'this_week': Эта неделя | This week | Bu hafta
- 'last_week': Прошлая неделя | Last week | O'tgan hafta
- 'this_month': Этот месяц | This month | Bu oy
- 'last_month': Прошлый месяц | Last month | O'tgan oy
"""

    # System prompt for AI parsing
    prompt = f"""You are an AI assistant that extracts structured filters from user analytics questions.

USER QUESTION: "{question}"

AVAILABLE OPERATORS:
{operators_context}

AVAILABLE COLUMNS (can be asked in any language):
{columns_context}

AVAILABLE TIME RANGES:
{time_ranges_context}

YOUR TASK:
1. Find the CLOSEST MATCHING operator name (use fuzzy matching):
   - "Zebo" might match "Zahro"
   - "asadbek" might match "Asadbek operator"
   - Case-insensitive
   - Transliteration support (Cyrillic ↔ Latin)

2. Find the CLOSEST MATCHING column (match in ANY language):
   - "Product name" → matches column where title_en="Product Name"
   - "Название продукта" → matches column where title_ru="Название продукта"
   - "Mahsulot nomi" → matches column where title_uz="Mahsulot nomi"

3. Extract time range:
   - "сегодня" / "today" / "bugun" → "today"
   - "эта неделя" / "this week" / "bu hafta" → "this_week"
   - etc.

4. Determine intent:
   - "operator_performance" - asking about specific operator's performance
   - "top_operators" - asking about best/worst operators
   - "column_statistics" - asking about specific metric/column
   - "comparison" - comparing operators or time periods
   - "general_stats" - overall statistics

RETURN ONLY VALID JSON (no markdown, no extra text):
{{
  "operator_id": <matched ID or null>,
  "operator_name": "<matched name or null>",
  "column_name": "<matched column_name or null>",
  "column_title": "<title in user's language or null>",
  "time_range": "<time_range key or null>",
  "intent": "<intent type>",
  "confidence": <0.0 to 1.0>,
  "error": null,
  "clarification_needed": false,
  "suggestions": null
}}

IMPORTANT:
- Use fuzzy matching for names (don't require exact match)
- Match column names across ALL languages
- Return confidence: 1.0 = exact match, 0.5-0.9 = fuzzy match, <0.5 = unclear
- If confidence < 0.5, set clarification_needed=true and provide suggestions
- RETURN ONLY JSON, NO MARKDOWN
"""

    try:
        # Call Gemini API
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.0,  # Deterministic for parsing
                max_output_tokens=500
            )
        )

        # Parse JSON response
        response_text = response.text if response.text else ""
        if not response_text:
            print("❌ Gemini parse time filter returned empty")
            return None

        response_text = response_text.strip()

        # Remove markdown code blocks if present
        if response_text.startswith("```"):
            response_text = response_text.split("```")[1]
            if response_text.startswith("json"):
                response_text = response_text[4:]
            response_text = response_text.strip()

        result = json.loads(response_text)

        # Create ChatFilters object
        filters = ChatFilters(**result)

        return filters

    except json.JSONDecodeError as e:
        print(f"❌ Failed to parse AI response: {e}")
        print(f"Response text: {response_text}")
        return ChatFilters(
            error="Failed to parse AI response",
            clarification_needed=True,
            confidence=0.0
        )
    except Exception as e:
        print(f"❌ AI parsing error: {e}")
        return ChatFilters(
            error=str(e),
            clarification_needed=True,
            confidence=0.0
        )


async def generate_ai_response(
    question: str,
    filters: ChatFilters = None,
    data: dict = None
) -> str:
    """
    Use Gemini AI to generate human-readable response from data.
    Responds in the same language as the question.
    """
    import json

    # Get Gemini client
    client = get_gemini_client()

    # Build filters section (only if filters provided)
    filters_section = ""
    if filters:
        filters_section = f"\nEXTRACTED FILTERS:\n{json.dumps(filters.dict(), ensure_ascii=False, indent=2)}\n"

    # System prompt for response generation
    prompt = f"""You are an analytics assistant. Format the following data into a clear, concise response.

USER QUESTION: "{question}"
{filters_section}
DATA:
{json.dumps(data, ensure_ascii=False, indent=2)}

YOUR TASK:
1. Answer the user's question directly and concisely
2. Use bullet points (•) for lists
3. Use emoji to highlight important info: 📊 (stats), 📈 (growth), 📉 (decline), ✅ (good), ⚠️ (warning), 🏆 (top)
4. Highlight important numbers in bold if possible
5. If there's a trend comparison, mention it
6. Keep response SHORT (3-7 lines maximum)
7. **CRITICAL**: Respond in the SAME LANGUAGE as the user's question:
   - If question is in Russian → answer in Russian
   - If question is in English → answer in English
   - If question is in Uzbek → answer in Uzbek

PARTIAL DATA HANDLING:
- If data.details.calls exists and > 0, ALWAYS mention call count
- If data.details.has_quality is false, explain quality scores are not available but show other metrics
- NEVER just say "no data found" without being specific about what's missing
- Show what IS available even if some data is missing

Example (Russian question with full data):
"Асадбек за эту неделю:
 • Всего звонков: 47
 • Средняя оценка: 8.5/10 ✅
 • Топ продукт: BYD (15 звонков)

📈 Тренд: +12% к прошлой неделе"

Example (Russian question with partial data):
"Zahro за эту неделю:
 • Всего звонков: 23 📊
 • Оценки качества: пока не проставлены ⚠️
 • Топ продукт: Chery (8 звонков)

📌 Рекомендация: добавьте оценки качества для полного анализа"

Example (Russian question with no data):
"Асадбек 📊
 • Данных за эту неделю не найдено ⚠️
 • Возможно, звонков еще не было или оператор неактивен"

RETURN ONLY THE RESPONSE TEXT (no JSON, no extra formatting).
"""

    try:
        # Call Gemini API
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=0.7,  # More creative for responses
                max_output_tokens=1000,  # Increased for better responses
                thinking_config={"thinking_budget": 512}  # Limit thinking
            )
        )

        response_text = response.text if response.text else ""
        if not response_text:
            print("❌ Gemini response formatting returned empty")
            return "Извините, произошла ошибка при форматировании ответа."

        return response_text.strip()

    except Exception as e:
        print(f"❌ AI generation error: {e}")
        return f"Ошибка при генерации ответа: {str(e)}"


async def fetch_analytics_data_for_chat(
    user_id: int,
    filters: ChatFilters
) -> dict:
    """
    Fetch analytics data based on parsed filters.
    Reuses existing endpoint logic.
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Build time filter SQL based on filters.time_range
        time_filter = ""
        time_days = None

        if filters.time_range:
            time_range_map = {
                "today": 1,
                "yesterday": 1,
                "this_week": 7,
                "last_week": 7,
                "this_month": 30,
                "last_month": 30
            }
            time_days = time_range_map.get(filters.time_range)
            if time_days:
                time_filter = f"AND created_at >= datetime('now', '-{time_days} days')"

        # If asking about specific operator (only conversational)
        if filters.operator_id:
            # Get operator analytics
            query = f"""
                SELECT
                    responsible_user_id,
                    operator_name,
                    COUNT(*) as call_count
                FROM calls
                WHERE user_id = ?
                AND responsible_user_id = ?
                AND (is_conversational IS NULL OR is_conversational = 1)
                {time_filter}
                GROUP BY responsible_user_id, operator_name
            """
            cursor.execute(query, (user_id, filters.operator_id))

            operator_row = cursor.fetchone()

            if operator_row:
                result = {
                    "operator_id": operator_row[0],
                    "operator_name": operator_row[1],
                    "total_calls": operator_row[2],
                    "metrics": []
                }

                # If specific column requested, get that data
                if filters.column_name:
                    # Get column data type
                    cursor.execute("""
                        SELECT data_type FROM dynamic_columns
                        WHERE user_id = ? AND column_name = ?
                    """, (user_id, filters.column_name))
                    col_type_row = cursor.fetchone()

                    if col_type_row and col_type_row[0] == 'number':
                        # For number columns, provide distribution (only conversational)
                        column_query = f"""
                            SELECT
                                AVG(CAST(cv.value AS FLOAT)) as avg_value,
                                MIN(CAST(cv.value AS FLOAT)) as min_value,
                                MAX(CAST(cv.value AS FLOAT)) as max_value,
                                COUNT(*) as total_count,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) < 30 THEN 1 ELSE 0 END) as below_30,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 30 AND CAST(cv.value AS FLOAT) < 50 THEN 1 ELSE 0 END) as between_30_50,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 50 AND CAST(cv.value AS FLOAT) < 70 THEN 1 ELSE 0 END) as between_50_70,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 70 THEN 1 ELSE 0 END) as above_70
                            FROM dynamic_column_values cv
                            JOIN calls c ON cv.call_id = c.id
                            JOIN dynamic_columns dc ON cv.column_id = dc.id
                            WHERE c.user_id = ?
                            AND c.responsible_user_id = ?
                            AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            AND dc.column_name = ?
                            {time_filter}
                            AND cv.value IS NOT NULL
                            AND cv.value != ''
                        """
                        cursor.execute(column_query, (user_id, filters.operator_id, filters.column_name))
                        stats = cursor.fetchone()

                        if stats and stats[0]:
                            result["metrics"].append({
                                "column_name": filters.column_name,
                                "column_title": filters.column_title,
                                "data_type": "number",
                                "avg": round(stats[0], 2) if stats[0] else None,
                                "min": round(stats[1], 2) if stats[1] else None,
                                "max": round(stats[2], 2) if stats[2] else None,
                                "count": stats[3],
                                "distribution": {
                                    "below_30": stats[4] or 0,
                                    "30_to_50": stats[5] or 0,
                                    "50_to_70": stats[6] or 0,
                                    "above_70": stats[7] or 0
                                }
                            })
                    else:
                        # For text/list columns, show top values (only conversational)
                        column_query = f"""
                            SELECT cv.value, COUNT(*) as count
                            FROM dynamic_column_values cv
                            JOIN calls c ON cv.call_id = c.id
                            JOIN dynamic_columns dc ON cv.column_id = dc.id
                            WHERE c.user_id = ?
                            AND c.responsible_user_id = ?
                            AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            AND dc.column_name = ?
                            {time_filter}
                            AND cv.value IS NOT NULL
                            AND cv.value != ''
                            GROUP BY cv.value
                            ORDER BY count DESC
                            LIMIT 5
                        """
                        cursor.execute(column_query, (user_id, filters.operator_id, filters.column_name))

                        values = cursor.fetchall()
                        if values:
                            values_str = ", ".join([f"{v[0]}: {v[1]}" for v in values])
                            result["metrics"].append({
                                "column_name": filters.column_name,
                                "column_title": filters.column_title,
                                "data_type": "text",
                                "value": values_str
                            })

                return result
            else:
                return {"error": "Оператор не найден или нет данных за указанный период"}

        # If asking about general stats or top operators
        else:
            result = {}

            # If asking about a specific column
            if filters.column_name:
                # Get column info
                cursor.execute("""
                    SELECT data_type FROM dynamic_columns
                    WHERE user_id = ? AND column_name = ?
                """, (user_id, filters.column_name))
                column_row = cursor.fetchone()

                if column_row:
                    data_type = column_row[0]

                    if data_type in ['text', 'list']:
                        # For text/list columns, show most common values (only conversational)
                        # Fix: Add table alias to created_at to avoid ambiguity
                        time_filter_fixed = time_filter.replace("created_at", "c.created_at") if time_filter else ""
                        query = f"""
                            SELECT cv.value, COUNT(*) as count
                            FROM dynamic_column_values cv
                            JOIN calls c ON cv.call_id = c.id
                            JOIN dynamic_columns dc ON cv.column_id = dc.id
                            WHERE c.user_id = ?
                            AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            AND dc.column_name = ?
                            {time_filter_fixed}
                            AND cv.value IS NOT NULL
                            AND cv.value != ''
                            GROUP BY cv.value
                            ORDER BY count DESC
                            LIMIT 10
                        """
                        cursor.execute(query, (user_id, filters.column_name))
                        values = cursor.fetchall()

                        result["column_stats"] = {
                            "column_name": filters.column_name,
                            "column_title": filters.column_title,
                            "data_type": data_type,
                            "values": [{"value": v[0], "count": v[1]} for v in values]
                        }

                    elif data_type == 'number':
                        # For number columns, show average/min/max and distribution (only conversational)
                        time_filter_fixed = time_filter.replace("created_at", "c.created_at") if time_filter else ""
                        query = f"""
                            SELECT
                                AVG(CAST(cv.value AS FLOAT)) as avg_value,
                                MIN(CAST(cv.value AS FLOAT)) as min_value,
                                MAX(CAST(cv.value AS FLOAT)) as max_value,
                                COUNT(*) as total_count,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) < 30 THEN 1 ELSE 0 END) as below_30,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 30 AND CAST(cv.value AS FLOAT) < 50 THEN 1 ELSE 0 END) as between_30_50,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 50 AND CAST(cv.value AS FLOAT) < 70 THEN 1 ELSE 0 END) as between_50_70,
                                SUM(CASE WHEN CAST(cv.value AS FLOAT) >= 70 THEN 1 ELSE 0 END) as above_70
                            FROM dynamic_column_values cv
                            JOIN calls c ON cv.call_id = c.id
                            JOIN dynamic_columns dc ON cv.column_id = dc.id
                            WHERE c.user_id = ?
                            AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            AND dc.column_name = ?
                            {time_filter_fixed}
                            AND cv.value IS NOT NULL
                            AND cv.value != ''
                        """
                        cursor.execute(query, (user_id, filters.column_name))
                        stats = cursor.fetchone()

                        result["column_stats"] = {
                            "column_name": filters.column_name,
                            "column_title": filters.column_title,
                            "data_type": data_type,
                            "avg": round(stats[0], 2) if stats[0] else None,
                            "min": round(stats[1], 2) if stats[1] else None,
                            "max": round(stats[2], 2) if stats[2] else None,
                            "count": stats[3],
                            "distribution": {
                                "below_30": stats[4] or 0,
                                "30_to_50": stats[5] or 0,
                                "50_to_70": stats[6] or 0,
                                "above_70": stats[7] or 0
                            }
                        }

                    elif data_type == 'boolean':
                        # For boolean columns, show true/false counts (only conversational)
                        time_filter_fixed = time_filter.replace("created_at", "c.created_at") if time_filter else ""
                        query = f"""
                            SELECT cv.value, COUNT(*) as count
                            FROM dynamic_column_values cv
                            JOIN calls c ON cv.call_id = c.id
                            JOIN dynamic_columns dc ON cv.column_id = dc.id
                            WHERE c.user_id = ?
                            AND (c.is_conversational IS NULL OR c.is_conversational = 1)
                            AND dc.column_name = ?
                            {time_filter_fixed}
                            AND cv.value IS NOT NULL
                            GROUP BY cv.value
                        """
                        cursor.execute(query, (user_id, filters.column_name))
                        values = cursor.fetchall()

                        result["column_stats"] = {
                            "column_name": filters.column_name,
                            "column_title": filters.column_title,
                            "data_type": data_type,
                            "values": [{"value": v[0], "count": v[1]} for v in values]
                        }

            # Also include top operators if not asking about a specific operator (only conversational)
            query = f"""
                SELECT
                    responsible_user_id,
                    operator_name,
                    COUNT(*) as call_count
                FROM calls
                WHERE user_id = ?
                AND (is_conversational IS NULL OR is_conversational = 1)
                {time_filter}
                AND responsible_user_id IS NOT NULL
                GROUP BY responsible_user_id, operator_name
                ORDER BY call_count DESC
                LIMIT 5
            """
            cursor.execute(query, (user_id,))
            operators = cursor.fetchall()

            result["top_operators"] = [
                {
                    "operator_id": op[0],
                    "operator_name": op[1],
                    "call_count": op[2]
                }
                for op in operators
            ]

            # Get total call count (only conversational)
            count_query = f"""
                SELECT COUNT(*) FROM calls
                WHERE user_id = ?
                AND (is_conversational IS NULL OR is_conversational = 1)
                {time_filter}
            """
            cursor.execute(count_query, (user_id,))
            total_calls = cursor.fetchone()[0]
            result["total_calls"] = total_calls

            return result


@app.post("/api/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    AI Chat endpoint - Natural language analytics queries

    Examples:
    - "Как дела у Асадбека на этой неделе?"
    - "What is progress of Zebo for this week in Product name?"
    - "Кто лучший оператор за месяц?"
    """
    user_id = current_user['id']
    user_message = request.message

    try:
        # STEP 1: Extract URL filters (for "View in Dashboard" button)
        print(f"💬 User question: {user_message}")
        filters = await extract_filters_for_url(user_message, user_id)

        # STEP 2: Generate and execute dynamic code
        code_decision = await generate_fully_dynamic_code(
            question=user_message,
            user_id=user_id
        )

        # Execute based on AI's decision
        if code_decision["approach"] == "dynamic_code" and code_decision["code"]:
            # DYNAMIC CODE EXECUTION PATH
            try:
                print(f"🔥 Using fully dynamic code execution")
                print(f"📋 SQL queries: {len(code_decision.get('sql_queries', []))}")

                # Execute AI-generated SQL queries to fetch DataFrames
                sql_queries = code_decision.get("sql_queries", [])
                dataframes = execute_dynamic_sql_queries(sql_queries, user_id)

                # Compile AI-generated Python code
                function_obj = compile_dynamic_function(code_decision["code"])

                # Execute with timeout
                result = execute_dynamic_function(function_obj, dataframes, timeout_seconds=15)
                print(f"✅ Dynamic code result: {result}")

                # Generate human-readable response from result
                ai_response = await generate_ai_response(
                    question=user_message,
                    filters=None,
                    data=result
                )

                return ChatResponse(
                    response=ai_response,
                    filters=filters,  # ✅ NOW RETURNS FILTERS
                    data=result
                )

            except Exception as e:
                print(f"❌ Dynamic code execution failed: {e}")
                import traceback
                traceback.print_exc()

                # Return error to user
                return ChatResponse(
                    response=f"Извините, произошла ошибка при анализе данных. Попробуйте переформулировать вопрос. ⚠️",
                    filters=None,
                    data={"error": str(e)}
                )

        # If AI decides question is too unclear
        else:
            return ChatResponse(
                response="Извините, я не совсем понял ваш вопрос. 🤔\n\nПопробуйте спросить, например:\n• Сколько операторов в системе?\n• Средний балл за последнюю неделю?\n• Какие продукты мы продаем?",
                filters=None,
                data=None
            )

    except Exception as e:
        print(f"❌ Chat error: {e}")
        import traceback
        traceback.print_exc()

        return ChatResponse(
            response=f"Ошибка при обработке вопроса: {str(e)}",
            filters=None,
            data=None
        )


# ============================================================================
# TRANSCRIPTION AI CHAT (per-call conversation)
# ============================================================================

@app.post("/api/calls/{call_id}/chat", response_model=TranscriptionChatResponse)
async def transcription_chat(
    call_id: int,
    request: TranscriptionChatRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    AI Chat for a specific call transcription.
    User can ask questions about the conversation, and AI will respond
    with references to specific timestamps [HH:MM] that can be clicked.
    """
    user_id = current_user['id']

    try:
        with get_db() as conn:
            cursor = conn.cursor()

            # Get call data with transcription
            cursor.execute("""
                SELECT id, transcription, operator_name, phone_number,
                       call_created_at, source_type, call_direction
                FROM calls
                WHERE id = ? AND user_id = ?
            """, (call_id, user_id))
            call = cursor.fetchone()

            if not call:
                raise HTTPException(status_code=404, detail="Call not found")

            transcription = call[1]
            if not transcription:
                raise HTTPException(status_code=400, detail="No transcription available for this call")

            operator_name = call[2] or "Unknown"
            contact_info = call[3] or "Unknown"
            call_date = datetime.fromtimestamp(call[4]).strftime("%Y-%m-%d %H:%M") if call[4] else "Unknown"
            source_type = call[5] or "call"
            call_direction = call[6] or "outgoing"

            # Get all active columns (smart fields) with their descriptions
            cursor.execute("""
                SELECT column_name, title, description, data_type, is_system
                FROM dynamic_columns
                WHERE user_id = ? AND is_active = 1
                ORDER BY created_at
            """, (user_id,))
            columns = cursor.fetchall()

            # Get extracted values for this call
            cursor.execute("""
                SELECT dc.column_name, dcv.value
                FROM dynamic_column_values dcv
                JOIN dynamic_columns dc ON dcv.column_id = dc.id
                WHERE dcv.call_id = ? AND dc.user_id = ?
            """, (call_id, user_id))
            extracted_values = {row[0]: row[1] for row in cursor.fetchall()}

        # Build smart fields context
        smart_fields_context = []
        for col in columns:
            col_name, title, description, data_type, is_system = col
            value = extracted_values.get(col_name, "Not extracted")
            smart_fields_context.append(f"- {title} ({col_name}): {value}")

        smart_fields_str = "\n".join(smart_fields_context) if smart_fields_context else "No smart fields configured"

        # Build objection context section if coming from objections page
        objection_context_str = ""
        if request.objection_context:
            ctx = request.objection_context
            resolved_text = "Ha" if ctx.resolved else "Yoq" if ctx.resolved is not None else "Nomalum"
            category_text = ctx.category or "Nomalum"
            score_text = f"{ctx.score}%" if ctx.score is not None else "Nomalum"
            objection_context_str = f"""

=== ETIROZ KONTEKSTI ===
Foydalanuvchi objections sahifasidan keldi va quyidagi etiroz haqida soramoqda:
- Etiroz kategoriyasi: {category_text}
- Ishlov berish balli: {score_text}
- Hal qilindimi: {resolved_text}

Bu etirozni tahlil qilishda quyidagilarga etibor ber:
1. Operator etirozga qanday javob berdi?
2. Qanday texnikalar ishlatildi?
3. Nima yaxshi qilindi va nimani yaxshilash mumkin?
4. Aniq maslahatlar va tavsiyalar ber."""

        # Build system prompt
        system_prompt = f"""YOU ARE A WORLD-CLASS SALES EXPERT, MASTER NEGOTIATOR, AND AUTHORITY ON CALL CENTER QUALITY CONTROL.
You possess deep knowledge of sales methodologies, consumer psychology, and advanced objection handling techniques.

You are an AI assistant helping analyze a {'phone call' if source_type == 'call' else 'Instagram chat'} conversation.

=== CONVERSATION METADATA ===
- Operator: {operator_name}
- Contact: {contact_info}
- Date: {call_date}
- Type: {source_type} ({call_direction})

=== EXTRACTED SMART FIELDS ===
{smart_fields_str}{objection_context_str}

=== FULL TRANSCRIPTION ===
{transcription}

=== YOUR TASK ===
Answer user questions about this conversation. When referencing specific parts of the conversation:
1. Use timestamp format [MM:SS] or [HH:MM:SS] to link to specific messages
2. The user can click these timestamps to scroll to that part of the conversation
3. Be specific and quote relevant parts when helpful
4. You can analyze sales techniques, communication quality, and provide suggestions

=== RESPONSE FORMAT ===
- Keep responses concise but informative
- Use [MM:SS] timestamps when referencing specific moments
- If the user asks about something not in the conversation, say so clearly
- Respond in the same language the user uses (Russian, Uzbek, or English)

WORLD CLASS ANALYZER SIFATIDA JAVOB BER VA MASLAHAT BER."""

        # Build conversation history for Gemini
        contents = []

        # Add previous messages from history (limit to last 10 messages to control token usage)
        history = (request.history or [])[-10:]  # Keep only last 10 messages
        for msg in history:
            contents.append({
                "role": "user" if msg.role == "user" else "model",
                "parts": [{"text": msg.content}]
            })

        # Add current user message
        contents.append({
            "role": "user",
            "parts": [{"text": request.message}]
        })

        # Call Gemini 2.5 Pro
        client = get_gemini_client()

        response = await asyncio.to_thread(
            client.models.generate_content,
            model="gemini-2.5-pro",
            contents=contents,
            config=genai_types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.7,
                max_output_tokens=20000
            )
        )

        ai_response = response.text if response.text else "Sorry, I couldn't generate a response."

        # Track tokens
        usage = response.usage_metadata
        input_tokens = usage.prompt_token_count or 0
        output_tokens = usage.candidates_token_count or 0
        total_tokens = input_tokens + output_tokens

        # Calculate cost (Pro pricing)
        INPUT_PRICE_PRO = 1.25 * 4  # $5 per 1M
        OUTPUT_PRICE_PRO = 10.0 * 4  # $40 per 1M (thinking tokens)
        UZS_RATE = 12800

        cost_uzs = int(((input_tokens / 1_000_000) * INPUT_PRICE_PRO +
                       (output_tokens / 1_000_000) * OUTPUT_PRICE_PRO) * UZS_RATE)

        print(f"📝 Transcription chat for call {call_id}: {total_tokens} tokens, {cost_uzs} so'm")

        return TranscriptionChatResponse(
            response=ai_response,
            tokens_used=total_tokens,
            cost_uzs=cost_uzs
        )

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Transcription chat error: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# MESSAGE ANALYSIS ENDPOINT (Per-message analysis for transcription modal)
# ============================================================================

MESSAGE_ANALYSIS_PROMPT = """Sen SOTUV EKSPERTI sifatida ushbu qo'ng'iroqning ENG MUHIM momentlarini tahlil qil.

QOIDALAR:
- FAQAT juda muhim momentlar (MAKSIMUM 5-8 ta butun qo'ng'iroq uchun!)
- Oddiy suhbatlar (salom, ha, yo'q, rahmat, telefon raqam) - TAHLIL QILMA
- Har bir tahlil qimmatli va foydali bo'lishi SHART

TAHLIL TURLARI:

1. E'TIROZ (obj) - FAQAT aniq mijoz qarshiligi:
   - "qimmat", "vaqtim yo'q", "o'ylab ko'raman", "kerak emas"
   - Kategoriyalar: PRICE, TIME, QUALITY, TRUST

2. XATO (inc) - Operator ANIQ xato qildi:
   - Mijoz savoliga javob bermadi
   - Mijozni bo'ldi, tinglamadi
   - Noto'g'ri ma'lumot berdi

3. YAXSHI (cor) - Operator AJOYIB ish qildi:
   - E'tirozni professional bartaraf qildi
   - Mijozni ishontirdi
   - Savdo yopishga olib keldi

4. TAVSIYA (rec) - Aniq coaching:
   - Nima qilish kerak edi
   - Konkret texnika taklifi

TRANSCRIPTION:
{transcription}

JAVOB FORMATI:
[
  {{"i": 5, "t": "obj", "b": "Narx e'tirozi", "d": "Mijoz 'qimmat' dedi. Operator narxni asoslashi, qiymatni ko'rsatishi yoki chegirma taklif qilishi kerak edi.", "c": "PRICE"}},
  {{"i": 12, "t": "inc", "b": "Savolga javob bermadi", "d": "Mijoz kafolat so'radi, operator javob bermadi. Bu ishonchni pasaytiradi."}}
]

MUHIM:
- "i" = xabar indeksi (0 dan boshlanadi)
- "b" = qisqa sarlavha (20-40 belgi)
- "d" = tushuntirish (100-200 belgi)
- "c" = kategoriya (faqat obj uchun)
- MAKSIMUM 5-8 ta tahlil! Ortiq emas!
- Bo'sh yoki mazmunli bo'lmagan javob qaytarma
"""


@app.post("/api/calls/{call_id}/analyze-messages")
async def analyze_call_messages(
    call_id: int,
    current_user: dict = Depends(get_current_user)
):
    """
    Analyze each message in a call transcription.
    Returns per-message analysis with objections, insights, correct/incorrect actions, recommendations.
    Also matches with existing objections in DB.
    """
    from backend.schemas import MessageAnalysisResponse, MessageAnalysis, MessageAnalysisItem, ObjectionMatch

    user_id = current_user['id']

    try:
        with get_db() as conn:
            cursor = conn.cursor()

            # Get call data with transcription
            cursor.execute("""
                SELECT id, transcription
                FROM calls
                WHERE id = ? AND user_id = ?
            """, (call_id, user_id))
            call = cursor.fetchone()

            if not call:
                raise HTTPException(status_code=404, detail="Call not found")

            transcription = call[1]
            if not transcription:
                raise HTTPException(status_code=400, detail="No transcription available")

            # Get existing objections for this call (if table exists)
            existing_objections = []
            objections_str = "Mavjud e'tirozlar yo'q"
            try:
                cursor.execute("""
                    SELECT id, objection_text, objection_group, handling_score, was_resolved
                    FROM call_objections
                    WHERE call_id = ?
                """, (call_id,))
                existing_objections = cursor.fetchall()

                if existing_objections:
                    objections_list = []
                    for obj in existing_objections:
                        objections_list.append(f"ID:{obj[0]}, Text:'{obj[1]}', Category:{obj[2]}, Score:{obj[3]}, Resolved:{obj[4]}")
                    objections_str = "\n".join(objections_list)
            except Exception as e:
                # Table might not exist, continue without objections
                print(f"⚠️ Could not fetch objections: {e}")

        # Build prompt
        print(f"📝 Transcription length: {len(transcription)} chars")
        prompt = MESSAGE_ANALYSIS_PROMPT.format(
            transcription=transcription
        )

        # Call Gemini 2.5 Flash with RETRY LOGIC (like ai_service.py)
        client = get_gemini_client()

        # Retry logic for API failures
        max_retries = 3
        response = None
        last_error = None

        for attempt in range(max_retries):
            try:
                response = await asyncio.to_thread(
                    client.models.generate_content,
                    model="gemini-2.5-flash",
                    contents=prompt,
                    config=genai_types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json",
                        thinking_config=genai_types.ThinkingConfig(thinking_budget=300)
                    )
                )
                if response and response.text:
                    break  # Success
            except Exception as e:
                last_error = e
                error_msg = str(e).lower()
                is_retryable = any(keyword in error_msg for keyword in [
                    'rate', 'quota', 'timeout', '429', '503', '500', 'temporarily', 'resource'
                ])

                if is_retryable and attempt < max_retries - 1:
                    wait_time = (attempt + 1) * 2  # 2s, 4s, 6s
                    print(f"⚠️ Retryable error (attempt {attempt + 1}/{max_retries}): {e}")
                    print(f"⚠️ Waiting {wait_time}s before retry...")
                    await asyncio.sleep(wait_time)
                    continue
                else:
                    print(f"❌ Final error after {attempt + 1} attempts: {e}")
                    raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")

        if not response or not response.text:
            raise HTTPException(status_code=500, detail="AI returned empty response")

        response_text = response.text.strip()

        # Clean JSON from markdown
        if "```json" in response_text:
            response_text = response_text.split("```json")[1].split("```")[0].strip()
        elif "```" in response_text:
            response_text = response_text.split("```")[1].split("```")[0].strip()

        # Parse simple format and transform to full format
        # Simple format: [{"i": 3, "t": "obj", "m": "text", "c": "PRICE"}, ...]
        # Full format: message_analyses with MessageAnalysis objects
        type_map = {"obj": "objection", "cor": "correct", "inc": "incorrect", "rec": "recommendation", "ins": "insight"}

        message_analyses = []
        objection_matches = []

        try:
            print(f"🔍 Raw response: {response_text[:500]}")
            simple_result = json.loads(response_text)

            # Agar dict bo'lsa, ichidan array olish
            if isinstance(simple_result, dict):
                simple_result = simple_result.get("analyses", simple_result.get("items", []))

            print(f"✅ Parsed JSON: {len(simple_result)} items, type: {type(simple_result)}")

            # Group by message index
            by_index = {}
            for item in simple_result:
                idx = item.get("i", 0)
                if idx not in by_index:
                    by_index[idx] = []
                by_index[idx].append(item)

            # Build full format
            for idx, items in by_index.items():
                analyses_items = []
                for item in items:
                    full_type = type_map.get(item.get("t", "ins"), "insight")
                    # Support both old format (m) and new format (b, d)
                    badge = item.get("b", "")
                    detail = item.get("d", "")
                    old_text = item.get("m", "")

                    # If new format, use badge + detail; otherwise fall back to old format
                    if badge or detail:
                        text = f"{badge}|||{detail}" if badge and detail else badge or detail
                    else:
                        text = old_text

                    analyses_items.append(MessageAnalysisItem(
                        type=full_type,
                        text=text,
                        category=item.get("c"),
                        severity="medium"
                    ))

                message_analyses.append(MessageAnalysis(
                    message_index=idx,
                    speaker="client",  # Will be determined by frontend
                    timestamp=None,
                    analyses=analyses_items
                ))

        except json.JSONDecodeError as e:
            print(f"⚠️ JSON parse error: {e}")
            print(f"Response text: {response_text[:500]}")

        # Track tokens
        usage = response.usage_metadata
        input_tokens = usage.prompt_token_count or 0
        output_tokens = usage.candidates_token_count or 0
        total_tokens = input_tokens + output_tokens

        # Calculate cost (Flash pricing)
        INPUT_PRICE_FLASH = 0.15  # $0.15 per 1M input
        OUTPUT_PRICE_FLASH = 0.60  # $0.60 per 1M output
        UZS_RATE = 12800

        cost_uzs = int(((input_tokens / 1_000_000) * INPUT_PRICE_FLASH +
                       (output_tokens / 1_000_000) * OUTPUT_PRICE_FLASH) * UZS_RATE)

        print(f"📊 Message analysis for call {call_id}: {len(message_analyses)} messages, {total_tokens} tokens, {cost_uzs} so'm")

        return MessageAnalysisResponse(
            message_analyses=message_analyses,
            objection_matches=objection_matches,
            tokens_used=total_tokens,
            cost_uzs=cost_uzs
        )

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Message analysis error: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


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

    # Try to import vector DB, not critical if unavailable
    try:
        from backend.vector_db import get_vector_db
        vector_db_available = True
    except Exception:
        vector_db_available = False

    with get_db() as conn:
        cursor = conn.cursor()

        # Get user_id from call
        cursor.execute("SELECT user_id FROM calls WHERE id = ?", (call_id,))
        call_row = cursor.fetchone()
        if not call_row:
            print(f"⚠️  Call {call_id} not found")
            return
        user_id = call_row[0]

        # Get all active columns for this user
        cursor.execute("""
            SELECT * FROM dynamic_columns
            WHERE is_active = 1 AND user_id = ?
        """, (user_id,))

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
                'column_id': col_dict['id'],  # RAG: Include column_id for document lookup
                'column_name': col_dict['column_name'],
                'description': col_dict['description'],
                'data_type': col_dict['data_type'],
                'list_options': list_options
            })
            column_id_map[col_dict['column_name']] = col_dict['id']

        # OPTIMIZED: Batch extract ALL columns in ONE request (with RAG support)
        ai_service = get_ai_service()
        results, token_stats = ai_service.extract_all_dynamic_fields(
            transcription,
            columns_for_batch,
            user_id  # RAG: Pass user_id for document filtering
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

        # Calculate and save token count with cost
        input_tokens = token_stats.get('input_tokens', 0)
        output_tokens = token_stats.get('output_tokens', 0)
        total_tokens = token_stats.get('total_tokens', 0)

        # Calculate cost (Gemini 2.5 Pro pricing)
        INPUT_PRICE_PER_M = 1.25  # $1.25 per 1M tokens
        OUTPUT_PRICE_PER_M = 10.00  # $10.00 per 1M tokens
        USD_TO_UZS = 12800  # 1 USD = 12,800 so'm
        MARKUP = 4  # 4x markup

        input_cost_usd = (input_tokens / 1_000_000) * INPUT_PRICE_PER_M
        output_cost_usd = (output_tokens / 1_000_000) * OUTPUT_PRICE_PER_M
        total_cost_usd = input_cost_usd + output_cost_usd

        # Apply 4x markup and convert to UZS
        final_cost_uzs = total_cost_usd * USD_TO_UZS * MARKUP

        # Format: "1209 (480 so'm)"
        token_count_str = f"{total_tokens} ({int(final_cost_uzs)} so'm)"

        # Update calls table
        cursor.execute("""
            UPDATE calls
            SET token_count = ?
            WHERE id = ?
        """, (token_count_str, call_id))
        conn.commit()

        print(f"✅ Auto-analyzed call {call_id} for {len(columns)} columns")
        print(f"   💰 Dynamic columns tokens: {token_count_str} (input: {input_tokens}, output: {output_tokens})")

        # Quality assessment (async, non-blocking)
        quality_tokens = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
        try:
            from backend.quality_assessment import get_quality_service
            quality_service = get_quality_service()
            assessment, quality_tokens = quality_service.analyze_call(call_id, transcription)
            if assessment:
                quality_service.save_assessment(call_id, assessment)
        except Exception as e:
            print(f"  ⚠️  Quality assessment skipped: {e}")

        # Add quality tokens to total
        if quality_tokens.get('total_tokens', 0) > 0:
            # Recalculate with quality tokens included
            total_input = input_tokens + quality_tokens.get('input_tokens', 0)
            total_output = output_tokens + quality_tokens.get('output_tokens', 0)
            grand_total = total_input + total_output

            # Recalculate cost with ALL tokens
            input_cost_usd = (total_input / 1_000_000) * INPUT_PRICE_PER_M
            output_cost_usd = (total_output / 1_000_000) * OUTPUT_PRICE_PER_M
            total_cost_usd = input_cost_usd + output_cost_usd
            final_cost_uzs = total_cost_usd * USD_TO_UZS * MARKUP

            # Update with complete token count
            token_count_str = f"{grand_total} ({int(final_cost_uzs)} so'm)"

            cursor.execute("""
                UPDATE calls
                SET token_count = ?
                WHERE id = ?
            """, (token_count_str, call_id))
            conn.commit()

            print(f"   💰 Total tokens (with quality): {token_count_str} (input: {total_input}, output: {total_output})")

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

        # Get call's lead_id and user_id
        cursor.execute("SELECT amocrm_lead_id, user_id FROM calls WHERE id = ?", (call_id,))
        result = cursor.fetchone()

        if not result or not result[0]:
            return  # No lead_id, skip

        lead_id = result[0]
        user_id = result[1]

        # Get analyzed values with amocrm_field_id and data_type
        cursor.execute("""
            SELECT dc.amocrm_field_id, dcv.value, dc.data_type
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

        # Map our data_type to AmoCRM field_type
        type_mapping = {
            "text": "text",
            "number": "numeric",
            "boolean": "checkbox",
            "list": "select",
            "date": "date"
        }

        # Build field_values with field_type
        field_values = [
            {
                "field_id": field_id,
                "value": value,
                "field_type": type_mapping.get(data_type, "text")
            }
            for field_id, value, data_type in values
        ]

        # Sync to AmoCRM using user's token
        amocrm_sync = get_amocrm_sync(user_id=user_id)
        success = amocrm_sync.update_lead_fields(lead_id, field_values)

        if success:
            print(f"  🔄 Synced {len(field_values)} fields to AmoCRM lead {lead_id}")
        else:
            print(f"  ⚠️  Failed to sync to AmoCRM lead {lead_id}")


def sync_call_to_vector_db(call_id: int):
    """
    Sync call to Vector DB with ALL columns as searchable text
    """
    try:
        from backend.vector_db import get_vector_db
    except Exception:
        # Vector DB not available, skip sync
        return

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
        try:
            vdb = get_vector_db()
            success = vdb.add_call(call_id, call_data)

            if success:
                print(f"  📊 Synced call {call_id} to Vector DB")
            else:
                print(f"  ⚠️  Failed to sync call {call_id} to Vector DB")
        except Exception as e:
            print(f"  ⚠️  Vector DB sync skipped: {e}")


async def run_full_analysis(task_id: str, column_id: int, time_range: str):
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
            # Get column and user_id
            cursor.execute("SELECT * FROM dynamic_columns WHERE id = ?", (column_id,))
            column = cursor.fetchone()
            if not column:
                raise Exception(f"Column {column_id} not found")

            col_dict = dict(column)
            user_id = col_dict['user_id']

            list_options = None
            if col_dict.get('list_options'):
                list_options = json.loads(col_dict['list_options'])

            # Get calls in time_range for this user (only conversational)
            query = "SELECT * FROM calls WHERE transcription IS NOT NULL AND user_id = ? AND (is_conversational IS NULL OR is_conversational = 1)"
            params = [user_id]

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

            # Set initial progress to 0% and update total_items
            cursor.execute("""
                UPDATE analysis_tasks
                SET progress = 0, processed_items = 0, total_items = ?
                WHERE id = ?
            """, (total, task_id))
            conn.commit()
            print(f"📊 Starting analysis: 0/{total} calls (0%)")

            ai_service = get_ai_service()

            # ✨ TRUE PARALLEL: Process each call individually in parallel (NO BATCHING!)
            MAX_CONCURRENT = 200  # Process 200 calls at the same time (NO LIMIT!)

            print(f"🚀 Starting TRUE parallel processing: {total} calls with max {MAX_CONCURRENT} concurrent...")

            # Create semaphore to limit concurrency
            semaphore = asyncio.Semaphore(MAX_CONCURRENT)

            # Process single call async
            async def process_single_call_async(call, call_num):
                """Process a single call asynchronously with semaphore"""
                async with semaphore:
                    call_dict = dict(call)
                    call_id = call_dict['id']

                    try:
                        # Run synchronous extraction in thread pool
                        loop = asyncio.get_running_loop()
                        result = await loop.run_in_executor(
                            None,
                            ai_service.extract_dynamic_field,
                            call_dict['transcription'],
                            col_dict['description'],
                            col_dict['data_type'],
                            list_options
                        )

                        # Update progress in real-time (every 10 calls)
                        if call_num % 10 == 0:
                            print(f"  ✅ Processed {call_num}/{total} calls ({int(call_num/total*100)}%)")
                            # Update DB progress for real-time frontend updates
                            with get_db() as progress_conn:
                                progress_cursor = progress_conn.cursor()
                                progress_cursor.execute("""
                                    UPDATE analysis_tasks
                                    SET processed_items = ?, progress = ?
                                    WHERE id = ?
                                """, (call_num, int(call_num/total*100), task_id))
                                progress_conn.commit()

                        return {
                            'success': True,
                            'call_id': call_id,
                            'result': result
                        }

                    except Exception as e:
                        print(f"  ⚠️  Call {call_id} failed: {e}")
                        return {
                            'success': False,
                            'call_id': call_id,
                            'error': str(e)
                        }

            # Execute ALL calls in parallel with concurrency limit
            tasks = [process_single_call_async(call, i+1) for i, call in enumerate(calls)]
            all_results = await asyncio.gather(*tasks)

            # Save results to database
            print(f"💾 Saving {len(all_results)} results to database...")
            for result_data in all_results:
                if result_data['success']:
                    result = result_data['result']
                    cursor.execute("""
                        INSERT OR REPLACE INTO dynamic_column_values
                        (call_id, column_id, value, confidence)
                        VALUES (?, ?, ?, ?)
                    """, (
                        result_data['call_id'],
                        column_id,
                        str(result.get('value')) if result.get('value') is not None else None,
                        result.get('confidence', 0.0)
                    ))
                    processed += 1
                else:
                    # Try one more time for failed call
                    call_id = result_data['call_id']
                    print(f"  🔄 Retrying failed call {call_id}...")
                    call = next((c for c in calls if dict(c)['id'] == call_id), None)
                    if call:
                        call_dict = dict(call)
                        try:
                            result = ai_service.extract_dynamic_field(
                                call_dict['transcription'],
                                col_dict['description'],
                                col_dict['data_type'],
                                list_options
                            )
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
                        except Exception as fallback_error:
                            print(f"  ❌ Failed to process call {call_dict['id']}: {fallback_error}")

            # Commit all results
            conn.commit()

            # Final progress update
            progress = int(processed / total * 100) if total > 0 else 100
            cursor.execute("""
                UPDATE analysis_tasks
                SET progress = ?, processed_items = ?
                WHERE id = ?
            """, (progress, processed, task_id))
            conn.commit()

            print(f"📊 Final: {processed}/{total} calls processed ({progress}%)")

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
            # Use sequential sync to respect rate limits (rate limiter handles throttling)
            print(f"🔄 Syncing {len(calls)} calls to AmoCRM and Vector DB...")

            for call in calls:
                call_id = call['id']
                # Sync to AmoCRM and Vector DB (rate limiter will throttle)
                await asyncio.to_thread(sync_call_to_amocrm, call_id)
                await asyncio.to_thread(sync_call_to_vector_db, call_id)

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
    Groups by user to use correct tokens
    """
    import json
    from backend.amocrm_sync import get_amocrm_sync

    with get_db() as conn:
        cursor = conn.cursor()

        # Get distinct users who have columns without amocrm_field_id
        cursor.execute("""
            SELECT DISTINCT user_id
            FROM dynamic_columns
            WHERE amocrm_field_id IS NULL
        """)

        user_ids = [row[0] for row in cursor.fetchall()]

        if not user_ids:
            print("✅ All columns already synced with AmoCRM")
            return

        print(f"🔄 Syncing columns for {len(user_ids)} users...")

        total_synced = 0

        for user_id in user_ids:
            # Get columns for this user
            cursor.execute("""
                SELECT * FROM dynamic_columns
                WHERE amocrm_field_id IS NULL AND user_id = ?
            """, (user_id,))

            columns_to_sync = cursor.fetchall()

            if not columns_to_sync:
                continue

            print(f"  User {user_id}: {len(columns_to_sync)} columns to sync")

            try:
                # Get user-specific AmoCRM sync service
                amocrm_sync = get_amocrm_sync(user_id=user_id)
            except Exception as e:
                print(f"  ❌ Failed to get AmoCRM sync for user {user_id}: {e}")
                continue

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
                    print(f"    ✅ {col_dict['title']} → AmoCRM field #{amocrm_field_id}")
                else:
                    print(f"    ❌ Failed to sync: {col_dict['title']}")

            print(f"  User {user_id}: Synced {synced_count}/{len(columns_to_sync)} columns")
            total_synced += synced_count

        conn.commit()
        print(f"✅ Synced {synced_count}/{len(columns_to_sync)} columns to AmoCRM")


def sync_calls_to_vector_db():
    """
    Auto-sync all calls to Vector DB on startup
    Only syncs calls that are not yet in vector DB
    """
    try:
        from backend.vector_db import get_vector_db
    except Exception as e:
        print(f"⚠️  Vector DB not available: {e}")
        return

    print("🔄 Syncing calls to Vector DB...")

    try:
        vdb = get_vector_db()
        initial_count = vdb.get_count()
    except Exception as e:
        print(f"⚠️  Vector DB initialization failed: {e}")
        return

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
    """Initialize database and start multi-user call updater"""
    from backend.database import init_database, migrate_old_data
    from backend.call_updater import run_multi_user_updater
    import asyncio

    print("=" * 60)
    print("🚀 Starting Call Analysis API - Multi-User")
    print("=" * 60)

    init_database()
    # migrate_old_data()  # Disabled: using new main.db

    # Initialize ORM tables in cloud PostgreSQL (operators, mobile_recordings, etc.)
    try:
        from backend.db.base import init_db
        await init_db()
    except Exception as e:
        print(f"⚠️  Cloud DB init skipped (tables likely already exist): {e}")

    # Auto-sync columns to AmoCRM - DISABLED
    # AmoCRM sync is now OPTIONAL and controlled by user via UI checkbox
    # sync_columns_to_amocrm()

    print("✅ Backend ready!")
    print("=" * 60)

    # Start memory cleanup scheduler for bot_memory table
    try:
        from backend.routers.execute import cleanup_old_memory
        asyncio.create_task(cleanup_old_memory())
        print("🗑️  Memory cleanup scheduled (30-day TTL)")
    except Exception as e:
        print(f"⚠️  Memory cleanup scheduler error: {e}")

    # Start multi-user call updater in SEPARATE THREAD
    try:
        def run_updater():
            asyncio.run(run_multi_user_updater())

        updater_thread = threading.Thread(target=run_updater, daemon=True)
        updater_thread.start()
        print("🤖 Multi-user call updater started in background (thread)")
    except Exception as e:
        print(f"❌ Failed to start call updater: {e}")
        import traceback
        traceback.print_exc()

    # Start mobile call updater as asyncio task (same event loop as FastAPI)
    try:
        from backend.mobile_updater import run_mobile_updater
        asyncio.create_task(run_mobile_updater())
        print("📱 Mobile call updater started in background (task)")
    except Exception as e:
        print(f"❌ Failed to start mobile updater: {e}")
        import traceback
        traceback.print_exc()

    # Start Instagram daily sync scheduler
    # Check if auto-analysis is disabled
    disable_auto_analysis = os.getenv("DISABLE_AUTO_ANALYSIS", "false").lower() == "true"

    if disable_auto_analysis:
        print("⏸️  Instagram scheduler DISABLED (DISABLE_AUTO_ANALYSIS=true)")
    else:
        try:
            # Wrapper to run async job from sync scheduler in thread
            def run_instagram_sync_job_wrapper():
                """Wrapper to run async Instagram sync from scheduler in thread"""
                def run_sync():
                    asyncio.run(run_instagram_sync_job())

                sync_thread = threading.Thread(target=run_sync, daemon=True)
                sync_thread.start()

            scheduler.add_job(
                run_instagram_sync_job_wrapper,
                trigger=CronTrigger(hour=0, minute=0),  # Daily at 00:00
                id="instagram_daily_sync",
                name="Instagram Daily Sync",
                replace_existing=True
            )
            scheduler.start()
            print("✅ Instagram scheduler started (daily at 00:00)")

            # Run once immediately on startup for testing (in thread)
            def initial_instagram_sync():
                """Run Instagram sync once on startup in thread"""
                import time
                time.sleep(3)  # Wait 3 seconds after startup
                try:
                    asyncio.run(run_instagram_sync_job())
                except Exception as e:
                    print(f"❌ Initial Instagram sync failed: {e}")

            sync_thread = threading.Thread(target=initial_instagram_sync, daemon=True)
            sync_thread.start()

        except Exception as e:
            print(f"❌ Failed to start Instagram scheduler: {e}")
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
    """Stop call updater and schedulers on shutdown"""
    import asyncio

    # Cancel the multi-user background task
    if hasattr(app.state, 'updater_task'):
        app.state.updater_task.cancel()
        try:
            await app.state.updater_task
        except asyncio.CancelledError:
            pass

    print("🛑 Call updater stopped")

    # Stop Instagram scheduler
    try:
        scheduler.shutdown()
        print("🛑 Instagram scheduler stopped")
    except Exception as e:
        print(f"❌ Error stopping Instagram scheduler: {e}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
