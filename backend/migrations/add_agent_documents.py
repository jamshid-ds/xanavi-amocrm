#!/usr/bin/env python3
"""
Migration: Add agent_documents table and display_name column

This table links documents to AI agents for RAG functionality.
Each agent can have multiple documents, and each document can be linked to multiple agents.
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
        # 1. Create agent_documents table
        print("Creating agent_documents table...")
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS agent_documents (
                id SERIAL PRIMARY KEY,
                agent_id VARCHAR(36) NOT NULL REFERENCES user_agents(id) ON DELETE CASCADE,
                document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(agent_id, document_id)
            )
        """))
        print("✅ Created agent_documents table")

        # 2. Create indexes
        print("Creating indexes...")
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_agent_documents_agent
            ON agent_documents(agent_id)
        """))
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_agent_documents_document
            ON agent_documents(document_id)
        """))
        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_agent_documents_user
            ON agent_documents(user_id)
        """))
        print("✅ Created indexes")

        # 3. Add display_name column to documents
        print("Adding display_name column to documents...")
        # Check if column already exists
        result = await conn.execute(text("""
            SELECT column_name
            FROM information_schema.columns
            WHERE table_name = 'documents' AND column_name = 'display_name'
        """))
        if result.fetchone() is None:
            await conn.execute(text("""
                ALTER TABLE documents
                ADD COLUMN display_name VARCHAR(255)
            """))
            print("✅ Added display_name column")
        else:
            print("✅ display_name column already exists")

        print("\nMigration completed successfully!")


if __name__ == "__main__":
    asyncio.run(migrate())
