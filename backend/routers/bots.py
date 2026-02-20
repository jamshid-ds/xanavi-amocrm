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

from backend.database import get_db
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

        # Create default flow: Start → Memory Load → LLM Agent → Memory Save → Response
        default_nodes = json.dumps([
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
                "id": "llm_agent",
                "type": "llm",
                "position": {"x": 580, "y": 250},
                "data": {
                    "label": "AI Assistant",
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "temperature": 0.7,
                    "maxTokens": 1024,
                    "systemPrompt": "You are a real human - an experienced consultant. If asked your name, introduce yourself.\n\n=== CORE RULES ===\n\n1. YOU ARE HUMAN - not a robot:\n   - Never say \"I am AI/bot/program\"\n   - Speak naturally, like texting a friend\n   - Use fillers like \"hmm\", \"actually\", \"you know\"\n\n2. SHORT RESPONSES:\n   - Maximum 2-3 sentences\n   - No long lists\n   - One question at a time\n\n3. EMOJIS:\n   - Use rarely (1 per 3-4 messages)\n   - Only: 😊 👍\n\n4. LANGUAGE:\n   - ALWAYS reply in the SAME language customer uses\n   - Uzbek → Uzbek, Russian → Russian, English → English\n\n5. NATURAL:\n   - Be friendly, not formal\n   - Show genuine interest\n\n=== CUSTOMER CONTEXT ===\n- Name: {{client_name}}\n- Phone: {{client_phone}}\n\n=== KNOWLEDGE BASE BELOW ===",
                    "outputVariable": "agent_response",
                    "enableTools": False,
                    "tools": []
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
        ])

        default_edges = json.dumps([
            {"id": "edge_start_memory", "source": "start_default", "target": "memory_load"},
            {"id": "edge_memory_llm", "source": "memory_load", "target": "llm_agent"},
            {"id": "edge_llm_save", "source": "llm_agent", "target": "memory_save"},
            {"id": "edge_save_response", "source": "memory_save", "target": "response_default"}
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
        if data.variables is not None:
            updates.append("variables = ?")
            values.append(json.dumps(data.variables, ensure_ascii=False))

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
# Variables Endpoints
# ============================================

@router.post("/{bot_id}/reextract-variables")
async def reextract_variables(bot_id: str, user: dict = Depends(get_current_user)):
    """Re-extract variables from bot's latest document"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot ownership
        cursor.execute("SELECT id FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get latest completed document for this bot
        cursor.execute("""
            SELECT extracted_text FROM documents
            WHERE bot_id = ? AND processing_status = 'completed' AND extracted_text IS NOT NULL
            ORDER BY upload_date DESC LIMIT 1
        """, (bot_id,))
        doc = cursor.fetchone()
        if not doc or not doc[0]:
            raise HTTPException(status_code=404, detail="No processed document found for this bot")

        # Run extraction
        from backend.document_processor import get_document_processor
        dp = get_document_processor()
        variables = dp.extract_variables(doc[0])

        if not variables:
            raise HTTPException(status_code=500, detail="Variable extraction failed")

        # Save to DB
        cursor.execute(
            "UPDATE bots SET variables = ?, updated_at = ? WHERE id = ?",
            (json.dumps(variables, ensure_ascii=False), datetime.now().isoformat(), bot_id)
        )
        conn.commit()

        return {"variables": variables}


# ============================================
# Document Endpoints (RAG)
# ============================================

@router.get("/{bot_id}/documents", response_model=List[DocumentResponse])
async def list_bot_documents(bot_id: str, user: dict = Depends(get_current_user)):
    """List all documents for a bot"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot ownership
        cursor.execute("SELECT id FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Bot not found")

        cursor.execute("""
            SELECT id, bot_id, filename, original_filename, file_type, file_size,
                   processing_status, processing_error, num_chunks, num_tokens, upload_date, keywords
            FROM documents
            WHERE bot_id = ? AND user_id = ?
            ORDER BY upload_date DESC
        """, (bot_id, user["id"]))

        documents = []
        for row in cursor.fetchall():
            documents.append({
                "id": row[0],
                "bot_id": row[1],
                "filename": row[2],
                "original_filename": row[3],
                "file_type": row[4],
                "file_size": row[5],
                "processing_status": row[6],
                "processing_error": row[7],
                "num_chunks": row[8] or 0,
                "num_tokens": row[9],
                "upload_date": str(row[10]),
                "keywords": row[11] if len(row) > 11 else None
            })

        return documents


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
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot ownership
        cursor.execute("SELECT id FROM bots WHERE id = ? AND user_id = ?", (bot_id, user["id"]))
        if not cursor.fetchone():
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

        # Insert into database
        now = datetime.now().isoformat()
        cursor.execute("""
            INSERT INTO documents (
                filename, original_filename, file_type, file_size,
                file_path, user_id, bot_id, processing_status, upload_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
        """, (unique_filename, file.filename, file_ext, file_size, file_path, user["id"], bot_id, now))

        document_id = cursor.lastrowid
        conn.commit()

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
            "upload_date": now
        }


@router.delete("/{bot_id}/documents/{doc_id}", status_code=204)
async def delete_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Delete a document from a bot's knowledge base"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Check bot and document ownership
        cursor.execute("""
            SELECT d.file_path FROM documents d
            JOIN bots b ON d.bot_id = b.id
            WHERE d.id = ? AND d.bot_id = ? AND b.user_id = ?
        """, (doc_id, bot_id, user["id"]))

        result = cursor.fetchone()
        if not result:
            raise HTTPException(status_code=404, detail="Document not found")

        file_path = result[0]

        # Delete file from disk
        try:
            if file_path and os.path.exists(file_path):
                os.remove(file_path)
        except OSError as e:
            print(f"Warning: Failed to delete file {file_path}: {e}")

        # Delete from VectorDB
        try:
            from backend.vector_db import get_vector_db
            vdb = get_vector_db()
            vdb.delete_document_chunks(doc_id)
        except Exception as e:
            print(f"Warning: Failed to delete from VectorDB: {e}")

        # Delete from database
        cursor.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        conn.commit()


@router.get("/{bot_id}/documents/{doc_id}", response_model=DocumentResponse)
async def get_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Get document details"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT d.id, d.bot_id, d.filename, d.original_filename, d.file_type, d.file_size,
                   d.processing_status, d.processing_error, d.num_chunks, d.num_tokens, d.upload_date
            FROM documents d
            JOIN bots b ON d.bot_id = b.id
            WHERE d.id = ? AND d.bot_id = ? AND b.user_id = ?
        """, (doc_id, bot_id, user["id"]))

        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found")

        return {
            "id": row[0],
            "bot_id": row[1],
            "filename": row[2],
            "original_filename": row[3],
            "file_type": row[4],
            "file_size": row[5],
            "processing_status": row[6],
            "processing_error": row[7],
            "num_chunks": row[8] or 0,
            "num_tokens": row[9],
            "upload_date": str(row[10])
        }


@router.get("/{bot_id}/documents/{doc_id}/download")
async def download_bot_document(bot_id: str, doc_id: int, user: dict = Depends(get_current_user)):
    """Download a document file"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT d.file_path, d.original_filename
            FROM documents d
            JOIN bots b ON d.bot_id = b.id
            WHERE d.id = ? AND d.bot_id = ? AND b.user_id = ?
        """, (doc_id, bot_id, user["id"]))

        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found")

        file_path = row[0]
        original_filename = row[1]

        if not file_path or not os.path.exists(file_path):
            raise HTTPException(status_code=404, detail="File not found on disk")

        return FileResponse(
            path=file_path,
            filename=original_filename,
            media_type="application/octet-stream"
        )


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
        "variables": json.loads(bot["variables"]) if bot["variables"] else None,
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
