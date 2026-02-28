#!/usr/bin/env python3
"""
Documents Routes - RAG Feature
- Upload documents (PDF, DOCX, images)
- List documents
- Delete documents
- Document processing (text extraction, OCR, chunking, embedding)
"""

from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, BackgroundTasks, Query, Form
from pydantic import BaseModel
from typing import List, Optional
import os
import uuid
from datetime import datetime
from sqlalchemy import select, delete, func

from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import Document, DynamicColumn, ColumnDocument
from backend.document_processor import process_document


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

    # Insert into database
    async with get_async_db() as session:
        doc = Document(
            filename=unique_filename,
            original_filename=file.filename,
            display_name=display_name,
            file_type=file_ext,
            file_size=file_size,
            file_path=file_path,
            user_id=user_id,
            processing_status="pending",
            upload_date=datetime.now()
        )
        session.add(doc)
        await session.flush()
        document_id = doc.id

    # Trigger background document processing (text extraction, chunking, embedding)
    # Use FastAPI BackgroundTasks for proper async execution
    background_tasks.add_task(process_document, document_id)
    print(f"🚀 Started background processing for document {document_id}")

    return {
        "id": document_id,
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

        result = await session.execute(query)
        docs = result.scalars().all()

        documents = [
            {
                "id": doc.id,
                "filename": doc.filename,
                "original_filename": doc.original_filename,
                "display_name": doc.display_name,
                "file_type": doc.file_type,
                "file_size": doc.file_size,
                "upload_date": doc.upload_date.isoformat() if doc.upload_date else None,
                "processing_status": doc.processing_status,
                "processing_error": doc.processing_error,
                "num_chunks": doc.num_chunks or 0,
                "num_tokens": doc.num_tokens
            }
            for doc in docs
        ]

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
    """Delete a document"""
    user_id = current_user['id']

    async with get_async_db() as session:
        # Check ownership
        result = await session.execute(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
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
            print(f"Failed to delete file {file_path}: {e}")
            # Continue anyway - database cleanup is more important

        # Delete from VectorDB first (before DB delete)
        try:
            from backend.vector_db import get_vector_db
            vdb = get_vector_db()
            vdb.delete_document_chunks(document_id)
        except Exception as e:
            print(f"Failed to delete from VectorDB: {e}")
            # Continue anyway

        # Delete from database (CASCADE will delete column_documents entries)
        await session.delete(doc)

        # 204 No Content - don't return body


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
