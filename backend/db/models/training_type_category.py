"""
TrainingTypeCategory Model

Junction table for many-to-many relationship between TrainingType and ObjectionCategory.
"""

from typing import TYPE_CHECKING

from sqlalchemy import Integer, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.training_type import TrainingType
    from backend.db.models.objection import ObjectionCategory


class TrainingTypeCategory(Base):
    """
    Junction table linking training types to objection categories.

    Attributes:
        id: Primary key
        training_type_id: FK to training_types
        category_id: FK to objection_categories
    """

    __tablename__ = "training_type_categories"

    __table_args__ = (
        UniqueConstraint('training_type_id', 'category_id', name='uq_training_type_category'),
        Index('idx_ttc_training_type_id', 'training_type_id'),
        Index('idx_ttc_category_id', 'category_id'),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    training_type_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('training_types.id', ondelete='CASCADE'),
        nullable=False
    )

    category_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('objection_categories.id', ondelete='CASCADE'),
        nullable=False
    )

    # Relationships
    training_type: Mapped["TrainingType"] = relationship(
        "TrainingType",
        back_populates="category_links"
    )

    category: Mapped["ObjectionCategory"] = relationship(
        "ObjectionCategory",
        back_populates="training_type_links"
    )

    def __repr__(self) -> str:
        return f"<TrainingTypeCategory(training_type_id={self.training_type_id}, category_id={self.category_id})>"
