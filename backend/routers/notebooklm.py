#!/usr/bin/env python3
"""
NotebookLM Training Content Generation API

Endpoints for:
1. Finding calls with low objection handling scores
2. Generating training content (audio dialogue examples, video instructions)
3. Checking generation task status
4. Serving generated media files

Author: AI Team
Created: 2026-03-09
"""

from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from pathlib import Path
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from backend.dependencies import get_current_user
from backend.db.session import get_db_session
from backend.db.base import AsyncSessionLocal
from backend.services.notebooklm_training_service import (
    NotebookLMTrainingService,
    get_notebooklm_training_service,
    MEDIA_DIR
)
from backend.services.notebooklm_service import NOTEBOOKLM_AVAILABLE, NOTEBOOKLM_LANGUAGES

router = APIRouter(prefix="/api/notebooklm", tags=["NotebookLM Training"])

# In-memory task tracking (matches LMS pattern)
generation_tasks: Dict[str, Dict[str, Any]] = {}


# ============================================================================
# Pydantic Schemas
# ============================================================================

class LowScoreCallResponse(BaseModel):
    """Call with low objection handling score"""
    call_id: int
    category_id: int
    category_name: str
    category_name_ru: Optional[str]
    handling_score: int
    operator_name: Optional[str]
    objection_text: Optional[str]
    transcription_preview: str  # First 300 chars

    class Config:
        from_attributes = True


class GenerateRequest(BaseModel):
    """Request to generate training content"""
    training_type_id: int = Field(..., description="Target training type to update")
    call_ids: List[int] = Field(..., min_length=1, description="Call IDs to use as source")
    language: str = Field(default="ru", description="Target language (ru, en)")
    generate_audio: bool = Field(default=True, description="Generate dialogue example audio")
    generate_video: bool = Field(default=False, description="Generate instruction video")


class GenerateTaskResponse(BaseModel):
    """Background task response"""
    task_id: str
    status: str
    message: str


class TaskStatusResponse(BaseModel):
    """Task status with results"""
    task_id: str
    status: str  # pending, running, completed, failed
    progress: int
    progress_message: Optional[str]
    training_type_id: Optional[int]
    audio_url: Optional[str]
    video_url: Optional[str]
    error: Optional[str]
    started_at: str
    completed_at: Optional[str]


class NotebookLMStatusResponse(BaseModel):
    """NotebookLM availability status"""
    library_installed: bool
    client_initialized: bool
    supported_languages: List[str]
    note: str


# ============================================================================
# Endpoints
# ============================================================================

@router.get("/calls/low-score", response_model=List[LowScoreCallResponse])
async def get_low_score_calls(
    category_id: Optional[int] = Query(None, description="Filter by objection category"),
    threshold: int = Query(default=70, ge=0, le=100, description="Score threshold (calls below this)"),
    limit: int = Query(default=20, ge=1, le=100, description="Max number of results"),
    current_user: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session)
):
    """
    Find calls with low objection handling scores.
    These calls are candidates for training content generation.
    """
    service = await get_notebooklm_training_service()
    service.score_threshold = threshold

    calls = await service.find_low_score_calls(
        session=session,
        user_id=current_user["id"],
        category_id=category_id,
        threshold=threshold,
        limit=limit
    )

    return [
        LowScoreCallResponse(
            call_id=c.call_id,
            category_id=c.category_id,
            category_name=c.category_name,
            category_name_ru=c.category_name_ru,
            handling_score=c.handling_score,
            operator_name=c.operator_name,
            objection_text=c.objection_text,
            transcription_preview=c.transcription[:300] if c.transcription else ""
        )
        for c in calls
    ]


@router.post("/generate", response_model=GenerateTaskResponse)
async def generate_training_content(
    request: GenerateRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user)
):
    """
    Start background generation of training content via NotebookLM.

    Process:
    1. Fetch transcriptions from selected calls
    2. Build training documents (different for audio vs video)
    3. Create NotebookLM notebook and generate content
    4. Save files to backend/media/trainings/{id}/
    5. Update training_types.content_blocks
    """
    # Check if NotebookLM is available
    if not NOTEBOOKLM_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="NotebookLM library not installed. Run: pip install 'notebooklm-py[browser]'"
        )

    # Validate language
    if request.language not in NOTEBOOKLM_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Language '{request.language}' not supported. Available: {list(NOTEBOOKLM_LANGUAGES.keys())}"
        )

    # Bug #17 fix: Cleanup old completed/failed tasks (>1 hour) to prevent memory leak
    now = datetime.utcnow()
    stale = [
        k for k, v in generation_tasks.items()
        if v.get("completed_at") and (now - datetime.fromisoformat(v["completed_at"])).total_seconds() > 3600
    ]
    for k in stale:
        del generation_tasks[k]

    task_id = str(uuid.uuid4())

    generation_tasks[task_id] = {
        "status": "pending",
        "progress": 0,
        "progress_message": "Initializing...",
        "training_type_id": request.training_type_id,
        "audio_url": None,
        "video_url": None,
        "error": None,
        "started_at": datetime.utcnow().isoformat(),
        "completed_at": None
    }

    background_tasks.add_task(
        _generate_content_background,
        task_id,
        current_user["id"],
        request
    )

    return GenerateTaskResponse(
        task_id=task_id,
        status="pending",
        message="Generation started. Use GET /api/notebooklm/tasks/{task_id} to check status."
    )


@router.get("/tasks/{task_id}", response_model=TaskStatusResponse)
async def get_task_status(
    task_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get status of a content generation task"""
    if task_id not in generation_tasks:
        raise HTTPException(status_code=404, detail="Task not found")

    task = generation_tasks[task_id]
    return TaskStatusResponse(
        task_id=task_id,
        status=task["status"],
        progress=task["progress"],
        progress_message=task.get("progress_message"),
        training_type_id=task["training_type_id"],
        audio_url=task["audio_url"],
        video_url=task["video_url"],
        error=task["error"],
        started_at=task["started_at"],
        completed_at=task["completed_at"]
    )


@router.delete("/tasks/{task_id}")
async def delete_task(
    task_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete a completed or failed task from memory"""
    if task_id not in generation_tasks:
        raise HTTPException(status_code=404, detail="Task not found")

    task = generation_tasks[task_id]
    if task["status"] not in ["completed", "failed"]:
        raise HTTPException(status_code=400, detail="Cannot delete running task")

    del generation_tasks[task_id]
    return {"message": "Task deleted"}


@router.get("/media/{training_type_id}/{media_type}/{filename}")
async def serve_media(
    training_type_id: int,
    media_type: str,  # audio, video
    filename: str,
    request: Request,
):
    """Serve generated media files with Range request support for video/audio streaming."""
    from starlette.responses import StreamingResponse
    import os

    if media_type not in ["audio", "video"]:
        raise HTTPException(status_code=400, detail="Invalid media type. Use 'audio' or 'video'.")

    file_path = MEDIA_DIR / str(training_type_id) / media_type / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    # Security: prevent path traversal
    try:
        file_path.resolve().relative_to(MEDIA_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=403, detail="Access denied")

    # Determine content type
    content_types = {
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".mp4": "video/mp4",
        ".webm": "video/webm"
    }
    suffix = file_path.suffix.lower()
    content_type = content_types.get(suffix, "application/octet-stream")
    file_size = os.path.getsize(file_path)

    # Handle Range request (required for video/audio seeking in browsers)
    range_header = request.headers.get("range")
    if range_header:
        # Parse "bytes=start-end"
        range_spec = range_header.replace("bytes=", "")
        parts = range_spec.split("-")
        start = int(parts[0]) if parts[0] else 0
        end = int(parts[1]) if parts[1] else file_size - 1
        end = min(end, file_size - 1)
        length = end - start + 1

        def iter_file():
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(8192, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

        return StreamingResponse(
            iter_file(),
            status_code=206,
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(length),
                "Content-Type": content_type,
            },
        )

    # No Range header — return full file
    return FileResponse(
        file_path,
        media_type=content_type,
        filename=filename,
        headers={"Accept-Ranges": "bytes"},
    )


@router.get("/config/status", response_model=NotebookLMStatusResponse)
async def get_notebooklm_status(
    current_user: dict = Depends(get_current_user)
):
    """Check if NotebookLM is available and configured"""
    service = await get_notebooklm_training_service()

    # Try to initialize
    initialized = False
    if NOTEBOOKLM_AVAILABLE:
        try:
            initialized = await service.initialize()
        except Exception:
            pass

    return NotebookLMStatusResponse(
        library_installed=NOTEBOOKLM_AVAILABLE,
        client_initialized=initialized,
        supported_languages=list(NOTEBOOKLM_LANGUAGES.keys()),
        note="NotebookLM does not support Uzbek (uz). Use Russian (ru) or English (en)."
    )


@router.get("/config/languages")
async def get_supported_languages():
    """Get list of supported languages for content generation"""
    return {
        "languages": [
            {"code": code, "name": name}
            for code, name in NOTEBOOKLM_LANGUAGES.items()
        ],
        "default": "ru",
        "note": "Uzbek (uz) is not supported by NotebookLM"
    }


# ============================================================================
# Background Task
# ============================================================================

async def _generate_content_background(
    task_id: str,
    user_id: int,
    request: GenerateRequest
):
    """Background task for content generation"""
    from backend.db.base import AsyncSessionLocal

    def update_progress(percent: int, message: str):
        generation_tasks[task_id]["progress"] = percent
        generation_tasks[task_id]["progress_message"] = message

    try:
        generation_tasks[task_id]["status"] = "running"
        update_progress(5, "Starting generation...")

        service = await get_notebooklm_training_service()

        # Create a new session for background task
        async with AsyncSessionLocal() as session:
            result = await service.generate_training_content(
                session=session,
                user_id=user_id,
                training_type_id=request.training_type_id,
                call_ids=request.call_ids,
                language=request.language,
                generate_audio=request.generate_audio,
                generate_video=request.generate_video,
                on_progress=update_progress
            )

        if result.error:
            generation_tasks[task_id]["status"] = "failed"
            generation_tasks[task_id]["error"] = result.error
        else:
            generation_tasks[task_id]["status"] = "completed"
            generation_tasks[task_id]["progress"] = 100
            generation_tasks[task_id]["audio_url"] = result.audio_url
            generation_tasks[task_id]["video_url"] = result.video_url

        generation_tasks[task_id]["completed_at"] = datetime.utcnow().isoformat()

    except Exception as e:
        generation_tasks[task_id]["status"] = "failed"
        generation_tasks[task_id]["error"] = str(e)
        generation_tasks[task_id]["completed_at"] = datetime.utcnow().isoformat()
        print(f"Background generation failed: {e}")
        import traceback
        traceback.print_exc()
