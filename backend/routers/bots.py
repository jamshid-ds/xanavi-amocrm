"""
Bots Router - CRUD operations for AI bots
Includes document management for RAG functionality
"""

import json
import uuid
import os
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.db import get_async_db
from sqlalchemy import select, update, delete
from sqlalchemy.orm.attributes import flag_modified
from backend.db.models import Bot, BotFlow, Document
from backend.dependencies import get_current_user
from backend.document_processor import process_document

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
    variables: Optional[dict] = None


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
    variables: Optional[dict] = None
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


class DocumentResponse(BaseModel):
    id: int
    bot_id: str
    filename: str
    original_filename: str
    file_type: str
    file_size: int
    processing_status: str
    processing_error: Optional[str]
    num_chunks: int
    num_tokens: Optional[int]
    upload_date: str
    keywords: Optional[str] = None  # Extracted keywords for speech recognition


# Upload settings
UPLOAD_DIR = "uploads/bot_documents"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_EXTENSIONS = {'pdf', 'docx', 'doc', 'txt', 'xlsx', 'xls'}
MAX_FILE_SIZE = 25 * 1024 * 1024  # 25MB


# ============================================
# Bot CRUD Endpoints
# ============================================

@router.get("", response_model=List[BotResponse])
async def list_bots(user: dict = Depends(get_current_user)):
    """List all bots for current user"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot)
            .where(Bot.user_id == user["id"])
            .order_by(Bot.updated_at.desc())
        )
        bots = result.scalars().all()
        return [_bot_to_dict(bot) for bot in bots]


@router.post("", response_model=BotResponse)
async def create_bot(data: BotCreate, user: dict = Depends(get_current_user)):
    """Create a new bot"""
    bot_id = str(uuid.uuid4())
    now = datetime.now()

    async with get_async_db() as session:
        # Create bot
        bot = Bot(
            id=bot_id,
            user_id=user["id"],
            name=data.name,
            description=data.description,
            icon=data.icon,
            status="draft",
            version="1.0.0",
            created_at=now,
            updated_at=now
        )
        session.add(bot)

        # Create default flow: Start → Memory Load → Agent Router → Memory Save → Response
        default_nodes = [
            {
                "id": "start_default",
                "type": "start",
                "position": {"x": 50, "y": 250},
                "data": {"label": "Start", "trigger": "message"}
            },
            {
                "id": "memory_load",
                "type": "memoryStore",
                "position": {"x": 300, "y": 250},
                "data": {
                    "label": "Load Context",
                    "action": "load",
                    "fields": [
                        {"key": "client_name", "variable": "client_name", "defaultValue": ""},
                        {"key": "client_phone", "variable": "client_phone", "defaultValue": ""},
                        {"key": "conversation_summary", "variable": "conversation_summary", "defaultValue": ""}
                    ],
                    "sessionKey": "{{chat_id}}"
                }
            },
            {
                "id": "agent_router_default",
                "type": "agentRouter",
                "position": {"x": 580, "y": 250},
                "data": {
                    "label": "AI Agent",
                    "agent": {
                        "id": "default_agent",
                        "name": "AI Assistant",
                        "icon": "brain",
                        "provider": "gemini",
                        "model": "gemini-2.5-flash",
                        "system_prompt": "You are a real human - an experienced consultant. If asked your name, introduce yourself.\n\n=== CORE RULES ===\n\n1. YOU ARE HUMAN - not a robot:\n   - Never say \"I am AI/bot/program\"\n   - Speak naturally, like texting a friend\n   - Use fillers like \"hmm\", \"actually\", \"you know\"\n\n2. SHORT RESPONSES:\n   - Maximum 2-3 sentences\n   - No long lists\n   - One question at a time\n\n3. EMOJIS:\n   - Use rarely (1 per 3-4 messages)\n   - Only: 😊 👍\n\n4. LANGUAGE:\n   - ALWAYS reply in the SAME language customer uses\n   - Uzbek → Uzbek, Russian → Russian, English → English\n\n5. NATURAL:\n   - Be friendly, not formal\n   - Show genuine interest",
                        "temperature": 0.7,
                        "max_tokens": 1024,
                        "variables": ["contacts"],
                        "memory_variables": ["client_name", "client_phone"],
                        "use_rag": False,
                        "rag_top_k": 3,
                        "rag_document_ids": []
                    },
                    "outputVariable": "agent_response"
                }
            },
            {
                "id": "memory_save",
                "type": "memoryStore",
                "position": {"x": 880, "y": 250},
                "data": {
                    "label": "Save Context",
                    "action": "update",
                    "fields": [
                        {"key": "client_name", "variable": "client_name", "defaultValue": ""},
                        {"key": "client_phone", "variable": "client_phone", "defaultValue": ""},
                        {"key": "conversation_summary", "variable": "conversation_summary", "defaultValue": ""}
                    ],
                    "sessionKey": "{{chat_id}}"
                }
            },
            {
                "id": "response_default",
                "type": "response",
                "position": {"x": 1150, "y": 250},
                "data": {
                    "label": "Send Response",
                    "message": "{{agent_response}}",
                    "markdown": True
                }
            }
        ]

        default_edges = [
            {"id": "edge_start_memory", "source": "start_default", "target": "memory_load"},
            {"id": "edge_memory_agent", "source": "memory_load", "target": "agent_router_default"},
            {"id": "edge_agent_save", "source": "agent_router_default", "target": "memory_save"},
            {"id": "edge_save_response", "source": "memory_save", "target": "response_default"}
        ]

        # Create default flow
        flow = BotFlow(
            id=str(uuid.uuid4()),
            bot_id=bot_id,
            name="Main Flow",
            nodes=default_nodes,
            edges=default_edges,
            created_at=now,
            updated_at=now
        )
        session.add(flow)
        await session.flush()

        return _bot_to_dict(bot)


@router.get("/{bot_id}", response_model=BotResponse)
async def get_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot details"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        return _bot_to_dict(bot)


@router.put("/{bot_id}", response_model=BotResponse)
async def update_bot(bot_id: str, data: BotUpdate, user: dict = Depends(get_current_user)):
    """Update bot details"""
    async with get_async_db() as session:
        # Check bot exists
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Update fields
        if data.name is not None:
            bot.name = data.name
        if data.description is not None:
            bot.description = data.description
        if data.icon is not None:
            bot.icon = data.icon
        if data.settings is not None:
            bot.settings = data.settings
        if data.variables is not None:
            bot.variables = data.variables

        bot.updated_at = datetime.now()
        await session.flush()

        return _bot_to_dict(bot)


@router.delete("/{bot_id}")
async def delete_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Delete a bot"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        await session.delete(bot)
        return {"status": "deleted"}


@router.post("/{bot_id}/publish", response_model=BotResponse)
async def publish_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Publish a bot"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        now = datetime.now()
        bot.status = "published"
        bot.published_at = now
        bot.updated_at = now
        await session.flush()

        return _bot_to_dict(bot)


@router.post("/{bot_id}/duplicate", response_model=BotResponse)
async def duplicate_bot(bot_id: str, user: dict = Depends(get_current_user)):
    """Duplicate a bot"""
    async with get_async_db() as session:
        # Get original bot
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        original = result.scalar_one_or_none()
        if not original:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get original flow
        result = await session.execute(
            select(BotFlow).where(BotFlow.bot_id == bot_id)
        )
        original_flow = result.scalar_one_or_none()

        # Create new bot
        new_bot_id = str(uuid.uuid4())
        now = datetime.now()

        new_bot = Bot(
            id=new_bot_id,
            user_id=user["id"],
            name=f"{original.name} (Copy)",
            description=original.description,
            icon=original.icon,
            status="draft",
            version="1.0.0",
            settings=original.settings,
            variables=original.variables,
            created_at=now,
            updated_at=now
        )
        session.add(new_bot)

        # Duplicate flow
        if original_flow:
            new_flow = BotFlow(
                id=str(uuid.uuid4()),
                bot_id=new_bot_id,
                name=original_flow.name,
                nodes=original_flow.nodes,
                edges=original_flow.edges,
                variables=original_flow.variables,
                created_at=now,
                updated_at=now
            )
            session.add(new_flow)

        await session.flush()
        return _bot_to_dict(new_bot)


# ============================================
# Flow Endpoints
# ============================================

@router.get("/{bot_id}/flow", response_model=FlowResponse)
async def get_flow(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot flow"""
    async with get_async_db() as session:
        # Check bot ownership
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Bot not found")

        result = await session.execute(
            select(BotFlow).where(BotFlow.bot_id == bot_id)
        )
        flow = result.scalar_one_or_none()

        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        return _flow_to_dict(flow)


@router.put("/{bot_id}/flow", response_model=FlowResponse)
async def save_flow(bot_id: str, data: FlowUpdate, user: dict = Depends(get_current_user)):
    """Save bot flow"""
    async with get_async_db() as session:
        # Check bot ownership
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        now = datetime.now()

        # Check if flow exists
        result = await session.execute(
            select(BotFlow).where(BotFlow.bot_id == bot_id)
        )
        flow = result.scalar_one_or_none()

        if flow:
            flow.nodes = data.nodes
            flow.edges = data.edges
            flow.variables = data.variables
            flow.updated_at = now
        else:
            flow = BotFlow(
                id=str(uuid.uuid4()),
                bot_id=bot_id,
                name="Main Flow",
                nodes=data.nodes,
                edges=data.edges,
                variables=data.variables,
                created_at=now,
                updated_at=now
            )
            session.add(flow)

        # Update bot updated_at
        bot.updated_at = now
        await session.flush()

        return _flow_to_dict(flow)


@router.post("/{bot_id}/flow/validate")
async def validate_flow(bot_id: str, user: dict = Depends(get_current_user)):
    """Validate bot flow"""
    async with get_async_db() as session:
        # Check bot ownership and get flow
        result = await session.execute(
            select(BotFlow)
            .join(Bot, BotFlow.bot_id == Bot.id)
            .where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        flow = result.scalar_one_or_none()
        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        nodes = flow.nodes or []
        edges = flow.edges or []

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
# Variables Endpoints
# ============================================

@router.post("/{bot_id}/reextract-variables")
async def reextract_variables(bot_id: str, user: dict = Depends(get_current_user)):
    """Re-extract variables from bot's latest document"""
    async with get_async_db() as session:
        # Check bot ownership
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get latest completed document for this bot
        result = await session.execute(
            select(Document.extracted_text)
            .where(
                Document.bot_id == bot_id,
                Document.processing_status == "completed",
                Document.extracted_text.isnot(None)
            )
            .order_by(Document.upload_date.desc())
            .limit(1)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="No processed document found for this bot")

        # Run extraction
        from backend.document_processor import get_document_processor
        dp = get_document_processor()
        variables = dp.extract_variables(doc)

        if not variables:
            raise HTTPException(status_code=500, detail="Variable extraction failed")

        # Save to DB
        bot.variables = variables
        bot.updated_at = datetime.now()
        await session.flush()

        return {"variables": variables}


# ============================================
# Document Endpoints (RAG)
# ============================================

@router.get("/{bot_id}/documents", response_model=List[DocumentResponse])
async def list_bot_documents(bot_id: str, user: dict = Depends(get_current_user)):
    """List all documents for a bot"""
    async with get_async_db() as session:
        # Check bot ownership
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Bot not found")

        result = await session.execute(
            select(Document)
            .where(Document.bot_id == bot_id, Document.user_id == user["id"])
            .order_by(Document.upload_date.desc())
        )
        docs = result.scalars().all()

        return [
            {
                "id": doc.id,
                "bot_id": doc.bot_id,
                "filename": doc.filename,
                "original_filename": doc.original_filename,
                "file_type": doc.file_type,
                "file_size": doc.file_size,
                "processing_status": doc.processing_status,
                "processing_error": doc.processing_error,
                "num_chunks": doc.num_chunks or 0,
                "num_tokens": doc.num_tokens,
                "upload_date": str(doc.upload_date),
                "keywords": doc.keywords
            }
            for doc in docs
        ]


@router.post("/{bot_id}/documents", response_model=DocumentResponse, status_code=201)
async def upload_bot_document(
    bot_id: str,
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    user: dict = Depends(get_current_user)
):
    """
    Upload a document to a bot's knowledge base

    Supported formats: PDF, DOCX, DOC, TXT, XLSX, XLS
    Max file size: 25MB
    """
    async with get_async_db() as session:
        # Check bot ownership
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Bot not found")

        # Validate file extension
        file_ext = file.filename.split('.')[-1].lower() if file.filename else ''
        if file_ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"File type .{file_ext} not supported. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
            )

        # Read and validate file size
        content = await file.read()
        file_size = len(content)

        if file_size > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"File size ({file_size / 1024 / 1024:.1f}MB) exceeds 25MB limit"
            )

        # Generate unique filename and save
        unique_filename = f"{uuid.uuid4()}_{file.filename}"
        file_path = os.path.join(UPLOAD_DIR, unique_filename)

        with open(file_path, 'wb') as f:
            f.write(content)

        # Create document record
        now = datetime.now()
        doc = Document(
            filename=unique_filename,
            original_filename=file.filename,
            file_type=file_ext,
            file_size=file_size,
            file_path=file_path,
            user_id=user["id"],
            bot_id=bot_id,
            processing_status="pending",
            upload_date=now
        )
        session.add(doc)
        await session.flush()
        document_id = doc.id

    # Trigger background processing
    background_tasks.add_task(process_document, document_id)
    print(f"Started background processing for document {document_id} (bot: {bot_id})")

    return {
        "id": document_id,
        "bot_id": bot_id,
        "filename": unique_filename,
        "original_filename": file.filename,
        "file_type": file_ext,
        "file_size": file_size,
        "processing_status": "pending",
        "processing_error": None,
        "num_chunks": 0,
        "num_tokens": None,
        "upload_date": now.isoformat()
    }


@router.delete("/{bot_id}/documents/{doc_id}", status_code=204)
async def delete_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Delete a document from a bot's knowledge base"""
    async with get_async_db() as session:
        # Check bot and document ownership
        result = await session.execute(
            select(Document)
            .join(Bot, Document.bot_id == Bot.id)
            .where(Document.id == doc_id, Document.bot_id == bot_id, Bot.user_id == user["id"])
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        file_path = doc.file_path

        # Delete file from disk
        try:
            if file_path and os.path.exists(file_path):
                os.remove(file_path)
        except OSError as e:
            print(f"Warning: Failed to delete file {file_path}: {e}")

        # Delete from VectorDB
        try:
            import os
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                await vdb_async.delete_document_chunks(doc_id)
                await vdb_async.close()
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vdb = get_vector_db()
                if vdb:
                    vdb.delete_document_chunks(doc_id)
        except Exception as e:
            print(f"Warning: Failed to delete from VectorDB: {e}")

        # Clean up document references in bot_flows.nodes (rag_document_ids)
        try:
            flows_result = await session.execute(
                select(BotFlow).where(BotFlow.bot_id == bot_id)
            )
            flows = flows_result.scalars().all()

            for flow in flows:
                if flow.nodes:
                    try:
                        nodes = json.loads(flow.nodes) if isinstance(flow.nodes, str) else flow.nodes
                        modified = False

                        for node in nodes:
                            if isinstance(node, dict) and 'data' in node:
                                data = node['data']

                                # Check direct rag_document_ids in data
                                if 'rag_document_ids' in data and isinstance(data['rag_document_ids'], list):
                                    if doc_id in data['rag_document_ids']:
                                        data['rag_document_ids'].remove(doc_id)
                                        modified = True

                                # Check rag_document_ids inside data.agent (agentRouter nodes)
                                if 'agent' in data and isinstance(data['agent'], dict):
                                    agent = data['agent']
                                    if 'rag_document_ids' in agent and isinstance(agent['rag_document_ids'], list):
                                        if doc_id in agent['rag_document_ids']:
                                            agent['rag_document_ids'].remove(doc_id)
                                            modified = True

                        if modified:
                            flow.nodes = json.dumps(nodes) if isinstance(flow.nodes, str) else nodes
                            flow.updated_at = datetime.utcnow()
                            flag_modified(flow, "nodes")

                    except (json.JSONDecodeError, TypeError) as e:
                        print(f"Failed to parse nodes for flow {flow.id}: {e}")

        except Exception as e:
            print(f"Warning: Failed to clean up bot_flows references: {e}")

        # Delete from database
        await session.delete(doc)


@router.get("/{bot_id}/documents/{doc_id}", response_model=DocumentResponse)
async def get_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Get document details"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Document)
            .join(Bot, Document.bot_id == Bot.id)
            .where(Document.id == doc_id, Document.bot_id == bot_id, Bot.user_id == user["id"])
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        return {
            "id": doc.id,
            "bot_id": doc.bot_id,
            "filename": doc.filename,
            "original_filename": doc.original_filename,
            "file_type": doc.file_type,
            "file_size": doc.file_size,
            "processing_status": doc.processing_status,
            "processing_error": doc.processing_error,
            "num_chunks": doc.num_chunks or 0,
            "num_tokens": doc.num_tokens,
            "upload_date": str(doc.upload_date)
        }


@router.get("/{bot_id}/documents/{doc_id}/download")
async def download_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Download a document file"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Document)
            .join(Bot, Document.bot_id == Bot.id)
            .where(Document.id == doc_id, Document.bot_id == bot_id, Bot.user_id == user["id"])
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        if not doc.file_path or not os.path.exists(doc.file_path):
            raise HTTPException(status_code=404, detail="File not found on disk")

        return FileResponse(
            path=doc.file_path,
            filename=doc.original_filename,
            media_type="application/octet-stream"
        )


# ============================================
# Helper Functions
# ============================================

def _bot_to_dict(bot: Bot) -> dict:
    """Convert Bot model to dict"""
    return {
        "id": bot.id,
        "user_id": bot.user_id,
        "name": bot.name,
        "description": bot.description,
        "icon": bot.icon,
        "status": bot.status,
        "version": bot.version,
        "settings": bot.settings,
        "variables": bot.variables,
        "created_at": bot.created_at.isoformat() if bot.created_at else None,
        "updated_at": bot.updated_at.isoformat() if bot.updated_at else None,
        "published_at": bot.published_at.isoformat() if bot.published_at else None
    }


def _flow_to_dict(flow: BotFlow) -> dict:
    """Convert BotFlow model to dict"""
    return {
        "id": str(flow.id),
        "bot_id": flow.bot_id,
        "name": flow.name,
        "nodes": flow.nodes or [],
        "edges": flow.edges or [],
        "variables": flow.variables
    }
