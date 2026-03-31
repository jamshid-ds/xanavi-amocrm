"""
Call Model

Represents call records with transcriptions and metadata.
"""

from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, BigInteger, Text, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.operator import Operator
    from backend.db.models.dynamic_column import DynamicColumnValue
    from backend.db.models.quality import CallQualityScore
    from backend.db.models.objection import ObjectionInstance
    from backend.db.models.usage import UsageLog


class Call(Base):
    """
    Call model with transcription and analysis data.

    Attributes:
        id: Primary key
        amocrm_lead_id: AmoCRM lead ID
        note_id: AmoCRM note ID (for deduplication)
        created_at: Unix timestamp of record creation
        call_created_at: Unix timestamp of actual call
        audio_url: URL to audio file
        transcription: Full transcription text
        phone_number: Customer phone number
        responsible_user_id: AmoCRM responsible user ID
        operator_name: Operator name
        token_count: Tokens used for analysis
        response_time: API response time in ms
        source_type: 'call' or 'instagram'
        call_direction: 'inbound' or 'outbound'
        is_conversational: Whether this is a real conversation
        user_id: Owner user ID
    """

    __tablename__ = "calls"

    __table_args__ = (
        UniqueConstraint('note_id', 'user_id', name='uq_calls_note_user'),
        Index('idx_calls_user_id', 'user_id'),
        Index('idx_calls_created_at', 'created_at'),
        Index('idx_calls_call_created_at', 'call_created_at'),
        Index('idx_calls_source_type', 'source_type'),
        Index('idx_calls_is_conversational', 'is_conversational'),
        Index('idx_calls_operator_name', 'operator_name'),
        Index('idx_calls_user_date', 'user_id', 'call_created_at'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # AmoCRM references
    amocrm_lead_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    note_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Timestamps
    created_at: Mapped[Optional[int]] = mapped_column(
        BigInteger,
        default=lambda: int(datetime.now().timestamp()),
        nullable=True
    )
    call_created_at: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    # Call data
    audio_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    transcription: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phone_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Operator info
    responsible_user_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    operator_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Analysis metadata
    token_count: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)  # "9650 (858 so'm)" format
    response_time: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Classification
    source_type: Mapped[str] = mapped_column(String(20), default='call', nullable=False)
    call_direction: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    is_conversational: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Operator (for mobile uploads)
    operator_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('operators.id', ondelete='SET NULL'),
        nullable=True
    )

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="calls")
    operator: Mapped[Optional["Operator"]] = relationship("Operator", back_populates="calls")

    dynamic_values: Mapped[List["DynamicColumnValue"]] = relationship(
        "DynamicColumnValue",
        back_populates="call",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Quality score (one-to-one)
    quality_score: Mapped[Optional["CallQualityScore"]] = relationship(
        "CallQualityScore",
        back_populates="call",
        uselist=False,
        cascade="all, delete-orphan"
    )

    # Objection instances
    objection_instances: Mapped[List["ObjectionInstance"]] = relationship(
        "ObjectionInstance",
        back_populates="call",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Usage logs
    usage_logs: Mapped[List["UsageLog"]] = relationship(
        "UsageLog",
        back_populates="call",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<Call(id={self.id}, phone='{self.phone_number}', source='{self.source_type}')>"

    @property
    def has_transcription(self) -> bool:
        """Check if call has been transcribed."""
        return bool(self.transcription)
