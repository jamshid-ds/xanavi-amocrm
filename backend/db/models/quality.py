"""
Call Quality Score Model

Quality assessment scores for calls (5 blocks, 100 points total).
"""

from datetime import datetime
from typing import Optional, Any, TYPE_CHECKING

from sqlalchemy import Integer, BigInteger, Text, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.call import Call


class CallQualityScore(Base):
    """
    Quality assessment scores for calls.

    Attributes:
        id: Primary key
        call_id: Foreign key to calls table (unique)
        total_score: Overall score (0-100)
        opening_score: Opening block (0-10)
        discovery_score: Discovery block (0-25)
        presentation_score: Presentation block (0-30)
        objection_score: Objection handling block (0-20)
        closing_score: Closing block (0-15)
        opening_data: JSON detailed data for opening
        discovery_data: JSON detailed data for discovery
        presentation_data: JSON detailed data for presentation
        objection_data: JSON detailed data for objection handling
        closing_data: JSON detailed data for closing
        top_strengths: JSON array of top strengths
        top_improvements: JSON array of improvements
        analyzed_at: Unix timestamp when analyzed
        created_at: Creation timestamp
    """

    __tablename__ = "call_quality_scores"

    __table_args__ = (
        Index('idx_quality_scores_call', 'call_id'),
        Index('idx_quality_scores_total', 'total_score'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign key to call (unique - one score per call)
    call_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('calls.id', ondelete='CASCADE'),
        unique=True,
        nullable=False
    )

    # Total score
    total_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Individual block scores
    opening_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 0-10
    discovery_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 0-25
    presentation_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 0-30
    objection_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 0-20
    closing_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 0-15

    # Detailed JSON data for each block
    opening_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    discovery_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    presentation_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    objection_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    closing_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Top insights
    top_strengths: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    top_improvements: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Metadata
    analyzed_at: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    call: Mapped["Call"] = relationship("Call", back_populates="quality_score")

    def __repr__(self) -> str:
        return f"<CallQualityScore(id={self.id}, call_id={self.call_id}, total_score={self.total_score})>"
