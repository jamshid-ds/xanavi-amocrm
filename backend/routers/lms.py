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
from sqlalchemy import select, func, case

from backend.dependencies import get_current_user
from backend.db import get_async_db
from backend.db.models import ObjectionCategory, ObjectionInstance, Call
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
            generate_audio=request.generate_audio,
            user_id=current_user["id"]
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
            generate_audio=request.generate_audio,
            user_id=user_id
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
        language=language,
        user_id=current_user["id"]
    )

    return [
        CourseResponse(
            id=c["id"],
            objection_category_id=c["objection_category_id"],
            objection_name=c["objection_name"],
            title=c["title"],
            description=c.get("description", ""),
            language=c["language"],
            course_type=c["course_type"],
            length=c.get("length", "medium"),
            duration_minutes=c["duration_minutes"],
            has_audio=c["has_audio"],
            audio_url=f"/api/lms/courses/{c['id']}/audio" if c["has_audio"] else None,
            slides_count=c.get("slides_count", 0),
            scenarios_count=c.get("scenarios_count", 0),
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

    # Validate course_id to prevent path traversal
    if ".." in course_id or "/" in course_id or "\\" in course_id:
        raise HTTPException(status_code=400, detail="Invalid course ID")

    course_dir = COURSES_DIR / course_id
    # Ensure resolved path is within COURSES_DIR
    try:
        course_dir.resolve().relative_to(COURSES_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid course ID")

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

    async with get_async_db() as session:
        # Build aggregation query with ORM
        total_count = func.count(func.distinct(ObjectionInstance.id)).label("total_count")
        avg_score = func.avg(ObjectionInstance.handling_score).label("avg_score")
        resolved_count = func.sum(case((ObjectionInstance.was_resolved == True, 1), else_=0))
        instance_count = func.count(ObjectionInstance.id)
        success_rate = (resolved_count * 100.0 / func.nullif(instance_count, 0)).label("success_rate")

        query = (
            select(
                ObjectionCategory,
                total_count,
                avg_score,
                success_rate
            )
            .outerjoin(
                ObjectionInstance,
                (ObjectionInstance.category_id == ObjectionCategory.id) & (ObjectionInstance.user_id == user_id)
            )
            .where((ObjectionCategory.user_id == user_id) | (ObjectionCategory.is_system == True))
            .group_by(ObjectionCategory.id)
            .order_by(total_count.desc())
        )

        result = await session.execute(query)
        rows = result.fetchall()

        return [{
            "id": oc.id,
            "name": oc.name,
            "name_uz": oc.name_uz,
            "name_ru": oc.name_ru,
            "name_en": oc.name_en,
            "description": oc.description,
            "example_phrases": oc.example_phrases or [],
            "recommendation": oc.recommendation,
            "color": oc.color or "#6366f1",
            "icon": oc.icon or "solar:chat-round-warning-outline",
            "total_count": total or 0,
            "avg_score": round(avg or 0, 1),
            "success_rate": round(sr or 0, 1),
            "priority": "high" if (total or 0) > 50 and (sr or 0) < 50 else "normal"
        } for oc, total, avg, sr in rows]


# ============================================================================
# Helper Functions
# ============================================================================

async def _get_objection_data(category_id: int, user_id: int) -> Optional[ObjectionData]:
    """Fetch objection data from database"""
    async with get_async_db() as session:
        # Build aggregation query with ORM
        total_count = func.count(func.distinct(ObjectionInstance.id)).label("total_count")
        avg_score = func.avg(ObjectionInstance.handling_score).label("avg_score")
        resolved_count = func.sum(case((ObjectionInstance.was_resolved == True, 1), else_=0))
        instance_count = func.count(ObjectionInstance.id)
        success_rate = (resolved_count * 100.0 / func.nullif(instance_count, 0)).label("success_rate")

        query = (
            select(
                ObjectionCategory,
                total_count,
                avg_score,
                success_rate
            )
            .outerjoin(
                ObjectionInstance,
                (ObjectionInstance.category_id == ObjectionCategory.id) & (ObjectionInstance.user_id == user_id)
            )
            .where(
                ObjectionCategory.id == category_id,
                (ObjectionCategory.user_id == user_id) | (ObjectionCategory.is_system == True)
            )
            .group_by(ObjectionCategory.id)
        )

        result = await session.execute(query)
        row = result.fetchone()

        if not row:
            return None

        oc, total, avg, sr = row

        return ObjectionData(
            id=oc.id,
            name=oc.name,
            name_uz=oc.name_uz,
            name_ru=oc.name_ru,
            name_en=oc.name_en,
            description=oc.description,
            description_uz=oc.description_uz,
            description_ru=oc.description_ru,
            description_en=oc.description_en,
            example_phrases=oc.example_phrases or [],
            recommendation=oc.recommendation,
            recommendation_uz=oc.recommendation_uz,
            recommendation_ru=oc.recommendation_ru,
            recommendation_en=oc.recommendation_en,
            total_count=total,
            avg_score=avg,
            success_rate=sr
        )
