"""
Chat Models

AI chat system: user config, conversations, messages.
"""

from datetime import datetime
from typing import Optional, Any, List, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Float, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User


class UserAIConfig(Base):
    """
    User AI configuration.

    Attributes:
        id: Primary key
        user_id: Owner user ID (unique)
        bot_name: AI bot name
        bot_avatar: Bot avatar
        provider: LLM provider (gemini, openai)
        model: Model name
        temperature: Temperature (0.0-1.0)
        max_tokens: Max tokens
        system_prompt: System prompt
        enabled_tools: JSON array of enabled tools
    """

    __tablename__ = "user_ai_config"

    __table_args__ = (
        Index('idx_user_ai_config_user', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner (unique - one config per user)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        unique=True,
        nullable=False
    )

    # Bot settings
    bot_name: Mapped[str] = mapped_column(String(255), default='Xanavi AI', nullable=False)
    bot_avatar: Mapped[str] = mapped_column(String(100), default='atom', nullable=False)

    # Model settings
    provider: Mapped[str] = mapped_column(String(50), default='gemini', nullable=False)
    model: Mapped[str] = mapped_column(String(100), default='gemini-2.5-flash', nullable=False)
    temperature: Mapped[float] = mapped_column(Float, default=0.4, nullable=False)
    max_tokens: Mapped[int] = mapped_column(Integer, default=4096, nullable=False)

    # System prompt
    system_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Enabled tools
    enabled_tools: Mapped[Optional[Any]] = mapped_column(
        JSONB,
        default=["stats", "operators", "quality", "objections", "search"],
        nullable=True
    )

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="ai_config")

    def __repr__(self) -> str:
        return f"<UserAIConfig(user_id={self.user_id}, provider='{self.provider}', model='{self.model}')>"


class ChatConversation(Base):
    """
    AI chat conversation session.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        title: Conversation title
        message_count: Number of messages
        total_tokens: Total tokens used
    """

    __tablename__ = "chat_conversations"

    __table_args__ = (
        Index('idx_chat_conversations_user', 'user_id'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Conversation info
    title: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    message_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="chat_conversations")
    messages: Mapped[List["ChatMessage"]] = relationship(
        "ChatMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<ChatConversation(id='{self.id}', title='{self.title}')>"


class ChatMessage(Base):
    """
    Message in an AI chat conversation.

    Attributes:
        id: Primary key
        conversation_id: Parent conversation ID
        role: 'user' or 'assistant'
        content: Message content
        tool_name: Tool name if tool call
        tool_input: Tool input JSON
        tool_output: Tool output JSON
        tokens_input: Input tokens
        tokens_output: Output tokens
    """

    __tablename__ = "chat_messages"

    __table_args__ = (
        Index('idx_chat_messages_conversation', 'conversation_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Parent conversation
    conversation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('chat_conversations.id', ondelete='CASCADE'),
        nullable=False
    )

    # Message data
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # 'user' or 'assistant'
    content: Mapped[str] = mapped_column(Text, nullable=False)

    # Tool call info
    tool_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    tool_input: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tool_output: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Token usage
    tokens_input: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    tokens_output: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    conversation: Mapped["ChatConversation"] = relationship("ChatConversation", back_populates="messages")

    def __repr__(self) -> str:
        return f"<ChatMessage(id={self.id}, role='{self.role}')>"
