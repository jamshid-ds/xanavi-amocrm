"""
Agents Router - CRUD operations for AI agents

Agents are user-level entities that can be used across multiple bots
via the AgentRouter node in bot flows.
"""

import uuid
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from sqlalchemy import select, update

from backend.db import get_async_db
from backend.db.models import UserAgent
from backend.dependencies import get_current_user

router = APIRouter(prefix="/api/agents", tags=["Agents"])


# ============================================
# Pydantic Models
# ============================================

class AgentCreate(BaseModel):
    name: str
    description: Optional[str] = None
    icon: str = "brain"
    provider: str = "gemini"
    model: str = "gemini-2.5-flash"
    system_prompt: str
    temperature: float = 0.4
    max_tokens: int = 1024
    variables: List[str] = []
    memory_variables: List[str] = []
    use_rag: bool = False
    rag_top_k: int = 3
    intent_keywords: List[str] = []
    intent_description: Optional[str] = None
    is_default: bool = False


class AgentUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    system_prompt: Optional[str] = None
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    variables: Optional[List[str]] = None
    memory_variables: Optional[List[str]] = None
    use_rag: Optional[bool] = None
    rag_top_k: Optional[int] = None
    intent_keywords: Optional[List[str]] = None
    intent_description: Optional[str] = None
    is_active: Optional[bool] = None
    is_default: Optional[bool] = None


class AgentResponse(BaseModel):
    id: str
    user_id: int
    name: str
    description: Optional[str]
    icon: str
    provider: str
    model: str
    system_prompt: str
    temperature: float
    max_tokens: int
    variables: List[str]
    memory_variables: List[str]
    use_rag: bool
    rag_top_k: int
    intent_keywords: List[str]
    intent_description: Optional[str]
    is_active: bool
    is_default: bool
    created_at: str
    updated_at: str


class AgentTemplateResponse(BaseModel):
    id: str
    name: str
    description: str
    icon: str
    provider: str
    model: str
    system_prompt: str
    temperature: float
    max_tokens: int
    variables: List[str]
    memory_variables: List[str]
    use_rag: bool
    rag_top_k: int
    intent_keywords: List[str]
    intent_description: str
    is_default: bool


class CreateFromTemplateRequest(BaseModel):
    template_id: str


# ============================================
# Helper Functions
# ============================================

def _agent_to_dict(agent: UserAgent) -> dict:
    """Convert UserAgent model to dict."""
    if agent is None:
        return None

    return {
        "id": agent.id,
        "user_id": agent.user_id,
        "name": agent.name,
        "description": agent.description,
        "icon": agent.icon,
        "provider": agent.provider or "gemini",
        "model": agent.model or "gemini-2.5-flash",
        "system_prompt": agent.system_prompt,
        "temperature": agent.temperature,
        "max_tokens": agent.max_tokens,
        "variables": agent.variables or [],
        "memory_variables": agent.memory_variables or [],
        "use_rag": agent.use_rag,
        "rag_top_k": agent.rag_top_k,
        "intent_keywords": agent.intent_keywords or [],
        "intent_description": agent.intent_description,
        "is_active": agent.is_active,
        "is_default": agent.is_default,
        "created_at": agent.created_at.isoformat() if agent.created_at else None,
        "updated_at": agent.updated_at.isoformat() if agent.updated_at else None
    }


# ============================================
# Agent CRUD Endpoints
# ============================================

@router.get("", response_model=List[AgentResponse])
async def list_agents(user: dict = Depends(get_current_user)):
    """List all agents for current user."""
    async with get_async_db() as session:
        result = await session.execute(
            select(UserAgent)
            .where(UserAgent.user_id == user["id"])
            .order_by(UserAgent.created_at.desc())
        )
        agents = result.scalars().all()
        return [_agent_to_dict(agent) for agent in agents]


@router.get("/templates", response_model=List[AgentTemplateResponse])
async def get_templates(user: dict = Depends(get_current_user)):
    """Get available agent templates."""
    from backend.services.agent_config import AGENT_TEMPLATES

    templates = []
    for template_id, template in AGENT_TEMPLATES.items():
        templates.append({
            "id": template_id,
            "name": template.get("name", template_id),
            "description": template.get("description", ""),
            "icon": template.get("icon", "brain"),
            "provider": template.get("provider", "gemini"),
            "model": template.get("model", "gemini-2.5-flash"),
            "system_prompt": template.get("system_prompt", ""),
            "temperature": template.get("temperature", 0.4),
            "max_tokens": template.get("max_tokens", 1024),
            "variables": template.get("variables", []),
            "memory_variables": template.get("memory_variables", []),
            "use_rag": template.get("use_rag", False),
            "rag_top_k": template.get("rag_top_k", 3),
            "intent_keywords": template.get("intent_keywords", []),
            "intent_description": template.get("intent_description", ""),
            "is_default": template.get("is_default", False),
        })

    return templates


@router.post("/from-template", response_model=AgentResponse)
async def create_from_template(
    request: CreateFromTemplateRequest,
    user: dict = Depends(get_current_user)
):
    """Create an agent from a template."""
    from backend.services.agent_config import AGENT_TEMPLATES

    template_id = request.template_id
    if template_id not in AGENT_TEMPLATES:
        raise HTTPException(status_code=404, detail=f"Template '{template_id}' not found")

    template = AGENT_TEMPLATES[template_id]

    # Create agent from template
    agent_data = AgentCreate(
        name=template.get("name", template_id),
        description=template.get("description"),
        icon=template.get("icon", "brain"),
        provider=template.get("provider", "gemini"),
        model=template.get("model", "gemini-2.5-flash"),
        system_prompt=template.get("system_prompt", ""),
        temperature=template.get("temperature", 0.4),
        max_tokens=template.get("max_tokens", 1024),
        variables=template.get("variables", []),
        memory_variables=template.get("memory_variables", []),
        use_rag=template.get("use_rag", False),
        rag_top_k=template.get("rag_top_k", 3),
        intent_keywords=template.get("intent_keywords", []),
        intent_description=template.get("intent_description"),
        is_default=template.get("is_default", False),
    )

    return await create_agent(agent_data, user)


@router.get("/{agent_id}", response_model=AgentResponse)
async def get_agent(agent_id: str, user: dict = Depends(get_current_user)):
    """Get a specific agent."""
    async with get_async_db() as session:
        result = await session.execute(
            select(UserAgent)
            .where(UserAgent.id == agent_id, UserAgent.user_id == user["id"])
        )
        agent = result.scalar_one_or_none()
        if not agent:
            raise HTTPException(status_code=404, detail="Agent not found")

        return _agent_to_dict(agent)


@router.post("", response_model=AgentResponse)
async def create_agent(data: AgentCreate, user: dict = Depends(get_current_user)):
    """Create a new agent."""
    agent_id = str(uuid.uuid4())
    now = datetime.now()

    async with get_async_db() as session:
        # If this agent is marked as default, unset other defaults
        if data.is_default:
            await session.execute(
                update(UserAgent)
                .where(UserAgent.user_id == user["id"], UserAgent.is_default == True)
                .values(is_default=False)
            )

        agent = UserAgent(
            id=agent_id,
            user_id=user["id"],
            name=data.name,
            description=data.description,
            icon=data.icon,
            provider=data.provider,
            model=data.model,
            system_prompt=data.system_prompt,
            temperature=data.temperature,
            max_tokens=data.max_tokens,
            variables=data.variables,
            memory_variables=data.memory_variables,
            use_rag=data.use_rag,
            rag_top_k=data.rag_top_k,
            intent_keywords=data.intent_keywords,
            intent_description=data.intent_description,
            is_active=True,
            is_default=data.is_default,
            created_at=now,
            updated_at=now
        )
        session.add(agent)
        await session.flush()

        return _agent_to_dict(agent)


@router.put("/{agent_id}", response_model=AgentResponse)
async def update_agent(
    agent_id: str,
    data: AgentUpdate,
    user: dict = Depends(get_current_user)
):
    """Update an existing agent."""
    async with get_async_db() as session:
        # Check agent exists and belongs to user
        result = await session.execute(
            select(UserAgent)
            .where(UserAgent.id == agent_id, UserAgent.user_id == user["id"])
        )
        agent = result.scalar_one_or_none()
        if not agent:
            raise HTTPException(status_code=404, detail="Agent not found")

        # Update fields
        if data.name is not None:
            agent.name = data.name
        if data.description is not None:
            agent.description = data.description
        if data.icon is not None:
            agent.icon = data.icon
        if data.provider is not None:
            agent.provider = data.provider
        if data.model is not None:
            agent.model = data.model
        if data.system_prompt is not None:
            agent.system_prompt = data.system_prompt
        if data.temperature is not None:
            agent.temperature = data.temperature
        if data.max_tokens is not None:
            agent.max_tokens = data.max_tokens
        if data.variables is not None:
            agent.variables = data.variables
        if data.memory_variables is not None:
            agent.memory_variables = data.memory_variables
        if data.use_rag is not None:
            agent.use_rag = data.use_rag
        if data.rag_top_k is not None:
            agent.rag_top_k = data.rag_top_k
        if data.intent_keywords is not None:
            agent.intent_keywords = data.intent_keywords
        if data.intent_description is not None:
            agent.intent_description = data.intent_description
        if data.is_active is not None:
            agent.is_active = data.is_active
        if data.is_default is not None:
            # Unset other defaults first
            if data.is_default:
                await session.execute(
                    update(UserAgent)
                    .where(
                        UserAgent.user_id == user["id"],
                        UserAgent.is_default == True,
                        UserAgent.id != agent_id
                    )
                    .values(is_default=False)
                )
            agent.is_default = data.is_default

        agent.updated_at = datetime.now()
        await session.flush()

        return _agent_to_dict(agent)


@router.delete("/{agent_id}")
async def delete_agent(agent_id: str, user: dict = Depends(get_current_user)):
    """Delete an agent."""
    async with get_async_db() as session:
        # Check agent exists and belongs to user
        result = await session.execute(
            select(UserAgent)
            .where(UserAgent.id == agent_id, UserAgent.user_id == user["id"])
        )
        agent = result.scalar_one_or_none()
        if not agent:
            raise HTTPException(status_code=404, detail="Agent not found")

        await session.delete(agent)
        return {"message": "Agent deleted successfully"}


@router.post("/{agent_id}/duplicate", response_model=AgentResponse)
async def duplicate_agent(agent_id: str, user: dict = Depends(get_current_user)):
    """Duplicate an existing agent."""
    async with get_async_db() as session:
        # Get original agent
        result = await session.execute(
            select(UserAgent)
            .where(UserAgent.id == agent_id, UserAgent.user_id == user["id"])
        )
        original = result.scalar_one_or_none()
        if not original:
            raise HTTPException(status_code=404, detail="Agent not found")

    # Create duplicate with new ID and modified name
    duplicate_data = AgentCreate(
        name=f"{original.name} (Copy)",
        description=original.description,
        icon=original.icon or "brain",
        provider=original.provider or "gemini",
        model=original.model or "gemini-2.5-flash",
        system_prompt=original.system_prompt or "",
        temperature=original.temperature or 0.4,
        max_tokens=original.max_tokens or 1024,
        variables=original.variables or [],
        memory_variables=original.memory_variables or [],
        use_rag=original.use_rag or False,
        rag_top_k=original.rag_top_k or 3,
        intent_keywords=original.intent_keywords or [],
        intent_description=original.intent_description,
        is_default=False,  # Don't duplicate default status
    )

    return await create_agent(duplicate_data, user)


# ============================================
# Bulk Operations
# ============================================

@router.post("/bulk-create")
async def bulk_create_agents(
    agents: List[AgentCreate],
    user: dict = Depends(get_current_user)
):
    """Create multiple agents at once (e.g., from templates)."""
    created = []
    for agent_data in agents:
        try:
            agent = await create_agent(agent_data, user)
            created.append(agent)
        except Exception as e:
            # Continue with other agents even if one fails
            pass

    return {"created": len(created), "agents": created}
