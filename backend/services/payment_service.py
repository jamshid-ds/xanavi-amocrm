#!/usr/bin/env python3
"""
Payment Service - Payme and Click Integration

Handles:
- Payment link generation
- Webhook verification
- Order status updates
"""

import os
import json
import base64
import hashlib
import uuid
import requests
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, Tuple
from dataclasses import dataclass
from enum import Enum


class PaymentProvider(str, Enum):
    PAYME = "payme"
    CLICK = "click"


class OrderStatus(str, Enum):
    PENDING = "pending"
    AWAITING_CONFIRMATION = "awaiting_confirmation"  # Payment reported, waiting admin check
    PAID = "paid"
    CANCELLED = "cancelled"
    REFUNDED = "refunded"
    DELIVERED = "delivered"


@dataclass
class PaymentConfig:
    """Payment provider configuration"""
    # Payme
    payme_merchant_id: str = ""
    payme_key: str = ""
    payme_test_key: str = ""
    payme_test_mode: bool = True

    # Click
    click_service_id: str = ""
    click_merchant_id: str = ""
    click_merchant_user_id: str = ""
    click_secret_key: str = ""
    click_test_mode: bool = True

    @classmethod
    def from_env(cls) -> "PaymentConfig":
        """Load config from environment variables"""
        return cls(
            payme_merchant_id=os.getenv("PAYME_MERCHANT_ID", ""),
            payme_key=os.getenv("PAYME_KEY", ""),
            payme_test_key=os.getenv("PAYME_TEST_KEY", ""),
            payme_test_mode=os.getenv("PAYME_TEST_MODE", "true").lower() == "true",
            click_service_id=os.getenv("CLICK_SERVICE_ID", ""),
            click_merchant_id=os.getenv("CLICK_MERCHANT_ID", ""),
            click_merchant_user_id=os.getenv("CLICK_MERCHANT_USER_ID", ""),
            click_secret_key=os.getenv("CLICK_SECRET_KEY", ""),
            click_test_mode=os.getenv("CLICK_TEST_MODE", "true").lower() == "true",
        )


class PaymentService:
    """
    Payment service for Payme and Click integration
    """

    def __init__(self, config: Optional[PaymentConfig] = None):
        self.config = config or PaymentConfig.from_env()

    # ============================================
    # ORDER MANAGEMENT
    # ============================================

    def create_order(
        self,
        user_id: int,
        bot_id: str,
        telegram_user_id: str,
        amount: int,  # in so'm
        telegram_username: str = None,
        customer_name: str = None,
        customer_phone: str = None,
        product_name: str = None,
        product_quantity: int = 1,
        delivery_address: str = None,
    ) -> str:
        """
        Create a new order in database.
        Returns order_id.
        """
        import time
        import sqlite3
        from backend.database import get_db

        # Validation
        if not isinstance(amount, (int, float)) or amount <= 0:
            raise ValueError(f"Invalid amount: {amount}. Must be positive number.")
        if amount > 100_000_000:  # Max 100 million so'm
            raise ValueError(f"Amount too large: {amount}. Max is 100,000,000 so'm.")
        if not user_id or user_id < 1:
            raise ValueError(f"Invalid user_id: {user_id}")
        if not telegram_user_id:
            raise ValueError("telegram_user_id is required")
        if not bot_id:
            raise ValueError("bot_id is required")

        order_id = str(uuid.uuid4())
        amount_tiyin = int(amount) * 100  # Convert to tiyin

        # Retry logic for database locks
        max_retries = 5
        for attempt in range(max_retries):
            try:
                with get_db() as conn:
                    cursor = conn.cursor()
                    cursor.execute("""
                        INSERT INTO orders (
                            id, user_id, bot_id, telegram_user_id, telegram_username,
                            customer_name, customer_phone, product_name, product_quantity,
                            delivery_address, amount, status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
                    """, (
                        order_id, user_id, bot_id, telegram_user_id, telegram_username,
                        customer_name, customer_phone, product_name, product_quantity,
                        delivery_address, amount_tiyin
                    ))
                    conn.commit()
                return order_id
            except sqlite3.OperationalError as e:
                if "database is locked" in str(e) and attempt < max_retries - 1:
                    time.sleep(0.1 * (attempt + 1))  # Exponential backoff
                    continue
                raise

        return order_id

    def get_order(self, order_id: str) -> Optional[Dict[str, Any]]:
        """Get order by ID"""
        from backend.database import get_db

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM orders WHERE id = ?", (order_id,))
            row = cursor.fetchone()
            if row:
                return dict(row)
        return None

    def update_order_status(
        self,
        order_id: str,
        status: OrderStatus,
        payment_provider: str = None,
        payment_id: str = None
    ) -> bool:
        """Update order status"""
        from backend.database import get_db

        with get_db() as conn:
            cursor = conn.cursor()

            updates = ["status = ?"]
            params = [status.value]

            if status == OrderStatus.PAID:
                updates.append("paid_at = ?")
                params.append(datetime.now().isoformat())

            if payment_provider:
                updates.append("payment_provider = ?")
                params.append(payment_provider)

            if payment_id:
                updates.append("payment_id = ?")
                params.append(payment_id)

            params.append(order_id)

            cursor.execute(
                f"UPDATE orders SET {', '.join(updates)} WHERE id = ?",
                params
            )
            conn.commit()
            return cursor.rowcount > 0

    # ============================================
    # PAYME INTEGRATION
    # ============================================

    def generate_payme_link(
        self,
        order_id: str,
        amount: int,  # in tiyin
        return_url: str = None
    ) -> str:
        """
        Generate Payme payment link.

        URL format: https://checkout.paycom.uz/{base64_encoded_params}
        """
        merchant_id = self.config.payme_merchant_id

        # Build params - use 'transaction' as account field (configured in Payme cabinet)
        # Also include order_id for our tracking
        params = f"m={merchant_id};ac.transaction={order_id};a={amount}"

        if return_url:
            params += f";c={return_url}"

        # Base64 encode
        encoded = base64.b64encode(params.encode()).decode()

        return f"https://checkout.paycom.uz/{encoded}"

    def verify_payme_signature(self, request_data: Dict, auth_header: str) -> bool:
        """
        Verify Payme webhook signature.
        Auth header format: Basic base64(merchant_id:key)
        """
        try:
            # Decode auth header
            if not auth_header.startswith("Basic "):
                return False

            encoded = auth_header[6:]
            decoded = base64.b64decode(encoded).decode()
            merchant_id, key = decoded.split(":")

            # Check merchant ID
            if merchant_id != self.config.payme_merchant_id:
                return False

            # Check key
            expected_key = self.config.payme_test_key if self.config.payme_test_mode else self.config.payme_key
            return key == expected_key

        except Exception as e:
            print(f"Payme signature verification error: {e}")
            return False

    def handle_payme_webhook(self, method: str, params: Dict) -> Dict:
        """
        Handle Payme JSON-RPC webhook.

        Methods:
        - CheckPerformTransaction
        - CreateTransaction
        - PerformTransaction
        - CancelTransaction
        - CheckTransaction
        """
        from backend.database import get_db

        if method == "CheckPerformTransaction":
            return self._payme_check_perform(params)

        elif method == "CreateTransaction":
            return self._payme_create_transaction(params)

        elif method == "PerformTransaction":
            return self._payme_perform_transaction(params)

        elif method == "CancelTransaction":
            return self._payme_cancel_transaction(params)

        elif method == "CheckTransaction":
            return self._payme_check_transaction(params)

        else:
            return {"error": {"code": -32601, "message": "Method not found"}}

    def _payme_check_perform(self, params: Dict) -> Dict:
        """Check if transaction can be performed"""
        order_id = params.get("account", {}).get("order_id")
        amount = params.get("amount")

        order = self.get_order(order_id)

        if not order:
            return {"error": {"code": -31050, "message": "Order not found"}}

        if order["status"] != "pending":
            return {"error": {"code": -31051, "message": "Order already processed"}}

        if order["amount"] != amount:
            return {"error": {"code": -31001, "message": "Invalid amount"}}

        return {"result": {"allow": True}}

    def _payme_create_transaction(self, params: Dict) -> Dict:
        """Create payment transaction"""
        from backend.database import get_db

        transaction_id = params.get("id")
        order_id = params.get("account", {}).get("order_id")
        amount = params.get("amount")
        time_ms = params.get("time")

        order = self.get_order(order_id)
        if not order:
            return {"error": {"code": -31050, "message": "Order not found"}}

        # Create transaction record
        with get_db() as conn:
            cursor = conn.cursor()

            # Check if transaction already exists
            cursor.execute(
                "SELECT * FROM payment_transactions WHERE provider_transaction_id = ? AND provider = 'payme'",
                (transaction_id,)
            )
            existing = cursor.fetchone()

            if existing:
                return {
                    "result": {
                        "create_time": int(existing["created_at"].timestamp() * 1000) if existing["created_at"] else time_ms,
                        "transaction": existing["id"],
                        "state": existing["state"] or 1
                    }
                }

            # Create new transaction
            tx_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO payment_transactions (
                    id, order_id, provider, provider_transaction_id, amount, state, status
                ) VALUES (?, ?, 'payme', ?, ?, 1, 'pending')
            """, (tx_id, order_id, transaction_id, amount))
            conn.commit()

        return {
            "result": {
                "create_time": time_ms,
                "transaction": tx_id,
                "state": 1
            }
        }

    def _payme_perform_transaction(self, params: Dict) -> Dict:
        """Perform (confirm) transaction - with race condition protection"""
        from backend.database import get_db

        transaction_id = params.get("id")

        with get_db() as conn:
            cursor = conn.cursor()

            # Find transaction
            cursor.execute(
                "SELECT * FROM payment_transactions WHERE provider_transaction_id = ? AND provider = 'payme'",
                (transaction_id,)
            )
            tx = cursor.fetchone()

            if not tx:
                return {"error": {"code": -31003, "message": "Transaction not found"}}

            if tx["state"] == 2:
                # Already performed
                return {
                    "result": {
                        "transaction": tx["id"],
                        "perform_time": int(datetime.fromisoformat(tx["performed_at"]).timestamp() * 1000) if tx["performed_at"] else 0,
                        "state": 2
                    }
                }

            # ATOMIC UPDATE - prevents race condition
            # Only update if state is still 1 (created, not performed)
            now = datetime.now()
            cursor.execute("""
                UPDATE payment_transactions
                SET state = 2, status = 'confirmed', performed_at = ?
                WHERE id = ? AND state = 1
            """, (now.isoformat(), tx["id"]))

            if cursor.rowcount == 0:
                # Another request already processed this - re-fetch and return
                cursor.execute("SELECT * FROM payment_transactions WHERE id = ?", (tx["id"],))
                tx = cursor.fetchone()
                return {
                    "result": {
                        "transaction": tx["id"],
                        "perform_time": int(datetime.fromisoformat(tx["performed_at"]).timestamp() * 1000) if tx["performed_at"] else 0,
                        "state": tx["state"]
                    }
                }

            # Update order - only if not already paid (prevent webhook-after-manual race)
            cursor.execute("""
                UPDATE orders
                SET status = 'paid', payment_provider = 'payme', payment_id = ?, paid_at = ?
                WHERE id = ? AND status IN ('pending', 'awaiting_confirmation')
            """, (transaction_id, now.isoformat(), tx["order_id"]))

            conn.commit()

        return {
            "result": {
                "transaction": tx["id"],
                "perform_time": int(now.timestamp() * 1000),
                "state": 2
            }
        }

    def _payme_cancel_transaction(self, params: Dict) -> Dict:
        """Cancel transaction"""
        from backend.database import get_db

        transaction_id = params.get("id")
        reason = params.get("reason")

        with get_db() as conn:
            cursor = conn.cursor()

            cursor.execute(
                "SELECT * FROM payment_transactions WHERE provider_transaction_id = ? AND provider = 'payme'",
                (transaction_id,)
            )
            tx = cursor.fetchone()

            if not tx:
                return {"error": {"code": -31003, "message": "Transaction not found"}}

            now = datetime.now()
            new_state = -1 if tx["state"] == 1 else -2

            cursor.execute("""
                UPDATE payment_transactions
                SET state = ?, status = 'cancelled', cancelled_at = ?
                WHERE id = ?
            """, (new_state, now.isoformat(), tx["id"]))

            cursor.execute("""
                UPDATE orders SET status = 'cancelled' WHERE id = ?
            """, (tx["order_id"],))

            conn.commit()

        return {
            "result": {
                "transaction": tx["id"],
                "cancel_time": int(now.timestamp() * 1000),
                "state": new_state
            }
        }

    def _payme_check_transaction(self, params: Dict) -> Dict:
        """Check transaction status"""
        from backend.database import get_db

        transaction_id = params.get("id")

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM payment_transactions WHERE provider_transaction_id = ? AND provider = 'payme'",
                (transaction_id,)
            )
            tx = cursor.fetchone()

            if not tx:
                return {"error": {"code": -31003, "message": "Transaction not found"}}

        result = {
            "transaction": tx["id"],
            "state": tx["state"] or 1,
            "create_time": int(datetime.fromisoformat(tx["created_at"]).timestamp() * 1000) if tx["created_at"] else 0,
        }

        if tx["performed_at"]:
            result["perform_time"] = int(datetime.fromisoformat(tx["performed_at"]).timestamp() * 1000)

        if tx["cancelled_at"]:
            result["cancel_time"] = int(datetime.fromisoformat(tx["cancelled_at"]).timestamp() * 1000)

        return {"result": result}

    # ============================================
    # CLICK INTEGRATION
    # ============================================

    def generate_click_link(
        self,
        order_id: str,
        amount: int,  # in so'm
        return_url: str = None
    ) -> str:
        """
        Generate Click payment link.

        URL format: https://my.click.uz/services/pay?service_id=X&merchant_id=Y&amount=Z&transaction_param=ORDER_ID
        """
        base_url = "https://my.click.uz/services/pay"

        params = {
            "service_id": self.config.click_service_id,
            "merchant_id": self.config.click_merchant_id,
            "amount": amount,
            "transaction_param": order_id
        }

        if return_url:
            params["return_url"] = return_url

        query = "&".join(f"{k}={v}" for k, v in params.items())
        return f"{base_url}?{query}"

    def verify_click_signature(self, params: Dict) -> bool:
        """
        Verify Click webhook signature.

        sign_string = MD5(click_trans_id + service_id + SECRET_KEY + merchant_trans_id + amount + action + sign_time)
        """
        try:
            sign_string = params.get("sign_string", "")

            # Build expected hash
            data = (
                str(params.get("click_trans_id", "")) +
                str(params.get("service_id", "")) +
                self.config.click_secret_key +
                str(params.get("merchant_trans_id", "")) +
                str(params.get("amount", "")) +
                str(params.get("action", "")) +
                str(params.get("sign_time", ""))
            )

            expected = hashlib.md5(data.encode()).hexdigest()
            return sign_string == expected

        except Exception as e:
            print(f"Click signature verification error: {e}")
            return False

    def handle_click_webhook(self, params: Dict) -> Dict:
        """
        Handle Click webhook.

        Actions:
        - 0: Prepare
        - 1: Complete
        """
        from backend.database import get_db

        action = params.get("action")

        if action == 0:
            return self._click_prepare(params)
        elif action == 1:
            return self._click_complete(params)
        else:
            return {"error": -3, "error_note": "Invalid action"}

    def _click_prepare(self, params: Dict) -> Dict:
        """Click prepare - validate order"""
        from backend.database import get_db

        order_id = params.get("merchant_trans_id")
        amount = float(params.get("amount", 0))
        click_trans_id = params.get("click_trans_id")

        order = self.get_order(order_id)

        if not order:
            return {
                "error": -5,
                "error_note": "Order not found",
                "click_trans_id": click_trans_id,
                "merchant_trans_id": order_id
            }

        # Integer comparison to avoid floating-point issues
        order_amount_som = order["amount"] // 100  # Convert from tiyin to so'm (integer)
        received_amount_som = int(amount)  # Amount from Click is in so'm
        if order_amount_som != received_amount_som:
            return {
                "error": -2,
                "error_note": "Invalid amount",
                "click_trans_id": click_trans_id,
                "merchant_trans_id": order_id
            }

        if order["status"] != "pending":
            return {
                "error": -4,
                "error_note": "Order already processed",
                "click_trans_id": click_trans_id,
                "merchant_trans_id": order_id
            }

        # Create transaction record
        with get_db() as conn:
            cursor = conn.cursor()
            tx_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO payment_transactions (
                    id, order_id, provider, provider_transaction_id, amount, state, status
                ) VALUES (?, ?, 'click', ?, ?, 0, 'pending')
            """, (tx_id, order_id, str(click_trans_id), int(amount * 100)))
            conn.commit()

        return {
            "error": 0,
            "error_note": "Success",
            "click_trans_id": click_trans_id,
            "merchant_trans_id": order_id,
            "merchant_prepare_id": tx_id
        }

    def _click_complete(self, params: Dict) -> Dict:
        """Click complete - finalize payment with race condition protection"""
        from backend.database import get_db

        order_id = params.get("merchant_trans_id")
        click_trans_id = params.get("click_trans_id")
        merchant_prepare_id = params.get("merchant_prepare_id")
        error = params.get("error", 0)

        if error != 0:
            # Payment failed/cancelled by user
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    UPDATE payment_transactions
                    SET status = 'cancelled', state = -1, cancelled_at = ?
                    WHERE id = ? AND state = 0
                """, (datetime.now().isoformat(), merchant_prepare_id))
                conn.commit()

            return {
                "error": 0,
                "error_note": "Cancelled",
                "click_trans_id": click_trans_id,
                "merchant_trans_id": order_id
            }

        # Successful payment
        now = datetime.now()

        with get_db() as conn:
            cursor = conn.cursor()

            # ATOMIC UPDATE - only if state is still 0 (pending)
            cursor.execute("""
                UPDATE payment_transactions
                SET status = 'confirmed', state = 1, performed_at = ?
                WHERE id = ? AND state = 0
            """, (now.isoformat(), merchant_prepare_id))

            if cursor.rowcount == 0:
                # Already processed - return success anyway (idempotent)
                return {
                    "error": 0,
                    "error_note": "Already processed",
                    "click_trans_id": click_trans_id,
                    "merchant_trans_id": order_id,
                    "merchant_confirm_id": merchant_prepare_id
                }

            # Update order - only if not already paid
            cursor.execute("""
                UPDATE orders
                SET status = 'paid', payment_provider = 'click', payment_id = ?, paid_at = ?
                WHERE id = ? AND status IN ('pending', 'awaiting_confirmation')
            """, (str(click_trans_id), now.isoformat(), order_id))

            conn.commit()

        return {
            "error": 0,
            "error_note": "Success",
            "click_trans_id": click_trans_id,
            "merchant_trans_id": order_id,
            "merchant_confirm_id": merchant_prepare_id
        }

    # ============================================
    # UTILITY METHODS
    # ============================================

    def generate_payment_links(
        self,
        order_id: str,
        amount_som: int,
        return_url: str = None
    ) -> Dict[str, str]:
        """
        Generate both Payme and Click payment links.
        Returns dict with 'payme' and 'click' keys.
        """
        amount_tiyin = amount_som * 100

        links = {}

        if self.config.payme_merchant_id:
            links["payme"] = self.generate_payme_link(order_id, amount_tiyin, return_url)

        if self.config.click_service_id:
            links["click"] = self.generate_click_link(order_id, amount_som, return_url)

        return links

    def get_pending_orders_for_user(self, telegram_user_id: str) -> list:
        """Get all pending orders for a Telegram user"""
        from backend.database import get_db

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT * FROM orders
                WHERE telegram_user_id = ? AND status = 'pending'
                ORDER BY created_at DESC
            """, (telegram_user_id,))
            return [dict(row) for row in cursor.fetchall()]

    def confirm_payment_with_card(
        self,
        order_id: str,
        card_last4: str,
        payer_name: str = None
    ) -> Dict[str, Any]:
        """
        Confirm payment with card's last 4 digits.
        Sets order to 'awaiting_confirmation' status for admin review.
        """
        from backend.database import get_db

        # Validate card_last4
        if not card_last4 or not isinstance(card_last4, str):
            return {"success": False, "error": "Card last 4 digits required"}
        card_last4 = card_last4.strip()
        if not card_last4.isdigit() or len(card_last4) != 4:
            return {"success": False, "error": "Card last 4 must be exactly 4 digits"}

        # Validate order_id format (should be UUID)
        if not order_id or len(order_id) != 36:
            return {"success": False, "error": "Invalid order ID"}

        order = self.get_order(order_id)
        if not order:
            return {"success": False, "error": "Order not found"}

        if order["status"] not in ["pending", "awaiting_confirmation"]:
            return {"success": False, "error": "Order already processed"}

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE orders
                SET status = 'awaiting_confirmation',
                    card_last4 = ?,
                    payer_name = ?,
                    payment_reported_at = ?
                WHERE id = ?
            """, (card_last4, payer_name, datetime.now().isoformat(), order_id))
            conn.commit()

        return {
            "success": True,
            "message": "Payment reported. Awaiting admin confirmation.",
            "order_id": order_id
        }

    def admin_confirm_order(self, order_id: str) -> Dict[str, Any]:
        """Admin confirms the payment after verification"""
        from backend.database import get_db

        order = self.get_order(order_id)
        if not order:
            return {"success": False, "error": "Order not found"}

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE orders
                SET status = 'paid',
                    paid_at = ?,
                    payment_provider = 'manual'
                WHERE id = ?
            """, (datetime.now().isoformat(), order_id))
            conn.commit()

        return {"success": True, "order_id": order_id}

    def get_orders_awaiting_confirmation(self, user_id: int = None) -> list:
        """Get orders waiting for admin confirmation"""
        from backend.database import get_db

        with get_db() as conn:
            cursor = conn.cursor()
            query = """
                SELECT * FROM orders
                WHERE status = 'awaiting_confirmation'
            """
            params = []

            if user_id:
                query += " AND user_id = ?"
                params.append(user_id)

            query += " ORDER BY payment_reported_at DESC"

            cursor.execute(query, params)
            return [dict(row) for row in cursor.fetchall()]

    def check_payme_transaction(self, order_id: str) -> Dict[str, Any]:
        """
        Check if order has been paid via Payme Subscribe API (receipts.get_all).

        Subscribe API (merchant → Payme):
        - Endpoint: checkout.test.paycom.uz/api (test) or checkout.paycom.uz/api (prod)
        - Auth: X-Auth header with merchant_id:key
        - Method: receipts.get_all - returns all receipts in time range
        - State 4 = paid
        """
        order = self.get_order(order_id)
        if not order:
            return {"success": False, "error": "Order not found"}

        # Calculate time range (last 24 hours)
        now = datetime.now()
        from_time = int((now - timedelta(hours=24)).timestamp() * 1000)
        to_time = int(now.timestamp() * 1000)

        # Subscribe API auth: X-Auth with merchant_id:key (NOT base64 encoded)
        key = self.config.payme_test_key if self.config.payme_test_mode else self.config.payme_key
        merchant_id = self.config.payme_merchant_id
        x_auth = f"{merchant_id}:{key}"

        # Choose endpoint based on test mode
        api_url = "https://checkout.test.paycom.uz/api" if self.config.payme_test_mode else "https://checkout.paycom.uz/api"

        print(f"[PAYME] Subscribe API check (test_mode={self.config.payme_test_mode})")
        print(f"[PAYME] Endpoint: {api_url}")
        print(f"[PAYME] Order ID: {order_id}")

        try:
            response = requests.post(
                api_url,
                json={
                    "id": 1,
                    "method": "receipts.get_all",
                    "params": {
                        "count": 50,
                        "from": from_time,
                        "to": to_time,
                        "offset": 0
                    }
                },
                headers={
                    "X-Auth": x_auth,
                    "Content-Type": "application/json"
                },
                timeout=10
            )

            result = response.json()
            print(f"[PAYME] receipts.get_all response: {json.dumps(result, indent=2)[:500]}...")

            if "error" in result:
                error_msg = result["error"].get("message", "API error")
                error_code = result["error"].get("code", "unknown")
                print(f"[PAYME] API error: {error_code} - {error_msg}")
                return {"success": False, "error": f"{error_code}: {error_msg}"}

            receipts = result.get("result", [])
            print(f"[PAYME] Found {len(receipts)} receipts")

            # Find receipt for our order
            # Payme stores our order_id in account.transaction field
            for receipt in receipts:
                account = receipt.get("account", [])
                receipt_order_id = None

                # account is array: [{name: "transaction", value: "order_id_here"}, ...]
                if isinstance(account, list):
                    for acc in account:
                        acc_name = acc.get("name", "")
                        acc_value = str(acc.get("value", ""))

                        # Check "transaction" field (our order_id is stored here)
                        if acc_name == "transaction" and acc_value == order_id:
                            receipt_order_id = acc_value
                            break
                        # Also check "order_id" field (backup)
                        if acc_name == "order_id" and acc_value == order_id:
                            receipt_order_id = acc_value
                            break

                receipt_state = receipt.get("state")
                receipt_id = receipt.get("_id")

                if receipt_order_id:
                    print(f"[PAYME] ✅ Found matching receipt: id={receipt_id}, state={receipt_state}")

                    if receipt_state == 4:  # state 4 = paid
                        return {
                            "success": True,
                            "paid": True,
                            "transaction_id": receipt_id,
                            "amount": receipt.get("amount"),
                            "pay_time": receipt.get("pay_time")
                        }

            return {"success": True, "paid": False, "message": "Payment not found in receipts"}

        except requests.exceptions.RequestException as e:
            print(f"[PAYME] Request error: {e}")
            return {"success": False, "error": f"Request error: {str(e)}"}
        except Exception as e:
            print(f"[PAYME] API error: {e}")
            return {"success": False, "error": str(e)}

    def auto_verify_payment(self, order_id: str, card_last4: str) -> Dict[str, Any]:
        """
        Verify payment and return immediate result:
        1. Check if order already paid via webhook → TASDIQLANDI
        2. Try Payme Subscribe API → TASDIQLANDI / TASDIQLANMADI
        3. If can't verify → save for manual check
        """
        from backend.database import get_db

        print(f"[PAYMENT] Verifying order {order_id}, card_last4={card_last4}")

        order = self.get_order(order_id)
        if not order:
            return {
                "success": False,
                "verified": False,
                "message_code": "ORDER_NOT_FOUND"
            }

        # 1. Check if already paid via webhook
        if order["status"] == "paid":
            print(f"[PAYMENT] Order {order_id} already paid via webhook")
            # Update card_last4 for reference
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("UPDATE orders SET card_last4 = ? WHERE id = ?", (card_last4, order_id))
                conn.commit()
            return {
                "success": True,
                "verified": True,
                "message_code": "VERIFIED"
            }

        # 2. Try Subscribe API (if configured)
        try:
            payme_result = self.check_payme_transaction(order_id)
            print(f"[PAYMENT] Subscribe API result: {payme_result}")

            if payme_result.get("success") and payme_result.get("paid"):
                # Payment found in Payme!
                now = datetime.now()
                with get_db() as conn:
                    cursor = conn.cursor()
                    cursor.execute("""
                        UPDATE orders
                        SET status = 'paid', paid_at = ?, payment_provider = 'payme',
                            payment_id = ?, card_last4 = ?
                        WHERE id = ?
                    """, (now.isoformat(), payme_result.get("transaction_id"), card_last4, order_id))
                    conn.commit()

                return {
                    "success": True,
                    "verified": True,
                    "message_code": "VERIFIED"
                }
            elif payme_result.get("success") and not payme_result.get("paid"):
                # API worked but payment not found
                self.confirm_payment_with_card(order_id, card_last4)
                return {
                    "success": True,
                    "verified": False,
                    "message_code": "PAYMENT_NOT_FOUND"
                }
        except Exception as e:
            print(f"[PAYMENT] Subscribe API error: {e}")

        # 3. API not available - save card_last4 and wait for webhook
        self.confirm_payment_with_card(order_id, card_last4)

        # Check one more time if webhook came while we were checking
        order = self.get_order(order_id)
        if order and order["status"] == "paid":
            return {
                "success": True,
                "verified": True,
                "message_code": "VERIFIED"
            }

        return {
            "success": True,
            "verified": False,
            "message_code": "CHECKING"
        }


# Singleton instance
_payment_service: Optional[PaymentService] = None


def get_payment_service() -> PaymentService:
    """Get or create payment service singleton"""
    global _payment_service
    if _payment_service is None:
        _payment_service = PaymentService()
    return _payment_service
