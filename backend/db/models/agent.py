"""
Agent Models

User agents and bot memory.
"""

from datetime import datetime
from typing import Optional, Any, List, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Float, Boolean, ForeignKey, Index, DateTime, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.bot import Bot
    from backend.db.models.document import AgentDocument


class UserAgent(Base):
    """
    User-defined AI agent for bots.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        name: Agent name
        description: Agent description
        icon: Agent icon
        system_prompt: System prompt
        temperature: Temperature (0.0-1.0)
        max_tokens: Max tokens
        variables: JSON array of variable keys to include
        memory_variables: JSON array of memory variable keys
        use_rag: Enable RAG
        rag_top_k: Number of RAG results
        intent_keywords: JSON array of intent keywords
        intent_description: Intent description
        is_active: Is agent active
        is_default: Is default agent
    """

    __tablename__ = "user_agents"

    __table_args__ = (
        Index('idx_user_agents_user', 'user_id'),
        Index('idx_user_agents_active', 'is_active'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Basic info
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[str] = mapped_column(String(50), default='brain', nullable=False)

    # LLM settings
    provider: Mapped[str] = mapped_column(String(50), default='gemini', nullable=False)
    model: Mapped[str] = mapped_column(String(100), default='gemini-2.5-flash', nullable=False)
    system_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    temperature: Mapped[float] = mapped_column(Float, default=0.4, nullable=False)
    max_tokens: Mapped[int] = mapped_column(Integer, default=1024, nullable=False)

    # Variables
    variables: Mapped[Optional[Any]] = mapped_column(JSONB, default=[], nullable=True)
    memory_variables: Mapped[Optional[Any]] = mapped_column(JSONB, default=[], nullable=True)

    # RAG settings
    use_rag: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    rag_top_k: Mapped[int] = mapped_column(Integer, default=3, nullable=False)

    # Intent classification
    intent_keywords: Mapped[Optional[Any]] = mapped_column(JSONB, default=[], nullable=True)
    intent_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="agents")
    document_assignments: Mapped[List["AgentDocument"]] = relationship(
        "AgentDocument",
        back_populates="agent",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<UserAgent(id='{self.id}', name='{self.name}', is_active={self.is_active})>"


class BotMemory(Base):
    """
    Bot session memory storage.

    Attributes:
        id: UUID primary key
        bot_id: Bot ID
        session_key: Session key (unique with bot_id)
        context: JSON context data
    """

    __tablename__ = "bot_memory"

    __table_args__ = (
        UniqueConstraint('bot_id', 'session_key', name='uq_bot_memory_session'),
        Index('idx_bot_memory_bot', 'bot_id'),
    )

    # Primary key (bot_id:session_key composite)
    id: Mapped[str] = mapped_column(String(255), primary_key=True)

    # Bot reference
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        nullable=False
    )

    # Session
    session_key: Mapped[str] = mapped_column(String(255), nullable=False)

    # Context
    context: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    bot: Mapped["Bot"] = relationship("Bot", back_populates="memories")

    def __repr__(self) -> str:
        return f"<BotMemory(id='{self.id}', bot_id='{self.bot_id}', session_key='{self.session_key}')>"
