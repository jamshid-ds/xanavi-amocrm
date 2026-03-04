#!/usr/bin/env python3
"""
Documents Routes - RAG Feature
- Upload documents (PDF, DOCX, images)
- List documents
- Delete documents
- Document processing (text extraction, OCR, chunking, embedding)
"""

from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, BackgroundTasks, Query, Form
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
import os
import uuid
from datetime import datetime
from sqlalchemy import select, delete, func
from sqlalchemy.orm.attributes import flag_modified

from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import Document, DynamicColumn, ColumnDocument, BotFlow, Bot
from backend.db.models.document import DocumentVersion
from backend.document_processor import process_document
import json


router = APIRouter(prefix="/api/documents", tags=["Documents"])

# Upload directory
UPLOAD_DIR = "uploads/documents"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Allowed file types
ALLOWED_EXTENSIONS = {
    'pdf': 'application/pdf',
    'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'doc': 'application/msword',
    'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'xls': 'application/vnd.ms-excel',
    'txt': 'text/plain',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png'
}

MAX_FILE_SIZE = 25 * 1024 * 1024  # 25MB

# File type magic bytes validation
FILE_SIGNATURES = {
    'pdf': [b'%PDF'],
    'docx': [b'PK\x03\x04'],  # ZIP archive (DOCX is ZIP)
    'doc': [b'\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1'],  # OLE2 (old DOC)
    'xlsx': [b'PK\x03\x04'],  # ZIP archive (XLSX is ZIP)
    'xls': [b'\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1'],  # OLE2 (old XLS)
    'jpg': [b'\xFF\xD8\xFF'],
    'jpeg': [b'\xFF\xD8\xFF'],
    'png': [b'\x89PNG\r\n\x1a\n']
}


@router.post("", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    display_name: Optional[str] = Form(None),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: dict = Depends(get_current_user)
):
    """
    Upload a document for RAG knowledge base

    Supported formats:
    - PDF (.pdf)
    - Word (.docx, .doc)
    - Text (.txt)
    - Images (.jpg, .jpeg, .png) - will use OCR

    Max file size: 25MB
    """
    user_id = current_user['id']

    # Check file extension
    file_ext = file.filename.split('.')[-1].lower()
    if file_ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"File type .{file_ext} not supported. Allowed: {', '.join(ALLOWED_EXTENSIONS.keys())}"
        )

    # Read file content
    content = await file.read()
    file_size = len(content)

    # Check file size
    if file_size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File size ({file_size / 1024 / 1024:.1f}MB) exceeds 25MB limit"
        )

    # Validate file content (magic bytes)
    if file_ext in FILE_SIGNATURES:
        valid = False
        for signature in FILE_SIGNATURES[file_ext]:
            if content.startswith(signature):
                valid = True
                break

        if not valid:
            raise HTTPException(
                status_code=400,
                detail=f"File content does not match .{file_ext} format. File may be corrupted or renamed."
            )

    # Generate unique filename
    unique_filename = f"{uuid.uuid4()}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    # Save file
    with open(file_path, 'wb') as f:
        f.write(content)

    # Insert into database (Document + DocumentVersion v1)
    async with get_async_db() as session:
        # Create document container
        doc = Document(
            display_name=display_name,
            user_id=user_id,
            upload_date=datetime.now(),
            # Deprecated fields for backward compatibility
            filename=unique_filename,
            original_filename=file.filename,
            file_type=file_ext,
            file_size=file_size,
            file_path=file_path,
            processing_status="pending"
        )
        session.add(doc)
        await session.flush()
        document_id = doc.id

        # Create version 1
        version = DocumentVersion(
            document_id=document_id,
            user_id=user_id,
            version_number=1,
            filename=unique_filename,
            original_filename=file.filename,
            file_type=file_ext,
            file_size=file_size,
            file_path=file_path,
            processing_status="pending",
            created_at=datetime.now()
        )
        session.add(version)
        await session.flush()

        # Set as active version
        doc.active_version_id = version.id
        version_id = version.id

    # Trigger background document processing (text extraction, chunking, embedding)
    # Use FastAPI BackgroundTasks for proper async execution
    background_tasks.add_task(process_document, document_id, version_id)
    print(f"🚀 Started background processing for document {document_id}, version {version_id}")

    return {
        "id": document_id,
        "version_id": version_id,
        "version_number": 1,
        "filename": unique_filename,
        "original_filename": file.filename,
        "display_name": display_name,
        "file_type": file_ext,
        "file_size": file_size,
        "upload_date": int(datetime.now().timestamp()),
        "processing_status": "pending"
    }


@router.get("")
async def list_documents(
    current_user: dict = Depends(get_current_user),
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(50, ge=1, le=10000, description="Items per page"),
    status: Optional[str] = Query(None, description="Filter by processing status")
):
    """
    Get documents for current user with pagination

    Args:
        page: Page number (starts at 1)
        limit: Items per page (max 10000)
        status: Optional filter (pending/processing/completed/failed)
    """
    user_id = current_user['id']

    async with get_async_db() as session:
        # Build query with optional status filter
        query = select(Document).where(Document.user_id == user_id)
        count_query = select(func.count()).select_from(Document).where(Document.user_id == user_id)

        if status:
            query = query.where(Document.processing_status == status)
            count_query = count_query.where(Document.processing_status == status)

        # Get total count
        result = await session.execute(count_query)
        total = result.scalar() or 0

        # Get paginated results
        offset = (page - 1) * limit
        query = query.order_by(Document.upload_date.desc()).limit(limit).offset(offset)

        from sqlalchemy.orm import selectinload
        query = query.options(selectinload(Document.active_version))

        result = await session.execute(query)
        docs = result.scalars().all()

        documents = []
        for doc in docs:
            # Use active version data if available, otherwise use deprecated columns
            av = doc.active_version
            documents.append({
                "id": doc.id,
                "filename": av.filename if av else doc.filename,
                "original_filename": av.original_filename if av else doc.original_filename,
                "display_name": doc.display_name,
                "file_type": av.file_type if av else doc.file_type,
                "file_size": av.file_size if av else doc.file_size,
                "upload_date": doc.upload_date.isoformat() if doc.upload_date else None,
                "processing_status": av.processing_status if av else doc.processing_status,
                "processing_error": av.processing_error if av else doc.processing_error,
                "num_chunks": (av.num_chunks if av else doc.num_chunks) or 0,
                "num_tokens": av.num_tokens if av else doc.num_tokens,
                "keywords": av.keywords if av else doc.keywords,
                # Version info
                "active_version_id": doc.active_version_id,
                "active_version_number": av.version_number if av else 1
            })

        return {
            "data": documents,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": (total + limit - 1) // limit
        }


@router.delete("/{document_id}", status_code=204)
async def delete_document(
    document_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Delete a document and all its versions"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Get all version files to delete
        versions_result = await session.execute(
            select(DocumentVersion).where(DocumentVersion.document_id == document_id)
        )
        versions = versions_result.scalars().all()

        # Delete version files from disk
        for version in versions:
            try:
                if version.file_path and os.path.exists(version.file_path):
                    os.remove(version.file_path)
                    print(f"Deleted file: {version.file_path}")
            except OSError as e:
                print(f"Failed to delete file {version.file_path}: {e}")

        # Also try to delete deprecated file_path on document (for old documents)
        file_path = doc.file_path
        try:
            if file_path and os.path.exists(file_path):
                os.remove(file_path)
        except OSError as e:
            print(f"Failed to delete file {file_path}: {e}")
            # Continue anyway - database cleanup is more important

        # Delete from VectorDB first (before DB delete)
        try:
            import os
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                await vdb_async.delete_document_chunks(document_id)
                await vdb_async.close()
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vdb = get_vector_db()
                if vdb:
                    vdb.delete_document_chunks(document_id)
        except Exception as e:
            print(f"Failed to delete from VectorDB: {e}")
            # Continue anyway

        # Clean up document references in bot_flows.nodes (rag_document_ids)
        try:
            # Get all bots owned by user
            bots_result = await session.execute(
                select(Bot.id).where(Bot.user_id == user_id)
            )
            bot_ids = [row[0] for row in bots_result.fetchall()]

            if bot_ids:
                # Get all flows for these bots
                flows_result = await session.execute(
                    select(BotFlow).where(BotFlow.bot_id.in_(bot_ids))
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
                                        if document_id in data['rag_document_ids']:
                                            data['rag_document_ids'].remove(document_id)
                                            modified = True
                                            print(f"  Removed doc {document_id} from flow {flow.id}, node {node.get('id')}")

                                    # Check rag_document_ids inside data.agent (agentRouter nodes)
                                    if 'agent' in data and isinstance(data['agent'], dict):
                                        agent = data['agent']
                                        if 'rag_document_ids' in agent and isinstance(agent['rag_document_ids'], list):
                                            if document_id in agent['rag_document_ids']:
                                                agent['rag_document_ids'].remove(document_id)
                                                modified = True
                                                print(f"  Removed doc {document_id} from flow {flow.id}, agent node {node.get('id')}")

                            if modified:
                                flow.nodes = json.dumps(nodes) if isinstance(flow.nodes, str) else nodes
                                flow.updated_at = datetime.utcnow()
                                flag_modified(flow, "nodes")  # Tell SQLAlchemy JSONB changed

                        except (json.JSONDecodeError, TypeError) as e:
                            print(f"Failed to parse nodes for flow {flow.id}: {e}")

        except Exception as e:
            print(f"Failed to clean up bot_flows references: {e}")
            # Continue anyway - main deletion is more important

        # Delete from database (CASCADE will delete column_documents entries)
        await session.delete(doc)

        # 204 No Content - don't return body


@router.get("/{document_id}/download")
async def download_document(
    document_id: int,
    version_id: Optional[int] = Query(None, description="Specific version to download (default: active)"),
    current_user: dict = Depends(get_current_user)
):
    """Download a document file (active version or specific version)"""
    user_id = current_user['id']

    async with get_async_db() as session:
        from sqlalchemy.orm import selectinload
        result = await session.execute(
            select(Document)
            .options(selectinload(Document.active_version))
            .where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Get specific version or active version
        if version_id:
            result = await session.execute(
                select(DocumentVersion).where(
                    DocumentVersion.id == version_id,
                    DocumentVersion.document_id == document_id
                )
            )
            version = result.scalar_one_or_none()
            if not version:
                raise HTTPException(status_code=404, detail="Version not found")
        else:
            version = doc.active_version

        # Use version file path if available, otherwise fallback to deprecated doc.file_path
        if version:
            file_path = version.file_path
            filename = version.original_filename
        else:
            file_path = doc.file_path
            filename = doc.original_filename

        if not file_path or not os.path.exists(file_path):
            raise HTTPException(status_code=404, detail="File not found on disk")

        return FileResponse(
            file_path,
            filename=filename,
            media_type='application/octet-stream'
        )


@router.get("/column/{column_id}")
async def get_column_documents(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Get documents assigned to a Smart Field"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Verify column ownership
        result = await session.execute(
            select(DynamicColumn).where(DynamicColumn.id == column_id, DynamicColumn.user_id == user_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Column not found")

        # Get assigned documents
        result = await session.execute(
            select(Document)
            .join(ColumnDocument, Document.id == ColumnDocument.document_id)
            .where(ColumnDocument.column_id == column_id, Document.user_id == user_id)
            .order_by(ColumnDocument.assigned_at.desc())
        )
        docs = result.scalars().all()

        return [
            {
                "id": doc.id,
                "original_filename": doc.original_filename,
                "file_type": doc.file_type,
                "processing_status": doc.processing_status
            }
            for doc in docs
        ]


@router.post("/column/{column_id}/assign")
async def assign_documents_to_column(
    column_id: int,
    document_ids: List[int],
    current_user: dict = Depends(get_current_user)
):
    """Assign documents to a Smart Field"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Verify column ownership
        result = await session.execute(
            select(DynamicColumn).where(DynamicColumn.id == column_id, DynamicColumn.user_id == user_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Column not found")

        # Delete existing assignments
        await session.execute(
            delete(ColumnDocument).where(ColumnDocument.column_id == column_id)
        )

        # Add new assignments
        assigned_count = 0
        for doc_id in document_ids:
            # Verify document ownership
            result = await session.execute(
                select(Document).where(Document.id == doc_id, Document.user_id == user_id)
            )
            if result.scalar_one_or_none():
                assignment = ColumnDocument(
                    column_id=column_id,
                    document_id=doc_id,
                    assigned_at=datetime.now()
                )
                session.add(assignment)
                assigned_count += 1

        await session.flush()
        return {"message": f"Assigned {assigned_count} documents to column"}


class UpdateDisplayNameRequest(BaseModel):
    display_name: str


@router.put("/{document_id}/display-name")
async def update_document_display_name(
    document_id: int,
    request: UpdateDisplayNameRequest,
    current_user: dict = Depends(get_current_user)
):
    """Update document display name"""
    user_id = current_user['id']

    async with get_async_db() as session:
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        doc.display_name = request.display_name
        await session.flush()

        return {
            "id": doc.id,
            "display_name": doc.display_name,
            "message": "Display name updated"
        }


# ============================================================
# VERSION ENDPOINTS
# ============================================================

@router.get("/{document_id}/versions")
async def list_document_versions(
    document_id: int,
    current_user: dict = Depends(get_current_user)
):
    """List all versions of a document"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check document ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Get all versions
        result = await session.execute(
            select(DocumentVersion)
            .where(DocumentVersion.document_id == document_id)
            .order_by(DocumentVersion.version_number.desc())
        )
        versions = result.scalars().all()

        return {
            "document_id": document_id,
            "active_version_id": doc.active_version_id,
            "versions": [
                {
                    "id": v.id,
                    "version_number": v.version_number,
                    "original_filename": v.original_filename,
                    "file_type": v.file_type,
                    "file_size": v.file_size,
                    "processing_status": v.processing_status,
                    "processing_error": v.processing_error,
                    "num_chunks": v.num_chunks,
                    "num_tokens": v.num_tokens,
                    "keywords": v.keywords,
                    "created_at": v.created_at.isoformat() if v.created_at else None,
                    "is_active": v.id == doc.active_version_id
                }
                for v in versions
            ]
        }


@router.post("/{document_id}/versions", status_code=201)
async def upload_document_version(
    document_id: int,
    file: UploadFile = File(...),
    make_active: bool = Form(True),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: dict = Depends(get_current_user)
):
    """
    Upload a new version of an existing document

    Args:
        document_id: ID of the document to add version to
        file: New file to upload
        make_active: Whether to set this version as active (default: True)
    """
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check document ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Check file extension
        file_ext = file.filename.split('.')[-1].lower()
        if file_ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"File type .{file_ext} not supported. Allowed: {', '.join(ALLOWED_EXTENSIONS.keys())}"
            )

        # Read file content
        content = await file.read()
        file_size = len(content)

        # Check file size
        if file_size > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"File size ({file_size / 1024 / 1024:.1f}MB) exceeds 25MB limit"
            )

        # Validate file content (magic bytes)
        if file_ext in FILE_SIGNATURES:
            valid = False
            for signature in FILE_SIGNATURES[file_ext]:
                if content.startswith(signature):
                    valid = True
                    break

            if not valid:
                raise HTTPException(
                    status_code=400,
                    detail=f"File content does not match .{file_ext} format."
                )

        # Get next version number
        result = await session.execute(
            select(func.max(DocumentVersion.version_number))
            .where(DocumentVersion.document_id == document_id)
        )
        max_version = result.scalar() or 0
        new_version_number = max_version + 1

        # Generate unique filename
        unique_filename = f"{uuid.uuid4()}_{file.filename}"
        file_path = os.path.join(UPLOAD_DIR, unique_filename)

        # Save file
        with open(file_path, 'wb') as f:
            f.write(content)

        # Create new version
        version = DocumentVersion(
            document_id=document_id,
            user_id=user_id,
            version_number=new_version_number,
            filename=unique_filename,
            original_filename=file.filename,
            file_type=file_ext,
            file_size=file_size,
            file_path=file_path,
            processing_status="pending",
            created_at=datetime.now()
        )
        session.add(version)
        await session.flush()
        version_id = version.id

        # Set as active version if requested
        if make_active:
            doc.active_version_id = version_id

    # Trigger background document processing
    background_tasks.add_task(process_document, document_id, version_id)
    print(f"🚀 Started background processing for document {document_id}, version {version_id} (v{new_version_number})")

    return {
        "document_id": document_id,
        "version_id": version_id,
        "version_number": new_version_number,
        "original_filename": file.filename,
        "file_type": file_ext,
        "file_size": file_size,
        "processing_status": "pending",
        "is_active": make_active,
        "message": f"Version {new_version_number} uploaded" + (" and set as active" if make_active else "")
    }


class SetActiveVersionRequest(BaseModel):
    version_id: int


@router.put("/{document_id}/active")
async def set_active_version(
    document_id: int,
    request: SetActiveVersionRequest,
    current_user: dict = Depends(get_current_user)
):
    """Set active version for a document"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check document ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Check version exists and belongs to this document
        result = await session.execute(
            select(DocumentVersion).where(
                DocumentVersion.id == request.version_id,
                DocumentVersion.document_id == document_id
            )
        )
        version = result.scalar_one_or_none()
        if not version:
            raise HTTPException(status_code=404, detail="Version not found")

        # Check version is completed
        if version.processing_status != "completed":
            raise HTTPException(
                status_code=400,
                detail=f"Cannot set version as active: status is '{version.processing_status}', must be 'completed'"
            )

        # Set as active
        old_version_id = doc.active_version_id
        doc.active_version_id = request.version_id

        return {
            "document_id": document_id,
            "active_version_id": request.version_id,
            "previous_version_id": old_version_id,
            "message": f"Set version {version.version_number} as active"
        }


@router.delete("/{document_id}/versions/{version_id}", status_code=204)
async def delete_document_version(
    document_id: int,
    version_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Delete a specific version of a document (cannot delete active version)"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check document ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        doc = result.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # Check version exists
        result = await session.execute(
            select(DocumentVersion).where(
                DocumentVersion.id == version_id,
                DocumentVersion.document_id == document_id
            )
        )
        version = result.scalar_one_or_none()
        if not version:
            raise HTTPException(status_code=404, detail="Version not found")

        # Cannot delete active version
        if doc.active_version_id == version_id:
            raise HTTPException(
                status_code=400,
                detail="Cannot delete active version. Set another version as active first."
            )

        # Delete file from disk
        try:
            if version.file_path and os.path.exists(version.file_path):
                os.remove(version.file_path)
        except OSError as e:
            print(f"Failed to delete file {version.file_path}: {e}")

        # Delete from VectorDB (chunks with this version_id)
        try:
            import os
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                await vdb_async.delete_version_chunks(document_id, version_id)
                await vdb_async.close()
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vdb = get_vector_db()
                if vdb:
                    vdb.delete_version_chunks(document_id, version_id)
        except Exception as e:
            print(f"Failed to delete version chunks from VectorDB: {e}")

        # Delete version record
        await session.delete(version)
        # 204 No Content
