#!/usr/bin/env python3
"""
Fix document versioning migration issues:
1. Fix active_version_id values in documents table (main DB)
2. Add version_id column to document_chunks (cloud vector DB)
"""

import asyncio
import sys
import os

# Add project root to path
project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, project_root)

from dotenv import load_dotenv
load_dotenv(os.path.join(project_root, 'backend', '.env'))

from sqlalchemy import text
from backend.db import engine

# Cloud vector DB connection (separate from main DB)
import asyncpg


async def get_cloud_vector_conn():
    """Get connection to cloud vector DB using POSTGRES_* env vars"""
    host = os.getenv("POSTGRES_HOST")
    port = int(os.getenv("POSTGRES_PORT", "25060"))
    database = os.getenv("POSTGRES_DB", "defaultdb")
    user = os.getenv("POSTGRES_USER")
    password = os.getenv("POSTGRES_PASSWORD")

    if not host or not user or not password:
        print("⚠️  Cloud vector DB not configured (POSTGRES_HOST/USER/PASSWORD not set)")
        return None

    try:
        conn = await asyncpg.connect(
            host=host,
            port=port,
            database=database,
            user=user,
            password=password,
            ssl='require'
        )
        return conn
    except Exception as e:
        print(f"⚠️  Failed to connect to cloud vector DB: {e}")
        return None


async def fix_active_version_ids():
    """Fix active_version_id values in documents table"""
    print("=" * 60)
    print("Step 1: Fixing active_version_id in documents table")
    print("=" * 60)

    async with engine.begin() as conn:
        # Check current state
        result = await conn.execute(text("""
            SELECT d.id, d.active_version_id, dv.id as correct_version_id
            FROM documents d
            LEFT JOIN document_versions dv ON dv.document_id = d.id AND dv.version_number = 1
            WHERE d.active_version_id IS NOT NULL
            ORDER BY d.id
        """))
        docs = result.fetchall()

        if not docs:
            print("   No documents with active_version_id found")
            return

        print(f"   Found {len(docs)} documents to check...")
        fixed_count = 0

        for doc in docs:
            doc_id = doc[0]
            current_version_id = doc[1]
            correct_version_id = doc[2]

            if correct_version_id is None:
                print(f"   ⚠️  Document {doc_id}: no version found in document_versions!")
                continue

            if current_version_id != correct_version_id:
                await conn.execute(text("""
                    UPDATE documents
                    SET active_version_id = :correct_version_id
                    WHERE id = :doc_id
                """), {'correct_version_id': correct_version_id, 'doc_id': doc_id})
                print(f"   ✅ Document {doc_id}: fixed {current_version_id} → {correct_version_id}")
                fixed_count += 1
            else:
                print(f"   ✓ Document {doc_id}: already correct (version_id={correct_version_id})")

        if fixed_count > 0:
            print(f"\n   ✅ Fixed {fixed_count} documents")
        else:
            print("\n   ✅ All documents already have correct active_version_id")


async def fix_cloud_vector_db():
    """Add version_id column to document_chunks in cloud vector DB"""
    print("\n" + "=" * 60)
    print("Step 2: Adding version_id to document_chunks (cloud vector DB)")
    print("=" * 60)

    conn = await get_cloud_vector_conn()
    if not conn:
        return

    try:
        # Check if document_chunks table exists
        result = await conn.fetchval("""
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'document_chunks'
            )
        """)

        if not result:
            print("   ⚠️  document_chunks table does not exist")
            return

        # Check if version_id column exists
        result = await conn.fetchval("""
            SELECT EXISTS (
                SELECT FROM information_schema.columns
                WHERE table_name = 'document_chunks' AND column_name = 'version_id'
            )
        """)

        if result:
            print("   ✅ version_id column already exists")
        else:
            # Add version_id column
            await conn.execute("""
                ALTER TABLE document_chunks
                ADD COLUMN version_id INTEGER
            """)
            print("   ✅ Added version_id column")

            # Create index
            await conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_chunks_version
                ON document_chunks(version_id)
            """)
            print("   ✅ Created index on version_id")

        # Now update existing chunks with version_id from main DB
        print("\n   Updating existing chunks with version_id...")

        # Get document_id -> active_version_id mapping from main DB
        async with engine.begin() as main_conn:
            result = await main_conn.execute(text("""
                SELECT id, active_version_id
                FROM documents
                WHERE active_version_id IS NOT NULL
            """))
            doc_versions = {row[0]: row[1] for row in result.fetchall()}

        if not doc_versions:
            print("   ⚠️  No documents with active_version_id found")
            return

        # Update chunks in cloud vector DB
        updated_count = 0
        for doc_id, version_id in doc_versions.items():
            result = await conn.execute("""
                UPDATE document_chunks
                SET version_id = $1
                WHERE document_id = $2 AND version_id IS NULL
            """, version_id, doc_id)
            if result and 'UPDATE' in result:
                count = int(result.split()[-1])
                if count > 0:
                    updated_count += count
                    print(f"   ✅ Document {doc_id}: updated {count} chunks with version_id={version_id}")

        if updated_count > 0:
            print(f"\n   ✅ Updated {updated_count} chunks total")
        else:
            print("\n   ✅ All chunks already have version_id or no chunks found")

    finally:
        await conn.close()


async def verify():
    """Verify the fix"""
    print("\n" + "=" * 60)
    print("Verification")
    print("=" * 60)

    # Check main DB
    async with engine.begin() as conn:
        result = await conn.execute(text("""
            SELECT d.id, d.active_version_id, dv.id as version_id, dv.version_number
            FROM documents d
            LEFT JOIN document_versions dv ON d.active_version_id = dv.id
            ORDER BY d.id
        """))
        docs = result.fetchall()

        print("\nMain DB - documents table:")
        print("-" * 50)
        for doc in docs:
            status = "✅" if doc[1] == doc[2] else "❌"
            print(f"   {status} Document {doc[0]}: active_version_id={doc[1]}, version.id={doc[2]}, v{doc[3] or '?'}")

    # Check cloud vector DB
    conn = await get_cloud_vector_conn()
    if conn:
        try:
            result = await conn.fetch("""
                SELECT document_id, version_id, COUNT(*) as chunk_count
                FROM document_chunks
                GROUP BY document_id, version_id
                ORDER BY document_id
            """)

            print("\nCloud Vector DB - document_chunks:")
            print("-" * 50)
            for row in result:
                status = "✅" if row['version_id'] else "❌"
                print(f"   {status} Document {row['document_id']}: version_id={row['version_id']}, chunks={row['chunk_count']}")
        finally:
            await conn.close()


async def main():
    print("\n🔧 Document Versioning Fix Script\n")

    await fix_active_version_ids()
    await fix_cloud_vector_db()
    await verify()

    print("\n✅ Fix completed!")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--verify":
        asyncio.run(verify())
    else:
        asyncio.run(main())
