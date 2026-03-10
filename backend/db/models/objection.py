"""
Objection Models

Objection categories and instances detected in calls.
"""

from datetime import datetime
from typing import Optional, Any, List, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Float, Boolean, ForeignKey, Index, DateTime, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.call import Call
    from backend.db.models.training_type_category import TrainingTypeCategory


class ObjectionCategory(Base):
    """
    Objection category model.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        name: Category code (e.g., "PRICE", "TIME", "QUALITY")
        name_uz: Uzbek name
        name_ru: Russian name
        name_en: English name
        description: Detailed description
        example_phrases: JSON array of common phrases
        recommendation: What manager should do
        total_count: Total instances (cached)
        avg_score: Average handling score (cached)
        is_system: System-generated category
        color: Display color (hex)
        icon: Icon name
    """

    __tablename__ = "objection_categories"

    __table_args__ = (
        UniqueConstraint('name', 'user_id', name='uq_objection_category_name_user'),
        Index('idx_objection_categories_user', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Category info
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    name_uz: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    name_ru: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    name_en: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description_uz: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description_ru: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    example_phrases: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    recommendation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommendation_uz: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommendation_ru: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommendation_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Cached stats
    total_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    avg_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Metadata
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    color: Mapped[str] = mapped_column(String(20), default='#6366f1', nullable=False)
    icon: Mapped[str] = mapped_column(String(100), default='solar:chat-round-warning-outline', nullable=False)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="objection_categories")
    instances: Mapped[List["ObjectionInstance"]] = relationship(
        "ObjectionInstance",
        back_populates="category",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Link to training types
    training_type_links: Mapped[List["TrainingTypeCategory"]] = relationship(
        "TrainingTypeCategory",
        back_populates="category",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<ObjectionCategory(id={self.id}, name='{self.name}')>"


class ObjectionInstance(Base):
    """
    Objection instance detected in a call.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        call_id: Associated call ID
        category_id: Category ID (nullable)
        operator_id: Operator ID (cached)
        operator_name: Operator name (cached)
        objection_text: Exact text from customer
        objection_group: Category code
        start_time_sec: When in call it occurred
        end_time_sec: When discussion ended
        duration_sec: How long it was discussed
        was_handled: Did operator address it
        handling_score: Quality score (0-100)
        was_resolved: Was customer satisfied
        clarifying_questions: Number of clarifying questions
        was_ignored: Operator ignored the objection
    """

    __tablename__ = "objection_instances"

    __table_args__ = (
        Index('idx_objection_instances_user', 'user_id'),
        Index('idx_objection_instances_call', 'call_id'),
        Index('idx_objection_instances_category', 'category_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    call_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('calls.id', ondelete='CASCADE'),
        nullable=False
    )
    category_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('objection_categories.id', ondelete='SET NULL'),
        nullable=True
    )

    # Operator info (cached)
    operator_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    operator_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Objection details
    objection_text: Mapped[str] = mapped_column(Text, nullable=False)
    objection_group: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)

    # Timing
    start_time_sec: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    end_time_sec: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    duration_sec: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Handling quality
    was_handled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    handling_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    was_resolved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Operator behavior
    clarifying_questions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    was_ignored: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Timestamp
    analyzed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="objection_instances")
    call: Mapped["Call"] = relationship("Call", back_populates="objection_instances")
    category: Mapped[Optional["ObjectionCategory"]] = relationship(
        "ObjectionCategory",
        back_populates="instances"
    )

    def __repr__(self) -> str:
        return f"<ObjectionInstance(id={self.id}, group='{self.objection_group}', score={self.handling_score})>"
