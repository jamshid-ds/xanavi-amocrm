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
from typing import Optional, Callable, Dict, Any
from datetime import datetime
from pathlib import Path

from pyrogram import Client, filters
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

    def log(self, message: str):
        """Log message with callback"""
        timestamp = datetime.now().strftime('%H:%M:%S')
        log_msg = f"[{timestamp}] {message}"
        if self.on_log:
            self.on_log(log_msg)

    def get_bot_keywords(self) -> str:
        """
        Get keywords from all documents associated with this bot.
        Used for improving speech recognition accuracy.
        """
        try:
            from backend.database import get_db

            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT keywords FROM documents
                    WHERE bot_id = ? AND processing_status = 'completed' AND keywords IS NOT NULL
                """, (self.bot_id,))

                keywords_list = []
                for row in cursor.fetchall():
                    if row[0]:
                        keywords_list.append(row[0])

                if keywords_list:
                    # Combine and deduplicate keywords
                    all_keywords = ", ".join(keywords_list)
                    unique_keywords = list(set([k.strip() for k in all_keywords.split(",") if k.strip()]))
                    result = ", ".join(unique_keywords[:50])  # Limit to 50 keywords
                    self.log(f"🔑 Loaded {len(unique_keywords)} keywords from documents")
                    return result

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
        Automatically deletes invalid/expired sessions.
        """
        session_file = f"{self.session_name}.session"
        if not os.path.exists(session_file):
            self.log("No session file found")
            return False

        try:
            self.client = Client(
                self.session_name,
                api_id=self.api_id,
                api_hash=self.api_hash
            )
            await self.client.start()

            me = await self.client.get_me()
            self.state['is_authorized'] = True
            self.state['username'] = me.username
            self.state['phone'] = me.phone_number
            self.log(f"Session valid: @{me.username}")

            await self.client.stop()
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
                self.log("🗑️ Session invalid, auto-deleting...")
                try:
                    if os.path.exists(session_file):
                        os.remove(session_file)
                        self.log("✅ Invalid session deleted, please login again")
                    # Also try to delete journal file if exists
                    journal_file = f"{self.session_name}.session-journal"
                    if os.path.exists(journal_file):
                        os.remove(journal_file)
                except Exception as del_err:
                    self.log(f"⚠️ Failed to delete session: {del_err}")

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
        NOTE: Client stays connected for verify_code call
        """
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

            self.client = Client(
                self.session_name,
                api_id=self.api_id,
                api_hash=self.api_hash
            )
            await self.client.connect()

            sent_code = await self.client.send_code(phone)
            self._phone_code_hash = sent_code.phone_code_hash

            self.log(f"Code sent to {phone}")
            self.update_state(current_step='Waiting for code...')

            # NOTE: Don't disconnect! Keep client for verify_code

            return {
                'success': True,
                'phone_code_hash': sent_code.phone_code_hash
            }
        except FloodWait as e:
            self.log(f"Flood wait: {e.value} seconds")
            return {
                'success': False,
                'error': f'Please wait {e.value} seconds before trying again'
            }
        except Exception as e:
            self.log(f"Failed to send code: {e}")
            return {
                'success': False,
                'error': str(e)
            }

    async def verify_code(self, phone: str, code: str, phone_code_hash: str) -> Dict[str, Any]:
        """
        Verify the code sent to phone
        """
        self.log(f"Verifying code...")
        self.update_state(current_step='Verifying code...')

        try:
            # Reconnect if client is not connected
            if not self.client or not self.client.is_connected:
                self.log("Reconnecting client...")
                if self.client:
                    try:
                        await self.client.disconnect()
                    except:
                        pass

                self.client = Client(
                    self.session_name,
                    api_id=self.api_id,
                    api_hash=self.api_hash
                )
                await self.client.connect()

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

                    self.log(f"Authorized as @{me.username}")
                    self.update_state(current_step='Authorized')

                    # Disconnect after successful auth (session is saved)
                    await self.client.disconnect()

                    return {
                        'success': True,
                        'username': me.username
                    }
            except SessionPasswordNeeded:
                self.log("2FA password required")
                # Keep client connected for 2FA
                return {
                    'success': False,
                    'needs_2fa': True
                }

        except PhoneCodeInvalid:
            self.log("Invalid code")
            return {
                'success': False,
                'error': 'Invalid verification code'
            }
        except PhoneCodeExpired:
            self.log("Code expired")
            return {
                'success': False,
                'error': 'Verification code expired. Please request a new one.'
            }
        except Exception as e:
            self.log(f"Verification failed: {e}")
            return {
                'success': False,
                'error': str(e)
            }

        return {'success': False, 'error': 'Unknown error'}

    async def verify_2fa(self, password: str) -> Dict[str, Any]:
        """
        Verify 2FA password - uses existing connected client
        """
        self.log("Verifying 2FA password...")
        self.update_state(current_step='Verifying 2FA...')

        try:
            # Check if we have a connected client
            if not self.client:
                return {'success': False, 'error': 'No active client. Please start login again.'}

            # Check connection status
            try:
                is_connected = self.client.is_connected
                self.log(f"Client connected status: {is_connected}")
            except Exception as e:
                self.log(f"Client check failed: {e}")
                return {'success': False, 'error': 'Client terminated. Please start login again.'}

            if not is_connected:
                return {'success': False, 'error': 'Client disconnected. Please start login again.'}

            # Try to verify 2FA password
            await self.client.check_password(password)

            me = await self.client.get_me()
            self.state['is_authorized'] = True
            self.state['username'] = me.username
            self.state['phone'] = me.phone_number

            self.log(f"2FA verified - logged in as @{me.username}")
            self.update_state(current_step='Authorized')

            await self.client.stop()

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
            self.log(f"2FA verification failed: {e}")
            return {
                'success': False,
                'error': str(e)
            }

    async def start(self) -> bool:
        """
        Start the message listener
        """
        self.log("Starting Telegram client...")
        self.update_state(is_running=True, started_at=datetime.now().isoformat())

        try:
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
            bot_keywords = self.get_bot_keywords()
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
            import google.genai as genai

            api_key = os.getenv("GEMINI_API_KEY")
            if not api_key:
                return text

            client = genai.Client(api_key=api_key)

            # Get keywords from bot's documents
            bot_keywords = self.get_bot_keywords()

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
                from backend.services.usage_tracker import get_usage_tracker, UsageType, UsageLog
                tracker = get_usage_tracker()
                input_tokens = getattr(response.usage_metadata, 'prompt_token_count', 0)
                output_tokens = getattr(response.usage_metadata, 'candidates_token_count', 0)
                tracker.log(UsageLog(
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

    async def _handle_message(self, message: Message):
        """
        Handle incoming private message (text or voice)
        """
        try:
            sender = message.from_user
            username = sender.username or sender.first_name
            telegram_user_id = str(sender.id)

            text = message.text or message.caption or ""

            # Handle voice messages
            if message.voice and not text:
                voice_duration = message.voice.duration
                self.log(f"🎤 Voice message from @{username} ({voice_duration}s)")
                self.update_state(current_step=f'Transcribing voice from @{username}...')

                # Download voice file
                voice_file = await message.download(
                    file_name=str(VOICE_TEMP_DIR / f"voice_{telegram_user_id}_{message.id}.ogg")
                )

                if voice_file:
                    # Convert OGG to WAV for Azure Speech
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
                            # Transcribe
                            text = await self._transcribe_voice(wav_file)

                            # Log voice transcription usage
                            if text:
                                try:
                                    from backend.services.usage_tracker import get_usage_tracker
                                    tracker = get_usage_tracker()
                                    tracker.log_voice_transcription(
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
                        # Clean up temp files
                        try:
                            if os.path.exists(voice_file):
                                os.remove(voice_file)
                            if os.path.exists(wav_file):
                                os.remove(wav_file)
                        except:
                            pass

                if not text:
                    await message.reply("Kechirasiz, ovozli xabarni tushunolmadim. Iltimos, matn yozing.")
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
                        # Show typing indicator
                        await message.reply_chat_action(ChatAction.TYPING)

                        # Calculate typing time based on response length
                        typing_time = min(max(len(response) / 50, 2), 8)
                        await asyncio.sleep(typing_time)

                        # Send response
                        await message.reply(response)

                        self.state['messages_sent'] += 1
                        self.log(f"Replied to @{username}: {response[:50]}...")
                        self.update_state(current_step='Listening for messages...')
                except Exception as e:
                    self.log(f"Failed to generate response: {e}")
            else:
                self.log("No response generator configured")

        except Exception as e:
            self.log(f"Message handling error: {e}")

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

        try:
            if self.client:
                await self.client.stop()
        except:
            pass

        # Delete session file
        session_file = f"{self.session_name}.session"
        if os.path.exists(session_file):
            os.remove(session_file)
            self.log("Session deleted")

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
    if user_id not in _telegram_clients:
        _telegram_clients[user_id] = TelegramUserClient(
            user_id=user_id,
            bot_id=bot_id,
            api_id=api_id,
            api_hash=api_hash,
            **kwargs
        )
    else:
        # Update callbacks if provided (important for bot start)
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
