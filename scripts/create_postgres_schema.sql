-- PostgreSQL Schema for xanavi-amocrm
-- Run this before data migration

-- ============================================================
-- 1. USERS (parent table - create first)
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    amocrm_token TEXT NOT NULL DEFAULT '',
    amocrm_domain VARCHAR(255) NOT NULL DEFAULT '',
    amocrm_account_id BIGINT,
    amocrm_user_id BIGINT,
    last_login BIGINT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT,
    telegram_api_id VARCHAR(255),
    telegram_api_hash VARCHAR(255),
    datacenter VARCHAR(50)
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_users_datacenter ON users(datacenter);

-- ============================================================
-- 2. CALLS
-- ============================================================
CREATE TABLE IF NOT EXISTS calls (
    id SERIAL PRIMARY KEY,
    amocrm_lead_id VARCHAR(255),
    note_id VARCHAR(255),
    created_at BIGINT,
    call_created_at BIGINT,
    audio_url TEXT,
    transcription TEXT,
    phone_number VARCHAR(50),
    responsible_user_id INTEGER,
    operator_name VARCHAR(255),
    token_count TEXT,  -- Contains formatted strings like "1334 (76 so'm)"
    response_time INTEGER,
    source_type VARCHAR(20) DEFAULT 'call',
    call_direction VARCHAR(20),
    is_conversational BOOLEAN DEFAULT TRUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(note_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_calls_user_id ON calls(user_id);
CREATE INDEX IF NOT EXISTS idx_calls_created_at ON calls(created_at);
CREATE INDEX IF NOT EXISTS idx_calls_call_created_at ON calls(call_created_at);
CREATE INDEX IF NOT EXISTS idx_calls_source_type ON calls(source_type);
CREATE INDEX IF NOT EXISTS idx_calls_is_conversational ON calls(is_conversational);
CREATE INDEX IF NOT EXISTS idx_calls_operator_name ON calls(operator_name);
CREATE INDEX IF NOT EXISTS idx_calls_user_date ON calls(user_id, call_created_at);

-- ============================================================
-- 3. DYNAMIC_COLUMNS
-- ============================================================
CREATE TABLE IF NOT EXISTS dynamic_columns (
    id SERIAL PRIMARY KEY,
    column_name VARCHAR(255) NOT NULL,
    title VARCHAR(255) NOT NULL,
    title_en VARCHAR(255),
    title_ru VARCHAR(255),
    title_uz VARCHAR(255),
    description TEXT NOT NULL DEFAULT '',
    summary TEXT,
    summary_en TEXT,
    summary_ru TEXT,
    summary_uz TEXT,
    data_type VARCHAR(50) NOT NULL DEFAULT 'text',
    list_options JSONB,
    number_format VARCHAR(50) DEFAULT 'plain',
    icon VARCHAR(100),
    color VARCHAR(20),
    mention_type VARCHAR(50) DEFAULT 'single',
    is_active BOOLEAN DEFAULT FALSE,
    is_system BOOLEAN DEFAULT FALSE,
    amocrm_field_id INTEGER,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(column_name, user_id)
);

CREATE INDEX IF NOT EXISTS idx_dynamic_columns_user_id ON dynamic_columns(user_id);
CREATE INDEX IF NOT EXISTS idx_dynamic_columns_is_active ON dynamic_columns(is_active);
CREATE INDEX IF NOT EXISTS idx_dynamic_columns_data_type ON dynamic_columns(data_type);

-- ============================================================
-- 4. DYNAMIC_COLUMN_VALUES
-- ============================================================
CREATE TABLE IF NOT EXISTS dynamic_column_values (
    id SERIAL PRIMARY KEY,
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    column_id INTEGER NOT NULL REFERENCES dynamic_columns(id) ON DELETE CASCADE,
    value TEXT,
    confidence DOUBLE PRECISION,
    UNIQUE(call_id, column_id)
);

CREATE INDEX IF NOT EXISTS idx_dynamic_values_call_id ON dynamic_column_values(call_id);
CREATE INDEX IF NOT EXISTS idx_dynamic_values_column_id ON dynamic_column_values(column_id);

-- ============================================================
-- 5. CALL_QUALITY_SCORES
-- ============================================================
CREATE TABLE IF NOT EXISTS call_quality_scores (
    id SERIAL PRIMARY KEY,
    call_id INTEGER NOT NULL UNIQUE REFERENCES calls(id) ON DELETE CASCADE,
    total_score INTEGER,
    opening_score INTEGER,
    discovery_score INTEGER,
    presentation_score INTEGER,
    objection_score INTEGER,
    closing_score INTEGER,
    opening_data JSONB,
    discovery_data JSONB,
    presentation_data JSONB,
    objection_data JSONB,
    closing_data JSONB,
    top_strengths JSONB,
    top_improvements JSONB,
    analyzed_at BIGINT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_quality_scores_call ON call_quality_scores(call_id);
CREATE INDEX IF NOT EXISTS idx_quality_scores_total ON call_quality_scores(total_score);

-- ============================================================
-- 6. OBJECTION_CATEGORIES
-- ============================================================
CREATE TABLE IF NOT EXISTS objection_categories (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    name_uz VARCHAR(255),
    name_ru VARCHAR(255),
    name_en VARCHAR(255),
    description TEXT,
    example_phrases JSONB,
    recommendation TEXT,
    total_count INTEGER DEFAULT 0,
    avg_score DOUBLE PRECISION DEFAULT 0,
    color VARCHAR(20) DEFAULT '#6366f1',
    icon VARCHAR(100) DEFAULT 'solar:chat-round-warning-outline',
    is_system BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(name, user_id)
);

-- ============================================================
-- 7. OBJECTION_INSTANCES
-- ============================================================
CREATE TABLE IF NOT EXISTS objection_instances (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES objection_categories(id) ON DELETE SET NULL,
    operator_id INTEGER,
    operator_name VARCHAR(255),
    objection_text TEXT NOT NULL,
    objection_group VARCHAR(255),
    start_time_sec DOUBLE PRECISION,
    end_time_sec DOUBLE PRECISION,
    duration_sec DOUBLE PRECISION,
    was_handled BOOLEAN DEFAULT FALSE,
    handling_score INTEGER DEFAULT 0,
    was_resolved BOOLEAN DEFAULT FALSE,
    clarifying_questions INTEGER DEFAULT 0,
    was_ignored BOOLEAN DEFAULT FALSE,
    analyzed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_objection_instances_user_id ON objection_instances(user_id);
CREATE INDEX IF NOT EXISTS idx_objection_instances_call_id ON objection_instances(call_id);
CREATE INDEX IF NOT EXISTS idx_objection_instances_category_id ON objection_instances(category_id);

-- ============================================================
-- 8. ANALYSIS_RULES
-- ============================================================
CREATE TABLE IF NOT EXISTS analysis_rules (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    name_en VARCHAR(255),
    name_ru VARCHAR(255),
    name_uz VARCHAR(255),
    description TEXT,
    duration_min INTEGER DEFAULT 30,
    duration_max INTEGER DEFAULT 600,
    operators JSONB,
    call_direction VARCHAR(20),
    source_type VARCHAR(20),
    enable_transcription BOOLEAN DEFAULT TRUE,
    enable_quality_assessment BOOLEAN DEFAULT FALSE,
    enable_objection_analysis BOOLEAN DEFAULT FALSE,
    sampling_rate INTEGER DEFAULT 100,
    is_active BOOLEAN DEFAULT TRUE,
    priority INTEGER DEFAULT 0,
    calls_matched INTEGER DEFAULT 0,
    calls_analyzed INTEGER DEFAULT 0,
    last_matched_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_analysis_rules_user_id ON analysis_rules(user_id);
CREATE INDEX IF NOT EXISTS idx_analysis_rules_is_active ON analysis_rules(is_active);

-- ============================================================
-- 9. ANALYSIS_TASKS
-- ============================================================
CREATE TABLE IF NOT EXISTS analysis_tasks (
    id VARCHAR(255) PRIMARY KEY,
    column_id INTEGER NOT NULL REFERENCES dynamic_columns(id) ON DELETE CASCADE,
    task_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) DEFAULT 'pending',
    progress INTEGER DEFAULT 0,
    total_items INTEGER DEFAULT 0,
    processed_items INTEGER DEFAULT 0,
    result JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_analysis_tasks_status ON analysis_tasks(status);
CREATE INDEX IF NOT EXISTS idx_analysis_tasks_column_id ON analysis_tasks(column_id);

-- ============================================================
-- 10. DOCUMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS documents (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    file_type VARCHAR(50) NOT NULL,
    file_size INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    processing_status VARCHAR(50) DEFAULT 'pending',
    processing_error TEXT,
    extracted_text TEXT,
    num_chunks INTEGER DEFAULT 0,
    num_tokens INTEGER,
    metadata JSONB,
    upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(processing_status);

-- ============================================================
-- 11. COLUMN_DOCUMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS column_documents (
    id SERIAL PRIMARY KEY,
    column_id INTEGER NOT NULL REFERENCES dynamic_columns(id) ON DELETE CASCADE,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(column_id, document_id)
);

-- ============================================================
-- 12. USER_AI_CONFIG
-- ============================================================
CREATE TABLE IF NOT EXISTS user_ai_config (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    bot_name VARCHAR(255) DEFAULT 'Xanavi AI',
    bot_avatar VARCHAR(100) DEFAULT 'atom',
    provider VARCHAR(50) DEFAULT 'gemini',
    model VARCHAR(100) DEFAULT 'gemini-2.5-flash',
    temperature DOUBLE PRECISION DEFAULT 0.4,
    max_tokens INTEGER DEFAULT 4096,
    system_prompt TEXT,
    enabled_tools JSONB DEFAULT '["stats", "operators", "quality", "objections", "search"]',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 13. USER_AGENTS (AI agents per user, can be used across bots)
-- ============================================================
CREATE TABLE IF NOT EXISTS user_agents (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Basic info
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(50) DEFAULT 'brain',

    -- LLM settings
    system_prompt TEXT NOT NULL,
    temperature DOUBLE PRECISION DEFAULT 0.4,
    max_tokens INTEGER DEFAULT 1024,

    -- Variables to include (keys from bot.variables)
    variables JSONB DEFAULT '[]',          -- ["products", "delivery", "contacts"]
    memory_variables JSONB DEFAULT '[]',   -- ["client_name", "client_phone"]

    -- RAG settings
    use_rag BOOLEAN DEFAULT FALSE,
    rag_top_k INTEGER DEFAULT 3,

    -- Intent classification
    intent_keywords JSONB DEFAULT '[]',    -- ["narx", "qancha", "price"]
    intent_description TEXT,               -- When to use this agent

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_default BOOLEAN DEFAULT FALSE,      -- Fallback agent

    -- Metadata
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_agents_user_id ON user_agents(user_id);
CREATE INDEX IF NOT EXISTS idx_user_agents_is_active ON user_agents(is_active);

-- ============================================================
-- 14. CHAT_CONVERSATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS chat_conversations (
    id VARCHAR(255) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255),
    message_count INTEGER DEFAULT 0,
    total_tokens INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_user_id ON chat_conversations(user_id);

-- ============================================================
-- 14. CHAT_MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS chat_messages (
    id SERIAL PRIMARY KEY,
    conversation_id VARCHAR(255) NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    tool_name VARCHAR(100),
    tool_input JSONB,
    tool_output JSONB,
    tokens_input INTEGER,
    tokens_output INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_id ON chat_messages(conversation_id);

-- ============================================================
-- 15. BOTS
-- ============================================================
CREATE TABLE IF NOT EXISTS bots (
    id VARCHAR(36) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(100) DEFAULT 'bot',
    status VARCHAR(50) DEFAULT 'draft',
    version VARCHAR(20) DEFAULT '1.0.0',
    settings JSONB,
    variables JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bots_user_id ON bots(user_id);
CREATE INDEX IF NOT EXISTS idx_bots_status ON bots(status);

-- ============================================================
-- 16. BOT_FLOWS
-- ============================================================
CREATE TABLE IF NOT EXISTS bot_flows (
    id VARCHAR(36) PRIMARY KEY,
    bot_id VARCHAR(36) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    name VARCHAR(255) DEFAULT 'Main Flow',
    nodes JSONB,
    edges JSONB,
    variables JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bot_flows_bot_id ON bot_flows(bot_id);

-- ============================================================
-- 17. BOT_CONVERSATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS bot_conversations (
    id VARCHAR(255) PRIMARY KEY,
    bot_id VARCHAR(36) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    session_id VARCHAR(255),
    user_id INTEGER,
    variables JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bot_conversations_bot_id ON bot_conversations(bot_id);

-- ============================================================
-- 18. BOT_MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS bot_messages (
    id SERIAL PRIMARY KEY,
    conversation_id VARCHAR(255) NOT NULL REFERENCES bot_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT,
    node_id VARCHAR(255),
    metadata JSONB,
    intent_type VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bot_messages_conversation_id ON bot_messages(conversation_id);

-- ============================================================
-- 19. INSTAGRAM_CHATS
-- ============================================================
CREATE TABLE IF NOT EXISTS instagram_chats (
    id SERIAL PRIMARY KEY,
    lead_id INTEGER UNIQUE NOT NULL,
    chat_id VARCHAR(255) NOT NULL,
    contact_id INTEGER,
    contact_name VARCHAR(255),
    instagram_username VARCHAR(255),
    last_message_id VARCHAR(255),
    last_message_at BIGINT,
    last_analyzed_message_id VARCHAR(255),
    analyzed_at BIGINT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_instagram_chats_user_id ON instagram_chats(user_id);
CREATE INDEX IF NOT EXISTS idx_instagram_chats_lead_id ON instagram_chats(lead_id);

-- ============================================================
-- 20. INSTAGRAM_SESSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS instagram_sessions (
    id VARCHAR(255) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bot_id VARCHAR(36) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    device_serial VARCHAR(255) NOT NULL,
    status VARCHAR(50) DEFAULT 'running',
    messages_sent INTEGER DEFAULT 0,
    cycles_completed INTEGER DEFAULT 0,
    last_error TEXT,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    stopped_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_instagram_sessions_user_id ON instagram_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_instagram_sessions_bot_id ON instagram_sessions(bot_id);

-- ============================================================
-- 21. INSTAGRAM_BOT_USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS instagram_bot_users (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bot_id VARCHAR(36) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    instagram_username VARCHAR(255) NOT NULL,
    conversation_id VARCHAR(255),
    first_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_message_at TIMESTAMP,
    last_message_from VARCHAR(50),
    message_count INTEGER DEFAULT 0,
    slide_sent_at TIMESTAMP,
    slide_type VARCHAR(50),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, bot_id, instagram_username)
);

CREATE INDEX IF NOT EXISTS idx_instagram_bot_users_user_id ON instagram_bot_users(user_id);
CREATE INDEX IF NOT EXISTS idx_instagram_bot_users_bot_id ON instagram_bot_users(bot_id);

-- ============================================================
-- 22. USAGE_LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS usage_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    call_id INTEGER REFERENCES calls(id) ON DELETE SET NULL,
    rule_id INTEGER,
    action_type VARCHAR(50) NOT NULL,
    call_duration_seconds INTEGER,
    call_duration_minutes DOUBLE PRECISION,
    unit_price DOUBLE PRECISION NOT NULL,
    quantity DOUBLE PRECISION DEFAULT 1,
    cost_usd DOUBLE PRECISION NOT NULL,
    cost_uzs DOUBLE PRECISION,
    operator_id INTEGER,
    operator_name VARCHAR(255),
    model_used VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON usage_logs(created_at);

-- ============================================================
-- 23. INVOICES
-- ============================================================
CREATE TABLE IF NOT EXISTS invoices (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invoice_number VARCHAR(50) NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    total_calls INTEGER DEFAULT 0,
    total_minutes DOUBLE PRECISION DEFAULT 0,
    transcription_cost DOUBLE PRECISION DEFAULT 0,
    quality_cost DOUBLE PRECISION DEFAULT 0,
    objection_cost DOUBLE PRECISION DEFAULT 0,
    total_cost_usd DOUBLE PRECISION DEFAULT 0,
    total_cost_uzs DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(50) DEFAULT 'paid',
    paid_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(invoice_number, user_id)
);

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);

-- ============================================================
-- 24. ORDERS
-- ============================================================
CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(255) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bot_id VARCHAR(36) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    telegram_user_id VARCHAR(255) NOT NULL,
    telegram_username VARCHAR(255),
    customer_name VARCHAR(255),
    customer_phone VARCHAR(50),
    product_name VARCHAR(255),
    product_quantity INTEGER DEFAULT 1,
    delivery_address TEXT,
    amount INTEGER NOT NULL,
    currency VARCHAR(10) DEFAULT 'UZS',
    status VARCHAR(50) DEFAULT 'pending',
    payment_provider VARCHAR(50),
    payment_id VARCHAR(255),
    card_last4 VARCHAR(4),
    payer_name VARCHAR(255),
    payment_reported_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP,
    delivered_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_bot_id ON orders(bot_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

-- ============================================================
-- 25. PAYMENT_TRANSACTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS payment_transactions (
    id VARCHAR(255) PRIMARY KEY,
    order_id VARCHAR(255) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL,
    provider_transaction_id VARCHAR(255),
    amount INTEGER NOT NULL,
    state INTEGER,
    request_data JSONB,
    response_data JSONB,
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    performed_at TIMESTAMP,
    cancelled_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id ON payment_transactions(order_id);

-- ============================================================
-- DONE
-- ============================================================
-- Run: \i scripts/create_postgres_schema.sql
