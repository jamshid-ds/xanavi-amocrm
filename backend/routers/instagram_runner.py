"""
Instagram Runner Router - Run Instagram bots via ADB
Continuous loop with 15-minute pause between cycles
"""

import uuid
import asyncio
import subprocess
from datetime import datetime
from typing import Optional, Dict, Any
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from backend.database import get_db
from backend.dependencies import get_current_user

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
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE instagram_sessions
                SET status = 'running', cycles_completed = ?, last_activity_at = ?
                WHERE id = ?
            """, (cycle, datetime.now().isoformat(), session_id))
            conn.commit()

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
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    UPDATE instagram_sessions
                    SET messages_sent = ?, cycles_completed = ?, last_activity_at = ?, status = 'running'
                    WHERE id = ?
                """, (
                    running_bots[user_id]['messages_sent'],
                    cycle,
                    datetime.now().isoformat(),
                    session_id
                ))
                conn.commit()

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
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    UPDATE instagram_sessions
                    SET last_error = ?, last_activity_at = ?, status = 'error'
                    WHERE id = ?
                """, (error_msg, datetime.now().isoformat(), session_id))
                conn.commit()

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
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE instagram_sessions SET status = 'paused', last_activity_at = ? WHERE id = ?
            """, (datetime.now().isoformat(), session_id))
            conn.commit()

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
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE instagram_sessions
            SET status = 'stopped', stopped_at = ?
            WHERE id = ?
        """, (datetime.now().isoformat(), session_id))
        conn.commit()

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
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, name FROM bots WHERE id = ? AND user_id = ?",
            (data.bot_id, user_id)
        )
        bot = cursor.fetchone()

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
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO instagram_sessions
            (id, user_id, bot_id, device_serial, status, started_at)
            VALUES (?, ?, ?, ?, 'running', ?)
        """, (session_id, user_id, data.bot_id, data.device_serial, datetime.now().isoformat()))
        conn.commit()

    # Initialize state BEFORE starting task
    running_bots[user_id] = {
        'session_id': session_id,
        'bot_id': data.bot_id,
        'bot_name': bot['name'],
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
        "bot_name": bot['name'],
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
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE instagram_sessions
                SET status = 'stopped', stopped_at = ?
                WHERE id = ?
            """, (datetime.now().isoformat(), session_id))
            conn.commit()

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

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT s.*, b.name as bot_name
            FROM instagram_sessions s
            JOIN bots b ON s.bot_id = b.id
            WHERE s.user_id = ?
            ORDER BY s.started_at DESC
            LIMIT ?
        """, (user_id, limit))

        sessions = cursor.fetchall()
        return {
            "sessions": [dict(s) for s in sessions],
            "count": len(sessions)
        }
