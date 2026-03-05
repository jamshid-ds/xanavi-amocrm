"""
Mobile Recording Model

Tracks audio files uploaded from Android app.
Pending recordings are processed by MobileCallUpdater background task.
"""

from datetime import datetime
from typing import Optional, TYPE_CHECKING

from sqlalchemy import String, Integer, BigInteger, Text, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.operator import Operator
    from backend.db.models.user import User
    from backend.db.models.call import Call


class MobileRecording(Base):
    """
    Mobile recording model - tracks uploaded audio files and their processing status.

    Attributes:
        id: Primary key
        operator_id: Operator who uploaded (FK to operators)
        user_id: Account owner (FK to users)
        original_name: Original filename from device
        file_path: Server-side storage path
        file_size: File size in bytes
        device_path: Original path on Android device
        status: Processing status (pending/processing/completed/failed)
        call_id: Resulting call record (set after processing)
        error_message: Error details if processing failed
        uploaded_at: Upload timestamp
        processed_at: Processing completion timestamp
    """

    __tablename__ = "mobile_recordings"

    __table_args__ = (
        UniqueConstraint('original_name', 'operator_id', name='uq_mobile_recording_name_operator'),
        Index('idx_mobile_recordings_status', 'status'),
        Index('idx_mobile_recordings_operator_id', 'operator_id'),
        Index('idx_mobile_recordings_user_id', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # References
    operator_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('operators.id', ondelete='CASCADE'),
        nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # File info
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    device_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Processing status
    status: Mapped[str] = mapped_column(String(20), default='pending', nullable=False)
    call_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('calls.id', ondelete='SET NULL'),
        nullable=True
    )
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Timestamps
    uploaded_at: Mapped[int] = mapped_column(
        BigInteger,
        default=lambda: int(datetime.now().timestamp()),
        nullable=False
    )
    processed_at: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    # Relationships
    operator: Mapped["Operator"] = relationship("Operator", back_populates="mobile_recordings")
    user: Mapped["User"] = relationship("User")
    call: Mapped[Optional["Call"]] = relationship("Call", lazy="noload")

    def __repr__(self) -> str:
        return f"<MobileRecording(id={self.id}, name='{self.original_name}', status='{self.status}')>"