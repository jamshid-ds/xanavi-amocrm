#!/usr/bin/env python3
"""
Database module - SQLite with proper structure
Statik: phone_number, transcription, audio_url, call_created_at
Dinamik: barcha field (brand, model, year, service_type, etc.)
"""

import sqlite3
import json
from datetime import datetime
from typing import Optional, List, Dict, Any
from contextlib import contextmanager

DB_PATH = "main.db"


@contextmanager
def get_db():
    """
    Database connection context manager with P2.2 optimizations

    Performance optimizations:
    - WAL mode for concurrent reads
    - Increased cache size (64MB)
    - Memory-mapped I/O (128MB)
    - Increased timeout for busy database
    """
    conn = sqlite3.connect(
        DB_PATH,
        timeout=30.0,  # Increased from default 5s
        check_same_thread=False  # Allow multi-threading (safe with proper locking)
    )
    conn.row_factory = sqlite3.Row

    # P2.2: Performance pragmas
    cursor = conn.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")  # Write-Ahead Logging for concurrent reads
    cursor.execute("PRAGMA synchronous=NORMAL")  # Faster than FULL, safe with WAL
    cursor.execute("PRAGMA cache_size=-64000")  # 64MB cache (negative = KB)
    cursor.execute("PRAGMA temp_store=MEMORY")  # Store temp tables in memory
    cursor.execute("PRAGMA mmap_size=268435456")  # 256MB memory-mapped I/O
    cursor.execute("PRAGMA busy_timeout=30000")  # 30 second busy timeout

    try:
        yield conn
    finally:
        conn.close()


def init_database():
    """Initialize database with proper structure"""
    with get_db() as conn:
        cursor = conn.cursor()

        # 0. Users table - Multi-user authentication
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                amocrm_token TEXT NOT NULL,
                amocrm_domain TEXT NOT NULL,
                amocrm_account_id INTEGER,
                amocrm_user_id INTEGER,
                last_login INTEGER,
                is_active INTEGER DEFAULT 1,
                created_at INTEGER DEFAULT (strftime('%s', 'now'))
            )
        """)

        # 1. Calls table - FAQAT STATIK FIELDLAR (minimal structure)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS calls (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                amocrm_lead_id TEXT,
                note_id TEXT,  -- AmoCRM note ID for deduplication
                created_at INTEGER,
                call_created_at INTEGER,

                -- Audio va transcription
                audio_url TEXT,
                transcription TEXT,

                -- Phone number or Instagram username
                phone_number TEXT,

                -- Operator (responsible user from AmoCRM)
                responsible_user_id INTEGER,
                operator_name TEXT,  -- Cached operator name from AmoCRM

                -- Token count for transcription
                token_count INTEGER,

                -- Response time (seconds operator took to answer)
                response_time INTEGER,

                -- Source type: 'call' or 'instagram'
                source_type TEXT DEFAULT 'call',

                -- Multi-user support
                user_id INTEGER NOT NULL,

                FOREIGN KEY (user_id) REFERENCES users(id),
                UNIQUE(note_id, user_id)
            )
        """)

        # 1.1 Add is_conversational column if not exists (for filtering non-conversational Instagram chats)
        try:
            cursor.execute("ALTER TABLE calls ADD COLUMN is_conversational INTEGER DEFAULT 1")
        except sqlite3.OperationalError:
            pass  # Column already exists

        # 1.2 Add call_direction column if not exists
        try:
            cursor.execute("ALTER TABLE calls ADD COLUMN call_direction TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists

        # 1.3 Create index for is_conversational filtering
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_calls_is_conversational
            ON calls(is_conversational)
        """)

        # 2. Dynamic columns table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS dynamic_columns (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                column_name TEXT NOT NULL,
                title TEXT NOT NULL,
                title_en TEXT,             -- English title
                title_ru TEXT,             -- Russian title
                title_uz TEXT,             -- Uzbek title
                description TEXT NOT NULL,
                summary TEXT,              -- Short 3-4 word description for tooltip
                summary_en TEXT,           -- English summary
                summary_ru TEXT,           -- Russian summary
                summary_uz TEXT,           -- Uzbek summary
                data_type TEXT NOT NULL,  -- text, number, boolean, list, date
                list_options TEXT,        -- JSON array for list type
                number_format TEXT DEFAULT 'plain',  -- Number format: plain, currency, percentage, decimal, integer
                is_active BOOLEAN DEFAULT 0,
                amocrm_field_id INTEGER,  -- AmoCRM custom field ID
                icon TEXT,                 -- Icon name (e.g., "solar:user-outline")
                color TEXT,                -- Hex color (e.g., "#3b82f6")
                mention_type TEXT DEFAULT 'single',  -- Mention type: single, context, analytical (added via migration)
                user_id INTEGER NOT NULL,  -- Multi-user support
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id),
                UNIQUE(column_name, user_id)  -- Each user can have columns with same name
            )
        """)

        # 3. Dynamic column values table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS dynamic_column_values (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                call_id INTEGER NOT NULL,
                column_id INTEGER NOT NULL,
                value TEXT,
                confidence REAL,
                FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE,
                FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE,
                UNIQUE(call_id, column_id)
            )
        """)

        # 4. Analysis tasks table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS analysis_tasks (
                id TEXT PRIMARY KEY,
                column_id INTEGER NOT NULL,
                task_type TEXT NOT NULL,  -- 'test' or 'full_analysis'
                status TEXT DEFAULT 'pending',  -- pending, running, completed, failed
                progress INTEGER DEFAULT 0,
                total_items INTEGER DEFAULT 0,
                processed_items INTEGER DEFAULT 0,
                result TEXT,  -- JSON
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP,
                FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE
            )
        """)

        # 5. Instagram chats table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS instagram_chats (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER UNIQUE NOT NULL,
                chat_id TEXT NOT NULL,
                contact_id INTEGER,
                contact_name TEXT,
                instagram_username TEXT,

                -- Tracking
                last_message_id TEXT,
                last_message_at INTEGER,
                last_analyzed_message_id TEXT,
                analyzed_at INTEGER,

                -- Multi-user support
                user_id INTEGER NOT NULL,

                -- Metadata
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        # Index for faster lookups
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_instagram_chats_lead
            ON instagram_chats(lead_id)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_instagram_chats_updated
            ON instagram_chats(updated_at)
        """)

        # 6. Call quality scores table (5 blocks, 100 points total)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS call_quality_scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                call_id INTEGER NOT NULL UNIQUE,

                -- Total score (0-100)
                total_score INTEGER,

                -- Individual block scores
                opening_score INTEGER,           -- 0-10
                discovery_score INTEGER,         -- 0-25
                presentation_score INTEGER,      -- 0-30
                objection_score INTEGER,         -- 0-20
                closing_score INTEGER,           -- 0-15

                -- Detailed JSON data for each block (scores breakdown, evidence, coaching)
                opening_data TEXT,
                discovery_data TEXT,
                presentation_data TEXT,
                objection_data TEXT,
                closing_data TEXT,

                -- Top insights
                top_strengths TEXT,              -- JSON array
                top_improvements TEXT,           -- JSON array

                -- Metadata
                analyzed_at INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
            )
        """)

        # Index for quality scores
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_quality_scores_call
            ON call_quality_scores(call_id)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_quality_scores_total
            ON call_quality_scores(total_score DESC)
        """)

        # RAG.1: Documents table for RAG feature
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                file_type TEXT NOT NULL,  -- pdf, docx, txt, jpg, png, etc.
                file_size INTEGER NOT NULL,  -- bytes
                file_path TEXT NOT NULL,  -- local path to uploaded file
                upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                user_id INTEGER NOT NULL,  -- Multi-user support

                -- Processing status
                processing_status TEXT DEFAULT 'pending',  -- pending, processing, completed, failed
                processing_error TEXT,

                -- Extracted content
                extracted_text TEXT,  -- Full extracted text
                num_chunks INTEGER DEFAULT 0,  -- Number of chunks created
                num_tokens INTEGER,  -- Total tokens in document

                -- Metadata
                metadata TEXT,  -- JSON: {author, creation_date, etc}

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        # RAG.1: Column-Document mapping table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS column_documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                column_id INTEGER NOT NULL,
                document_id INTEGER NOT NULL,
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
                UNIQUE(column_id, document_id)  -- One document can't be assigned twice to same column
            )
        """)

        # RAG.1: Indexes for documents
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_documents_user
            ON documents(user_id)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_documents_status
            ON documents(processing_status)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_column_documents_column
            ON column_documents(column_id)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_column_documents_document
            ON column_documents(document_id)
        """)

        # ============================================
        # AI Chat System Tables
        # ============================================

        # AI.1: User AI configuration table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS user_ai_config (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL UNIQUE,

                -- Bot settings
                bot_name TEXT DEFAULT 'Xanavi AI',
                bot_avatar TEXT DEFAULT 'atom',

                -- Model settings
                provider TEXT DEFAULT 'gemini',
                model TEXT DEFAULT 'gemini-2.5-flash',
                temperature REAL DEFAULT 0.4,
                max_tokens INTEGER DEFAULT 4096,

                -- System prompt
                system_prompt TEXT,

                -- Enabled tools (JSON array)
                enabled_tools TEXT DEFAULT '["stats", "operators", "quality", "objections", "search"]',

                -- Metadata
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        # AI.2: Chat conversations table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS chat_conversations (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                title TEXT,

                -- Stats
                message_count INTEGER DEFAULT 0,
                total_tokens INTEGER DEFAULT 0,

                -- Metadata
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        # AI.3: Chat messages table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL,

                role TEXT NOT NULL,
                content TEXT NOT NULL,

                -- Tool call info
                tool_name TEXT,
                tool_input TEXT,
                tool_output TEXT,

                -- Token usage
                tokens_input INTEGER,
                tokens_output INTEGER,

                -- Metadata
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
            )
        """)

        # AI: Indexes
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_conversations_user
            ON chat_conversations(user_id)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation
            ON chat_messages(conversation_id)
        """)

        # ============================================
        # AI Bot Builder Tables
        # ============================================

        # BOT.1: Bots table - Main bot configuration
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bots (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                icon TEXT DEFAULT 'bot',
                status TEXT DEFAULT 'draft',
                version TEXT DEFAULT '1.0.0',
                settings TEXT,
                variables TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                published_at TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        # BOT.2: Bot flows table - Visual flow data
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bot_flows (
                id TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                name TEXT DEFAULT 'Main Flow',
                nodes TEXT,
                edges TEXT,
                variables TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE
            )
        """)

        # BOT.3: Knowledge bases for RAG
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bot_knowledge_bases (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                embedding_model TEXT DEFAULT 'text-embedding-3-small',
                chunk_size INTEGER DEFAULT 1000,
                chunk_overlap INTEGER DEFAULT 200,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        # BOT.4: Knowledge documents
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bot_knowledge_documents (
                id TEXT PRIMARY KEY,
                kb_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                file_type TEXT,
                file_size INTEGER,
                chunk_count INTEGER DEFAULT 0,
                status TEXT DEFAULT 'processing',
                error_message TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (kb_id) REFERENCES bot_knowledge_bases(id) ON DELETE CASCADE
            )
        """)

        # BOT.5: Bot conversations
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bot_conversations (
                id TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                session_id TEXT,
                user_id INTEGER,
                variables TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE
            )
        """)

        # BOT.6: Bot messages
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bot_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT,
                node_id TEXT,
                metadata TEXT,
                intent_type TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id) REFERENCES bot_conversations(id) ON DELETE CASCADE
            )
        """)

        # Migration: Add intent_type column if not exists
        try:
            cursor.execute("ALTER TABLE bot_messages ADD COLUMN intent_type TEXT")
        except:
            pass  # Column already exists

        # BOT: Indexes
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bots_user ON bots(user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bots_status ON bots(status)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bot_flows_bot ON bot_flows(bot_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bot_kb_user ON bot_knowledge_bases(user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bot_docs_kb ON bot_knowledge_documents(kb_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bot_convs_bot ON bot_conversations(bot_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_bot_msgs_conv ON bot_messages(conversation_id)")

        # BOT migrations: add variables column
        try:
            cursor.execute("ALTER TABLE bots ADD COLUMN variables TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists

        # ============================================
        # Instagram Runner Tables
        # ============================================

        # INSTA.1: Instagram runner sessions
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS instagram_sessions (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                bot_id TEXT NOT NULL,
                device_serial TEXT NOT NULL,

                -- Status
                status TEXT DEFAULT 'running',  -- running, paused, stopped, error

                -- Stats
                messages_sent INTEGER DEFAULT 0,
                cycles_completed INTEGER DEFAULT 0,
                last_error TEXT,

                -- Timestamps
                started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_activity_at TIMESTAMP,
                stopped_at TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE
            )
        """)

        # INSTA: Indexes
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_insta_sessions_user ON instagram_sessions(user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_insta_sessions_status ON instagram_sessions(status)")

        # INSTA.2: Instagram bot users - track unique Instagram users per bot
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS instagram_bot_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                bot_id TEXT NOT NULL,
                instagram_username TEXT NOT NULL,
                conversation_id TEXT,

                -- Tracking
                first_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_message_at TIMESTAMP,
                last_message_from TEXT,
                message_count INTEGER DEFAULT 0,

                -- DM Slide
                slide_sent_at TIMESTAMP,
                slide_type TEXT,

                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE,
                UNIQUE(user_id, bot_id, instagram_username)
            )
        """)

        # INSTA.2: Indexes
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_ibu_user_bot ON instagram_bot_users(user_id, bot_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_ibu_username ON instagram_bot_users(instagram_username)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_ibu_last_message ON instagram_bot_users(last_message_at)")

        # ============================================
        # INSTAGRAM GRAPH API: Config for official Meta API
        # ============================================

        # IG_GRAPH.1: Instagram Graph API config per bot
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS instagram_graph_config (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                bot_id TEXT NOT NULL UNIQUE,
                page_id TEXT NOT NULL,
                access_token TEXT NOT NULL,
                app_secret TEXT,
                webhook_verify_token TEXT NOT NULL,
                is_active INTEGER DEFAULT 1,
                messages_sent INTEGER DEFAULT 0,
                last_message_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE
            )
        """)

        # IG_GRAPH.1b: Add ig_business_account_id column (webhook sends this, not page_id)
        try:
            cursor.execute("ALTER TABLE instagram_graph_config ADD COLUMN ig_business_account_id TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists

        # IG_GRAPH.1: Indexes
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_igc_page_id ON instagram_graph_config(page_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_igc_user_id ON instagram_graph_config(user_id)")

        # ============================================
        # PAYMENTS: Orders and Payment Transactions
        # ============================================

        # PAY.1: Orders table - Customer orders
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                bot_id TEXT NOT NULL,

                -- Customer info
                telegram_user_id TEXT NOT NULL,
                telegram_username TEXT,
                customer_name TEXT,
                customer_phone TEXT,

                -- Order details
                product_name TEXT,
                product_quantity INTEGER DEFAULT 1,
                delivery_address TEXT,

                -- Payment
                amount INTEGER NOT NULL,  -- in tiyin/cents
                currency TEXT DEFAULT 'UZS',

                -- Status: pending, awaiting_confirmation, paid, cancelled, refunded, delivered
                status TEXT DEFAULT 'pending',

                -- Payment provider: payme, click, manual
                payment_provider TEXT,
                payment_id TEXT,  -- Transaction ID from provider

                -- Manual payment confirmation fields
                card_last4 TEXT,  -- Last 4 digits of payer's card
                payer_name TEXT,  -- Optional payer name
                payment_reported_at TIMESTAMP,  -- When customer reported payment

                -- Timestamps
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                paid_at TIMESTAMP,
                delivered_at TIMESTAMP,

                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE CASCADE
            )
        """)

        # PAY.2: Payment transactions - Webhook logs
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS payment_transactions (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL,

                -- Provider info
                provider TEXT NOT NULL,  -- payme, click
                provider_transaction_id TEXT,

                -- Transaction details
                amount INTEGER NOT NULL,
                state INTEGER,  -- Provider-specific state

                -- Request/Response logging
                request_data TEXT,  -- JSON
                response_data TEXT,  -- JSON

                -- Status: pending, confirmed, cancelled
                status TEXT DEFAULT 'pending',

                -- Timestamps
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                performed_at TIMESTAMP,
                cancelled_at TIMESTAMP,

                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
            )
        """)

        # PAY: Indexes
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_orders_telegram_user ON orders(telegram_user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_orders_bot ON orders(bot_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_payment_trans_order ON payment_transactions(order_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_payment_trans_provider ON payment_transactions(provider, provider_transaction_id)")

        # PAY: Migrations - Add new columns to existing orders table
        try:
            cursor.execute("ALTER TABLE orders ADD COLUMN card_last4 TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists

        try:
            cursor.execute("ALTER TABLE orders ADD COLUMN payer_name TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists

        try:
            cursor.execute("ALTER TABLE orders ADD COLUMN payment_reported_at TIMESTAMP")
        except sqlite3.OperationalError:
            pass  # Column already exists

        # ============================================
        # Mobile Operator Management Tables
        # ============================================

        # OP.1: Operators table - Mobile app users managed by account owners
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS operators (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                login TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                is_active INTEGER DEFAULT 1,
                created_at INTEGER DEFAULT (strftime('%s', 'now')),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        cursor.execute("CREATE INDEX IF NOT EXISTS idx_operators_user_id ON operators(user_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_operators_login ON operators(login)")

        # OP.2: Mobile recordings table - Uploaded audio files pending processing
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS mobile_recordings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                operator_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                original_name TEXT NOT NULL,
                file_path TEXT NOT NULL,
                file_size INTEGER,
                device_path TEXT,
                status TEXT DEFAULT 'pending',
                call_id INTEGER,
                error_message TEXT,
                uploaded_at INTEGER,
                processed_at INTEGER,
                FOREIGN KEY (operator_id) REFERENCES operators(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE SET NULL,
                UNIQUE(original_name, operator_id)
            )
        """)

        cursor.execute("CREATE INDEX IF NOT EXISTS idx_mobile_recordings_status ON mobile_recordings(status)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_mobile_recordings_operator ON mobile_recordings(operator_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_mobile_recordings_user ON mobile_recordings(user_id)")

        # OP: Migration - Add operator_id to calls table
        try:
            cursor.execute("ALTER TABLE calls ADD COLUMN operator_id INTEGER REFERENCES operators(id)")
        except sqlite3.OperationalError:
            pass  # Column already exists

        conn.commit()
        print("✅ Database initialized successfully")


def migrate_old_data():
    """
    Migrate old data structure to new structure
    Convert old static fields (brand, model, year, etc.) to dynamic columns
    """
    with get_db() as conn:
        cursor = conn.cursor()

        # Check if old structure exists
        cursor.execute("PRAGMA table_info(calls)")
        columns = [col[1] for col in cursor.fetchall()]

        old_static_fields = ['brand', 'model', 'year', 'service_type', 'urgency',
                            'decide_to_service', 'arrival_time', 'location',
                            'contact_request', 'summary']

        # Check if migration needed
        if 'brand' not in columns:
            print("✅ Already migrated or no old data")
            return

        print("🔄 Starting migration...")

        # 1. Create dynamic columns for old static fields
        dynamic_columns_map = {
            'brand': {
                'title': 'Бренд',
                'description': 'Марка автомобиля клиента',
                'data_type': 'text'
            },
            'model': {
                'title': 'Модель',
                'description': 'Модель автомобиля клиента',
                'data_type': 'text'
            },
            'year': {
                'title': 'Год',
                'description': 'Год выпуска автомобиля',
                'data_type': 'number'
            },
            'service_type': {
                'title': 'Тип услуги',
                'description': 'Какая услуга нужна клиенту',
                'data_type': 'text'
            },
            'urgency': {
                'title': 'Срочность',
                'description': 'Насколько срочно нужна услуга',
                'data_type': 'list',
                'list_options': json.dumps(['не срочно', 'средняя', 'срочно'])
            },
            'decide_to_service': {
                'title': 'Решение',
                'description': 'Решил ли клиент приехать на сервис',
                'data_type': 'boolean'
            },
            'location': {
                'title': 'Локация',
                'description': 'Откуда клиент или куда едет',
                'data_type': 'text'
            },
            'arrival_time': {
                'title': 'Время прибытия',
                'description': 'Когда клиент планирует приехать',
                'data_type': 'text'
            },
            'contact_request': {
                'title': 'Запрос контакта',
                'description': 'Просил ли клиент контакты',
                'data_type': 'boolean'
            },
            'summary': {
                'title': 'Резюме',
                'description': 'Краткое резюме разговора',
                'data_type': 'text'
            }
        }

        column_id_map = {}

        for field_name, field_data in dynamic_columns_map.items():
            try:
                cursor.execute("""
                    INSERT INTO dynamic_columns (column_name, title, description, data_type, list_options, is_active)
                    VALUES (?, ?, ?, ?, ?, 1)
                """, (
                    field_name,
                    field_data['title'],
                    field_data['description'],
                    field_data['data_type'],
                    field_data.get('list_options')
                ))
                column_id_map[field_name] = cursor.lastrowid
                print(f"  ✓ Created dynamic column: {field_data['title']}")
            except sqlite3.IntegrityError:
                # Column already exists
                cursor.execute("SELECT id FROM dynamic_columns WHERE column_name = ?", (field_name,))
                column_id_map[field_name] = cursor.fetchone()[0]

        # 2. Migrate existing dynamic_columns if they exist
        cursor.execute("PRAGMA table_info(dynamic_columns)")
        old_dynamic_cols = [col[1] for col in cursor.fetchall()]

        if 'prompt_instruction' in old_dynamic_cols:
            # Old dynamic columns exist, migrate them
            cursor.execute("""
                SELECT id, column_name, title, description, variant_type, variant_options
                FROM dynamic_columns
                WHERE column_name NOT IN ({})
            """.format(','.join(['?' for _ in dynamic_columns_map.keys()])),
                tuple(dynamic_columns_map.keys()))

            old_dynamic = cursor.fetchall()
            for col in old_dynamic:
                print(f"  ✓ Migrated old dynamic column: {col[2]}")

        # 3. Migrate values from old calls table
        cursor.execute("SELECT * FROM calls")
        calls = cursor.fetchall()

        migrated_values = 0
        for call in calls:
            call_dict = dict(call)
            call_id = call_dict['id']

            for field_name, column_id in column_id_map.items():
                value = call_dict.get(field_name)

                if value is not None and value != '' and value != 'null':
                    try:
                        cursor.execute("""
                            INSERT OR REPLACE INTO dynamic_column_values
                            (call_id, column_id, value, confidence)
                            VALUES (?, ?, ?, ?)
                        """, (call_id, column_id, str(value), 0.9))
                        migrated_values += 1
                    except Exception as e:
                        print(f"  ⚠️  Error migrating value for call {call_id}, field {field_name}: {e}")

        conn.commit()
        print(f"✅ Migration completed: {migrated_values} values migrated")
        print(f"✅ Created {len(column_id_map)} dynamic columns")


if __name__ == "__main__":
    print("=" * 60)
    print("DATABASE INITIALIZATION")
    print("=" * 60)
    init_database()
    migrate_old_data()
    print("=" * 60)
    print("✅ DONE")
