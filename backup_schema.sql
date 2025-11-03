CREATE TABLE users (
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
            );
CREATE TABLE sqlite_sequence(name,seq);
CREATE TABLE dynamic_columns (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                column_name TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                summary TEXT,              -- Short 3-4 word description for tooltip
                summary_en TEXT,           -- English summary
                summary_ru TEXT,           -- Russian summary
                summary_uz TEXT,           -- Uzbek summary
                data_type TEXT NOT NULL,  -- text, number, boolean, list, date
                list_options TEXT,        -- JSON array for list type
                is_active BOOLEAN DEFAULT 0,
                amocrm_field_id INTEGER,  -- AmoCRM custom field ID
                user_id INTEGER NOT NULL,  -- Multi-user support
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, mention_type TEXT DEFAULT 'single', icon TEXT, color TEXT, is_system BOOLEAN DEFAULT 0, number_format TEXT DEFAULT 'plain',
                FOREIGN KEY (user_id) REFERENCES users(id),
                UNIQUE(column_name, user_id)  -- Each user can have columns with same name
            );
CREATE TABLE dynamic_column_values (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                call_id INTEGER NOT NULL,
                column_id INTEGER NOT NULL,
                value TEXT,
                confidence REAL,
                FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE,
                FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE,
                UNIQUE(call_id, column_id)
            );
CREATE TABLE analysis_tasks (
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
            );
CREATE TABLE instagram_chats (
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
            );
CREATE TABLE call_quality_scores (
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
            );
CREATE INDEX idx_instagram_chats_lead
            ON instagram_chats(lead_id)
        ;
CREATE INDEX idx_instagram_chats_updated
            ON instagram_chats(updated_at)
        ;
CREATE INDEX idx_quality_scores_call
            ON call_quality_scores(call_id)
        ;
CREATE INDEX idx_quality_scores_total
            ON call_quality_scores(total_score DESC)
        ;
CREATE TABLE IF NOT EXISTS "calls" (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                amocrm_lead_id TEXT,
                note_id TEXT,
                created_at INTEGER,
                call_created_at INTEGER,

                -- Audio va transcription
                audio_url TEXT,
                transcription TEXT,

                -- Phone number or Instagram username
                phone_number TEXT,

                -- Operator (responsible user from AmoCRM)
                responsible_user_id INTEGER,
                operator_name TEXT,

                -- Token count for transcription
                token_count INTEGER,

                -- Source type: 'call' or 'instagram'
                source_type TEXT DEFAULT 'call',

                -- Multi-user support
                user_id INTEGER NOT NULL, call_direction TEXT DEFAULT NULL,

                FOREIGN KEY (user_id) REFERENCES users(id),
                UNIQUE(note_id, user_id)
            );
CREATE INDEX idx_calls_note_id_user
            ON calls(note_id, user_id)
        ;
