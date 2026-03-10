#!/usr/bin/env python3
"""
One-time cleanup script to remove deleted document IDs from bot_flows.nodes
Usage: cd backend && python scripts/cleanup_deleted_doc.py 24
"""

import sys
import os
import json

# Add backend directory to path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, backend_dir)

from dotenv import load_dotenv
project_root = os.path.dirname(backend_dir)
load_dotenv(os.path.join(project_root, '.env'))

import asyncio
import re
from sqlalchemy import select, String, DateTime
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.dialects.postgresql import JSONB
from typing import Any, Optional
from contextlib import asynccontextmanager
from datetime import datetime

# Direct database setup (fully self-contained, no external imports)
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///main.db")

# Remove sslmode from URL (asyncpg uses 'ssl' in connect_args instead)
clean_url = re.sub(r'[?&]sslmode=[^&]*', '', DATABASE_URL)
clean_url = re.sub(r'\?$', '', clean_url)  # Remove trailing ?

# Configure engine with SSL for PostgreSQL
if DATABASE_URL.startswith("postgresql"):
    engine = create_async_engine(
        clean_url,
        echo=False,
        connect_args={"ssl": "require"} if "digitalocean" in DATABASE_URL.lower() else {}
    )
else:
    engine = create_async_engine(DATABASE_URL, echo=False)
AsyncSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class BotFlow(Base):
    """Minimal BotFlow model for cleanup script"""
    __tablename__ = "bot_flows"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    bot_id: Mapped[str] = mapped_column(String(36), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    nodes: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


@asynccontextmanager
async def get_async_db():
    session = AsyncSessionLocal()
    try:
        yield session
        await session.commit()
    except Exception:
        await session.rollback()
        raise
    finally:
        await session.close()


async def cleanup_document_id(doc_id: int):
    """Remove document ID from all bot_flows.nodes rag_document_ids"""

    print(f"Cleaning up document ID {doc_id} from bot_flows...")

    async with get_async_db() as session:
        result = await session.execute(select(BotFlow))
        flows = result.scalars().all()

        modified_count = 0

        for flow in flows:
            if not flow.nodes:
                continue

            try:
                # JSONB returns list/dict directly, but handle string for safety
                nodes = json.loads(flow.nodes) if isinstance(flow.nodes, str) else list(flow.nodes)
                modified = False

                for node in nodes:
                    if isinstance(node, dict) and 'data' in node:
                        data = node['data']

                        # Check direct rag_document_ids in data
                        if 'rag_document_ids' in data and isinstance(data['rag_document_ids'], list):
                            if doc_id in data['rag_document_ids']:
                                data['rag_document_ids'].remove(doc_id)
                                modified = True
                                print(f"  ✓ Flow {flow.id}, node {node.get('id')}: removed doc {doc_id} from data")

                        # Check rag_document_ids inside data.agent (agentRouter nodes)
                        if 'agent' in data and isinstance(data['agent'], dict):
                            agent = data['agent']
                            if 'rag_document_ids' in agent and isinstance(agent['rag_document_ids'], list):
                                if doc_id in agent['rag_document_ids']:
                                    agent['rag_document_ids'].remove(doc_id)
                                    modified = True
                                    print(f"  ✓ Flow {flow.id}, node {node.get('id')}: removed doc {doc_id} from agent")

                if modified:
                    flow.nodes = nodes  # JSONB handles serialization
                    flow.updated_at = datetime.utcnow()  # Update timestamp
                    flag_modified(flow, "nodes")  # Tell SQLAlchemy the column changed
                    modified_count += 1

            except (json.JSONDecodeError, TypeError) as e:
                print(f"  ⚠ Failed to parse flow {flow.id}: {e}")

        if modified_count > 0:
            print(f"\n✅ Updated {modified_count} flow(s)")
        else:
            print(f"\n✓ Document {doc_id} not found in any flows")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: cd backend && python scripts/cleanup_deleted_doc.py <document_id>")
        print("Example: cd backend && python scripts/cleanup_deleted_doc.py 24")
        sys.exit(1)

    try:
        doc_id = int(sys.argv[1])
    except ValueError:
        print("Error: document_id must be an integer")
        sys.exit(1)

    asyncio.run(cleanup_document_id(doc_id))
