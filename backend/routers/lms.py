#!/usr/bin/env python3
"""
LMS (Learning Management System) API Routes

Endpoints for:
1. Course generation from objections (NotebookLM alternative)
2. Course management (list, get, delete)
3. Audio streaming
4. Practice scenarios

Author: AI Team
Created: 2026-02-05
"""

from fastapi import APIRouter, HTTPException, Depends, Query, BackgroundTasks
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from pathlib import Path
import json
import asyncio

from backend.dependencies import get_current_user
from backend.database import get_db
from backend.services.course_generator import (
    CourseGeneratorService,
    CourseType,
    ObjectionData,
    CourseContent,
    SUPPORTED_LANGUAGES,
    COURSE_LENGTHS,
    get_course_generator
)

router = APIRouter(prefix="/api/lms", tags=["LMS - Learning Management"])


# ============================================================================
# Pydantic Schemas
# ============================================================================

class GenerateCourseRequest(BaseModel):
    """Request to generate a new course"""
    objection_category_id: int = Field(..., description="Objection category ID")
    language: str = Field(default="ru", description="Target language: uz, ru, en")
    course_type: str = Field(default="dialog", description="Course type: lecture, dialog, scenario")
    length: str = Field(default="medium", description="Course length: short, medium, long")
    generate_audio: bool = Field(default=True, description="Generate TTS audio")


class CourseResponse(BaseModel):
    """Course metadata response"""
    id: str
    objection_category_id: int
    objection_name: str
    title: str
    description: str
    language: str
    course_type: str
    length: str
    duration_minutes: int
    has_audio: bool
    audio_url: Optional[str] = None
    slides_count: int
    scenarios_count: int
    created_at: str


class CourseDetailResponse(BaseModel):
    """Full course response with all content"""
    id: str
    objection_category_id: int
    objection_name: str
    title: str
    description: str
    language: str
    course_type: str
    length: str
    duration_minutes: int
    script: str
    slides: List[Dict[str, Any]]
    practice_scenarios: List[Dict[str, Any]]
    has_audio: bool
    audio_url: Optional[str] = None
    created_at: str


class GenerationTaskResponse(BaseModel):
    """Background task response"""
    task_id: str
    status: str
    message: str


class LanguageOption(BaseModel):
    """Supported language option"""
    code: str
    name: str
    tts_available: bool


class CourseTypeOption(BaseModel):
    """Course type option"""
    code: str
    name: str
    description: str


class LengthOption(BaseModel):
    """Course length option"""
    code: str
    name: str
    duration_minutes: int
    slides: int


# ============================================================================
# In-memory task tracking (for background generation)
# ============================================================================

generation_tasks: Dict[str, Dict[str, Any]] = {}


# ============================================================================
# Configuration Endpoints
# ============================================================================

@router.get("/config/languages", response_model=List[LanguageOption])
async def get_supported_languages():
    """Get list of supported languages for course generation"""
    return [
        LanguageOption(
            code=code,
            name=config["name"],
            tts_available=True
        )
        for code, config in SUPPORTED_LANGUAGES.items()
    ]


@router.get("/config/course-types", response_model=List[CourseTypeOption])
async def get_course_types():
    """Get available course types"""
    return [
        CourseTypeOption(
            code="dialog",
            name="Dialog (Podcast)",
            description="Ikki kishi suhbati formatida - eng samarali o'rganish usuli"
        ),
        CourseTypeOption(
            code="lecture",
            name="Ma'ruza",
            description="Bir kishilik tushuntirish formatida"
        ),
        CourseTypeOption(
            code="scenario",
            name="Ssenariylar",
            description="Praktika uchun roleplay vaziyatlar"
        )
    ]


@router.get("/config/lengths", response_model=List[LengthOption])
async def get_course_lengths():
    """Get available course lengths"""
    return [
        LengthOption(
            code=code,
            name={
                "short": "Qisqa",
                "medium": "O'rtacha",
                "long": "To'liq"
            }[code],
            duration_minutes=config["duration_min"],
            slides=config["slides"]
        )
        for code, config in COURSE_LENGTHS.items()
    ]


# ============================================================================
# Course Generation Endpoints
# ============================================================================

@router.post("/courses/generate", response_model=CourseResponse)
async def generate_course(
    request: GenerateCourseRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Generate a new course from objection data.

    This endpoint:
    1. Fetches objection data from database
    2. Uses Gemini to generate course script
    3. Generates slides content
    4. Creates practice scenarios
    5. Optionally generates TTS audio (Azure Speech)

    Returns the generated course metadata.
    """
    # Validate inputs
    if request.language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported language: {request.language}. Supported: {list(SUPPORTED_LANGUAGES.keys())}"
        )

    if request.length not in COURSE_LENGTHS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid length: {request.length}. Valid: {list(COURSE_LENGTHS.keys())}"
        )

    try:
        course_type = CourseType(request.course_type)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid course type: {request.course_type}. Valid: lecture, dialog, scenario"
        )

    # Fetch objection data from database
    objection = await _get_objection_data(request.objection_category_id, current_user["id"])
    if not objection:
        raise HTTPException(
            status_code=404,
            detail=f"Objection category not found: {request.objection_category_id}"
        )

    # Generate course
    service = get_course_generator()

    try:
        course = await service.generate_course(
            objection=objection,
            language=request.language,
            course_type=course_type,
            length=request.length,
            generate_audio=request.generate_audio
        )

        return CourseResponse(
            id=course.id,
            objection_category_id=course.objection_category_id,
            objection_name=course.objection_name,
            title=course.title,
            description=course.description,
            language=course.language,
            course_type=course.course_type.value,
            length=course.length,
            duration_minutes=course.duration_minutes,
            has_audio=bool(course.audio_path),
            audio_url=course.audio_url,
            slides_count=len(course.slides),
            scenarios_count=len(course.practice_scenarios),
            created_at=course.created_at
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Course generation failed: {str(e)}"
        )


@router.post("/courses/generate-async", response_model=GenerationTaskResponse)
async def generate_course_async(
    request: GenerateCourseRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user)
):
    """
    Generate a course in the background.

    Use this for long-running generation tasks.
    Returns a task_id that can be used to check status.
    """
    import uuid
    task_id = str(uuid.uuid4())

    # Store task info
    generation_tasks[task_id] = {
        "status": "pending",
        "progress": 0,
        "course_id": None,
        "error": None,
        "started_at": datetime.now().isoformat()
    }

    # Start background task
    background_tasks.add_task(
        _generate_course_background,
        task_id,
        request,
        current_user["id"]
    )

    return GenerationTaskResponse(
        task_id=task_id,
        status="pending",
        message="Course generation started. Use /tasks/{task_id} to check status."
    )


@router.get("/tasks/{task_id}")
async def get_task_status(
    task_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get status of a background generation task"""
    if task_id not in generation_tasks:
        raise HTTPException(status_code=404, detail="Task not found")

    return generation_tasks[task_id]


async def _generate_course_background(
    task_id: str,
    request: GenerateCourseRequest,
    user_id: int
):
    """Background task for course generation"""
    try:
        generation_tasks[task_id]["status"] = "running"
        generation_tasks[task_id]["progress"] = 10

        # Get objection data
        objection = await _get_objection_data(request.objection_category_id, user_id)
        if not objection:
            generation_tasks[task_id]["status"] = "failed"
            generation_tasks[task_id]["error"] = "Objection not found"
            return

        generation_tasks[task_id]["progress"] = 20

        # Generate course
        service = get_course_generator()
        course = await service.generate_course(
            objection=objection,
            language=request.language,
            course_type=CourseType(request.course_type),
            length=request.length,
            generate_audio=request.generate_audio
        )

        generation_tasks[task_id]["status"] = "completed"
        generation_tasks[task_id]["progress"] = 100
        generation_tasks[task_id]["course_id"] = course.id
        generation_tasks[task_id]["completed_at"] = datetime.now().isoformat()

    except Exception as e:
        generation_tasks[task_id]["status"] = "failed"
        generation_tasks[task_id]["error"] = str(e)


# ============================================================================
# Course Retrieval Endpoints
# ============================================================================

@router.get("/courses", response_model=List[CourseResponse])
async def list_courses(
    objection_id: Optional[int] = Query(None, description="Filter by objection category"),
    language: Optional[str] = Query(None, description="Filter by language"),
    current_user: dict = Depends(get_current_user)
):
    """List all generated courses"""
    service = get_course_generator()
    courses = await service.list_courses(
        objection_id=objection_id,
        language=language
    )

    return [
        CourseResponse(
            id=c["id"],
            objection_category_id=c["objection_category_id"],
            objection_name=c["objection_name"],
            title=c["title"],
            description="",
            language=c["language"],
            course_type=c["course_type"],
            length="medium",
            duration_minutes=c["duration_minutes"],
            has_audio=c["has_audio"],
            audio_url=f"/api/lms/courses/{c['id']}/audio" if c["has_audio"] else None,
            slides_count=0,
            scenarios_count=0,
            created_at=c.get("created_at", "")
        )
        for c in courses
    ]


@router.get("/courses/{course_id}", response_model=CourseDetailResponse)
async def get_course(
    course_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get full course details including content"""
    service = get_course_generator()
    course = await service.get_course(course_id)

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    return CourseDetailResponse(
        id=course.id,
        objection_category_id=course.objection_category_id,
        objection_name=course.objection_name,
        title=course.title,
        description=course.description,
        language=course.language,
        course_type=course.course_type.value,
        length=course.length,
        duration_minutes=course.duration_minutes,
        script=course.script,
        slides=[{
            "order": s.order,
            "title": s.title,
            "content": s.content,
            "bullets": s.bullets,
            "speaker_notes": s.speaker_notes
        } for s in course.slides],
        practice_scenarios=[{
            "id": p.id,
            "title": p.title,
            "description": p.description,
            "client_persona": p.client_persona,
            "client_opening": p.client_opening,
            "objection_triggers": p.objection_triggers,
            "ideal_responses": p.ideal_responses,
            "tips": p.tips
        } for p in course.practice_scenarios],
        has_audio=bool(course.audio_path),
        audio_url=course.audio_url,
        created_at=course.created_at
    )


@router.get("/courses/{course_id}/audio")
async def get_course_audio(
    course_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Stream course audio file"""
    service = get_course_generator()
    course = await service.get_course(course_id)

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    if not course.audio_path:
        raise HTTPException(status_code=404, detail="Audio not available for this course")

    audio_path = Path(course.audio_path)
    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")

    return FileResponse(
        audio_path,
        media_type="audio/mpeg",
        filename=f"{course_id}.mp3"
    )


@router.get("/courses/{course_id}/slides")
async def get_course_slides(
    course_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get slides content as JSON"""
    service = get_course_generator()
    course = await service.get_course(course_id)

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    return {
        "course_id": course.id,
        "title": course.title,
        "slides": [{
            "order": s.order,
            "title": s.title,
            "content": s.content,
            "bullets": s.bullets,
            "speaker_notes": s.speaker_notes
        } for s in course.slides]
    }


@router.get("/courses/{course_id}/practice")
async def get_practice_scenarios(
    course_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get practice scenarios for chat simulation"""
    service = get_course_generator()
    course = await service.get_course(course_id)

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    return {
        "course_id": course.id,
        "objection_name": course.objection_name,
        "scenarios": [{
            "id": p.id,
            "title": p.title,
            "description": p.description,
            "client_persona": p.client_persona,
            "client_opening": p.client_opening,
            "objection_triggers": p.objection_triggers,
            "ideal_responses": p.ideal_responses,
            "tips": p.tips
        } for p in course.practice_scenarios]
    }


@router.delete("/courses/{course_id}")
async def delete_course(
    course_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete a generated course"""
    from backend.services.course_generator import COURSES_DIR
    import shutil

    course_dir = COURSES_DIR / course_id
    if not course_dir.exists():
        raise HTTPException(status_code=404, detail="Course not found")

    shutil.rmtree(course_dir)

    return {"message": "Course deleted", "course_id": course_id}


# ============================================================================
# Objection Categories for Course Generation
# ============================================================================

@router.get("/objections")
async def list_objections_for_courses(
    current_user: dict = Depends(get_current_user)
):
    """
    List objection categories available for course generation.
    Returns categories with stats for prioritization.
    """
    user_id = current_user["id"]

    with get_db() as conn:
        cursor = conn.cursor()

        # Get categories with stats
        cursor.execute("""
            SELECT
                oc.id,
                oc.name,
                oc.name_uz,
                oc.name_ru,
                oc.name_en,
                oc.description,
                oc.example_phrases,
                oc.recommendation,
                oc.color,
                oc.icon,
                COUNT(DISTINCT oi.id) as total_count,
                AVG(oi.handling_score) as avg_score,
                SUM(CASE WHEN oi.was_resolved THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(oi.id), 0) as success_rate
            FROM objection_categories oc
            LEFT JOIN objection_instances oi ON oi.category_id = oc.id
            LEFT JOIN calls c ON c.id = oi.call_id AND c.user_id = ?
            WHERE oc.user_id = ? OR oc.is_system = 1
            GROUP BY oc.id
            ORDER BY total_count DESC
        """, (user_id, user_id))

        rows = cursor.fetchall()

        return [{
            "id": row[0],
            "name": row[1],
            "name_uz": row[2],
            "name_ru": row[3],
            "name_en": row[4],
            "description": row[5],
            "example_phrases": json.loads(row[6]) if row[6] else [],
            "recommendation": row[7],
            "color": row[8] or "#6366f1",
            "icon": row[9] or "solar:chat-round-warning-outline",
            "total_count": row[10] or 0,
            "avg_score": round(row[11] or 0, 1),
            "success_rate": round(row[12] or 0, 1),
            "priority": "high" if (row[10] or 0) > 50 and (row[12] or 0) < 50 else "normal"
        } for row in rows]


# ============================================================================
# Helper Functions
# ============================================================================

async def _get_objection_data(category_id: int, user_id: int) -> Optional[ObjectionData]:
    """Fetch objection data from database"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                oc.id,
                oc.name,
                oc.name_uz,
                oc.name_ru,
                oc.name_en,
                oc.description,
                oc.example_phrases,
                oc.recommendation,
                COUNT(DISTINCT oi.id) as total_count,
                AVG(oi.handling_score) as avg_score,
                SUM(CASE WHEN oi.was_resolved THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(oi.id), 0) as success_rate
            FROM objection_categories oc
            LEFT JOIN objection_instances oi ON oi.category_id = oc.id
            LEFT JOIN calls c ON c.id = oi.call_id AND c.user_id = ?
            WHERE oc.id = ? AND (oc.user_id = ? OR oc.is_system = 1)
            GROUP BY oc.id
        """, (user_id, category_id, user_id))

        row = cursor.fetchone()

        if not row:
            return None

        example_phrases = []
        if row[6]:
            try:
                example_phrases = json.loads(row[6])
            except:
                pass

        return ObjectionData(
            id=row[0],
            name=row[1],
            name_uz=row[2],
            name_ru=row[3],
            name_en=row[4],
            description=row[5],
            example_phrases=example_phrases,
            recommendation=row[7],
            total_count=row[8],
            avg_score=row[9],
            success_rate=row[10]
        )
