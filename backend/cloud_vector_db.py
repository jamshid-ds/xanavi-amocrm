#!/usr/bin/env python3
"""
Cloud Vector DB Service - PostgreSQL + pgvector
Replaces local ChromaDB with cloud-hosted PostgreSQL using pgvector extension.
Supports hybrid search: vector similarity + full-text search with RRF fusion.
"""

import os
import json
import asyncio
import re
from typing import List, Dict, Any, Optional
from pathlib import Path
from urllib.parse import urlparse

# Load .env file (needed when this module is imported before main.py loads dotenv)
from dotenv import load_dotenv
env_path = Path(__file__).parent / '.env'
if env_path.exists():
    load_dotenv(env_path)
else:
    load_dotenv()

import asyncpg


def parse_database_url(url: str) -> dict:
    """
    Parse DATABASE_URL connection string into individual components.
    Supports: postgresql+asyncpg://user:pass@host:port/db?sslmode=require
    """
    # Remove driver prefix (postgresql+asyncpg:// -> postgresql://)
    clean_url = re.sub(r'^\w+\+\w+://', 'postgresql://', url)

    parsed = urlparse(clean_url)

    # Parse query params
    ssl_mode = "require"  # default
    if parsed.query:
        params = dict(p.split('=') for p in parsed.query.split('&') if '=' in p)
        ssl_mode = params.get('sslmode', 'require')

    return {
        'host': parsed.hostname,
        'port': parsed.port or 5432,
        'database': parsed.path.lstrip('/') if parsed.path else 'defaultdb',
        'user': parsed.username,
        'password': parsed.password,
        'ssl': ssl_mode
    }


# SQL for hybrid search with RRF fusion
HYBRID_SEARCH_QUERY = """
WITH vector_results AS (
    SELECT id, content, metadata,
           1 - (embedding <=> $1::vector) AS vector_score,
           ROW_NUMBER() OVER (ORDER BY embedding <=> $1::vector) AS vector_rank
    FROM document_chunks
    WHERE bot_id = $2
    ORDER BY embedding <=> $1::vector
    LIMIT 15
),
text_results AS (
    SELECT id, content, metadata,
           ts_rank(to_tsvector('simple', content), plainto_tsquery('simple', $3)) AS text_score,
           ROW_NUMBER() OVER (ORDER BY ts_rank(to_tsvector('simple', content), plainto_tsquery('simple', $3)) DESC) AS text_rank
    FROM document_chunks
    WHERE bot_id = $2 AND to_tsvector('simple', content) @@ plainto_tsquery('simple', $3)
    LIMIT 15
)
SELECT COALESCE(v.id, t.id) AS id,
       COALESCE(v.content, t.content) AS content,
       COALESCE(v.metadata, t.metadata) AS metadata,
       v.vector_score,
       t.text_score,
       COALESCE(1.0/(60 + v.vector_rank), 0) + COALESCE(1.5/(60 + t.text_rank), 0) AS rrf_score
FROM vector_results v
FULL OUTER JOIN text_results t ON v.id = t.id
ORDER BY rrf_score DESC
LIMIT $4;
"""

# Vector-only search (when no query text provided)
VECTOR_SEARCH_QUERY = """
SELECT id, content, metadata,
       1 - (embedding <=> $1::vector) AS similarity
FROM document_chunks
WHERE bot_id = $2
ORDER BY embedding <=> $1::vector
LIMIT $3;
"""

# Search by document IDs
HYBRID_SEARCH_BY_IDS_QUERY = """
WITH vector_results AS (
    SELECT id, content, metadata,
           1 - (embedding <=> $1::vector) AS vector_score,
           ROW_NUMBER() OVER (ORDER BY embedding <=> $1::vector) AS vector_rank
    FROM document_chunks
    WHERE document_id = ANY($2::int[])
    ORDER BY embedding <=> $1::vector
    LIMIT 15
),
text_results AS (
    SELECT id, content, metadata,
           ts_rank(to_tsvector('simple', content), plainto_tsquery('simple', $3)) AS text_score,
           ROW_NUMBER() OVER (ORDER BY ts_rank(to_tsvector('simple', content), plainto_tsquery('simple', $3)) DESC) AS text_rank
    FROM document_chunks
    WHERE document_id = ANY($2::int[]) AND to_tsvector('simple', content) @@ plainto_tsquery('simple', $3)
    LIMIT 15
)
SELECT COALESCE(v.id, t.id) AS id,
       COALESCE(v.content, t.content) AS content,
       COALESCE(v.metadata, t.metadata) AS metadata,
       COALESCE(1.0/(60 + v.vector_rank), 0) + COALESCE(1.5/(60 + t.text_rank), 0) AS rrf_score
FROM vector_results v
FULL OUTER JOIN text_results t ON v.id = t.id
ORDER BY rrf_score DESC
LIMIT $4;
"""


class CloudVectorDB:
    """
    PostgreSQL + pgvector implementation for vector storage and hybrid search.
    Drop-in replacement for ChromaDB-based VectorDB.
    """

    def __init__(self):
        """Initialize connection parameters from environment.

        Supports two configuration methods:
        1. Individual variables: POSTGRES_HOST, POSTGRES_PORT, etc.
        2. DATABASE_URL: postgresql+asyncpg://user:pass@host:port/db?sslmode=require
        """
        # First try individual environment variables
        self.host = os.getenv("POSTGRES_HOST")
        self.port = int(os.getenv("POSTGRES_PORT", "25060"))
        self.database = os.getenv("POSTGRES_DB", "defaultdb")
        self.user = os.getenv("POSTGRES_USER", "doadmin")
        self.password = os.getenv("POSTGRES_PASSWORD")
        self.ssl = os.getenv("POSTGRES_SSLMODE", "require")

        # Fallback: parse from DATABASE_URL if POSTGRES_HOST not set
        if not self.host:
            database_url = os.getenv("DATABASE_URL", "")
            if database_url and database_url.startswith("postgresql"):
                parsed = parse_database_url(database_url)
                self.host = parsed['host']
                self.port = parsed['port']
                self.database = parsed['database']
                self.user = parsed['user']
                self.password = parsed['password']
                self.ssl = parsed['ssl']
                print(f"CloudVectorDB: Using DATABASE_URL -> {self.host}:{self.port}/{self.database}")

        self.pool: Optional[asyncpg.Pool] = None
        self._initialized = False

    async def connect(self):
        """Create connection pool and ensure schema exists"""
        if self.pool is not None:
            return

        try:
            self.pool = await asyncpg.create_pool(
                host=self.host,
                port=self.port,
                database=self.database,
                user=self.user,
                password=self.password,
                ssl=self.ssl,
                min_size=2,
                max_size=10
            )
            print(f"CloudVectorDB connected to {self.host}")

            async with self.pool.acquire() as conn:
                # Verify pgvector extension
                result = await conn.fetchval(
                    "SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'vector')"
                )
                if not result:
                    # Try to create the extension (requires superuser or appropriate permissions)
                    try:
                        await conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
                        print("   - Created pgvector extension")
                    except Exception as e:
                        raise RuntimeError(f"pgvector extension not installed and cannot create: {e}")

                # Create document_chunks table if not exists
                await conn.execute('''
                    CREATE TABLE IF NOT EXISTS document_chunks (
                        id TEXT PRIMARY KEY,
                        document_id INTEGER NOT NULL,
                        bot_id TEXT NOT NULL,
                        user_id INTEGER NOT NULL,
                        chunk_index INTEGER NOT NULL,
                        content TEXT NOT NULL,
                        embedding vector(768),
                        metadata JSONB,
                        version_id INTEGER,
                        created_at TIMESTAMP DEFAULT NOW()
                    )
                ''')

                # Add version_id column if missing (migration for existing tables)
                has_version_col = await conn.fetchval('''
                    SELECT EXISTS (
                        SELECT FROM information_schema.columns
                        WHERE table_name = 'document_chunks' AND column_name = 'version_id'
                    )
                ''')
                if not has_version_col:
                    await conn.execute('ALTER TABLE document_chunks ADD COLUMN version_id INTEGER')
                    await conn.execute('CREATE INDEX IF NOT EXISTS idx_chunks_version ON document_chunks (version_id)')
                    print("   - Added version_id column to document_chunks")

                # Create indexes (IF NOT EXISTS for safety)
                await conn.execute('''
                    CREATE INDEX IF NOT EXISTS idx_chunks_bot_id ON document_chunks (bot_id)
                ''')
                await conn.execute('''
                    CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON document_chunks (document_id)
                ''')
                await conn.execute('''
                    CREATE INDEX IF NOT EXISTS idx_chunks_version ON document_chunks (version_id)
                ''')

                # Full-text search index
                await conn.execute('''
                    CREATE INDEX IF NOT EXISTS idx_chunks_fulltext ON document_chunks
                    USING gin(to_tsvector('simple', content))
                ''')

                # Vector index (IVFFlat) - only create if table has data
                count = await conn.fetchval("SELECT COUNT(*) FROM document_chunks")
                if count > 0:
                    # Check if vector index exists
                    has_vector_index = await conn.fetchval('''
                        SELECT EXISTS(
                            SELECT 1 FROM pg_indexes
                            WHERE tablename = 'document_chunks' AND indexname = 'idx_chunks_embedding'
                        )
                    ''')
                    if not has_vector_index:
                        try:
                            await conn.execute('''
                                CREATE INDEX idx_chunks_embedding ON document_chunks
                                USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)
                            ''')
                            print("   - Created vector index")
                        except Exception as e:
                            print(f"   - Vector index not created (ok for small datasets): {e}")

                print(f"   - Documents: {count} chunks indexed")

            self._initialized = True

        except Exception as e:
            print(f"CloudVectorDB connection failed: {e}")
            raise

    async def close(self):
        """Close connection pool"""
        if self.pool:
            await self.pool.close()
            self.pool = None

    async def ensure_connected(self):
        """Ensure we have an active connection"""
        if not self.pool:
            await self.connect()

    # ========================================================================
    # DOCUMENT METHODS (RAG)
    # ========================================================================

    async def add(self, ids: List[str], embeddings: List[List[float]],
                  documents: List[str], metadatas: List[Dict[str, Any]]):
        """
        Add document chunks with embeddings.

        Args:
            ids: Unique IDs for chunks (e.g., "doc_123_chunk_0")
            embeddings: Embedding vectors (768 dimensions for Gemini)
            documents: Text chunks
            metadatas: Metadata dict with document_id, bot_id, user_id, chunk_index
        """
        await self.ensure_connected()

        async with self.pool.acquire() as conn:
            # Prepare data for batch insert
            records = []
            for i in range(len(ids)):
                meta = metadatas[i]
                records.append((
                    ids[i],
                    meta.get('document_id'),
                    str(meta.get('bot_id', '')),
                    meta.get('user_id'),
                    meta.get('chunk_index', 0),
                    documents[i],
                    json.dumps(embeddings[i]),  # Convert to JSON string for vector
                    json.dumps(meta),
                    meta.get('version_id')  # Extract version_id from metadata
                ))

            # Batch upsert
            await conn.executemany('''
                INSERT INTO document_chunks
                    (id, document_id, bot_id, user_id, chunk_index, content, embedding, metadata, version_id)
                VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8::jsonb, $9)
                ON CONFLICT (id) DO UPDATE SET
                    content = EXCLUDED.content,
                    embedding = EXCLUDED.embedding,
                    metadata = EXCLUDED.metadata,
                    version_id = EXCLUDED.version_id
            ''', records)

            print(f"CloudVectorDB: Added/updated {len(ids)} chunks")

    async def search_documents_by_bot(self, query_embedding: List[float], bot_id: str,
                                       n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """
        Hybrid search for a bot's documents: vector similarity + full-text search with RRF fusion.

        Args:
            query_embedding: Query embedding vector from Gemini
            bot_id: Bot ID to filter documents
            n_results: Number of results to return
            query_text: Original query text for full-text search

        Returns:
            List of matching chunks with metadata
        """
        await self.ensure_connected()

        print(f"  CloudVectorDB search: bot_id={bot_id}, query='{query_text[:50]}...'")

        async with self.pool.acquire() as conn:
            embedding_str = json.dumps(query_embedding)

            if query_text and query_text.strip():
                # Hybrid search: vector + full-text
                results = await conn.fetch(
                    HYBRID_SEARCH_QUERY,
                    embedding_str, bot_id, query_text, n_results
                )
            else:
                # Vector-only search
                results = await conn.fetch(
                    VECTOR_SEARCH_QUERY,
                    embedding_str, bot_id, n_results
                )

            chunks = []
            for row in results:
                chunks.append({
                    'text': row['content'],
                    'metadata': json.loads(row['metadata']) if row['metadata'] else {},
                    'distance': 1 - (row.get('rrf_score') or row.get('similarity') or 0)
                })

            print(f"  CloudVectorDB found {len(chunks)} chunks")
            return chunks

    async def search_documents_by_ids(self, query_embedding: List[float], document_ids: List[int],
                                       n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """
        Hybrid search for specific document IDs.

        Args:
            query_embedding: Query embedding vector
            document_ids: List of document IDs to search within
            n_results: Number of results
            query_text: Query text for full-text search

        Returns:
            List of matching chunks
        """
        if not document_ids:
            return []

        await self.ensure_connected()

        print(f"  CloudVectorDB search by IDs: document_ids={document_ids}")

        async with self.pool.acquire() as conn:
            embedding_str = json.dumps(query_embedding)

            if query_text and query_text.strip():
                results = await conn.fetch(
                    HYBRID_SEARCH_BY_IDS_QUERY,
                    embedding_str, document_ids, query_text, n_results
                )
            else:
                # Vector-only for specific documents
                results = await conn.fetch('''
                    SELECT id, content, metadata,
                           1 - (embedding <=> $1::vector) AS similarity
                    FROM document_chunks
                    WHERE document_id = ANY($2::int[])
                    ORDER BY embedding <=> $1::vector
                    LIMIT $3
                ''', embedding_str, document_ids, n_results)

            chunks = []
            for row in results:
                chunks.append({
                    'text': row['content'],
                    'metadata': json.loads(row['metadata']) if row['metadata'] else {},
                    'distance': 1 - (row.get('rrf_score') or row.get('similarity') or 0)
                })

            return chunks

    async def search_documents(self, query_embedding: List[float], user_id: int,
                                document_ids: Optional[List[int]] = None,
                                bot_id: Optional[str] = None,
                                n_results: int = 5) -> List[Dict[str, Any]]:
        """
        Search document chunks by embedding similarity (legacy method).

        Args:
            query_embedding: Query embedding vector
            user_id: Filter by user
            document_ids: Optional list of specific document IDs
            bot_id: Optional bot ID filter
            n_results: Number of results

        Returns:
            List of matching chunks
        """
        await self.ensure_connected()

        async with self.pool.acquire() as conn:
            embedding_str = json.dumps(query_embedding)

            # Build query based on filters
            conditions = ["user_id = $2"]
            params = [embedding_str, user_id]
            param_idx = 3

            if bot_id:
                conditions.append(f"bot_id = ${param_idx}")
                params.append(bot_id)
                param_idx += 1

            if document_ids:
                conditions.append(f"document_id = ANY(${param_idx}::int[])")
                params.append(document_ids)
                param_idx += 1

            params.append(n_results)

            query = f'''
                SELECT id, content, metadata,
                       1 - (embedding <=> $1::vector) AS similarity
                FROM document_chunks
                WHERE {" AND ".join(conditions)}
                ORDER BY embedding <=> $1::vector
                LIMIT ${param_idx}
            '''

            results = await conn.fetch(query, *params)

            chunks = []
            for row in results:
                chunks.append({
                    'text': row['content'],
                    'metadata': json.loads(row['metadata']) if row['metadata'] else {},
                    'distance': 1 - row['similarity']
                })

            return chunks

    async def delete_document_chunks(self, document_id: int):
        """Delete all chunks for a document"""
        await self.ensure_connected()

        async with self.pool.acquire() as conn:
            result = await conn.execute(
                'DELETE FROM document_chunks WHERE document_id = $1',
                document_id
            )
            count = int(result.split()[-1])
            print(f"CloudVectorDB: Deleted {count} chunks for document {document_id}")

    async def delete_version_chunks(self, document_id: int, version_id: int):
        """Delete all chunks for a specific version of a document"""
        await self.ensure_connected()

        async with self.pool.acquire() as conn:
            result = await conn.execute(
                'DELETE FROM document_chunks WHERE document_id = $1 AND version_id = $2',
                document_id, version_id
            )
            count = int(result.split()[-1])
            print(f"CloudVectorDB: Deleted {count} chunks for document {document_id}, version {version_id}")

    async def get_document_count(self, bot_id: Optional[str] = None) -> int:
        """Get total document chunk count"""
        await self.ensure_connected()

        async with self.pool.acquire() as conn:
            if bot_id:
                return await conn.fetchval(
                    'SELECT COUNT(*) FROM document_chunks WHERE bot_id = $1',
                    bot_id
                )
            return await conn.fetchval('SELECT COUNT(*) FROM document_chunks')


# ========================================================================
# SYNCHRONOUS WRAPPER
# ========================================================================

class CloudVectorDBSync:
    """
    Synchronous wrapper for CloudVectorDB.
    Works both in sync context and inside existing async event loops (FastAPI/uvicorn).
    """

    def __init__(self):
        self._db = CloudVectorDB()
        self._connected = False
        self._thread_loop = None
        self._thread = None

    def _get_or_create_loop(self):
        """Get existing loop or create a new one in a background thread"""
        try:
            loop = asyncio.get_running_loop()
            # We're inside an async context - need to use thread
            if self._thread_loop is None:
                import threading
                import concurrent.futures

                def run_loop():
                    self._thread_loop = asyncio.new_event_loop()
                    asyncio.set_event_loop(self._thread_loop)
                    self._thread_loop.run_forever()

                self._thread = threading.Thread(target=run_loop, daemon=True)
                self._thread.start()

                # Wait for loop to be ready
                import time
                for _ in range(100):  # max 1 second
                    if self._thread_loop is not None:
                        break
                    time.sleep(0.01)

            return self._thread_loop, True  # (loop, is_threaded)
        except RuntimeError:
            # No running loop - we can create one
            try:
                loop = asyncio.get_event_loop()
            except RuntimeError:
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
            return loop, False

    def _run(self, coro):
        """Run coroutine - handles both sync and async contexts"""
        loop, is_threaded = self._get_or_create_loop()

        if is_threaded:
            # Run in background thread's loop
            import concurrent.futures
            future = asyncio.run_coroutine_threadsafe(coro, loop)
            return future.result(timeout=60)  # 60 second timeout
        else:
            # Run directly in current loop
            return loop.run_until_complete(coro)

    def connect(self):
        """Connect to database"""
        if not self._connected:
            self._run(self._db.connect())
            self._connected = True

    def add(self, ids: List[str], embeddings: List[List[float]],
            documents: List[str], metadatas: List[Dict[str, Any]]):
        """Add document chunks"""
        self.connect()
        self._run(self._db.add(ids, embeddings, documents, metadatas))

    def search_documents_by_bot(self, query_embedding: List[float], bot_id: str,
                                 n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """Hybrid search by bot"""
        self.connect()
        return self._run(self._db.search_documents_by_bot(
            query_embedding, bot_id, n_results, query_text
        ))

    def search_documents_by_ids(self, query_embedding: List[float], document_ids: List[int],
                                 n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """Hybrid search by document IDs"""
        self.connect()
        return self._run(self._db.search_documents_by_ids(
            query_embedding, document_ids, n_results, query_text
        ))

    def search_documents(self, query_embedding: List[float], user_id: int,
                          document_ids: Optional[List[int]] = None,
                          bot_id: Optional[str] = None,
                          n_results: int = 5) -> List[Dict[str, Any]]:
        """Legacy search method"""
        self.connect()
        return self._run(self._db.search_documents(
            query_embedding, user_id, document_ids, bot_id, n_results
        ))

    def delete_document_chunks(self, document_id: int):
        """Delete chunks for a document"""
        self.connect()
        self._run(self._db.delete_document_chunks(document_id))

    def delete_version_chunks(self, document_id: int, version_id: int):
        """Delete chunks for a specific version of a document"""
        self.connect()
        self._run(self._db.delete_version_chunks(document_id, version_id))

    def invalidate_bm25_cache(self, bot_id: str = None):
        """No-op for compatibility with ChromaDB VectorDB"""
        pass

    def get_count(self) -> int:
        """
        Get count of indexed items.
        CloudVectorDB only stores documents, not calls.
        Returns 0 for compatibility with sync_calls_to_vector_db.
        """
        return 0

    def add_call(self, call_id: str, call_data: Dict[str, Any]) -> bool:
        """
        CloudVectorDB only stores documents, not calls.
        Returns False for compatibility with sync_calls_to_vector_db.
        """
        return False


# Global instance
_cloud_vector_db: Optional[CloudVectorDBSync] = None


def get_cloud_vector_db() -> Optional[CloudVectorDBSync]:
    """Get global cloud vector DB instance"""
    global _cloud_vector_db

    if _cloud_vector_db is None:
        # Debug: print what we see
        postgres_host = os.getenv("POSTGRES_HOST")
        postgres_port = os.getenv("POSTGRES_PORT")
        postgres_db = os.getenv("POSTGRES_DB")
        postgres_user = os.getenv("POSTGRES_USER")
        database_url = os.getenv("DATABASE_URL", "")

        print(f"CloudVectorDB config check:")
        print(f"  POSTGRES_HOST: {postgres_host or '(not set)'}")
        print(f"  POSTGRES_PORT: {postgres_port or '(not set)'}")
        print(f"  POSTGRES_DB: {postgres_db or '(not set)'}")
        print(f"  POSTGRES_USER: {postgres_user or '(not set)'}")
        print(f"  DATABASE_URL: {'set' if database_url else '(not set)'}")

        has_database_url = database_url.startswith("postgresql") if database_url else False

        if not postgres_host and not has_database_url:
            print("CloudVectorDB not configured (POSTGRES_HOST or DATABASE_URL not set)")
            return None

        try:
            _cloud_vector_db = CloudVectorDBSync()
            _cloud_vector_db.connect()
        except Exception as e:
            print(f"CloudVectorDB init failed: {e}")
            import traceback
            traceback.print_exc()
            return None

    return _cloud_vector_db


if __name__ == "__main__":
    # Test connection
    import asyncio

    async def test():
        db = CloudVectorDB()
        await db.connect()
        count = await db.get_document_count()
        print(f"Total chunks: {count}")
        await db.close()

    asyncio.run(test())
