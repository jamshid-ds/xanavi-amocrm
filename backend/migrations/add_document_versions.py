#!/usr/bin/env python3
"""
Migration: Add document versioning support

Creates document_versions table and migrates existing documents to version 1.
Each document can have multiple versions, with one active version at a time.
"""

import asyncio
import sys
import os

# Add project root to path (two levels up from migrations/)
project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, project_root)

from sqlalchemy import text
from backend.db import engine


async def migrate():
    """Run migration"""
    async with engine.begin() as conn:
        # 1. Create document_versions table
        print("1. Creating document_versions table...")
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS document_versions (
                id SERIAL PRIMARY KEY,
                document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                version_number INTEGER NOT NULL DEFAULT 1,

                -- File info (moved from documents)
                filename VARCHAR(500) NOT NULL,
                original_filename VARCHAR(500) NOT NULL,
                file_type VARCHAR(50) NOT NULL,
                file_size INTEGER NOT NULL,
                file_path TEXT NOT NULL,

                -- Processing
                processing_status VARCHAR(50) DEFAULT 'pending',
                processing_error TEXT,
                extracted_text TEXT,
                num_chunks INTEGER DEFAULT 0,
                num_tokens INTEGER,
                keywords TEXT,

                -- Timestamp
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                -- Unique constraint
                CONSTRAINT uq_document_version UNIQUE(document_id, version_number)
            )
        """))
        print("   ✅ Created document_versions table")

        # 2. Create indexes
        print("2. Creating indexes...")
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_doc_versions_document
            ON document_versions(document_id)
        """))
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_doc_versions_user
            ON document_versions(user_id)
        """))
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_doc_versions_status
            ON document_versions(processing_status)
        """))
        print("   ✅ Created indexes")

        # 3. Add active_version_id column to documents
        print("3. Adding active_version_id column to documents...")
        result = await conn.execute(text("""
            SELECT column_name
            FROM information_schema.columns
            WHERE table_name = 'documents' AND column_name = 'active_version_id'
        """))
        if result.fetchone() is None:
            await conn.execute(text("""
                ALTER TABLE documents
                ADD COLUMN active_version_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL
            """))
            print("   ✅ Added active_version_id column")
        else:
            print("   ✅ active_version_id column already exists")

        # 4. Migrate existing documents to version 1
        print("4. Migrating existing documents to version 1...")

        # Check if there are any existing documents without versions
        result = await conn.execute(text("""
            SELECT d.id, d.user_id, d.filename, d.original_filename, d.file_type,
                   d.file_size, d.file_path, d.processing_status, d.processing_error,
                   d.extracted_text, d.num_chunks, d.num_tokens, d.keywords, d.upload_date
            FROM documents d
            WHERE d.active_version_id IS NULL
              AND d.filename IS NOT NULL
              AND d.file_path IS NOT NULL
        """))
        docs_to_migrate = result.fetchall()

        if docs_to_migrate:
            print(f"   Found {len(docs_to_migrate)} documents to migrate...")

            for doc in docs_to_migrate:
                doc_id = doc[0]
                user_id = doc[1]
                filename = doc[2]
                original_filename = doc[3]
                file_type = doc[4]
                file_size = doc[5]
                file_path = doc[6]
                processing_status = doc[7]
                processing_error = doc[8]
                extracted_text = doc[9]
                num_chunks = doc[10]
                num_tokens = doc[11]
                keywords = doc[12]
                upload_date = doc[13]

                # Create version 1 for this document
                result = await conn.execute(text("""
                    INSERT INTO document_versions
                    (document_id, user_id, version_number, filename, original_filename,
                     file_type, file_size, file_path, processing_status, processing_error,
                     extracted_text, num_chunks, num_tokens, keywords, created_at)
                    VALUES
                    (:doc_id, :user_id, 1, :filename, :original_filename,
                     :file_type, :file_size, :file_path, :processing_status, :processing_error,
                     :extracted_text, :num_chunks, :num_tokens, :keywords, :created_at)
                    RETURNING id
                """), {
                    'doc_id': doc_id,
                    'user_id': user_id,
                    'filename': filename,
                    'original_filename': original_filename,
                    'file_type': file_type,
                    'file_size': file_size,
                    'file_path': file_path,
                    'processing_status': processing_status,
                    'processing_error': processing_error,
                    'extracted_text': extracted_text,
                    'num_chunks': num_chunks,
                    'num_tokens': num_tokens,
                    'keywords': keywords,
                    'created_at': upload_date
                })
                version_id = result.scalar()

                # Set as active version
                await conn.execute(text("""
                    UPDATE documents
                    SET active_version_id = :version_id
                    WHERE id = :doc_id
                """), {'version_id': version_id, 'doc_id': doc_id})

                print(f"   ✅ Migrated document {doc_id} → version {version_id}")

            print(f"   ✅ Migrated {len(docs_to_migrate)} documents")
        else:
            print("   ✅ No documents to migrate (all already have versions or no documents exist)")

        # 5. Add version_id to document_chunks (for cloud PostgreSQL vector DB)
        print("5. Checking document_chunks table for version_id column...")
        result = await conn.execute(text("""
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'document_chunks'
            )
        """))
        chunks_table_exists = result.scalar()

        if chunks_table_exists:
            result = await conn.execute(text("""
                SELECT column_name
                FROM information_schema.columns
                WHERE table_name = 'document_chunks' AND column_name = 'version_id'
            """))
            if result.fetchone() is None:
                await conn.execute(text("""
                    ALTER TABLE document_chunks
                    ADD COLUMN version_id INTEGER
                """))
                await conn.execute(text("""
                    CREATE INDEX IF NOT EXISTS idx_chunks_version
                    ON document_chunks(version_id)
                """))
                print("   ✅ Added version_id column to document_chunks")

                # Update existing chunks with version_id from their documents
                await conn.execute(text("""
                    UPDATE document_chunks dc
                    SET version_id = d.active_version_id
                    FROM documents d
                    WHERE dc.document_id = d.id
                      AND dc.version_id IS NULL
                      AND d.active_version_id IS NOT NULL
                """))
                print("   ✅ Updated existing chunks with version_id")
            else:
                print("   ✅ version_id column already exists in document_chunks")
        else:
            print("   ⚠️  document_chunks table does not exist (cloud vector DB not configured)")

        print("\n✅ Migration completed successfully!")


async def rollback():
    """Rollback migration (for testing)"""
    async with engine.begin() as conn:
        print("Rolling back document versioning migration...")

        # Remove active_version_id from documents
        await conn.execute(text("""
            ALTER TABLE documents
            DROP COLUMN IF EXISTS active_version_id
        """))
        print("   ✅ Removed active_version_id from documents")

        # Remove version_id from document_chunks
        result = await conn.execute(text("""
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'document_chunks'
            )
        """))
        if result.scalar():
            await conn.execute(text("""
                DROP INDEX IF EXISTS idx_chunks_version
            """))
            await conn.execute(text("""
                ALTER TABLE document_chunks
                DROP COLUMN IF EXISTS version_id
            """))
            print("   ✅ Removed version_id from document_chunks")

        # Drop document_versions table
        await conn.execute(text("""
            DROP TABLE IF EXISTS document_versions
        """))
        print("   ✅ Dropped document_versions table")

        print("\n✅ Rollback completed!")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--rollback":
        asyncio.run(rollback())
    else:
        asyncio.run(migrate())
