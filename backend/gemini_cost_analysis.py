#!/usr/bin/env python3
"""
Gemini Cost Analysis Script
Analyzes all Gemini AI services usage and calculates costs

Services analyzed:
1. Audio Transcription (gemini-2.5-flash/pro with thinking)
2. Column/Field Extraction (gemini-2.5-flash)
3. Quality Assessment (gemini-2.5-flash)
4. Objection Analysis (gemini-2.5-flash)
5. RAG Document Embeddings (text-embedding-004)
6. AI Chat (gemini-2.5-flash/pro/2.0-flash)
7. Icon Generation (gemini-2.5-flash)

Usage:
    python gemini_cost_analysis.py [--days 30] [--format json|csv|text]
"""

import os
import sys
import json
import sqlite3
import argparse
import re
from datetime import datetime, timedelta
from typing import Dict, List, Any, Optional, Tuple
from collections import defaultdict
from dotenv import load_dotenv

load_dotenv()

# =============================================================================
# GOOGLE GEMINI OFFICIAL PRICING (December 2024)
# Source: https://ai.google.dev/pricing
# IMPORTANT: Thinking tokens are INCLUDED in output price (no multiplier needed!)
# =============================================================================

PRICING = {
    # Gemini 2.5 Flash (Standard)
    "gemini-2.5-flash": {
        "input_text_per_1m": 0.30,      # $0.30 per 1M input tokens (text/image/video)
        "input_audio_per_1m": 1.00,     # $1.00 per 1M input tokens (audio)
        "output_per_1m": 2.50,          # $2.50 per 1M output tokens (thinking INCLUDED!)
        "description": "Fast, efficient for text extraction"
    },

    # Gemini 2.5 Pro (Standard, prompts <= 200k)
    "gemini-2.5-pro": {
        "input_text_per_1m": 1.25,      # $1.25 per 1M input tokens
        "input_audio_per_1m": 1.25,     # Same as text for pro
        "output_per_1m": 10.00,         # $10.00 per 1M output tokens (thinking INCLUDED!)
        "description": "Powerful, accurate for audio transcription"
    },

    # Gemini 2.5 Pro (Standard, prompts > 200k)
    "gemini-2.5-pro-long": {
        "input_text_per_1m": 2.50,      # $2.50 per 1M input tokens
        "output_per_1m": 15.00,         # $15.00 per 1M output tokens
        "description": "For long context prompts"
    },

    # Gemini 2.0 Flash
    "gemini-2.0-flash": {
        "input_text_per_1m": 0.10,      # $0.10 per 1M input tokens
        "output_per_1m": 0.40,          # $0.40 per 1M output tokens
        "description": "Fastest model"
    },

    # Text Embedding
    "text-embedding-004": {
        "input_per_1m": 0.15,           # $0.15 per 1M tokens
        "description": "Document embeddings for RAG"
    },

    # Gemini Embedding (new)
    "gemini-embedding-001": {
        "input_per_1m": 0.15,           # $0.15 per 1M tokens
        "description": "Latest embedding model"
    },

    # Audio processing rate
    "audio": {
        "tokens_per_minute": 150,       # ~150 tokens per minute of audio
        "description": "Audio input token estimation"
    }
}

# UZS Exchange Rate
UZS_RATE = 12800  # 1 USD = 12,800 UZS

# =============================================================================
# DATABASE QUERIES
# =============================================================================

def get_db_connection(db_path: str = "main.db") -> sqlite3.Connection:
    """Get database connection with row factory"""
    # Try different paths
    paths_to_try = [
        db_path,
        os.path.join(os.path.dirname(__file__), db_path),
        os.path.join(os.path.dirname(__file__), "..", db_path),
        "/Users/jamshid/Desktop/xanavi/amocrm/backend/main.db"
    ]

    for path in paths_to_try:
        if os.path.exists(path):
            conn = sqlite3.connect(path)
            conn.row_factory = sqlite3.Row
            return conn

    raise FileNotFoundError(f"Database not found. Tried: {paths_to_try}")


def get_call_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get call processing statistics"""
    cutoff_date = datetime.now() - timedelta(days=days)
    cutoff_timestamp = int(cutoff_date.timestamp())

    cursor = conn.cursor()

    # Total calls with transcription
    cursor.execute("""
        SELECT
            COUNT(*) as total_calls,
            COUNT(CASE WHEN transcription IS NOT NULL AND transcription != '' THEN 1 END) as transcribed_calls,
            SUM(CASE WHEN token_count IS NOT NULL THEN 1 ELSE 0 END) as calls_with_tokens,
            AVG(CAST(
                CASE WHEN token_count LIKE '%(%'
                THEN TRIM(SUBSTR(token_count, 1, INSTR(token_count, '(') - 1))
                ELSE token_count END
            AS INTEGER)) as avg_tokens_per_call
        FROM calls
        WHERE created_at >= ?
    """, (cutoff_timestamp,))

    row = cursor.fetchone()

    # Parse token counts and costs from token_count field
    cursor.execute("""
        SELECT token_count
        FROM calls
        WHERE created_at >= ? AND token_count IS NOT NULL
    """, (cutoff_timestamp,))

    total_tokens = 0
    total_cost_uzs = 0
    token_pattern = re.compile(r'(\d+)\s*\((\d+)\s*so\'m\)')

    for row_data in cursor.fetchall():
        if row_data['token_count']:
            match = token_pattern.search(row_data['token_count'])
            if match:
                total_tokens += int(match.group(1))
                total_cost_uzs += int(match.group(2))

    # Note: Duration is not stored in calls table directly
    # We estimate based on average 3 minutes per call

    # Count calls by direction
    cursor.execute("""
        SELECT
            call_direction,
            COUNT(*) as count
        FROM calls
        WHERE created_at >= ?
        GROUP BY call_direction
    """, (cutoff_timestamp,))

    direction_stats = {r['call_direction'] or 'unknown': r['count'] for r in cursor.fetchall()}

    return {
        "total_calls": row['total_calls'] or 0,
        "transcribed_calls": row['transcribed_calls'] or 0,
        "calls_with_tokens": row['calls_with_tokens'] or 0,
        "avg_tokens_per_call": int(row['avg_tokens_per_call'] or 0),
        "total_tokens": total_tokens,
        "total_cost_uzs": total_cost_uzs,
        "total_cost_usd": round(total_cost_uzs / UZS_RATE, 4),
        "direction_stats": direction_stats
    }


def get_quality_assessment_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get quality assessment statistics"""
    cutoff_date = datetime.now() - timedelta(days=days)
    cutoff_timestamp = int(cutoff_date.timestamp())

    cursor = conn.cursor()

    # Get quality columns
    cursor.execute("""
        SELECT id, column_name FROM dynamic_columns
        WHERE is_system = 1 AND column_name LIKE '%_score'
    """)
    score_columns = {r['column_name']: r['id'] for r in cursor.fetchall()}

    if not score_columns:
        return {"total_assessments": 0, "avg_score": 0}

    # Count calls with quality scores
    total_score_col = score_columns.get('total_score')
    if total_score_col:
        cursor.execute("""
            SELECT
                COUNT(DISTINCT dcv.call_id) as total_assessments,
                AVG(CAST(dcv.value AS FLOAT)) as avg_score
            FROM dynamic_column_values dcv
            JOIN calls c ON dcv.call_id = c.id
            WHERE dcv.column_id = ? AND c.created_at >= ?
        """, (total_score_col, cutoff_timestamp))

        row = cursor.fetchone()
        return {
            "total_assessments": row['total_assessments'] or 0,
            "avg_score": round(row['avg_score'] or 0, 1)
        }

    return {"total_assessments": 0, "avg_score": 0}


def get_objection_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get objection analysis statistics"""
    cutoff_date = datetime.now() - timedelta(days=days)

    cursor = conn.cursor()

    # Check if objection_instances table exists
    cursor.execute("""
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='objection_instances'
    """)

    if not cursor.fetchone():
        return {"total_objections": 0, "calls_with_objections": 0, "avg_handling_score": 0}

    cursor.execute("""
        SELECT
            COUNT(*) as total_objections,
            COUNT(DISTINCT call_id) as calls_with_objections,
            AVG(handling_score) as avg_handling_score
        FROM objection_instances
        WHERE analyzed_at >= ?
    """, (cutoff_date.strftime('%Y-%m-%d'),))

    row = cursor.fetchone()
    return {
        "total_objections": row['total_objections'] or 0,
        "calls_with_objections": row['calls_with_objections'] or 0,
        "avg_handling_score": round(row['avg_handling_score'] or 0, 1)
    }


def get_document_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get RAG document processing statistics"""
    cutoff_date = datetime.now() - timedelta(days=days)

    cursor = conn.cursor()

    # Check if documents table exists
    cursor.execute("""
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='documents'
    """)

    if not cursor.fetchone():
        return {"total_documents": 0, "total_chunks": 0, "total_tokens": 0}

    cursor.execute("""
        SELECT
            COUNT(*) as total_documents,
            SUM(num_chunks) as total_chunks,
            SUM(num_tokens) as total_tokens
        FROM documents
        WHERE processing_status = 'completed'
        AND upload_date >= ?
    """, (cutoff_date.strftime('%Y-%m-%d'),))

    row = cursor.fetchone()
    return {
        "total_documents": row['total_documents'] or 0,
        "total_chunks": row['total_chunks'] or 0,
        "total_tokens": row['total_tokens'] or 0
    }


def get_column_extraction_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get dynamic column extraction statistics"""
    cutoff_date = datetime.now() - timedelta(days=days)
    cutoff_timestamp = int(cutoff_date.timestamp())

    cursor = conn.cursor()

    # Get total columns per user
    cursor.execute("""
        SELECT
            COUNT(DISTINCT dc.id) as total_columns,
            COUNT(DISTINCT dc.user_id) as total_users,
            COUNT(dcv.id) as total_extractions
        FROM dynamic_columns dc
        LEFT JOIN dynamic_column_values dcv ON dc.id = dcv.column_id
        LEFT JOIN calls c ON dcv.call_id = c.id
        WHERE dc.is_active = 1
        AND (c.created_at >= ? OR c.created_at IS NULL)
    """, (cutoff_timestamp,))

    row = cursor.fetchone()
    return {
        "total_columns": row['total_columns'] or 0,
        "total_users": row['total_users'] or 0,
        "total_extractions": row['total_extractions'] or 0
    }


def get_chat_stats(conn: sqlite3.Connection, days: int) -> Dict[str, Any]:
    """Get AI chat statistics (if chat_logs table exists)"""
    cursor = conn.cursor()

    # Check if chat_logs table exists
    cursor.execute("""
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='chat_logs'
    """)

    if not cursor.fetchone():
        return {"total_chats": 0, "total_messages": 0}

    cutoff_date = datetime.now() - timedelta(days=days)

    cursor.execute("""
        SELECT
            COUNT(DISTINCT session_id) as total_chats,
            COUNT(*) as total_messages,
            SUM(input_tokens) as total_input_tokens,
            SUM(output_tokens) as total_output_tokens
        FROM chat_logs
        WHERE created_at >= ?
    """, (cutoff_date.strftime('%Y-%m-%d'),))

    row = cursor.fetchone()
    return {
        "total_chats": row['total_chats'] or 0,
        "total_messages": row['total_messages'] or 0,
        "total_input_tokens": row['total_input_tokens'] or 0,
        "total_output_tokens": row['total_output_tokens'] or 0
    }


# =============================================================================
# COST CALCULATIONS
# =============================================================================

def calculate_transcription_cost(
    num_calls: int,
    avg_duration_minutes: float = 3.0,
    model: str = "gemini-2.5-flash",
    is_audio: bool = True
) -> Dict[str, float]:
    """
    Calculate audio transcription costs (OFFICIAL PRICING - thinking INCLUDED!)

    Args:
        num_calls: Number of calls transcribed
        avg_duration_minutes: Average call duration in minutes
        model: Model used (gemini-2.5-flash or gemini-2.5-pro)
        is_audio: Whether input is audio (higher price) or text
    """
    pricing = PRICING[model]
    tokens_per_minute = PRICING["audio"]["tokens_per_minute"]

    # Calculate input tokens (audio)
    total_audio_minutes = num_calls * avg_duration_minutes
    input_tokens = int(total_audio_minutes * tokens_per_minute)

    # Estimate output tokens (transcription text ~500 tokens per 3 min)
    # Note: thinking tokens are INCLUDED in output pricing (no separate multiplier!)
    output_tokens = int(num_calls * 500 * (avg_duration_minutes / 3))

    # Use audio input price for audio transcription
    input_price = pricing["input_audio_per_1m"] if is_audio else pricing["input_text_per_1m"]
    output_price = pricing["output_per_1m"]  # Thinking already included!

    input_cost = (input_tokens / 1_000_000) * input_price
    output_cost = (output_tokens / 1_000_000) * output_price

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 4),
        "output_cost_usd": round(output_cost, 4),
        "total_cost_usd": round(input_cost + output_cost, 4),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model,
        "is_audio": is_audio
    }


def calculate_extraction_cost(
    num_extractions: int,
    avg_transcription_tokens: int = 2000,
    avg_columns: int = 10,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """
    Calculate column extraction costs (OFFICIAL PRICING)

    Args:
        num_extractions: Number of extraction operations
        avg_transcription_tokens: Average tokens per transcription
        avg_columns: Average columns extracted per call
        model: Model used
    """
    pricing = PRICING[model]

    # Input: transcription + prompt (~500 tokens for column descriptions)
    input_tokens = num_extractions * (avg_transcription_tokens + 500)

    # Output: ~50 tokens per column (JSON response)
    output_tokens = num_extractions * avg_columns * 50

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 4),
        "output_cost_usd": round(output_cost, 4),
        "total_cost_usd": round(input_cost + output_cost, 4),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


def calculate_quality_cost(
    num_assessments: int,
    avg_transcription_tokens: int = 2000,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """Calculate quality assessment costs (OFFICIAL PRICING)"""
    pricing = PRICING[model]

    # Input: transcription + detailed prompt (~800 tokens)
    input_tokens = num_assessments * (avg_transcription_tokens + 800)

    # Output: detailed JSON response (~400 tokens)
    output_tokens = num_assessments * 400

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 4),
        "output_cost_usd": round(output_cost, 4),
        "total_cost_usd": round(input_cost + output_cost, 4),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


def calculate_objection_cost(
    num_analyses: int,
    avg_transcription_tokens: int = 2000,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """Calculate objection analysis costs (OFFICIAL PRICING)"""
    pricing = PRICING[model]

    # Input: transcription + analysis prompt (~600 tokens)
    input_tokens = num_analyses * (avg_transcription_tokens + 600)

    # Output: JSON with objections (~200 tokens)
    output_tokens = num_analyses * 200

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 4),
        "output_cost_usd": round(output_cost, 4),
        "total_cost_usd": round(input_cost + output_cost, 4),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


def calculate_embedding_cost(
    total_tokens: int,
    model: str = "text-embedding-004"
) -> Dict[str, float]:
    """Calculate text embedding costs (OFFICIAL PRICING: $0.15 per 1M tokens)"""
    pricing = PRICING.get(model, PRICING["text-embedding-004"])

    # $0.15 per 1M tokens
    cost = (total_tokens / 1_000_000) * pricing["input_per_1m"]

    return {
        "total_tokens": total_tokens,
        "total_cost_usd": round(cost, 6),
        "total_cost_uzs": int(cost * UZS_RATE),
        "model": model
    }


def calculate_chat_cost(
    input_tokens: int,
    output_tokens: int,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """Calculate AI chat costs (OFFICIAL PRICING)"""
    pricing = PRICING.get(model, PRICING["gemini-2.5-flash"])

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 4),
        "output_cost_usd": round(output_cost, 4),
        "total_cost_usd": round(input_cost + output_cost, 4),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


def calculate_icon_generation_cost(
    num_icons: int,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """Calculate icon generation costs (OFFICIAL PRICING)"""
    pricing = PRICING[model]

    # Input: ~200 tokens per icon prompt
    input_tokens = num_icons * 200

    # Output: ~20 tokens (just icon name)
    output_tokens = num_icons * 20

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 6),
        "output_cost_usd": round(output_cost, 6),
        "total_cost_usd": round(input_cost + output_cost, 6),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


def calculate_prompt_improvement_cost(
    num_prompts: int,
    model: str = "gemini-2.5-flash"
) -> Dict[str, float]:
    """Calculate prompt improvement costs (ai_service.improve_prompt)"""
    pricing = PRICING[model]

    # Input: ~300 tokens per prompt (original + instructions)
    input_tokens = num_prompts * 300

    # Output: ~100 tokens (improved prompt)
    output_tokens = num_prompts * 100

    input_cost = (input_tokens / 1_000_000) * pricing["input_text_per_1m"]
    output_cost = (output_tokens / 1_000_000) * pricing["output_per_1m"]

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_cost_usd": round(input_cost, 6),
        "output_cost_usd": round(output_cost, 6),
        "total_cost_usd": round(input_cost + output_cost, 6),
        "total_cost_uzs": int((input_cost + output_cost) * UZS_RATE),
        "model": model
    }


# =============================================================================
# REPORT GENERATION
# =============================================================================

def generate_report(days: int = 30, output_format: str = "text") -> str:
    """
    Generate comprehensive cost analysis report

    Args:
        days: Number of days to analyze
        output_format: "text", "json", or "csv"
    """
    print(f"\n{'='*70}")
    print(f"GEMINI COST ANALYSIS - Last {days} days")
    print(f"{'='*70}\n")

    try:
        conn = get_db_connection()
    except FileNotFoundError as e:
        return f"Error: {e}"

    # Gather statistics
    call_stats = get_call_stats(conn, days)
    quality_stats = get_quality_assessment_stats(conn, days)
    objection_stats = get_objection_stats(conn, days)
    document_stats = get_document_stats(conn, days)
    column_stats = get_column_extraction_stats(conn, days)
    chat_stats = get_chat_stats(conn, days)

    conn.close()

    # Calculate costs for each service
    # 1. Transcription (using recorded token_count from DB)
    transcription_cost = {
        "from_db": {
            "total_tokens": call_stats["total_tokens"],
            "total_cost_uzs": call_stats["total_cost_uzs"],
            "total_cost_usd": call_stats["total_cost_usd"]
        },
        "estimated": calculate_transcription_cost(
            num_calls=call_stats["transcribed_calls"],
            avg_duration_minutes=3.0,
            model="gemini-2.5-flash",
            is_audio=True
        )
    }

    # 2. Quality Assessment
    quality_cost = calculate_quality_cost(
        num_assessments=quality_stats["total_assessments"],
        model="gemini-2.5-flash"
    )

    # 3. Objection Analysis
    objection_cost = calculate_objection_cost(
        num_analyses=objection_stats["calls_with_objections"],
        model="gemini-2.5-flash"
    )

    # 4. Document Embeddings
    embedding_cost = calculate_embedding_cost(
        total_tokens=document_stats["total_tokens"]
    )

    # 5. Column Extraction (included in transcription cost via batch processing)
    extraction_cost = calculate_extraction_cost(
        num_extractions=call_stats["transcribed_calls"],
        avg_columns=column_stats["total_columns"] // max(column_stats["total_users"], 1)
    )

    # 6. Chat
    chat_cost = calculate_chat_cost(
        input_tokens=chat_stats.get("total_input_tokens", 0),
        output_tokens=chat_stats.get("total_output_tokens", 0)
    )

    # Build report data
    report = {
        "period": {
            "days": days,
            "start_date": (datetime.now() - timedelta(days=days)).strftime('%Y-%m-%d'),
            "end_date": datetime.now().strftime('%Y-%m-%d')
        },
        "services": {
            "1_transcription": {
                "name": "Audio Transcription + Column Extraction",
                "description": "Transcribes audio, extracts columns, quality scores in single request",
                "model": "gemini-2.5-flash (with thinking)",
                "stats": {
                    "total_calls": call_stats["total_calls"],
                    "transcribed_calls": call_stats["transcribed_calls"],
                    "avg_tokens_per_call": call_stats["avg_tokens_per_call"]
                },
                "cost": transcription_cost["from_db"],
                "cost_estimated": transcription_cost["estimated"]
            },
            "2_quality_assessment": {
                "name": "Quality Assessment",
                "description": "Analyzes 5 sales blocks (100 points)",
                "model": "gemini-2.5-flash",
                "stats": {
                    "total_assessments": quality_stats["total_assessments"],
                    "avg_score": quality_stats["avg_score"]
                },
                "cost": quality_cost,
                "note": "Included in transcription batch request"
            },
            "3_objection_analysis": {
                "name": "Objection Analysis",
                "description": "Detects and categorizes customer objections",
                "model": "gemini-2.5-flash",
                "stats": {
                    "total_objections": objection_stats["total_objections"],
                    "calls_with_objections": objection_stats["calls_with_objections"],
                    "avg_handling_score": objection_stats["avg_handling_score"]
                },
                "cost": objection_cost
            },
            "4_document_embeddings": {
                "name": "RAG Document Embeddings",
                "description": "Generates embeddings for knowledge base documents",
                "model": "text-embedding-004",
                "stats": {
                    "total_documents": document_stats["total_documents"],
                    "total_chunks": document_stats["total_chunks"],
                    "total_tokens": document_stats["total_tokens"]
                },
                "cost": embedding_cost
            },
            "5_ai_chat": {
                "name": "AI Chat",
                "description": "Interactive chat with tools",
                "model": "gemini-2.5-flash",
                "stats": {
                    "total_chats": chat_stats["total_chats"],
                    "total_messages": chat_stats["total_messages"]
                },
                "cost": chat_cost
            }
        },
        "totals": {
            "total_cost_usd": round(
                transcription_cost["from_db"]["total_cost_usd"] +
                objection_cost["total_cost_usd"] +
                embedding_cost["total_cost_usd"] +
                chat_cost["total_cost_usd"],
                4
            ),
            "total_cost_uzs": (
                transcription_cost["from_db"]["total_cost_uzs"] +
                objection_cost["total_cost_uzs"] +
                embedding_cost["total_cost_uzs"] +
                chat_cost["total_cost_uzs"]
            )
        },
        "pricing_reference": PRICING
    }

    # Format output
    if output_format == "json":
        return json.dumps(report, indent=2, ensure_ascii=False)

    elif output_format == "csv":
        lines = ["Service,Model,Calls/Docs,Tokens,Cost USD,Cost UZS"]
        lines.append(f"Transcription,gemini-2.5-flash,{call_stats['transcribed_calls']},{call_stats['total_tokens']},{transcription_cost['from_db']['total_cost_usd']},{transcription_cost['from_db']['total_cost_uzs']}")
        lines.append(f"Quality,gemini-2.5-flash,{quality_stats['total_assessments']},{quality_cost['total_tokens']},{quality_cost['total_cost_usd']},{quality_cost['total_cost_uzs']}")
        lines.append(f"Objections,gemini-2.5-flash,{objection_stats['calls_with_objections']},{objection_cost['total_tokens']},{objection_cost['total_cost_usd']},{objection_cost['total_cost_uzs']}")
        lines.append(f"Embeddings,text-embedding-004,{document_stats['total_documents']},{document_stats['total_tokens']},{embedding_cost['total_cost_usd']},{embedding_cost['total_cost_uzs']}")
        lines.append(f"Chat,gemini-2.5-flash,{chat_stats['total_messages']},{chat_cost['total_tokens']},{chat_cost['total_cost_usd']},{chat_cost['total_cost_uzs']}")
        lines.append(f"TOTAL,,,{report['totals']['total_cost_usd']},{report['totals']['total_cost_uzs']}")
        return "\n".join(lines)

    else:  # text format
        output = []
        output.append(f"Period: {report['period']['start_date']} to {report['period']['end_date']} ({days} days)")
        output.append("")

        output.append("=" * 70)
        output.append("GEMINI SERVICES BREAKDOWN")
        output.append("=" * 70)

        # 1. Transcription
        output.append("")
        output.append("1. AUDIO TRANSCRIPTION + COLUMN EXTRACTION")
        output.append("-" * 50)
        output.append(f"   Model: gemini-2.5-flash (thinking included in output price)")
        output.append(f"   Total Calls: {call_stats['total_calls']:,}")
        output.append(f"   Transcribed: {call_stats['transcribed_calls']:,}")
        output.append(f"   Avg Tokens/Call: {call_stats['avg_tokens_per_call']:,}")
        output.append(f"   Total Tokens: {call_stats['total_tokens']:,}")
        output.append(f"   Cost: ${transcription_cost['from_db']['total_cost_usd']:.4f} ({transcription_cost['from_db']['total_cost_uzs']:,} so'm)")

        # 2. Quality
        output.append("")
        output.append("2. QUALITY ASSESSMENT")
        output.append("-" * 50)
        output.append(f"   Model: gemini-2.5-flash")
        output.append(f"   Assessments: {quality_stats['total_assessments']:,}")
        output.append(f"   Avg Score: {quality_stats['avg_score']}/100")
        output.append(f"   Note: Included in batch transcription request")

        # 3. Objections
        output.append("")
        output.append("3. OBJECTION ANALYSIS")
        output.append("-" * 50)
        output.append(f"   Model: gemini-2.5-flash")
        output.append(f"   Calls Analyzed: {objection_stats['calls_with_objections']:,}")
        output.append(f"   Objections Found: {objection_stats['total_objections']:,}")
        output.append(f"   Avg Handling Score: {objection_stats['avg_handling_score']}/100")
        output.append(f"   Est. Cost: ${objection_cost['total_cost_usd']:.4f} ({objection_cost['total_cost_uzs']:,} so'm)")

        # 4. Embeddings
        output.append("")
        output.append("4. RAG DOCUMENT EMBEDDINGS")
        output.append("-" * 50)
        output.append(f"   Model: text-embedding-004")
        output.append(f"   Documents: {document_stats['total_documents']:,}")
        output.append(f"   Chunks: {document_stats['total_chunks']:,}")
        output.append(f"   Tokens: {document_stats['total_tokens']:,}")
        output.append(f"   Cost: ${embedding_cost['total_cost_usd']:.6f} ({embedding_cost['total_cost_uzs']:,} so'm)")

        # 5. Chat
        output.append("")
        output.append("5. AI CHAT")
        output.append("-" * 50)
        output.append(f"   Model: gemini-2.5-flash")
        output.append(f"   Sessions: {chat_stats['total_chats']:,}")
        output.append(f"   Messages: {chat_stats['total_messages']:,}")
        output.append(f"   Cost: ${chat_cost['total_cost_usd']:.4f} ({chat_cost['total_cost_uzs']:,} so'm)")

        # Totals
        output.append("")
        output.append("=" * 70)
        output.append("TOTAL COSTS")
        output.append("=" * 70)
        output.append(f"   Total: ${report['totals']['total_cost_usd']:.4f} ({report['totals']['total_cost_uzs']:,} so'm)")
        output.append(f"   Daily Average: ${report['totals']['total_cost_usd']/days:.4f} ({int(report['totals']['total_cost_uzs']/days):,} so'm/day)")
        output.append(f"   Monthly Estimate: ${report['totals']['total_cost_usd']*30/days:.2f} ({int(report['totals']['total_cost_uzs']*30/days):,} so'm/month)")

        # Pricing reference
        output.append("")
        output.append("=" * 70)
        output.append("GOOGLE GEMINI OFFICIAL PRICING (Dec 2024)")
        output.append("Source: https://ai.google.dev/pricing")
        output.append("=" * 70)
        output.append("")
        output.append("gemini-2.5-flash:")
        output.append("   Input (text/image):  $0.30 / 1M tokens")
        output.append("   Input (audio):       $1.00 / 1M tokens")
        output.append("   Output + Thinking:   $2.50 / 1M tokens")
        output.append("")
        output.append("gemini-2.5-pro (prompts <= 200k):")
        output.append("   Input:               $1.25 / 1M tokens")
        output.append("   Output + Thinking:   $10.00 / 1M tokens")
        output.append("")
        output.append("gemini-2.5-pro (prompts > 200k):")
        output.append("   Input:               $2.50 / 1M tokens")
        output.append("   Output + Thinking:   $15.00 / 1M tokens")
        output.append("")
        output.append("text-embedding-004:")
        output.append("   Input:               $0.15 / 1M tokens")
        output.append("")
        output.append("MUHIM: Thinking tokens OUTPUT narxiga kiritilgan!")
        output.append("       Alohida multiplier kerak EMAS!")
        output.append("")
        output.append(f"Exchange Rate: 1 USD = {UZS_RATE:,} UZS")

        return "\n".join(output)


# =============================================================================
# MAIN
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="Gemini Cost Analysis")
    parser.add_argument("--days", type=int, default=30, help="Number of days to analyze")
    parser.add_argument("--format", choices=["text", "json", "csv"], default="text", help="Output format")
    parser.add_argument("--output", type=str, help="Output file path (optional)")

    args = parser.parse_args()

    report = generate_report(days=args.days, output_format=args.format)

    if args.output:
        with open(args.output, 'w', encoding='utf-8') as f:
            f.write(report)
        print(f"Report saved to: {args.output}")
    else:
        print(report)


if __name__ == "__main__":
    main()
