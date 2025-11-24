-- Add indexes to documents table for better query performance
-- Run this migration to improve document listing and filtering

-- Index on user_id for faster user-specific queries
CREATE INDEX IF NOT EXISTS idx_documents_user_id
ON documents(user_id);

-- Index on processing_status for filtering by status
CREATE INDEX IF NOT EXISTS idx_documents_status
ON documents(processing_status);

-- Composite index for user + status filtering
CREATE INDEX IF NOT EXISTS idx_documents_user_status
ON documents(user_id, processing_status);

-- Index on upload_date for sorting (DESC order is default in queries)
CREATE INDEX IF NOT EXISTS idx_documents_upload_date
ON documents(upload_date DESC);

-- Composite index for optimized paginated queries
CREATE INDEX IF NOT EXISTS idx_documents_user_date
ON documents(user_id, upload_date DESC);

-- Analysis
ANALYZE documents;

SELECT '✅ Documents indexes created successfully!' as status;
