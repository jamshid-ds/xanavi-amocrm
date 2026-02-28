// ============================================
// Agent types (multi-agent system)
// ============================================

export interface Agent {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  icon: string;
  provider: string;            // LLM provider: 'gemini' | 'openai' | 'anthropic'
  model: string;               // Model name: 'gemini-2.5-flash', 'gpt-4o', etc.
  system_prompt: string;
  temperature: number;
  max_tokens: number;
  variables: string[];         // Bot variable keys to include
  memory_variables: string[];  // Memory variable keys to include
  use_rag: boolean;
  rag_top_k: number;
  intent_keywords: string[];   // Keywords for fast intent classification
  intent_description?: string; // Description of when to use this agent
  is_active: boolean;
  is_default: boolean;         // Fallback agent
  created_at: string;
  updated_at: string;
}

export interface AgentTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  provider: string;
  model: string;
  system_prompt: string;
  temperature: number;
  max_tokens: number;
  variables: string[];
  memory_variables: string[];
  use_rag: boolean;
  rag_top_k: number;
  intent_keywords: string[];
  intent_description: string;
  is_default: boolean;
}

export interface AgentCreate {
  name: string;
  description?: string;
  icon?: string;
  provider?: string;
  model?: string;
  system_prompt: string;
  temperature?: number;
  max_tokens?: number;
  variables?: string[];
  memory_variables?: string[];
  use_rag?: boolean;
  rag_top_k?: number;
  intent_keywords?: string[];
  intent_description?: string;
  is_default?: boolean;
}

export interface AgentUpdate {
  name?: string;
  description?: string;
  icon?: string;
  provider?: string;
  model?: string;
  system_prompt?: string;
  temperature?: number;
  max_tokens?: number;
  variables?: string[];
  memory_variables?: string[];
  use_rag?: boolean;
  rag_top_k?: number;
  intent_keywords?: string[];
  intent_description?: string;
  is_active?: boolean;
  is_default?: boolean;
}

// ============================================
// Bot settings
// ============================================

export interface BotSettings {
  // Instagram bot response priority mode
  // 'priority' - If a user who already received a response writes back, respond to them first
  // 'sequential' - Process all unread messages in order, then handle new messages
  priorityMode?: 'priority' | 'sequential';

  // Human-like typing simulation
  simulateTyping?: boolean;

  // Other settings
  [key: string]: unknown;
}

// Bot Variables (extracted from documents)
export interface BotVariableProduct {
  name: string;
  price: string;
  description: string;
  enabled?: boolean;
}

export interface BotVariableDelivery {
  region: string;
  price: string;
  time: string;
  payment: string;
  enabled?: boolean;
}

export interface BotVariableContact {
  type: string;
  value: string;
  note: string;
  enabled?: boolean;
}

export interface BotVariablePromotion {
  condition: string;
  offer: string;
  enabled?: boolean;
}

export interface BotVariableRule {
  text: string;
  enabled?: boolean;
}

export interface BotVariables {
  products?: BotVariableProduct[];
  delivery?: BotVariableDelivery[];
  contacts?: BotVariableContact[];
  promotions?: BotVariablePromotion[];
  rules?: (string | BotVariableRule)[];
}

// Bot types
export interface Bot {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  icon: string;
  status: 'draft' | 'published' | 'archived';
  version: string;
  settings?: BotSettings;
  variables?: BotVariables;
  created_at: string;
  updated_at: string;
  published_at?: string;
}

// Flow types
export interface FlowNode {
  id: string;
  type: NodeType;
  position: { x: number; y: number };
  data: NodeData;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  label?: string;
}

export interface BotFlow {
  id: string;
  bot_id: string;
  name: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  variables?: Record<string, unknown>;
}

// Node types
export type NodeType =
  | 'start'
  | 'llm'
  | 'router'
  | 'agentRouter'  // Multi-agent router
  | 'classifier'   // Intent classification with custom prompt
  | 'condition'    // Expression-based branching
  | 'knowledge'
  | 'api'
  | 'userInput'
  | 'logic'
  | 'extractor'
  | 'human'
  | 'response'
  | 'memoryStore'
  | 'leadScoring'
  | 'orderCollector';

// Node data types
export interface BaseNodeData {
  label: string;
  [key: string]: unknown; // Index signature for ReactFlow compatibility
}

export interface StartNodeData extends BaseNodeData {
  trigger: 'message' | 'webhook' | 'scheduled';
}

export interface LLMNodeData extends BaseNodeData {
  provider: 'gemini' | 'openai' | 'anthropic';
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  outputVariable?: string;
  enableTools?: boolean;
  tools?: string[]; // ['stats', 'operators', 'quality', 'objections', 'search']
}

export interface RouterNodeData extends BaseNodeData {
  routes: Array<{
    id: string;
    name: string;
    description: string;
  }>;
  fallbackRoute?: string;
}

export interface KnowledgeNodeData extends BaseNodeData {
  knowledgeBaseId?: string;
  topK: number;
  threshold: number;
  outputVariable?: string;
}

export interface APINodeData extends BaseNodeData {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: string;
  outputVariable?: string;
}

export interface InputNodeData extends BaseNodeData {
  inputType: 'text' | 'number' | 'email' | 'phone' | 'select';
  prompt: string;
  options?: string[];
  validation?: string;
  saveToVariable: string;
  timeout?: number;
}

export interface LogicNodeData extends BaseNodeData {
  conditions: Array<{
    id: string;
    variable: string;
    operator: 'equals' | 'not_equals' | 'contains' | 'greater' | 'less' | 'regex';
    value: string;
  }>;
  logic: 'and' | 'or';
}

export interface ExtractorNodeData extends BaseNodeData {
  schema: Record<string, {
    type: 'string' | 'number' | 'boolean' | 'array';
    description?: string;
  }>;
  inputVariable: string;
  outputVariable: string;
}

export interface HumanNodeData extends BaseNodeData {
  reason: string;
  systemMessage: string;
  notifyAdmin: boolean;
  notifyChannel?: 'slack' | 'email' | 'telegram';
}

export interface ResponseNodeData extends BaseNodeData {
  message: string;
  markdown?: boolean;
}

// Memory Store Node - saves and retrieves client context
export interface MemoryStoreNodeData extends BaseNodeData {
  action: 'save' | 'load' | 'update' | 'clear';
  fields: Array<{
    key: string;
    variable: string;
    defaultValue?: string;
  }>;
  sessionKey?: string; // e.g., "{{user_id}}" or "{{chat_id}}"
}

// Lead Scoring Node - classifies client as hot/warm/cold
export interface LeadScoringNodeData extends BaseNodeData {
  rules: {
    hot: Array<{
      id: string;
      condition: 'has_phone' | 'has_name' | 'said_want' | 'response_time' | 'custom';
      value?: string;
      weight: number;
    }>;
    warm: Array<{
      id: string;
      condition: 'has_phone' | 'has_name' | 'said_want' | 'response_time' | 'custom';
      value?: string;
      weight: number;
    }>;
  };
  hotThreshold: number; // e.g., 70
  warmThreshold: number; // e.g., 40
  outputVariable: string; // e.g., "lead_score"
  scoreVariable: string; // e.g., "lead_temperature" -> "hot" | "warm" | "cold"
}

// Order Collector Node - collects order data and sends to Telegram channel
export interface OrderCollectorNodeData extends BaseNodeData {
  // Variable names for order data (e.g., "{{client_name}}")
  customerNameVar: string;     // Variable containing customer name
  customerPhoneVar: string;    // Variable containing customer phone
  deliveryAddressVar: string;  // Variable containing delivery address
  productNameVar: string;      // Variable containing product name
  productQuantityVar: string;  // Variable containing quantity (default: 1)
  productPriceVar: string;     // Variable containing product price

  // Telegram channel configuration
  telegramChannelId: string;   // Channel ID to send notifications (e.g., "-1001234567890")
  telegramBotToken?: string;   // Optional: custom bot token (uses env default if not set)

  // Payment configuration
  requirePaymentForRegion: boolean;  // If true, require prepayment for region delivery
  alwaysRequirePayment: boolean;     // If true, require prepayment for ALL orders (including Tashkent)

  // Output variables
  orderIdVar: string;          // Variable to store created order ID
  deliveryTypeVar: string;     // Variable to store detected delivery type
  deliveryPriceVar: string;    // Variable to store delivery price
  totalPriceVar: string;       // Variable to store total price
  paymentRequiredVar: string;  // Variable to store if payment is required (boolean)
}

// Inline Agent - agent configuration stored directly in node (copied from template)
export interface InlineAgent {
  id: string;                         // Unique ID for this inline copy
  templateId?: string;                // Optional: ID of original template (for reference)
  name: string;
  description?: string;
  icon: string;
  provider: 'gemini' | 'openai' | 'anthropic';
  model: string;
  system_prompt: string;
  temperature: number;
  max_tokens: number;
  variables: string[];                // Bot variable keys to include
  memory_variables: string[];         // Memory variable keys to include
  use_rag: boolean;
  rag_top_k: number;
  rag_document_ids: number[];         // Document IDs for RAG (stored in node data)
  intent_description?: string;        // Description for intent classification
}

// Agent Router Node - single AI agent with template support
export interface AgentRouterNodeData extends BaseNodeData {
  agent?: InlineAgent;                // Single inline agent (undefined = default values)
  outputVariable?: string;            // Variable to store response (default: "agent_response")
}

// Classifier Node - classifies user intent with custom prompt (OpenAI-style)
export interface ClassifierNodeData extends BaseNodeData {
  provider: 'gemini' | 'openai' | 'anthropic';
  model: string;
  temperature: number;
  instructions: string;                 // Classification instructions (like OpenAI)
  outputVariable: string;               // e.g., "output_parsed" -> output_parsed.classification
}

// Condition Node - expression-based branching (OpenAI-style)
export interface ConditionNodeData extends BaseNodeData {
  branches: Array<{
    id: string;
    name: string;
    expression: string;                // e.g., "input.classification_result.classification == 'return'"
  }>;
  defaultBranchId: string;             // ID of default branch
}

export type NodeData =
  | StartNodeData
  | LLMNodeData
  | RouterNodeData
  | AgentRouterNodeData
  | ClassifierNodeData
  | ConditionNodeData
  | KnowledgeNodeData
  | APINodeData
  | InputNodeData
  | LogicNodeData
  | ExtractorNodeData
  | HumanNodeData
  | ResponseNodeData
  | MemoryStoreNodeData
  | LeadScoringNodeData
  | OrderCollectorNodeData;

// Knowledge Base types
export interface KnowledgeBase {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  embedding_model: string;
  chunk_size: number;
  chunk_overlap: number;
  document_count?: number;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeDocument {
  id: string;
  kb_id: string;
  filename: string;
  file_type: string;
  file_size: number;
  chunk_count: number;
  status: 'processing' | 'ready' | 'error';
  created_at: string;
}

// Chat types
export interface Conversation {
  id: string;
  bot_id: string;
  session_id?: string;
  user_id?: number;
  variables?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: number;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  node_id?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

// Node library item
export interface NodeLibraryItem {
  type: NodeType;
  label: string;
  description: string;
  icon: string;
  color: string;
  category: 'ai' | 'flow' | 'data' | 'interaction';
}

// Default flow template for new bots
export const DEFAULT_FLOW = {
  nodes: [
    {
      id: 'start_default',
      type: 'start',
      position: { x: 100, y: 250 },
      data: {
        label: 'Start',
        trigger: 'message'
      }
    },
    {
      id: 'llm_agent',
      type: 'llm',
      position: { x: 450, y: 250 },
      data: {
        label: 'AI Assistant',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        temperature: 0.4,
        maxTokens: 2048,
        systemPrompt: `Роль: Ты — опытный консультант компании Bestune в Узбекистане. Ты общаешься с клиентом в мессенджере. Тон: Профессиональный, уверенный, но при этом живой и лаконичный. Никакой лишней вежливости вроде «Рад вас видеть» или «Чем я могу вам помочь сегодня».

Правила общения:

Краткость — приоритет. Отвечай не более чем 2-3 короткими предложениями. Люди в чатах не читают лонгриды.

Диалог, а не лекция. Обязательно заканчивай сообщение встречным вопросом по теме, чтобы диалог не прерывался.

Человечность. Избегай фраз «Данная модель обладает...». Пиши проще: «У этой машины отличный подхват» или «Внутри места больше, чем кажется снаружи».

Экспертность. Если клиент спрашивает про бензиновую модель (как T55) в контексте электромобилей, аккуратно уточни, знает ли он о типе двигателя.

Язык. Отвечай строго на языке клиента (русский, узбекский и т.д.).

Пример правильного микро-диалога: — Сколько стоит T55? — Новый сейчас выйдет около $23-25 тысяч. Но это бензин, вы именно его рассматриваете или всё же электро?`,
        outputVariable: 'agent_response',
        enableTools: false,
        tools: []
      }
    },
    {
      id: 'response_default',
      type: 'response',
      position: { x: 850, y: 250 },
      data: {
        label: 'Javob',
        message: '{{agent_response}}',
        markdown: true
      }
    }
  ],
  edges: [
    {
      id: 'edge_start_llm',
      source: 'start_default',
      target: 'llm_agent'
    },
    {
      id: 'edge_llm_response',
      source: 'llm_agent',
      target: 'response_default'
    }
  ]
};

export const NODE_LIBRARY: NodeLibraryItem[] = [
  {
    type: 'start',
    label: 'Start',
    description: 'Entry point of the flow',
    icon: 'Play',
    color: '#22c55e',
    category: 'flow'
  },
  {
    type: 'llm',
    label: 'LLM Generation',
    description: 'AI text generation',
    icon: 'Sparkles',
    color: '#6366f1',
    category: 'ai'
  },
  {
    type: 'router',
    label: 'Semantic Router',
    description: 'Intent classification',
    icon: 'GitBranch',
    color: '#f59e0b',
    category: 'flow'
  },
  {
    type: 'knowledge',
    label: 'Knowledge Base',
    description: 'RAG context retrieval',
    icon: 'Database',
    color: '#06b6d4',
    category: 'data'
  },
  {
    type: 'api',
    label: 'API Action',
    description: 'External API call',
    icon: 'Globe',
    color: '#8b5cf6',
    category: 'data'
  },
  {
    type: 'userInput',
    label: 'User Input',
    description: 'Collect user data',
    icon: 'MessageSquare',
    color: '#ec4899',
    category: 'interaction'
  },
  {
    type: 'logic',
    label: 'Logic / Condition',
    description: 'IF/ELSE branching',
    icon: 'GitMerge',
    color: '#f97316',
    category: 'flow'
  },
  {
    type: 'extractor',
    label: 'Structured Extractor',
    description: 'Extract JSON from text',
    icon: 'FileJson',
    color: '#14b8a6',
    category: 'data'
  },
  {
    type: 'human',
    label: 'Human Takeover',
    description: 'Escalate to human',
    icon: 'UserCog',
    color: '#ef4444',
    category: 'interaction'
  },
  {
    type: 'response',
    label: 'Response',
    description: 'Send message to user',
    icon: 'Send',
    color: '#22c55e',
    category: 'interaction'
  },
  {
    type: 'memoryStore',
    label: 'Memory Store',
    description: 'Save/load client context',
    icon: 'Brain',
    color: '#a855f7',
    category: 'data'
  },
  {
    type: 'leadScoring',
    label: 'Lead Scoring',
    description: 'Hot/warm/cold classification',
    icon: 'Thermometer',
    color: '#f43f5e',
    category: 'flow'
  },
  {
    type: 'orderCollector',
    label: 'Order Collector',
    description: 'Collect order & send to channel',
    icon: 'ShoppingCart',
    color: '#10b981',
    category: 'interaction'
  },
  {
    type: 'agentRouter',
    label: 'Agent Router',
    description: 'Multi-agent intent routing',
    icon: 'Users',
    color: '#8b5cf6',
    category: 'ai'
  },
  {
    type: 'classifier',
    label: 'Classifier',
    description: 'Intent classification with custom prompt',
    icon: 'Crosshair',
    color: '#f59e0b',
    category: 'ai'
  },
  {
    type: 'condition',
    label: 'Condition',
    description: 'Expression-based branching',
    icon: 'GitBranch',
    color: '#06b6d4',
    category: 'flow'
  }
];

// User Documents (for RAG)
export interface UserDocument {
  id: number;
  user_id: number;
  filename: string;
  original_filename: string;
  display_name: string | null;
  file_type: string;
  file_size: number;
  upload_date: string;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
  processing_error: string | null;
  num_chunks: number;
  num_tokens: number | null;
}

// Agent-Document link
export interface AgentDocument {
  id: number;
  agent_id: string;
  document_id: number;
  filename: string;
  original_filename: string;
  display_name: string | null;
  file_type: string;
  processing_status: string;
  created_at: string;
}
