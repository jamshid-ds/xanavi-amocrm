#!/usr/bin/env python3
"""
Diagnostic script to test VectorDB on production
Tests CloudVectorDB connection and add() operation
"""
import asyncio
import os
import sys

# Set environment to cloud mode
os.environ['VECTOR_DB_PROVIDER'] = 'cloud'

from backend.vector_db import get_vector_db
from backend.cloud_vector_db import CloudVectorDB, get_cloud_vector_db


async def test_cloud_db_direct():
    """Test CloudVectorDB directly (async)"""
    print("=" * 60)
    print("TEST 1: CloudVectorDB (async) direct connection")
    print("=" * 60)

    try:
        db = CloudVectorDB()
        print("✓ CloudVectorDB instance created")

        await db.connect()
        print("✓ Connected to database")

        # Test add operation with dummy data
        test_ids = ["test_chunk_1"]
        test_embeddings = [[0.1] * 768]  # 768-dim vector
        test_documents = ["This is a test document chunk for diagnostics"]
        test_metadatas = [{
            'document_id': 9999,
            'version_id': 9999,
            'user_id': 1,
            'bot_id': 'test_bot',
            'chunk_index': 0,
            'total_chunks': 1,
            'source': 'test.txt',
            'type': 'document'
        }]

        print("\n  Testing add() operation...")
        await db.add(test_ids, test_embeddings, test_documents, test_metadatas)
        print("✓ add() completed without errors")

        # Check if chunk was inserted
        async with db.pool.acquire() as conn:
            count = await conn.fetchval(
                "SELECT COUNT(*) FROM document_chunks WHERE id = $1",
                test_ids[0]
            )
            print(f"✓ Chunk inserted: {count} row(s)")

            # Clean up test data
            await conn.execute("DELETE FROM document_chunks WHERE id = $1", test_ids[0])
            print("✓ Test data cleaned up")

        await db.close()
        print("\n✅ CloudVectorDB async test PASSED\n")
        return True

    except Exception as e:
        print(f"\n❌ CloudVectorDB async test FAILED: {e}")
        import traceback
        traceback.print_exc()
        return False


def test_cloud_db_sync():
    """Test CloudVectorDBSync (synchronous wrapper)"""
    print("=" * 60)
    print("TEST 2: CloudVectorDBSync (sync wrapper)")
    print("=" * 60)

    try:
        vdb = get_cloud_vector_db()
        if not vdb:
            print("❌ get_cloud_vector_db() returned None")
            return False

        print("✓ CloudVectorDBSync instance retrieved")

        # Test add operation
        test_ids = ["test_chunk_2"]
        test_embeddings = [[0.2] * 768]
        test_documents = ["Test document chunk via sync wrapper"]
        test_metadatas = [{
            'document_id': 9999,
            'version_id': 9999,
            'user_id': 1,
            'bot_id': 'test_bot',
            'chunk_index': 0,
            'total_chunks': 1,
            'source': 'test.txt',
            'type': 'document'
        }]

        print("\n  Testing add() via sync wrapper...")
        vdb.add(test_ids, test_embeddings, test_documents, test_metadatas)
        print("✓ add() completed without errors")

        # Verify insertion
        async def verify():
            db = CloudVectorDB()
            await db.connect()
            async with db.pool.acquire() as conn:
                count = await conn.fetchval(
                    "SELECT COUNT(*) FROM document_chunks WHERE id = $1",
                    test_ids[0]
                )
                await conn.execute("DELETE FROM document_chunks WHERE id = $1", test_ids[0])
            await db.close()
            return count

        count = asyncio.run(verify())
        print(f"✓ Chunk inserted: {count} row(s)")

        print("\n✅ CloudVectorDBSync test PASSED\n")
        return True

    except Exception as e:
        print(f"\n❌ CloudVectorDBSync test FAILED: {e}")
        import traceback
        traceback.print_exc()
        return False


def test_get_vector_db():
    """Test get_vector_db() function"""
    print("=" * 60)
    print("TEST 3: get_vector_db() with VECTOR_DB_PROVIDER=cloud")
    print("=" * 60)

    try:
        vdb = get_vector_db()

        if vdb is None:
            print("❌ get_vector_db() returned None")
            return False

        print(f"✓ get_vector_db() returned: {type(vdb).__name__}")

        # Check if it has required methods
        if not hasattr(vdb, 'add'):
            print("❌ VectorDB instance missing add() method")
            return False

        if not hasattr(vdb, 'get_count'):
            print("❌ VectorDB instance missing get_count() method")
            return False

        if not hasattr(vdb, 'add_call'):
            print("❌ VectorDB instance missing add_call() method")
            return False

        print("✓ All required methods present")

        # Test get_count()
        count = vdb.get_count()
        print(f"✓ get_count() returned: {count}")

        # Test add_call()
        result = vdb.add_call("test_call_123", {"data": "test"})
        print(f"✓ add_call() returned: {result}")

        print("\n✅ get_vector_db() test PASSED\n")
        return True

    except Exception as e:
        print(f"\n❌ get_vector_db() test FAILED: {e}")
        import traceback
        traceback.print_exc()
        return False


async def main():
    """Run all tests"""
    print("\n🔧 VectorDB Production Diagnostics\n")

    results = []

    # Test 1: CloudVectorDB async
    results.append(await test_cloud_db_direct())

    # Test 2: CloudVectorDBSync
    results.append(test_cloud_db_sync())

    # Test 3: get_vector_db()
    results.append(test_get_vector_db())

    # Summary
    print("=" * 60)
    print("SUMMARY")
    print("=" * 60)
    passed = sum(results)
    total = len(results)
    print(f"Tests passed: {passed}/{total}")

    if passed == total:
        print("\n✅ All tests PASSED - VectorDB is working correctly")
    else:
        print(f"\n❌ {total - passed} test(s) FAILED - check errors above")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
