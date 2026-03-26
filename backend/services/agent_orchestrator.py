"""
Agent Orchestrator
Routes customer messages to specialized agents based on intent classification

Supports two modes:
1. Hardcoded agents: Uses AGENT_CONFIG from agent_config.py
2. Custom agents: Loads agents from user_agents table by ID list
"""

import os
import re
import time
import json
from typing import Dict, Any, List, Optional
from .intent_classifier import IntentClassifier
from .agent_config import (
    get_agent_config,
    load_agent_prompt,
    get_required_variables,
    get_memory_variables,
    should_use_rag,
    get_llm_settings
)
from .llm_service import LLMService


class AgentOrchestrator:
    """
    Orchestrates message routing to specialized agents.

    Flow:
    1. Classify intent (fast LLM call)
    2. Load appropriate agent prompt
    3. Build context (only needed variables + RAG if required)
    4. Call LLM with agent prompt
    """

    def __init__(
        self,
        bot_id: int,
        user_id: int,
        provider: str = "gemini",
        model: str = "gemini-2.5-flash",
        classifier_model: str = "gemini-2.0-flash",
        agent_ids: List[str] = None,
        inline_agents: List[Dict[str, Any]] = None,
        default_agent_index: int = None,
        datacenter: str = None
    ):
        """
        Initialize orchestrator.

        Args:
            bot_id: Bot ID for RAG search
            user_id: User ID for tracking
            provider: LLM provider
            model: Main LLM model for agents
            classifier_model: Fast model for intent classification
            agent_ids: Optional list of agent IDs to load from user_agents table
                       If provided, uses custom agents instead of hardcoded ones
            inline_agents: Optional list of inline agent configurations (from node data)
                          Takes precedence over agent_ids
            default_agent_index: Index of default agent in inline_agents list
            datacenter: Vertex AI region for LLM requests
        """
        self.bot_id = bot_id
        self.user_id = user_id
        self.provider = provider
        self.model = model
        self.agent_ids = agent_ids
        self.default_agent_index = default_agent_index
        self.datacenter = datacenter

        # Use inline agents if provided, otherwise load from DB
        self.custom_agents = None
        if inline_agents:
            # Transform inline agents to the format expected by the orchestrator
            self.custom_agents = self._transform_inline_agents(inline_agents, default_agent_index)
            if self.custom_agents:
                print(f"  🤖 Orchestrator: Using {len(self.custom_agents)} inline agents")
        elif agent_ids:
            self.custom_agents = self._load_agents_from_db(agent_ids)
            if self.custom_agents:
                print(f"  🤖 Orchestrator: Loaded {len(self.custom_agents)} custom agents")

        self.classifier = IntentClassifier(
            provider=provider,
            model=classifier_model,
            custom_agents=self.custom_agents,
            datacenter=datacenter
        )

    def _transform_inline_agents(
        self,
        inline_agents: List[Dict[str, Any]],
        default_agent_index: int = None
    ) -> List[Dict[str, Any]]:
        """
        Transform inline agents from frontend format to orchestrator format.

        Args:
            inline_agents: List of inline agent configurations from node data
            default_agent_index: Index of the default agent

        Returns:
            List of agent dicts in orchestrator format
        """
        agents = []
        for idx, agent in enumerate(inline_agents):
            transformed = {
                'id': agent.get('id', f'inline_{idx}'),
                'name': agent.get('name', f'Agent {idx + 1}'),
                'description': agent.get('description', ''),
                'icon': agent.get('icon', 'brain'),
                'system_prompt': agent.get('system_prompt', ''),
                'temperature': agent.get('temperature', 0.4),
                'max_tokens': agent.get('max_tokens', 1024),
                'variables': agent.get('variables', []),
                'memory_variables': agent.get('memory_variables', []),
                'use_rag': agent.get('use_rag', False),
                'rag_top_k': agent.get('rag_top_k', 3),
                'intent_keywords': [],  # Not used for inline agents
                'intent_description': agent.get('intent_description', ''),
                'is_default': idx == default_agent_index if default_agent_index is not None else idx == 0
            }
            agents.append(transformed)
        return agents

    def _load_agents_from_db(self, agent_ids: List[str]) -> List[Dict[str, Any]]:
        """
        Load agents from user_agents table by their IDs.

        Args:
            agent_ids: List of agent UUIDs

        Returns:
            List of agent dicts with all configuration
        """
        try:
            from backend.db import get_async_db
            from backend.db.models.agent import UserAgent
            from sqlalchemy import select
            import asyncio

            async def _load():
                async with get_async_db() as session:
                    result = await session.execute(
                        select(UserAgent)
                        .where(
                            UserAgent.id.in_(agent_ids),
                            UserAgent.user_id == self.user_id,
                            UserAgent.is_active == True
                        )
                    )
                    rows = result.scalars().all()

                    agents = []
                    for row in rows:
                        agent = {
                            'id': row.id,
                            'name': row.name,
                            'description': row.description,
                            'icon': row.icon,
                            'system_prompt': row.system_prompt,
                            'temperature': row.temperature,
                            'max_tokens': row.max_tokens,
                            'variables': row.variables or [],
                            'memory_variables': row.memory_variables or [],
                            'use_rag': bool(row.use_rag),
                            'rag_top_k': row.rag_top_k,
                            'intent_keywords': row.intent_keywords or [],
                            'intent_description': row.intent_description,
                            'is_default': bool(row.is_default),
                        }
                        agents.append(agent)
                    return agents

            try:
                loop = asyncio.get_running_loop()
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    return pool.submit(lambda: asyncio.run(_load())).result(timeout=10)
            except RuntimeError:
                return asyncio.run(_load())

        except Exception as e:
            print(f"  ⚠️ Error loading agents from DB: {e}")
            return []

    def _get_custom_agent_by_id(self, agent_id: str) -> Optional[Dict[str, Any]]:
        """Get a custom agent by its ID."""
        if not self.custom_agents:
            return None
        for agent in self.custom_agents:
            if agent['id'] == agent_id:
                return agent
        return None

    def _get_default_custom_agent(self) -> Optional[Dict[str, Any]]:
        """Get the default (fallback) custom agent."""
        if not self.custom_agents:
            return None
        for agent in self.custom_agents:
            if agent.get('is_default'):
                return agent
        # Return first agent if no default
        return self.custom_agents[0] if self.custom_agents else None

    async def process_message(
        self,
        message: str,
        chat_history: List[Dict[str, str]] = None,
        variables: Dict[str, Any] = None,
        memory: Dict[str, Any] = None,
        instagram_context: str = None,
        conversation_summary: str = None,
        previous_intent: str = None,
        use_classifier_llm: bool = True,
        media_attachments: list = None
    ) -> Dict[str, Any]:
        """
        Process customer message through orchestration pipeline.

        Args:
            message: Current customer message
            chat_history: Parsed chat history [{"role": "user/assistant", "content": "..."}]
            variables: Bot variables (products, delivery, promotions, etc.)
            memory: Memory variables from bot_memory (client_name, client_phone, etc.)
            instagram_context: Operator conversation context (if any)
            conversation_summary: Brief summary of conversation
            previous_intent: Previous message intent (for continuity)
            use_classifier_llm: Use LLM for classification (True) or keywords (False)

        Returns:
            {
                "content": str,           # Agent response
                "intent": str,            # Classified intent type
                "confidence": float,      # Classification confidence
                "tokens_input": int,
                "tokens_output": int,
                "agent_time_ms": int
            }
        """
        start_time = time.time()
        variables = variables or {}
        memory = memory or {}

        # Step 1: Classify intent (with continuity logic)
        print(f"  🎯 Orchestrator: Classifying intent for: \"{message[:50]}...\"")
        print(f"  🎯 Previous intent: {previous_intent}")

        # Build brief context for classifier (include previous intent!)
        context_summary = ""
        if previous_intent:
            context_summary = f"Previous intent: {previous_intent}. "
        if conversation_summary:
            context_summary += conversation_summary[:200]

        # Continuity logic: if in order flow, stay in order flow unless clear exit
        intent_type = None
        confidence = 0.0

        if previous_intent == "order_collector":
            # Check if user is continuing order (short answers, confirmations, data)
            if self._is_order_continuation(message):
                intent_type = "order_collector"
                confidence = 0.95
                print(f"  🎯 Continuing order flow (previous: order_collector)")

        # If not determined by continuity, classify normally
        if not intent_type:
            if use_classifier_llm:
                intent_result = await self.classifier.classify(message, context_summary if context_summary else None)
            else:
                intent_result = self.classifier.classify_by_keywords(message)

            intent_type = intent_result["type"]
            confidence = intent_result["confidence"]

        print(f"  🎯 Intent: {intent_type} (confidence: {confidence:.2f})")

        # Step 2: Load agent config (custom or hardcoded)
        custom_agent = None
        if self.custom_agents:
            # Find custom agent by ID (intent_type is agent ID for custom agents)
            custom_agent = self._get_custom_agent_by_id(intent_type)
            if not custom_agent:
                # Fallback to default agent
                custom_agent = self._get_default_custom_agent()
                if custom_agent:
                    intent_type = custom_agent['id']
                    print(f"  🤖 Using default custom agent: {custom_agent['name']}")

        if custom_agent:
            # Use custom agent configuration
            agent_prompt = custom_agent['system_prompt']
            llm_settings = {
                "temperature": custom_agent.get('temperature', 0.4),
                "max_tokens": custom_agent.get('max_tokens', 1024)
            }
            required_vars = custom_agent.get('variables', [])
            memory_vars = custom_agent.get('memory_variables', [])
            use_rag = custom_agent.get('use_rag', False)
            print(f"  🤖 Using custom agent: {custom_agent['name']}")
        else:
            # Fall back to hardcoded agents
            agent_prompt = load_agent_prompt(intent_type)
            config = get_agent_config(intent_type)
            llm_settings = get_llm_settings(intent_type)
            required_vars = get_required_variables(intent_type)
            memory_vars = get_memory_variables(intent_type)
            use_rag = should_use_rag(intent_type)

        # Step 3: Build context with only needed variables
        system_prompt = self._build_agent_context_v2(
            agent_prompt=agent_prompt,
            required_vars=required_vars,
            memory_vars=memory_vars,
            variables=variables,
            memory=memory,
            instagram_context=instagram_context,
            conversation_summary=conversation_summary
        )

        # Step 4: RAG search if needed
        if use_rag:
            rag_context = await self._search_knowledge_base(message)
            if rag_context:
                system_prompt += f"\n\n---\nKNOWLEDGE BASE:\n{rag_context}\n---"
                print(f"  📚 Added RAG context ({len(rag_context)} chars)")

        # Step 5: Call LLM
        llm = LLMService(
            provider=self.provider,
            model=self.model,
            config={
                "temperature": llm_settings["temperature"],
                "max_tokens": llm_settings["max_tokens"],
                "system_prompt": system_prompt
            },
            datacenter=self.datacenter
        )

        messages = [{"role": "user", "content": message}]
        response = await llm.chat(messages, history=chat_history, media_attachments=media_attachments)

        elapsed_ms = int((time.time() - start_time) * 1000)
        print(f"  ⏱️ Orchestrator total: {elapsed_ms}ms")

        return {
            "content": response.get("content", ""),
            "intent": intent_type,
            "confidence": confidence,
            "tokens_input": response.get("tokens_input", 0),
            "tokens_output": response.get("tokens_output", 0),
            "agent_time_ms": elapsed_ms
        }

    def _is_order_continuation(self, message: str) -> bool:
        """
        Check if message is a continuation of order flow.
        Returns True for: short answers, confirmations, phone numbers, addresses, etc.
        """
        msg_lower = message.lower().strip()
        msg_len = len(msg_lower)

        # Short messages (likely answers to questions)
        if msg_len < 50:
            # Phone numbers
            if re.search(r'\+?998|90|91|93|94|97|99|\d{7,}', message):
                return True

            # Confirmations
            confirmations = [
                "ha", "да", "yes", "ok", "okay", "хоп", "bo'ldi", "ладно",
                "rahmat", "спасибо", "thanks", "yaxshi", "хорошо", "давай",
                "to'g'ri", "правильно", "tayyorlang", "подготовьте"
            ]
            if any(conf in msg_lower for conf in confirmations):
                return True

            # Numbers (quantity)
            if re.match(r'^\d+\s*(ta|штук|шт)?$', msg_lower):
                return True

            # Names (short, no special chars)
            if msg_len < 30 and not any(c in message for c in ['?', '!', 'narx', 'qancha', 'aksiya']):
                # Likely a name or address
                return True

        # Address keywords
        address_keywords = [
            "toshkent", "ташкент", "viloyat", "область", "район", "tuman",
            "ko'cha", "улица", "uy", "дом", "kvartira", "квартира"
        ]
        if any(kw in msg_lower for kw in address_keywords):
            return True

        # Explicit order continuation
        order_keywords = ["buyurtma", "заказ", "zakaz", "yetkazish", "доставка"]
        if any(kw in msg_lower for kw in order_keywords):
            return True

        return False

    def _build_agent_context(
        self,
        agent_prompt: str,
        intent_type: str,
        variables: Dict[str, Any],
        memory: Dict[str, Any],
        instagram_context: str = None,
        conversation_summary: str = None
    ) -> str:
        """
        Build agent context with only needed variables.

        Args:
            agent_prompt: Agent prompt template
            intent_type: Agent type
            variables: All bot variables
            memory: Memory variables

        Returns:
            Complete system prompt
        """
        prompt = agent_prompt

        # Replace bot variables
        required_vars = get_required_variables(intent_type)
        for var_name in required_vars:
            placeholder = "{{" + var_name + "}}"
            value = variables.get(var_name, "")
            if value:
                prompt = prompt.replace(placeholder, str(value))
            else:
                # Remove empty placeholder
                prompt = prompt.replace(placeholder, "[No data]")

        # Replace memory variables
        memory_vars = get_memory_variables(intent_type)
        for var_name in memory_vars:
            placeholder = "{{" + var_name + "}}"
            value = memory.get(var_name, "")
            prompt = prompt.replace(placeholder, str(value) if value else "")

        # Also check for any remaining {{...}} placeholders in general
        # and try to fill them from memory or variables
        remaining = re.findall(r'\{\{(\w+)\}\}', prompt)
        for var_name in remaining:
            placeholder = "{{" + var_name + "}}"
            value = memory.get(var_name) or variables.get(var_name) or ""
            prompt = prompt.replace(placeholder, str(value))

        # Add instagram context if present
        if instagram_context:
            prompt += f"""

---
OPERATOR CONVERSATION (before you joined):
{instagram_context[-1500:]}

IMPORTANT: Continue naturally from where the operator left off.
---"""

        # Add conversation summary
        if conversation_summary:
            prompt += f"""

---
CONVERSATION SUMMARY:
{conversation_summary}
---"""

        return prompt

    def _build_agent_context_v2(
        self,
        agent_prompt: str,
        required_vars: List[str],
        memory_vars: List[str],
        variables: Dict[str, Any],
        memory: Dict[str, Any],
        instagram_context: str = None,
        conversation_summary: str = None
    ) -> str:
        """
        Build agent context with explicitly specified variables.
        Used for both custom and hardcoded agents.

        Args:
            agent_prompt: Agent prompt template with {{placeholders}}
            required_vars: List of variable names to include
            memory_vars: List of memory variable names to include
            variables: All bot variables
            memory: Memory variables

        Returns:
            Complete system prompt
        """
        prompt = agent_prompt

        # Replace bot variables
        for var_name in required_vars:
            placeholder = "{{" + var_name + "}}"
            value = variables.get(var_name, "")
            if value:
                prompt = prompt.replace(placeholder, str(value))
            else:
                # Remove empty placeholder
                prompt = prompt.replace(placeholder, "[No data]")

        # Replace memory variables
        for var_name in memory_vars:
            placeholder = "{{" + var_name + "}}"
            value = memory.get(var_name, "")
            prompt = prompt.replace(placeholder, str(value) if value else "")

        # Also check for any remaining {{...}} placeholders in general
        # and try to fill them from memory or variables
        remaining = re.findall(r'\{\{(\w+)\}\}', prompt)
        for var_name in remaining:
            placeholder = "{{" + var_name + "}}"
            value = memory.get(var_name) or variables.get(var_name) or ""
            prompt = prompt.replace(placeholder, str(value))

        # Add instagram context if present
        if instagram_context:
            prompt += f"""

---
OPERATOR CONVERSATION (before you joined):
{instagram_context[-1500:]}

IMPORTANT: Continue naturally from where the operator left off.
---"""

        # Add conversation summary
        if conversation_summary:
            prompt += f"""

---
CONVERSATION SUMMARY:
{conversation_summary}
---"""

        return prompt

    async def _search_knowledge_base(self, query: str, max_chars: int = 2000) -> str:
        """
        Search bot's knowledge base using RAG.

        Args:
            query: Search query
            max_chars: Maximum characters to return

        Returns:
            Relevant context from documents
        """
        vdb_async = None  # Track async connection for cleanup
        try:
            from backend.db import get_async_db
            from backend.db.models.document import Document
            from sqlalchemy import select, func
            from backend.gemini_client import get_gemini_client
            import asyncio

            # Check if bot has documents via async ORM
            async def _check_docs():
                async with get_async_db() as session:
                    result = await session.execute(
                        select(func.count(Document.id)).where(
                            Document.bot_id == self.bot_id,
                            Document.processing_status == 'completed'
                        )
                    )
                    return result.scalar() or 0

            try:
                loop = asyncio.get_running_loop()
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    doc_count = pool.submit(lambda: asyncio.run(_check_docs())).result(timeout=10)
            except RuntimeError:
                doc_count = asyncio.run(_check_docs())

            if doc_count == 0:
                return ""

            # Generate embedding
            client = get_gemini_client()

            embedding_response = client.models.embed_content(
                model="text-embedding-004",
                contents=query
            )
            query_embedding = embedding_response.embeddings[0].values

            # Use CloudVectorDB directly in async context to avoid timeout issues
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async)
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                collection_name = f"bot_{self.bot_id}"
                results = await vdb_async.search_similar(
                    collection_name=collection_name,
                    embedding=query_embedding,
                    top_k=3
                )
            else:
                # Use ChromaDB (sync wrapper)
                from backend.vector_db import get_vector_db
                vector_db = get_vector_db()
                if not vector_db:
                    return ""
                collection_name = f"bot_{self.bot_id}"
                results = vector_db.search_similar(
                    collection_name=collection_name,
                    embedding=query_embedding,
                    top_k=3
                )

            if not results:
                # Close async connection if used
                if vdb_async:
                    await vdb_async.close()
                return ""

            # Build context from results
            context_parts = []
            total_chars = 0

            for result in results:
                text = result.get("text", "")
                if total_chars + len(text) > max_chars:
                    # Truncate to fit
                    remaining = max_chars - total_chars
                    if remaining > 100:
                        context_parts.append(text[:remaining] + "...")
                    break
                context_parts.append(text)
                total_chars += len(text)

            # Close async connection if used
            if vdb_async:
                await vdb_async.close()

            return "\n\n".join(context_parts)

        except Exception as e:
            print(f"  ⚠️ RAG search error: {e}")
            # Close async connection on error
            if vdb_async:
                try:
                    await vdb_async.close()
                except:
                    pass
            return ""


# Convenience function
async def orchestrate_message(
    message: str,
    bot_id: int,
    user_id: int,
    chat_history: List[Dict[str, str]] = None,
    variables: Dict[str, Any] = None,
    memory: Dict[str, Any] = None,
    instagram_context: str = None,
    conversation_summary: str = None,
    provider: str = "gemini",
    model: str = "gemini-2.5-flash",
    datacenter: str = None
) -> Dict[str, Any]:
    """
    Convenience function to orchestrate a message.

    Args:
        message: Customer message
        bot_id: Bot ID
        user_id: User ID
        chat_history: Parsed chat history
        variables: Bot variables
        memory: Memory variables
        instagram_context: Operator context
        conversation_summary: Conversation summary
        provider: LLM provider
        model: LLM model
        datacenter: Vertex AI region for LLM requests

    Returns:
        Orchestrator response dict
    """
    orchestrator = AgentOrchestrator(
        bot_id=bot_id,
        user_id=user_id,
        provider=provider,
        model=model,
        datacenter=datacenter
    )

    return await orchestrator.process_message(
        message=message,
        chat_history=chat_history,
        variables=variables,
        memory=memory,
        instagram_context=instagram_context,
        conversation_summary=conversation_summary
    )
