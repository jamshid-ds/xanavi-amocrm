"""
SQLAlchemy ORM models.
"""

# Core models
from backend.db.models.user import User
from backend.db.models.call import Call
from backend.db.models.dynamic_column import DynamicColumn, DynamicColumnValue
from backend.db.models.bot import Bot, BotFlow, BotConversation, BotMessage

# Quality assessment
from backend.db.models.quality import CallQualityScore

# Objections
from backend.db.models.objection import ObjectionCategory, ObjectionInstance

# Documents & RAG
from backend.db.models.document import Document, ColumnDocument, BotKnowledgeBase, BotKnowledgeDocument, AgentDocument

# Chat
from backend.db.models.chat import UserAIConfig, ChatConversation, ChatMessage

# Instagram
from backend.db.models.instagram import InstagramChat, InstagramSession, InstagramBotUser, InstagramGraphConfig

# Payments
from backend.db.models.payment import Order, PaymentTransaction

# Analysis
from backend.db.models.analysis import AnalysisRule, AnalysisTask

# Usage & Billing
from backend.db.models.usage import UsageLog, AIUsageLog, Invoice

# Agents
from backend.db.models.agent import UserAgent, BotMemory

# Operators & Mobile
from backend.db.models.operator import Operator
from backend.db.models.mobile_recording import MobileRecording

# Activity Log
from backend.db.models.activity import ActivityLog

# Teams & Training
from backend.db.models.operator_team import OperatorTeam
from backend.db.models.training_type import TrainingType
from backend.db.models.training_type_category import TrainingTypeCategory
from backend.db.models.operator_team_training import OperatorTeamTraining

__all__ = [
    # Core
    "User",
    "Call",
    "DynamicColumn",
    "DynamicColumnValue",
    "Bot",
    "BotFlow",
    "BotConversation",
    "BotMessage",
    # Quality
    "CallQualityScore",
    # Objections
    "ObjectionCategory",
    "ObjectionInstance",
    # Documents
    "Document",
    "ColumnDocument",
    "BotKnowledgeBase",
    "BotKnowledgeDocument",
    "AgentDocument",
    # Chat
    "UserAIConfig",
    "ChatConversation",
    "ChatMessage",
    # Instagram
    "InstagramChat",
    "InstagramSession",
    "InstagramBotUser",
    "InstagramGraphConfig",
    # Payments
    "Order",
    "PaymentTransaction",
    # Analysis
    "AnalysisRule",
    "AnalysisTask",
    # Usage
    "UsageLog",
    "AIUsageLog",
    "Invoice",
    # Agents
    "UserAgent",
    "BotMemory",
    # Operators & Mobile
    "Operator",
    "MobileRecording",
    # Activity
    "ActivityLog",
    # Teams & Training
    "OperatorTeam",
    "TrainingType",
    "TrainingTypeCategory",
    "OperatorTeamTraining",
]
