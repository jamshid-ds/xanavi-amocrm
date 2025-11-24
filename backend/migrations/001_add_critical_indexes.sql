-- Migration 001: Add Critical Performance Indexes
-- Created: 2025-01-22
-- Purpose: Fix slow queries by adding missing indexes on frequently filtered columns

-- ============================================================================
-- CALLS TABLE INDEXES (most critical - used in every query)
-- ============================================================================

-- Index on user_id - EVERY query filters by user_id
CREATE INDEX IF NOT EXISTS idx_calls_user_id
ON calls(user_id);

-- Index on call_created_at - used for ORDER BY and date range filters
CREATE INDEX IF NOT EXISTS idx_calls_call_created_at
ON calls(call_created_at DESC);

-- Index on responsible_user_id - used for operator filtering
CREATE INDEX IF NOT EXISTS idx_calls_responsible_user_id
ON calls(responsible_user_id);

-- Index on source_type - used for source filtering (call/instagram)
CREATE INDEX IF NOT EXISTS idx_calls_source_type
ON calls(source_type);

-- Index on phone_number - used for LIKE searches
CREATE INDEX IF NOT EXISTS idx_calls_phone_number
ON calls(phone_number);

-- Composite index for common query pattern: user + date range
CREATE INDEX IF NOT EXISTS idx_calls_user_date
ON calls(user_id, call_created_at DESC);

-- Index on note_id for deduplication checks
CREATE INDEX IF NOT EXISTS idx_calls_note_id
ON calls(note_id);

-- ============================================================================
-- DYNAMIC_COLUMN_VALUES TABLE INDEXES (N+1 query fix)
-- ============================================================================

-- Composite index for JOIN operations - CRITICAL for N+1 fix
CREATE INDEX IF NOT EXISTS idx_dcv_call_column
ON dynamic_column_values(call_id, column_id);

-- Index on column_id for aggregation queries
CREATE INDEX IF NOT EXISTS idx_dcv_column_id
ON dynamic_column_values(column_id);

-- ============================================================================
-- DYNAMIC_COLUMNS TABLE INDEXES
-- ============================================================================

-- Index on user_id + is_active for fetching active columns
CREATE INDEX IF NOT EXISTS idx_columns_user_active
ON dynamic_columns(user_id, is_active);

-- ============================================================================
-- USERS TABLE INDEXES
-- ============================================================================

-- Index on username for login queries
CREATE INDEX IF NOT EXISTS idx_users_username
ON users(username);

-- Index on is_active for filtering active users
CREATE INDEX IF NOT EXISTS idx_users_active
ON users(is_active);

-- ============================================================================
-- ANALYSIS_TASKS TABLE INDEXES
-- ============================================================================

-- Index on column_id for task lookups
CREATE INDEX IF NOT EXISTS idx_tasks_column_id
ON analysis_tasks(column_id);

-- Index on status for filtering pending/running tasks
CREATE INDEX IF NOT EXISTS idx_tasks_status
ON analysis_tasks(status);

-- ============================================================================
-- CALL_QUALITY_SCORES TABLE INDEXES
-- ============================================================================

-- Index on call_id for JOIN operations (already exists but ensure it's there)
CREATE INDEX IF NOT EXISTS idx_quality_call_id
ON call_quality_scores(call_id);
