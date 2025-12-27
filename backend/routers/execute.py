"""
Execute Router - Bot execution and chat endpoints
"""

import json
import uuid
import time
from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from backend.database import get_db
from backend.dependencies import get_current_user
from backend.services.llm_service import LLMService, AVAILABLE_TOOLS
from backend.routers.chat_ai import execute_tool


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


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None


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

    def __init__(self, nodes: List[dict], edges: List[dict], variables: Dict[str, Any] = None, bot_id: str = None):
        self.nodes = {n["id"]: n for n in nodes}
        self.edges = edges
        self.variables = variables or {}
        self.bot_id = bot_id  # For RAG document filtering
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

        return ""

    async def _execute_llm(self, data: dict) -> str:
        """Execute LLM generation node with optional tools"""
        try:
            provider = data.get("provider", "gemini")
            model = data.get("model", "gemini-2.5-flash")
            temperature = data.get("temperature", 0.7)
            system_prompt = self._replace_variables(data.get("systemPrompt", ""))
            enable_tools = data.get("enableTools", False)
            tool_ids = data.get("tools", [])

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

            # Add chat history for conversation context
            chat_history = self.variables.get("chat_history", "")
            if chat_history:
                system_prompt = f"""{system_prompt}

{chat_history}
Use the chat history above to maintain context and provide coherent responses."""
                print(f"  💬 Using chat history")

            # Get enabled tool IDs
            enabled_tools = tool_ids if enable_tools and tool_ids else None

            llm = LLMService(
                provider=provider,
                model=model,
                config={
                    "temperature": temperature,
                    "max_tokens": data.get("maxTokens", 2048),
                    "system_prompt": system_prompt
                }
            )

            messages = [{"role": "user", "content": self.variables.get("user_input", "")}]
            response = await llm.chat(messages, enabled_tools=enabled_tools)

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
                from backend.services.usage_tracker import get_usage_tracker, UsageType
                tracker = get_usage_tracker()
                tracker.log_llm_chat(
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

            return result
        except Exception as e:
            import traceback
            traceback.print_exc()
            return f"LLM Error: {str(e)}"

    async def _execute_router(self, data: dict) -> str:
        """Execute semantic router node"""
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
            })

            response = await llm.chat([{"role": "user", "content": user_input}])
            classified = response.get("content", "").strip()

            # Find matching route
            for route in routes:
                if route["name"].lower() in classified.lower():
                    return route["id"]

            return data.get("fallbackRoute", routes[0]["id"] if routes else "fallback")
        except Exception:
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
        """Execute API action node"""
        import aiohttp

        method = data.get("method", "GET")
        url = self._replace_variables(data.get("url", ""))
        body = self._replace_variables(data.get("body", ""))

        try:
            async with aiohttp.ClientSession() as session:
                kwargs = {"headers": {"Content-Type": "application/json"}}
                if body and method in ["POST", "PUT"]:
                    kwargs["json"] = json.loads(body)

                async with getattr(session, method.lower())(url, **kwargs) as resp:
                    result = await resp.text()
                    if data.get("outputVariable"):
                        self.variables[data["outputVariable"]] = result
                    return result
        except Exception as e:
            return f"API Error: {str(e)}"

    async def _auto_rag_search(self) -> str:
        """
        Automatically search bot's documents for relevant context.
        Called by LLM node if bot has documents.
        """
        try:
            from backend.vector_db import get_vector_db
            from backend.database import get_db
            import google.genai as genai
            import os

            user_id = self.variables.get("user_id", 0)
            print(f"  🔍 Auto-RAG: bot_id={self.bot_id}, user_id={user_id}")

            # Check if bot has any documents
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT COUNT(*) FROM documents
                    WHERE bot_id = ? AND processing_status = 'completed'
                """, (self.bot_id,))
                doc_count = cursor.fetchone()[0]

            if doc_count == 0:
                print(f"  ⚠️ Auto-RAG: No documents found for bot_id={self.bot_id}")
                return ""

            user_query = self.variables.get("user_input", "")

            if not user_query:
                return ""

            # Generate embedding for the query
            api_key = os.getenv("GEMINI_API_KEY")
            if not api_key:
                return ""

            client = genai.Client(api_key=api_key)

            print(f"  🔍 Auto-RAG: Searching {doc_count} documents for: {user_query[:50]}...")

            result = client.models.embed_content(
                model="text-embedding-004",
                contents=user_query
            )
            query_embedding = result.embeddings[0].values

            # Search VectorDB - filter by bot_id only (not user_id)
            # Documents belong to the bot, not the user running the bot
            vdb = get_vector_db()
            chunks = vdb.search_documents_by_bot(
                query_embedding=query_embedding,
                bot_id=self.bot_id,
                n_results=5  # Get more chunks to ensure relevant content is included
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

            # Format context
            context_parts = []
            for chunk in relevant_chunks:
                source = chunk.get('metadata', {}).get('source', 'Unknown')
                print(f"  📄 Using chunk from: {source}")
                text = chunk.get('text', '')
                context_parts.append(f"[Document: {source}]\n{text}")

            context = "\n\n---\n\n".join(context_parts)
            print(f"  ✅ Auto-RAG: Found {len(relevant_chunks)} relevant chunks")

            # Log RAG usage
            try:
                from backend.services.usage_tracker import get_usage_tracker
                tracker = get_usage_tracker()
                tracker.log_rag_search(
                    user_id=user_id,
                    bot_id=self.bot_id,
                    query_length=len(user_query),
                    chunks_found=len(relevant_chunks)
                )
            except Exception as e:
                print(f"  ⚠️ RAG usage tracking error: {e}")

            return context

        except Exception as e:
            print(f"  ⚠️  Auto-RAG error: {e}")
            return ""

    async def _execute_knowledge(self, data: dict) -> str:
        """
        Execute knowledge base retrieval (RAG)

        Searches bot's documents for relevant context based on user query.
        Returns formatted context that can be used by LLM node.
        """
        try:
            from backend.vector_db import get_vector_db
            import google.genai as genai
            import os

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
            api_key = os.getenv("GEMINI_API_KEY")
            if not api_key:
                return "Error: GEMINI_API_KEY not configured"

            client = genai.Client(api_key=api_key)

            print(f"  🔍 Searching knowledge base for: {user_query[:50]}...")

            result = client.models.embed_content(
                model="text-embedding-004",
                contents=user_query
            )
            query_embedding = result.embeddings[0].values

            # Search VectorDB - filter by bot_id only
            vdb = get_vector_db()
            chunks = vdb.search_documents_by_bot(
                query_embedding=query_embedding,
                bot_id=self.bot_id,
                n_results=top_k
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
                text = chunk.get('text', '')
                context_parts.append(f"[Document: {source}]\n{text}")

            context = "\n\n---\n\n".join(context_parts)

            print(f"  ✅ Found {len(relevant_chunks)} relevant chunks")

            # Store in variables for use by other nodes
            self.variables[output_var] = context

            return context

        except Exception as e:
            import traceback
            traceback.print_exc()
            return f"Knowledge retrieval error: {str(e)}"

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
            })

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
        return self._replace_variables(message)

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
    with get_db() as conn:
        cursor = conn.cursor()

        # Get bot and flow
        cursor.execute("""
            SELECT bf.nodes, bf.edges, bf.variables
            FROM bot_flows bf
            JOIN bots b ON bf.bot_id = b.id
            WHERE b.id = ? AND b.user_id = ?
        """, (bot_id, user["id"]))

        flow = cursor.fetchone()
        if not flow:
            raise HTTPException(status_code=404, detail="Bot or flow not found")

        nodes = json.loads(flow["nodes"] or "[]")
        edges = json.loads(flow["edges"] or "[]")
        variables = json.loads(flow["variables"]) if flow["variables"] else {}

        executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id)
        response = await executor.execute(data.message, user["id"])

        return {
            "response": response,
            "trace": executor.trace
        }


@router.post("/{bot_id}/chat", response_model=ChatResponse)
async def chat_with_bot(bot_id: str, data: ChatRequest, user: dict = Depends(get_current_user)):
    """Chat with a published bot"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Get bot
        cursor.execute("SELECT * FROM bots WHERE id = ?", (bot_id,))
        bot = cursor.fetchone()
        if not bot:
            raise HTTPException(status_code=404, detail="Bot not found")

        # Get flow
        cursor.execute("SELECT * FROM bot_flows WHERE bot_id = ?", (bot_id,))
        flow = cursor.fetchone()
        if not flow:
            raise HTTPException(status_code=404, detail="Flow not found")

        # Get or create conversation
        conversation_id = data.conversation_id
        if not conversation_id:
            conversation_id = str(uuid.uuid4())
            cursor.execute("""
                INSERT INTO bot_conversations (id, bot_id, user_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
            """, (conversation_id, bot_id, user["id"], datetime.now().isoformat(), datetime.now().isoformat()))

        # Save user message
        cursor.execute("""
            INSERT INTO bot_messages (conversation_id, role, content, created_at)
            VALUES (?, 'user', ?, ?)
        """, (conversation_id, data.message, datetime.now().isoformat()))

        # Execute flow
        nodes = json.loads(flow["nodes"] or "[]")
        edges = json.loads(flow["edges"] or "[]")
        variables = json.loads(flow["variables"]) if flow["variables"] else {}

        executor = FlowExecutor(nodes, edges, variables, bot_id=bot_id)
        response = await executor.execute(data.message, user["id"])

        # Save assistant message
        cursor.execute("""
            INSERT INTO bot_messages (conversation_id, role, content, created_at)
            VALUES (?, 'assistant', ?, ?)
        """, (conversation_id, response, datetime.now().isoformat()))

        # Update conversation
        cursor.execute("""
            UPDATE bot_conversations SET updated_at = ? WHERE id = ?
        """, (datetime.now().isoformat(), conversation_id))

        conn.commit()

        return {
            "response": response,
            "conversation_id": conversation_id
        }


@router.get("/{bot_id}/conversations")
async def get_conversations(bot_id: str, user: dict = Depends(get_current_user)):
    """Get bot conversations"""
    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT bc.* FROM bot_conversations bc
            JOIN bots b ON bc.bot_id = b.id
            WHERE b.id = ? AND b.user_id = ?
            ORDER BY bc.updated_at DESC
        """, (bot_id, user["id"]))

        conversations = cursor.fetchall()
        return [dict(c) for c in conversations]


@router.get("/conversations/{conversation_id}/messages")
async def get_messages(conversation_id: str, user: dict = Depends(get_current_user)):
    """Get conversation messages"""
    with get_db() as conn:
        cursor = conn.cursor()

        # Verify access
        cursor.execute("""
            SELECT bc.* FROM bot_conversations bc
            JOIN bots b ON bc.bot_id = b.id
            WHERE bc.id = ? AND b.user_id = ?
        """, (conversation_id, user["id"]))

        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Conversation not found")

        cursor.execute("""
            SELECT * FROM bot_messages
            WHERE conversation_id = ?
            ORDER BY created_at ASC
        """, (conversation_id,))

        messages = cursor.fetchall()
        return [dict(m) for m in messages]
