"""
LLM Service - Multi-provider AI chat service with function calling
Supports: Gemini, OpenAI, Anthropic
"""

import os
import json
from typing import List, Dict, Any, Optional, AsyncGenerator
from abc import ABC, abstractmethod
from datetime import datetime, timedelta
from google.genai import types as genai_types
from dotenv import load_dotenv

load_dotenv()

from backend.gemini_client import get_gemini_client

# API Keys (OpenAI/Anthropic only - Gemini uses centralized client)
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")


# ============================================
# Tool Definitions for AI
# ============================================

AVAILABLE_TOOLS = {
    "stats": {
        "name": "get_stats",
        "description": "Umumiy statistika olish: jami qo'ng'iroqlar, bugungi, haftalik, operatorlar soni, sifat bali. Foydalanuvchi 'statistika', 'bugungi holat', 'qancha call' desa ishlatiladi.",
        "parameters": {
            "type": "object",
            "properties": {},
            "required": []
        }
    },
    "operators": {
        "name": "get_operators",
        "description": "Operatorlar statistikasi va reytingi. Foydalanuvchi 'eng yaxshi operator', 'operatorlar', 'kim ko'p ishlagan' desa ishlatiladi.",
        "parameters": {
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "description": "Nechta operator ko'rsatish (default: 10)"
                }
            },
            "required": []
        }
    },
    "quality": {
        "name": "get_quality",
        "description": "Qo'ng'iroqlar sifat baholash statistikasi. Foydalanuvchi 'sifat', 'qanday baholangan', 'ball' desa ishlatiladi.",
        "parameters": {
            "type": "object",
            "properties": {
                "days": {
                    "type": "integer",
                    "description": "Necha kunlik statistika (default: 30)"
                }
            },
            "required": []
        }
    },
    "objections": {
        "name": "get_objections",
        "description": "E'tirozlar statistikasi. Foydalanuvchi 'e'tiroz', 'qanday e'tirozlar', 'muammo' desa ishlatiladi.",
        "parameters": {
            "type": "object",
            "properties": {
                "days": {
                    "type": "integer",
                    "description": "Necha kunlik statistika (default: 30)"
                }
            },
            "required": []
        }
    },
    "search": {
        "name": "search_data",
        "description": "Operator yoki telefon raqami bo'yicha qidirish. Foydalanuvchi aniq ism yoki raqam aytsa ishlatiladi.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Qidiruv so'zi (operator ismi yoki telefon raqami)"
                }
            },
            "required": ["query"]
        }
    }
}


# ============================================
# Base Provider Class
# ============================================

class BaseLLMProvider(ABC):
    """Abstract base class for LLM providers"""

    def __init__(self, model: str, config: Dict[str, Any]):
        self.model = model
        self.config = config
        self.temperature = config.get("temperature", 0.4)
        self.max_tokens = config.get("max_tokens", 4096)
        self.system_prompt = config.get("system_prompt", "")

    @abstractmethod
    async def chat(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None,
        history: List[Dict[str, str]] = None,
        media_attachments: list = None
    ) -> Dict[str, Any]:
        """Send chat request and return response"""
        pass

    @abstractmethod
    async def chat_stream(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None
    ) -> AsyncGenerator[str, None]:
        """Stream chat response"""
        pass


# ============================================
# Gemini Provider
# ============================================

class GeminiProvider(BaseLLMProvider):
    """Google Gemini API provider (supports Vertex AI and Gemini API)"""

    def __init__(self, model: str, config: Dict[str, Any], datacenter: str = None):
        super().__init__(model, config)
        self.datacenter = datacenter
        self.client = get_gemini_client(location=datacenter)

    def _build_gemini_tools(self, tools: List[Dict]) -> List[genai_types.Tool]:
        """Convert tool definitions to Gemini format"""
        if not tools:
            return None

        function_declarations = []
        for tool in tools:
            func_decl = genai_types.FunctionDeclaration(
                name=tool["name"],
                description=tool["description"],
                parameters=tool.get("parameters", {})
            )
            function_declarations.append(func_decl)

        return [genai_types.Tool(function_declarations=function_declarations)]

    def _build_messages(self, messages: List[Dict[str, str]]) -> List[genai_types.Content]:
        """Convert messages to Gemini format"""
        contents = []

        for msg in messages:
            role = msg["role"]
            content = msg["content"]

            # Map roles
            if role == "user":
                gemini_role = "user"
            elif role == "assistant":
                gemini_role = "model"
            elif role == "system":
                # System messages are handled via system_instruction
                continue
            elif role == "tool":
                # Tool results
                gemini_role = "user"
                content = f"Tool result for {msg.get('tool_name', 'unknown')}: {content}"
            else:
                gemini_role = "user"

            contents.append(genai_types.Content(
                role=gemini_role,
                parts=[genai_types.Part(text=content)]
            ))

        return contents

    async def chat(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None,
        history: List[Dict[str, str]] = None,
        media_attachments: list = None
    ) -> Dict[str, Any]:
        """Send chat request to Gemini using Chat API with separate history"""
        try:
            gemini_tools = self._build_gemini_tools(tools)

            # Build config with tools
            config = genai_types.GenerateContentConfig(
                temperature=self.temperature,
                max_output_tokens=self.max_tokens,
                system_instruction=self.system_prompt if self.system_prompt else None,
                tools=gemini_tools
            )

            # Build history in Gemini format (separate from system_instruction!)
            gemini_history = []
            if history:
                for msg in history:
                    role = msg.get("role", "user")
                    content = msg.get("content", "")

                    # Map roles to Gemini format
                    if role == "user":
                        gemini_role = "user"
                    elif role == "assistant":
                        gemini_role = "model"
                    else:
                        continue  # Skip system/tool messages in history

                    gemini_history.append(genai_types.Content(
                        role=gemini_role,
                        parts=[genai_types.Part(text=content)]
                    ))

            # Create chat session with history
            chat = self.client.chats.create(
                model=self.model,
                history=gemini_history if gemini_history else None,
                config=config
            )

            # Get current message (last message from input)
            current_message = ""
            if messages:
                current_message = messages[-1].get("content", "")

            # Build multimodal message if media attachments present
            if media_attachments:
                import base64
                parts = []

                for attachment in media_attachments:
                    try:
                        media_bytes = base64.b64decode(attachment["data_base64"])
                        mime_type = attachment["mime_type"]
                        parts.append(
                            genai_types.Part.from_bytes(data=media_bytes, mime_type=mime_type)
                        )
                        print(f"  🖼️ Added {attachment.get('media_type', 'media')} part ({len(media_bytes)} bytes, {mime_type})")
                    except Exception as e:
                        print(f"  ⚠️ Failed to build media part: {e}")

                # Add text part
                if current_message:
                    parts.append(genai_types.Part.from_text(text=current_message))

                # send_message accepts list of Parts
                response = chat.send_message(parts) if parts else chat.send_message(current_message)
            else:
                # Standard text-only path (backward compatible)
                response = chat.send_message(current_message)

            # Check for function calls
            if response.candidates and response.candidates[0].content.parts:
                for part in response.candidates[0].content.parts:
                    if hasattr(part, 'function_call') and part.function_call:
                        return {
                            "type": "function_call",
                            "function_name": part.function_call.name,
                            "function_args": dict(part.function_call.args) if part.function_call.args else {},
                            "tokens_input": getattr(response.usage_metadata, 'prompt_token_count', 0),
                            "tokens_output": getattr(response.usage_metadata, 'candidates_token_count', 0)
                        }

            # Log finish reason for debugging
            if response.candidates:
                finish_reason = getattr(response.candidates[0], 'finish_reason', None)
                resp_text = response.text if response.text else ""
                print(f"  📝 Gemini finish_reason={finish_reason}, len={len(resp_text)}")

            # Return text response
            return {
                "type": "text",
                "content": response.text if response.text else "",
                "tokens_input": getattr(response.usage_metadata, 'prompt_token_count', 0),
                "tokens_output": getattr(response.usage_metadata, 'candidates_token_count', 0)
            }

        except Exception as e:
            return {
                "type": "error",
                "content": f"Gemini API xatosi: {str(e)}",
                "tokens_input": 0,
                "tokens_output": 0
            }

    async def chat_stream(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None
    ) -> AsyncGenerator[str, None]:
        """Stream chat response from Gemini"""
        # For now, use non-streaming and yield all at once
        response = await self.chat(messages, tools)
        if response["type"] == "text":
            yield response["content"]


# ============================================
# OpenAI Provider (Optional)
# ============================================

class OpenAIProvider(BaseLLMProvider):
    """OpenAI API provider"""

    def __init__(self, model: str, config: Dict[str, Any]):
        super().__init__(model, config)
        if not OPENAI_API_KEY:
            raise ValueError("OPENAI_API_KEY not configured")

        try:
            from openai import AsyncOpenAI
            self.client = AsyncOpenAI(api_key=OPENAI_API_KEY)
        except ImportError:
            raise ValueError("openai package not installed. Run: pip install openai")

    def _build_openai_tools(self, tools: List[Dict]) -> List[Dict]:
        """Convert tool definitions to OpenAI format"""
        if not tools:
            return None

        return [
            {
                "type": "function",
                "function": {
                    "name": tool["name"],
                    "description": tool["description"],
                    "parameters": tool.get("parameters", {"type": "object", "properties": {}})
                }
            }
            for tool in tools
        ]

    async def chat(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None,
        history: List[Dict[str, str]] = None,
        media_attachments: list = None
    ) -> Dict[str, Any]:
        """Send chat request to OpenAI"""
        try:
            # Build messages
            openai_messages = []
            if self.system_prompt:
                openai_messages.append({"role": "system", "content": self.system_prompt})

            # Add history first (if provided)
            if history:
                for msg in history:
                    role = msg.get("role", "user")
                    if role == "assistant":
                        openai_messages.append({"role": "assistant", "content": msg.get("content", "")})
                    else:
                        openai_messages.append({"role": "user", "content": msg.get("content", "")})

            for msg in messages:
                role = msg["role"]
                if role == "assistant":
                    role = "assistant"
                elif role == "tool":
                    role = "tool"
                else:
                    role = "user"
                openai_messages.append({"role": role, "content": msg["content"]})

            # Build request
            kwargs = {
                "model": self.model,
                "messages": openai_messages,
                "temperature": self.temperature,
                "max_tokens": self.max_tokens
            }

            openai_tools = self._build_openai_tools(tools)
            if openai_tools:
                kwargs["tools"] = openai_tools

            # Make request
            response = await self.client.chat.completions.create(**kwargs)

            # Check for tool calls
            if response.choices[0].message.tool_calls:
                tool_call = response.choices[0].message.tool_calls[0]
                return {
                    "type": "function_call",
                    "function_name": tool_call.function.name,
                    "function_args": json.loads(tool_call.function.arguments),
                    "tokens_input": response.usage.prompt_tokens,
                    "tokens_output": response.usage.completion_tokens
                }

            # Return text response
            return {
                "type": "text",
                "content": response.choices[0].message.content or "",
                "tokens_input": response.usage.prompt_tokens,
                "tokens_output": response.usage.completion_tokens
            }

        except Exception as e:
            return {
                "type": "error",
                "content": f"OpenAI API xatosi: {str(e)}",
                "tokens_input": 0,
                "tokens_output": 0
            }

    async def chat_stream(
        self,
        messages: List[Dict[str, str]],
        tools: List[Dict] = None
    ) -> AsyncGenerator[str, None]:
        """Stream chat response from OpenAI"""
        response = await self.chat(messages, tools)
        if response["type"] == "text":
            yield response["content"]


# ============================================
# LLM Service (Main Class)
# ============================================

class LLMService:
    """
    Main LLM service with multi-provider support and function calling
    """

    PROVIDERS = {
        "gemini": GeminiProvider,
        "openai": OpenAIProvider,
    }

    MODELS = {
        "gemini": [
            {"id": "gemini-2.5-flash", "name": "Gemini 2.5 Flash", "description": "Tez va tejamkor"},
            {"id": "gemini-2.5-pro", "name": "Gemini 2.5 Pro", "description": "Kuchli va aqlli"},
            {"id": "gemini-2.0-flash", "name": "Gemini 2.0 Flash", "description": "Eng tez"},
        ],
        "openai": [
            {"id": "gpt-4o", "name": "GPT-4o", "description": "Eng kuchli"},
            {"id": "gpt-4o-mini", "name": "GPT-4o Mini", "description": "Tez va arzon"},
            {"id": "gpt-4-turbo", "name": "GPT-4 Turbo", "description": "Katta kontekst"},
        ],
    }

    def __init__(
        self,
        provider: str = "gemini",
        model: str = "gemini-2.5-flash",
        config: Dict[str, Any] = None,
        datacenter: str = None
    ):
        self.provider_name = provider
        self.model = model
        self.config = config or {}
        self.datacenter = datacenter

        if provider not in self.PROVIDERS:
            raise ValueError(f"Unknown provider: {provider}. Available: {list(self.PROVIDERS.keys())}")

        # Pass datacenter only to Gemini provider (other providers don't use it)
        if provider == "gemini":
            self.provider = self.PROVIDERS[provider](model, self.config, datacenter=datacenter)
        else:
            self.provider = self.PROVIDERS[provider](model, self.config)

    def get_tools_for_enabled(self, enabled_tools: List[str]) -> List[Dict]:
        """Get tool definitions for enabled tools"""
        tools = []
        for tool_id in enabled_tools:
            if tool_id in AVAILABLE_TOOLS:
                tools.append(AVAILABLE_TOOLS[tool_id])
        return tools

    async def chat(
        self,
        messages: List[Dict[str, str]],
        enabled_tools: List[str] = None,
        history: List[Dict[str, str]] = None,
        media_attachments: list = None
    ) -> Dict[str, Any]:
        """
        Send chat request with optional function calling

        Args:
            messages: Current message(s) to send
            enabled_tools: List of enabled tool IDs
            history: Conversation history (separate from system prompt!)
            media_attachments: Optional list of media dicts with data_base64, mime_type

        Returns:
            {
                "type": "text" | "function_call" | "error",
                "content": str,  # for text/error
                "function_name": str,  # for function_call
                "function_args": dict,  # for function_call
                "tokens_input": int,
                "tokens_output": int
            }
        """
        tools = self.get_tools_for_enabled(enabled_tools) if enabled_tools else None
        return await self.provider.chat(messages, tools, history=history, media_attachments=media_attachments)

    async def chat_with_tools(
        self,
        messages: List[Dict[str, str]],
        enabled_tools: List[str],
        tool_executor,  # Callable that executes tools
        max_iterations: int = 5
    ) -> Dict[str, Any]:
        """
        Chat with automatic tool execution loop

        Args:
            messages: Chat messages
            enabled_tools: List of enabled tool IDs
            tool_executor: Function to execute tools (tool_name, args) -> result
            max_iterations: Max tool call iterations

        Returns:
            Final response dict
        """
        current_messages = messages.copy()
        total_input_tokens = 0
        total_output_tokens = 0

        for _ in range(max_iterations):
            response = await self.chat(current_messages, enabled_tools)

            total_input_tokens += response.get("tokens_input", 0)
            total_output_tokens += response.get("tokens_output", 0)

            if response["type"] == "text":
                # Final text response
                response["tokens_input"] = total_input_tokens
                response["tokens_output"] = total_output_tokens
                return response

            elif response["type"] == "function_call":
                # Execute tool
                tool_name = response["function_name"]
                tool_args = response["function_args"]

                try:
                    tool_result = await tool_executor(tool_name, tool_args)
                    tool_result_str = json.dumps(tool_result, ensure_ascii=False)
                except Exception as e:
                    tool_result_str = f"Tool xatosi: {str(e)}"

                # Add tool result to messages
                current_messages.append({
                    "role": "assistant",
                    "content": f"Tool chaqirdim: {tool_name}"
                })
                current_messages.append({
                    "role": "tool",
                    "tool_name": tool_name,
                    "content": tool_result_str
                })

            elif response["type"] == "error":
                return response

        # Max iterations reached
        return {
            "type": "text",
            "content": "Javob tayyorlashda muammo yuz berdi. Iltimos qayta urinib ko'ring.",
            "tokens_input": total_input_tokens,
            "tokens_output": total_output_tokens
        }

    async def generate(
        self,
        prompt: str,
        model: str = None,
        temperature: float = None,
        max_tokens: int = None,
    ) -> Dict[str, Any]:
        """
        Simple generate method — wraps chat() for single-prompt use cases.
        Used by classifier nodes and other simple LLM calls.
        """
        if temperature is not None:
            self.provider.temperature = temperature
        if max_tokens is not None:
            self.provider.max_tokens = max_tokens
        if model:
            self.provider.model = model

        messages = [{"role": "user", "content": prompt}]
        return await self.provider.chat(messages, tools=None, history=None)

    @classmethod
    def get_available_models(cls) -> Dict[str, List[Dict]]:
        """Get all available models grouped by provider"""
        return cls.MODELS

    @classmethod
    def get_available_tools(cls) -> Dict[str, Dict]:
        """Get all available tools"""
        return AVAILABLE_TOOLS
