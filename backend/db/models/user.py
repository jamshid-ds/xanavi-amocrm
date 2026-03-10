"""
User Model

Represents application users with AmoCRM integration.
"""

from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, BigInteger, Text, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.call import Call
    from backend.db.models.bot import Bot
    from backend.db.models.dynamic_column import DynamicColumn
    from backend.db.models.objection import ObjectionCategory, ObjectionInstance
    from backend.db.models.document import Document, BotKnowledgeBase
    from backend.db.models.chat import UserAIConfig, ChatConversation
    from backend.db.models.instagram import InstagramChat, InstagramSession, InstagramBotUser, InstagramGraphConfig
    from backend.db.models.payment import Order
    from backend.db.models.analysis import AnalysisRule
    from backend.db.models.usage import UsageLog, AIUsageLog, Invoice
    from backend.db.models.agent import UserAgent
    from backend.db.models.operator import Operator
    from backend.db.models.operator_team import OperatorTeam
    from backend.db.models.training_type import TrainingType


class User(Base):
    """
    User model with AmoCRM credentials and datacenter configuration.

    Attributes:
        id: Primary key
        username: Unique username for login
        password_hash: Bcrypt hashed password
        amocrm_token: OAuth token for AmoCRM API
        amocrm_domain: AmoCRM subdomain (e.g., 'mycompany' for mycompany.amocrm.ru)
        amocrm_account_id: AmoCRM account ID
        amocrm_user_id: AmoCRM user ID
        last_login: Unix timestamp of last login
        is_active: Whether the account is active
        created_at: Unix timestamp of account creation
        datacenter: User's preferred datacenter (e.g., 'us-east', 'eu-west')
    """

    __tablename__ = "users"

    __table_args__ = (
        Index('idx_users_username', 'username'),
        Index('idx_users_is_active', 'is_active'),
        Index('idx_users_datacenter', 'datacenter'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Authentication
    username: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)

    # AmoCRM integration
    amocrm_token: Mapped[str] = mapped_column(Text, nullable=False, default="")
    amocrm_domain: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    amocrm_account_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    amocrm_user_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    # Account status
    last_login: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[int] = mapped_column(
        BigInteger,
        default=lambda: int(datetime.now().timestamp()),
        nullable=False
    )

    # Datacenter preference (NEW COLUMN)
    datacenter: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Relationships (lazy="noload" - load only when explicitly requested)
    calls: Mapped[List["Call"]] = relationship(
        "Call",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    operators: Mapped[List["Operator"]] = relationship(
        "Operator",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    bots: Mapped[List["Bot"]] = relationship(
        "Bot",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    dynamic_columns: Mapped[List["DynamicColumn"]] = relationship(
        "DynamicColumn",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Objection relationships
    objection_categories: Mapped[List["ObjectionCategory"]] = relationship(
        "ObjectionCategory",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    objection_instances: Mapped[List["ObjectionInstance"]] = relationship(
        "ObjectionInstance",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Document relationships
    documents: Mapped[List["Document"]] = relationship(
        "Document",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    knowledge_bases: Mapped[List["BotKnowledgeBase"]] = relationship(
        "BotKnowledgeBase",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Chat relationships
    ai_config: Mapped[Optional["UserAIConfig"]] = relationship(
        "UserAIConfig",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="noload"
    )

    chat_conversations: Mapped[List["ChatConversation"]] = relationship(
        "ChatConversation",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Instagram relationships
    instagram_chats: Mapped[List["InstagramChat"]] = relationship(
        "InstagramChat",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    instagram_sessions: Mapped[List["InstagramSession"]] = relationship(
        "InstagramSession",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    instagram_bot_users: Mapped[List["InstagramBotUser"]] = relationship(
        "InstagramBotUser",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    instagram_graph_configs: Mapped[List["InstagramGraphConfig"]] = relationship(
        "InstagramGraphConfig",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Payment relationships
    orders: Mapped[List["Order"]] = relationship(
        "Order",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Analysis relationships
    analysis_rules: Mapped[List["AnalysisRule"]] = relationship(
        "AnalysisRule",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Usage relationships
    usage_logs: Mapped[List["UsageLog"]] = relationship(
        "UsageLog",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    ai_usage_logs: Mapped[List["AIUsageLog"]] = relationship(
        "AIUsageLog",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    invoices: Mapped[List["Invoice"]] = relationship(
        "Invoice",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Agent relationships
    agents: Mapped[List["UserAgent"]] = relationship(
        "UserAgent",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    # Team & Training relationships
    operator_teams: Mapped[List["OperatorTeam"]] = relationship(
        "OperatorTeam",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    training_types: Mapped[List["TrainingType"]] = relationship(
        "TrainingType",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, username='{self.username}', datacenter='{self.datacenter}')>"

    @property
    def is_amocrm_configured(self) -> bool:
        """Check if AmoCRM integration is configured."""
        return bool(self.amocrm_token and self.amocrm_domain)
