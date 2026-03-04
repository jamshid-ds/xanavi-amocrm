#!/usr/bin/env python3
"""
Test document processing end-to-end
Simulates actual document upload and processing
"""
import asyncio
import os
import sys

os.environ['VECTOR_DB_PROVIDER'] = 'cloud'

from backend.document_processor import process_document, get_document_processor
from backend.db import get_async_db
from backend.db.models import Document
from backend.db.models.document import DocumentVersion
from sqlalchemy import select


async def test_document_processing():
    """Test processing a real uploaded document"""
    print("=" * 60)
    print("TEST: Document Processing End-to-End")
    print("=" * 60)

    try:
        # Find the most recent document version
        print("  Connecting to database...")
        async with get_async_db() as session:
            print("  Connected! Querying document versions...")
            result = await session.execute(
                select(DocumentVersion)
                .order_by(DocumentVersion.id.desc())
                .limit(1)
            )
            version = result.scalar_one_or_none()

            if not version:
                print("❌ No document versions found in database")
                return False

            document_id = version.document_id
            version_id = version.id

            print(f"✓ Found document {document_id}, version {version_id}")
            print(f"  File: {version.original_filename}")
            print(f"  Status: {version.processing_status}")
            print(f"  Chunks: {version.num_chunks}")

            # Get document info
            result = await session.execute(
                select(Document).where(Document.id == document_id)
            )
            doc = result.scalar_one()

            print(f"  Bot ID: {doc.bot_id}")
            print(f"  User ID: {doc.user_id}")

        # Check if file exists
        if not os.path.exists(version.file_path):
            print(f"❌ File not found: {version.file_path}")
            return False

        print(f"✓ File exists: {version.file_path}")

        # Test the processor
        print("\n📄 Testing document processor...")
        processor = get_document_processor()

        # Check Gemini client
        if not processor.client:
            print("❌ Gemini client not initialized")
            return False

        print("✓ Gemini client initialized")

        # Test text extraction (without full processing)
        print("\n  Testing text extraction...")
        try:
            text = processor.extract_text(version.file_path, version.file_type)
            print(f"✓ Extracted {len(text)} characters")

            # Test chunking
            chunks = processor.chunk_text(text)
            print(f"✓ Created {len(chunks)} chunks")

        except Exception as e:
            print(f"❌ Text extraction failed: {e}")
            import traceback
            traceback.print_exc()
            return False

        print("\n  Testing VectorDB connection...")
        from backend.vector_db import get_vector_db
        vdb = get_vector_db()

        if not vdb:
            print("❌ VectorDB not available")
            return False

        print(f"✓ VectorDB available: {type(vdb).__name__}")

        # Now test FULL processing
        print("\n📝 Running FULL document processing...")
        print("  This will generate embeddings and store in VectorDB...")

        try:
            await process_document(document_id, version_id)
            print("✅ Process completed without exceptions")

        except Exception as e:
            print(f"❌ Processing failed with exception: {e}")
            import traceback
            traceback.print_exc()
            return False

        # Verify chunks were saved
        print("\n  Verifying chunks in VectorDB...")
        from backend.cloud_vector_db import CloudVectorDB

        db = CloudVectorDB()
        await db.connect()

        async with db.pool.acquire() as conn:
            count = await conn.fetchval(
                "SELECT COUNT(*) FROM document_chunks WHERE document_id = $1 AND version_id = $2",
                document_id, version_id
            )
            print(f"  Chunks in vector_db: {count}")

            if count == 0:
                print("❌ No chunks found in vector_db after processing!")

                # Check if version was updated
                async with get_async_db() as session:
                    result = await session.execute(
                        select(DocumentVersion).where(DocumentVersion.id == version_id)
                    )
                    updated_version = result.scalar_one()
                    print(f"\n  Version status after processing:")
                    print(f"    Status: {updated_version.processing_status}")
                    print(f"    Error: {updated_version.processing_error}")
                    print(f"    Chunks: {updated_version.num_chunks}")
                    print(f"    Tokens: {updated_version.num_tokens}")

                return False
            else:
                print(f"✅ {count} chunks saved successfully!")
                return True

        await db.close()

    except Exception as e:
        print(f"\n❌ Test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


async def main():
    """Run test"""
    print("\n🔧 Document Upload & Processing Test\n")

    result = await test_document_processing()

    if result:
        print("\n✅ Test PASSED - Document processing works correctly")
    else:
        print("\n❌ Test FAILED - Check errors above")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
