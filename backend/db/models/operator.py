"""
Operator Model

Represents call center operators managed by account owners.
Operators authenticate from Android app to upload recordings.
"""

from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, BigInteger, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.call import Call
    from backend.db.models.mobile_recording import MobileRecording
    from backend.db.models.operator_team import OperatorTeam


class Operator(Base):
    """
    Operator model for mobile app authentication and recording tracking.

    Attributes:
        id: Primary key
        user_id: Owner account ID (FK to users)
        name: Display name (e.g., "Aziz Karimov")
        login: Unique login for Android app authentication
        password: Bcrypt hashed password
        is_active: Whether the operator is active
        created_at: Unix timestamp of creation
    """

    __tablename__ = "operators"

    __table_args__ = (
        UniqueConstraint('login', name='uq_operators_login'),
        Index('idx_operators_user_id', 'user_id'),
        Index('idx_operators_login', 'login'),
        Index('idx_operators_is_active', 'is_active'),
        Index('idx_operators_team_id', 'team_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Team (optional)
    team_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('operator_teams.id', ondelete='SET NULL'),
        nullable=True
    )

    # Operator info
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    last_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    login: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    password: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Role: admin / rop / operator
    role: Mapped[str] = mapped_column(String(20), default='operator', nullable=False)

    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Timestamps
    created_at: Mapped[int] = mapped_column(
        BigInteger,
        default=lambda: int(datetime.now().timestamp()),
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="operators")

    team: Mapped[Optional["OperatorTeam"]] = relationship(
        "OperatorTeam",
        back_populates="operators"
    )

    calls: Mapped[List["Call"]] = relationship(
        "Call",
        back_populates="operator",
        lazy="noload"
    )

    mobile_recordings: Mapped[List["MobileRecording"]] = relationship(
        "MobileRecording",
        back_populates="operator",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<Operator(id={self.id}, name='{self.name}', login='{self.login}')>"