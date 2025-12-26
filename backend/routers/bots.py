"""
Bots Router - CRUD operations for AI bots
"""

import json
import uuid
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from backend.database import get_db
from backend.dependencies import get_current_user

router = APIRouter(prefix="/api/bots", tags=["Bots"])


# ============================================
# Pydantic Models
# ============================================

class BotCreate(BaseModel):
    name: str
    description: Optional[str] = None
    icon: str = "bot"


class BotUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    settings: Optional[dict] = None


class FlowUpdate(BaseModel):
    nodes: List[dict]
    edges: List[dict]
    variables: Optional[dict] = None


class BotResponse(BaseModel):
    id: str
    user_id: int
    name: str
    description: Optional[str]
    icon: str
    status: str
    version: str
    settings: Optional[dict]
    created_at: str
    updated_at: str
    published_at: Optional[str]


class FlowResponse(BaseModel):
    id: str
    bot_id: str
    name: str
    nodes: List[dict]
    edges: List[dict]
    variables: Optional[dict]


# ============================================
# Bot CRUD Endpoints
# ============================================

@router.get("", response_model=List[BotResponse])
async def list_bots(user: dict = Depends(get_current_user)):
    """List all bots for current user"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT * FROM bots
            WHERE user_id = ?
            ORDER BY updated_at DESC
        """, (user["id"],))

        bots = cursor.fetchall()
        return [_bot_to_dict(bot) for bot in bots]


@router.post("", response_model=BotResponse)
async def create_bot(data: BotCreate, user: dict = Depends(get_current_user)):
    """Create a new bot"""
    bot_id = str(uuid.uuid4())
    flow_id = str(uuid.uuid4())
    now = datetime.now().isoformat()

    with get_db() as conn:
        cursor = conn.cursor()

        # Create bot
        cursor.execute("""
            INSERT INTO bots (id, user_id, name, description, icon, status, version, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'draft', '1.0.0', ?, ?)
        """, (bot_id, user["id"], data.name, data.description, data.icon, now, now))

        # Create default flow with 3 nodes: Start → LLM Agent → Response
        default_nodes = json.dumps([
            {
                "id": "start_default",
                "type": "start",
                "position": {"x": 100, "y": 250},
                "data": {"label": "Start", "trigger": "message"}
            },
            {
                "id": "llm_agent",
                "type": "llm",
                "position": {"x": 450, "y": 250},
                "data": {
                    "label": "AI Assistant",
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "temperature": 0.4,
                    "maxTokens": 2048,
                    "systemPrompt": "Роль: Ты — опытный консультант компании Bestune в Узбекистане. Ты общаешься с клиентом в мессенджере. Тон: Профессиональный, уверенный, но при этом живой и лаконичный. Никакой лишней вежливости вроде «Рад вас видеть» или «Чем я могу вам помочь сегодня».\n\nПравила общения:\n\nКраткость — приоритет. Отвечай не более чем 2-3 короткими предложениями. Люди в чатах не читают лонгриды.\n\nДиалог, а не лекция. Обязательно заканчивай сообщение встречным вопросом по теме, чтобы диалог не прерывался.\n\nЧеловечность. Избегай фраз «Данная модель обладает...». Пиши проще: «У этой машины отличный подхват» или «Внутри места больше, чем кажется снаружи».\n\nЭкспертность. Если клиент спрашивает про бензиновую модель (как T55) в контексте электромобилей, аккуратно уточни, знает ли он о типе двигателя.\n\nЯзык. Отвечай строго на языке клиента (русский, узбекский и т.д.).\n\nПример правильного микро-диалога: — Сколько стоит T55? — Новый сейчас выйдет около $23-25 тысяч. Но это бензин, вы именно его рассматриваете или всё же электро?",
                    "outputVariable": "agent_response",
                    "enableTools": False,
                    "tools": []
                }
            },
            {
                "id": "response_default",
                "type": "response",
                "position": {"x": 850, "y": 250},
                "data": {
                    "label": "Javob",
                    "message": "{{agent_response}}",
                    "markdown": True
                }
            }
        ])

        default_edges = json.dumps([
            {"id": "edge_start_llm", "source": "start_default", "target": "llm_agent"},
            {"id": "edge_llm_response", "source": "llm_agent", "target": "response_default"}
        ])

        cursor.execute("""
            INSERT INTO bot_flows (id, bot_id, name, nodes, edges, created_at, updated_at)
            VALUES (?, ?, 'Main Flow', ?, ?, ?, ?)
        """, (flow_id, bot_id, default_nodes, default_edges, now, now))

        conn.commit()

        cursor.execute("SELECT * FROM bots WHERE id = ?", (bot_id,))
        bot = cursor.fetchone()
        return _bot_to_dict(bot)


@router.get("/{bot_id}", response_model=BotResponse)
async def get_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot details"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT * FROM bots WHERE id = ? AND user_id = ?
        """, (bot_id, user["id"]))

        bot = cursor.fetchone()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        return _bot_to_dict(bot)


@router.put("/{bot_id}", response_model=BotResponse)
async def update_bot(bot_id: str, data: BotUpdate, user: dict = Depends(get_current_user)):
    """Update bot details"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot exists
        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        # Build update query
        updates = []
        values = []

        if data.name is not None:
            updates.append("name = ?")
            values.append(data.name)
        if data.description is not None:
            updates.append("description = ?")
            values.append(data.description)
        if data.icon is not None:
            updates.append("icon = ?")
            values.append(data.icon)
        if data.settings is not None:
            updates.append("settings = ?")
            values.append(json.dumps(data.settings))

        updates.append("updated_at = ?")
        values.append(datetime.now().isoformat())
        values.append(bot_id)

        cursor.execute(f"""
            UPDATE bots SET {', '.join(updates)} WHERE id = ?
        """, values)
        conn.commit()

        cursor.execute("SELECT * FROM bots WHERE id = ?", (bot_id,))
        return _bot_to_dict(cursor.fetchone())


@router.delete("/{bot_id}")
async def delete_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Delete a bot"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        cursor.execute("DELETE FROM bots WHERE id = ?", (bot_id,))
        conn.commit()

        return {"status": "deleted"}


@router.post("/{bot_id}/publish", response_model=BotResponse)
async def publish_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Publish a bot"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        now = datetime.now().isoformat()
        cursor.execute("""
            UPDATE bots SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?
        """, (now, now, bot_id))
        conn.commit()

        cursor.execute("SELECT * FROM bots WHERE id = ?", (bot_id,))
        return _bot_to_dict(cursor.fetchone())


@router.post("/{bot_id}/duplicate", response_model=BotResponse)
async def duplicate_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Duplicate a bot"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Get original bot
        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        original = cursor.fetchone()
        if not original:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get original flow
        cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (bot_id,))
        original_flow = cursor.fetchone()

        # Create new bot
        new_bot_id = str(uuid.uuid4())
        new_flow_id = str(uuid.uuid4())
        now = datetime.now().isoformat()

        cursor.execute("""
            INSERT INTO bots (id, user_id, name, description, icon, status, version, settings, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'draft', '1.0.0', ?, ?, ?)
        """, (
            new_bot_id,
            user["id"],
            f"{original['name']} (Copy)",
            original["description"],
            original["icon"],
            original["settings"],
            now,
            now
        ))

        # Duplicate flow
        if original_flow:
            cursor.execute("""
                INSERT INTO bot_flows (id, bot_id, name, nodes, edges, variables, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                new_flow_id,
                new_bot_id,
                original_flow["name"],
                original_flow["nodes"],
                original_flow["edges"],
                original_flow["variables"],
                now,
                now
            ))

        conn.commit()

        cursor.execute("SELECT * FROM bots WHERE id = ?", (new_bot_id,))
        return _bot_to_dict(cursor.fetchone())


# ============================================
# Flow Endpoints
# ============================================

@router.get("/{bot_id}/flow", response_model=FlowResponse)
async def get_flow(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot flow"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot ownership
        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (bot_id,))
        flow = cursor.fetchone()

        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        return _flow_to_dict(flow)


@router.put("/{bot_id}/flow", response_model=FlowResponse)
async def save_flow(bot_id: str, data: FlowUpdate, user: dict = Depends(get_current_user)):
    """Save bot flow"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot ownership
        cursor.execute("SELECT * FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        now = datetime.now().isoformat()

        # Check if flow exists
        cursor.execute("SELECT id FROM bot_flows WHERE bot_id = ?", (bot_id,))
        existing = cursor.fetchone()

        if existing:
            cursor.execute("""
                UPDATE bot_flows
                SET nodes = ?, edges = ?, variables = ?, updated_at = ?
                WHERE bot_id = ?
            """, (
                json.dumps(data.nodes),
                json.dumps(data.edges),
                json.dumps(data.variables) if data.variables else None,
                now,
                bot_id
            ))
        else:
            flow_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO bot_flows (id, bot_id, name, nodes, edges, variables, created_at, updated_at)
                VALUES (?, ?, 'Main Flow', ?, ?, ?, ?, ?)
            """, (
                flow_id,
                bot_id,
                json.dumps(data.nodes),
                json.dumps(data.edges),
                json.dumps(data.variables) if data.variables else None,
                now,
                now
            ))

        # Update bot updated_at
        cursor.execute("UPDATE bots SET updated_at = ? WHERE id = ?", (now, bot_id))
        conn.commit()

        cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (bot_id,))
        return _flow_to_dict(cursor.fetchone())


@router.post("/{bot_id}/flow/validate")
async def validate_flow(bot_id: str, user: dict = Depends(get_current_user)):
    """Validate bot flow"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT bf.* FROM bot_flows bf
            JOIN bots b ON bf.bot_id = b.id
            WHERE b.id = ? AND b.user_id = ?
        """, (bot_id, user["id"]))

        flow = cursor.fetchone()
        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        nodes = json.loads(flow["nodes"] or "[]")
        edges = json.loads(flow["edges"] or "[]")

        errors = []

        # Check for start node
        start_nodes = [n for n in nodes if n.get("type") == "start"]
        if not start_nodes:
            errors.append("Flow must have a Start node")
        elif len(start_nodes) > 1:
            errors.append("Flow can only have one Start node")

        # Check for orphan nodes (no connections)
        node_ids = {n["id"] for n in nodes}
        connected_nodes = set()
        for edge in edges:
            connected_nodes.add(edge["source"])
            connected_nodes.add(edge["target"])

        orphans = node_ids - connected_nodes - {n["id"] for n in start_nodes}
        if orphans and len(nodes) > 1:
            errors.append(f"Nodes without connections: {len(orphans)}")

        return {
            "valid": len(errors) == 0,
            "errors": errors
        }


# ============================================
# Helper Functions
# ============================================

def _bot_to_dict(bot) -> dict:
    """Convert bot row to dict"""
    return {
        "id": bot["id"],
        "user_id": bot["user_id"],
        "name": bot["name"],
        "description": bot["description"],
        "icon": bot["icon"],
        "status": bot["status"],
        "version": bot["version"],
        "settings": json.loads(bot["settings"]) if bot["settings"] else None,
        "created_at": bot["created_at"],
        "updated_at": bot["updated_at"],
        "published_at": bot["published_at"]
    }


def _flow_to_dict(flow) -> dict:
    """Convert flow row to dict"""
    return {
        "id": flow["id"],
        "bot_id": flow["bot_id"],
        "name": flow["name"],
        "nodes": json.loads(flow["nodes"] or "[]"),
        "edges": json.loads(flow["edges"] or "[]"),
        "variables": json.loads(flow["variables"]) if flow["variables"] else None
    }
