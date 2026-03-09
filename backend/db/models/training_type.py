"""
TrainingType Model

Templates for training programs targeting specific objection categories.
"""

from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, Text, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.operator_team_training import OperatorTeamTraining
    from backend.db.models.training_type_category import TrainingTypeCategory
    from backend.db.models.objection import ObjectionCategory


class TrainingType(Base):
    """
    Training template definition.

    Attributes:
        id: Primary key
        user_id: Owner account ID (FK to users)
        name: Training name (e.g., "Price Objection Mastery")
        description: Detailed description
        duration_minutes: Estimated duration
        content_type: Type of content (video, quiz, roleplay, course)
        content_url: URL to training content or course ID
        pass_threshold: Score required to pass (default 80)
        is_active: Whether available for assignment
        created_at: Creation timestamp

    Relationships:
        target_categories: Many-to-many with ObjectionCategory via TrainingTypeCategory
    """

    __tablename__ = "training_types"

    __table_args__ = (
        Index('idx_training_types_user_id', 'user_id'),
        Index('idx_training_types_is_active', 'is_active'),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Training metadata
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    content_type: Mapped[str] = mapped_column(String(50), default='course', nullable=False)
    content_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    # Passing criteria
    pass_threshold: Mapped[int] = mapped_column(Integer, default=80, nullable=False)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Rich content structure (JSON)
    # Array of content blocks: video, audio, text, infographic, checklist, phrases
    content_blocks: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)

    # Practice goals - array of strings
    practice_goals: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)

    # Client persona for roleplay scenarios
    client_persona: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="training_types")

    team_trainings: Mapped[List["OperatorTeamTraining"]] = relationship(
        "OperatorTeamTraining",
        back_populates="training_type",
        lazy="noload"
    )

    # Many-to-many with ObjectionCategory
    category_links: Mapped[List["TrainingTypeCategory"]] = relationship(
        "TrainingTypeCategory",
        back_populates="training_type",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    target_categories: Mapped[List["ObjectionCategory"]] = relationship(
        "ObjectionCategory",
        secondary="training_type_categories",
        viewonly=True,
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<TrainingType(id={self.id}, name='{self.name}')>"
