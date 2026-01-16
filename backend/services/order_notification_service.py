#!/usr/bin/env python3
"""
Order Notification Service - Send order notifications to Telegram channel

Sends formatted order notifications to a configured Telegram channel
when a customer places an order through the bot.
"""

import os
import asyncio
import aiohttp
from typing import Optional, Dict, Any
from datetime import datetime
from dataclasses import dataclass
from enum import Enum


class DeliveryType(str, Enum):
    TASHKENT = "tashkent"           # Toshkent - 25,000 so'm
    REGION_POST = "region_post"      # Viloyat pochta - 25,000 so'm
    REGION_HOME = "region_home"      # Viloyat uyga - 50,000 so'm


# Delivery prices in so'm
DELIVERY_PRICES = {
    DeliveryType.TASHKENT: 25_000,
    DeliveryType.REGION_POST: 25_000,
    DeliveryType.REGION_HOME: 50_000,
}

# Delivery type labels (for display)
DELIVERY_LABELS = {
    DeliveryType.TASHKENT: "Toshkent (uyga yetkazib berish)",
    DeliveryType.REGION_POST: "Viloyat (pochtaga)",
    DeliveryType.REGION_HOME: "Viloyat (uyga yetkazib berish)",
}


@dataclass
class OrderData:
    """Order data structure"""
    customer_name: str
    customer_phone: str
    delivery_address: str
    delivery_type: DeliveryType
    product_name: str
    product_quantity: int
    product_price: int  # in so'm
    delivery_price: int  # in so'm
    total_price: int    # in so'm
    payment_required: bool  # True if region (prepayment needed)
    order_id: Optional[str] = None
    payment_status: str = "pending"
    telegram_user_id: Optional[str] = None
    telegram_username: Optional[str] = None
    created_at: Optional[str] = None


class OrderNotificationService:
    """
    Service to send order notifications to Telegram channel

    Uses Telegram Bot API (requires bot token and channel access)
    """

    def __init__(self):
        # Bot token for sending messages (can be any bot that's admin in the channel)
        self.bot_token = os.getenv("TELEGRAM_BOT_TOKEN", "")

        # Default channel ID (can be overridden per-user/bot)
        self.default_channel_id = os.getenv("TELEGRAM_ORDER_CHANNEL_ID", "")

    def calculate_delivery_price(self, delivery_type: DeliveryType) -> int:
        """Calculate delivery price based on type"""
        return DELIVERY_PRICES.get(delivery_type, 25_000)

    def is_payment_required(self, delivery_type: DeliveryType) -> bool:
        """
        Check if prepayment is required for this delivery type.

        Tashkent - NO prepayment
        Region (post/home) - YES prepayment
        """
        return delivery_type in [DeliveryType.REGION_POST, DeliveryType.REGION_HOME]

    def determine_delivery_type(self, location_text: str) -> DeliveryType:
        """
        Determine delivery type from location text.

        Keywords:
        - Tashkent: toshkent, ташкент, tashkent, столица
        - Region post: pochta, почта, post office
        - Region home: uy, дом, home, uyga, до дома
        """
        location_lower = location_text.lower()

        # Check for Tashkent
        tashkent_keywords = ["toshkent", "ташкент", "tashkent", "столица", "shahar", "город"]
        if any(kw in location_lower for kw in tashkent_keywords):
            return DeliveryType.TASHKENT

        # Check for region with home delivery
        home_keywords = ["uyga", "uyimga", "до дома", "домой", "home delivery", "uy"]
        if any(kw in location_lower for kw in home_keywords):
            return DeliveryType.REGION_HOME

        # Check for region with post office
        post_keywords = ["pochta", "почта", "post", "pochtaga"]
        if any(kw in location_lower for kw in post_keywords):
            return DeliveryType.REGION_POST

        # Default: if "viloyat", "область", "region" mentioned -> assume post
        region_keywords = ["viloyat", "область", "region", "tuman", "район"]
        if any(kw in location_lower for kw in region_keywords):
            return DeliveryType.REGION_POST

        # Default to Tashkent if unclear
        return DeliveryType.TASHKENT

    def format_order_message(self, order: OrderData) -> str:
        """
        Format order data as a nice Telegram message.

        Example:
        🛒 YANGI BUYURTMA #12345

        👤 Mijoz: Alisher Karimov
        📞 Telefon: +998901234567
        📍 Manzil: Toshkent, Chilonzor tumani
        🚚 Yetkazib berish: Toshkent (uyga)

        📦 Mahsulot: iPhone 15 Pro Max
        🔢 Miqdor: 1 ta
        💰 Narx: 15,000,000 so'm
        🚛 Yetkazib berish: 25,000 so'm
        💵 Jami: 15,025,000 so'm

        💳 To'lov: Kutilmoqda / To'langan
        """
        # Format numbers with thousand separators
        def fmt_price(price: int) -> str:
            return f"{price:,}".replace(",", " ")

        # Order ID or timestamp
        order_ref = order.order_id[:8] if order.order_id else datetime.now().strftime("%H%M%S")

        # Payment status emoji
        payment_emoji = "✅" if order.payment_status == "paid" else "⏳"
        payment_text = "To'langan" if order.payment_status == "paid" else "Kutilmoqda"

        if not order.payment_required:
            payment_emoji = "💵"
            payment_text = "Naqd to'lov (yetkazib berishda)"

        # Delivery label
        delivery_label = DELIVERY_LABELS.get(order.delivery_type, "Noma'lum")

        message = f"""🛒 <b>YANGI BUYURTMA</b> #{order_ref}

👤 <b>Mijoz:</b> {order.customer_name}
📞 <b>Telefon:</b> {order.customer_phone}
📍 <b>Manzil:</b> {order.delivery_address}
🚚 <b>Yetkazib berish:</b> {delivery_label}

📦 <b>Mahsulot:</b> {order.product_name}
🔢 <b>Miqdor:</b> {order.product_quantity} ta
💰 <b>Narx:</b> {fmt_price(order.product_price)} so'm
🚛 <b>Yetkazib berish:</b> {fmt_price(order.delivery_price)} so'm
💵 <b>Jami:</b> {fmt_price(order.total_price)} so'm

{payment_emoji} <b>To'lov:</b> {payment_text}"""

        # Add Telegram contact if available
        if order.telegram_username:
            message += f"\n\n📱 <b>Telegram:</b> @{order.telegram_username}"
        elif order.telegram_user_id:
            message += f"\n\n📱 <b>Telegram ID:</b> {order.telegram_user_id}"

        return message

    async def send_to_channel(
        self,
        order: OrderData,
        channel_id: str = None,
        bot_token: str = None
    ) -> Dict[str, Any]:
        """
        Send order notification to Telegram channel.

        Args:
            order: OrderData object
            channel_id: Telegram channel ID (e.g., "-1001234567890" or "@channel_name")
            bot_token: Bot token (must be admin in channel)

        Returns:
            {"success": True/False, "message_id": ..., "error": ...}
        """
        token = bot_token or self.bot_token
        chat_id = channel_id or self.default_channel_id

        if not token:
            return {"success": False, "error": "TELEGRAM_BOT_TOKEN not configured"}

        if not chat_id:
            return {"success": False, "error": "Channel ID not configured"}

        message_text = self.format_order_message(order)

        url = f"https://api.telegram.org/bot{token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": message_text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True
        }

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(url, json=payload, timeout=10) as response:
                    result = await response.json()

                    if result.get("ok"):
                        message_id = result.get("result", {}).get("message_id")
                        print(f"✅ Order notification sent to channel: {chat_id}, message_id: {message_id}")
                        return {"success": True, "message_id": message_id}
                    else:
                        error = result.get("description", "Unknown error")
                        print(f"❌ Failed to send order notification: {error}")
                        return {"success": False, "error": error}

        except asyncio.TimeoutError:
            return {"success": False, "error": "Request timeout"}
        except Exception as e:
            print(f"❌ Order notification error: {e}")
            return {"success": False, "error": str(e)}

    async def send_order_update(
        self,
        channel_id: str,
        order_id: str,
        status: str,
        bot_token: str = None
    ) -> Dict[str, Any]:
        """
        Send order status update to channel.

        Args:
            channel_id: Telegram channel ID
            order_id: Order ID
            status: New status (paid, delivered, cancelled)
        """
        token = bot_token or self.bot_token

        if not token:
            return {"success": False, "error": "Bot token not configured"}

        status_messages = {
            "paid": "✅ To'lov qabul qilindi",
            "delivered": "📦 Yetkazib berildi",
            "cancelled": "❌ Bekor qilindi"
        }

        status_text = status_messages.get(status, f"📋 Status: {status}")
        message = f"🔔 <b>Buyurtma #{order_id[:8]}</b>\n\n{status_text}"

        url = f"https://api.telegram.org/bot{token}/sendMessage"
        payload = {
            "chat_id": channel_id,
            "text": message,
            "parse_mode": "HTML"
        }

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(url, json=payload, timeout=10) as response:
                    result = await response.json()
                    return {"success": result.get("ok", False)}
        except Exception as e:
            return {"success": False, "error": str(e)}


# Singleton instance
_order_notification_service: Optional[OrderNotificationService] = None


def get_order_notification_service() -> OrderNotificationService:
    """Get or create order notification service singleton"""
    global _order_notification_service
    if _order_notification_service is None:
        _order_notification_service = OrderNotificationService()
    return _order_notification_service
