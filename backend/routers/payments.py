#!/usr/bin/env python3
"""
Payment Webhooks Router - Payme and Click

Handles:
- POST /api/payments/payme - Payme JSON-RPC webhook
- POST /api/payments/click - Click webhook
- GET /api/payments/orders - List orders
- POST /api/payments/orders - Create order and get payment links
"""

from fastapi import APIRouter, Request, HTTPException, Header, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional, Dict, Any
import json
from datetime import datetime
from sqlalchemy import select, update

from backend.services.payment_service import (
    get_payment_service,
    PaymentService,
    OrderStatus
)
from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import Order

router = APIRouter(prefix="/api/payments", tags=["payments"])


# ============================================
# SCHEMAS
# ============================================

class CreateOrderRequest(BaseModel):
    bot_id: str
    telegram_user_id: str
    amount: int  # in so'm
    telegram_username: Optional[str] = None
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    product_name: Optional[str] = None
    product_quantity: int = 1
    delivery_address: Optional[str] = None
    return_url: Optional[str] = None


class OrderResponse(BaseModel):
    order_id: str
    amount: int
    status: str
    payment_links: Dict[str, str]


# ============================================
# PAYME WEBHOOK
# ============================================

@router.post("/payme")
async def payme_webhook(
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """
    Payme JSON-RPC 2.0 webhook endpoint.

    Expected format:
    {
        "id": 1,
        "method": "CheckPerformTransaction",
        "params": {...}
    }
    """
    payment_service = get_payment_service()

    # Verify signature
    if not payment_service.verify_payme_signature({}, authorization or ""):
        return JSONResponse(
            content={
                "error": {
                    "code": -32504,
                    "message": "Unauthorized"
                }
            },
            status_code=200  # Payme expects 200 even for errors
        )

    try:
        body = await request.json()
    except Exception:
        return JSONResponse(
            content={
                "error": {
                    "code": -32700,
                    "message": "Parse error"
                }
            },
            status_code=200
        )

    request_id = body.get("id")
    method = body.get("method")
    params = body.get("params", {})

    print(f"📥 Payme webhook: {method} - {json.dumps(params)[:200]}")

    # Handle method
    result = payment_service.handle_payme_webhook(method, params)

    response = {"id": request_id}
    response.update(result)

    print(f"📤 Payme response: {json.dumps(response)[:200]}")

    return JSONResponse(content=response, status_code=200)


# ============================================
# CLICK WEBHOOK
# ============================================

@router.post("/click")
async def click_webhook(request: Request):
    """
    Click webhook endpoint.

    Expected form data with:
    - click_trans_id
    - service_id
    - merchant_trans_id
    - amount
    - action (0=prepare, 1=complete)
    - sign_string
    - sign_time
    """
    payment_service = get_payment_service()

    try:
        # Click sends form data
        form_data = await request.form()
        params = {k: v for k, v in form_data.items()}

        # Convert numeric fields
        params["action"] = int(params.get("action", 0))
        params["error"] = int(params.get("error", 0))

    except Exception as e:
        print(f"❌ Click webhook parse error: {e}")
        return JSONResponse(
            content={"error": -8, "error_note": "Parse error"},
            status_code=200
        )

    print(f"📥 Click webhook: action={params.get('action')} - {json.dumps(params)[:200]}")

    # Verify signature
    if not payment_service.verify_click_signature(params):
        print("❌ Click signature verification failed")
        return JSONResponse(
            content={"error": -1, "error_note": "Signature verification failed"},
            status_code=200
        )

    # Handle webhook
    result = payment_service.handle_click_webhook(params)

    print(f"📤 Click response: {json.dumps(result)[:200]}")

    return JSONResponse(content=result, status_code=200)


# ============================================
# ORDER MANAGEMENT API
# ============================================

@router.post("/orders", response_model=OrderResponse)
async def create_order(
    order_request: CreateOrderRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Create a new order and return payment links.
    """
    payment_service = get_payment_service()

    # Create order
    order_id = payment_service.create_order(
        user_id=current_user["id"],
        bot_id=order_request.bot_id,
        telegram_user_id=order_request.telegram_user_id,
        amount=order_request.amount,
        telegram_username=order_request.telegram_username,
        customer_name=order_request.customer_name,
        customer_phone=order_request.customer_phone,
        product_name=order_request.product_name,
        product_quantity=order_request.product_quantity,
        delivery_address=order_request.delivery_address,
    )

    # Generate payment links
    payment_links = payment_service.generate_payment_links(
        order_id=order_id,
        amount_som=order_request.amount,
        return_url=order_request.return_url
    )

    return OrderResponse(
        order_id=order_id,
        amount=order_request.amount,
        status="pending",
        payment_links=payment_links
    )


@router.get("/orders/{order_id}")
async def get_order(
    order_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get order details"""
    payment_service = get_payment_service()

    order = payment_service.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Check ownership
    if order["user_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    return order


@router.get("/orders")
async def list_orders(
    telegram_user_id: Optional[str] = None,
    status: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    """List orders for current user"""
    async with get_async_db() as session:
        query = select(Order).where(Order.user_id == current_user["id"])

        if telegram_user_id:
            query = query.where(Order.telegram_user_id == telegram_user_id)

        if status:
            query = query.where(Order.status == status)

        query = query.order_by(Order.created_at.desc()).limit(100)

        result = await session.execute(query)
        orders_list = result.scalars().all()

        orders = [
            {
                "id": o.id,
                "user_id": o.user_id,
                "bot_id": o.bot_id,
                "telegram_user_id": o.telegram_user_id,
                "telegram_username": o.telegram_username,
                "amount": o.amount,
                "status": o.status,
                "payment_provider": o.payment_provider,
                "transaction_id": o.transaction_id,
                "customer_name": o.customer_name,
                "customer_phone": o.customer_phone,
                "product_name": o.product_name,
                "product_quantity": o.product_quantity,
                "delivery_address": o.delivery_address,
                "card_last4": o.card_last4,
                "payer_name": o.payer_name,
                "created_at": o.created_at.isoformat() if o.created_at else None,
                "paid_at": o.paid_at.isoformat() if o.paid_at else None,
                "metadata": o.order_metadata
            }
            for o in orders_list
        ]

    return {"orders": orders}


# ============================================
# BOT INTEGRATION HELPER
# ============================================

async def create_order_for_bot(
    user_id: int,
    bot_id: str,
    telegram_user_id: str,
    telegram_username: str,
    amount: int,
    product_name: str = None,
    customer_name: str = None,
    delivery_address: str = None
) -> Dict[str, Any]:
    """
    Helper function for bot to create order and get payment links.
    Called from execute.py when bot needs to send payment links.
    """
    payment_service = get_payment_service()

    order_id = payment_service.create_order(
        user_id=user_id,
        bot_id=bot_id,
        telegram_user_id=telegram_user_id,
        telegram_username=telegram_username,
        amount=amount,
        product_name=product_name,
        customer_name=customer_name,
        delivery_address=delivery_address,
    )

    payment_links = payment_service.generate_payment_links(
        order_id=order_id,
        amount_som=amount
    )

    return {
        "order_id": order_id,
        "amount": amount,
        "payment_links": payment_links
    }


async def check_order_status(order_id: str) -> Optional[str]:
    """Check if order is paid"""
    payment_service = get_payment_service()
    order = payment_service.get_order(order_id)
    if order:
        return order["status"]
    return None


# ============================================
# MANUAL PAYMENT CONFIRMATION (Card Last 4)
# ============================================

class ConfirmPaymentRequest(BaseModel):
    order_id: str
    card_last4: str  # Last 4 digits of payer's card
    payer_name: Optional[str] = None


@router.post("/confirm-payment")
async def confirm_payment_with_card(
    data: ConfirmPaymentRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Customer reports payment with card's last 4 digits.
    Order goes to 'awaiting_confirmation' status.
    """
    payment_service = get_payment_service()

    # Validate card_last4
    if not data.card_last4.isdigit() or len(data.card_last4) != 4:
        raise HTTPException(status_code=400, detail="Card last 4 digits must be exactly 4 numbers")

    result = payment_service.confirm_payment_with_card(
        order_id=data.order_id,
        card_last4=data.card_last4,
        payer_name=data.payer_name
    )

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])

    return result


@router.post("/orders/{order_id}/approve")
async def admin_approve_order(
    order_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Admin approves payment after verification"""
    payment_service = get_payment_service()

    # Check order belongs to user's bot
    order = payment_service.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order["user_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    result = payment_service.admin_confirm_order(order_id)

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])

    return {"success": True, "message": "Order approved", "order_id": order_id}


@router.get("/orders/awaiting")
async def get_awaiting_orders(current_user: dict = Depends(get_current_user)):
    """Get orders awaiting confirmation for admin"""
    payment_service = get_payment_service()
    orders = payment_service.get_orders_awaiting_confirmation(user_id=current_user["id"])
    return {"orders": orders}


# Helper for bot to confirm payment
async def bot_confirm_payment(order_id: str, card_last4: str, payer_name: str = None) -> Dict[str, Any]:
    """
    Called by bot when customer reports payment with card last 4 digits.
    First tries auto-verification via Payme API, falls back to manual.
    """
    payment_service = get_payment_service()
    return payment_service.auto_verify_payment(order_id, card_last4)


# ============================================
# WEBHOOK STATUS CHECK
# ============================================

@router.get("/webhook-status")
async def webhook_status():
    """
    Check webhook configuration status.
    Use this to verify your setup.

    Configure in Payme cabinet:
    - Endpoint URL: https://yourdomain.com/api/payments/payme
    - Method: POST
    """
    payment_service = get_payment_service()

    return {
        "status": "ready",
        "payme_webhook": "/api/payments/payme",
        "click_webhook": "/api/payments/click",
        "payme_merchant_id": payment_service.config.payme_merchant_id[:8] + "..." if payment_service.config.payme_merchant_id else None,
        "payme_test_mode": payment_service.config.payme_test_mode,
        "instructions": {
            "payme": "Payme kabinetida endpoint URL ni o'rnating: https://yourdomain.com/api/payments/payme",
            "click": "Click kabinetida endpoint URL ni o'rnating: https://yourdomain.com/api/payments/click"
        }
    }


@router.get("/test-payme-api")
async def test_payme_api(current_user: dict = Depends(get_current_user)):
    """
    Test Payme Subscribe API connection.
    Calls receipts.get_all to verify credentials are working.
    """
    payment_service = get_payment_service()

    # Try to fetch recent receipts
    from datetime import timedelta
    now = datetime.now()
    from_time = int((now - timedelta(hours=24)).timestamp() * 1000)
    to_time = int(now.timestamp() * 1000)

    key = payment_service.config.payme_test_key if payment_service.config.payme_test_mode else payment_service.config.payme_key
    merchant_id = payment_service.config.payme_merchant_id
    x_auth = f"{merchant_id}:{key}"
    api_url = "https://checkout.test.paycom.uz/api" if payment_service.config.payme_test_mode else "https://checkout.paycom.uz/api"

    import requests as req
    try:
        response = req.post(
            api_url,
            json={
                "id": 1,
                "method": "receipts.get_all",
                "params": {
                    "count": 5,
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

        if "error" in result:
            return {
                "success": False,
                "endpoint": api_url,
                "test_mode": payment_service.config.payme_test_mode,
                "error": result["error"]
            }

        receipts = result.get("result", [])
        return {
            "success": True,
            "endpoint": api_url,
            "test_mode": payment_service.config.payme_test_mode,
            "receipts_count": len(receipts),
            "message": "Payme Subscribe API ishlayapti! ✅"
        }

    except Exception as e:
        return {
            "success": False,
            "endpoint": api_url,
            "test_mode": payment_service.config.payme_test_mode,
            "error": str(e)
        }


@router.get("/check-order-payment/{order_id}")
async def check_order_payment(order_id: str, current_user: dict = Depends(get_current_user)):
    """
    Check if an order has been paid via Payme API.
    Useful for debugging payment flow.
    """
    payment_service = get_payment_service()

    # Validate order ownership
    order = payment_service.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["user_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    result = payment_service.check_payme_transaction(order_id)

    return {
        "order_id": order_id,
        "order_status": order["status"],
        "order_amount": order["amount"],
        "payme_check": result
    }


# ============================================
# QUICK MANUAL CONFIRMATION (for testing ONLY)
# ============================================

@router.post("/quick-confirm/{order_id}")
async def quick_confirm_order(
    order_id: str,
    current_user: dict = Depends(get_current_user)  # Requires authentication
):
    """
    Quickly mark an order as paid (for testing without webhook).
    Requires authentication and order ownership.

    ⚠️ FOR TESTING ONLY - In production use webhook or admin approval.
    """
    import os

    # Optional: Disable in production
    # if os.getenv("ENVIRONMENT") == "production":
    #     raise HTTPException(status_code=403, detail="Not available in production")

    # Verify order ownership
    payment_service = get_payment_service()
    order = payment_service.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["user_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="Access denied - not your order")

    async with get_async_db() as session:
        result = await session.execute(
            update(Order)
            .where(Order.id == order_id, Order.status.in_(["pending", "awaiting_confirmation"]))
            .values(status="paid", paid_at=datetime.now(), payment_provider="manual_test")
        )

        if result.rowcount > 0:
            return {"success": True, "message": f"Order {order_id} marked as paid"}
        else:
            return {"success": False, "message": "Order not found or already processed"}
