"""
OperatorTeamTraining Model

Tracks training assignments to teams and individual completion status.
"""

from datetime import datetime
from typing import Optional, Any, TYPE_CHECKING

from sqlalchemy import String, Integer, ForeignKey, Index, UniqueConstraint, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.operator_team import OperatorTeam
    from backend.db.models.training_type import TrainingType
    from backend.db.models.objection import ObjectionCategory


class OperatorTeamTraining(Base):
    """
    Training assignment to a team with per-operator completion tracking.

    Attributes:
        id: Primary key
        team_id: Team receiving training (FK)
        training_type_id: Training template (FK)
        triggered_by_category_id: Which objection category triggered this
        trigger_reason: Why training was triggered (e.g., "score_below_70")

        operator_status: JSON object tracking per-operator completion
            Format: { "op_id": {"status", "score", "auto_passed", "completed_at"} }

        status: Overall status (pending, in_progress, completed)
        assigned_at: When training was assigned
        due_date: Optional deadline
        completed_at: When all operators finished
    """

    __tablename__ = "operator_team_trainings"

    __table_args__ = (
        Index('idx_ott_team_id', 'team_id'),
        Index('idx_ott_training_type_id', 'training_type_id'),
        Index('idx_ott_status', 'status'),
        UniqueConstraint(
            'team_id', 'training_type_id', 'triggered_by_category_id',
            name='uq_team_training_category'
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    team_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('operator_teams.id', ondelete='CASCADE'),
        nullable=False
    )

    training_type_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('training_types.id', ondelete='CASCADE'),
        nullable=False
    )

    triggered_by_category_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('objection_categories.id', ondelete='SET NULL'),
        nullable=True
    )

    trigger_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Per-operator completion status
    # Format: { "123": {"status": "completed", "score": 85, "auto_passed": false, "completed_at": "..."} }
    operator_status: Mapped[Optional[Any]] = mapped_column(JSONB, default=dict, nullable=True)

    # Overall status
    status: Mapped[str] = mapped_column(String(20), default='pending', nullable=False)

    assigned_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )

    due_date: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    team: Mapped["OperatorTeam"] = relationship("OperatorTeam", back_populates="trainings")
    training_type: Mapped["TrainingType"] = relationship("TrainingType", back_populates="team_trainings")
    triggered_by_category: Mapped[Optional["ObjectionCategory"]] = relationship("ObjectionCategory")

    def __repr__(self) -> str:
        return f"<OperatorTeamTraining(id={self.id}, team_id={self.team_id}, status='{self.status}')>"
