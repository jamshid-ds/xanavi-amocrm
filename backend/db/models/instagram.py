"""
Instagram Models

Instagram integration: chats, sessions, bot users, graph config.
"""

from datetime import datetime
from typing import Optional, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, Boolean, BigInteger, ForeignKey, Index, DateTime, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.bot import Bot


class InstagramChat(Base):
    """
    Instagram chat tracking.

    Attributes:
        id: Primary key
        lead_id: AmoCRM lead ID (unique)
        chat_id: Instagram chat ID
        contact_id: Contact ID
        contact_name: Contact name
        instagram_username: Instagram username
        last_message_id: Last message ID
        last_message_at: Last message timestamp
        last_analyzed_message_id: Last analyzed message ID
        analyzed_at: Analysis timestamp
        user_id: Owner user ID
    """

    __tablename__ = "instagram_chats"

    __table_args__ = (
        Index('idx_instagram_chats_lead', 'lead_id'),
        Index('idx_instagram_chats_updated', 'updated_at'),
        Index('idx_instagram_chats_user', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Lead (unique)
    lead_id: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)

    # Chat info
    chat_id: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    contact_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    instagram_username: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Tracking
    last_message_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    last_message_at: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    last_analyzed_message_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    analyzed_at: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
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
    user: Mapped["User"] = relationship("User", back_populates="instagram_chats")

    def __repr__(self) -> str:
        return f"<InstagramChat(id={self.id}, lead_id={self.lead_id}, username='{self.instagram_username}')>"


class InstagramSession(Base):
    """
    Instagram automation session.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        bot_id: Bot ID
        device_serial: Device serial number
        status: running, paused, stopped, error
        messages_sent: Messages sent count
        cycles_completed: Cycles completed
        last_error: Last error message
    """

    __tablename__ = "instagram_sessions"

    __table_args__ = (
        Index('idx_insta_sessions_user', 'user_id'),
        Index('idx_insta_sessions_status', 'status'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        nullable=False
    )

    # Device
    device_serial: Mapped[str] = mapped_column(String(100), nullable=False)

    # Status
    status: Mapped[str] = mapped_column(String(50), default='running', nullable=False)

    # Stats
    messages_sent: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cycles_completed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Timestamps
    started_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    last_activity_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    stopped_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="instagram_sessions")
    bot: Mapped["Bot"] = relationship("Bot", back_populates="instagram_sessions")

    def __repr__(self) -> str:
        return f"<InstagramSession(id='{self.id}', status='{self.status}')>"


class InstagramBotUser(Base):
    """
    Instagram user tracked by a bot.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        bot_id: Bot ID
        instagram_username: Instagram username
        conversation_id: Conversation ID
        message_count: Message count
        slide_sent_at: When DM slide was sent
        slide_type: Type of slide sent
    """

    __tablename__ = "instagram_bot_users"

    __table_args__ = (
        UniqueConstraint('user_id', 'bot_id', 'instagram_username', name='uq_instagram_bot_user'),
        Index('idx_ibu_user_bot', 'user_id', 'bot_id'),
        Index('idx_ibu_username', 'instagram_username'),
        Index('idx_ibu_last_message', 'last_message_at'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        nullable=False
    )

    # Instagram user info
    instagram_username: Mapped[str] = mapped_column(String(255), nullable=False)
    conversation_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)

    # Tracking
    first_seen_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    last_message_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    last_message_from: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    message_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # DM Slide
    slide_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    slide_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Notes
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="instagram_bot_users")
    bot: Mapped["Bot"] = relationship("Bot", back_populates="instagram_bot_users")

    def __repr__(self) -> str:
        return f"<InstagramBotUser(id={self.id}, username='{self.instagram_username}')>"


class InstagramGraphConfig(Base):
    """
    Instagram Graph API configuration.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        bot_id: Bot ID (unique)
        page_id: Facebook page ID
        ig_business_account_id: Instagram business account ID
        access_token: Meta access token
        app_secret: App secret
        webhook_verify_token: Webhook verification token
        is_active: Is configuration active
        messages_sent: Messages sent count
    """

    __tablename__ = "instagram_graph_config"

    __table_args__ = (
        Index('idx_igc_page_id', 'page_id'),
        Index('idx_igc_user_id', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )
    bot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bots.id', ondelete='CASCADE'),
        unique=True,
        nullable=False
    )

    # Meta API config
    page_id: Mapped[str] = mapped_column(String(100), nullable=False)
    ig_business_account_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    access_token: Mapped[str] = mapped_column(Text, nullable=False)
    app_secret: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    webhook_verify_token: Mapped[str] = mapped_column(String(255), nullable=False)

    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    messages_sent: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_message_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="instagram_graph_configs")
    bot: Mapped["Bot"] = relationship("Bot", back_populates="instagram_graph_config")

    def __repr__(self) -> str:
        return f"<InstagramGraphConfig(id={self.id}, bot_id='{self.bot_id}', is_active={self.is_active})>"
