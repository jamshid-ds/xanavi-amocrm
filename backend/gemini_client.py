"""
Centralized Gemini/Vertex AI Client Factory

Supports:
- Vertex AI (production): Uses GOOGLE_APPLICATION_CREDENTIALS
- Gemini API (fallback/dev): Uses GEMINI_API_KEY
- Per-user datacenter load balancing (Vertex AI only)

Environment Variables:
- USE_VERTEX_AI: "true" to use Vertex AI (default: "false")
- VERTEX_PROJECT_ID: GCP project ID (required for Vertex AI)
- VERTEX_LOCATION: Default GCP region (default: "asia-southeast1")
- GOOGLE_APPLICATION_CREDENTIALS: Path to google-credentials.json
- GEMINI_API_KEY: API key for direct Gemini API access (fallback)
"""

import os
import logging
from typing import Optional, Dict
from dotenv import load_dotenv

load_dotenv()

import google.genai as genai

logger = logging.getLogger(__name__)

# Configuration from environment
USE_VERTEX_AI = os.getenv("USE_VERTEX_AI", "false").lower() == "true"
VERTEX_PROJECT_ID = os.getenv("VERTEX_PROJECT_ID", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

# Default location (used when user has no datacenter assigned)
DEFAULT_LOCATION = os.getenv("VERTEX_LOCATION", "europe-southwest1")

# Cache: location -> client (for Vertex AI multi-region support)
_clients: Dict[str, genai.Client] = {}

# Single client for Gemini API (no location needed)
_api_client: Optional[genai.Client] = None


def get_gemini_client(location: Optional[str] = None) -> genai.Client:
    """
    Get Gemini client for specific datacenter location.

    For Vertex AI: Creates/returns a cached client for the specified location.
    For Gemini API: Returns the same client (location is ignored).

    Args:
        location: Vertex AI region (e.g., 'asia-south1', 'asia-southeast1').
                  If None, uses DEFAULT_LOCATION.
                  Ignored for Gemini API mode.

    Returns:
        genai.Client configured for the specified region

    Raises:
        ValueError: If no valid credentials are configured
    """
    global _clients, _api_client

    if USE_VERTEX_AI and VERTEX_PROJECT_ID:
        # Vertex AI mode - use per-location client caching
        effective_location = location or DEFAULT_LOCATION

        # Return cached client if exists
        if effective_location in _clients:
            return _clients[effective_location]

        # Create new client for this location
        client = genai.Client(
            vertexai=True,
            project=VERTEX_PROJECT_ID,
            location=effective_location
        )
        _clients[effective_location] = client
        logger.info(f"Created Vertex AI client: {VERTEX_PROJECT_ID}/{effective_location}")
        return client

    elif GEMINI_API_KEY:
        # Gemini API mode - single client (location ignored)
        if _api_client is not None:
            return _api_client

        _api_client = genai.Client(api_key=GEMINI_API_KEY)
        logger.info("Created Gemini API client")
        return _api_client

    else:
        raise ValueError(
            "No Gemini credentials configured. Set either:\n"
            "- USE_VERTEX_AI=true + VERTEX_PROJECT_ID + GOOGLE_APPLICATION_CREDENTIALS\n"
            "- GEMINI_API_KEY for direct API access"
        )


def get_fallback_client() -> genai.Client:
    """
    Get client for fallback datacenter (australia-southeast1).
    Used when primary datacenter hits quota limit.

    Returns:
        genai.Client configured for the fallback datacenter
    """
    from backend.datacenter import FALLBACK_DATACENTER
    return get_gemini_client(location=FALLBACK_DATACENTER)


def is_vertex_ai_mode() -> bool:
    """Check if running in Vertex AI mode."""
    return USE_VERTEX_AI and bool(VERTEX_PROJECT_ID)


def get_client_mode() -> str:
    """
    Get current client mode.

    Returns:
        'vertex_ai' or 'gemini_api'
    """
    if USE_VERTEX_AI and VERTEX_PROJECT_ID:
        return "vertex_ai"
    elif GEMINI_API_KEY:
        return "gemini_api"
    else:
        return "none"


def get_active_locations() -> list:
    """
    Get list of locations with active clients.

    Returns:
        List of location strings (Vertex AI only)
    """
    return list(_clients.keys())


def reset_client() -> None:
    """Reset all client instances (useful for testing or reconfiguration)."""
    global _clients, _api_client
    _clients = {}
    _api_client = None
    logger.info("Reset all Gemini clients")
