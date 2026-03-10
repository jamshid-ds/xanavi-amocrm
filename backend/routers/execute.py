"""
Execute Router - Bot execution and chat endpoints
"""

import json
import uuid
import time
import os
import asyncio
import logging
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from sqlalchemy import select, update, delete

from backend.db import get_async_db
from backend.db.models import Bot, BotFlow, BotConversation, BotMessage, BotMemory, UserAgent, Document
from backend.dependencies import get_current_user
from backend.services.llm_service import LLMService, AVAILABLE_TOOLS
from backend.routers.chat_ai import execute_tool
from backend.services.agent_orchestrator import AgentOrchestrator

# ============================================
# Logging Setup
# ============================================
logger = logging.getLogger("bot_executor")
logger.setLevel(logging.INFO)

# Create logs directory if not exists
LOGS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "logs")
os.makedirs(LOGS_DIR, exist_ok=True)

# File handler for errors
error_handler = logging.FileHandler(os.path.join(LOGS_DIR, "bot_errors.log"))
error_handler.setLevel(logging.ERROR)
error_handler.setFormatter(logging.Formatter(
    '%(asctime)s - %(name)s - %(levelname)s - %(message)s'
))
logger.addHandler(error_handler)

# Console handler for info
console_handler = logging.StreamHandler()
console_handler.setLevel(logging.INFO)
console_handler.setFormatter(logging.Formatter('%(message)s'))
logger.addHandler(console_handler)

# Constants
NODE_TIMEOUT_SECONDS = 30  # Timeout for LLM and API calls
MEMORY_TTL_DAYS = 30  # Memory expires after 30 days
SUMMARIZE_AFTER_MESSAGES = 15  # Summarize conversation after this many messages


# ============================================
# Payment Marker Processing (for test chat)
# ============================================
import re

async def process_payment_markers(response: str, bot_id: str, user_id: int, conversation_id: str = None) -> str:
    """
    Process [PAYMENT:product:amount] markers in response and replace with actual payment links.
    Format: [PAYMENT:product_name:amount_in_som]
    Example: [PAYMENT:SOFT Spray:115000] -> actual Payme/Click links
    """
    import os
    pattern = r'\[PAYMENT:([^:]+):(\d+)\]'
    matches = re.findall(pattern, response)

    print(f"[PAYMENT] Processing response, found {len(matches)} markers")

    if not matches:
        return response

    try:
        from backend.routers.payments import create_order_for_bot
        print(f"[PAYMENT] Import successful")

        for product_name, amount_str in matches:
            amount = int(amount_str)
            marker = f"[PAYMENT:{product_name}:{amount_str}]"
            print(f"[PAYMENT] Processing marker: {marker}")

            try:
                print(f"[PAYMENT] Creating order: user_id={user_id}, bot_id={bot_id}, amount={amount}")
                print(f"[PAYMENT] PAYME_MERCHANT_ID set: {bool(os.getenv('PAYME_MERCHANT_ID'))}")

                # Create order and get payment links
                order_data = await create_order_for_bot(
                    user_id=user_id,
                    bot_id=bot_id,
                    telegram_user_id=conversation_id or "test_chat",
                    telegram_username="test_user",
                    amount=amount,
                    product_name=product_name.strip()
                )
                print(f"[PAYMENT] Order created: {order_data}")

                # Format payment links
                payme_link = order_data["payment_links"].get("payme", "")
                click_link = order_data["payment_links"].get("click", "")
                order_id = order_data['order_id']
                order_ref = order_id[-8:]

                # Detect language from response (check for Cyrillic = Russian)
                has_cyrillic = any('\u0400' <= c <= '\u04ff' for c in response)

                if has_cyrillic:
                    payment_text = f"""💳 Ссылки для оплаты:

🔵 Payme: {payme_link}

🟢 Click: {click_link}

📋 Заказ: #{order_ref}
💰 Сумма: {amount:,} сум

✅ После оплаты отправьте последние 4 цифры вашей карты."""
                else:
                    payment_text = f"""💳 To'lov havolalari:

🔵 Payme: {payme_link}

🟢 Click: {click_link}

📋 Buyurtma: #{order_ref}
💰 Summa: {amount:,} so'm

✅ To'lovdan keyin kartangizning oxirgi 4 raqamini yuboring."""

                response = response.replace(marker, payment_text)
                print(f"[PAYMENT] Created order #{order_id} for {product_name}: {amount} so'm")

            except Exception as e:
                print(f"[PAYMENT] Error creating order: {e}")
                import traceback
                traceback.print_exc()
                # Fallback: show card info if payment link generation fails
                fallback_text = f"""💳 To'lov ma'lumotlari:

Karta: 8600 3329 8199 9059
Egasi: KHOJIEV ALISHER
Summa: {amount:,} so'm

✅ To'lovdan keyin screenshot'ni @soft_manager_telegram ga yuboring."""
                response = response.replace(marker, fallback_text)

    except Exception as e:
        print(f"[PAYMENT] Import error: {e}")

    return response


# ============================================
# Conversation Summarization
# ============================================

async def summarize_conversation(messages: List[Dict[str, str]], bot_id: str = None) -> str:
    """
    Summarize a conversation into a brief context.
    Uses Gemini Flash for fast, cheap summarization.

    Args:
        messages: List of {"role": "user/assistant", "content": "..."}
        bot_id: Optional bot ID for logging

    Returns:
        Brief summary string (2-3 sentences)
    """
    if not messages or len(messages) < 3:
        return ""

    try:
        from backend.gemini_client import get_gemini_client

        # Format conversation for summarization
        conversation_text = "\n".join([
            f"{'Mijoz' if m['role'] == 'user' else 'Bot'}: {m['content'][:200]}"
            for m in messages[-15:]  # Last 15 messages max
        ])

        client = get_gemini_client()

        response = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=f"""Quyidagi suhbatni 2-3 gapda qisqacha xulosa qil.
Muhim ma'lumotlarni saqla: mijoz ismi, telefon, nimani so'radi, nima qaror qildi.

Suhbat:
{conversation_text}

Xulosa:""",
            config={
                "temperature": 0.3,
                "max_output_tokens": 200
            }
        )

        summary = response.text.strip()
        logger.info(f"📝 Conversation summarized: {summary[:100]}...")
        return summary

    except Exception as e:
        logger.error(f"Summarization error: {e}")
        return ""


# ============================================
# Memory Cleanup
# ============================================

async def cleanup_old_memory():
    """
    Delete bot_memory entries older than MEMORY_TTL_DAYS.
    Should be called periodically (e.g., once per day).
    """
    try:
        async with get_async_db() as session:
            # Calculate cutoff date
            cutoff_date = datetime.now() - timedelta(days=MEMORY_TTL_DAYS)

            # Delete old entries (where updated_at is older than TTL)
            result = await session.execute(
                delete(BotMemory)
                .where((BotMemory.updated_at < cutoff_date) | (BotMemory.updated_at.is_(None)))
            )

            deleted_count = result.rowcount

            if deleted_count > 0:
                logger.info(f"Cleaned up {deleted_count} old memory entries")

            return deleted_count

    except Exception as e:
        logger.error(f"Memory cleanup error: {e}")
        return 0


def schedule_memory_cleanup():
    """
    Schedule memory cleanup to run daily.
    Called at application startup.
    """
    import asyncio

    async def cleanup_loop():
        while True:
            await asyncio.sleep(24 * 60 * 60)  # Wait 24 hours
            await cleanup_old_memory()

    # Run initial cleanup
    asyncio.create_task(cleanup_old_memory())
    # Schedule daily cleanup
    asyncio.create_task(cleanup_loop())


# Tool definitions for function calling
BOT_TOOLS = {
    "stats": AVAILABLE_TOOLS.get("stats"),
    "operators": AVAILABLE_TOOLS.get("operators"),
    "quality": AVAILABLE_TOOLS.get("quality"),
    "objections": AVAILABLE_TOOLS.get("objections"),
    "search": AVAILABLE_TOOLS.get("search")
}

# Map short names to full tool names
TOOL_NAME_MAP = {
    "stats": "get_stats",
    "operators": "get_operators",
    "quality": "get_quality",
    "objections": "get_objections",
    "search": "search_data"
}

router = APIRouter(prefix="/api/bots", tags=["Bot Execution"])


# ============================================
# Pydantic Models
# ============================================

class TestRequest(BaseModel):
    message: str


class MediaAttachment(BaseModel):
    """Media attachment for multimodal messages (image/audio)"""
    media_type: str       # "image" or "audio"
    mime_type: str        # "image/jpeg", "audio/mp4", etc.
    data_base64: str      # Base64-encoded bytes
    source_url: str = ""  # Original URL (for audit)
    file_size: int = 0    # Size in bytes


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None
    media_attachments: Optional[List[MediaAttachment]] = None


class ExecutionTrace(BaseModel):
    node_id: str
    node_type: str
    output: str
    duration_ms: int


class TestResponse(BaseModel):
    response: str
    trace: List[ExecutionTrace]


class ChatResponse(BaseModel):
    response: str
    conversation_id: str


# ============================================
# Flow Execution Engine
# ============================================

class FlowExecutor:
    """Execute bot flows step by step"""

    def __init__(self, nodes: List[dict], edges: List[dict], variables: Dict[str, Any] = None, bot_id: str = None, datacenter: str = None):
        self.nodes = {n["id"]: n for n in nodes}
        self.edges = edges
        self.variables = variables or {}
        self.bot_id = bot_id  # For RAG document filtering
        self.datacenter = datacenter  # For per-user Vertex AI region
        self.trace = []

    def get_next_nodes(self, current_id: str, handle_id: str = None) -> List[str]:
        """Get nodes connected from current node"""
        next_ids = []
        for edge in self.edges:
            if edge["source"] == current_id:
                if handle_id is None or edge.get("sourceHandle") == handle_id:
                    next_ids.append(edge["target"])
        return next_ids

    def find_start_node(self) -> Optional[dict]:
        """Find the start node"""
        for node in self.nodes.values():
            if node.get("type") == "start":
                return node
        return None

    async def execute(self, user_input: str, user_id: int) -> str:
        """Execute the flow with user input"""
        start_node = self.find_start_node()
        if not start_node:
            return "Error: No start node found"

        # Set initial variables
        self.variables["user_input"] = user_input
        self.variables["user_id"] = user_id
        self.user_id = user_id  # Also set as instance variable

        # Start execution
        current_nodes = [start_node["id"]]
        max_iterations = 50
        iterations = 0
        final_response = ""

        while current_nodes and iterations < max_iterations:
            iterations += 1
            next_nodes = []

            for node_id in current_nodes:
                node = self.nodes.get(node_id)
                if not node:
                    continue

                start_time = time.time()
                result = await self._execute_node(node)
                duration_ms = int((time.time() - start_time) * 1000)

                self.trace.append({
                    "node_id": node_id,
                    "node_type": node.get("type", "unknown"),
                    "output": str(result)[:200],
                    "duration_ms": duration_ms
                })

                # Handle different node types
                node_type = node.get("type")

                if node_type == "response":
                    final_response = result
                elif node_type == "logic":
                    # Logic node returns "true" or "false"
                    handle_id = "true" if result else "false"
                    next_nodes.extend(self.get_next_nodes(node_id, handle_id))
                elif node_type == "router":
                    # Router returns route_id
                    next_nodes.extend(self.get_next_nodes(node_id, result))
                elif node_type == "leadScoring":
                    # Lead scoring returns "hot", "warm", or "cold"
                    next_nodes.extend(self.get_next_nodes(node_id, result))
                elif node_type == "orderCollector":
                    # Order collector returns "success" or "payment_required"
                    next_nodes.extend(self.get_next_nodes(node_id, result))
                elif node_type == "classifier":
                    # Classifier saves result to variable, continues normally (no handle routing)
                    next_nodes.extend(self.get_next_nodes(node_id))
                elif node_type == "condition":
                    # Check if condition returned multiple branches (multi-intent)
                    if isinstance(result, list):
                        # Parallel execution mode
                        print(f"  🔀 Multi-intent: Executing {len(result)} branches in parallel")

                        async def execute_branch_agent(branch_data: dict):
                            """Execute single agent for one classification"""
                            branch_id = branch_data["branch_id"]
                            classification = branch_data["classification"]

                            # Find target agent via edge
                            target_nodes = self.get_next_nodes(node_id, branch_id)
                            if not target_nodes:
                                return {
                                    "type": classification["type"],
                                    "query": classification["query"],
                                    "response": "",
                                    "success": False,
                                    "error": "No agent connected"
                                }

                            target_node_id = target_nodes[0]

                            # Temporarily override user_input with sub-query
                            original_input = self.variables.get("user_input")
                            self.variables["user_input"] = classification["query"]

                            try:
                                agent_node = self.nodes.get(target_node_id)
                                response = await self._execute_node(agent_node)

                                return {
                                    "type": classification["type"],
                                    "query": classification["query"],
                                    "response": response,
                                    "success": True,
                                    "agent_id": target_node_id
                                }
                            finally:
                                # Restore original user_input
                                self.variables["user_input"] = original_input

                        # Execute all agents in parallel
                        # asyncio.gather() ensures ALL agents complete before continuing
                        parallel_results = await asyncio.gather(
                            *[execute_branch_agent(b) for b in result],
                            return_exceptions=True
                        )

                        # Handle exceptions
                        responses = []
                        for r in parallel_results:
                            if isinstance(r, Exception):
                                responses.append({"success": False, "error": str(r)})
                            else:
                                responses.append(r)

                        # Store results - guaranteed to have all responses at this point
                        self.variables["parallel_responses"] = responses
                        self.variables["response_count"] = len(responses)

                        print(f"  ✅ All {len(responses)} agents completed")
                        # Log each agent's response for debugging
                        for i, resp in enumerate(responses):
                            print(f"     [{i+1}] {resp.get('type')}: '{resp.get('query', '')[:50]}...'")
                            response_preview = resp.get('response', '')[:200]
                            print(f"         Response: '{response_preview}...'")
                            print(f"         Success: {resp.get('success')}")

                        # Find common next node (should be ResponseSynthesizer or directly memory_save)
                        # All agent edges should converge to same node
                        next_nodes_set = set()
                        for branch_data in result:
                            branch_id = branch_data["branch_id"]
                            target_nodes = self.get_next_nodes(node_id, branch_id)
                            if target_nodes:
                                target_id = target_nodes[0]
                                # Find where target leads to
                                convergence_nodes = self.get_next_nodes(target_id)
                                next_nodes_set.update(convergence_nodes)

                        if next_nodes_set:
                            next_nodes.extend(list(next_nodes_set))
                        else:
                            print(f"  ⚠️ Warning: No convergence point found after parallel execution")

                    else:
                        # Single branch routing (normal behavior)
                        matched_nodes = self.get_next_nodes(node_id, result)
                        if not matched_nodes:
                            # Branch matched but no edge connected — fallback to first available edge
                            all_condition_targets = self.get_next_nodes(node_id)
                            if all_condition_targets:
                                print(f"  ⚠️ Condition: No edge for branch '{result}', falling back to first connected agent")
                                matched_nodes = [all_condition_targets[0]]
                        next_nodes.extend(matched_nodes)
                elif node_type == "responseSynthesizer":
                    # Response synthesizer - continue to next nodes
                    next_nodes.extend(self.get_next_nodes(node_id))
                elif node_type == "human":
                    # Human takeover - stop execution
                    final_response = result
                    break
                else:
                    # Normal node - continue to all connected nodes
                    next_nodes.extend(self.get_next_nodes(node_id))

            current_nodes = next_nodes

        return final_response or "No response generated"

    async def _execute_node(self, node: dict) -> Any:
        """Execute a single node"""
        node_type = node.get("type")
        data = node.get("data", {})

        if node_type == "start":
            return self.variables.get("user_input", "")

        elif node_type == "llm":
            return await self._execute_llm(data)

        elif node_type == "router":
            return await self._execute_router(data)

        elif node_type == "logic":
            return self._execute_logic(data)

        elif node_type == "input" or node_type == "userInput":
            # In test mode, just return the user input
            variable_name = data.get("saveToVariable", "user_input")
            self.variables[variable_name] = self.variables.get("user_input", "")
            return self.variables.get("user_input", "")

        elif node_type == "api":
            return await self._execute_api(data)

        elif node_type == "knowledge":
            return await self._execute_knowledge(data)

        elif node_type == "extractor":
            return await self._execute_extractor(data)

        elif node_type == "human":
            return data.get("systemMessage", "Connecting to human agent...")

        elif node_type == "response":
            return self._execute_response(data)

        elif node_type == "memoryStore":
            return await self._execute_memory_store(node, data)

        elif node_type == "leadScoring":
            return self._execute_lead_scoring(data)

        elif node_type == "orderCollector":
            return await self._execute_order_collector(data)

        elif node_type == "agentRouter":
            return await self._execute_agent_router(data)

        elif node_type == "classifier":
            return await self._execute_classifier(data)

        elif node_type == "condition":
            return self._execute_condition(data)

        elif node_type == "responseSynthesizer":
            return await self._execute_response_synthesizer(data)

        return ""

    async def _execute_llm(self, data: dict) -> str:
        """Execute LLM generation node with optional tools and timeout"""
        try:
            # Wrap actual execution with timeout
            return await asyncio.wait_for(
                self._execute_llm_internal(data),
                timeout=NODE_TIMEOUT_SECONDS
            )
        except asyncio.TimeoutError:
            error_msg = f"LLM timeout after {NODE_TIMEOUT_SECONDS} seconds"
            logger.error(f"⏰ {error_msg} for bot {self.bot_id}")
            return f"Xatolik: Javob vaqti tugadi. Iltimos, qayta urinib ko'ring."
        except Exception as e:
            logger.error(f"LLM execution error for bot {self.bot_id}: {e}")
            return f"Xatolik: {str(e)}"

    async def _execute_llm_internal(self, data: dict) -> str:
        """Internal LLM execution (called with timeout wrapper)"""
        import time
        llm_start = time.time()
        try:
            provider = data.get("provider", "gemini")
            model = data.get("model", "gemini-2.5-flash")
            temperature = data.get("temperature", 0.7)
            system_prompt = self._replace_variables(data.get("systemPrompt", ""))
            enable_tools = data.get("enableTools", False)
            tool_ids = data.get("tools", [])

            # ============================================
            # MULTI-AGENT ORCHESTRATOR
            # When enabled, routes messages to specialized agents
            # ============================================
            use_orchestrator = data.get("useOrchestrator", True)  # Default: enabled

            if use_orchestrator and self.bot_id:
                print(f"  🎯 Using Agent Orchestrator for bot {self.bot_id}")

                # Load bot variables for orchestrator
                bot_variables = await self._load_bot_variables_dict()

                # Load memory variables (client_name, client_phone, etc.)
                memory_variables = await self._load_memory_variables()

                # Parse chat history
                chat_history = self.variables.get("chat_history", "")
                parsed_history = []
                if chat_history:
                    limited_history = chat_history[-2000:] if len(chat_history) > 2000 else chat_history
                    for line in limited_history.split("\n"):
                        line = line.strip()
                        if line.startswith("User:"):
                            parsed_history.append({"role": "user", "content": line[5:].strip()})
                        elif line.startswith("Assistant:"):
                            parsed_history.append({"role": "assistant", "content": line[10:].strip()})

                # Get previous intent from variables (loaded from bot_messages)
                previous_intent = self.variables.get("_previous_intent", None)

                # Create orchestrator
                orchestrator = AgentOrchestrator(
                    bot_id=self.bot_id,
                    user_id=self.variables.get("user_id", 0),
                    provider=provider,
                    model=model,
                    datacenter=self.datacenter
                )

                # Process message through orchestrator
                result = await orchestrator.process_message(
                    message=self.variables.get("user_input", ""),
                    chat_history=parsed_history,
                    variables=bot_variables,
                    memory=memory_variables,
                    instagram_context=self.variables.get("instagram_context", ""),
                    conversation_summary=self.variables.get("conversation_summary", ""),
                    previous_intent=previous_intent,
                    media_attachments=self.variables.get("_media_attachments", None)
                )

                # Save intent to variables (will be retrieved after execute())
                self.variables["_last_intent"] = result.get("intent", "general")

                # Track usage
                try:
                    from backend.services.usage_tracker import get_usage_tracker
                    tracker = get_usage_tracker()
                    await tracker.log_llm_chat(
                        user_id=self.variables.get("user_id", 0),
                        bot_id=self.bot_id,
                        model=model,
                        input_tokens=result.get("tokens_input", 0),
                        output_tokens=result.get("tokens_output", 0),
                        prompt_preview=f"[{result.get('intent', 'unknown')}] {self.variables.get('user_input', '')[:80]}"
                    )
                except Exception as e:
                    print(f"  ⚠️ Usage tracking error: {e}")

                response_content = result.get("content", "")
                if data.get("outputVariable"):
                    self.variables[data["outputVariable"]] = response_content

                llm_time = time.time() - llm_start
                print(f"  ⏱️ Orchestrator total: {llm_time:.2f}s (intent: {result.get('intent')}, tokens: {result.get('tokens_input', 0)}+{result.get('tokens_output', 0)})")
                return response_content

            # ============================================
            # LEGACY SINGLE-AGENT MODE
            # Used when orchestrator is disabled
            # ============================================
            print(f"  📝 Using legacy single-agent mode")

            # INJECT BOT VARIABLES: Critical facts (prices, contacts, etc.) always present
            if self.bot_id:
                bot_vars_text = await self._load_and_format_bot_variables()
                if bot_vars_text:
                    system_prompt = f"""{system_prompt}

{bot_vars_text}"""
                    print(f"  📋 Injected bot variables ({len(bot_vars_text)} chars)")

            # AUTO-RAG: If bot has documents, automatically search them
            knowledge_context = self.variables.get("knowledge_context", "")
            if not knowledge_context and self.bot_id:
                knowledge_context = await self._auto_rag_search()

            if knowledge_context:
                # Append knowledge context to system prompt
                system_prompt = f"""{system_prompt}

---
KNOWLEDGE BASE CONTEXT (use this information to answer questions):
{knowledge_context}
---

IMPORTANT: Base your answers on the knowledge base context above. If the answer is in the context, use that information."""
                print(f"  📚 Using knowledge context ({len(knowledge_context)} chars)")

            # Add conversation context
            conversation_summary = self.variables.get("conversation_summary", "")
            chat_history = self.variables.get("chat_history", "")
            instagram_context = self.variables.get("instagram_context", "")

            # Instagram operator context: when bot takes over from human operator
            # This contains the screen-scraped chat history (operator + user messages)
            if instagram_context:
                system_prompt = f"""{system_prompt}

OPERATOR CONVERSATION HISTORY (before you joined):
{instagram_context[-2000:]}

IMPORTANT: An operator was chatting with this customer before you. Continue the conversation naturally. Do NOT repeat what the operator already said or asked. Pick up where they left off."""
                print(f"  📱 Using Instagram operator context ({len(instagram_context)} chars)")

            # Add conversation summary to system prompt (brief context, not full history)
            if conversation_summary:
                system_prompt = f"""{system_prompt}

PREVIOUS CONVERSATION SUMMARY:
{conversation_summary}

Use this summary to maintain context about the customer."""
                print(f"  📝 Using conversation summary")

            # Parse chat_history into structured format for Gemini Chat API
            # This keeps history SEPARATE from system_instruction!
            parsed_history = []
            if chat_history:
                # Limit to ~2000 chars for token efficiency
                limited_history = chat_history[-2000:] if len(chat_history) > 2000 else chat_history
                for line in limited_history.split("\n"):
                    line = line.strip()
                    if line.startswith("User:"):
                        parsed_history.append({"role": "user", "content": line[5:].strip()})
                    elif line.startswith("Assistant:"):
                        parsed_history.append({"role": "assistant", "content": line[10:].strip()})
                print(f"  💬 Parsed {len(parsed_history)} messages for history (separate from system_instruction)")

            # Get enabled tool IDs
            enabled_tools = tool_ids if enable_tools and tool_ids else None

            llm = LLMService(
                provider=provider,
                model=model,
                config={
                    "temperature": temperature,
                    "max_tokens": data.get("maxTokens", 2048),
                    "system_prompt": system_prompt
                },
                datacenter=self.datacenter
            )

            messages = [{"role": "user", "content": self.variables.get("user_input", "")}]
            media_attachments = self.variables.get("_media_attachments", None)
            response = await llm.chat(messages, enabled_tools=enabled_tools, history=parsed_history, media_attachments=media_attachments)

            # Track token usage
            user_id = self.variables.get("user_id", 0)
            total_input_tokens = response.get("tokens_input", 0)
            total_output_tokens = response.get("tokens_output", 0)

            # Check if AI wants to call a function/tool
            max_tool_iterations = 5
            tool_iteration = 0

            while response.get("type") == "function_call" and tool_iteration < max_tool_iterations:
                tool_iteration += 1

                tool_name = response.get("function_name", "")
                tool_args = response.get("function_args", {})

                print(f"  🔧 Tool call: {tool_name} with args: {tool_args}")

                # Execute the tool
                tool_result = await execute_tool(tool_name, tool_args, user_id)

                print(f"  ✅ Tool result: {json.dumps(tool_result, ensure_ascii=False)[:200]}...")

                # Add tool result to messages
                messages.append({
                    "role": "assistant",
                    "content": f"Calling {tool_name}"
                })
                messages.append({
                    "role": "tool",
                    "tool_name": tool_name,
                    "content": json.dumps(tool_result, ensure_ascii=False)
                })

                # Get next response (might be another tool call or final response)
                response = await llm.chat(messages, enabled_tools=enabled_tools)

                # Accumulate tokens
                total_input_tokens += response.get("tokens_input", 0)
                total_output_tokens += response.get("tokens_output", 0)

            # Log usage to tracker
            try:
                from backend.services.usage_tracker import get_usage_tracker
                tracker = get_usage_tracker()
                await tracker.log_llm_chat(
                    user_id=user_id,
                    bot_id=self.bot_id,
                    model=model,
                    input_tokens=total_input_tokens,
                    output_tokens=total_output_tokens,
                    prompt_preview=self.variables.get("user_input", "")[:100]
                )
            except Exception as e:
                print(f"  ⚠️ Usage tracking error: {e}")

            result = response.get("content", "")
            if data.get("outputVariable"):
                self.variables[data["outputVariable"]] = result

            llm_time = time.time() - llm_start
            print(f"  ⏱️ LLM total time: {llm_time:.2f}s (tokens: {total_input_tokens}+{total_output_tokens})")
            return result
        except Exception as e:
            import traceback
            traceback.print_exc()
            return f"LLM Error: {str(e)}"

    async def _execute_router(self, data: dict) -> str:
        """Execute semantic router node with timeout"""
        routes = data.get("routes", [])
        if not routes:
            return data.get("fallbackRoute", "fallback")

        # Use LLM to classify intent
        user_input = self.variables.get("user_input", "")
        routes_text = "\n".join([f"- {r['name']}: {r['description']}" for r in routes])

        try:
            llm = LLMService(provider="gemini", model="gemini-2.5-flash", config={
                "temperature": 0,
                "system_prompt": f"Classify the user message into one of these routes. Reply with ONLY the route name.\n\nRoutes:\n{routes_text}"
            }, datacenter=self.datacenter)

            # Add timeout to router classification
            response = await asyncio.wait_for(
                llm.chat([{"role": "user", "content": user_input}]),
                timeout=NODE_TIMEOUT_SECONDS
            )
            classified = response.get("content", "").strip()

            # Find matching route
            for route in routes:
                if route["name"].lower() in classified.lower():
                    return route["id"]

            return data.get("fallbackRoute", routes[0]["id"] if routes else "fallback")
        except asyncio.TimeoutError:
            logger.error(f"⏰ Router timeout for bot {self.bot_id}")
            return routes[0]["id"] if routes else "fallback"
        except Exception as e:
            logger.error(f"Router error: {e}")
            return routes[0]["id"] if routes else "fallback"

    def _execute_logic(self, data: dict) -> bool:
        """Execute logic/condition node"""
        conditions = data.get("conditions", [])
        logic = data.get("logic", "and")

        results = []
        for cond in conditions:
            var_value = str(self.variables.get(cond["variable"], ""))
            cond_value = str(cond["value"])
            operator = cond["operator"]

            if operator == "equals":
                results.append(var_value == cond_value)
            elif operator == "not_equals":
                results.append(var_value != cond_value)
            elif operator == "contains":
                results.append(cond_value in var_value)
            elif operator == "greater":
                try:
                    results.append(float(var_value) > float(cond_value))
                except ValueError:
                    results.append(False)
            elif operator == "less":
                try:
                    results.append(float(var_value) < float(cond_value))
                except ValueError:
                    results.append(False)
            elif operator == "regex":
                import re
                try:
                    results.append(bool(re.search(cond_value, var_value)))
                except Exception:
                    results.append(False)

        if logic == "and":
            return all(results) if results else False
        else:
            return any(results) if results else False

    async def _execute_api(self, data: dict) -> str:
        """Execute API action node with timeout"""
        import aiohttp

        method = data.get("method", "GET")
        url = self._replace_variables(data.get("url", ""))
        body = self._replace_variables(data.get("body", ""))

        try:
            # Add timeout to API calls
            timeout = aiohttp.ClientTimeout(total=NODE_TIMEOUT_SECONDS)
            async with aiohttp.ClientSession(timeout=timeout) as session:
                kwargs = {"headers": {"Content-Type": "application/json"}}
                if body and method in ["POST", "PUT"]:
                    kwargs["json"] = json.loads(body)

                async with getattr(session, method.lower())(url, **kwargs) as resp:
                    result = await resp.text()
                    if data.get("outputVariable"):
                        self.variables[data["outputVariable"]] = result
                    return result
        except asyncio.TimeoutError:
            logger.error(f"⏰ API timeout for {url[:50]}")
            return f"API Error: Request timeout after {NODE_TIMEOUT_SECONDS} seconds"
        except Exception as e:
            logger.error(f"API error for {url[:50]}: {e}")
            return f"API Error: {str(e)}"

    async def _load_and_format_bot_variables(self) -> str:
        """Load bot variables from DB and format as human-readable text for system prompt."""
        try:
            async with get_async_db() as session:
                result = await session.execute(
                    select(Bot.variables).where(Bot.id == self.bot_id)
                )
                variables = result.scalar_one_or_none()

            if not variables:
                return ""
            if not variables:
                return ""

            lines = ["=== MUHIM MA'LUMOTLAR (aniq faktlar — har doim shu ma'lumotlarga asoslaning!) ==="]

            # Products
            products = [p for p in variables.get("products", []) if p.get("enabled", True) is not False]
            if products:
                lines.append("\n📦 MAHSULOTLAR VA NARXLAR:")
                for p in products:
                    name = p.get("name", "")
                    price = p.get("price", "")
                    desc = p.get("description", "")
                    line = f"• {name}"
                    if price:
                        line += f" — {price}"
                    if desc:
                        line += f" ({desc})"
                    lines.append(line)

            # Delivery
            delivery = [d for d in variables.get("delivery", []) if d.get("enabled", True) is not False]
            if delivery:
                lines.append("\n🚚 YETKAZIB BERISH:")
                for d in delivery:
                    region = d.get("region", "")
                    price = d.get("price", "")
                    time_ = d.get("time", "")
                    payment = d.get("payment", "")
                    parts = [region, price, time_, payment]
                    lines.append(f"• {', '.join(p for p in parts if p)}")

            # Contacts
            contacts = [c for c in variables.get("contacts", []) if c.get("enabled", True) is not False]
            if contacts:
                lines.append("\n📞 KONTAKTLAR:")
                for c in contacts:
                    ctype = c.get("type", "")
                    value = c.get("value", "")
                    note = c.get("note", "")
                    line = f"• {ctype}: {value}"
                    if note:
                        line += f" ({note})"
                    lines.append(line)

            # Promotions
            promotions = [p for p in variables.get("promotions", []) if p.get("enabled", True) is not False]
            if promotions:
                lines.append("\n🎁 AKSIYALAR:")
                for p in promotions:
                    cond = p.get("condition", "")
                    offer = p.get("offer", "")
                    lines.append(f"• {cond} → {offer}")

            # Rules — support both string[] (legacy) and {text, enabled}[] formats
            raw_rules = variables.get("rules", [])
            rules = []
            for r in raw_rules:
                if isinstance(r, str):
                    rules.append(r)
                elif isinstance(r, dict) and r.get("enabled", True) is not False:
                    rules.append(r.get("text", ""))
            if rules:
                lines.append("\n⚠️ MUHIM QOIDALAR:")
                for r in rules:
                    lines.append(f"• {r}")

            result = "\n".join(lines)

            # Cap at ~2000 chars to stay within token budget
            if len(result) > 2000:
                result = result[:2000] + "\n..."

            return result

        except Exception as e:
            print(f"  ⚠️ Failed to load bot variables: {e}")
            return ""

    async def _load_bot_variables_dict(self) -> Dict[str, Any]:
        """Load bot variables from DB as a dictionary (for orchestrator)."""
        try:
            async with get_async_db() as session:
                result = await session.execute(
                    select(Bot.variables).where(Bot.id == self.bot_id)
                )
                variables = result.scalar_one_or_none()

            if not variables:
                return {}

            # Format each variable type as text for injection into prompts
            result = {}

            # Products - format as text
            products = [p for p in variables.get("products", []) if p.get("enabled", True) is not False]
            if products:
                lines = []
                for p in products:
                    name = p.get("name", "")
                    price = p.get("price", "")
                    desc = p.get("description", "")
                    line = f"• {name}"
                    if price:
                        line += f" — {price}"
                    if desc:
                        line += f" ({desc})"
                    lines.append(line)
                result["products"] = "\n".join(lines)

            # Delivery - format as text
            delivery = [d for d in variables.get("delivery", []) if d.get("enabled", True) is not False]
            if delivery:
                lines = []
                for d in delivery:
                    region = d.get("region", "")
                    price = d.get("price", "")
                    time_ = d.get("time", "")
                    payment = d.get("payment", "")
                    parts = [region, price, time_, payment]
                    lines.append(f"• {', '.join(p for p in parts if p)}")
                result["delivery"] = "\n".join(lines)

            # Contacts - format as text
            contacts = [c for c in variables.get("contacts", []) if c.get("enabled", True) is not False]
            if contacts:
                lines = []
                for c in contacts:
                    ctype = c.get("type", "")
                    value = c.get("value", "")
                    note = c.get("note", "")
                    line = f"• {ctype}: {value}"
                    if note:
                        line += f" ({note})"
                    lines.append(line)
                result["contacts"] = "\n".join(lines)

            # Promotions - format as text
            promotions = [p for p in variables.get("promotions", []) if p.get("enabled", True) is not False]
            if promotions:
                lines = []
                for p in promotions:
                    cond = p.get("condition", "")
                    offer = p.get("offer", "")
                    lines.append(f"• {cond} → {offer}")
                result["promotions"] = "\n".join(lines)

            # Rules - format as text
            raw_rules = variables.get("rules", [])
            rules = []
            for r in raw_rules:
                if isinstance(r, str):
                    rules.append(r)
                elif isinstance(r, dict) and r.get("enabled", True) is not False:
                    rules.append(r.get("text", ""))
            if rules:
                result["rules"] = "\n".join([f"• {r}" for r in rules])

            return result

        except Exception as e:
            print(f"  ⚠️ Failed to load bot variables dict: {e}")
            return {}

    async def _load_memory_variables(self) -> Dict[str, Any]:
        """Load memory variables from bot_memory table (for orchestrator)."""
        try:
            # Use chat_id as session key (works for both Telegram and Instagram)
            session_key = self.variables.get("chat_id", "") or self.variables.get("instagram_user_id", "")
            if not session_key:
                return {}

            async with get_async_db() as session:
                result = await session.execute(
                    select(BotMemory.context)
                    .where(BotMemory.bot_id == self.bot_id, BotMemory.session_key == session_key)
                )
                context = result.scalar_one_or_none()

            if not context:
                return {}

            return context if isinstance(context, dict) else {}

        except Exception as e:
            print(f"  Failed to load memory variables: {e}")
            return {}

    async def _auto_rag_search(self) -> str:
        """
        Automatically search bot's documents for relevant context.
        Called by LLM node if bot has documents.
        """
        import time
        rag_start = time.time()
        try:
            from backend.vector_db import get_vector_db
            from backend.gemini_client import get_gemini_client

            user_id = self.variables.get("user_id", 0)

            # Check if bot has any documents and load their keywords
            from sqlalchemy import func
            async with get_async_db() as session:
                result = await session.execute(
                    select(func.count())
                    .select_from(Document)
                    .where(Document.bot_id == self.bot_id, Document.processing_status == "completed")
                )
                doc_count = result.scalar() or 0

                # Load document keywords for dynamic query expansion
                doc_keywords = set()
                if doc_count > 0:
                    result = await session.execute(
                        select(Document.keywords)
                        .where(
                            Document.bot_id == self.bot_id,
                            Document.processing_status == "completed",
                            Document.keywords.isnot(None)
                        )
                    )
                    for (keywords,) in result.fetchall():
                        if keywords:
                            for kw in keywords.split(','):
                                kw = kw.strip().lower()
                                if len(kw) > 2:
                                    doc_keywords.add(kw)

            if doc_count == 0:
                print(f"  ⚠️ Auto-RAG: No documents found for bot_id={self.bot_id}")
                return ""

            user_query = self.variables.get("user_input", "")

            if not user_query:
                return ""

            # user_input is now always clean text (parsed in chat_with_bot)
            # No need to strip [SUHBAT TARIXI] — it's handled at API level
            print(f"  🔍 Auto-RAG: query = \"{user_query[:80]}\"")

            # Generate embedding for the query
            client = get_gemini_client()

            print(f"  🔍 Auto-RAG: Searching {doc_count} documents...")

            # Dynamic query expansion: when user mentions a product keyword from documents,
            # expand with price-related terms to help BM25 find pricing chunks
            query_lower = user_query.lower()
            expanded_query = user_query
            if doc_keywords and any(kw in query_lower for kw in doc_keywords):
                expanded_query = f"{user_query} нархи сўм price qancha turadi"
                print(f"  💰 Query expanded with price keywords (matched document keywords)")

            # Generate embedding for semantic search
            from google.genai import types as genai_types
            result = client.models.embed_content(
                model="gemini-embedding-001",
                contents=user_query,  # Use original for embedding
                config=genai_types.EmbedContentConfig(output_dimensionality=768)
            )
            query_embedding = result.embeddings[0].values

            # Hybrid Search: combines vector + keyword matching
            # Documents belong to the bot, not the user running the bot
            vdb = get_vector_db()
            if vdb is None:
                print("  ⚠️ Auto-RAG: VectorDB unavailable, skipping")
                return ""
            chunks = vdb.search_documents_by_bot(
                query_embedding=query_embedding,
                bot_id=self.bot_id,
                n_results=5,  # 5 chunks for better coverage across products
                query_text=expanded_query  # Use expanded query for BM25 keyword matching
            )

            if not chunks:
                print("  ℹ️  Auto-RAG: No relevant documents found")
                return ""

            # Log distances for debugging
            distances = [c.get('distance', 2) for c in chunks]
            print(f"  📏 Auto-RAG distances: {[f'{d:.3f}' for d in distances]}")

            # Filter by threshold (distance < 1.5 = relaxed threshold)
            # ChromaDB cosine distance: 0 = identical, 2 = opposite
            relevant_chunks = [c for c in chunks if c.get('distance', 2) <= 1.5]

            if not relevant_chunks:
                print(f"  ℹ️  Auto-RAG: No chunks above threshold (1.5)")
                # Use all chunks if none pass threshold - better than nothing
                relevant_chunks = chunks
                print(f"  ⚠️  Using all {len(chunks)} chunks anyway")

            # Format context with size limit
            context_parts = []
            total_chars = 0
            MAX_CONTEXT_CHARS = 6000  # ~2000 tokens, allows 5 chunks for full product coverage

            for chunk in relevant_chunks:
                source = chunk.get('metadata', {}).get('source', 'Unknown')
                text_content = chunk.get('text', '')

                # Limit each chunk to 1500 chars
                if len(text_content) > 1500:
                    text_content = text_content[:1500] + "..."

                # Stop if we've exceeded total limit
                if total_chars + len(text_content) > MAX_CONTEXT_CHARS:
                    print(f"  ⚠️ Context limit reached ({total_chars} chars), stopping")
                    break

                print(f"  📄 Using chunk from: {source}")
                context_parts.append(f"[Document: {source}]\n{text_content}")
                total_chars += len(text_content)

            context = "\n\n---\n\n".join(context_parts)
            rag_time = time.time() - rag_start
            print(f"  ✅ Auto-RAG: {len(relevant_chunks)} chunks, {len(context)} chars in {rag_time:.2f}s")

            return context

        except Exception as e:
            import traceback
            print(f"  ❌ Auto-RAG ERROR: {e}")
            traceback.print_exc()
            return ""

    async def _execute_knowledge(self, data: dict) -> str:
        """
        Execute knowledge base retrieval (RAG)

        Searches bot's documents for relevant context based on user query.
        Returns formatted context that can be used by LLM node.
        """
        try:
            from backend.vector_db import get_vector_db
            from backend.gemini_client import get_gemini_client

            user_query = self.variables.get("user_input", "")

            if not user_query:
                return ""

            if not self.bot_id:
                print("Warning: No bot_id available for knowledge search")
                return ""

            # Get settings from node data
            top_k = data.get("topK", 3)
            threshold = data.get("threshold", 0.75)
            output_var = data.get("outputVariable", "knowledge_context")

            # Generate embedding for the query
            client = get_gemini_client()

            print(f"  🔍 Searching knowledge base for: {user_query[:50]}...")

            from google.genai import types as genai_types
            result = client.models.embed_content(
                model="gemini-embedding-001",
                contents=user_query,
                config=genai_types.EmbedContentConfig(output_dimensionality=768)
            )
            query_embedding = result.embeddings[0].values

            # Hybrid Search: combines vector + keyword matching
            vdb = get_vector_db()
            if vdb is None:
                print("  ⚠️ RAG search: VectorDB unavailable, skipping")
                return ""
            chunks = vdb.search_documents_by_bot(
                query_embedding=query_embedding,
                bot_id=self.bot_id,
                n_results=top_k,
                query_text=user_query  # Pass query for keyword matching
            )

            if not chunks:
                print("  ℹ️  No relevant documents found")
                self.variables[output_var] = ""
                return ""

            # Filter by threshold (distance is 0-2 for cosine, lower is better)
            # Convert threshold (0-1 similarity) to distance (0-2)
            max_distance = 2 * (1 - threshold)
            relevant_chunks = [c for c in chunks if c.get('distance', 2) <= max_distance]

            if not relevant_chunks:
                print(f"  ℹ️  No chunks above threshold {threshold}")
                self.variables[output_var] = ""
                return ""

            # Format context
            context_parts = []
            for i, chunk in enumerate(relevant_chunks):
                source = chunk.get('metadata', {}).get('source', 'Unknown')
                text_content = chunk.get('text', '')
                context_parts.append(f"[Document: {source}]\n{text_content}")

            context = "\n\n---\n\n".join(context_parts)

            print(f"  ✅ Found {len(relevant_chunks)} relevant chunks")

            # Store in variables for use by other nodes
            self.variables[output_var] = context

            return context

        except Exception as e:
            import traceback
            traceback.print_exc()
            return f"Knowledge retrieval error: {str(e)}"

    async def _get_rag_context(self, query: str, top_k: int = 3, threshold: float = 0.7, agent_id: str = None, document_ids: list = None) -> str:
        """
        Get RAG context from agent's linked documents.

        Simple helper method for AgentRouter node.
        Returns formatted context string or empty string if no results.

        Priority for document selection:
        1. document_ids - if provided directly (from node data)
        2. agent_id - lookup from agent_documents table
        3. bot_id - legacy fallback
        """
        vdb_async = None  # Track async connection for cleanup
        try:
            from backend.gemini_client import get_gemini_client
            import os

            if not query:
                return ""

            # Generate embedding for the query
            client = get_gemini_client()
            from google.genai import types as genai_types
            result = client.models.embed_content(
                model="gemini-embedding-001",
                contents=query,
                config=genai_types.EmbedContentConfig(output_dimensionality=768)
            )
            query_embedding = result.embeddings[0].values

            # Use CloudVectorDB directly in async context to avoid timeout issues
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                use_async = True
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vdb = get_vector_db()
                if vdb is None:
                    return ""
                use_async = False

            chunks = []

            # Priority 1: Use document_ids if provided directly (from node data)
            if document_ids and len(document_ids) > 0:
                print(f"  📚 RAG: Searching in {len(document_ids)} documents from node data")
                if use_async:
                    chunks = await vdb_async.search_documents_by_ids(
                        query_embedding=query_embedding,
                        document_ids=document_ids,
                        n_results=top_k,
                        query_text=query
                    )
                else:
                    chunks = vdb.search_documents_by_ids(
                        query_embedding=query_embedding,
                        document_ids=document_ids,
                        n_results=top_k,
                        query_text=query
                    )
            # Priority 2: If agent_id provided, get documents linked to this agent
            elif agent_id:
                from backend.db import get_async_db
                from backend.db.models import AgentDocument
                from sqlalchemy import select

                async with get_async_db() as session:
                    result_db = await session.execute(
                        select(AgentDocument.document_id)
                        .where(AgentDocument.agent_id == agent_id)
                    )
                    agent_document_ids = [row[0] for row in result_db.fetchall()]

                if agent_document_ids:
                    print(f"  📚 RAG: Searching in {len(agent_document_ids)} documents linked to agent {agent_id}")
                    if use_async:
                        chunks = await vdb_async.search_documents_by_ids(
                            query_embedding=query_embedding,
                            document_ids=agent_document_ids,
                            n_results=top_k,
                            query_text=query
                        )
                    else:
                        chunks = vdb.search_documents_by_ids(
                            query_embedding=query_embedding,
                            document_ids=agent_document_ids,
                            n_results=top_k,
                            query_text=query
                        )
                else:
                    print(f"  ⚠️ RAG: No documents linked to agent {agent_id}")
                    if vdb_async:
                        await vdb_async.close()
                    return ""
            elif self.bot_id:
                # Legacy fallback: search by bot_id
                if use_async:
                    chunks = await vdb_async.search_documents_by_bot(
                        query_embedding=query_embedding,
                        bot_id=self.bot_id,
                        n_results=top_k,
                        query_text=query
                    )
                else:
                    chunks = vdb.search_documents_by_bot(
                        query_embedding=query_embedding,
                        bot_id=self.bot_id,
                        n_results=top_k,
                        query_text=query
                    )
            else:
                if vdb_async:
                    await vdb_async.close()
                return ""

            if not chunks:
                if vdb_async:
                    await vdb_async.close()
                return ""

            # Filter by threshold
            max_distance = 2 * (1 - threshold)
            relevant_chunks = [c for c in chunks if c.get('distance', 2) <= max_distance]

            if not relevant_chunks:
                if vdb_async:
                    await vdb_async.close()
                return ""

            # Format context
            context_parts = []
            for chunk in relevant_chunks:
                source = chunk.get('metadata', {}).get('source', 'Unknown')
                text_content = chunk.get('text', '')
                context_parts.append(f"[{source}] {text_content}")

            # Close async connection
            if vdb_async:
                await vdb_async.close()

            return "\n\n".join(context_parts)

        except Exception as e:
            print(f"  ⚠️ RAG context error: {e}")
            import traceback
            traceback.print_exc()
            # Close async connection on error
            if vdb_async:
                try:
                    await vdb_async.close()
                except:
                    pass
            return ""

    async def _execute_extractor(self, data: dict) -> str:
        """Execute structured extractor"""
        input_var = data.get("inputVariable", "llm_response")
        input_text = str(self.variables.get(input_var, ""))
        schema = data.get("schema", {})

        if not schema:
            return "{}"

        try:
            schema_str = json.dumps(schema, indent=2)
            llm = LLMService(provider="gemini", model="gemini-2.5-flash", config={
                "temperature": 0,
                "system_prompt": f"Extract data from the text according to this schema. Reply with ONLY valid JSON.\n\nSchema:\n{schema_str}"
            }, datacenter=self.datacenter)

            response = await llm.chat([{"role": "user", "content": input_text}])
            result = response.get("content", "{}")

            if data.get("outputVariable"):
                try:
                    self.variables[data["outputVariable"]] = json.loads(result)
                except json.JSONDecodeError:
                    self.variables[data["outputVariable"]] = result

            return result
        except Exception as e:
            return f"Extractor Error: {str(e)}"

    def _execute_response(self, data: dict) -> str:
        """Execute response node"""
        message = data.get("message", "")
        result = self._replace_variables(message)
        print(f"  📤 Response: template='{message[:100]}...', result='{result[:100] if result else '(empty)'}...'")
        return result

    async def _execute_memory_store(self, node: dict, data: dict) -> str:
        """
        Execute memory store node - saves/loads client context.

        Actions:
        - load: Load context from database into variables
        - save: Save variables to database
        - update: Merge new data with existing context
        - clear: Clear context for this session
        """
        action = data.get("action", "load")
        fields = data.get("fields", [])
        session_key = self._replace_variables(data.get("sessionKey", "{{chat_id}}"))

        # Use bot_id + session_key as unique identifier
        memory_key = f"{self.bot_id}:{session_key}"

        try:
            async with get_async_db() as session:
                if action == "load":
                    # Load context from database
                    result = await session.execute(
                        select(BotMemory)
                        .where(BotMemory.bot_id == self.bot_id, BotMemory.session_key == session_key)
                    )
                    memory = result.scalar_one_or_none()

                    if memory and memory.context:
                        stored_context = memory.context
                        # Map stored values to variables
                        for field in fields:
                            key = field.get("key", "")
                            variable = field.get("variable", key)
                            default = field.get("defaultValue", "")
                            self.variables[variable] = stored_context.get(key, default)

                        # Load conversation summary if exists
                        conversation_summary = stored_context.get("conversation_summary", "")
                        if conversation_summary:
                            self.variables["conversation_summary"] = conversation_summary
                            print(f"  Loaded conversation summary")

                        print(f"  Memory loaded for session: {session_key}")
                    else:
                        # No stored context - use defaults
                        for field in fields:
                            variable = field.get("variable", field.get("key", ""))
                            self.variables[variable] = field.get("defaultValue", "")
                        print(f"  No memory found, using defaults")

                    # Default consultant is Sitora
                    if not self.variables.get("consultant_name"):
                        self.variables["consultant_name"] = "Sitora"

                    return "loaded"

                elif action == "save":
                    # Build context from variables
                    context = {}
                    for field in fields:
                        key = field.get("key", "")
                        variable = field.get("variable", key)
                        context[key] = self.variables.get(variable, "")

                    now = datetime.now()

                    # Check if memory exists
                    result = await session.execute(
                        select(BotMemory)
                        .where(BotMemory.bot_id == self.bot_id, BotMemory.session_key == session_key)
                    )
                    memory = result.scalar_one_or_none()

                    if memory:
                        memory.context = context
                        memory.updated_at = now
                    else:
                        memory = BotMemory(
                            id=memory_key,
                            bot_id=self.bot_id,
                            session_key=session_key,
                            context=context,
                            created_at=now,
                            updated_at=now
                        )
                        session.add(memory)

                    await session.flush()
                    print(f"  Memory saved for session: {session_key}")
                    return "saved"

                elif action == "update":
                    # Load existing, merge, save
                    result = await session.execute(
                        select(BotMemory)
                        .where(BotMemory.bot_id == self.bot_id, BotMemory.session_key == session_key)
                    )
                    memory = result.scalar_one_or_none()
                    existing_context = memory.context if memory and memory.context else {}

                    # Merge with new values
                    for field in fields:
                        key = field.get("key", "")
                        variable = field.get("variable", key)
                        new_value = self.variables.get(variable, "")
                        if new_value:  # Only update if not empty
                            existing_context[key] = new_value

                    # Track message count for summarization
                    message_count = existing_context.get("_message_count", 0) + 1
                    existing_context["_message_count"] = message_count

                    # Auto-summarize conversation if message count exceeds threshold
                    if message_count >= SUMMARIZE_AFTER_MESSAGES and message_count % SUMMARIZE_AFTER_MESSAGES == 0:
                        # Get chat history from variables
                        chat_history = self.variables.get("chat_history", "")
                        if chat_history:
                            # Parse chat history into messages
                            messages = []
                            for line in chat_history.split("\n"):
                                if line.startswith("User:"):
                                    messages.append({"role": "user", "content": line[5:].strip()})
                                elif line.startswith("Assistant:"):
                                    messages.append({"role": "assistant", "content": line[10:].strip()})

                            if messages:
                                summary = await summarize_conversation(messages, self.bot_id)
                                if summary:
                                    existing_context["conversation_summary"] = summary
                                    logger.info(f"📝 Auto-summarized conversation for {session_key}")

                    # Detect consultant selection from user input
                    user_input = self.variables.get("user_input", "").lower()
                    male_keywords = ["мужчин", "тимур", "timur", "erkak", "парен", "мальчик", "male", "man"]
                    female_keywords = ["женщин", "ситора", "sitora", "ayol", "девушк", "девочк", "female", "woman", "girl"]

                    if any(kw in user_input for kw in male_keywords):
                        existing_context["consultant_name"] = "Timur"
                        print(f"  👤 User selected: Timur")
                    elif any(kw in user_input for kw in female_keywords):
                        existing_context["consultant_name"] = "Sitora"
                        print(f"  👤 User selected: Sitora")
                    elif not existing_context.get("consultant_name"):
                        existing_context["consultant_name"] = "Sitora"  # Default

                    now = datetime.now()

                    # Upsert memory
                    if memory:
                        memory.context = existing_context
                        memory.updated_at = now
                    else:
                        memory = BotMemory(
                            id=memory_key,
                            bot_id=self.bot_id,
                            session_key=session_key,
                            context=existing_context,
                            created_at=now,
                            updated_at=now
                        )
                        session.add(memory)

                    await session.flush()
                    print(f"  Memory updated for session: {session_key}")
                    return "updated"

                elif action == "clear":
                    result = await session.execute(
                        select(BotMemory)
                        .where(BotMemory.bot_id == self.bot_id, BotMemory.session_key == session_key)
                    )
                    memory = result.scalar_one_or_none()
                    if memory:
                        await session.delete(memory)

                    print(f"  Memory cleared for session: {session_key}")
                    return "cleared"

        except Exception as e:
            print(f"  ⚠️ Memory store error: {e}")
            return f"error: {str(e)}"

        return ""

    def _execute_lead_scoring(self, data: dict) -> str:
        """
        Execute lead scoring node - classifies client as hot/warm/cold.

        Returns the handle ID (hot/warm/cold) for routing.
        Also sets score and temperature variables.
        """
        rules = data.get("rules", {})
        hot_threshold = data.get("hotThreshold", 70)
        warm_threshold = data.get("warmThreshold", 40)
        output_variable = data.get("outputVariable", "lead_score")
        score_variable = data.get("scoreVariable", "lead_temperature")

        score = 0

        # Evaluate hot rules
        hot_rules = rules.get("hot", [])
        for rule in hot_rules:
            condition = rule.get("condition", "")
            weight = rule.get("weight", 0)
            value = rule.get("value", "")

            if self._evaluate_lead_condition(condition, value):
                score += weight
                print(f"  ✅ Lead rule matched: {condition} +{weight}%")

        # If not hot, evaluate warm rules (additive)
        if score < hot_threshold:
            warm_rules = rules.get("warm", [])
            for rule in warm_rules:
                condition = rule.get("condition", "")
                weight = rule.get("weight", 0)
                value = rule.get("value", "")

                if self._evaluate_lead_condition(condition, value):
                    score += weight
                    print(f"  ✅ Lead rule matched: {condition} +{weight}%")

        # Determine temperature
        if score >= hot_threshold:
            temperature = "hot"
        elif score >= warm_threshold:
            temperature = "warm"
        else:
            temperature = "cold"

        # Set variables
        self.variables[output_variable] = score
        self.variables[score_variable] = temperature

        print(f"  🌡️  Lead score: {score}% -> {temperature}")

        return temperature  # Return handle ID for routing

    def _evaluate_lead_condition(self, condition: str, value: str) -> bool:
        """Evaluate a single lead scoring condition"""

        if condition == "has_phone":
            # Check if client_phone variable is set and not empty
            phone = self.variables.get("client_phone", "")
            return bool(phone and len(str(phone)) >= 9)

        elif condition == "has_name":
            # Check if client_name variable is set
            name = self.variables.get("client_name", "")
            return bool(name and len(str(name)) >= 2)

        elif condition == "said_want":
            # Check if user input contains "want" indicators
            user_input = self.variables.get("user_input", "").lower()
            want_indicators = [
                "хочу", "хохлайман", "xohlayman", "xoyman", "want", "kerak",
                "olmoqchiman", "sotib olaman", "buyurtma", "zakaz", "заказ"
            ]
            return any(indicator in user_input for indicator in want_indicators)

        elif condition == "response_time":
            # Check response time (requires last_message_time in variables)
            try:
                max_minutes = int(value) if value else 5
                last_time = self.variables.get("last_message_time")
                if last_time:
                    from datetime import datetime
                    last_dt = datetime.fromisoformat(last_time)
                    now = datetime.now()
                    diff_minutes = (now - last_dt).total_seconds() / 60
                    return diff_minutes <= max_minutes
            except Exception:
                pass
            return False

        elif condition == "custom":
            # Custom condition - check if the value exists in variables and is truthy
            return bool(self.variables.get(value, False))

        return False

    async def _execute_order_collector(self, data: dict) -> str:
        """
        Execute order collector node.

        Collects order data from variables, calculates delivery,
        creates order, and sends notification to Telegram channel.

        Returns "success" or "payment_required" for routing.
        """
        from backend.services.order_notification_service import (
            get_order_notification_service,
            OrderData,
            DeliveryType
        )
        from backend.services.payment_service import get_payment_service

        try:
            # Get order notification service
            notification_service = get_order_notification_service()
            payment_service = get_payment_service()

            # Get variable values
            customer_name = str(self.variables.get(
                data.get("customerNameVar", "client_name"), ""
            ))
            customer_phone = str(self.variables.get(
                data.get("customerPhoneVar", "client_phone"), ""
            ))
            delivery_address = str(self.variables.get(
                data.get("deliveryAddressVar", "delivery_address"), ""
            ))
            product_name = str(self.variables.get(
                data.get("productNameVar", "product_name"), ""
            ))
            product_quantity = int(self.variables.get(
                data.get("productQuantityVar", "product_quantity"), 1
            ) or 1)
            product_price = int(self.variables.get(
                data.get("productPriceVar", "product_price"), 0
            ) or 0)

            # Telegram config
            channel_id = data.get("telegramChannelId", "")
            bot_token = data.get("telegramBotToken", "")

            # Determine delivery type from address
            delivery_type = notification_service.determine_delivery_type(delivery_address)

            # Calculate delivery price
            delivery_price = notification_service.calculate_delivery_price(delivery_type)

            # Total price
            total_price = (product_price * product_quantity) + delivery_price

            # Check if payment is required
            # alwaysRequirePayment = True means ALL orders need prepayment (including Tashkent)
            # requirePaymentForRegion = True means only region orders need prepayment
            always_require = data.get("alwaysRequirePayment", False)
            require_for_region = data.get("requirePaymentForRegion", True)

            if always_require:
                payment_required = True  # All orders need payment
            elif require_for_region:
                payment_required = notification_service.is_payment_required(delivery_type)  # Only regions
            else:
                payment_required = False

            # Get Telegram user info from variables
            telegram_user_id = str(self.variables.get("telegram_user_id", self.variables.get("chat_id", "")))
            telegram_username = str(self.variables.get("telegram_username", ""))

            # Create order in database
            order_id = None
            if self.user_id and self.bot_id:
                try:
                    order_id = payment_service.create_order(
                        user_id=self.user_id,
                        bot_id=self.bot_id,
                        telegram_user_id=telegram_user_id,
                        amount=total_price,
                        telegram_username=telegram_username,
                        customer_name=customer_name,
                        customer_phone=customer_phone,
                        product_name=product_name,
                        product_quantity=product_quantity,
                        delivery_address=delivery_address,
                    )
                    print(f"  📦 Order created: {order_id}")
                except Exception as e:
                    print(f"  ⚠️ Failed to create order in DB: {e}")

            # Create OrderData object
            order = OrderData(
                customer_name=customer_name,
                customer_phone=customer_phone,
                delivery_address=delivery_address,
                delivery_type=delivery_type,
                product_name=product_name,
                product_quantity=product_quantity,
                product_price=product_price,
                delivery_price=delivery_price,
                total_price=total_price,
                payment_required=payment_required,
                order_id=order_id,
                payment_status="pending" if payment_required else "not_required",
                telegram_user_id=telegram_user_id,
                telegram_username=telegram_username,
            )

            # Send notification to Telegram channel
            if channel_id:
                result = await notification_service.send_to_channel(
                    order=order,
                    channel_id=channel_id,
                    bot_token=bot_token if bot_token else None
                )
                if result.get("success"):
                    print(f"  ✅ Order notification sent to channel {channel_id}")
                else:
                    print(f"  ⚠️ Failed to send notification: {result.get('error')}")
            else:
                print("  ⚠️ No Telegram channel configured, skipping notification")

            # Set output variables
            if data.get("orderIdVar"):
                self.variables[data["orderIdVar"]] = order_id or ""
            if data.get("deliveryTypeVar"):
                self.variables[data["deliveryTypeVar"]] = delivery_type.value
            if data.get("deliveryPriceVar"):
                self.variables[data["deliveryPriceVar"]] = delivery_price
            if data.get("totalPriceVar"):
                self.variables[data["totalPriceVar"]] = total_price
            if data.get("paymentRequiredVar"):
                self.variables[data["paymentRequiredVar"]] = payment_required

            # Generate payment link if needed
            if payment_required and order_id:
                payment_links = payment_service.generate_payment_links(
                    order_id=order_id,
                    amount_som=total_price
                )
                self.variables["payment_link_payme"] = payment_links.get("payme", "")
                self.variables["payment_link_click"] = payment_links.get("click", "")
                self.variables["order_id"] = order_id
                print(f"  💳 Payment links generated for order {order_id}")

            print(f"  🛒 Order collected: {customer_name}, {product_name}, delivery={delivery_type.value}, payment_required={payment_required}")

            # Return handle for routing
            return "payment_required" if payment_required else "success"

        except Exception as e:
            logger.error(f"Order collector error: {e}")
            print(f"  ❌ Order collector error: {e}")
            return "success"  # Default to success on error

    async def _execute_agent_router(self, data: dict) -> str:
        """
        Execute AgentRouter node.

        Single agent node - processes messages through configured inline agent.
        Simpler than multi-agent orchestration.

        Returns the agent response.
        """
        try:
            # Get single inline agent from node config (new format)
            agent = data.get("agent")
            output_variable = data.get("outputVariable", "agent_response")

            if not agent:
                print("  ⚠️ AgentRouter: No agent configured")
                self.variables[output_variable] = ""
                return ""

            # Get agent settings
            provider = agent.get("provider", "gemini")
            model = agent.get("model", "gemini-2.5-flash")
            temperature = agent.get("temperature", 0.4)
            max_tokens = max(agent.get("max_tokens", 4096), 4096)
            system_prompt = agent.get("system_prompt", "")
            use_rag = agent.get("use_rag", False)
            rag_top_k = agent.get("rag_top_k", 3)
            variable_keys = agent.get("variables", [])
            memory_var_keys = agent.get("memory_variables", [])

            user_id = self.variables.get("user_id", 0)
            user_input = self.variables.get("user_input", "")

            # Build system prompt with variables
            enhanced_prompt = system_prompt

            # Add bot variables if selected
            if variable_keys:
                bot_variables = await self._load_bot_variables_dict()
                var_sections = []
                for key in variable_keys:
                    if key in bot_variables and bot_variables[key]:
                        var_sections.append(f"## {key.title()}\n{bot_variables[key]}")
                if var_sections:
                    enhanced_prompt += "\n\n" + "\n\n".join(var_sections)

            # Add memory variables if selected
            if memory_var_keys:
                memory_variables = await self._load_memory_variables()
                mem_items = []
                for key in memory_var_keys:
                    if key in memory_variables and memory_variables[key]:
                        mem_items.append(f"- {key}: {memory_variables[key]}")
                if mem_items:
                    enhanced_prompt += f"\n\n## Client Info\n" + "\n".join(mem_items)

            # Add RAG context if enabled
            if use_rag:
                agent_id = agent.get("id")
                rag_document_ids = agent.get("rag_document_ids", [])
                rag_context = await self._get_rag_context(
                    user_input,
                    rag_top_k,
                    agent_id=agent_id,
                    document_ids=rag_document_ids
                )
                if rag_context:
                    enhanced_prompt += f"\n\n## Knowledge Base\n{rag_context}"

            # Parse chat history from bot_messages (loaded earlier)
            chat_history = self.variables.get("chat_history", "")
            history_messages = []
            if chat_history:
                limited_history = chat_history[-4000:] if len(chat_history) > 4000 else chat_history
                for line in limited_history.split("\n"):
                    line = line.strip()
                    if line.startswith("User:"):
                        history_messages.append({"role": "user", "content": line[5:].strip()})
                    elif line.startswith("Assistant:"):
                        history_messages.append({"role": "assistant", "content": line[10:].strip()})

            # Remove duplicate: if history ends with current user_input
            if history_messages and history_messages[-1].get("role") == "user" and history_messages[-1].get("content") == user_input:
                history_messages = history_messages[:-1]

            # Current message (separate from history)
            current_messages = [{"role": "user", "content": user_input}]

            # Get media attachments from variables (image/audio from Instagram)
            media_attachments = self.variables.get("_media_attachments", None)

            # Call LLM with history passed separately
            llm_service = LLMService(
                provider=provider,
                model=model,
                config={
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "system_prompt": enhanced_prompt
                },
                datacenter=self.datacenter
            )

            result = await llm_service.chat(
                messages=current_messages,
                history=history_messages if history_messages else None,
                media_attachments=media_attachments
            )

            if result.get("type") == "error":
                response_content = f"Xatolik: {result.get('content', 'Unknown error')}"
            else:
                response_content = result.get("content", "")

            # Save response to variable
            self.variables[output_variable] = response_content
            # ALSO copy to synthesized_response for universal Response node (single-intent flows)
            # In multi-intent flows, ResponseSynthesizer will overwrite this with combined response
            self.variables["synthesized_response"] = response_content
            self.variables["_last_agent_id"] = agent.get("id", "")

            print(f"  🤖 AgentRouter: agent={agent.get('name', 'Unknown')}, provider={provider}/{model}")
            print(f"     ✍️ Saved to '{output_variable}' and 'synthesized_response': '{response_content[:150] if response_content else '(empty)'}...'")

            # Track usage
            try:
                from backend.services.usage_tracker import get_usage_tracker
                tracker = get_usage_tracker()
                await tracker.log_llm_chat(
                    user_id=user_id,
                    bot_id=self.bot_id,
                    model=model,
                    input_tokens=result.get("usage", {}).get("prompt_tokens", 0),
                    output_tokens=result.get("usage", {}).get("completion_tokens", 0),
                    prompt_preview=f"[AgentRouter:{agent.get('name', 'agent')}] {user_input[:80]}"
                )
            except Exception as e:
                print(f"  ⚠️ Usage tracking error: {e}")

            return response_content

        except Exception as e:
            logger.error(f"AgentRouter error: {e}")
            print(f"  ❌ AgentRouter error: {e}")
            return f"Error in agent: {str(e)}"

    async def _execute_classifier(self, data: dict) -> str:
        """
        Execute Classifier node (multi-intent support).

        Classifies user intent using LLM with custom instructions.
        ALWAYS returns JSON array format: [{type, query}, ...]
        Supports both single-intent and multi-intent classification.
        Saves result to output variable for use in Condition node.
        Does NOT route by itself - Condition node handles routing.
        """
        try:
            provider = data.get("provider", "gemini")
            model = data.get("model", "gemini-2.0-flash")
            temperature = data.get("temperature", 0.1)
            instructions = data.get("instructions", "")
            output_variable = data.get("outputVariable", "output_parsed")

            user_input = self.variables.get("user_input", "")

            if not instructions:
                print(f"  ⚠️ Classifier: No instructions provided")
                self.variables[output_variable] = {
                    "classification": "unknown",
                    "classifications": [{"type": "unknown", "query": user_input}]
                }
                self.variables["classification"] = "unknown"
                self.variables["classifications"] = [{"type": "unknown", "query": user_input}]
                return ""

            # Build system prompt with multi-intent support
            system_prompt = f"""{instructions}

IMPORTANT: ALWAYS return a JSON array, even for single intent:
[
  {{"type": "intent_type", "query": "extracted question"}}
]

For multiple intents, return multiple objects:
[
  {{"type": "intent_type_1", "query": "extracted sub-question 1"}},
  {{"type": "intent_type_2", "query": "extracted sub-question 2"}}
]

Examples:
- "Какая цена на спрей?" → [{{"type":"product_expert","query":"Какая цена на спрей?"}}]
- "Какая цена на спрей? Есть акции?" → [{{"type":"product_expert","query":"Какая цена на спрей?"}},{{"type":"promo_expert","query":"Есть акции?"}}]

Respond with ONLY the JSON array, nothing else."""

            # Call LLM using chat()
            llm_service = LLMService(
                provider=provider,
                model=model,
                config={
                    "temperature": temperature,
                    "max_tokens": 500,  # Increased for multi-intent responses
                    "system_prompt": system_prompt
                },
                datacenter=self.datacenter
            )
            result = await llm_service.chat(
                messages=[{"role": "user", "content": user_input}]
            )

            response_text = result.get("content", "").strip()

            # Remove markdown code blocks if present
            if response_text.startswith("```"):
                response_text = response_text.strip("`").strip()
                if response_text.startswith("json"):
                    response_text = response_text[4:].strip()

            # Parse JSON array (ALWAYS expected)
            try:
                classifications = json.loads(response_text)
                if not isinstance(classifications, list):
                    # Fallback: if LLM returned single object, wrap it
                    classifications = [classifications]

                # Ensure valid format
                if len(classifications) == 0:
                    raise ValueError("Empty classifications array")

                # Validate each classification has required fields
                for i, cls in enumerate(classifications):
                    if not isinstance(cls, dict):
                        raise ValueError(f"Classification {i} is not an object")
                    if "type" not in cls:
                        raise ValueError(f"Classification {i} missing 'type' field")
                    if "query" not in cls:
                        # Default to full user input if query not provided
                        cls["query"] = user_input

                # Store results
                self.variables[output_variable] = {
                    "classification": classifications[0]["type"],  # First for backward compat
                    "classifications": classifications  # Full array
                }
                self.variables["classification"] = classifications[0]["type"]
                self.variables["classifications"] = classifications

                print(f"  🎯 Classifier: Detected {len(classifications)} intent(s)")
                for i, cls in enumerate(classifications):
                    print(f"     [{i+1}] {cls['type']}: {cls['query'][:50]}...")

                # Track usage
                try:
                    from backend.services.usage_tracker import get_usage_tracker
                    tracker = get_usage_tracker()
                    await tracker.log_llm_chat(
                        user_id=self.variables.get("user_id", 0),
                        bot_id=self.bot_id,
                        model=model,
                        input_tokens=result.get("input_tokens", 0),
                        output_tokens=result.get("output_tokens", 0),
                        prompt_preview=f"[Classifier] {user_input[:50]}"
                    )
                except Exception as e:
                    print(f"  ⚠️ Usage tracking error: {e}")

                return classifications[0]["type"]

            except (json.JSONDecodeError, ValueError, KeyError) as e:
                # Fallback: treat entire response as single intent type
                print(f"  ⚠️ Classifier: JSON parse error, using fallback: {e}")
                fallback_type = response_text.strip('"\'')
                self.variables[output_variable] = {
                    "classification": fallback_type,
                    "classifications": [{"type": fallback_type, "query": user_input}]
                }
                self.variables["classification"] = fallback_type
                self.variables["classifications"] = [{"type": fallback_type, "query": user_input}]
                return fallback_type

        except Exception as e:
            logger.error(f"Classifier error: {e}")
            print(f"  ❌ Classifier error: {e}")
            self.variables[data.get("outputVariable", "output_parsed")] = {
                "classification": "error",
                "classifications": [{"type": "error", "query": user_input}]
            }
            self.variables["classification"] = "error"
            self.variables["classifications"] = [{"type": "error", "query": user_input}]
            return "error"

    def _execute_condition(self, data: dict):
        """
        Execute Condition node (multi-intent support).

        Evaluates JavaScript-like expressions against variables.
        ALWAYS processes classifications array from classifier.

        Returns:
            - Single string: route to ONE branch (single intent)
            - List[dict]: route to MULTIPLE branches in parallel (multi-intent)
        """
        try:
            branches = data.get("branches", [])
            default_branch_id = data.get("defaultBranchId", "")
            input_variable = data.get("inputVariable", "output_parsed")

            if not branches:
                print(f"  ⚠️ Condition: No branches defined")
                return default_branch_id or "default"

            # Get classifier output (ALWAYS an array)
            classifier_output = self.variables.get(input_variable, {})
            classifications = classifier_output.get("classifications", [])

            if len(classifications) == 0:
                print(f"  ⚠️ Condition: No classifications found")
                return default_branch_id or "default"

            # Collect ALL matching branches for all classifications
            matched_branches = []
            for classification in classifications:
                class_type = classification.get("type")

                # Find matching branch for this classification type
                for branch in branches:
                    branch_id = branch.get("id", "")
                    branch_name = branch.get("name", "")
                    expression = branch.get("expression", "").strip()

                    if not expression:
                        continue

                    # Create temporary variables object with current classification
                    temp_variables = self.variables.copy()
                    temp_variables[input_variable] = {
                        "classification": class_type,
                        "classifications": classifications
                    }
                    temp_variables["classification"] = class_type

                    # Evaluate expression with temporary variables
                    eval_context = {"input": temp_variables}

                    try:
                        result = self._evaluate_expression(expression, eval_context)

                        if result:
                            print(f"  ✓ Condition: '{branch_name}' matched for '{class_type}' (expr: {expression[:50]})")
                            matched_branches.append({
                                "branch_id": branch_id,
                                "classification": classification
                            })
                            break  # Each classification matches only one branch

                    except Exception as eval_error:
                        print(f"  ⚠️ Condition: Expression error in '{branch_name}': {eval_error}")
                        continue

            # Return format based on count
            if len(matched_branches) == 0:
                print(f"  → Condition: No matches, using default branch")
                return default_branch_id or branches[-1].get("id", "default")
            elif len(matched_branches) == 1:
                # Single branch - return as string for normal routing
                print(f"  → Condition: Single intent routing")
                return matched_branches[0]["branch_id"]
            else:
                # Multiple branches - return list for parallel execution
                print(f"  🔀 Condition: Multi-intent detected, {len(matched_branches)} branches for parallel execution")
                return matched_branches

        except Exception as e:
            logger.error(f"Condition error: {e}")
            print(f"  ❌ Condition error: {e}")
            return data.get("defaultBranchId", "default")

    async def _execute_response_synthesizer(self, data: dict) -> str:
        """
        Synthesize multiple agent responses into coherent answer.
        Skips synthesis if only one response (skipIfSingle=true).
        """
        try:
            input_variable = data.get("inputVariable", "parallel_responses")
            output_variable = data.get("outputVariable", "synthesized_response")
            skip_if_single = data.get("skipIfSingle", True)
            provider = data.get("provider", "gemini")
            model = data.get("model", "gemini-2.5-flash")
            temperature = data.get("temperature", 0.3)
            max_tokens = data.get("maxTokens", 1024)

            responses = self.variables.get(input_variable, [])

            # If no parallel_responses (single-intent flow), synthesized_response already set by AgentRouter
            # Don't overwrite it!
            if len(responses) == 0:
                existing_response = self.variables.get(output_variable, "")
                print(f"  ✨ Synthesis: No parallel responses (single-intent flow), keeping existing '{output_variable}': '{existing_response[:100] if existing_response else '(empty)'}...'")
                return existing_response

            # Skip synthesis if only one response
            if skip_if_single and len(responses) == 1:
                result = responses[0].get("response", "")
                self.variables[output_variable] = result
                print(f"  ✨ Synthesis skipped: single response saved to '{output_variable}': '{result[:100] if result else '(empty)'}...'")
                return result

            # Build synthesis prompt
            agent_responses_text = "\n\n".join([
                f"Sub-question: {r['query']}\nAgent response: {r['response']}"
                for r in responses if r.get('success')
            ])

            if not agent_responses_text:
                self.variables[output_variable] = "Извините, произошла ошибка при обработке запроса."
                return self.variables[output_variable]

            # Build list of sub-questions for checklist
            sub_questions = [r['query'] for r in responses if r.get('success')]
            checklist = "\n".join([f"  ✓ {q}" for q in sub_questions])

            # Default synthesis prompt includes BOTH original question AND agent responses
            default_synthesis_prompt = f"""You are a response synthesizer for a sales chatbot. Multiple specialized agents answered different parts of the customer's question.

Your task is to combine all agent responses into ONE coherent, natural answer that sounds like it came from a single person.

CRITICAL RULES:

1. **ANSWER ALL SUB-QUESTIONS**: The customer asked multiple questions. You MUST include information for EACH of these:
{checklist}

2. **Natural Conversation**: Write as if you are a helpful sales assistant responding directly to the customer
3. **Do NOT mention agents**: Never say "our product expert said..." or "according to our specialists"
4. **Combine smoothly**: Merge all responses into a flowing, coherent answer
5. **Include ALL information**: Do NOT skip any agent's response - each agent answered a different part of the question
6. **If agent refused incorrectly**: If an agent said "I can't help" but another agent DID provide useful info, focus on the useful info and ignore the refusal
7. **Match language**: Respond in the SAME language as the customer's original question (Russian/Uzbek)
8. **Maintain tone**: Keep a friendly, professional sales tone

VERIFICATION CHECKLIST (use this before responding):
- [ ] Did I include information about the product (if customer asked)?
- [ ] Did I explain the promotion/discount (if customer asked)?
- [ ] Did I start the order process (if customer wants to order)?
- [ ] Did I address EVERY sub-question from the list above?

ORIGINAL USER QUESTION: {self.variables.get('user_input', '')}

AGENT RESPONSES (you MUST use information from ALL of these):
{agent_responses_text}

Now synthesize these responses into a single, natural answer that addresses ALL sub-questions:"""

            system_prompt = data.get("synthesisPrompt", default_synthesis_prompt)

            # Call LLM
            llm_service = LLMService(
                provider=provider,
                model=model,
                config={
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "system_prompt": system_prompt
                },
                datacenter=self.datacenter
            )

            result = await llm_service.chat(
                messages=[{"role": "user", "content": "Synthesize the responses above."}]
            )

            synthesized = result.get("content", "").strip()
            self.variables[output_variable] = synthesized
            print(f"  ✨ Synthesized response saved to '{output_variable}': '{synthesized[:100] if synthesized else '(empty)'}...'")

            # Track usage
            try:
                from backend.services.usage_tracker import get_usage_tracker
                tracker = get_usage_tracker()
                await tracker.log_llm_chat(
                    user_id=self.variables.get("user_id", 0),
                    bot_id=self.bot_id,
                    model=model,
                    input_tokens=result.get("input_tokens", 0),
                    output_tokens=result.get("output_tokens", 0),
                    prompt_preview=f"[Synthesizer] {len(responses)} responses"
                )
            except Exception as e:
                print(f"  ⚠️ Usage tracking error: {e}")

            print(f"  ✨ Synthesized {len(responses)} responses into final answer")
            return synthesized

        except Exception as e:
            logger.error(f"ResponseSynthesizer error: {e}")
            print(f"  ❌ Synthesis error: {e}")
            # Fallback: concatenate responses
            responses = self.variables.get(input_variable, [])
            fallback = "\n\n".join([r.get("response", "") for r in responses if r.get("success")])
            self.variables[output_variable] = fallback if fallback else "Произошла ошибка."
            return self.variables[output_variable]

    def _evaluate_expression(self, expression: str, context: dict) -> bool:
        """
        Safely evaluate a JavaScript-like expression.

        Supports:
        - input.variable == 'value'
        - input.variable != 'value'
        - input.variable > number
        - input.variable < number
        - input.variable.nested == 'value'
        """
        import re

        # Replace JavaScript-style operators
        expression = expression.replace("===", "==").replace("!==", "!=")

        # Handle nested property access (input.foo.bar -> context lookup)
        def resolve_property(match):
            path = match.group(0)
            parts = path.split(".")
            value = context
            try:
                for part in parts:
                    if isinstance(value, dict):
                        value = value.get(part)
                    else:
                        return "None"
                return repr(value) if isinstance(value, str) else str(value)
            except:
                return "None"

        # Find property access patterns (input.xxx.yyy)
        expression = re.sub(r'input(?:\.[a-zA-Z_][a-zA-Z0-9_]*)+', resolve_property, expression)

        # Allowed names for eval (very restricted for security)
        allowed_names = {
            "True": True,
            "False": False,
            "None": None,
            "true": True,
            "false": False,
            "null": None
        }

        try:
            # Use eval with restricted namespace
            result = eval(expression, {"__builtins__": {}}, allowed_names)
            return bool(result)
        except Exception as e:
            print(f"  ⚠️ Expression eval failed: {expression} -> {e}")
            return False

    def _replace_variables(self, text: str) -> str:
        """Replace {{variable}} placeholders with actual values"""
        if not text:
            return text

        for key, value in self.variables.items():
            text = text.replace(f"{{{{{key}}}}}", str(value))

        return text


# ============================================
# Endpoints
# ============================================

@router.post("/{bot_id}/test", response_model=TestResponse)
async def test_bot(bot_id: str, data: TestRequest, user: dict = Depends(get_current_user)):
    """Test a bot with a message"""
    async with get_async_db() as session:
        # Get bot and flow
        result = await session.execute(
            select(BotFlow)
            .join(Bot, BotFlow.bot_id == Bot.id)
            .where(Bot.id == bot_id, Bot.user_id == user["id"])
        )
        flow = result.scalar_one_or_none()
        if not flow:
            raise HTTPException(status_code=404, detail="Bot or flow not found")

        nodes = flow.nodes or []
        edges = flow.edges or []
        variables = flow.variables or {}

    executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id, datacenter=user.get("datacenter"))
    response = await executor.execute(data.message, user["id"])

    return {
        "response": response,
        "trace": executor.trace
    }


@router.post("/{bot_id}/chat", response_model=ChatResponse)
async def chat_with_bot(bot_id: str, data: ChatRequest, user: dict = Depends(get_current_user)):
    """Chat with a published bot"""

    # Parse Instagram context: extract clean user text and operator history
    raw_message = data.message
    clean_user_text = raw_message
    instagram_context = ""

    if "[YANGI XABAR" in raw_message:
        # Instagram bot sent: [SUHBAT TARIXI]\n...\n[YANGI XABAR]\n{actual text}
        parts = raw_message.split("[YANGI XABAR")
        instagram_context = parts[0].strip()  # operator/chat history from Instagram screen
        after_marker = parts[1] if len(parts) > 1 else ""
        # Remove the closing part of the marker (e.g. " - shunga javob ber]")
        if "]" in after_marker:
            clean_user_text = after_marker.split("]", 1)[1].strip()
        else:
            clean_user_text = after_marker.strip()
        print(f"  📱 Instagram context: {len(instagram_context)} chars, clean text: {clean_user_text[:80]}")

    # PHASE 1: Read data and save user message (short transaction)
    async with get_async_db() as session:
        # Get bot
        result = await session.execute(
            select(Bot).where(Bot.id == bot_id)
        )
        bot = result.scalar_one_or_none()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get flow
        result = await session.execute(
            select(BotFlow).where(BotFlow.bot_id == bot_id)
        )
        flow = result.scalar_one_or_none()
        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        # Get or create conversation
        conversation_id = data.conversation_id
        is_new_conversation = False
        now = datetime.now()
        if not conversation_id:
            is_new_conversation = True
            conversation_id = str(uuid.uuid4())
            conversation = BotConversation(
                id=conversation_id,
                session_id=conversation_id,
                bot_id=bot_id,
                user_id=user["id"],
                created_at=now,
                updated_at=now
            )
            session.add(conversation)
            await session.flush()
            conv_id = conversation.id
        else:
            # Get existing conversation's UUID
            result = await session.execute(
                select(BotConversation.id)
                .where(BotConversation.session_id == conversation_id)
            )
            conv_id = result.scalar_one_or_none()
            if not conv_id:
                # Create new if not found
                new_conv_id = str(uuid.uuid4())
                conversation = BotConversation(
                    id=new_conv_id,
                    session_id=conversation_id,
                    bot_id=bot_id,
                    user_id=user["id"],
                    created_at=now,
                    updated_at=now
                )
                session.add(conversation)
                await session.flush()
                conv_id = conversation.id

        # Build media metadata for DB storage (audit trail, no raw bytes)
        media_metadata = None
        if data.media_attachments:
            media_metadata = {
                "attachments": [
                    {
                        "media_type": att.media_type,
                        "mime_type": att.mime_type,
                        "file_size": att.file_size,
                    }
                    for att in data.media_attachments
                ]
            }

        # Save CLEAN user message (not the full [SUHBAT TARIXI] blob)
        user_msg = BotMessage(
            conversation_id=conv_id,
            role="user",
            content=clean_user_text,
            message_metadata=media_metadata,
            created_at=now
        )
        session.add(user_msg)
        await session.flush()
        user_message_id = user_msg.id

        # Load chat history from previous messages (including intent_type)
        result = await session.execute(
            select(BotMessage)
            .where(BotMessage.conversation_id == conv_id)
            .order_by(BotMessage.created_at.asc())
        )
        messages = result.scalars().all()

        # Get previous intent from last USER message (not assistant!)
        # This way even if LLM failed to respond, we still have the intent
        previous_intent = None
        for msg in reversed(messages[:-1]):  # Exclude current user message
            if msg.role == "user" and msg.intent_type:
                previous_intent = msg.intent_type
                break

        # Extract data before closing connection
        nodes = flow.nodes or []
        edges = flow.edges or []
        variables = flow.variables or {}

        # Build chat_history string
        chat_history_lines = []
        for msg in messages:
            role = "User" if msg.role == "user" else "Assistant"
            chat_history_lines.append(f"{role}: {msg.content}")
        chat_history = "\n".join(chat_history_lines)

    # PHASE 2: Execute flow and process payments (no DB lock)
    variables["chat_history"] = chat_history
    variables["chat_id"] = conversation_id
    variables["_previous_intent"] = previous_intent  # Pass to orchestrator

    # Pass media attachments for multimodal LLM (image/audio from Instagram)
    if data.media_attachments:
        variables["_media_attachments"] = [
            att.model_dump() for att in data.media_attachments
        ]

    # Pass Instagram operator context separately (for first message when bot takes over)
    if instagram_context:
        variables["instagram_context"] = instagram_context

    executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id, datacenter=user.get("datacenter"))
    response = await executor.execute(clean_user_text, user["id"])

    # Get intent from orchestrator (saved in executor.variables)
    current_intent = executor.variables.get("_last_intent", None)

    # Process payment markers [PAYMENT:product:amount] -> actual links
    if response and "[PAYMENT:" in response:
        response = await process_payment_markers(
            response=response,
            bot_id=bot_id,
            user_id=user["id"],
            conversation_id=conversation_id
        )

    # PHASE 3: Update user message with intent + save assistant response
    async with get_async_db() as session:
        now = datetime.now()

        # Update USER message with intent_type (so next time we read from user row)
        if current_intent and user_message_id:
            await session.execute(
                update(BotMessage)
                .where(BotMessage.id == user_message_id)
                .values(intent_type=current_intent)
            )

        # Save assistant message with intent_type
        assistant_msg = BotMessage(
            conversation_id=conv_id,
            role="assistant",
            content=response,
            intent_type=current_intent,
            created_at=now
        )
        session.add(assistant_msg)

        # Update conversation
        await session.execute(
            update(BotConversation)
            .where(BotConversation.session_id == conversation_id)
            .values(updated_at=now)
        )

    return {
        "response": response,
        "conversation_id": conversation_id
    }


@router.get("/{bot_id}/conversations")
async def get_conversations(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot conversations"""
    async with get_async_db() as session:
        result = await session.execute(
            select(BotConversation)
            .join(Bot, BotConversation.bot_id == Bot.id)
            .where(Bot.id == bot_id, Bot.user_id == user["id"])
            .order_by(BotConversation.updated_at.desc())
        )
        conversations = result.scalars().all()
        return [
            {
                "id": c.id,
                "session_id": c.session_id,
                "bot_id": c.bot_id,
                "user_id": c.user_id,
                "variables": c.variables,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "updated_at": c.updated_at.isoformat() if c.updated_at else None
            }
            for c in conversations
        ]


@router.get("/conversations/{conversation_id}/messages")
async def get_messages(conversation_id: str, user: dict = Depends(get_current_user)):
    """Get conversation messages"""
    async with get_async_db() as session:
        # Verify access
        result = await session.execute(
            select(BotConversation)
            .join(Bot, BotConversation.bot_id == Bot.id)
            .where(BotConversation.session_id == conversation_id, Bot.user_id == user["id"])
        )
        conversation = result.scalar_one_or_none()
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")

        result = await session.execute(
            select(BotMessage)
            .where(BotMessage.conversation_id == conversation.id)
            .order_by(BotMessage.created_at.asc())
        )
        messages = result.scalars().all()
        return [
            {
                "id": m.id,
                "conversation_id": m.conversation_id,
                "role": m.role,
                "content": m.content,
                "node_id": m.node_id,
                "intent_type": m.intent_type,
                "metadata": m.metadata,
                "created_at": m.created_at.isoformat() if m.created_at else None
            }
            for m in messages
        ]
