#!/usr/bin/env python3
"""
Documents Routes - RAG Feature
- Upload documents (PDF, DOCX, images)
- List documents
- Delete documents
- Document processing (text extraction, OCR, chunking, embedding)
"""

from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, BackgroundTasks, Query
from typing import List, Optional
import os
import uuid
from datetime import datetime

from backend.dependencies import get_current_user
from backend.database import get_db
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
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO documents (
                filename, original_filename, file_type, file_size,
                file_path, user_id, processing_status
            ) VALUES (?, ?, ?, ?, ?, ?, 'pending')
        """, (unique_filename, file.filename, file_ext, file_size, file_path, user_id))

        document_id = cursor.lastrowid
        conn.commit()

        # Trigger background document processing (text extraction, chunking, embedding)
        # Use FastAPI BackgroundTasks for proper async execution
        background_tasks.add_task(process_document, document_id)
        print(f"🚀 Started background processing for document {document_id}")

        return {
            "id": document_id,
            "filename": unique_filename,
            "original_filename": file.filename,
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

    with get_db() as conn:
        cursor = conn.cursor()

        # Build query with optional status filter
        where_clause = "WHERE user_id = ?"
        params = [user_id]

        if status:
            where_clause += " AND processing_status = ?"
            params.append(status)

        # Get total count
        cursor.execute(f"""
            SELECT COUNT(*) FROM documents {where_clause}
        """, params)
        total = cursor.fetchone()[0]

        # Get paginated results
        offset = (page - 1) * limit
        params.extend([limit, offset])

        cursor.execute(f"""
            SELECT
                id, filename, original_filename, file_type, file_size,
                upload_date, processing_status, processing_error,
                num_chunks, num_tokens
            FROM documents
            {where_clause}
            ORDER BY upload_date DESC
            LIMIT ? OFFSET ?
        """, params)

        documents = []
        for row in cursor.fetchall():
            documents.append({
                "id": row[0],
                "filename": row[1],
                "original_filename": row[2],
                "file_type": row[3],
                "file_size": row[4],
                "upload_date": row[5],
                "processing_status": row[6],
                "processing_error": row[7],
                "num_chunks": row[8] or 0,
                "num_tokens": row[9]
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
    """Delete a document"""
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Check ownership
        cursor.execute("""
            SELECT file_path FROM documents
            WHERE id = ? AND user_id = ?
        """, (document_id, user_id))

        result = cursor.fetchone()
        if not result:
            raise HTTPException(status_code=404, detail="Document not found")

        file_path = result[0]

        # Delete file from disk
        try:
            if os.path.exists(file_path):
                os.remove(file_path)
        except OSError as e:
            print(f"⚠️  Failed to delete file {file_path}: {e}")
            # Continue anyway - database cleanup is more important

        # Delete from VectorDB first (before DB delete)
        try:
            from backend.vector_db import get_vector_db
            vdb = get_vector_db()
            vdb.delete_document_chunks(document_id)
        except Exception as e:
            print(f"⚠️  Failed to delete from VectorDB: {e}")
            # Continue anyway

        # Delete from database (CASCADE will delete column_documents entries)
        cursor.execute("DELETE FROM documents WHERE id = ?", (document_id,))
        conn.commit()

        # 204 No Content - don't return body


@router.get("/column/{column_id}")
async def get_column_documents(
    column_id: int,
    current_user: dict = Depends(get_current_user)
):
    """Get documents assigned to a Smart Field"""
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Verify column ownership
        cursor.execute("""
            SELECT id FROM dynamic_columns
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Column not found")

        # Get assigned documents
        cursor.execute("""
            SELECT d.id, d.original_filename, d.file_type, d.processing_status
            FROM documents d
            INNER JOIN column_documents cd ON d.id = cd.document_id
            WHERE cd.column_id = ? AND d.user_id = ?
            ORDER BY cd.assigned_at DESC
        """, (column_id, user_id))

        documents = []
        for row in cursor.fetchall():
            documents.append({
                "id": row[0],
                "original_filename": row[1],
                "file_type": row[2],
                "processing_status": row[3]
            })

        return documents


@router.post("/column/{column_id}/assign")
async def assign_documents_to_column(
    column_id: int,
    document_ids: List[int],
    current_user: dict = Depends(get_current_user)
):
    """Assign documents to a Smart Field"""
    user_id = current_user['id']

    with get_db() as conn:
        cursor = conn.cursor()

        # Verify column ownership
        cursor.execute("""
            SELECT id FROM dynamic_columns
            WHERE id = ? AND user_id = ?
        """, (column_id, user_id))

        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Column not found")

        # Delete existing assignments
        cursor.execute("""
            DELETE FROM column_documents WHERE column_id = ?
        """, (column_id,))

        # Add new assignments
        for doc_id in document_ids:
            # Verify document ownership
            cursor.execute("""
                SELECT id FROM documents WHERE id = ? AND user_id = ?
            """, (doc_id, user_id))

            if cursor.fetchone():
                cursor.execute("""
                    INSERT OR IGNORE INTO column_documents (column_id, document_id)
                    VALUES (?, ?)
                """, (column_id, doc_id))

        conn.commit()

        return {"message": f"Assigned {len(document_ids)} documents to column"}
