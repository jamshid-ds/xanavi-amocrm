"""
Analysis Models

Analysis rules and tasks.
"""

from datetime import datetime
from typing import Optional, Any, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Boolean, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.dynamic_column import DynamicColumn


class AnalysisRule(Base):
    """
    Analysis rule for call filtering and processing.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        name: Rule name
        name_en/ru/uz: Localized names
        description: Rule description
        duration_min: Minimum call duration (seconds)
        duration_max: Maximum call duration (seconds)
        operators: JSON array of operator IDs
        call_direction: 'incoming', 'outgoing', or null (both)
        source_type: 'call', 'instagram', or null (both)
        enable_transcription: Enable transcription
        enable_quality_assessment: Enable quality assessment
        enable_objection_analysis: Enable objection analysis
        sampling_rate: Sampling percentage (0-100)
        is_active: Is rule active
        priority: Rule priority (higher = first)
    """

    __tablename__ = "analysis_rules"

    __table_args__ = (
        Index('idx_analysis_rules_user', 'user_id'),
        Index('idx_analysis_rules_active', 'is_active'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Rule info
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    name_en: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    name_ru: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    name_uz: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Filters
    duration_min: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    duration_max: Mapped[Optional[int]] = mapped_column(Integer, default=600, nullable=True)
    operators: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    call_direction: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    source_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    # Analysis types
    enable_transcription: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    enable_quality_assessment: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    enable_objection_analysis: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Sampling
    sampling_rate: Mapped[int] = mapped_column(Integer, default=100, nullable=False)

    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Cached stats
    calls_matched: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    calls_analyzed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_matched_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="analysis_rules")

    def __repr__(self) -> str:
        return f"<AnalysisRule(id={self.id}, name='{self.name}', is_active={self.is_active})>"


class AnalysisTask(Base):
    """
    Async analysis task.

    Attributes:
        id: UUID primary key
        column_id: Dynamic column ID
        task_type: 'test' or 'full_analysis'
        status: pending, running, completed, failed
        progress: Progress percentage (0-100)
        total_items: Total items to process
        processed_items: Items processed
        result: JSON result
    """

    __tablename__ = "analysis_tasks"

    __table_args__ = (
        Index('idx_analysis_tasks_column', 'column_id'),
        Index('idx_analysis_tasks_status', 'status'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Foreign key
    column_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('dynamic_columns.id', ondelete='CASCADE'),
        nullable=False
    )

    # Task info
    task_type: Mapped[str] = mapped_column(String(50), nullable=False)  # 'test' or 'full_analysis'
    status: Mapped[str] = mapped_column(String(50), default='pending', nullable=False)

    # Progress
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    processed_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Result
    result: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    column: Mapped["DynamicColumn"] = relationship("DynamicColumn", back_populates="analysis_tasks")

    def __repr__(self) -> str:
        return f"<AnalysisTask(id='{self.id}', type='{self.task_type}', status='{self.status}')>"
