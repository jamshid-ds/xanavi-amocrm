"""
Instagram Graph API Client

Handles all communication with Meta's Instagram Messaging API:
- Sending messages (text, quick replies)
- Webhook signature verification
- User profile retrieval
- Ice breakers configuration
"""

import hmac
import hashlib
import httpx
from typing import Optional

GRAPH_API_BASE = "https://graph.facebook.com/v21.0"


class InstagramGraphClient:
    """Client for Instagram Messaging via Meta Graph API"""

    def __init__(self, page_id: str, access_token: str, app_secret: str = None):
        self.page_id = page_id
        self.access_token = access_token
        self.app_secret = app_secret

    async def send_message(self, recipient_id: str, text: str) -> dict:
        """
        Send a text message to an Instagram user.

        Args:
            recipient_id: Instagram-scoped user ID (IGSID)
            text: Message text (max 1000 bytes UTF-8)

        Returns:
            API response dict with recipient_id and message_id
        """
        url = f"{GRAPH_API_BASE}/{self.page_id}/messages"
        payload = {
            "recipient": {"id": recipient_id},
            "message": {"text": text},
            "messaging_type": "RESPONSE",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(url, json=payload)
            data = response.json()

            if response.status_code != 200:
                error = data.get("error", {})
                raise InstagramGraphAPIError(
                    message=error.get("message", "Unknown error"),
                    code=error.get("code"),
                    subcode=error.get("error_subcode"),
                    fbtrace_id=error.get("fbtrace_id")
                )

            return data

    async def send_quick_replies(
        self,
        recipient_id: str,
        text: str,
        replies: list[dict]
    ) -> dict:
        """
        Send a message with quick reply buttons.

        Args:
            recipient_id: Instagram-scoped user ID
            text: Message text
            replies: List of quick reply dicts, e.g.:
                [{"content_type": "text", "title": "Yes", "payload": "YES"}]
                Max 13 buttons. Only visible on Instagram mobile app.
        """
        url = f"{GRAPH_API_BASE}/{self.page_id}/messages"
        payload = {
            "recipient": {"id": recipient_id},
            "message": {
                "text": text,
                "quick_replies": replies[:13]  # Max 13 buttons
            },
            "messaging_type": "RESPONSE",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(url, json=payload)
            data = response.json()

            if response.status_code != 200:
                error = data.get("error", {})
                raise InstagramGraphAPIError(
                    message=error.get("message", "Unknown error"),
                    code=error.get("code"),
                    subcode=error.get("error_subcode"),
                    fbtrace_id=error.get("fbtrace_id")
                )

            return data

    async def send_image(self, recipient_id: str, image_url: str) -> dict:
        """Send an image message."""
        url = f"{GRAPH_API_BASE}/{self.page_id}/messages"
        payload = {
            "recipient": {"id": recipient_id},
            "message": {
                "attachment": {
                    "type": "image",
                    "payload": {"url": image_url}
                }
            },
            "messaging_type": "RESPONSE",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(url, json=payload)
            data = response.json()

            if response.status_code != 200:
                error = data.get("error", {})
                raise InstagramGraphAPIError(
                    message=error.get("message", "Unknown error"),
                    code=error.get("code"),
                    subcode=error.get("error_subcode"),
                    fbtrace_id=error.get("fbtrace_id")
                )

            return data

    async def download_media(self, media_url: str, timeout: int = 30) -> tuple:
        """
        Download media from Meta CDN URL.

        Meta CDN URLs expire in ~300 seconds, so this must be called
        immediately when the webhook arrives.

        Args:
            media_url: Meta CDN URL from attachments[0].payload.url
            timeout: Download timeout in seconds

        Returns:
            Tuple of (bytes, content_type) e.g. (b'...', 'image/jpeg')

        Raises:
            InstagramGraphAPIError: If download fails or media too large
        """
        max_size = 20 * 1024 * 1024  # 20MB

        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.get(media_url)

            if response.status_code != 200:
                raise InstagramGraphAPIError(
                    message=f"Media download failed: HTTP {response.status_code}",
                    code=response.status_code
                )

            content_type = response.headers.get("content-type", "application/octet-stream")
            data = response.content

            if len(data) > max_size:
                raise InstagramGraphAPIError(
                    message=f"Media too large: {len(data)} bytes (max {max_size})",
                    code=413
                )

            return data, content_type

    async def get_user_profile(self, user_id: str) -> dict:
        """
        Get Instagram user profile info.

        Returns:
            Dict with 'name', 'profile_pic' (if available)
        """
        url = f"{GRAPH_API_BASE}/{user_id}"
        params = {
            "fields": "name,profile_pic",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(url, params=params)
            if response.status_code == 200:
                return response.json()
            return {"id": user_id, "name": "Unknown"}

    async def set_ice_breakers(self, ice_breakers: list[dict]) -> dict:
        """
        Set ice breaker questions for first-time conversations.

        Args:
            ice_breakers: List of dicts, e.g.:
                [{"question": "What products do you offer?", "payload": "PRODUCTS"}]
                Max 4 ice breakers.
        """
        url = f"{GRAPH_API_BASE}/{self.page_id}/messenger_profile"
        payload = {
            "platform": "instagram",
            "ice_breakers": ice_breakers[:4],  # Max 4
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(url, json=payload)
            return response.json()

    async def delete_ice_breakers(self) -> dict:
        """Remove all ice breakers."""
        url = f"{GRAPH_API_BASE}/{self.page_id}/messenger_profile"
        params = {
            "fields": "ice_breakers",
            "platform": "instagram",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.delete(url, params=params)
            return response.json()

    async def pass_thread_control(self, recipient_id: str, target_app_id: str = "263902037430900") -> dict:
        """
        Pass conversation control to another app (e.g., Page Inbox for human agent).

        Args:
            recipient_id: Instagram-scoped user ID
            target_app_id: Target app ID. Default is Page Inbox (263902037430900)
        """
        url = f"{GRAPH_API_BASE}/{self.page_id}/pass_thread_control"
        payload = {
            "recipient": {"id": recipient_id},
            "target_app_id": target_app_id,
            "metadata": "Escalating to human agent",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(url, json=payload)
            return response.json()

    async def take_thread_control(self, recipient_id: str) -> dict:
        """Take back conversation control from human agent."""
        url = f"{GRAPH_API_BASE}/{self.page_id}/take_thread_control"
        payload = {
            "recipient": {"id": recipient_id},
            "metadata": "Bot resuming",
            "access_token": self.access_token
        }

        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(url, json=payload)
            return response.json()

    @staticmethod
    def verify_webhook_signature(payload: bytes, signature: str, app_secret: str) -> bool:
        """
        Verify Meta webhook signature (X-Hub-Signature-256 header).

        Args:
            payload: Raw request body bytes
            signature: Value of X-Hub-Signature-256 header (e.g., "sha256=abc123...")
            app_secret: Facebook App Secret

        Returns:
            True if signature is valid
        """
        if not signature or not signature.startswith("sha256="):
            return False

        expected = hmac.new(
            app_secret.encode("utf-8"),
            payload,
            hashlib.sha256
        ).hexdigest()

        received = signature[7:]  # Remove "sha256=" prefix
        return hmac.compare_digest(expected, received)


class InstagramGraphAPIError(Exception):
    """Error from Instagram Graph API"""

    def __init__(self, message: str, code: int = None, subcode: int = None, fbtrace_id: str = None):
        self.message = message
        self.code = code
        self.subcode = subcode
        self.fbtrace_id = fbtrace_id
        super().__init__(self.message)

    def __str__(self):
        parts = [self.message]
        if self.code:
            parts.append(f"code={self.code}")
        if self.subcode:
            parts.append(f"subcode={self.subcode}")
        return " | ".join(parts)

    @property
    def is_rate_limited(self) -> bool:
        """Check if error is due to rate limiting (code 4 or 32)"""
        return self.code in (4, 32)

    @property
    def is_token_expired(self) -> bool:
        """Check if access token has expired (code 190)"""
        return self.code == 190

    @property
    def is_outside_window(self) -> bool:
        """Check if message is outside 24-hour window (subcode 2534015)"""
        return self.subcode == 2534015
