"""
AI Chat Router - Custom AI chat system endpoints
Replaces Dify with direct LLM integration
"""

import json
import uuid
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, update, delete, func, case

from backend.db import get_async_db
from backend.dependencies import get_current_user
from backend.services.llm_service import LLMService, AVAILABLE_TOOLS
from backend.db.models import (
    UserAIConfig, ChatConversation, ChatMessage,
    Call, CallQualityScore, ObjectionCategory, ObjectionInstance
)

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
    async with get_async_db() as session:
        if tool_name == "get_stats":
            # General statistics
            now = datetime.now()
            today_start = int(datetime(now.year, now.month, now.day).timestamp())

            # Total calls
            result = await session.execute(
                select(func.count()).select_from(Call).where(Call.user_id == user_id)
            )
            total_calls = result.scalar() or 0

            # Calls today
            result = await session.execute(
                select(func.count()).select_from(Call)
                .where(Call.user_id == user_id, Call.call_created_at >= today_start)
            )
            calls_today = result.scalar() or 0

            # Total operators
            result = await session.execute(
                select(func.count(func.distinct(Call.responsible_user_id)))
                .where(Call.user_id == user_id, Call.responsible_user_id.isnot(None))
            )
            total_operators = result.scalar() or 0

            # Average quality
            result = await session.execute(
                select(func.avg(CallQualityScore.total_score))
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(Call.user_id == user_id, CallQualityScore.total_score.isnot(None))
            )
            avg_quality = result.scalar() or 0

            return {
                "jami_qongiroqlar": total_calls,
                "bugungi_qongiroqlar": calls_today,
                "operatorlar_soni": total_operators,
                "ortacha_sifat_bali": round(avg_quality, 1)
            }

        elif tool_name == "get_operators":
            limit = args.get("limit", 10)
            today_start = int(datetime.now().replace(hour=0, minute=0, second=0).timestamp())

            # Build aggregation query
            calls_today_agg = func.sum(case((Call.call_created_at >= today_start, 1), else_=0)).label("calls_today")

            result = await session.execute(
                select(
                    Call.operator_name,
                    func.count().label("total_calls"),
                    func.avg(CallQualityScore.total_score).label("avg_score"),
                    calls_today_agg
                )
                .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
                .where(Call.user_id == user_id, Call.responsible_user_id.isnot(None))
                .group_by(Call.responsible_user_id, Call.operator_name)
                .order_by(func.avg(CallQualityScore.total_score).desc().nulls_last())
                .limit(limit)
            )

            operators = []
            for row in result.fetchall():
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
            start_date = int((datetime.now() - timedelta(days=days)).timestamp())

            result = await session.execute(
                select(
                    func.avg(CallQualityScore.total_score).label("avg_total"),
                    func.avg(CallQualityScore.opening_score).label("avg_opening"),
                    func.avg(CallQualityScore.discovery_score).label("avg_discovery"),
                    func.avg(CallQualityScore.presentation_score).label("avg_presentation"),
                    func.avg(CallQualityScore.objection_score).label("avg_objection"),
                    func.avg(CallQualityScore.closing_score).label("avg_closing"),
                    func.count().label("count")
                )
                .join(Call, Call.id == CallQualityScore.call_id)
                .where(Call.user_id == user_id, Call.call_created_at >= start_date)
            )

            row = result.fetchone()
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
            start_date = int((datetime.now() - timedelta(days=days)).timestamp())

            # Total objections
            result = await session.execute(
                select(func.count())
                .select_from(ObjectionInstance)
                .join(Call, Call.id == ObjectionInstance.call_id)
                .where(Call.user_id == user_id, Call.call_created_at >= start_date)
            )
            total_objections = result.scalar() or 0

            # Resolved count for success rate
            result = await session.execute(
                select(
                    func.count(case((ObjectionInstance.was_resolved == True, 1))).label("resolved"),
                    func.count().label("total")
                )
                .join(Call, Call.id == ObjectionInstance.call_id)
                .where(Call.user_id == user_id, Call.call_created_at >= start_date)
            )
            row = result.fetchone()
            success_rate = (row[0] / row[1] * 100) if row[1] > 0 else 0

            # Top categories
            result = await session.execute(
                select(ObjectionCategory.name, func.count().label("count"))
                .select_from(ObjectionInstance)
                .join(ObjectionCategory, ObjectionCategory.id == ObjectionInstance.category_id)
                .join(Call, Call.id == ObjectionInstance.call_id)
                .where(Call.user_id == user_id, Call.call_created_at >= start_date)
                .group_by(ObjectionCategory.id, ObjectionCategory.name)
                .order_by(func.count().desc())
                .limit(5)
            )

            top_categories = [{"turi": r[0], "soni": r[1]} for r in result.fetchall()]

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
            result = await session.execute(
                select(
                    Call.operator_name,
                    func.count().label("call_count"),
                    func.avg(CallQualityScore.total_score).label("avg_score")
                )
                .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
                .where(Call.user_id == user_id, Call.operator_name.ilike(f"%{query}%"))
                .group_by(Call.operator_name)
                .limit(5)
            )

            for row in result.fetchall():
                results["operatorlar"].append({
                    "ism": row[0],
                    "qongiroqlar": row[1],
                    "ball": round(row[2] or 0, 1)
                })

            # Search by phone
            result = await session.execute(
                select(
                    Call.phone_number,
                    Call.operator_name,
                    Call.call_created_at,
                    CallQualityScore.total_score
                )
                .outerjoin(CallQualityScore, Call.id == CallQualityScore.call_id)
                .where(Call.user_id == user_id, Call.phone_number.ilike(f"%{query}%"))
                .order_by(Call.call_created_at.desc())
                .limit(5)
            )

            for row in result.fetchall():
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

async def get_or_create_config(session, user_id: int) -> dict:
    """Get user's AI config or create default"""
    result = await session.execute(
        select(UserAIConfig).where(UserAIConfig.user_id == user_id)
    )
    config = result.scalar_one_or_none()

    if config:
        return {
            "bot_name": config.bot_name or "Xanavi AI",
            "bot_avatar": config.bot_avatar or "atom",
            "provider": config.provider or "gemini",
            "model": config.model or "gemini-2.5-flash",
            "temperature": config.temperature or 0.4,
            "max_tokens": config.max_tokens or 4096,
            "system_prompt": config.system_prompt or DEFAULT_SYSTEM_PROMPT,
            "enabled_tools": config.enabled_tools or []
        }

    # Create default config
    new_config = UserAIConfig(
        user_id=user_id,
        system_prompt=DEFAULT_SYSTEM_PROMPT,
        enabled_tools=["stats", "operators", "quality", "objections", "search"]
    )
    session.add(new_config)
    await session.flush()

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

    async with get_async_db() as session:
        # Get user config
        config = await get_or_create_config(session, user_id)

        # Get or create conversation
        conversation_id = request.conversation_id
        if not conversation_id:
            conversation_id = str(uuid.uuid4())
            conversation = ChatConversation(
                id=conversation_id,
                user_id=user_id,
                title=request.message[:50]
            )
            session.add(conversation)

        # Load conversation history
        result = await session.execute(
            select(ChatMessage.role, ChatMessage.content, ChatMessage.tool_name, ChatMessage.tool_output)
            .where(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.asc())
            .limit(20)
        )

        messages = []
        for row in result.fetchall():
            msg = {"role": row[0], "content": row[1]}
            if row[2]:
                msg["tool_name"] = row[2]
            messages.append(msg)

        # Add current user message
        messages.append({"role": "user", "content": request.message})

        # Save user message
        user_msg = ChatMessage(
            conversation_id=conversation_id,
            role='user',
            content=request.message
        )
        session.add(user_msg)

    # Initialize LLM service (outside of DB transaction for long-running call)
    try:
        llm = LLMService(
            provider=config["provider"],
            model=config["model"],
            config={
                "temperature": config["temperature"],
                "max_tokens": config["max_tokens"],
                "system_prompt": config["system_prompt"]
            },
            datacenter=user.get("datacenter")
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
    async with get_async_db() as session:
        # Save assistant message
        ai_msg = ChatMessage(
            conversation_id=conversation_id,
            role='assistant',
            content=ai_message,
            tokens_input=response.get("tokens_input", 0),
            tokens_output=response.get("tokens_output", 0)
        )
        session.add(ai_msg)

        # Update conversation
        total_tokens = response.get("tokens_input", 0) + response.get("tokens_output", 0)
        await session.execute(
            update(ChatConversation)
            .where(ChatConversation.id == conversation_id)
            .values(
                message_count=ChatConversation.message_count + 2,
                total_tokens=ChatConversation.total_tokens + total_tokens,
                updated_at=datetime.now()
            )
        )

    return ChatResponse(
        message=ai_message,
        conversation_id=conversation_id,
        tokens_used=response.get("tokens_input", 0) + response.get("tokens_output", 0)
    )


@router.get("/config", response_model=AIConfig)
async def get_config(user: dict = Depends(get_current_user)):
    """Get user's AI configuration"""
    async with get_async_db() as session:
        config = await get_or_create_config(session, user["id"])
        return AIConfig(**config)


@router.put("/config", response_model=AIConfig)
async def update_config(
    config_update: AIConfigUpdate,
    user: dict = Depends(get_current_user)
):
    """Update user's AI configuration"""
    user_id = user["id"]

    async with get_async_db() as session:
        # Ensure config exists
        await get_or_create_config(session, user_id)

        # Get config for update
        result = await session.execute(
            select(UserAIConfig).where(UserAIConfig.user_id == user_id)
        )
        config_obj = result.scalar_one_or_none()

        if config_obj:
            # Update fields
            if config_update.bot_name is not None:
                config_obj.bot_name = config_update.bot_name
            if config_update.bot_avatar is not None:
                config_obj.bot_avatar = config_update.bot_avatar
            if config_update.provider is not None:
                config_obj.provider = config_update.provider
            if config_update.model is not None:
                config_obj.model = config_update.model
            if config_update.temperature is not None:
                config_obj.temperature = config_update.temperature
            if config_update.max_tokens is not None:
                config_obj.max_tokens = config_update.max_tokens
            if config_update.system_prompt is not None:
                config_obj.system_prompt = config_update.system_prompt
            if config_update.enabled_tools is not None:
                config_obj.enabled_tools = config_update.enabled_tools

            config_obj.updated_at = datetime.now()
            await session.flush()

        config = await get_or_create_config(session, user_id)
        return AIConfig(**config)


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
    async with get_async_db() as session:
        result = await session.execute(
            select(ChatConversation)
            .where(ChatConversation.user_id == user["id"])
            .order_by(ChatConversation.updated_at.desc())
            .limit(limit)
        )

        conversations = []
        for conv in result.scalars().all():
            conversations.append(ConversationSummary(
                id=conv.id,
                title=conv.title,
                message_count=conv.message_count or 0,
                created_at=str(conv.created_at) if conv.created_at else "",
                updated_at=str(conv.updated_at) if conv.updated_at else ""
            ))

        return conversations


@router.get("/conversations/{conversation_id}/messages", response_model=List[ChatMessage])
async def get_conversation_messages(
    conversation_id: str,
    user: dict = Depends(get_current_user)
):
    """Get messages for a conversation"""
    async with get_async_db() as session:
        # Verify ownership
        result = await session.execute(
            select(ChatConversation.id)
            .where(ChatConversation.id == conversation_id, ChatConversation.user_id == user["id"])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Conversation not found")

        result = await session.execute(
            select(ChatMessage)
            .where(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.asc())
        )

        messages = []
        for msg in result.scalars().all():
            messages.append(ChatMessage(
                id=msg.id,
                role=msg.role,
                content=msg.content,
                tool_name=msg.tool_name,
                created_at=str(msg.created_at) if msg.created_at else ""
            ))

        return messages


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str,
    user: dict = Depends(get_current_user)
):
    """Delete a conversation"""
    async with get_async_db() as session:
        # Verify ownership and delete
        result = await session.execute(
            delete(ChatConversation)
            .where(ChatConversation.id == conversation_id, ChatConversation.user_id == user["id"])
        )

        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Conversation not found")

        return {"success": True}


@router.delete("/conversations")
async def clear_all_conversations(user: dict = Depends(get_current_user)):
    """Delete all conversations for user"""
    async with get_async_db() as session:
        result = await session.execute(
            delete(ChatConversation).where(ChatConversation.user_id == user["id"])
        )

        return {"success": True, "deleted": result.rowcount}
