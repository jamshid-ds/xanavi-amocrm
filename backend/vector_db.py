#!/usr/bin/env python3
"""
Vector DB Service - Simple semantic search with ChromaDB
All columns converted to searchable text
"""

import chromadb
from chromadb.config import Settings
from typing import List, Dict, Any, Optional
import json


class VectorDB:
    """Simple vector database for semantic search"""

    def __init__(self, persist_directory: str = "./chroma_db"):
        """Initialize ChromaDB client"""
        self.client = chromadb.Client(Settings(
            persist_directory=persist_directory,
            anonymized_telemetry=False
        ))

        # Get or create collection
        try:
            self.collection = self.client.get_collection("calls")
        except:
            self.collection = self.client.create_collection(
                name="calls",
                metadata={"description": "Call transcriptions and metadata"}
            )

        print(f"✅ VectorDB initialized: {self.collection.count()} calls indexed")

    def add_call(self, call_id: int, call_data: Dict[str, Any]) -> bool:
        """
        Add call to vector DB - ALL columns as searchable text

        Args:
            call_id: Call ID from SQLite
            call_data: Dict with all call fields (transcription, phone, dynamic columns, etc.)

        Returns:
            True if successful
        """
        try:
            # Convert ALL columns to single searchable text
            text_parts = []

            # Add transcription (main searchable content)
            if call_data.get('transcription'):
                text_parts.append(f"Transcription: {call_data['transcription']}")

            # Add phone number
            if call_data.get('phone_number'):
                text_parts.append(f"Phone: {call_data['phone_number']}")

            # Add lead ID
            if call_data.get('amocrm_lead_id'):
                text_parts.append(f"Lead: {call_data['amocrm_lead_id']}")

            # Add ALL dynamic columns
            if call_data.get('dynamic_columns'):
                for col_name, col_value in call_data['dynamic_columns'].items():
                    if col_value:
                        text_parts.append(f"{col_name}: {col_value}")

            # Combine all into single searchable text
            full_text = "\n".join(text_parts)

            # Metadata for filtering (optional)
            metadata = {
                "call_id": str(call_id),
                "phone_number": call_data.get('phone_number', ''),
                "lead_id": call_data.get('amocrm_lead_id', '')
            }

            # Add to ChromaDB
            self.collection.upsert(
                ids=[str(call_id)],
                documents=[full_text],
                metadatas=[metadata]
            )

            return True

        except Exception as e:
            print(f"❌ Error adding call {call_id} to vector DB: {e}")
            return False

    def search(
        self,
        query: str,
        limit: int = 50,
        distance_threshold: float = 1.5
    ) -> List[int]:
        """
        Semantic search across ALL columns with relevance filtering

        Args:
            query: Search query (any language, semantic)
            limit: Max results
            distance_threshold: Max distance for relevant results (lower = more strict)
                               Default 1.5 (cosine distance 0-2, where 0 = identical)

        Returns:
            List of call IDs (sorted by relevance, filtered by threshold)
        """
        try:
            if not query or not query.strip():
                return []

            # ChromaDB semantic search - get more results to filter
            results = self.collection.query(
                query_texts=[query],
                n_results=min(limit * 3, 200),  # Get 3x results for filtering
                include=["distances"]  # type: ignore  # Include distance scores
            )

            # Extract call IDs with distance filtering
            if results and results.get('ids') and results['ids'][0]:
                call_ids = []
                ids_list = results['ids'][0]
                distances_list = results.get('distances')
                distances = distances_list[0] if distances_list is not None else []

                print(f"  📏 Distance range: {min(distances) if distances else 0:.3f} - {max(distances) if distances else 0:.3f}")

                for id_str, distance in zip(ids_list, distances):
                    # Only include results below distance threshold
                    if distance <= distance_threshold:
                        call_ids.append(int(id_str))
                        if len(call_ids) >= limit:
                            break

                print(f"  ✅ Filtered {len(call_ids)} relevant results (from {len(results['ids'][0])} total)")
                return call_ids

            return []

        except Exception as e:
            print(f"❌ Vector search error: {e}")
            return []

    def delete_call(self, call_id: int) -> bool:
        """Delete call from vector DB"""
        try:
            self.collection.delete(ids=[str(call_id)])
            return True
        except Exception as e:
            print(f"❌ Error deleting call {call_id}: {e}")
            return False

    def get_count(self) -> int:
        """Get total indexed calls"""
        try:
            return self.collection.count()
        except:
            return 0


# Global instance
_vector_db = None


def get_vector_db() -> VectorDB:
    """Get global vector DB instance"""
    global _vector_db
    if _vector_db is None:
        _vector_db = VectorDB()
    return _vector_db


if __name__ == "__main__":
    # Test
    vdb = VectorDB()
    print(f"📊 Indexed calls: {vdb.get_count()}")
