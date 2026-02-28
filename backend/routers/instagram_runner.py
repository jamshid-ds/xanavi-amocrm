"""
Instagram Runner Router - Run Instagram bots via ADB
Continuous loop with 15-minute pause between cycles
+ Instagram user tracking and DM Slide message generation
"""

import uuid
import json
import asyncio
import subprocess
from datetime import datetime
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel

from backend.db import get_async_db
from backend.dependencies import get_current_user
from sqlalchemy import select, update

from backend.db.models import Bot, InstagramSession, InstagramBotUser, BotConversation, BotMessage

router = APIRouter(prefix="/api/instagram", tags=["Instagram Runner"])

# Global state for running bots (per user)
# Key: user_id, Value: runner state dict
running_bots: Dict[int, Dict[str, Any]] = {}


# ============================================
# Pydantic Models
# ============================================

class DeviceInfo(BaseModel):
    serial: str
    status: str
    model: Optional[str] = None


class StartRequest(BaseModel):
    bot_id: str
    device_serial: str


class RunnerStatus(BaseModel):
    is_running: bool
    bot_id: Optional[str] = None
    bot_name: Optional[str] = None
    device_serial: Optional[str] = None
    status: str  # 'stopped', 'starting', 'running', 'paused', 'error'
    messages_sent: int = 0
    started_at: Optional[str] = None
    last_activity: Optional[str] = None
    current_cycle: int = 0
    current_step: Optional[str] = None  # Current operation description
    error: Optional[str] = None


# ============================================
# Helper Functions
# ============================================

def get_adb_devices() -> list[DeviceInfo]:
    """Get list of connected ADB devices"""
    try:
        result = subprocess.run(
            ['adb', 'devices', '-l'],
            capture_output=True,
            text=True,
            timeout=10
        )

        devices = []
        lines = result.stdout.strip().split('\n')[1:]  # Skip header

        for line in lines:
            if line.strip():
                parts = line.split()
                if len(parts) >= 2:
                    serial = parts[0]
                    status = parts[1]

                    # Extract model if available
                    model = None
                    for part in parts[2:]:
                        if part.startswith('model:'):
                            model = part.split(':')[1]
                            break

                    if status == 'device':  # Only connected devices
                        devices.append(DeviceInfo(
                            serial=serial,
                            status=status,
                            model=model
                        ))

        return devices
    except subprocess.TimeoutExpired:
        return []
    except FileNotFoundError:
        # ADB not installed
        return []
    except Exception as e:
        print(f"Error getting ADB devices: {e}")
        return []


async def run_instagram_bot_loop(user_id: int, bot_id: str, device_serial: str, session_id: str):
    """
    Main loop for Instagram bot with 15-minute pause between cycles

    Flow:
    1. Start Instagram, process messages (until 7-day boundary)
    2. Close Instagram (not kill)
    3. Wait 15 minutes
    4. Repeat until stopped
    """
    import sys
    import traceback

    print(f"\n🚀 Instagram bot loop started for user {user_id}, bot {bot_id}")

    # Add path for imports
    import os
    amocrm_path = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    if amocrm_path not in sys.path:
        sys.path.insert(0, amocrm_path)

    try:
        from backend.instagram_bot import InstagramAutomation, BotConfig
        print("✅ Instagram bot module imported successfully")
    except Exception as e:
        print(f"❌ Failed to import instagram_bot: {e}")
        traceback.print_exc()
        running_bots[user_id]['status'] = 'error'
        running_bots[user_id]['error'] = f"Import error: {e}"
        return

    cycle = 0

    while user_id in running_bots and running_bots[user_id].get('should_run', False):
        cycle += 1

        # Update status immediately
        running_bots[user_id]['status'] = 'running'
        running_bots[user_id]['current_cycle'] = cycle
        running_bots[user_id]['last_activity'] = datetime.now().isoformat()
        running_bots[user_id]['current_step'] = 'Starting cycle...'

        # Update DB
        async with get_async_db() as db_session:
            await db_session.execute(
                update(InstagramSession)
                .where(InstagramSession.id == session_id)
                .values(
                    status='running',
                    cycles_completed=cycle,
                    last_activity_at=datetime.now()
                )
            )

        print(f"\n{'='*60}")
        print(f"🔄 CYCLE {cycle} - User {user_id} - Bot {bot_id}")
        print(f"{'='*60}\n")

        try:
            # Create bot config with device serial
            config = BotConfig(
                bot_id=bot_id,
                user_id=user_id,
                device_serial=device_serial
            )

            running_bots[user_id]['current_step'] = 'Connecting to device...'

            # Create and run automation
            automation = InstagramAutomation(config)

            running_bots[user_id]['current_step'] = 'Processing messages...'

            # Run one cycle (process all messages until 7-day boundary)
            success = await automation.run()

            # Update messages sent
            running_bots[user_id]['messages_sent'] += automation.messages_sent

            # Update database
            async with get_async_db() as db_session:
                await db_session.execute(
                    update(InstagramSession)
                    .where(InstagramSession.id == session_id)
                    .values(
                        messages_sent=running_bots[user_id]['messages_sent'],
                        cycles_completed=cycle,
                        last_activity_at=datetime.now(),
                        status='running'
                    )
                )

            # Close Instagram (not kill) - prepare for pause
            automation.close_instagram()

            if not success:
                print(f"⚠️ Cycle {cycle} completed with issues")

        except Exception as e:
            error_msg = str(e)
            print(f"\n❌ Cycle {cycle} error: {error_msg}")
            import traceback
            traceback.print_exc()

            running_bots[user_id]['error'] = error_msg
            running_bots[user_id]['current_step'] = f'Error: {error_msg[:50]}'
            running_bots[user_id]['status'] = 'error'

            # Update error in database
            async with get_async_db() as db_session:
                await db_session.execute(
                    update(InstagramSession)
                    .where(InstagramSession.id == session_id)
                    .values(
                        last_error=error_msg,
                        last_activity_at=datetime.now(),
                        status='error'
                    )
                )

            # Don't continue if there was an error - wait and try again
            print(f"⚠️ Will retry after 1 minute...")
            await asyncio.sleep(60)

        # Check if should continue
        if user_id not in running_bots or not running_bots[user_id].get('should_run', False):
            break

        # Pause for 15 minutes
        running_bots[user_id]['status'] = 'paused'
        running_bots[user_id]['last_activity'] = datetime.now().isoformat()

        # Update database status to paused
        async with get_async_db() as db_session:
            await db_session.execute(
                update(InstagramSession)
                .where(InstagramSession.id == session_id)
                .values(status='paused', last_activity_at=datetime.now())
            )

        print(f"\n⏸️ Pausing for 15 minutes...")
        print(f"   Next cycle at: {datetime.now().strftime('%H:%M')} + 15min")

        # Wait 15 minutes (check every 10 seconds if should stop)
        for i in range(90):  # 90 * 10 seconds = 15 minutes
            if user_id not in running_bots or not running_bots[user_id].get('should_run', False):
                break

            # Update remaining time in status
            remaining = (90 - i - 1) * 10
            minutes = remaining // 60
            seconds = remaining % 60
            running_bots[user_id]['current_step'] = f'Waiting... {minutes}m {seconds}s remaining'

            await asyncio.sleep(10)

            if remaining > 0 and i % 6 == 0:  # Log every minute
                print(f"   ⏳ {minutes}m {seconds}s remaining...")

    # Cleanup - mark as stopped
    print(f"\n🛑 Exiting bot loop for user {user_id}")
    print(f"   Cycles completed: {cycle}")
    print(f"   Messages sent: {running_bots.get(user_id, {}).get('messages_sent', 0)}")

    if user_id in running_bots:
        running_bots[user_id]['status'] = 'stopped'
        running_bots[user_id]['should_run'] = False
        running_bots[user_id]['current_step'] = 'Stopped'

    # Update database
    async with get_async_db() as db_session:
        await db_session.execute(
            update(InstagramSession)
            .where(InstagramSession.id == session_id)
            .values(status='stopped', stopped_at=datetime.now())
        )

    print(f"✅ Bot stopped for user {user_id}")


# ============================================
# Endpoints
# ============================================

@router.get("/devices")
async def list_devices(user: dict = Depends(get_current_user)):
    """List connected ADB devices"""
    devices = get_adb_devices()
    return {
        "devices": [d.model_dump() for d in devices],
        "count": len(devices)
    }


@router.post("/start")
async def start_bot(data: StartRequest, user: dict = Depends(get_current_user)):
    """Start Instagram bot for a specific bot"""
    user_id = user["id"]

    # Check if already running
    if user_id in running_bots and running_bots[user_id].get('should_run', False):
        raise HTTPException(
            status_code=400,
            detail="Bot already running. Stop it first."
        )

    # Verify bot exists and belongs to user
    async with get_async_db() as session:
        result = await session.execute(
            select(Bot).where(Bot.id == data.bot_id, Bot.user_id == user_id)
        )
        bot = result.scalar_one_or_none()

        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

    # Verify device is connected
    devices = get_adb_devices()
    device_serials = [d.serial for d in devices]

    if data.device_serial not in device_serials:
        raise HTTPException(
            status_code=400,
            detail=f"Device {data.device_serial} not connected. Please connect the device and try again."
        )

    # Create session in database
    session_id = str(uuid.uuid4())
    async with get_async_db() as db_session:
        ig_session = InstagramSession(
            id=session_id,
            user_id=user_id,
            bot_id=data.bot_id,
            device_serial=data.device_serial,
            status='running',
            started_at=datetime.now()
        )
        db_session.add(ig_session)

    # Initialize state BEFORE starting task
    running_bots[user_id] = {
        'session_id': session_id,
        'bot_id': data.bot_id,
        'bot_name': bot.name,
        'device_serial': data.device_serial,
        'status': 'running',
        'should_run': True,
        'messages_sent': 0,
        'started_at': datetime.now().isoformat(),
        'last_activity': datetime.now().isoformat(),
        'current_cycle': 0,
        'current_step': 'Initializing...',
        'error': None,
        'task': None
    }

    # Start background task
    task = asyncio.create_task(
        run_instagram_bot_loop(user_id, data.bot_id, data.device_serial, session_id)
    )
    running_bots[user_id]['task'] = task

    # Return immediately so frontend can start polling
    return {
        "status": "started",
        "session_id": session_id,
        "bot_id": data.bot_id,
        "bot_name": bot.name,
        "device_serial": data.device_serial
    }


@router.post("/stop")
async def stop_bot(user: dict = Depends(get_current_user)):
    """Stop running Instagram bot IMMEDIATELY"""
    user_id = user["id"]

    if user_id not in running_bots:
        raise HTTPException(status_code=400, detail="No bot running")

    print(f"\n🛑 STOP requested for user {user_id}")

    # Signal to stop
    running_bots[user_id]['should_run'] = False
    running_bots[user_id]['status'] = 'stopped'
    running_bots[user_id]['current_step'] = 'Stopped by user'

    # Cancel the task immediately
    task = running_bots[user_id].get('task')
    if task and not task.done():
        print(f"   Cancelling task...")
        task.cancel()
        try:
            await asyncio.wait_for(asyncio.shield(task), timeout=2.0)
        except (asyncio.CancelledError, asyncio.TimeoutError):
            pass
        print(f"   Task cancelled")

    # Update database
    session_id = running_bots[user_id].get('session_id')
    if session_id:
        async with get_async_db() as db_session:
            await db_session.execute(
                update(InstagramSession)
                .where(InstagramSession.id == session_id)
                .values(status='stopped', stopped_at=datetime.now())
            )

    print(f"✅ Bot stopped immediately for user {user_id}")

    return {
        "status": "stopped",
        "message": "Bot stopped immediately"
    }


@router.get("/status", response_model=RunnerStatus)
async def get_status(user: dict = Depends(get_current_user)):
    """Get current Instagram bot status"""
    user_id = user["id"]

    if user_id not in running_bots:
        return RunnerStatus(
            is_running=False,
            status='stopped'
        )

    state = running_bots[user_id]

    return RunnerStatus(
        is_running=state.get('should_run', False),
        bot_id=state.get('bot_id'),
        bot_name=state.get('bot_name'),
        device_serial=state.get('device_serial'),
        status=state.get('status', 'stopped'),
        messages_sent=state.get('messages_sent', 0),
        started_at=state.get('started_at'),
        last_activity=state.get('last_activity'),
        current_cycle=state.get('current_cycle', 0),
        current_step=state.get('current_step'),
        error=state.get('error')
    )


@router.get("/sessions")
async def get_sessions(user: dict = Depends(get_current_user), limit: int = 20):
    """Get Instagram session history"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramSession, Bot.name.label("bot_name"))
            .join(Bot, InstagramSession.bot_id == Bot.id)
            .where(InstagramSession.user_id == user_id)
            .order_by(InstagramSession.started_at.desc())
            .limit(limit)
        )

        sessions_list = []
        for row in result.fetchall():
            ig_session, bot_name = row
            sessions_list.append({
                "id": ig_session.id,
                "user_id": ig_session.user_id,
                "bot_id": ig_session.bot_id,
                "device_serial": ig_session.device_serial,
                "status": ig_session.status,
                "messages_sent": ig_session.messages_sent,
                "cycles_completed": ig_session.cycles_completed,
                "started_at": ig_session.started_at.isoformat() if ig_session.started_at else None,
                "stopped_at": ig_session.stopped_at.isoformat() if ig_session.stopped_at else None,
                "last_activity_at": ig_session.last_activity_at.isoformat() if ig_session.last_activity_at else None,
                "last_error": ig_session.last_error,
                "bot_name": bot_name
            })

        return {
            "sessions": sessions_list,
            "count": len(sessions_list)
        }


# ============================================
# Instagram User Tracking & DM Slide
# ============================================

class TrackUserRequest(BaseModel):
    bot_id: str
    instagram_username: str
    last_message_from: Optional[str] = None  # 'user' or 'bot'
    conversation_id: Optional[str] = None


class SlideSentRequest(BaseModel):
    bot_id: str
    instagram_username: str
    slide_type: str  # 'bought' or 'inquired'
    slide_message: Optional[str] = None  # The actual message sent (for conversation seeding)


class SlideMessageRequest(BaseModel):
    messages: List[Dict[str, Any]]  # [{text: str, is_from_me: bool}]
    username: str


class CheckSlideRequest(BaseModel):
    bot_id: str
    instagram_username: str


@router.post("/users/track")
async def track_instagram_user(data: TrackUserRequest, user: dict = Depends(get_current_user)):
    """Track or update an Instagram user for a bot"""
    user_id = user["id"]
    now = datetime.now()

    async with get_async_db() as session:
        # Check if user exists
        result = await session.execute(
            select(InstagramBotUser).where(
                InstagramBotUser.user_id == user_id,
                InstagramBotUser.bot_id == data.bot_id,
                InstagramBotUser.instagram_username == data.instagram_username
            )
        )
        existing = result.scalar_one_or_none()

        if existing:
            # Update existing
            existing.last_message_at = now
            if data.last_message_from:
                existing.last_message_from = data.last_message_from
            if data.conversation_id:
                existing.conversation_id = data.conversation_id
            existing.message_count = (existing.message_count or 0) + 1
            existing.updated_at = now
        else:
            # Create new
            ig_user = InstagramBotUser(
                user_id=user_id,
                bot_id=data.bot_id,
                instagram_username=data.instagram_username,
                conversation_id=data.conversation_id,
                last_message_at=now,
                last_message_from=data.last_message_from,
                message_count=1,
                first_seen_at=now,
                created_at=now,
                updated_at=now
            )
            session.add(ig_user)

    return {"status": "ok", "username": data.instagram_username}


@router.get("/users")
async def get_instagram_users(
    bot_id: str = Query(...),
    user: dict = Depends(get_current_user)
):
    """Get all tracked Instagram users for a bot"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramBotUser)
            .where(InstagramBotUser.user_id == user_id, InstagramBotUser.bot_id == bot_id)
            .order_by(InstagramBotUser.last_message_at.desc())
        )

        users_list = result.scalars().all()
        return {
            "users": [{
                "id": u.id,
                "user_id": u.user_id,
                "bot_id": u.bot_id,
                "instagram_username": u.instagram_username,
                "conversation_id": u.conversation_id,
                "last_message_at": u.last_message_at.isoformat() if u.last_message_at else None,
                "last_message_from": u.last_message_from,
                "message_count": u.message_count,
                "first_seen_at": u.first_seen_at.isoformat() if u.first_seen_at else None,
                "slide_sent_at": u.slide_sent_at.isoformat() if u.slide_sent_at else None,
                "slide_type": u.slide_type
            } for u in users_list],
            "count": len(users_list)
        }


@router.post("/users/check-slide")
async def check_slide_sent(data: CheckSlideRequest, user: dict = Depends(get_current_user)):
    """Check if a DM slide was already sent to this user"""
    user_id = user["id"]

    async with get_async_db() as session:
        result = await session.execute(
            select(InstagramBotUser.slide_sent_at, InstagramBotUser.slide_type)
            .where(
                InstagramBotUser.user_id == user_id,
                InstagramBotUser.bot_id == data.bot_id,
                InstagramBotUser.instagram_username == data.instagram_username
            )
        )
        row = result.fetchone()

        if row and row[0]:
            return {
                "sent": True,
                "sent_at": row[0].isoformat() if row[0] else None,
                "slide_type": row[1]
            }
        return {"sent": False}


@router.post("/users/slide-sent")
async def mark_slide_sent(data: SlideSentRequest, user: dict = Depends(get_current_user)):
    """Mark that a DM slide was sent to this user.
    If slide_message is provided, also creates a conversation so that
    realtime mode can continue the chat with full context."""
    user_id = user["id"]
    now = datetime.now()
    conversation_id = None

    async with get_async_db() as session:
        # If slide message provided, seed a conversation for context continuity
        if data.slide_message:
            conversation_id = str(uuid.uuid4())

            # Create conversation
            conversation = BotConversation(
                id=conversation_id,
                bot_id=data.bot_id,
                user_id=user_id,
                created_at=now,
                updated_at=now
            )
            session.add(conversation)

            # Save slide message as assistant message (bot sent it)
            message = BotMessage(
                conversation_id=conversation_id,
                role='assistant',
                content=data.slide_message,
                created_at=now
            )
            session.add(message)

        # Check if user exists
        result = await session.execute(
            select(InstagramBotUser).where(
                InstagramBotUser.user_id == user_id,
                InstagramBotUser.bot_id == data.bot_id,
                InstagramBotUser.instagram_username == data.instagram_username
            )
        )
        existing = result.scalar_one_or_none()

        if existing:
            # Update existing
            existing.slide_sent_at = now
            existing.slide_type = data.slide_type
            if conversation_id:
                existing.conversation_id = conversation_id
            existing.updated_at = now
        else:
            # Create new
            ig_user = InstagramBotUser(
                user_id=user_id,
                bot_id=data.bot_id,
                instagram_username=data.instagram_username,
                slide_sent_at=now,
                slide_type=data.slide_type,
                conversation_id=conversation_id,
                first_seen_at=now,
                created_at=now,
                updated_at=now
            )
            session.add(ig_user)

    return {
        "status": "ok",
        "username": data.instagram_username,
        "slide_type": data.slide_type,
        "conversation_id": conversation_id,
    }


@router.post("/slide/generate-message")
async def generate_slide_message(data: SlideMessageRequest, user: dict = Depends(get_current_user)):
    """
    Analyze chat history and generate a personalized DM slide message.
    AI determines if user bought or just inquired, then generates appropriate message.
    """
    try:
        from backend.services.llm_service import LLMService
    except ImportError:
        raise HTTPException(status_code=500, detail="LLM service not available")

    # Format messages for AI
    formatted = []
    for msg in data.messages:
        sender = "Bot" if msg.get("is_from_me") else "User"
        formatted.append(f"{sender}: {msg.get('text', '')}")

    chat_history = "\n".join(formatted)

    prompt = f"""Ты — аналитик переписок Instagram для бренда SOFT (интимные лубриканты, смазки, гели).

Имя клиента в Instagram: {data.username}

История переписки (Bot = наш менеджер/бот, User = клиент):
{chat_history}

ЗАДАЧА: Определи категорию клиента, ЯЗЫК переписки, и сгенерируй ТОЧНОЕ сообщение по шаблону НА ЯЗЫКЕ КЛИЕНТА.

АНАЛИЗ — определи:
1. language: определи основной язык User-а в переписке. "ru" = русский, "uz" = узбекский, "en" = английский. Если смесь — выбери тот, на котором User писал БОЛЬШЕ.
2. slide_type: "bought" если клиент ОФОРМИЛ заказ (отправил адрес/оплату/получил товар/подтвердил заказ). "inquired" если клиент только СПРАШИВАЛ (интересовался ценой/наличием, но заказ не оформил).
3. customer_name: реальное имя клиента если он представился в переписке (НЕ Instagram username). Если не представился — null.
4. product_name: конкретный товар если можно определить из переписки. Если неясно — null.

ШАБЛОНЫ — используй ТОЧНО, без отклонений. Выбери шаблон на ЯЗЫКЕ КЛИЕНТА:

=== РУССКИЙ (language = "ru") ===

Если slide_type = "bought":
Здравствуйте [ИМЯ]. Вы покупали у нас [ТОВАР]. Видим, что с даты последней покупки уже прошло достаточно времени, так что пора обновить запасы 😊 А так как вы уже были нашим клиентом, предлагаем вам личную скидку 25% на покупку от 100к сум. Хотите оформить заказ?

Если slide_type = "inquired":
Здравствуйте [ИМЯ]. Видим, что вас интересовала наша продукция, но заказ так и не удалось оформить. Мы бы очень хотели, чтобы у вас была возможность попробовать нашу продукцию 😊 поэтому предлагаем вам личную скидку 25% на покупку от 100к сум. Хотите оформить заказ?

=== УЗБЕКСКИЙ (language = "uz") ===

Если slide_type = "bought":
Assalomu alaykum [ИМЯ]. Siz bizdan [ТОВАР] sotib olgan edingiz. Oxirgi xaridingizdan beri ancha vaqt o'tganini ko'ryapmiz, zaxiralarni yangilash vaqti keldi 😊 Siz bizning doimiy mijozimiz bo'lganingiz uchun 100 ming so'mdan boshlab xaridga shaxsiy 25% chegirma taklif qilamiz. Buyurtma bermoqchimisiz?

Если slide_type = "inquired":
Assalomu alaykum [ИМЯ]. Sizni mahsulotlarimiz qiziqtirganini ko'rdik, lekin buyurtma rasmiylashtirilmadi. Biz sizga mahsulotlarimizni sinab ko'rish imkoniyatini bermoqchimiz 😊 shuning uchun 100 ming so'mdan boshlab xaridga shaxsiy 25% chegirma taklif qilamiz. Buyurtma bermoqchimisiz?

=== АНГЛИЙСКИЙ (language = "en") ===

Если slide_type = "bought":
Hello [ИМЯ]. You previously purchased [ТОВАР] from us. We noticed it's been a while since your last order, so it might be time to restock 😊 As a returning customer, we'd like to offer you a personal 25% discount on orders from 100k sum. Would you like to place an order?

Если slide_type = "inquired":
Hello [ИМЯ]. We noticed you were interested in our products but didn't get a chance to place an order. We'd love for you to try our products 😊 so we're offering you a personal 25% discount on orders from 100k sum. Would you like to place an order?

ПРАВИЛА подстановки:
- [ИМЯ] → реальное имя если известно. Если нет — убери приветствие с именем и начни с "Здравствуйте! Вы..." / "Assalomu alaykum! Siz..." / "Hello! You..."
- [ТОВАР] → конкретное название если известно, иначе "нашу продукцию" / "mahsulotlarimizni" / "our products"
- НЕ добавляй лишний текст, НЕ меняй формулировки, НЕ добавляй свои идеи
- Скидка ВСЕГДА 25% на покупку от 100к сум — это фиксировано
- КРИТИЧНО: сообщение ДОЛЖНО быть на языке клиента!

Ответь ТОЛЬКО JSON (без markdown):
{{"slide_type": "bought" или "inquired", "language": "ru" или "uz" или "en", "message": "готовый текст сообщения НА ЯЗЫКЕ КЛИЕНТА", "customer_name": "имя или null", "product_name": "товар или null"}}"""

    try:
        llm = LLMService(provider="gemini", model="gemini-2.5-flash", datacenter=user.get("datacenter"))
        result = await llm.chat([
            {"role": "user", "content": prompt}
        ])

        if result.get("type") == "text":
            content = result["content"].strip()
            # Clean markdown code blocks if present
            if content.startswith("```"):
                content = content.split("\n", 1)[1] if "\n" in content else content[3:]
            if content.endswith("```"):
                content = content[:-3]
            content = content.strip()
            if content.startswith("json"):
                content = content[4:].strip()

            try:
                parsed = json.loads(content)
                return {
                    "message": parsed.get("message", ""),
                    "slide_type": parsed.get("slide_type", "inquired"),
                    "language": parsed.get("language", "ru"),
                    "customer_name": parsed.get("customer_name"),
                    "product_name": parsed.get("product_name")
                }
            except json.JSONDecodeError:
                # AI didn't return valid JSON — skip this user, don't send raw AI text to customer
                print(f"[Slide] AI returned invalid JSON, skipping. Raw: {content[:200]}")
                return {
                    "message": "",
                    "slide_type": "inquired",
                    "customer_name": None,
                    "product_name": None
                }
        else:
            raise HTTPException(status_code=500, detail=f"LLM error: {result.get('content', 'Unknown')}")

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate message: {str(e)}")


@router.post("/adb/kill-server")
async def kill_adb_server(user: dict = Depends(get_current_user)):
    """
    Kill ADB server to release USB device.
    Called automatically by frontend when device is busy.
    """
    try:
        result = subprocess.run(
            ["adb", "kill-server"],
            capture_output=True, text=True, timeout=10
        )
        return {
            "status": "ok",
            "stdout": result.stdout.strip(),
            "stderr": result.stderr.strip(),
            "returncode": result.returncode
        }
    except FileNotFoundError:
        return {"status": "ok", "message": "adb not found on server (using WebUSB only)"}
    except subprocess.TimeoutExpired:
        return {"status": "error", "message": "adb kill-server timed out"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to kill ADB server: {str(e)}")
