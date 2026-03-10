"""
Payment Models

Orders and payment transactions.
"""

from datetime import datetime
from typing import Optional, Any, List, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, ForeignKey, Index, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.bot import Bot


class Order(Base):
    """
    Customer order.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        bot_id: Bot ID
        telegram_user_id: Telegram user ID
        telegram_username: Telegram username
        customer_name: Customer name
        customer_phone: Customer phone
        product_name: Product name
        product_quantity: Product quantity
        delivery_address: Delivery address
        amount: Amount in tiyin/cents
        currency: Currency code
        status: Order status
        payment_provider: Payment provider
        payment_id: Provider transaction ID
    """

    __tablename__ = "orders"

    __table_args__ = (
        Index('idx_orders_telegram_user', 'telegram_user_id'),
        Index('idx_orders_status', 'status'),
        Index('idx_orders_bot', 'bot_id'),
        Index('idx_orders_user', 'user_id'),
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

    # Customer info
    telegram_user_id: Mapped[str] = mapped_column(String(100), nullable=False)
    telegram_username: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Order details
    product_name: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    product_quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    delivery_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Payment
    amount: Mapped[int] = mapped_column(Integer, nullable=False)  # in tiyin/cents
    currency: Mapped[str] = mapped_column(String(10), default='UZS', nullable=False)

    # Status
    status: Mapped[str] = mapped_column(String(50), default='pending', nullable=False)

    # Payment provider info
    payment_provider: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    payment_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Manual payment confirmation
    card_last4: Mapped[Optional[str]] = mapped_column(String(4), nullable=True)
    payer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    payment_reported_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Metadata (renamed to avoid SQLAlchemy reserved name conflict)
    order_metadata: Mapped[Optional[Any]] = mapped_column('metadata', JSONB, nullable=True)
    transaction_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="orders")
    bot: Mapped["Bot"] = relationship("Bot", back_populates="orders")
    transactions: Mapped[List["PaymentTransaction"]] = relationship(
        "PaymentTransaction",
        back_populates="order",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<Order(id='{self.id}', status='{self.status}', amount={self.amount})>"


class PaymentTransaction(Base):
    """
    Payment transaction (webhook log).

    Attributes:
        id: UUID primary key
        order_id: Order ID
        provider: Payment provider (payme, click)
        provider_transaction_id: Provider transaction ID
        amount: Transaction amount
        state: Provider-specific state
        request_data: Request JSON
        response_data: Response JSON
        status: Transaction status
    """

    __tablename__ = "payment_transactions"

    __table_args__ = (
        Index('idx_payment_trans_order', 'order_id'),
        Index('idx_payment_trans_provider', 'provider', 'provider_transaction_id'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Foreign key
    order_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('orders.id', ondelete='CASCADE'),
        nullable=False
    )

    # Provider info
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    provider_transaction_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Transaction details
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    state: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    # Request/Response logging
    request_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    response_data: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)

    # Status
    status: Mapped[str] = mapped_column(String(50), default='pending', nullable=False)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    performed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    order: Mapped["Order"] = relationship("Order", back_populates="transactions")

    def __repr__(self) -> str:
        return f"<PaymentTransaction(id='{self.id}', provider='{self.provider}', status='{self.status}')>"
