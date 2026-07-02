#!/usr/bin/env python3
"""
Pydantic schemas for request/response validation
"""

from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from enum import Enum


class DataType(str, Enum):
    """Dynamic column data types"""
    text = "text"
    number = "number"
    boolean = "boolean"
    list = "list"
    date = "date"


class TimeRange(str, Enum):
    """Time ranges for analysis"""
    one_day = "1day"
    three_days = "3days"
    one_week = "1week"
    one_month = "1month"
    all = "all"


# ============================================================================
# Calls
# ============================================================================

class CallResponse(BaseModel):
    """Call with dynamic columns"""
    id: int
    amocrm_lead_id: Optional[str] = None
    created_at: Optional[str] = None
    call_created_at: Optional[int] = None
    audio_url: Optional[str] = None
    transcription: Optional[str] = None

    # Statik fields
    phone_number: Optional[str] = None
    responsible_user_id: Optional[int] = None
    operator_name: Optional[str] = None
    token_count: Optional[str] = None  # Format: "1209 (120 so'm)"
    source_type: Optional[str] = "call"  # 'call' or 'instagram'
    call_direction: Optional[str] = None  # 'incoming' or 'outgoing'
    response_time: Optional[int] = None  # Operator response time in seconds

    # Dinamik columnlar
    dynamic_columns: Dict[str, Any] = {}


class CallCreate(BaseModel):
    """Create new call - Only static fields, all analysis fields are dynamic"""
    amocrm_lead_id: str
    created_at: Optional[int] = None
    call_created_at: Optional[int] = None
    audio_url: Optional[str] = None
    transcription: str
    phone_number: Optional[str] = None


class PaginatedCallsResponse(BaseModel):
    """Paginated calls response"""
    data: List[CallResponse]
    total: int
    page: int
    limit: int
    total_pages: int


# ============================================================================
# Dynamic Columns
# ============================================================================

class ColumnCreate(BaseModel):
    """Create dynamic column"""
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(..., min_length=1)
    data_type: DataType
    list_options: Optional[List[str]] = None
    number_format: Optional[str] = 'plain'  # Number format: plain, currency, percentage, decimal, integer


class ColumnUpdate(BaseModel):
    """Update column (title, description, icon, color)"""
    title: Optional[str] = Field(None, min_length=1)
    description: Optional[str] = Field(None, min_length=1)
    icon: Optional[str] = None
    color: Optional[str] = None


class ColumnResponse(BaseModel):
    """Dynamic column response"""
    id: int
    column_name: str
    title: str
    title_en: Optional[str] = None  # English title
    title_ru: Optional[str] = None  # Russian title
    title_uz: Optional[str] = None  # Uzbek title
    description: str
    summary_en: Optional[str] = None  # Short 3-4 word description for tooltip (English)
    summary_ru: Optional[str] = None  # Short 3-4 word description for tooltip (Russian)
    summary_uz: Optional[str] = None  # Short 3-4 word description for tooltip (Uzbek)
    data_type: str
    list_options: Optional[List[str]] = None
    number_format: Optional[str] = 'plain'  # Number format: plain, currency, percentage, decimal, integer
    actual_values: Optional[List[str]] = None  # Actual unique values from DB (for boolean/list filters)
    is_active: bool
    is_system: bool = False  # System columns cannot be edited/deleted
    created_at: Optional[str] = None
    amocrm_field_id: Optional[int] = None  # AmoCRM custom field ID
    icon: Optional[str] = None  # Icon name (e.g., "solar:user-outline")
    color: Optional[str] = None  # Hex color (e.g., "#3b82f6")
    mention_type: Optional[str] = 'single'  # Mention type: single, context, analytical
    analyzed_calls: int = 0  # Nechta call analiz qilingan


# ============================================================================
# Test Workflow
# ============================================================================

class TestCallResult(BaseModel):
    """Single test call result"""
    call_id: int
    phone_number: Optional[str] = None
    transcription_preview: str  # First 150 chars
    transcription: str  # Full transcription for chat display
    extracted_value: Any
    confidence: float


class TestResponse(BaseModel):
    """Test on 3 random calls"""
    test_calls: List[TestCallResult]


# ============================================================================
# Analysis
# ============================================================================

class AnalyzeRequest(BaseModel):
    """Start full analysis"""
    time_range: TimeRange


class AnalyzeResponse(BaseModel):
    """Analysis started response"""
    task_id: str
    status: str
    time_range: str
    estimated_calls: int


class TaskResponse(BaseModel):
    """Task progress"""
    id: str  # Changed from task_id to match DB
    status: str  # pending, running, completed, failed
    progress: int = 0  # 0-100
    processed_items: int = 0
    total_items: int = 0
    result: Optional[Dict[str, Any]] = None


# ============================================================================
# Statistics
# ============================================================================

class StatsResponse(BaseModel):
    """Statistics response"""
    total: Dict[str, int] = {
        "incoming": 0,
        "outgoing": 0,
        "attended": 0
    }
    weekly: Dict[str, int] = {
        "incoming": 0,
        "outgoing": 0,
        "attended": 0
    }
    total_calls: int = 0
    analyzed_calls: int = 0
    total_columns: int = 0
    total_active_columns: int = 0
    total_analyzed_values: int = 0
    weekly_calls: List[int] = []  # Last 7 days (Mon-Sun) call counts
    monthly_calls: List[int] = []  # Last 4 weeks call counts
    weekly_incoming: int = 0  # Clients with decision=True this week
    weekly_incoming_daily: List[int] = []  # Daily incoming counts (Mon-Sun)
    weekly_conversion: int = 0  # Weekly conversion % (Mon-Sun)
    monthly_conversion: int = 0  # Monthly conversion % (last 30 days)
    conversion_trend: List[int] = []  # 10 points, each 3 days, conversion %


# ============================================================================
# Authentication
# ============================================================================

class RegisterRequest(BaseModel):
    """User registration — username is optional, auto-extracted from AmoCRM token (subdomain)"""
    password: str
    amocrm_token: str
    username: Optional[str] = None


class DemoRegisterRequest(BaseModel):
    """Demo user registration - local folder instead of AmoCRM"""
    username: str
    password: str
    folder_path: str  # Path to audio files folder


class RegisterResponse(BaseModel):
    """Registration response"""
    user_id: int
    username: str
    token: str


class DemoRegisterResponse(BaseModel):
    """Demo registration response"""
    user_id: int
    username: str
    token: str
    total_files: int
    message: str


class LoginRequest(BaseModel):
    """Login request"""
    username: str
    password: str


class LoginResponse(BaseModel):
    """Login response"""
    user_id: int
    username: str
    token: str
    role: str = "user"  # "user" or "operator"


class UserResponse(BaseModel):
    """Current user info"""
    id: int
    username: str
    amocrm_domain: Optional[str] = None


# ============================================================================
# Operators
# ============================================================================

class OperatorResponse(BaseModel):
    """Operator (user) from AmoCRM"""
    id: int
    name: str
    email: Optional[str] = None
    lang: Optional[str] = None
    call_count: Optional[int] = 0


class OperatorMetric(BaseModel):
    """Single metric for an operator"""
    column_name: str
    column_title: str
    summary_en: Optional[str] = None  # English summary for tooltip
    summary_ru: Optional[str] = None  # Russian summary for tooltip
    summary_uz: Optional[str] = None  # Uzbek summary for tooltip
    title_en: Optional[str] = None  # English title
    title_ru: Optional[str] = None  # Russian title
    title_uz: Optional[str] = None  # Uzbek title
    data_type: str
    value: Any  # Can be number (avg), string (percentage or top values), None
    is_system: bool = False  # System columns can be localized


class OperatorAnalytics(BaseModel):
    """Analytics for a single operator"""
    operator_id: int
    operator_name: str
    total_calls: int
    metrics: List[OperatorMetric]


class OperatorsAnalyticsResponse(BaseModel):
    """Response with all operators analytics"""
    operators: List[OperatorAnalytics]


# ============================================================================
# Quality Assessment
# ============================================================================

class QualityAssessmentResponse(BaseModel):
    """Quality assessment for a single call"""
    id: int
    call_id: int
    total_score: float  # 0-100
    opening_score: float  # 0-10
    discovery_score: float  # 0-25
    presentation_score: float  # 0-30
    objection_score: float  # 0-20
    closing_score: float  # 0-15

    # Call info
    phone_number: Optional[str] = None
    created_at: Optional[str] = None
    analyzed_at: int

    # Detailed data (optional, for modal/details)
    opening_data: Optional[Dict[str, Any]] = None
    discovery_data: Optional[Dict[str, Any]] = None
    presentation_data: Optional[Dict[str, Any]] = None
    objection_data: Optional[Dict[str, Any]] = None
    closing_data: Optional[Dict[str, Any]] = None
    top_strengths: Optional[List[str]] = None
    top_improvements: Optional[List[str]] = None


class PaginatedQualityAssessmentsResponse(BaseModel):
    """Paginated quality assessments response"""
    data: List[QualityAssessmentResponse]
    total: int
    page: int
    limit: int
    total_pages: int


# ============================================================================
# Dashboard Analytics
# ============================================================================

class TrendData(BaseModel):
    """Trend comparison with previous period"""
    min: Optional[float] = None
    max: Optional[float] = None
    avg: Optional[float] = None
    std: Optional[float] = None  # Trend for standard deviation


class NumberColumnStats(BaseModel):
    """Statistics for number column"""
    column_name: str
    title: str
    title_en: Optional[str] = None
    title_ru: Optional[str] = None
    title_uz: Optional[str] = None
    min: float
    max: float
    avg: float
    std: float
    trends: Optional[TrendData] = None
    is_system: bool = False
    icon: Optional[str] = None
    color: Optional[str] = None


class ListOptionStats(BaseModel):
    """Statistics for single list option"""
    label: str
    count: int
    percentage: float
    trend: Optional[float] = None


class ListColumnStats(BaseModel):
    """Statistics for list column"""
    column_name: str
    title: str
    title_en: Optional[str] = None
    title_ru: Optional[str] = None
    title_uz: Optional[str] = None
    options: List[ListOptionStats]
    is_system: bool = False
    icon: Optional[str] = None
    color: Optional[str] = None


class BooleanColumnStats(BaseModel):
    """Statistics for boolean column"""
    column_name: str
    title: str
    title_en: Optional[str] = None
    title_ru: Optional[str] = None
    title_uz: Optional[str] = None
    yes_count: int
    no_count: int
    yes_percentage: float
    no_percentage: float
    yes_trend: Optional[float] = None
    no_trend: Optional[float] = None
    is_system: bool = False
    icon: Optional[str] = None
    color: Optional[str] = None


class TextColumnStats(BaseModel):
    """Statistics for text column - shows all unique values"""
    column_name: str
    title: str
    title_en: Optional[str] = None
    title_ru: Optional[str] = None
    title_uz: Optional[str] = None
    options: List[ListOptionStats]  # All unique text values with counts
    is_system: bool = False
    icon: Optional[str] = None
    color: Optional[str] = None


class DashboardStatsResponse(BaseModel):
    """Dashboard statistics response"""
    total_calls: int
    date_range: Optional[Dict[str, int]] = None  # {start: timestamp, end: timestamp} or None for "All time"
    number_columns: List[NumberColumnStats]
    boolean_columns: List[BooleanColumnStats]
    list_columns: List[ListColumnStats]
    text_columns: List[TextColumnStats]


# ============================================================================
# AI Chat
# ============================================================================

class ChatRequest(BaseModel):
    """Chat message from user"""
    message: str = Field(..., min_length=1, max_length=1000)


class ChatFilters(BaseModel):
    """Parsed filters from user question - for URL parameter mapping"""
    operator_name: Optional[str] = None  # Operator to filter (for search param)
    column_name: Optional[str] = None    # Single column name (if applicable)
    time_filter: Optional[str] = None    # "today", "yesterday", "this_week", "last_week", "this_month", "custom"
    start_date: Optional[str] = None     # Custom range start (YYYY-MM-DD)
    end_date: Optional[str] = None       # Custom range end (YYYY-MM-DD)
    is_filterable: bool = False          # True if can be mapped to URL filters


class ChatResponse(BaseModel):
    """Chat response to user"""
    response: str
    filters: Optional[ChatFilters] = None
    data: Optional[Dict[str, Any]] = None


# ============================================================================
# Transcription AI Chat (per-call conversation)
# ============================================================================

class TranscriptionChatMessage(BaseModel):
    """Single message in transcription chat history"""
    role: str  # "user" or "assistant"
    content: str

class ObjectionContext(BaseModel):
    """Context about an objection from the objections page"""
    category: Optional[str] = None  # Objection category (e.g., "Time", "Price")
    score: Optional[int] = None  # Handling score (0-100)
    resolved: Optional[bool] = None  # Whether objection was resolved

class TranscriptionChatRequest(BaseModel):
    """Request for transcription chat"""
    message: str = Field(..., min_length=1, max_length=2000)
    history: Optional[List[TranscriptionChatMessage]] = []  # Previous messages in conversation
    objection_context: Optional[ObjectionContext] = None  # Context from objections page

class TranscriptionChatResponse(BaseModel):
    """Response from transcription chat AI"""
    response: str  # AI response with [HH:MM] timestamp links
    tokens_used: Optional[int] = None
    cost_uzs: Optional[int] = None


# ============================================================================
# MESSAGE ANALYSIS (Per-message analysis for transcription modal)
# ============================================================================

class MessageAnalysisItem(BaseModel):
    """Single analysis item for a message"""
    type: str  # "objection", "correct", "incorrect", "recommendation", "insight"
    text: str  # Analysis text
    category: Optional[str] = None  # For objections: PRICE, TIME, etc.
    severity: Optional[str] = None  # "high", "medium", "low"


class MessageAnalysis(BaseModel):
    """Analysis for a single message in transcription"""
    message_index: int  # Index of the message in transcription
    speaker: str  # "client" or "operator"
    timestamp: Optional[str] = None  # Message timestamp if available
    analyses: List[MessageAnalysisItem] = []  # List of analysis items


class ObjectionMatch(BaseModel):
    """Match between message and existing objection in DB"""
    message_index: int
    objection_id: int
    category: str
    objection_text: str
    handling_score: Optional[int] = None
    was_resolved: Optional[bool] = None


class MessageAnalysisResponse(BaseModel):
    """Response from message analysis endpoint"""
    message_analyses: List[MessageAnalysis] = []
    objection_matches: List[ObjectionMatch] = []  # Matches with existing objections
    tokens_used: Optional[int] = None
    cost_uzs: Optional[int] = None
