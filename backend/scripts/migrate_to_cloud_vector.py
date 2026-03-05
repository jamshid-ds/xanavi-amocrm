#!/usr/bin/env python3
"""
Migration script: ChromaDB -> PostgreSQL + pgvector

This script exports all document chunks from local ChromaDB
and imports them into cloud PostgreSQL with pgvector.

Usage:
    1. Set up PostgreSQL with pgvector extension
    2. Configure environment variables (POSTGRES_HOST, etc.)
    3. Run: python scripts/migrate_to_cloud_vector.py

Before running, ensure the database schema is created:

    CREATE EXTENSION IF NOT EXISTS vector;

    CREATE TABLE document_chunks (
        id TEXT PRIMARY KEY,
        document_id INTEGER NOT NULL,
        bot_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        embedding vector(768),
        metadata JSONB,
        created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX idx_chunks_embedding ON document_chunks
        USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
    CREATE INDEX idx_chunks_fulltext ON document_chunks
        USING gin(to_tsvector('simple', content));
    CREATE INDEX idx_chunks_bot_id ON document_chunks (bot_id);
    CREATE INDEX idx_chunks_doc_id ON document_chunks (document_id);
"""

import os
import sys
import asyncio
import json

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
load_dotenv()

from vector_db import VectorDB
from cloud_vector_db import CloudVectorDB


async def migrate():
    """Migrate documents from ChromaDB to PostgreSQL + pgvector"""

    print("=" * 60)
    print("ChromaDB -> PostgreSQL + pgvector Migration")
    print("=" * 60)

    # Initialize local ChromaDB
    print("\n1. Connecting to local ChromaDB...")
    try:
        local_db = VectorDB()
        local_count = local_db.documents_collection.count()
        print(f"   Found {local_count} document chunks in ChromaDB")
    except Exception as e:
        print(f"   ERROR: Failed to connect to ChromaDB: {e}")
        return False

    if local_count == 0:
        print("   No documents to migrate. Exiting.")
        return True

    # Initialize cloud PostgreSQL
    print("\n2. Connecting to PostgreSQL...")
    try:
        cloud_db = CloudVectorDB()
        await cloud_db.connect()
        cloud_count = await cloud_db.get_document_count()
        print(f"   Connected! Current cloud count: {cloud_count} chunks")
    except Exception as e:
        print(f"   ERROR: Failed to connect to PostgreSQL: {e}")
        return False

    # Export from ChromaDB
    print("\n3. Exporting from ChromaDB...")
    try:
        results = local_db.documents_collection.get(
            include=["embeddings", "documents", "metadatas"]
        )

        ids = results.get('ids', [])
        embeddings = results.get('embeddings', [])
        documents = results.get('documents', [])
        metadatas = results.get('metadatas', [])

        print(f"   Exported {len(ids)} chunks")

        if not ids:
            print("   No data to migrate.")
            return True

    except Exception as e:
        print(f"   ERROR: Failed to export from ChromaDB: {e}")
        return False

    # Import to PostgreSQL in batches
    print("\n4. Importing to PostgreSQL...")
    batch_size = 100
    total_imported = 0
    errors = 0

    # Check if embeddings exist (handle numpy arrays)
    has_embeddings = embeddings is not None and len(embeddings) > 0

    if not has_embeddings:
        print("   ERROR: No embeddings found in ChromaDB. Cannot migrate.")
        return False

    for i in range(0, len(ids), batch_size):
        batch_ids = ids[i:i + batch_size]
        batch_embeddings = embeddings[i:i + batch_size]
        batch_documents = documents[i:i + batch_size] if documents else [''] * len(batch_ids)
        batch_metadatas = metadatas[i:i + batch_size] if metadatas else [{}] * len(batch_ids)

        # Skip if batch is empty
        if len(batch_ids) == 0:
            continue

        try:
            # Convert numpy arrays to lists if needed
            batch_embeddings_list = [
                emb.tolist() if hasattr(emb, 'tolist') else list(emb)
                for emb in batch_embeddings
            ]

            await cloud_db.add(
                ids=list(batch_ids),
                embeddings=batch_embeddings_list,
                documents=list(batch_documents),
                metadatas=list(batch_metadatas)
            )
            total_imported += len(batch_ids)
            print(f"   Batch {i // batch_size + 1}: Imported {len(batch_ids)} chunks (total: {total_imported})")

        except Exception as e:
            errors += 1
            print(f"   Batch {i // batch_size + 1}: ERROR - {e}")

    # Verify
    print("\n5. Verifying migration...")
    final_cloud_count = await cloud_db.get_document_count()
    print(f"   ChromaDB chunks: {local_count}")
    print(f"   PostgreSQL chunks: {final_cloud_count}")
    print(f"   Imported: {total_imported}")
    print(f"   Errors: {errors}")

    # Close connections
    await cloud_db.close()

    print("\n" + "=" * 60)
    if final_cloud_count >= local_count and errors == 0:
        print("Migration completed successfully!")
        print("\nNext steps:")
        print("1. Test search quality by comparing results")
        print("2. Set VECTOR_DB_PROVIDER=cloud in .env")
        print("3. Restart the backend")
    else:
        print("Migration completed with issues. Please review errors above.")
    print("=" * 60)

    return errors == 0


async def verify_search():
    """Compare search results between ChromaDB and PostgreSQL"""

    print("\n" + "=" * 60)
    print("Search Quality Verification")
    print("=" * 60)

    # This requires a sample query embedding
    # You can run this after migration to compare results

    print("To verify search quality:")
    print("1. Make a test query to both databases")
    print("2. Compare top-5 results")
    print("3. Ensure similar documents are returned")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Migrate ChromaDB to PostgreSQL + pgvector")
    parser.add_argument("--verify", action="store_true", help="Verify search quality after migration")

    args = parser.parse_args()

    if args.verify:
        asyncio.run(verify_search())
    else:
        success = asyncio.run(migrate())
        sys.exit(0 if success else 1)
