"""
Intent Classifier Service
Classifies customer messages into intent categories for routing to specialized agents

Supports two modes:
1. Hardcoded agents: Uses INTENT_TYPES list
2. Custom agents: Uses agent descriptions from user_agents table
"""

import os
import json
from typing import Dict, Any, Optional, List
from .llm_service import LLMService

# Path to classifier prompt file
CLASSIFIER_PROMPT_PATH = os.path.join(
    os.path.dirname(__file__),
    "../../ai-builder/prompts/classifier.txt"
)

# Intent types for hardcoded agents
INTENT_TYPES = ["product_expert", "promo_expert", "order_collector", "general"]

# Default intent if classification fails
DEFAULT_INTENT = {"type": "general", "confidence": 0.5}


class IntentClassifier:
    """
    Classifies customer messages to route to appropriate agent.
    Uses a fast, lightweight LLM call with minimal context.

    Can work with:
    1. Hardcoded agents (default): Uses INTENT_TYPES
    2. Custom agents: Uses agent list from database with dynamic prompt
    """

    def __init__(
        self,
        provider: str = "gemini",
        model: str = "gemini-2.0-flash",
        custom_agents: List[Dict[str, Any]] = None,
        datacenter: str = None
    ):
        """
        Initialize classifier with fast model.

        Args:
            provider: LLM provider (default: gemini)
            model: Model to use (default: gemini-2.0-flash for speed)
            custom_agents: Optional list of custom agents with their descriptions
            datacenter: Vertex AI region for LLM requests
        """
        self.provider = provider
        self.model = model
        self.custom_agents = custom_agents
        self.datacenter = datacenter

        # Build prompt based on mode
        if custom_agents:
            self.classifier_prompt = self._build_custom_agents_prompt()
            self.intent_types = [a['id'] for a in custom_agents]
        else:
            self.classifier_prompt = self._load_classifier_prompt()
            self.intent_types = INTENT_TYPES

    def _load_classifier_prompt(self) -> str:
        """Load classifier prompt from file"""
        try:
            # Try absolute path first
            if os.path.exists(CLASSIFIER_PROMPT_PATH):
                with open(CLASSIFIER_PROMPT_PATH, "r", encoding="utf-8") as f:
                    return f.read()

            # Try relative to current file
            current_dir = os.path.dirname(os.path.abspath(__file__))
            alt_path = os.path.join(current_dir, "..", "..", "ai-builder", "prompts", "classifier.txt")
            if os.path.exists(alt_path):
                with open(alt_path, "r", encoding="utf-8") as f:
                    return f.read()

            # Fallback to embedded prompt
            return self._get_fallback_prompt()
        except Exception as e:
            print(f"[IntentClassifier] Error loading prompt: {e}")
            return self._get_fallback_prompt()

    def _get_fallback_prompt(self) -> str:
        """Fallback prompt if file not found"""
        return """You are an Intent Classifier for a sales chatbot.
Analyze the customer message and return JSON with intent type.

Available types:
- "product_expert": Questions about products, prices, characteristics, availability, how to use
- "promo_expert": Questions about promotions, discounts, bonuses, special offers
- "order_collector": Customer is placing an order, providing name/phone/address, confirming purchase
- "general": Greetings, thanks, farewells, questions about delivery time, contact info, other

RESPONSE FORMAT (JSON only, no other text):
{"type": "product_expert|promo_expert|order_collector|general", "confidence": 0.0-1.0}
"""

    def _build_custom_agents_prompt(self) -> str:
        """Build classification prompt from custom agents."""
        if not self.custom_agents:
            return self._get_fallback_prompt()

        # Build agent descriptions
        agent_descriptions = []
        for agent in self.custom_agents:
            desc = agent.get('intent_description') or agent.get('description') or agent.get('name')
            agent_descriptions.append(f'- "{agent["id"]}": {desc}')

        agent_list = '\n'.join(agent_descriptions)
        agent_ids = '|'.join(a['id'] for a in self.custom_agents)

        # Find default agent
        default_agent = None
        for agent in self.custom_agents:
            if agent.get('is_default'):
                default_agent = agent
                break

        default_note = ""
        if default_agent:
            default_note = f'\nNote: If unsure, classify as "{default_agent["id"]}" (default agent).'

        return f"""You are an Intent Classifier for a sales chatbot.
Analyze the customer message and return JSON with the appropriate agent type.

Available agents:
{agent_list}
{default_note}

RESPONSE FORMAT (JSON only, no other text):
{{"type": "{agent_ids}", "confidence": 0.0-1.0}}
"""

    async def classify(
        self,
        message: str,
        context: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Classify the intent of a customer message.

        Args:
            message: Customer message to classify
            context: Optional conversation context (short summary)

        Returns:
            {"type": str, "confidence": float}
        """
        try:
            # Build classification request
            prompt = self.classifier_prompt
            if context:
                prompt += f"\n\nConversation context: {context}"

            llm = LLMService(
                provider=self.provider,
                model=self.model,
                config={
                    "temperature": 0.1,  # Low temperature for consistent classification
                    "max_tokens": 100,   # Short response expected
                    "system_prompt": prompt
                },
                datacenter=self.datacenter
            )

            # Send classification request
            response = await llm.chat([{"role": "user", "content": message}])

            if response["type"] == "error":
                print(f"[IntentClassifier] LLM error: {response['content']}")
                return DEFAULT_INTENT

            # Parse JSON response
            content = response.get("content", "").strip()
            return self._parse_classification(content)

        except Exception as e:
            print(f"[IntentClassifier] Classification error: {e}")
            return DEFAULT_INTENT

    def _parse_classification(self, response: str) -> Dict[str, Any]:
        """Parse LLM response into intent dict"""
        try:
            # Try to extract JSON from response
            # Handle cases where LLM adds extra text
            json_start = response.find("{")
            json_end = response.rfind("}") + 1

            if json_start >= 0 and json_end > json_start:
                json_str = response[json_start:json_end]
                result = json.loads(json_str)

                # Validate type (use dynamic intent_types)
                intent_type = result.get("type", self._get_default_intent_type())
                if intent_type not in self.intent_types:
                    intent_type = self._get_default_intent_type()

                # Validate confidence
                confidence = float(result.get("confidence", 0.5))
                confidence = max(0.0, min(1.0, confidence))

                return {"type": intent_type, "confidence": confidence}

            return self._get_default_intent()

        except (json.JSONDecodeError, ValueError, KeyError) as e:
            print(f"[IntentClassifier] Parse error: {e}, response: {response}")
            return self._get_default_intent()

    def _get_default_intent_type(self) -> str:
        """Get the default intent type (for custom or hardcoded agents)."""
        if self.custom_agents:
            # Find default agent
            for agent in self.custom_agents:
                if agent.get('is_default'):
                    return agent['id']
            # Return first agent if no default
            return self.custom_agents[0]['id'] if self.custom_agents else "general"
        return "general"

    def _get_default_intent(self) -> Dict[str, Any]:
        """Get the default intent dict."""
        return {"type": self._get_default_intent_type(), "confidence": 0.5}

    def classify_by_keywords(self, message: str) -> Dict[str, Any]:
        """
        Fast keyword-based classification (no LLM call).
        Use as fallback or for very fast classification.

        Supports both custom agents (using intent_keywords) and hardcoded agents.

        Args:
            message: Customer message

        Returns:
            {"type": str, "confidence": float}
        """
        message_lower = message.lower()

        # Use custom agent keywords if available
        if self.custom_agents:
            return self._classify_by_custom_keywords(message_lower)

        # Hardcoded keywords for legacy agents
        # Order collector keywords (highest priority)
        order_keywords = [
            "buyurtma", "zakaz", "заказ", "olmoqchiman", "хочу купить",
            "manzil", "адрес", "telefon raqam", "телефон", "+998", "90", "91", "93", "94", "97", "99"
        ]
        for kw in order_keywords:
            if kw in message_lower:
                return {"type": "order_collector", "confidence": 0.8}

        # Promo keywords
        promo_keywords = [
            "aksiya", "chegirma", "skidka", "bonus", "акция", "скидка",
            "chegirma", "chegirmalar", "бонус", "tekin", "бесплатно"
        ]
        for kw in promo_keywords:
            if kw in message_lower:
                return {"type": "promo_expert", "confidence": 0.85}

        # Product keywords
        product_keywords = [
            "narx", "qancha", "mahsulot", "цена", "сколько", "товар",
            "spray", "спрей", "lubricant", "лубрикант", "gel", "гель",
            "qanday ishlatiladi", "как использовать", "tarkibi"
        ]
        for kw in product_keywords:
            if kw in message_lower:
                return {"type": "product_expert", "confidence": 0.85}

        # General (default)
        return {"type": "general", "confidence": 0.7}

    def _classify_by_custom_keywords(self, message_lower: str) -> Dict[str, Any]:
        """
        Classify using custom agent keywords.

        Args:
            message_lower: Lowercased message

        Returns:
            {"type": agent_id, "confidence": float}
        """
        # Check each agent's keywords (skip default agent for last)
        non_default_agents = [a for a in self.custom_agents if not a.get('is_default')]
        default_agent = next((a for a in self.custom_agents if a.get('is_default')), None)

        for agent in non_default_agents:
            keywords = agent.get('intent_keywords', [])
            for kw in keywords:
                if kw.lower() in message_lower:
                    return {"type": agent['id'], "confidence": 0.85}

        # Return default agent
        if default_agent:
            return {"type": default_agent['id'], "confidence": 0.7}

        # Fallback to first agent
        if self.custom_agents:
            return {"type": self.custom_agents[0]['id'], "confidence": 0.5}

        return {"type": "general", "confidence": 0.5}


# Convenience function for quick classification
async def classify_intent(
    message: str,
    context: Optional[str] = None,
    use_llm: bool = True
) -> Dict[str, Any]:
    """
    Classify customer intent.

    Args:
        message: Customer message
        context: Optional conversation context
        use_llm: Whether to use LLM (True) or keyword-based (False)

    Returns:
        {"type": str, "confidence": float}
    """
    classifier = IntentClassifier()

    if use_llm:
        return await classifier.classify(message, context)
    else:
        return classifier.classify_by_keywords(message)
