"""
Voice Commands WebSocket Router

Provides real-time command channel between Voice AI Agent and Frontend.
Agent sends commands (setFilter, navigate, etc.) → Backend → WebSocket → Frontend executes

Architecture:
  Voice Agent ──HTTP POST──► /api/voice/command ──WebSocket──► Frontend
                                    │
                          (broadcasts to user's room)
"""

import os
import json
import logging
import asyncio
from typing import Dict, Set, Optional
from datetime import datetime
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, Depends, Query
from pydantic import BaseModel
from typing import List, Any

from backend.dependencies import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/voice", tags=["Voice Commands"])


# ============================================
# Connection Manager
# ============================================

class ConnectionManager:
    """
    Manages WebSocket connections for voice command broadcasting.
    Each user can have multiple connections (multiple tabs/devices).
    """

    def __init__(self):
        # user_id -> set of WebSocket connections
        self.active_connections: Dict[int, Set[WebSocket]] = {}
        # room_name -> user_id (for agent to find user)
        self.room_to_user: Dict[str, int] = {}

    async def connect(self, websocket: WebSocket, user_id: int, room_name: str = None):
        """Accept and register a new WebSocket connection"""
        await websocket.accept()

        if user_id not in self.active_connections:
            self.active_connections[user_id] = set()
        self.active_connections[user_id].add(websocket)

        # Map room to user if provided
        if room_name:
            self.room_to_user[room_name] = user_id

        logger.info(f"WebSocket connected: user={user_id}, room={room_name}, total_connections={len(self.active_connections[user_id])}")

    def disconnect(self, websocket: WebSocket, user_id: int, room_name: str = None):
        """Remove a WebSocket connection"""
        if user_id in self.active_connections:
            self.active_connections[user_id].discard(websocket)
            if not self.active_connections[user_id]:
                del self.active_connections[user_id]

        # Remove room mapping if this was the last connection
        if room_name and room_name in self.room_to_user:
            del self.room_to_user[room_name]

        logger.info(f"WebSocket disconnected: user={user_id}, room={room_name}")

    async def send_to_user(self, user_id: int, message: dict) -> bool:
        """Send message to all connections of a user"""
        if user_id not in self.active_connections:
            logger.warning(f"No active connections for user {user_id}")
            return False

        message_json = json.dumps(message, ensure_ascii=False)
        disconnected = set()

        for websocket in self.active_connections[user_id]:
            try:
                await websocket.send_text(message_json)
            except Exception as e:
                logger.error(f"Failed to send to websocket: {e}")
                disconnected.add(websocket)

        # Clean up disconnected sockets
        for ws in disconnected:
            self.active_connections[user_id].discard(ws)

        return len(self.active_connections[user_id]) > 0

    async def send_to_room(self, room_name: str, message: dict) -> bool:
        """Send message to user associated with a room"""
        user_id = self.room_to_user.get(room_name)
        if user_id:
            return await self.send_to_user(user_id, message)
        logger.warning(f"No user found for room {room_name}")
        return False

    def get_user_for_room(self, room_name: str) -> Optional[int]:
        """Get user_id for a room name"""
        return self.room_to_user.get(room_name)


# Global connection manager
manager = ConnectionManager()


# ============================================
# Pydantic Models
# ============================================

class VoiceCommand(BaseModel):
    """Command from Voice Agent to Frontend"""
    command: str  # setTimeFilter, setOperatorFilter, navigateTo, search, setSourceFilter
    params: dict = {}
    room_name: Optional[str] = None  # Optional: send to specific room
    user_id: Optional[int] = None  # Optional: send to specific user


class CommandResponse(BaseModel):
    """Response after command is sent"""
    success: bool
    message: str
    delivered_to: int = 0  # Number of connections that received the command


# ============================================
# Available Commands (MCP-style tools for agent)
# ============================================

AVAILABLE_COMMANDS = {
    "setTimeFilter": {
        "description": "Set time filter for data view",
        "params": {
            "filter": {
                "type": "string",
                "enum": ["today", "this_week", "this_month", "this_year", "all_time"],
                "description": "Time period filter"
            }
        },
        "examples": [
            "Bugungi ma'lumotlarni ko'rsat → setTimeFilter({filter: 'today'})",
            "Haftalik statistika → setTimeFilter({filter: 'this_week'})"
        ]
    },
    "setOperatorFilter": {
        "description": "Filter by operator name or ID",
        "params": {
            "operator_name": {
                "type": "string",
                "description": "Operator name to filter by"
            },
            "operator_id": {
                "type": "integer",
                "description": "Operator ID to filter by (optional)"
            }
        },
        "examples": [
            "Aziz operatorini ko'rsat → setOperatorFilter({operator_name: 'Aziz'})"
        ]
    },
    "navigateTo": {
        "description": "Navigate to a specific page",
        "params": {
            "page": {
                "type": "string",
                "enum": ["calls", "operators", "dashboard", "objections", "chat"],
                "description": "Page to navigate to"
            }
        },
        "examples": [
            "Qo'ng'iroqlar sahifasini och → navigateTo({page: 'calls'})",
            "Dashboard'ga o'tish → navigateTo({page: 'dashboard'})"
        ]
    },
    "search": {
        "description": "Search for text in current view",
        "params": {
            "query": {
                "type": "string",
                "description": "Search query"
            }
        },
        "examples": [
            "+998901234567 raqamini qidir → search({query: '+998901234567'})"
        ]
    },
    "setSourceFilter": {
        "description": "Filter by source type (call, telegram, instagram)",
        "params": {
            "sources": {
                "type": "array",
                "items": {"type": "string", "enum": ["call", "telegram", "instagram"]},
                "description": "Source types to show"
            }
        },
        "examples": [
            "Faqat telefon qo'ng'iroqlarini ko'rsat → setSourceFilter({sources: ['call']})"
        ]
    },
    "clearFilters": {
        "description": "Clear all filters and show all data",
        "params": {},
        "examples": [
            "Barcha filterlarni o'chir → clearFilters()"
        ]
    },
    "showNotification": {
        "description": "Show a notification message to the user",
        "params": {
            "message": {
                "type": "string",
                "description": "Notification message"
            },
            "type": {
                "type": "string",
                "enum": ["info", "success", "warning", "error"],
                "description": "Notification type"
            }
        },
        "examples": [
            "Foydalanuvchiga xabar ko'rsat → showNotification({message: 'Tayyor!', type: 'success'})"
        ]
    }
}


# ============================================
# WebSocket Endpoint
# ============================================

@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(...),  # JWT token for authentication
    room: str = Query(default=None)  # Optional room name
):
    """
    WebSocket endpoint for receiving voice commands.

    Frontend connects with JWT token and optional room name.
    Commands are sent as JSON messages with structure:
    {
        "command": "setTimeFilter",
        "params": {"filter": "today"},
        "timestamp": "2024-01-01T12:00:00Z"
    }
    """
    # Authenticate user from token
    try:
        from backend.auth import decode_token
        user = decode_token(token)
        user_id = user["id"]
    except Exception as e:
        logger.error(f"WebSocket auth failed: {e}")
        await websocket.close(code=4001, reason="Authentication failed")
        return

    # Connect
    await manager.connect(websocket, user_id, room)

    try:
        # Send welcome message
        await websocket.send_json({
            "type": "connected",
            "message": "Voice command channel connected",
            "user_id": user_id,
            "room": room,
            "available_commands": list(AVAILABLE_COMMANDS.keys())
        })

        # Keep connection alive and handle incoming messages
        while True:
            try:
                # Wait for ping/pong or client messages
                data = await asyncio.wait_for(
                    websocket.receive_text(),
                    timeout=30.0  # Ping every 30 seconds
                )

                # Handle client messages (e.g., ping, ack)
                try:
                    message = json.loads(data)
                    if message.get("type") == "ping":
                        await websocket.send_json({"type": "pong"})
                    elif message.get("type") == "ack":
                        logger.debug(f"Command acknowledged: {message.get('command_id')}")
                except json.JSONDecodeError:
                    pass

            except asyncio.TimeoutError:
                # Send ping to keep connection alive
                try:
                    await websocket.send_json({"type": "ping"})
                except:
                    break

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected normally: user={user_id}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
    finally:
        manager.disconnect(websocket, user_id, room)


# ============================================
# HTTP Endpoints for Agent
# ============================================

@router.post("/command", response_model=CommandResponse)
async def send_command(command: VoiceCommand):
    """
    Send a command from Voice Agent to Frontend.

    This endpoint is called by the Voice AI Agent when it needs to
    control the frontend (set filters, navigate, etc.)

    The command is broadcast to all connected WebSocket clients
    for the specified user or room.
    """
    # Validate command
    if command.command not in AVAILABLE_COMMANDS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown command: {command.command}. Available: {list(AVAILABLE_COMMANDS.keys())}"
        )

    # Build message
    message = {
        "type": "command",
        "command": command.command,
        "params": command.params,
        "timestamp": datetime.utcnow().isoformat()
    }

    # Send to user or room
    success = False
    delivered_to = 0

    if command.room_name:
        success = await manager.send_to_room(command.room_name, message)
        user_id = manager.get_user_for_room(command.room_name)
        if user_id and user_id in manager.active_connections:
            delivered_to = len(manager.active_connections[user_id])
    elif command.user_id:
        success = await manager.send_to_user(command.user_id, message)
        if command.user_id in manager.active_connections:
            delivered_to = len(manager.active_connections[command.user_id])
    else:
        raise HTTPException(
            status_code=400,
            detail="Either room_name or user_id must be provided"
        )

    logger.info(f"Command sent: {command.command} → delivered_to={delivered_to}")

    return CommandResponse(
        success=success,
        message="Command sent" if success else "No active connections",
        delivered_to=delivered_to
    )


@router.get("/commands")
async def get_available_commands():
    """
    Get list of available commands with descriptions.

    This is used by the Voice Agent to understand what commands
    it can send to control the frontend.
    """
    return {
        "commands": AVAILABLE_COMMANDS,
        "usage": "POST /api/voice/command with command name and params"
    }


@router.get("/connections")
async def get_active_connections(user: dict = Depends(get_current_user)):
    """
    Get active WebSocket connections for debugging.
    Returns count of connections per user (admin only in future).
    """
    return {
        "total_users": len(manager.active_connections),
        "total_connections": sum(len(conns) for conns in manager.active_connections.values()),
        "rooms": list(manager.room_to_user.keys())
    }
