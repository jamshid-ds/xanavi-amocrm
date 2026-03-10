"""
OperatorTeam Model

Teams of operators for collective training assignments.
"""

from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, Text, ForeignKey, Index, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.operator import Operator
    from backend.db.models.operator_team_training import OperatorTeamTraining


class OperatorTeam(Base):
    """
    Team of operators managed by an account owner.

    Attributes:
        id: Primary key
        user_id: Owner account ID (FK to users)
        name: Team display name (e.g., "Sales Team A")
        description: Optional description
        is_active: Whether the team is active
        created_at: Creation timestamp
    """

    __tablename__ = "operator_teams"

    __table_args__ = (
        Index('idx_operator_teams_user_id', 'user_id'),
        Index('idx_operator_teams_is_active', 'is_active'),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="operator_teams")

    operators: Mapped[List["Operator"]] = relationship(
        "Operator",
        back_populates="team",
        lazy="noload"
    )

    trainings: Mapped[List["OperatorTeamTraining"]] = relationship(
        "OperatorTeamTraining",
        back_populates="team",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<OperatorTeam(id={self.id}, name='{self.name}')>"
