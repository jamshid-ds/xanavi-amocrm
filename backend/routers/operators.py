#!/usr/bin/env python3
"""
Operator Management Routes

- CRUD: Create/Read/Update/Delete operators (for platform managers)
- Auth: Login/Me endpoints (for Android app)
- Recordings: Upload/Check endpoints (for Android app)

Uses async SQLAlchemy ORM with cloud PostgreSQL (same pattern as bots.py).
"""

import os
import re
import time
import jwt
from datetime import datetime, timedelta
from typing import Optional, List, Dict

from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Form, Header, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, update, delete, func

from backend.db import get_async_db
from backend.db.models import Operator, MobileRecording
from backend.dependencies import get_current_user
from backend.auth import JWT_SECRET_KEY, JWT_ALGORITHM

router = APIRouter(prefix="/api/operators", tags=["Operators"])

# Upload directory
RECORDINGS_UPLOAD_DIR = "uploads/recordings"
os.makedirs(RECORDINGS_UPLOAD_DIR, exist_ok=True)

# Max file size: 100MB
MAX_FILE_SIZE = 100 * 1024 * 1024

# Allowed audio extensions
ALLOWED_EXTENSIONS = {'.mp3', '.wav', '.m4a', '.aac', '.ogg', '.3gp', '.amr', '.flac'}


# ============================================================================
# Pydantic Schemas
# ============================================================================

class OperatorCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    last_name: Optional[str] = Field(None, max_length=255)
    login: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6)
    email: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    role: Optional[str] = Field('operator', pattern='^(admin|rop|operator)$')
    team_id: Optional[int] = None


class OperatorUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    last_name: Optional[str] = Field(None, max_length=255)
    login: Optional[str] = Field(None, min_length=3, max_length=100)
    password: Optional[str] = Field(None, min_length=6)
    email: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    role: Optional[str] = Field(None, pattern='^(admin|rop|operator)$')
    is_active: Optional[bool] = None
    team_id: Optional[int] = None


class OperatorResponse(BaseModel):
    id: int
    name: str
    last_name: Optional[str] = None
    login: str
    email: Optional[str] = None
    phone: Optional[str] = None
    role: str = 'operator'
    is_active: bool
    created_at: int
    team_id: Optional[int] = None
    recordings_count: Optional[int] = 0


class UserStatsResponse(BaseModel):
    total: int
    active: int
    managers: int
    blocked: int


class OperatorLoginRequest(BaseModel):
    login: str
    password: str


class OperatorLoginResponse(BaseModel):
    token: str
    operator: dict


class OperatorMeResponse(BaseModel):
    id: int
    name: str
    login: str
    user_id: int


class UploadResponse(BaseModel):
    status: str
    recording_id: int
    original_name: str


class CheckResponse(BaseModel):
    uploaded: List[str]


class ServerRecordingResponse(BaseModel):
    id: int
    original_name: str
    size: int
    status: str
    uploaded_at: str

class RecordingsListResponse(BaseModel):
    recordings: List[ServerRecordingResponse]
    total: int


# ============================================================================
# Helpers
# ============================================================================

def _hash_password(password: str) -> str:
    """Hash password with bcrypt"""
    import bcrypt
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')


def _verify_password(password: str, hashed: str) -> bool:
    """Verify password against bcrypt hash"""
    import bcrypt
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))


def _generate_operator_jwt(operator_id: int, user_id: int, role: str = 'operator') -> str:
    """Generate JWT token for operator (30 days)"""
    payload = {
        'operator_id': operator_id,
        'user_id': user_id,
        'role': role,
        'exp': datetime.utcnow() + timedelta(days=30),
        'iat': datetime.utcnow()
    }
    token = jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)
    if isinstance(token, bytes):
        return token.decode('utf-8')
    return token


def _sanitize_filename(filename: str) -> str:
    """Remove special characters from filename"""
    name = os.path.basename(filename)
    return re.sub(r'[^\w.\-() ]', '_', name)


async def get_current_operator(authorization: Optional[str] = Header(None)) -> Dict:
    """
    Extract operator from JWT token in Authorization header.
    Used by operator-specific endpoints (upload, check, me).
    """
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing authorization header")

    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization format")

    token = authorization.replace("Bearer ", "")

    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])

        if payload.get('role') not in ('operator', 'rop', 'admin'):
            raise HTTPException(status_code=403, detail="Not an operator token")

        operator_id = payload.get('operator_id')
        user_id = payload.get('user_id')

        if not operator_id or not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")

        # Verify operator exists and is active
        async with get_async_db() as session:
            result = await session.execute(
                select(Operator).where(Operator.id == operator_id)
            )
            op = result.scalar_one_or_none()

        if not op:
            raise HTTPException(status_code=401, detail="Operator not found")

        if not op.is_active:
            raise HTTPException(status_code=403, detail="Operator account is disabled")

        return {
            'id': op.id,
            'name': op.name,
            'last_name': op.last_name,
            'login': op.login,
            'user_id': op.user_id,
            'is_active': op.is_active,
            'role': op.role,
            'team_id': op.team_id
        }

    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Authentication error: {str(e)}")


# ============================================================================
# CRUD Endpoints (for platform managers)
# ============================================================================

@router.get("/list", response_model=List[OperatorResponse])
async def list_operators(
    user: dict = Depends(get_current_user),
    role: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
):
    """List all operators for current user with optional filters"""
    async with get_async_db() as session:
        rec_count = (
            select(
                MobileRecording.operator_id,
                func.count(MobileRecording.id).label('cnt')
            )
            .group_by(MobileRecording.operator_id)
            .subquery()
        )

        query = (
            select(
                Operator,
                func.coalesce(rec_count.c.cnt, 0).label('recordings_count')
            )
            .outerjoin(rec_count, Operator.id == rec_count.c.operator_id)
            .where(Operator.user_id == user['id'])
        )

        if role and role in ('admin', 'rop', 'operator'):
            query = query.where(Operator.role == role)
        if status == 'active':
            query = query.where(Operator.is_active == True)
        elif status == 'blocked':
            query = query.where(Operator.is_active == False)
        if search:
            search_pattern = f"%{search}%"
            query = query.where(
                Operator.name.ilike(search_pattern) |
                Operator.login.ilike(search_pattern) |
                Operator.email.ilike(search_pattern) |
                Operator.phone.ilike(search_pattern)
            )

        query = query.order_by(Operator.created_at.desc())
        result = await session.execute(query)

        operators = []
        for row in result.all():
            op = row[0]
            count = row[1]
            operators.append(OperatorResponse(
                id=op.id,
                name=op.name,
                last_name=op.last_name,
                login=op.login,
                email=op.email,
                phone=op.phone,
                role=getattr(op, 'role', 'operator') or 'operator',
                is_active=op.is_active,
                created_at=op.created_at,
                team_id=op.team_id,
                recordings_count=count
            ))

    return operators


@router.get("/stats", response_model=UserStatsResponse)
async def get_operator_stats(user: dict = Depends(get_current_user)):
    """Get user management statistics"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Operator).where(Operator.user_id == user['id'])
        )
        ops = result.scalars().all()

        total = len(ops)
        active = sum(1 for o in ops if o.is_active)
        managers = sum(1 for o in ops if getattr(o, 'role', 'operator') in ('admin', 'rop'))
        blocked = total - active

    return UserStatsResponse(total=total, active=active, managers=managers, blocked=blocked)


@router.post("", response_model=OperatorResponse, status_code=201)
async def create_operator(data: OperatorCreate, user: dict = Depends(get_current_user)):
    """Create new operator"""
    async with get_async_db() as session:
        # Check if login already exists (global unique)
        result = await session.execute(
            select(Operator).where(Operator.login == data.login)
        )
        if result.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Login already exists")

        hashed_password = _hash_password(data.password)
        created_at = int(datetime.now().timestamp())

        operator = Operator(
            user_id=user['id'],
            name=data.name,
            last_name=data.last_name,
            login=data.login,
            password=hashed_password,
            email=data.email,
            phone=data.phone,
            role=data.role or 'operator',
            team_id=data.team_id,
            is_active=True,
            created_at=created_at
        )
        session.add(operator)
        await session.flush()

        operator_id = operator.id

    print(f"✅ Operator created: {data.name} (login: {data.login}, role: {data.role}, id: {operator_id})")

    return OperatorResponse(
        id=operator_id,
        name=data.name,
        last_name=data.last_name,
        login=data.login,
        email=data.email,
        phone=data.phone,
        role=data.role or 'operator',
        is_active=True,
        created_at=created_at,
        team_id=data.team_id,
        recordings_count=0
    )


@router.patch("/{operator_id}", response_model=OperatorResponse)
async def update_operator(operator_id: int, data: OperatorUpdate, user: dict = Depends(get_current_user)):
    """Update operator"""
    async with get_async_db() as session:
        # Verify operator belongs to user
        result = await session.execute(
            select(Operator).where(Operator.id == operator_id, Operator.user_id == user['id'])
        )
        op = result.scalar_one_or_none()
        if not op:
            raise HTTPException(status_code=404, detail="Operator not found")

        # Apply updates
        if data.name is not None:
            op.name = data.name
        if data.last_name is not None:
            op.last_name = data.last_name
        if data.login is not None:
            dup = await session.execute(
                select(Operator).where(Operator.login == data.login, Operator.id != operator_id)
            )
            if dup.scalar_one_or_none():
                raise HTTPException(status_code=400, detail="Login already exists")
            op.login = data.login
        if data.password is not None:
            op.password = _hash_password(data.password)
        if data.email is not None:
            op.email = data.email
        if data.phone is not None:
            op.phone = data.phone
        if data.role is not None:
            op.role = data.role
        if data.is_active is not None:
            op.is_active = data.is_active
        if data.team_id is not None:
            op.team_id = data.team_id

        await session.flush()

        rec_result = await session.execute(
            select(func.count(MobileRecording.id)).where(MobileRecording.operator_id == operator_id)
        )
        rec_count = rec_result.scalar() or 0

    return OperatorResponse(
        id=op.id,
        name=op.name,
        last_name=op.last_name,
        login=op.login,
        email=op.email,
        phone=op.phone,
        role=getattr(op, 'role', 'operator') or 'operator',
        is_active=op.is_active,
        created_at=op.created_at,
        team_id=op.team_id,
        recordings_count=rec_count
    )


@router.delete("/{operator_id}")
async def delete_operator(operator_id: int, user: dict = Depends(get_current_user)):
    """Delete operator"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Operator).where(Operator.id == operator_id, Operator.user_id == user['id'])
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Operator not found")

        await session.execute(
            delete(Operator).where(Operator.id == operator_id)
        )

    return {"status": "deleted"}


@router.patch("/{operator_id}/toggle-status")
async def toggle_operator_status(operator_id: int, user: dict = Depends(get_current_user)):
    """Toggle operator active/blocked status"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Operator).where(Operator.id == operator_id, Operator.user_id == user['id'])
        )
        op = result.scalar_one_or_none()
        if not op:
            raise HTTPException(status_code=404, detail="Operator not found")

        op.is_active = not op.is_active
        await session.flush()
        new_status = op.is_active

    return {"id": operator_id, "is_active": new_status}


# ============================================================================
# Auth Endpoints (for Android app)
# ============================================================================

@router.post("/auth/login", response_model=OperatorLoginResponse)
async def operator_login(data: OperatorLoginRequest):
    """Operator login from Android app"""
    async with get_async_db() as session:
        result = await session.execute(
            select(Operator).where(Operator.login == data.login)
        )
        op = result.scalar_one_or_none()

    if not op:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not op.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")

    if not _verify_password(data.password, op.password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = _generate_operator_jwt(op.id, op.user_id, role=op.role)

    print(f"✅ Operator logged in: {op.name} (login: {op.login}, id: {op.id}, role: {op.role})")

    return OperatorLoginResponse(
        token=token,
        operator={
            'id': op.id,
            'name': op.name,
            'last_name': op.last_name,
            'login': op.login,
            'user_id': op.user_id,
            'role': op.role,
            'team_id': op.team_id
        }
    )


@router.get("/auth/me", response_model=OperatorMeResponse)
async def operator_me(operator: dict = Depends(get_current_operator)):
    """Get current operator info"""
    return OperatorMeResponse(
        id=operator['id'],
        name=operator['name'],
        login=operator['login'],
        user_id=operator['user_id']
    )


# ============================================================================
# Recording Endpoints (for Android app)
# ============================================================================

@router.post("/recordings/upload", response_model=UploadResponse)
async def upload_recording(
    recording: UploadFile = File(...),
    devicePath: str = Form(""),
    operator: dict = Depends(get_current_operator)
):
    """
    Upload audio recording from Android app.
    File is saved and queued for processing by MobileCallUpdater.
    """
    # Validate file extension
    filename = recording.filename or "unknown.mp3"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext}")

    # Read file content
    content = await recording.read()

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large (max 100MB)")

    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Empty file")

    # Check for duplicate
    safe_name = _sanitize_filename(filename)
    async with get_async_db() as session:
        result = await session.execute(
            select(MobileRecording).where(
                MobileRecording.original_name == safe_name,
                MobileRecording.operator_id == operator['id']
            )
        )
        if result.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Recording already uploaded")

    # Save file
    user_dir = os.path.join(RECORDINGS_UPLOAD_DIR, str(operator['user_id']), str(operator['id']))
    os.makedirs(user_dir, exist_ok=True)

    unique_name = f"{int(time.time())}-{safe_name}"
    file_path = os.path.join(user_dir, unique_name)

    with open(file_path, 'wb') as f:
        f.write(content)

    # Insert into mobile_recordings with status='pending'
    uploaded_at = int(datetime.now().timestamp())
    async with get_async_db() as session:
        try:
            rec = MobileRecording(
                operator_id=operator['id'],
                user_id=operator['user_id'],
                original_name=safe_name,
                file_path=file_path,
                file_size=len(content),
                device_path=devicePath,
                status='pending',
                uploaded_at=uploaded_at
            )
            session.add(rec)
            await session.flush()
            recording_id = rec.id
        except Exception as e:
            # Clean up file on DB error
            try:
                os.unlink(file_path)
            except:
                pass
            raise HTTPException(status_code=500, detail=f"Failed to save recording: {str(e)}")

    print(f"📱 Recording uploaded: {safe_name} (operator: {operator['name']}, id: {recording_id})")

    return UploadResponse(
        status="uploaded",
        recording_id=recording_id,
        original_name=safe_name
    )


@router.get("/recordings/check", response_model=CheckResponse)
async def check_uploaded(
    names: str = Query(""),
    operator: dict = Depends(get_current_operator)
):
    """Check which files are already uploaded by this operator"""
    if not names:
        return CheckResponse(uploaded=[])

    name_list = [n.strip() for n in names.split(",") if n.strip()]
    if not name_list:
        return CheckResponse(uploaded=[])

    async with get_async_db() as session:
        result = await session.execute(
            select(MobileRecording.original_name).where(
                MobileRecording.operator_id == operator['id'],
                MobileRecording.original_name.in_(name_list)
            )
        )
        uploaded = [row[0] for row in result.all()]

    return CheckResponse(uploaded=uploaded)


@router.get("/recordings", response_model=RecordingsListResponse)
async def list_recordings(
    operator: dict = Depends(get_current_operator)
):
    """List all recordings uploaded by this operator"""
    async with get_async_db() as session:
        result = await session.execute(
            select(MobileRecording).where(
                MobileRecording.operator_id == operator['id']
            ).order_by(MobileRecording.uploaded_at.desc())
        )
        rows = result.scalars().all()

    recordings = [
        ServerRecordingResponse(
            id=r.id,
            original_name=r.original_name,
            size=r.file_size,
            status=r.status,
            uploaded_at=datetime.fromtimestamp(r.uploaded_at).strftime("%Y-%m-%d %H:%M:%S")
        )
        for r in rows
    ]
    return RecordingsListResponse(recordings=recordings, total=len(recordings))


@router.get("/recordings/status")
async def recordings_processing_status(
    user: dict = Depends(get_current_user)
):
    """Get live processing status of mobile recordings"""
    async with get_async_db() as session:
        # Count by status
        result = await session.execute(
            select(
                MobileRecording.status,
                func.count(MobileRecording.id)
            )
            .where(MobileRecording.user_id == user['id'])
            .group_by(MobileRecording.status)
        )
        counts = {row[0]: row[1] for row in result.all()}

        # Get currently processing recording
        current = None
        proc_result = await session.execute(
            select(MobileRecording)
            .where(
                MobileRecording.user_id == user['id'],
                MobileRecording.status == 'processing'
            )
            .limit(1)
        )
        proc_rec = proc_result.scalar_one_or_none()
        if proc_rec:
            current = {
                "id": proc_rec.id,
                "name": proc_rec.original_name,
                "status": "processing"
            }

        # Get recently completed (last 5, within last 5 min)
        recent_result = await session.execute(
            select(MobileRecording)
            .where(
                MobileRecording.user_id == user['id'],
                MobileRecording.status.in_(['completed', 'failed']),
                MobileRecording.processed_at.isnot(None),
                MobileRecording.processed_at > int(datetime.now().timestamp()) - 300
            )
            .order_by(MobileRecording.processed_at.desc())
            .limit(5)
        )
        recent = [
            {"id": r.id, "name": r.original_name, "status": r.status}
            for r in recent_result.scalars().all()
        ]

    pending = counts.get('pending', 0)
    processing = counts.get('processing', 0)
    completed = counts.get('completed', 0)
    failed = counts.get('failed', 0)

    # Determine overall status
    if processing > 0:
        status = "processing"
    elif pending > 0:
        status = "pending"
    elif recent:
        status = "done"
    else:
        status = "idle"

    return {
        "status": status,
        "pending": pending,
        "processing": processing,
        "completed": completed,
        "failed": failed,
        "total": pending + processing + completed + failed,
        "current": current,
        "recent": recent
    }


@router.post("/recordings/retry-failed")
async def retry_failed_recordings(
    reprocess: bool = Query(False, description="Also reset completed recordings for reprocessing"),
    user: dict = Depends(get_current_user)
):
    """Reset failed/processing recordings back to pending for retry"""
    statuses = ['failed', 'processing']
    if reprocess:
        statuses.append('completed')
    async with get_async_db() as session:
        result = await session.execute(
            update(MobileRecording)
            .where(
                MobileRecording.user_id == user['id'],
                MobileRecording.status.in_(statuses)
            )
            .values(status='pending', error_message=None, processed_at=None)
        )
    return {"reset": result.rowcount}
