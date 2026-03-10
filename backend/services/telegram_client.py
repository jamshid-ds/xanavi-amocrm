#!/usr/bin/env python3
"""
Telegram Client Service - User Account Automation via Pyrogram

Allows automating a Telegram USER account (not bot) to:
- Receive messages (text and voice)
- Transcribe voice messages using Azure Speech
- Send AI-generated responses
- Show typing indicator
"""

import os
import asyncio
import tempfile
import time
from typing import Optional, Callable, Dict, Any
from datetime import datetime
from pathlib import Path

from pyrogram import Client, enums, filters
from pyrogram.types import Message
from pyrogram.enums import ChatAction
from pyrogram.errors import (
    SessionPasswordNeeded,
    PhoneCodeInvalid,
    PhoneCodeExpired,
    PasswordHashInvalid,
    FloodWait
)

# Azure Speech for voice transcription
try:
    import azure.cognitiveservices.speech as speechsdk
    AZURE_SPEECH_AVAILABLE = True
except ImportError:
    AZURE_SPEECH_AVAILABLE = False
    print("⚠️ Azure Speech SDK not available - voice messages won't be transcribed")

# Session files directory
SESSIONS_DIR = Path(__file__).parent.parent.parent / "telegram_sessions"
SESSIONS_DIR.mkdir(exist_ok=True)

# Temp directory for voice files
VOICE_TEMP_DIR = Path(__file__).parent.parent.parent / "temp_voice"
VOICE_TEMP_DIR.mkdir(exist_ok=True)


class TelegramUserClient:
    """
    Telegram User Account Client for message automation

    Uses Pyrogram MTProto API for direct Telegram access
    """

    def __init__(
        self,
        user_id: int,
        bot_id: str,
        api_id: int,
        api_hash: str,
        on_log: Optional[Callable[[str], None]] = None,
        on_status_change: Optional[Callable[[Dict[str, Any]], None]] = None,
        generate_response: Optional[Callable[[str, str], asyncio.Future]] = None
    ):
        self.user_id = user_id
        self.bot_id = bot_id
        self.api_id = api_id
        self.api_hash = api_hash

        # Callbacks
        self.on_log = on_log or print
        self.on_status_change = on_status_change
        self.generate_response = generate_response

        # Session file path (per user)
        self.session_name = str(SESSIONS_DIR / f"user_{user_id}")

        # Client instance
        self.client: Optional[Client] = None

        # State
        self.state = {
            'is_authorized': False,
            'is_running': False,
            'phone': None,
            'username': None,
            'messages_sent': 0,
            'current_step': '',
            'error': None,
            'started_at': None,
        }

        # For phone verification
        self._phone_code_hash = None
        self._phone = None

        # Stop flag
        self._running = False

        # Auth in progress flag (prevents race condition with check_session)
        self._auth_in_progress = False

    def log(self, message: str):
        """Log message with callback"""
        timestamp = datetime.now().strftime('%H:%M:%S')
        log_msg = f"[{timestamp}] {message}"
        if self.on_log:
            self.on_log(log_msg)

    async def get_bot_keywords(self) -> str:
        """
        Get keywords from all documents associated with this bot.
        Used for improving speech recognition accuracy.
        """
        try:
            from backend.db import get_async_db
            from sqlalchemy import text as sa_text

            async with get_async_db() as session:
                result = await session.execute(
                    sa_text("SELECT keywords FROM documents WHERE bot_id = :bot_id AND processing_status = 'completed' AND keywords IS NOT NULL"),
                    {"bot_id": self.bot_id}
                )
                rows = result.fetchall()

                keywords_list = []
                for row in rows:
                    if row[0]:
                        keywords_list.append(row[0])

                if keywords_list:
                    # Combine and deduplicate keywords
                    all_keywords = ", ".join(keywords_list)
                    unique_keywords = list(set([k.strip() for k in all_keywords.split(",") if k.strip()]))
                    result_str = ", ".join(unique_keywords[:50])  # Limit to 50 keywords
                    self.log(f"🔑 Loaded {len(unique_keywords)} keywords from documents")
                    return result_str

        except Exception as e:
            self.log(f"⚠️ Failed to load keywords: {e}")

        return ""

    def update_state(self, **kwargs):
        """Update state and notify via callback"""
        self.state.update(kwargs)
        if self.on_status_change:
            self.on_status_change(self.state.copy())

    async def check_session(self) -> bool:
        """
        Check if session exists and is authorized.
        First tries session_string file, then regular session file.
        Automatically deletes invalid/expired sessions.
        """
        # IMPORTANT: If auth is in progress, skip session check to prevent race condition
        if self._auth_in_progress:
            print("[DEBUG] check_session: SKIPPING - auth in progress")
            self.log("Auth in progress, skipping session check")
            return False

        # If client is already connected and authorized (2FA completed), return True
        if self.client:
            print(f"[DEBUG] check_session: self.client exists, is_connected={self.client.is_connected}, is_authorized={self.state.get('is_authorized')}")
            if self.client.is_connected:
                if self.state.get('is_authorized'):
                    print("[DEBUG] check_session: client connected AND authorized -> True")
                    return True
                else:
                    self.log("Client connected but not authorized yet")
                    print("[DEBUG] check_session: client connected but NOT authorized -> False")
                    return False
        else:
            print("[DEBUG] check_session: self.client is None")

        session_string_file = f"{self.session_name}.session_string"
        session_file = f"{self.session_name}.session"

        # Try session_string file first (more reliable)
        if os.path.exists(session_string_file):
            try:
                with open(session_string_file, 'r') as f:
                    session_string = f.read().strip()

                if session_string:
                    self.log(f"Loading session from string file...")
                    self.client = Client(
                        self.session_name,
                        api_id=self.api_id,
                        api_hash=self.api_hash,
                        session_string=session_string
                    )
                    await self.client.connect()

                    me = await self.client.get_me()
                    self.state['is_authorized'] = True
                    self.state['username'] = me.username
                    self.state['phone'] = me.phone_number
                    self.log(f"Session valid: @{me.username}")

                    await self.client.disconnect()
                    return True
            except Exception as e:
                error_msg = str(e).upper()
                self.log(f"Session string check failed: {e}")

                # Delete invalid session string file
                if any(err in error_msg for err in ['AUTH_KEY_UNREGISTERED', 'AUTH_KEY_INVALID', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'USER_DEACTIVATED']):
                    try:
                        os.remove(session_string_file)
                        self.log("Invalid session string deleted")
                    except:
                        pass

                if self.client:
                    try:
                        await self.client.disconnect()
                    except:
                        pass
                    self.client = None

        # Fall back to regular session file
        if not os.path.exists(session_file):
            self.log("No session file found")
            return False

        try:
            self.client = Client(
                self.session_name,
                api_id=self.api_id,
                api_hash=self.api_hash
            )
            # Use connect() instead of start() to avoid interactive prompt
            await self.client.connect()

            # Check if authorized by trying to get user info
            me = await self.client.get_me()
            self.state['is_authorized'] = True
            self.state['username'] = me.username
            self.state['phone'] = me.phone_number
            self.log(f"Session valid: @{me.username}")

            await self.client.disconnect()
            return True
        except Exception as e:
            error_msg = str(e).upper()
            self.log(f"Session check failed: {e}")

            # Auto-delete invalid session files
            invalid_session_errors = [
                'AUTH_KEY_UNREGISTERED',
                'AUTH_KEY_INVALID',
                'SESSION_EXPIRED',
                'SESSION_REVOKED',
                'USER_DEACTIVATED'
            ]

            if any(err in error_msg for err in invalid_session_errors):
                self.log("Session invalid, auto-deleting...")
                for f in [session_file, f"{self.session_name}.session-journal", session_string_file]:
                    if os.path.exists(f):
                        try:
                            os.remove(f)
                        except:
                            pass
                self.log("Invalid session deleted, please login again")

            # Disconnect client if connected
            if self.client:
                try:
                    await self.client.disconnect()
                except:
                    pass
                self.client = None

            return False

    async def send_code(self, phone: str) -> Dict[str, Any]:
        """
        Send verification code to phone number
        Creates file-based session and keeps client connected for verification
        """
        # Normalize phone number (ensure it starts with +)
        phone = phone.strip()
        if not phone.startswith('+'):
            phone = '+' + phone

        print(f"[DEBUG] send_code START: phone={phone}, self.client={self.client}")
        self._auth_in_progress = True  # Set flag to prevent race condition
        self.log(f"Sending code to {phone}...")
        self.update_state(current_step='Sending verification code...')
        self._phone = phone

        try:
            # Close existing client if any
            if self.client:
                try:
                    await self.client.disconnect()
                except:
                    pass
                self.client = None

            # Delete any existing session files (they might be corrupt/incomplete)
            for f in [f"{self.session_name}.session", f"{self.session_name}.session-journal"]:
                if os.path.exists(f):
                    try:
                        os.remove(f)
                        self.log(f"Removed old session: {f}")
                    except:
                        pass

            # Create file-based client with realistic device info
            # This helps avoid Telegram flagging the login as suspicious
            print(f"[DEBUG] send_code: Creating Client with session_name={self.session_name}")
            self.client = Client(
                name=self.session_name,
                api_id=self.api_id,
                api_hash=self.api_hash,
                device_model="Samsung Galaxy S23",
                system_version="Android 14",
                app_version="10.6.2",
                lang_code="uz"
            )
            print(f"[DEBUG] send_code: Connecting...")
            await self.client.connect()
            print(f"[DEBUG] send_code: Connected! is_connected={self.client.is_connected}")

            sent_code = await self.client.send_code(phone)
            self._phone_code_hash = sent_code.phone_code_hash

            # If code sent to APP, try resend to get SMS instead
            # (APP codes may not arrive from datacenter IPs)
            if sent_code.type == enums.SentCodeType.APP:
                try:
                    print("[DEBUG] send_code: APP type detected, resending for SMS...")
                    resent = await self.client.resend_code(phone, sent_code.phone_code_hash)
                    self._phone_code_hash = resent.phone_code_hash
                    sent_code = resent
                    print(f"[DEBUG] send_code: Resent! New type: {resent.type}")
                except Exception as e:
                    print(f"[DEBUG] send_code: Resend failed (will use APP code): {e}")

            # Log detailed info about the sent code
            # Get actual type name from the enum/object
            if sent_code.type:
                code_type = str(sent_code.type)
                # Also try to get the name attribute if available
                if hasattr(sent_code.type, 'name'):
                    code_type = sent_code.type.name
                elif hasattr(sent_code.type, 'value'):
                    code_type = f"{sent_code.type.__class__.__name__}({sent_code.type.value})"
            else:
                code_type = "Unknown"

            if sent_code.next_type:
                next_type = str(sent_code.next_type)
                if hasattr(sent_code.next_type, 'name'):
                    next_type = sent_code.next_type.name
            else:
                next_type = "None"

            timeout = getattr(sent_code, 'timeout', None)

            self.log(f"✅ Code sent to {phone}")
            self.log(f"   Type: {code_type}")
            self.log(f"   Next type: {next_type}")
            self.log(f"   Timeout: {timeout}s" if timeout else "   Timeout: N/A")
            self.log(f"   Hash: {sent_code.phone_code_hash[:8]}...")

            # Print full object for debugging
            print(f"[DEBUG] send_code FULL RESPONSE:")
            print(f"  - sent_code object: {sent_code}")
            print(f"  - sent_code.type: {sent_code.type}")
            print(f"  - sent_code.type repr: {repr(sent_code.type)}")
            print(f"  - type parsed: {code_type}")
            print(f"  - next_type: {next_type}")
            print(f"  - timeout: {timeout}")
            print(f"  - phone_code_hash: {sent_code.phone_code_hash}")
            print(f"  - is_connected: {self.client.is_connected}")
            self.update_state(current_step='Waiting for code...')

            # IMPORTANT: Keep client connected for verify_code step!
            return {
                'success': True,
                'phone_code_hash': sent_code.phone_code_hash,
                'code_type': code_type,
                'next_type': next_type,
                'timeout': timeout
            }
        except FloodWait as e:
            self._auth_in_progress = False  # Clear flag on error
            self.log(f"Flood wait: {e.value} seconds")
            return {
                'success': False,
                'error': f'Please wait {e.value} seconds before trying again'
            }
        except Exception as e:
            self._auth_in_progress = False  # Clear flag on error
            self.log(f"Failed to send code: {e}")
            print(f"[DEBUG] send_code ERROR: {type(e).__name__}: {e}")
            import traceback
            traceback.print_exc()
            return {
                'success': False,
                'error': str(e)
            }

    async def resend_code(self, phone: str, phone_code_hash: str) -> Dict[str, Any]:
        """
        Resend verification code via next available method (usually SMS)
        Call this if user didn't receive the first code
        """
        self.log(f"Resending code to {phone} via SMS...")

        try:
            if not self.client or not self.client.is_connected:
                return {'success': False, 'error': 'Client not connected. Send code first.'}

            sent_code = await self.client.resend_code(phone, phone_code_hash)
            self._phone_code_hash = sent_code.phone_code_hash

            code_type = sent_code.type.__class__.__name__ if sent_code.type else "Unknown"
            next_type = sent_code.next_type.__class__.__name__ if sent_code.next_type else "None"
            timeout = getattr(sent_code, 'timeout', 'N/A')

            self.log(f"✅ Code resent to {phone}")
            self.log(f"   Type: {code_type}")
            self.log(f"   Next type: {next_type}")

            return {
                'success': True,
                'phone_code_hash': sent_code.phone_code_hash,
                'code_type': code_type,
                'next_type': next_type,
                'timeout': timeout
            }
        except FloodWait as e:
            self.log(f"Flood wait: {e.value} seconds")
            return {'success': False, 'error': f'Please wait {e.value} seconds before trying again'}
        except Exception as e:
            self.log(f"Failed to resend code: {e}")
            return {'success': False, 'error': str(e)}

    async def verify_code(self, phone: str, code: str, phone_code_hash: str) -> Dict[str, Any]:
        """
        Verify the code sent to phone
        Uses connected client from send_code
        """
        print(f"[DEBUG] verify_code START: self.client={self.client}")
        if self.client:
            print(f"[DEBUG] verify_code: is_connected={self.client.is_connected}")
        self.log(f"Verifying code...")
        self.update_state(current_step='Verifying code...')

        try:
            # Check if we have a connected client from send_code
            if not self.client:
                print("[DEBUG] verify_code: ERROR - self.client is None!")
                self.log("No client found - please send code again")
                return {'success': False, 'error': 'Session expired. Please request a new code.'}

            if not self.client.is_connected:
                print("[DEBUG] verify_code: ERROR - client is NOT connected!")
                self.log("Client disconnected - please send code again")
                return {'success': False, 'error': 'Session expired. Please request a new code.'}

            # Sign in with code
            try:
                signed_in = await self.client.sign_in(
                    phone_number=phone,
                    phone_code_hash=phone_code_hash,
                    phone_code=code
                )

                if signed_in:
                    me = await self.client.get_me()
                    self.state['is_authorized'] = True
                    self.state['username'] = me.username
                    self.state['phone'] = me.phone_number
                    self._auth_in_progress = False  # Clear flag on success

                    self.log(f"Authorized as @{me.username}")
                    self.update_state(current_step='Authorized')

                    # Export and save session explicitly
                    await self._save_session_string()

                    return {
                        'success': True,
                        'username': me.username
                    }
            except SessionPasswordNeeded:
                self.log("2FA password required")
                # IMPORTANT: Keep client connected for 2FA verification!
                return {
                    'success': False,
                    'needs_2fa': True
                }

        except PhoneCodeInvalid:
            self.log("Invalid code")
            # Don't clear flag - user can try again with correct code
            return {
                'success': False,
                'error': 'Invalid verification code'
            }
        except PhoneCodeExpired:
            self.log("Code expired")
            self._auth_in_progress = False  # Clear flag - need to resend code
            return {
                'success': False,
                'error': 'Verification code expired. Please request a new one.'
            }
        except Exception as e:
            self.log(f"Verification failed: {e}")
            self._auth_in_progress = False  # Clear flag on error
            return {
                'success': False,
                'error': str(e)
            }

        self._auth_in_progress = False  # Clear flag
        return {'success': False, 'error': 'Unknown error'}

    async def _save_session_string(self):
        """Export session string and save to file for persistence"""
        try:
            if not self.client or not self.client.is_connected:
                self.log("Cannot save session - client not connected")
                return

            # Export session string
            session_string = await self.client.export_session_string()
            self.log(f"Session string exported ({len(session_string)} chars)")

            # Save to a text file (we'll use this to recreate sessions)
            session_file = f"{self.session_name}.session_string"
            with open(session_file, 'w') as f:
                f.write(session_string)
            self.log(f"Session saved to {session_file}")

            # Also disconnect to let Pyrogram save its own session file
            await self.client.disconnect()

        except Exception as e:
            self.log(f"Failed to save session: {e}")

    async def verify_2fa(self, password: str) -> Dict[str, Any]:
        """
        Verify 2FA password - uses connected client from verify_code
        """
        self.log("Verifying 2FA password...")
        self.update_state(current_step='Verifying 2FA...')

        try:
            # Check if we have a connected client
            if not self.client:
                self.log("No client found - need to login again")
                return {'success': False, 'error': 'No active client. Please start login again.'}

            # Check connection status
            if not self.client.is_connected:
                self.log("Client disconnected - need to login again")
                return {'success': False, 'error': 'Client disconnected. Please start login again.'}

            # Verify 2FA password
            self.log("Checking password...")
            await self.client.check_password(password)

            me = await self.client.get_me()
            self.state['is_authorized'] = True
            self.state['username'] = me.username
            self.state['phone'] = me.phone_number
            self._auth_in_progress = False  # Clear flag on success

            self.log(f"2FA verified - logged in as @{me.username}")
            self.update_state(current_step='Authorized')

            # Export and save session explicitly
            await self._save_session_string()

            return {
                'success': True,
                'username': me.username
            }
        except PasswordHashInvalid:
            self.log("Invalid 2FA password")
            return {
                'success': False,
                'error': 'Invalid 2FA password'
            }
        except Exception as e:
            error_msg = str(e)
            self.log(f"2FA verification failed: {error_msg}")

            # If client was terminated, provide clear message
            if 'terminated' in error_msg.lower():
                return {'success': False, 'error': 'Session expired. Please start login again.'}

            return {
                'success': False,
                'error': error_msg
            }

    async def start(self) -> bool:
        """
        Start the message listener
        """
        self.log("Starting Telegram client...")
        self.update_state(is_running=True, started_at=datetime.now().isoformat())

        try:
            # Disconnect existing client before creating new one for listener
            if self.client:
                try:
                    await self.client.disconnect()
                except:
                    pass
                self.client = None

            # Try session_string file first
            session_string_file = f"{self.session_name}.session_string"
            session_string = None

            if os.path.exists(session_string_file):
                with open(session_string_file, 'r') as f:
                    session_string = f.read().strip()
                self.log("Using session string file")

            if session_string:
                self.client = Client(
                    self.session_name,
                    api_id=self.api_id,
                    api_hash=self.api_hash,
                    session_string=session_string
                )
            else:
                self.client = Client(
                    self.session_name,
                    api_id=self.api_id,
                    api_hash=self.api_hash
                )

            # Register message handler
            @self.client.on_message(filters.private & filters.incoming)
            async def handle_message(client: Client, message: Message):
                await self._handle_message(message)

            await self.client.start()
            me = await self.client.get_me()

            self.log(f"Started as @{me.username}")
            self.update_state(username=me.username, current_step='Listening for messages...')

            self._running = True

            # Keep running
            while self._running:
                await asyncio.sleep(1)

            return True
        except Exception as e:
            self.log(f"Start failed: {e}")
            self.update_state(is_running=False, error=str(e))
            return False

    # Brand and model names for speech recognition hints
    SPEECH_HINTS = [
        # Bestune models
        "Bestune", "T77", "T90", "B70",
        "Comfort", "Luxury", "Premium",
        # Other car brands
        "Toyota", "Volkswagen", "FAW",
        # Technical terms
        "turbo", "DCT", "SUV", "sedan", "krossover",
        # Uzbek terms
        "so'm", "ming", "million", "narx", "narxi",
        "kredit", "kafolat", "filial",
        # Common phrases
        "Bestune T77", "Bestune B70", "Bestune T90",
        "T77 Comfort", "T77 Luxury", "T77 Premium",
    ]

    async def _transcribe_voice(self, file_path: str) -> Optional[str]:
        """
        Transcribe voice message using Azure Speech SDK with phrase hints
        """
        if not AZURE_SPEECH_AVAILABLE:
            self.log("Azure Speech SDK not available")
            return None

        speech_key = os.getenv("AZURE_SPEECH_KEY")
        speech_region = os.getenv("AZURE_SPEECH_REGION")

        if not speech_key or not speech_region:
            self.log("Azure Speech credentials not configured")
            return None

        try:
            # Configure Azure Speech
            speech_config = speechsdk.SpeechConfig(
                subscription=speech_key,
                region=speech_region
            )
            # Auto-detect language (supports Russian, Uzbek, English)
            auto_detect_config = speechsdk.languageconfig.AutoDetectSourceLanguageConfig(
                languages=["ru-RU", "uz-UZ", "en-US"]
            )

            # Use the downloaded audio file
            audio_config = speechsdk.audio.AudioConfig(filename=file_path)

            # Create recognizer with auto language detection
            speech_recognizer = speechsdk.SpeechRecognizer(
                speech_config=speech_config,
                auto_detect_source_language_config=auto_detect_config,
                audio_config=audio_config
            )

            # Add phrase hints for better recognition of brand/model names
            phrase_list = speechsdk.PhraseListGrammar.from_recognizer(speech_recognizer)

            # Add static hints
            for hint in self.SPEECH_HINTS:
                phrase_list.addPhrase(hint)

            # Add dynamic keywords from bot's documents
            bot_keywords = await self.get_bot_keywords()
            if bot_keywords:
                for keyword in bot_keywords.split(","):
                    keyword = keyword.strip()
                    if keyword:
                        phrase_list.addPhrase(keyword)

            self.log("🎤 Transcribing voice message...")

            # Recognize speech
            result = speech_recognizer.recognize_once()

            if result.reason == speechsdk.ResultReason.RecognizedSpeech:
                raw_text = result.text
                self.log(f"📝 Raw transcription: {raw_text[:50]}...")

                # Post-process with LLM to fix brand/model names
                corrected_text = await self._correct_transcription(raw_text)
                self.log(f"✅ Corrected: {corrected_text[:50]}...")
                return corrected_text

            elif result.reason == speechsdk.ResultReason.NoMatch:
                self.log("⚠️ Speech not recognized")
                return None
            elif result.reason == speechsdk.ResultReason.Canceled:
                cancellation = result.cancellation_details
                self.log(f"❌ Transcription canceled: {cancellation.reason}")
                return None

        except Exception as e:
            self.log(f"❌ Transcription error: {e}")
            return None

        return None

    async def _correct_transcription(self, text: str) -> str:
        """
        Use Gemini to correct transcription errors, especially brand/model names.
        Uses keywords from bot's documents for better accuracy.
        """
        try:
            from backend.gemini_client import get_gemini_client

            client = get_gemini_client()

            # Get keywords from bot's documents
            bot_keywords = await self.get_bot_keywords()

            # Build dynamic prompt with keywords
            keywords_section = ""
            if bot_keywords:
                keywords_section = f"""
Muhim kalit so'zlar (bu so'zlarga alohida e'tibor ber):
{bot_keywords}
"""

            prompt = f"""Quyidagi ovozli xabar transkripsiyasini to'g'irla.
{keywords_section}
Umumiy qoidalar:
- Brand va model nomlarini to'g'ri yoz
- Narxlarni aniq yoz (so'm, ming, million)
- Texnik terminlarni to'g'ri yoz

Faqat to'g'rilangan matnni qaytar, boshqa hech narsa qo'shma.

Transkripsiya: {text}"""

            response = client.models.generate_content(
                model="gemini-2.0-flash",
                contents=prompt
            )

            # Log LLM correction usage
            try:
                from backend.services.usage_tracker import get_usage_tracker, UsageType, UsageLogEntry
                tracker = get_usage_tracker()
                input_tokens = getattr(response.usage_metadata, 'prompt_token_count', 0)
                output_tokens = getattr(response.usage_metadata, 'candidates_token_count', 0)
                await tracker.log(UsageLogEntry(
                    user_id=self.user_id,
                    bot_id=self.bot_id,
                    usage_type=UsageType.LLM_CORRECTION,
                    model="gemini-2.0-flash",
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    metadata={"original_text": text[:50]}
                ))
            except Exception as e:
                self.log(f"⚠️ Usage tracking error: {e}")

            corrected = response.text.strip()
            return corrected if corrected else text

        except Exception as e:
            self.log(f"⚠️ LLM correction failed: {e}")
            return text

    async def _understand_voice_with_gemini(self, audio_file_path: str, chat_context: str = "") -> Optional[str]:
        """
        Use Gemini 2.5 Pro for native audio understanding.
        This is much better than speech-to-text because it understands:
        - Context and intent
        - Tone and emotion
        - Mixed languages (Uzbek/Russian)
        - Product names and technical terms

        Args:
            audio_file_path: Path to audio file (OGG or WAV)
            chat_context: Previous conversation context

        Returns:
            Understood text with context (what user meant, not just what they said)
        """
        try:
            from google.genai import types
            from backend.gemini_client import get_gemini_client

            client = get_gemini_client()

            # Read audio file
            with open(audio_file_path, 'rb') as f:
                audio_data = f.read()

            # Determine mime type
            if audio_file_path.endswith('.ogg'):
                mime_type = "audio/ogg"
            elif audio_file_path.endswith('.wav'):
                mime_type = "audio/wav"
            else:
                mime_type = "audio/mpeg"

            self.log(f"🎧 Sending audio to Gemini 2.5 Pro ({len(audio_data)} bytes, {mime_type})")

            # Get keywords from bot's documents for context
            bot_keywords = await self.get_bot_keywords()

            # Build context-aware prompt
            context_section = ""
            if chat_context:
                context_section = f"""
=== OLDINGI SUHBAT ===
{chat_context[-1500:]}
"""

            keywords_section = ""
            if bot_keywords:
                keywords_section = f"""
=== MUHIM KALIT SO'ZLAR ===
{bot_keywords}
"""

            system_prompt = f"""You are a voice message transcription assistant.

{context_section}
{keywords_section}

YOUR TASK:
1. Listen to the voice message CAREFULLY
2. Understand what the user is ASKING/SAYING (not just words, but INTENT)
3. If there's previous conversation context, understand accordingly
4. If unclear, make the most logical interpretation

⚠️ CRITICAL LANGUAGE RULE:
- Write transcription in THE SAME LANGUAGE as the speaker
- ANY language: Russian, Uzbek, English, Korean, Spanish, etc.
- PRESERVE the original language! Do NOT translate!

RULES:
- Write ONLY what the user said/asked
- Do NOT add your own response
- If unclear: "[unclear audio]"
- Write prices, product names, brands CORRECTLY

What did the user say in this voice message:"""

            # Create content with audio
            response = client.models.generate_content(
                model="gemini-2.5-pro",
                contents=[
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_bytes(data=audio_data, mime_type=mime_type),
                            types.Part.from_text(text=system_prompt)
                        ]
                    )
                ],
                config=types.GenerateContentConfig(
                    temperature=0.3,
                    max_output_tokens=500
                )
            )

            understood_text = response.text.strip()
            self.log(f"🧠 Gemini understood: {understood_text[:100]}...")

            # Log usage
            try:
                from backend.services.usage_tracker import get_usage_tracker, UsageType, UsageLogEntry
                tracker = get_usage_tracker()
                input_tokens = getattr(response.usage_metadata, 'prompt_token_count', 0)
                output_tokens = getattr(response.usage_metadata, 'candidates_token_count', 0)
                await tracker.log(UsageLogEntry(
                    user_id=self.user_id,
                    bot_id=self.bot_id,
                    usage_type=UsageType.VOICE_UNDERSTANDING,
                    model="gemini-2.5-pro",
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    metadata={"audio_size": len(audio_data)}
                ))
            except Exception as e:
                self.log(f"⚠️ Usage tracking error: {e}")

            return understood_text

        except Exception as e:
            self.log(f"❌ Gemini audio understanding error: {e}")
            import traceback
            traceback.print_exc()
            return None

    async def _get_chat_context(self, telegram_user_id: str) -> str:
        """
        Get recent chat history for context.
        Used to help understand voice messages in context.
        """
        try:
            from backend.db import get_async_db
            from sqlalchemy import text as sa_text
            import json

            # Get memory context
            async with get_async_db() as session:
                result = await session.execute(
                    sa_text("SELECT context FROM bot_memory WHERE bot_id = :bot_id AND session_key = :session_key"),
                    {"bot_id": self.bot_id, "session_key": telegram_user_id}
                )
                row = result.fetchone()

                if row:
                    # PostgreSQL JSONB returns native objects
                    context = row[0] if isinstance(row[0], dict) else json.loads(row[0])
                    # Build context string
                    parts = []

                    if context.get("conversation_summary"):
                        parts.append(f"Xulosa: {context['conversation_summary']}")

                    if context.get("client_name"):
                        parts.append(f"Mijoz ismi: {context['client_name']}")

                    if context.get("client_phone"):
                        parts.append(f"Telefon: {context['client_phone']}")

                    return "\n".join(parts)

        except Exception as e:
            self.log(f"⚠️ Failed to get chat context: {e}")

        return ""

    async def _handle_message(self, message: Message):
        """
        Handle incoming private message (text or voice)
        """
        try:
            # ============================================
            # ANTI-SPAM SAFETY CHECKS
            # ============================================

            # 1. Skip service messages, reactions, and empty messages
            if message.service or message.empty:
                return

            # 2. Skip outgoing messages (messages sent by us)
            if message.outgoing:
                return

            # 3. Skip if no sender
            if not message.from_user:
                return

            sender = message.from_user

            # 4. Skip messages from bots
            if sender.is_bot:
                return

            # 5. Skip messages from self (the logged-in account)
            # Cache get_me() to avoid API calls on every message
            if not hasattr(self, '_my_id'):
                try:
                    me = await self.client.get_me()
                    self._my_id = me.id
                except:
                    self._my_id = None

            if self._my_id and sender.id == self._my_id:
                return

            # 6. Skip reactions and other non-text updates
            if hasattr(message, 'reactions') and message.reactions:
                return

            # 7. Skip edited messages (prevent re-processing)
            if message.edit_date:
                return

            username = sender.username or sender.first_name
            telegram_user_id = str(sender.id)

            # Cast to plain str() — Pyrogram returns Str subclass that Gemini SDK rejects
            text = str(message.text) if message.text else (str(message.caption) if message.caption else "")

            # 8. Skip if no text and no voice
            if not text and not message.voice:
                return

            # 9. Skip very short meaningless messages (like single characters)
            # BUT allow single digits (1-9) as they are valid quantity responses
            if text and len(text.strip()) < 2 and not message.voice:
                if not text.strip().isdigit():  # Allow single digits
                    return

            # ============================================
            # MESSAGE DEDUPLICATION
            # ============================================

            # Track processed message IDs to prevent double-processing
            if not hasattr(self, '_processed_messages'):
                self._processed_messages = set()

            message_key = f"{message.chat.id}_{message.id}"
            if message_key in self._processed_messages:
                self.log(f"⚠️ Duplicate message skipped: {message_key}")
                return
            self._processed_messages.add(message_key)

            # Clean old message IDs (keep only last 1000)
            if len(self._processed_messages) > 1000:
                self._processed_messages = set(list(self._processed_messages)[-500:])

            # ============================================
            # RATE LIMITING (per user)
            # ============================================

            current_time = time.time()
            last_response_key = f"last_response_{telegram_user_id}"
            last_response_time = getattr(self, last_response_key, 0)

            # 5 second cooldown between responses to same user
            if current_time - last_response_time < 5:
                self.log(f"⏱️ Rate limit: skipping message from @{username}")
                return

            # ============================================
            # MAX MESSAGES PER MINUTE LIMIT (per user)
            # ============================================

            if not hasattr(self, '_messages_per_minute'):
                self._messages_per_minute = {}

            minute_key = int(current_time / 60)
            user_minute_key = f"{telegram_user_id}_{minute_key}"

            # Max 5 messages per user per minute
            user_msg_count = self._messages_per_minute.get(user_minute_key, 0)
            if user_msg_count >= 5:
                self.log(f"🚫 Max messages limit: @{username} exceeded 5 msg/min")
                return

            self._messages_per_minute[user_minute_key] = user_msg_count + 1

            # ============================================
            # GLOBAL MAX MESSAGES PER MINUTE (all users)
            # ============================================

            global_minute_key = f"global_{minute_key}"
            global_msg_count = self._messages_per_minute.get(global_minute_key, 0)

            # Max 20 messages per minute total (all users combined)
            if global_msg_count >= 20:
                self.log(f"🚫 GLOBAL limit reached: {global_msg_count} msg/min - stopping")
                return

            self._messages_per_minute[global_minute_key] = global_msg_count + 1

            # Clean old entries
            old_keys = [k for k in self._messages_per_minute.keys() if not k.endswith(f"_{minute_key}")]
            for k in old_keys:
                del self._messages_per_minute[k]

            # Update last response time AFTER all checks pass
            setattr(self, last_response_key, current_time)

            self.log(f"✅ Message accepted from @{username}: {text[:30]}...")

            # Handle voice messages
            if message.voice and not text:
                voice_duration = message.voice.duration
                self.log(f"🎤 Voice message from @{username} ({voice_duration}s)")
                self.update_state(current_step=f'Understanding voice from @{username}...')

                # Download voice file
                voice_file = await message.download(
                    file_name=str(VOICE_TEMP_DIR / f"voice_{telegram_user_id}_{message.id}.ogg")
                )

                if voice_file:
                    try:
                        # Get chat context for better understanding
                        chat_context = await self._get_chat_context(telegram_user_id)

                        # PRIMARY: Try Gemini 2.5 Pro audio understanding (best quality)
                        self.log("🧠 Trying Gemini 2.5 Pro audio understanding...")
                        text = await self._understand_voice_with_gemini(voice_file, chat_context)

                        # FALLBACK: If Gemini fails, try Azure Speech
                        if not text:
                            self.log("⚠️ Gemini failed, trying Azure Speech fallback...")
                            wav_file = voice_file.replace('.ogg', '.wav')
                            try:
                                import subprocess
                                # Use ffmpeg to convert OGG to WAV
                                result = subprocess.run(
                                    ['ffmpeg', '-i', voice_file, '-ar', '16000', '-ac', '1', '-y', wav_file],
                                    capture_output=True,
                                    timeout=30
                                )
                                if result.returncode == 0:
                                    # Transcribe with Azure
                                    text = await self._transcribe_voice(wav_file)

                                    # Log voice transcription usage
                                    if text:
                                        try:
                                            from backend.services.usage_tracker import get_usage_tracker
                                            tracker = get_usage_tracker()
                                            await tracker.log_voice_transcription(
                                                user_id=self.user_id,
                                                bot_id=self.bot_id,
                                                duration_seconds=voice_duration
                                            )
                                        except Exception as e:
                                            self.log(f"⚠️ Usage tracking error: {e}")
                                else:
                                    self.log(f"❌ FFmpeg error: {result.stderr.decode()[:100]}")
                            except FileNotFoundError:
                                self.log("❌ FFmpeg not installed - cannot convert voice")
                            except Exception as e:
                                self.log(f"❌ Voice conversion error: {e}")
                            finally:
                                # Clean up WAV file
                                try:
                                    if 'wav_file' in locals() and os.path.exists(wav_file):
                                        os.remove(wav_file)
                                except:
                                    pass

                    except Exception as e:
                        self.log(f"❌ Voice processing error: {e}")
                    finally:
                        # Clean up OGG file
                        try:
                            if os.path.exists(voice_file):
                                os.remove(voice_file)
                        except:
                            pass

                if not text:
                    # Bilingual message - Russian first (most common), then Uzbek
                    await message.reply("Извините, не удалось распознать голосовое сообщение. Пожалуйста, напишите текстом или попробуйте записать ещё раз.\n\nKechirasiz, ovozli xabarni tushunolmadim. Iltimos, matn yozing yoki qayta aytib ko'ring.")
                    return

            if not text:
                return

            self.log(f"Message from @{username}: {text[:50]}...")
            self.update_state(current_step=f'Processing message from @{username}...')

            # Generate AI response
            if self.generate_response:
                try:
                    response = await self.generate_response(text, username, telegram_user_id)

                    if response:
                        # Cast response to plain str (safety against Pyrogram Str type)
                        response = str(response)

                        # Filter out error messages — don't send errors to users
                        is_error = response.startswith("Xatolik:") or response.startswith("Gemini API xatosi:") or "RESOURCE_EXHAUSTED" in response or "Traceback" in response
                        if is_error:
                            self.log(f"🚫 Filtered error response for @{username}: {response[:80]}...")
                            self.update_state(current_step='Listening for messages...')
                            return

                        # Use send_message with DISABLED parse_mode to send text as-is
                        chat_id = message.chat.id

                        # Check for [SPLIT] marker - send multiple messages with pause
                        if '[SPLIT]' in response:
                            parts = response.split('[SPLIT]')
                            for i, part in enumerate(parts):
                                part = part.strip()
                                if not part:
                                    continue

                                await message.reply_chat_action(ChatAction.TYPING)
                                typing_time = min(max(len(part) / 50, 1.5), 5)
                                await asyncio.sleep(typing_time)

                                await self.client.send_message(chat_id, part, parse_mode=enums.ParseMode.DISABLED)
                                self.log(f"Replied part {i+1} to @{username}: {part[:30]}...")

                                if i < len(parts) - 1:
                                    await asyncio.sleep(2)
                        else:
                            await message.reply_chat_action(ChatAction.TYPING)
                            typing_time = min(max(len(response) / 50, 2), 8)
                            await asyncio.sleep(typing_time)

                            await self.client.send_message(chat_id, response, parse_mode=enums.ParseMode.DISABLED)
                            self.log(f"Replied to @{username}: {response[:50]}...")

                        self.state['messages_sent'] += 1
                        self.update_state(current_step='Listening for messages...')
                    else:
                        self.log(f"⚠️ No response generated for @{username}")

                except Exception as e:
                    self.log(f"Failed to generate response: {e}")
                    import traceback
                    traceback.print_exc()
            else:
                self.log("No response generator configured")

        except Exception as e:
            self.log(f"Message handling error: {e}")
            import traceback
            traceback.print_exc()

    async def stop(self):
        """
        Stop the client
        """
        self.log("Stopping...")
        self._running = False
        self.update_state(is_running=False, current_step='Stopped')

        if self.client:
            try:
                await self.client.stop()
            except:
                pass

    async def disconnect(self):
        """
        Disconnect the client
        """
        if self.client:
            try:
                await self.client.stop()
            except:
                pass

    async def logout(self):
        """
        Logout and delete session
        """
        self.log("Logging out...")
        self._auth_in_progress = False  # Clear auth flag

        try:
            if self.client:
                await self.client.stop()
        except:
            pass
        self.client = None

        # Delete all session files
        session_files = [
            f"{self.session_name}.session",
            f"{self.session_name}.session-journal",
            f"{self.session_name}.session_string"
        ]
        for f in session_files:
            if os.path.exists(f):
                try:
                    os.remove(f)
                    self.log(f"Deleted: {f}")
                except:
                    pass

        self.state = {
            'is_authorized': False,
            'is_running': False,
            'phone': None,
            'username': None,
            'messages_sent': 0,
            'current_step': '',
            'error': None,
            'started_at': None,
        }


# Global instances per user
_telegram_clients: Dict[int, TelegramUserClient] = {}


def get_telegram_client(
    user_id: int,
    bot_id: str,
    api_id: int,
    api_hash: str,
    **kwargs
) -> TelegramUserClient:
    """Get or create Telegram client for user"""
    print(f"[DEBUG] get_telegram_client: user_id={user_id}, _telegram_clients keys={list(_telegram_clients.keys())}")
    if user_id not in _telegram_clients:
        print(f"[DEBUG] get_telegram_client: Creating NEW TelegramUserClient for user_id={user_id}")
        _telegram_clients[user_id] = TelegramUserClient(
            user_id=user_id,
            bot_id=bot_id,
            api_id=api_id,
            api_hash=api_hash,
            **kwargs
        )
    else:
        # Update callbacks if provided (important for bot start)
        print(f"[DEBUG] get_telegram_client: REUSING existing client for user_id={user_id}, client.client={_telegram_clients[user_id].client}")
        client = _telegram_clients[user_id]
        if 'on_log' in kwargs:
            client.on_log = kwargs['on_log']
        if 'on_status_change' in kwargs:
            client.on_status_change = kwargs['on_status_change']
        if 'generate_response' in kwargs:
            client.generate_response = kwargs['generate_response']
        if bot_id:
            client.bot_id = bot_id

    return _telegram_clients[user_id]


def remove_telegram_client(user_id: int):
    """Remove Telegram client instance"""
    if user_id in _telegram_clients:
        del _telegram_clients[user_id]
