"""
Bot Models

Bot builder entities: bots, flows, conversations, messages.
"""

import uuid
from datetime import datetime
from typing import Optional, List, Any, TYPE_CHECKING

from sqlalchemy import String, Integer, Text, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.instagram import InstagramSession, InstagramBotUser, InstagramGraphConfig
    from backend.db.models.payment import Order
    from backend.db.models.agent import BotMemory


class Bot(Base):
    """
    Bot configuration model.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        name: Bot name
        description: Bot description
        icon: Icon identifier
        status: 'draft', 'published', 'archived'
        version: Semantic version string
        settings: JSON settings object
        variables: JSON bot variables
        created_at: Creation timestamp
        updated_at: Last update timestamp
        published_at: Publication timestamp
    """

    __tablename__ = "bots"

    __table_args__ = (
        Index('idx_bots_user_id', 'user_id'),
        Index('idx_bots_status', 'status'),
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
    icon: Mapped[str] = mapped_column(String(100), default='bot', nullable=False)

    # Status
    status: Mapped[str] = mapped_column(String(50), default='draft', nullable=False)
    version: Mapped[str] = mapped_column(String(20), default='1.0.0', nullable=False)

    # Configuration (JSONB for efficient querying)
    settings: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    variables: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="bots")

    flows: Mapped[List["BotFlow"]] = relationship(
        "BotFlow",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    conversations: Mapped[List["BotConversation"]] = relationship(
        "BotConversation",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Instagram relationships
    instagram_sessions: Mapped[List["InstagramSession"]] = relationship(
        "InstagramSession",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    instagram_bot_users: Mapped[List["InstagramBotUser"]] = relationship(
        "InstagramBotUser",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    instagram_graph_config: Mapped[Optional["InstagramGraphConfig"]] = relationship(
        "InstagramGraphConfig",
        back_populates="bot",
        uselist=False,
        cascade="all, delete-orphan"
    )

    # Payment relationships
    orders: Mapped[List["Order"]] = relationship(
        "Order",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Memory relationships
    memories: Mapped[List["BotMemory"]] = relationship(
        "BotMemory",
        back_populates="bot",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<Bot(id='{self.id}', name='{self.name}', status='{self.status}')>"


class BotFlow(Base):
    """
    Visual flow definition for a bot.

    Attributes:
        id: Primary key
        bot_id: Parent bot ID
        name: Flow name
        nodes: JSON array of flow nodes
        edges: JSON array of connections
        variables: JSON flow-specific variables
    """

    __tablename__ = "bot_flows"

    __table_args__ = (
        Index('idx_bot_flows_bot_id', 'bot_id'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Parent bot
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        nullable=False
    )

    # Flow data
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    nodes: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    edges: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    variables: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    bot: Mapped["Bot"] = relationship("Bot", back_populates="flows")

    def __repr__(self) -> str:
        return f"<BotFlow(id={self.id}, name='{self.name}')>"


class BotConversation(Base):
    """
    Bot conversation session.

    Attributes:
        id: Primary key
        bot_id: Associated bot ID
        session_id: External session identifier
        user_id: Owner user ID
        variables: JSON session variables
    """

    __tablename__ = "bot_conversations"

    __table_args__ = (
        Index('idx_bot_conversations_bot_id', 'bot_id'),
        Index('idx_bot_conversations_session_id', 'session_id'),
    )

    # Primary key (UUID string — matches existing PostgreSQL VARCHAR column)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))

    # References
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        nullable=False
    )
    session_id: Mapped[str] = mapped_column(String(255), nullable=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=True)

    # Session data
    variables: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    bot: Mapped["Bot"] = relationship("Bot", back_populates="conversations")

    messages: Mapped[List["BotMessage"]] = relationship(
        "BotMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<BotConversation(id={self.id}, session='{self.session_id}')>"


class BotMessage(Base):
    """
    Message in a bot conversation.

    Attributes:
        id: Primary key
        conversation_id: Parent conversation ID
        role: 'user' or 'assistant'
        content: Message content
        node_id: Associated flow node ID
        message_metadata: JSON additional data
        intent_type: Classified intent type
    """

    __tablename__ = "bot_messages"

    __table_args__ = (
        Index('idx_bot_messages_conversation_id', 'conversation_id'),
        Index('idx_bot_messages_created_at', 'created_at'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Parent conversation (VARCHAR UUID — matches bot_conversations.id)
    conversation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bot_conversations.id', ondelete='CASCADE'),
        nullable=False
    )

    # Message data
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # 'user' or 'assistant'
    content: Mapped[str] = mapped_column(Text, nullable=False)
    node_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    message_metadata: Mapped[Optional[Any]] = mapped_column('metadata', JSONB, nullable=True)
    intent_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    conversation: Mapped["BotConversation"] = relationship("BotConversation", back_populates="messages")

    def __repr__(self) -> str:
        return f"<BotMessage(id={self.id}, role='{self.role}')>"
