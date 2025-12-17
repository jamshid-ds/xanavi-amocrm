"""
AI Chat Router - Custom AI chat system endpoints
Replaces Dify with direct LLM integration
"""

import json
import uuid
import sqlite3
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel

from backend.database import get_db
from backend.dependencies import get_current_user
from backend.services.llm_service import LLMService, AVAILABLE_TOOLS

router = APIRouter(prefix="/api/ai", tags=["AI Chat"])


# ============================================
# Pydantic Models
# ============================================

class AIConfig(BaseModel):
    bot_name: str = "Xanavi AI"
    bot_avatar: str = "atom"
    provider: str = "gemini"
    model: str = "gemini-2.5-flash"
    temperature: float = 0.4
    max_tokens: int = 4096
    system_prompt: Optional[str] = None
    enabled_tools: List[str] = ["stats", "operators", "quality", "objections", "search"]


class AIConfigUpdate(BaseModel):
    bot_name: Optional[str] = None
    bot_avatar: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    system_prompt: Optional[str] = None
    enabled_tools: Optional[List[str]] = None


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None


class ChatMessage(BaseModel):
    id: int
    role: str
    content: str
    tool_name: Optional[str] = None
    created_at: str


class ChatResponse(BaseModel):
    message: str
    conversation_id: str
    tokens_used: int


class ConversationSummary(BaseModel):
    id: str
    title: Optional[str]
    message_count: int
    created_at: str
    updated_at: str


# ============================================
# Default System Prompt
# ============================================

DEFAULT_SYSTEM_PROMPT = """Sen Xanavi AI yordamchisisisan - call center va savdo bo'limi uchun maxsus yaratilgan sun'iy intellekt.

Sening vazifalaring:
1. Qo'ng'iroqlar statistikasini tahlil qilish
2. Operatorlar samaradorligini baholash
3. Sifat ko'rsatkichlarini ko'rsatish
4. E'tirozlar bilan ishlashni tahlil qilish

Qoidalar:
- Har doim o'zbek tilida javob ber
- Qisqa va aniq javoblar ber
- Statistika so'ralganda tegishli tool'dan foydalaning
- Raqamlarni formatlangan holda ko'rsat (masalan: 1,234)
- Foizlarni bir xonali aniqlikda ko'rsat (masalan: 85.5%)

Mavjud tool'lar:
- get_stats: Umumiy statistika
- get_operators: Operatorlar reytingi
- get_quality: Sifat baholash
- get_objections: E'tirozlar statistikasi
- search_data: Qidiruv"""


# ============================================
# Tool Executor
# ============================================

async def execute_tool(tool_name: str, args: dict, user_id: int) -> dict:
    """Execute a tool and return results"""
    with get_db() as conn:
        cursor = conn.cursor()

        if tool_name == "get_stats":
            # General statistics
            now = datetime.now()
            today_start = int(datetime(now.year, now.month, now.day).timestamp())

            cursor.execute("SELECT COUNT(*) FROM calls WHERE user_id = ?", (user_id,))
            total_calls = cursor.fetchone()[0]

            cursor.execute(
                "SELECT COUNT(*) FROM calls WHERE user_id = ? AND call_created_at >= ?",
                (user_id, today_start)
            )
            calls_today = cursor.fetchone()[0]

            cursor.execute(
                "SELECT COUNT(DISTINCT responsible_user_id) FROM calls WHERE user_id = ? AND responsible_user_id IS NOT NULL",
                (user_id,)
            )
            total_operators = cursor.fetchone()[0]

            cursor.execute("""
                SELECT AVG(cqs.total_score)
                FROM call_quality_scores cqs
                JOIN calls c ON c.id = cqs.call_id
                WHERE c.user_id = ? AND cqs.total_score IS NOT NULL
            """, (user_id,))
            avg_quality = cursor.fetchone()[0] or 0

            return {
                "jami_qongiroqlar": total_calls,
                "bugungi_qongiroqlar": calls_today,
                "operatorlar_soni": total_operators,
                "ortacha_sifat_bali": round(avg_quality, 1)
            }

        elif tool_name == "get_operators":
            limit = args.get("limit", 10)
            today_start = int(datetime.now().replace(hour=0, minute=0, second=0).timestamp())

            cursor.execute("""
                SELECT
                    c.operator_name,
                    COUNT(*) as total_calls,
                    AVG(cqs.total_score) as avg_score,
                    SUM(CASE WHEN c.call_created_at >= ? THEN 1 ELSE 0 END) as calls_today
                FROM calls c
                LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
                WHERE c.user_id = ? AND c.responsible_user_id IS NOT NULL
                GROUP BY c.responsible_user_id, c.operator_name
                ORDER BY avg_score DESC NULLS LAST
                LIMIT ?
            """, (today_start, user_id, limit))

            operators = []
            for row in cursor.fetchall():
                operators.append({
                    "ism": row[0] or "Noma'lum",
                    "jami_qongiroqlar": row[1],
                    "ortacha_ball": round(row[2] or 0, 1),
                    "bugungi": row[3]
                })

            best = operators[0]["ism"] if operators else None
            return {
                "operatorlar": operators,
                "eng_yaxshi": best
            }

        elif tool_name == "get_quality":
            days = args.get("days", 30)
            from datetime import timedelta
            start_date = int((datetime.now() - timedelta(days=days)).timestamp())

            cursor.execute("""
                SELECT
                    AVG(cqs.total_score) as avg_total,
                    AVG(cqs.opening_score) as avg_opening,
                    AVG(cqs.discovery_score) as avg_discovery,
                    AVG(cqs.presentation_score) as avg_presentation,
                    AVG(cqs.objection_score) as avg_objection,
                    AVG(cqs.closing_score) as avg_closing,
                    COUNT(*) as count
                FROM call_quality_scores cqs
                JOIN calls c ON c.id = cqs.call_id
                WHERE c.user_id = ? AND c.call_created_at >= ?
            """, (user_id, start_date))

            row = cursor.fetchone()
            return {
                "ortacha_umumiy_ball": round(row[0] or 0, 1),
                "ochilish": round(row[1] or 0, 1),
                "kashfiyot": round(row[2] or 0, 1),
                "taqdimot": round(row[3] or 0, 1),
                "etiroz": round(row[4] or 0, 1),
                "yakunlash": round(row[5] or 0, 1),
                "baholangan_qongiroqlar": row[6]
            }

        elif tool_name == "get_objections":
            days = args.get("days", 30)
            from datetime import timedelta
            start_date = int((datetime.now() - timedelta(days=days)).timestamp())

            cursor.execute("""
                SELECT COUNT(*) as total
                FROM objection_instances co
                JOIN calls c ON c.id = co.call_id
                WHERE c.user_id = ? AND c.call_created_at >= ?
            """, (user_id, start_date))
            total_objections = cursor.fetchone()[0]

            cursor.execute("""
                SELECT
                    COUNT(CASE WHEN co.was_resolved = 1 THEN 1 END) as resolved,
                    COUNT(*) as total
                FROM objection_instances co
                JOIN calls c ON c.id = co.call_id
                WHERE c.user_id = ? AND c.call_created_at >= ?
            """, (user_id, start_date))
            row = cursor.fetchone()
            success_rate = (row[0] / row[1] * 100) if row[1] > 0 else 0

            cursor.execute("""
                SELECT oc.name, COUNT(*) as count
                FROM objection_instances co
                JOIN objection_categories oc ON oc.id = co.category_id
                JOIN calls c ON c.id = co.call_id
                WHERE c.user_id = ? AND c.call_created_at >= ?
                GROUP BY oc.id, oc.name
                ORDER BY count DESC
                LIMIT 5
            """, (user_id, start_date))

            top_categories = [{"turi": r[0], "soni": r[1]} for r in cursor.fetchall()]

            return {
                "jami_etirozlar": total_objections,
                "hal_qilingan_foiz": round(success_rate, 1),
                "top_kategoriyalar": top_categories
            }

        elif tool_name == "search_data":
            query = args.get("query", "")
            if not query:
                return {"xato": "Qidiruv so'zi kiritilmagan"}

            results = {"operatorlar": [], "qongiroqlar": []}

            # Search operators
            cursor.execute("""
                SELECT operator_name, COUNT(*) as call_count, AVG(cqs.total_score) as avg_score
                FROM calls c
                LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
                WHERE c.user_id = ? AND c.operator_name LIKE ?
                GROUP BY operator_name
                LIMIT 5
            """, (user_id, f"%{query}%"))

            for row in cursor.fetchall():
                results["operatorlar"].append({
                    "ism": row[0],
                    "qongiroqlar": row[1],
                    "ball": round(row[2] or 0, 1)
                })

            # Search by phone
            cursor.execute("""
                SELECT c.phone_number, c.operator_name, c.call_created_at, cqs.total_score
                FROM calls c
                LEFT JOIN call_quality_scores cqs ON c.id = cqs.call_id
                WHERE c.user_id = ? AND c.phone_number LIKE ?
                ORDER BY c.call_created_at DESC
                LIMIT 5
            """, (user_id, f"%{query}%"))

            for row in cursor.fetchall():
                results["qongiroqlar"].append({
                    "telefon": row[0],
                    "operator": row[1],
                    "sana": datetime.fromtimestamp(row[2]).strftime("%Y-%m-%d %H:%M") if row[2] else None,
                    "ball": row[3]
                })

            return results

        else:
            return {"xato": f"Noma'lum tool: {tool_name}"}


# ============================================
# Helper Functions
# ============================================

def get_or_create_config(conn, user_id: int) -> dict:
    """Get user's AI config or create default"""
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM user_ai_config WHERE user_id = ?", (user_id,))
    row = cursor.fetchone()

    if row:
        return {
            "bot_name": row["bot_name"],
            "bot_avatar": row["bot_avatar"],
            "provider": row["provider"],
            "model": row["model"],
            "temperature": row["temperature"],
            "max_tokens": row["max_tokens"],
            "system_prompt": row["system_prompt"] or DEFAULT_SYSTEM_PROMPT,
            "enabled_tools": json.loads(row["enabled_tools"]) if row["enabled_tools"] else []
        }

    # Create default config
    cursor.execute("""
        INSERT INTO user_ai_config (user_id, system_prompt, enabled_tools)
        VALUES (?, ?, ?)
    """, (user_id, DEFAULT_SYSTEM_PROMPT, json.dumps(["stats", "operators", "quality", "objections", "search"])))
    conn.commit()

    return {
        "bot_name": "Xanavi AI",
        "bot_avatar": "atom",
        "provider": "gemini",
        "model": "gemini-2.5-flash",
        "temperature": 0.4,
        "max_tokens": 4096,
        "system_prompt": DEFAULT_SYSTEM_PROMPT,
        "enabled_tools": ["stats", "operators", "quality", "objections", "search"]
    }


# ============================================
# Endpoints
# ============================================

@router.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    user: dict = Depends(get_current_user)
):
    """
    Main chat endpoint - sends message and gets AI response
    """
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()

        # Get user config
        config = get_or_create_config(conn, user_id)

        # Get or create conversation
        conversation_id = request.conversation_id
        if not conversation_id:
            conversation_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO chat_conversations (id, user_id, title)
                VALUES (?, ?, ?)
            """, (conversation_id, user_id, request.message[:50]))
            conn.commit()

        # Load conversation history
        cursor.execute("""
            SELECT role, content, tool_name, tool_output
            FROM chat_messages
            WHERE conversation_id = ?
            ORDER BY created_at ASC
            LIMIT 20
        """, (conversation_id,))

        messages = []
        for row in cursor.fetchall():
            msg = {"role": row["role"], "content": row["content"]}
            if row["tool_name"]:
                msg["tool_name"] = row["tool_name"]
            messages.append(msg)

        # Add current user message
        messages.append({"role": "user", "content": request.message})

        # Save user message
        cursor.execute("""
            INSERT INTO chat_messages (conversation_id, role, content)
            VALUES (?, 'user', ?)
        """, (conversation_id, request.message))

        # Initialize LLM service
        try:
            llm = LLMService(
                provider=config["provider"],
                model=config["model"],
                config={
                    "temperature": config["temperature"],
                    "max_tokens": config["max_tokens"],
                    "system_prompt": config["system_prompt"]
                }
            )
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"LLM xatosi: {str(e)}")

        # Tool executor wrapper
        async def tool_executor(tool_name: str, args: dict) -> dict:
            return await execute_tool(tool_name, args, user_id)

        # Get AI response with tool calling
        response = await llm.chat_with_tools(
            messages=messages,
            enabled_tools=config["enabled_tools"],
            tool_executor=tool_executor,
            max_iterations=5
        )

        if response["type"] == "error":
            ai_message = response["content"]
        else:
            ai_message = response["content"]

        # Save AI response
        cursor.execute("""
            INSERT INTO chat_messages (conversation_id, role, content, tokens_input, tokens_output)
            VALUES (?, 'assistant', ?, ?, ?)
        """, (conversation_id, ai_message, response.get("tokens_input", 0), response.get("tokens_output", 0)))

        # Update conversation
        cursor.execute("""
            UPDATE chat_conversations
            SET message_count = message_count + 2,
                total_tokens = total_tokens + ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (response.get("tokens_input", 0) + response.get("tokens_output", 0), conversation_id))

        conn.commit()

        return ChatResponse(
            message=ai_message,
            conversation_id=conversation_id,
            tokens_used=response.get("tokens_input", 0) + response.get("tokens_output", 0)
        )


@router.get("/config", response_model=AIConfig)
async def get_config(user: dict = Depends(get_current_user)):
    """Get user's AI configuration"""
    with get_db() as conn:
        config = get_or_create_config(conn, user["id"])
        return AIConfig(**config)


@router.put("/config", response_model=AIConfig)
async def update_config(
    config_update: AIConfigUpdate,
    user: dict = Depends(get_current_user)
):
    """Update user's AI configuration"""
    user_id = user["id"]

    with get_db() as conn:
        cursor = conn.cursor()

        # Ensure config exists
        get_or_create_config(conn, user_id)

        # Build update query
        updates = []
        params = []

        if config_update.bot_name is not None:
            updates.append("bot_name = ?")
            params.append(config_update.bot_name)

        if config_update.bot_avatar is not None:
            updates.append("bot_avatar = ?")
            params.append(config_update.bot_avatar)

        if config_update.provider is not None:
            updates.append("provider = ?")
            params.append(config_update.provider)

        if config_update.model is not None:
            updates.append("model = ?")
            params.append(config_update.model)

        if config_update.temperature is not None:
            updates.append("temperature = ?")
            params.append(config_update.temperature)

        if config_update.max_tokens is not None:
            updates.append("max_tokens = ?")
            params.append(config_update.max_tokens)

        if config_update.system_prompt is not None:
            updates.append("system_prompt = ?")
            params.append(config_update.system_prompt)

        if config_update.enabled_tools is not None:
            updates.append("enabled_tools = ?")
            params.append(json.dumps(config_update.enabled_tools))

        if updates:
            updates.append("updated_at = CURRENT_TIMESTAMP")
            params.append(user_id)

            query = f"UPDATE user_ai_config SET {', '.join(updates)} WHERE user_id = ?"
            cursor.execute(query, params)
            conn.commit()

        return AIConfig(**get_or_create_config(conn, user_id))


@router.get("/models")
async def get_models():
    """Get available AI models"""
    return LLMService.get_available_models()


@router.get("/tools")
async def get_tools():
    """Get available tools"""
    tools = []
    for tool_id, tool_info in AVAILABLE_TOOLS.items():
        tools.append({
            "id": tool_id,
            "name": tool_info["name"],
            "description": tool_info["description"]
        })
    return tools


@router.get("/conversations", response_model=List[ConversationSummary])
async def get_conversations(
    limit: int = Query(default=20, le=100),
    user: dict = Depends(get_current_user)
):
    """Get user's chat conversations"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, title, message_count, created_at, updated_at
            FROM chat_conversations
            WHERE user_id = ?
            ORDER BY updated_at DESC
            LIMIT ?
        """, (user["id"], limit))

        conversations = []
        for row in cursor.fetchall():
            conversations.append(ConversationSummary(
                id=row["id"],
                title=row["title"],
                message_count=row["message_count"],
                created_at=str(row["created_at"]),
                updated_at=str(row["updated_at"])
            ))

        return conversations


@router.get("/conversations/{conversation_id}/messages", response_model=List[ChatMessage])
async def get_conversation_messages(
    conversation_id: str,
    user: dict = Depends(get_current_user)
):
    """Get messages for a conversation"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Verify ownership
        cursor.execute(
            "SELECT id FROM chat_conversations WHERE id = ? AND user_id = ?",
            (conversation_id, user["id"])
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Conversation not found")

        cursor.execute("""
            SELECT id, role, content, tool_name, created_at
            FROM chat_messages
            WHERE conversation_id = ?
            ORDER BY created_at ASC
        """, (conversation_id,))

        messages = []
        for row in cursor.fetchall():
            messages.append(ChatMessage(
                id=row["id"],
                role=row["role"],
                content=row["content"],
                tool_name=row["tool_name"],
                created_at=str(row["created_at"])
            ))

        return messages


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str,
    user: dict = Depends(get_current_user)
):
    """Delete a conversation"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Verify ownership and delete
        cursor.execute(
            "DELETE FROM chat_conversations WHERE id = ? AND user_id = ?",
            (conversation_id, user["id"])
        )
        conn.commit()

        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Conversation not found")

        return {"success": True}


@router.delete("/conversations")
async def clear_all_conversations(user: dict = Depends(get_current_user)):
    """Delete all conversations for user"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "DELETE FROM chat_conversations WHERE user_id = ?",
            (user["id"],)
        )
        conn.commit()

        return {"success": True, "deleted": cursor.rowcount}
