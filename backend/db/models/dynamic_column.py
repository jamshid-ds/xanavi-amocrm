"""
Dynamic Column Models

User-defined columns for flexible call analysis.
"""

from datetime import datetime
from typing import Optional, List, Any, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, Float, Text, ForeignKey, Index, UniqueConstraint, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.call import Call
    from backend.db.models.document import ColumnDocument
    from backend.db.models.analysis import AnalysisTask


class DynamicColumn(Base):
    """
    User-defined column for call analysis.

    Supports multiple data types and multilingual titles.

    Attributes:
        id: Primary key
        column_name: Internal column identifier
        title: Display title (default language)
        title_en/ru/uz: Localized titles
        description: Column description/instructions for AI
        summary: Short summary for AI context
        data_type: 'text', 'number', 'boolean', 'list'
        list_options: JSON array of options for list type
        number_format: 'plain', 'currency', 'percentage'
        icon: Solar icon name
        color: Hex color code
        mention_type: 'single', 'context', 'analytical'
        is_active: Whether column is enabled
        is_system: System-generated column
        amocrm_field_id: Linked AmoCRM field ID
        user_id: Owner user ID
    """

    __tablename__ = "dynamic_columns"

    __table_args__ = (
        UniqueConstraint('column_name', 'user_id', name='uq_column_name_user'),
        Index('idx_dynamic_columns_user_id', 'user_id'),
        Index('idx_dynamic_columns_is_active', 'is_active'),
        Index('idx_dynamic_columns_data_type', 'data_type'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Identification
    column_name: Mapped[str] = mapped_column(String(255), nullable=False)

    # Titles (multilingual)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    title_en: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    title_ru: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    title_uz: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Descriptions
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    summary_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    summary_ru: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    summary_uz: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Data type configuration
    data_type: Mapped[str] = mapped_column(String(50), nullable=False, default='text')
    list_options: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    number_format: Mapped[str] = mapped_column(String(50), default='plain', nullable=False)

    # Display settings
    icon: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    color: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    mention_type: Mapped[str] = mapped_column(String(50), default='single', nullable=False)

    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Integration
    amocrm_field_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="dynamic_columns")

    values: Mapped[List["DynamicColumnValue"]] = relationship(
        "DynamicColumnValue",
        back_populates="column",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Document assignments
    document_assignments: Mapped[List["ColumnDocument"]] = relationship(
        "ColumnDocument",
        back_populates="column",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Analysis tasks
    analysis_tasks: Mapped[List["AnalysisTask"]] = relationship(
        "AnalysisTask",
        back_populates="column",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<DynamicColumn(id={self.id}, name='{self.column_name}', type='{self.data_type}')>"


class DynamicColumnValue(Base):
    """
    Value for a dynamic column on a specific call.

    Attributes:
        id: Primary key
        call_id: Associated call ID
        column_id: Associated column ID
        value: The actual value (stored as text)
        confidence: AI confidence score (0.0-1.0)
    """

    __tablename__ = "dynamic_column_values"

    __table_args__ = (
        UniqueConstraint('call_id', 'column_id', name='uq_call_column'),
        Index('idx_dynamic_values_call_id', 'call_id'),
        Index('idx_dynamic_values_column_id', 'column_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # References
    call_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('calls.id', ondelete='CASCADE'),
        nullable=False
    )
    column_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('dynamic_columns.id', ondelete='CASCADE'),
        nullable=False
    )

    # Value
    value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Relationships
    call: Mapped["Call"] = relationship("Call", back_populates="dynamic_values")
    column: Mapped["DynamicColumn"] = relationship("DynamicColumn", back_populates="values")

    def __repr__(self) -> str:
        return f"<DynamicColumnValue(call_id={self.call_id}, column_id={self.column_id})>"
