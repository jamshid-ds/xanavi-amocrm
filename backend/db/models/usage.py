"""
Usage Models

Usage logs, AI usage logs, and invoices.
"""

from datetime import datetime, date
from typing import Optional, Any, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Float, Date, ForeignKey, Index, DateTime, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.call import Call
    from backend.db.models.analysis import AnalysisRule


class UsageLog(Base):
    """
    Usage log for billing.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        call_id: Associated call ID
        rule_id: Analysis rule ID
        action_type: 'transcription', 'quality_assessment', 'objection_analysis'
        call_duration_seconds: Call duration in seconds
        call_duration_minutes: Call duration in minutes
        unit_price: Price per unit
        quantity: Quantity (minutes for transcription, 1 for others)
        cost_usd: Total cost in USD
        cost_uzs: Total cost in UZS
        operator_id: Operator ID
        operator_name: Operator name
        model_used: Model used
    """

    __tablename__ = "usage_logs"

    __table_args__ = (
        Index('idx_usage_logs_user', 'user_id'),
        Index('idx_usage_logs_created', 'created_at'),
        Index('idx_usage_logs_action', 'action_type'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    call_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('calls.id', ondelete='SET NULL'),
        nullable=True
    )
    rule_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('analysis_rules.id', ondelete='SET NULL'),
        nullable=True
    )

    # Action details
    action_type: Mapped[str] = mapped_column(String(50), nullable=False)

    # Duration
    call_duration_seconds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    call_duration_minutes: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Pricing
    unit_price: Mapped[float] = mapped_column(Float, nullable=False)
    quantity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    cost_usd: Mapped[float] = mapped_column(Float, nullable=False)
    cost_uzs: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Metadata
    operator_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    operator_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    model_used: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="usage_logs")
    call: Mapped[Optional["Call"]] = relationship("Call", back_populates="usage_logs")
    rule: Mapped[Optional["AnalysisRule"]] = relationship("AnalysisRule")

    def __repr__(self) -> str:
        return f"<UsageLog(id={self.id}, action='{self.action_type}', cost_usd={self.cost_usd})>"


class AIUsageLog(Base):
    """
    AI usage log for token tracking.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        bot_id: Bot ID
        usage_type: Usage type
        model: Model name
        input_tokens: Input tokens
        output_tokens: Output tokens
        total_tokens: Total tokens
        duration_seconds: Duration in seconds
        cost_usd: Cost in USD
        metadata: Additional metadata
    """

    __tablename__ = "ai_usage_logs"

    __table_args__ = (
        Index('idx_ai_usage_logs_user_date', 'user_id', 'created_at'),
        Index('idx_ai_usage_logs_bot', 'bot_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    bot_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)

    # Usage info
    usage_type: Mapped[str] = mapped_column(String(100), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)

    # Tokens
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Duration and cost
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Metadata (renamed to avoid SQLAlchemy reserved name conflict)
    log_metadata: Mapped[Optional[Any]] = mapped_column('metadata', JSONB, nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="ai_usage_logs")

    def __repr__(self) -> str:
        return f"<AIUsageLog(id={self.id}, type='{self.usage_type}', tokens={self.total_tokens})>"


class Invoice(Base):
    """
    Monthly invoice for billing.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        invoice_number: Invoice number (unique per user)
        period_start: Period start date
        period_end: Period end date
        total_calls: Total calls in period
        total_minutes: Total minutes in period
        transcription_cost: Transcription cost
        quality_cost: Quality assessment cost
        objection_cost: Objection analysis cost
        total_cost_usd: Total cost in USD
        total_cost_uzs: Total cost in UZS
        status: 'pending', 'paid', 'overdue'
        paid_at: Payment timestamp
    """

    __tablename__ = "invoices"

    __table_args__ = (
        UniqueConstraint('invoice_number', 'user_id', name='uq_invoice_number_user'),
        Index('idx_invoices_user', 'user_id'),
        Index('idx_invoices_status', 'status'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Invoice details
    invoice_number: Mapped[str] = mapped_column(String(50), nullable=False)
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)

    # Totals
    total_calls: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_minutes: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Cost breakdown
    transcription_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    quality_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    objection_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_cost_uzs: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Status
    status: Mapped[str] = mapped_column(String(20), default='paid', nullable=False)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="invoices")

    def __repr__(self) -> str:
        return f"<Invoice(id={self.id}, number='{self.invoice_number}', status='{self.status}')>"
