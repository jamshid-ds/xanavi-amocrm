#!/usr/bin/env python3
"""
Vector DB Service - Hybrid Search with BM25 + Vector Similarity
Supports multilingual text (Uzbek, Russian, English)
"""

import os
import chromadb
from typing import List, Dict, Any, Optional
import json
import re
from rank_bm25 import BM25Okapi


class VectorDB:
    """Hybrid search database combining BM25 keyword search + vector similarity"""

    def __init__(self, persist_directory: str = "./chroma_db"):
        """Initialize ChromaDB client and BM25 index"""
        # Use PersistentClient for local storage (modern API)
        self.client = chromadb.PersistentClient(
            path=persist_directory
        )

        # Get or create collection for calls
        try:
            self.collection = self.client.get_collection("calls")
        except:
            self.collection = self.client.create_collection(
                name="calls",
                metadata={"description": "Call transcriptions and metadata"}
            )

        # RAG: Get or create collection for documents
        try:
            self.documents_collection = self.client.get_collection("documents")
        except:
            self.documents_collection = self.client.create_collection(
                name="documents",
                metadata={"description": "Document chunks for RAG"}
            )

        # BM25 index cache per bot_id
        self._bm25_cache: Dict[str, Dict[str, Any]] = {}

        try:
            print(f"✅ VectorDB initialized:")
            print(f"   - Calls: {self.collection.count()} indexed")
            print(f"   - Documents: {self.documents_collection.count()} chunks indexed")
        except Exception as e:
            print(f"⚠️ VectorDB initialized but count failed: {e}")

    # Uzbek Latin to Cyrillic mapping
    _UZ_LATIN_TO_CYRILLIC = {
        'a': 'а', 'b': 'б', 'c': 'с', 'd': 'д', 'e': 'е', 'f': 'ф',
        'g': 'г', 'h': 'ҳ', 'i': 'и', 'j': 'ж', 'k': 'к', 'l': 'л',
        'm': 'м', 'n': 'н', 'o': 'о', 'p': 'п', 'q': 'қ', 'r': 'р',
        's': 'с', 't': 'т', 'u': 'у', 'v': 'в', 'x': 'х', 'y': 'й',
        'z': 'з', "o'": 'ў', "g'": 'ғ', 'sh': 'ш', 'ch': 'ч', 'ng': 'нг',
        "'": 'ъ'
    }

    # Cyrillic to Latin mapping
    _UZ_CYRILLIC_TO_LATIN = {
        'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e',
        'ё': 'yo', 'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k',
        'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r',
        'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'x', 'ц': 'ts',
        'ч': 'ch', 'ш': 'sh', 'щ': 'sh', 'ъ': "'", 'ы': 'i', 'ь': '',
        'э': 'e', 'ю': 'yu', 'я': 'ya', 'ў': "o'", 'қ': 'q', 'ғ': "g'",
        'ҳ': 'h'
    }

    def _transliterate_to_cyrillic(self, text: str) -> str:
        """Convert Uzbek Latin to Cyrillic"""
        result = text.lower()
        # Handle digraphs first (order matters!)
        for lat, cyr in [("o'", 'ў'), ("g'", 'ғ'), ('sh', 'ш'), ('ch', 'ч'), ('ng', 'нг')]:
            result = result.replace(lat, cyr)
        # Then single letters
        for lat, cyr in self._UZ_LATIN_TO_CYRILLIC.items():
            if len(lat) == 1:
                result = result.replace(lat, cyr)
        return result

    def _transliterate_to_latin(self, text: str) -> str:
        """Convert Cyrillic to Uzbek Latin"""
        result = text.lower()
        for cyr, lat in self._UZ_CYRILLIC_TO_LATIN.items():
            result = result.replace(cyr, lat)
        return result

    def _tokenize_multilingual(self, text: str) -> List[str]:
        """
        Tokenize text for BM25 - supports Uzbek, Russian, English.
        Handles Uzbek Latin ↔ Cyrillic transliteration.
        """
        if not text:
            return []

        # Lowercase
        text = text.lower()

        # Replace common punctuation with spaces
        text = re.sub(r'[.,;:!?()"\'\[\]{}<>«»—–\-/\\|@#$%^&*+=~`]', ' ', text)

        # Split on whitespace
        tokens = text.split()

        # Filter: keep tokens with 2+ characters, remove pure numbers
        tokens = [t for t in tokens if len(t) >= 2 and not t.isdigit()]

        # Uzbek/Russian synonyms for common e-commerce terms (including plural forms)
        synonyms = {
            'narx': ['qancha', 'нархи', 'цена', 'стоимость', 'turadi', 'narxlar', 'нархлар'],
            'narxlar': ['qancha', 'нархи', 'цена', 'стоимость', 'turadi', 'narx', 'нархлар'],
            'нархи': ['narx', 'qancha', 'цена', 'стоимость', 'narxlar'],
            'нархлар': ['narx', 'qancha', 'цена', 'стоимость', 'narxlar'],
            'qancha': ['narx', 'нархи', 'цена', 'turadi', 'narxlar'],
            'mahsulot': ['tovar', 'товар', 'продукт', 'mahsulotlar', 'маҳсулот'],
            'mahsulotlar': ['tovar', 'товар', 'продукт', 'mahsulot', 'маҳсулотлар', 'товарлар'],
            'товар': ['mahsulot', 'tovar', 'продукт', 'mahsulotlar'],
            'dostavka': ['yetkazib', 'доставка', 'етказиб', 'yetkazish'],
            'доставка': ['dostavka', 'yetkazib', 'етказиб', 'yetkazish'],
            'yetkazib': ['dostavka', 'доставка', 'етказиб', 'yetkazish'],
            'етказиб': ['dostavka', 'доставка', 'yetkazib', 'yetkazish'],
            'yetkazish': ['dostavka', 'доставка', 'yetkazib', 'етказиб'],
            'spray': ['спрей', 'пролонгатор', 'prolongator'],
            'спрей': ['spray', 'пролонгатор', 'prolongator'],
            'lubrikant': ['лубрикант', 'lubricant', 'gel', 'гел', 'гель', 'лубрикантлар', 'мойлаш'],
            'лубрикант': ['lubrikant', 'lubricant', 'gel', 'гел', 'гель', 'лубрикантлар', 'мойлаш'],
            'лубрикантлар': ['lubrikant', 'lubricant', 'лубрикант', 'гель', 'мойлаш'],
            'lubricant': ['лубрикант', 'lubrikant', 'gel', 'гел', 'гель', 'лубрикантлар', 'мойлаш'],
            'гель': ['gel', 'лубрикант', 'lubricant', 'lubrikant'],
            'мойлаш': ['lubricant', 'лубрикант', 'lubrikant', 'гель'],
            'atir': ['атир', 'духи', 'feromon', 'феромон', 'атирлар'],
            'атир': ['atir', 'духи', 'feromon', 'феромон'],
            'kafolat': ['кафолат', 'гарантия', 'garantiya'],
            'кафолат': ['kafolat', 'гарантия', 'garantiya'],
            'yordam': ['ёрдам', 'помощь', 'помогите', 'ёрдам'],
            'bermasa': ['бермаса', 'ишламаса', 'ishlamasa'],
            'ishlamasa': ['ишламаса', 'бермаса', 'bermasa'],
            'virgin': ['виргин', 'торайтирувчи', 'toraytiruvchi'],
        }

        # Add transliterated versions for Uzbek text
        expanded_tokens = []
        for token in tokens:
            expanded_tokens.append(token)

            # Add synonyms
            token_lower = token.lower()
            if token_lower in synonyms:
                expanded_tokens.extend(synonyms[token_lower])

            # If contains Cyrillic, add Latin version
            if any('\u0400' <= c <= '\u04ff' for c in token):
                latin = self._transliterate_to_latin(token)
                if latin != token:
                    expanded_tokens.append(latin)
            # If pure Latin, add Cyrillic version
            elif token.isascii():
                cyrillic = self._transliterate_to_cyrillic(token)
                if cyrillic != token:
                    expanded_tokens.append(cyrillic)

        return expanded_tokens

    def _build_bm25_index(self, bot_id: str) -> Optional[Dict[str, Any]]:
        """
        Build BM25 index for a bot's documents.
        Returns dict with bm25 index, doc_ids, and documents.
        """
        try:
            # Get all documents for this bot
            results = self.documents_collection.get(
                where={"bot_id": bot_id},
                include=["documents", "metadatas"]
            )

            if not results['ids']:
                print(f"  ⚠️ No documents found for bot_id={bot_id}")
                return None

            # Tokenize all documents
            tokenized_docs = []
            doc_ids = []
            documents = []
            metadatas = []

            for i, doc_text in enumerate(results['documents']):
                tokens = self._tokenize_multilingual(doc_text)
                if tokens:
                    tokenized_docs.append(tokens)
                    doc_ids.append(results['ids'][i])
                    documents.append(doc_text)
                    metadatas.append(results['metadatas'][i] if results['metadatas'] else {})

            if not tokenized_docs:
                return None

            # Build BM25 index
            bm25 = BM25Okapi(tokenized_docs)

            index_data = {
                'bm25': bm25,
                'doc_ids': doc_ids,
                'documents': documents,
                'metadatas': metadatas,
                'count': len(doc_ids)
            }

            # Cache it
            self._bm25_cache[bot_id] = index_data
            print(f"  📚 BM25 index built: {len(doc_ids)} documents for bot_id={bot_id}")

            return index_data

        except Exception as e:
            print(f"  ❌ BM25 index build error: {e}")
            return None

    def _get_bm25_index(self, bot_id: str) -> Optional[Dict[str, Any]]:
        """Get or build BM25 index for a bot"""
        if bot_id in self._bm25_cache:
            return self._bm25_cache[bot_id]
        return self._build_bm25_index(bot_id)

    def invalidate_bm25_cache(self, bot_id: str = None):
        """Invalidate BM25 cache when documents change"""
        if bot_id:
            self._bm25_cache.pop(bot_id, None)
        else:
            self._bm25_cache.clear()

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
            # Silently fail - vector indexing is optional for calls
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

    # ========================================================================
    # RAG DOCUMENT METHODS
    # ========================================================================

    def add(self, ids: List[str], embeddings: List[List[float]],
            documents: List[str], metadatas: List[Dict[str, Any]]):
        """
        Add document chunks to VectorDB

        Args:
            ids: Unique IDs for chunks (e.g., "doc_123_chunk_0")
            embeddings: Embedding vectors from Gemini
            documents: Text chunks
            metadatas: Metadata (document_id, user_id, chunk_index, etc.)
        """
        self.documents_collection.add(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=metadatas
        )

        # Invalidate BM25 cache for affected bots
        bot_ids = set(m.get('bot_id') for m in metadatas if m.get('bot_id'))
        for bot_id in bot_ids:
            self.invalidate_bm25_cache(bot_id)

    def search_documents(self, query_embedding: List[float], user_id: int,
                         document_ids: Optional[List[int]] = None,
                         bot_id: Optional[str] = None,
                         n_results: int = 5) -> List[Dict[str, Any]]:
        """
        Search document chunks by embedding similarity

        Args:
            query_embedding: Query embedding vector
            user_id: Filter by user
            document_ids: Optional list of specific document IDs to search
            bot_id: Optional bot ID to filter documents
            n_results: Number of results to return

        Returns:
            List of matching chunks with metadata
        """
        print(f"  🔎 VectorDB search: user_id={user_id}, bot_id={bot_id}")

        # Build filter - ChromaDB requires $and for multiple conditions
        conditions = [{"user_id": user_id}]

        if bot_id:
            conditions.append({"bot_id": bot_id})

        if document_ids:
            conditions.append({"document_id": {"$in": document_ids}})

        # Use $and if multiple conditions, otherwise use single condition
        if len(conditions) > 1:
            where_filter = {"$and": conditions}
        else:
            where_filter = conditions[0]

        print(f"  🔎 VectorDB filter: {where_filter}")

        results = self.documents_collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=where_filter
        )

        # Format results
        chunks = []
        if results['documents'] and results['documents'][0]:
            for i, doc in enumerate(results['documents'][0]):
                chunks.append({
                    'text': doc,
                    'metadata': results['metadatas'][0][i] if results['metadatas'] else {},
                    'distance': results['distances'][0][i] if results['distances'] else None
                })
            print(f"  ✅ VectorDB found {len(chunks)} chunks")
        else:
            print(f"  ⚠️ VectorDB found 0 chunks")

        return chunks

    def search_documents_by_bot(self, query_embedding: List[float], bot_id: str,
                                n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """
        Hybrid Search: BM25 keyword matching + Vector similarity with RRF fusion.

        This method combines:
        1. BM25 (Best Matching 25) - Term frequency based ranking
        2. Vector similarity - Semantic embedding search
        3. RRF (Reciprocal Rank Fusion) - Smart result merging

        Args:
            query_embedding: Query embedding vector from Gemini
            bot_id: Bot ID to filter documents
            n_results: Number of results to return
            query_text: Original query text for BM25 keyword matching

        Returns:
            List of matching chunks with metadata, ranked by hybrid score
        """
        print(f"  🔎 Hybrid Search: bot_id={bot_id}, query='{query_text[:50]}...'")

        try:
            # 1. Vector Search (Semantic)
            vector_results = self._vector_search(query_embedding, bot_id, n_results * 3)

            # 2. BM25 Search (Keyword)
            bm25_results = self._bm25_search(query_text, bot_id, n_results * 3)

            # 3. Combine using RRF (Reciprocal Rank Fusion)
            combined = self._rrf_fusion(vector_results, bm25_results, n_results)

            if combined:
                print(f"  ✅ Hybrid search found {len(combined)} chunks")
            else:
                print(f"  ⚠️ Hybrid search found 0 chunks")

            return combined
        except Exception as e:
            print(f"  ❌ Hybrid search error: {e}")
            return []

    def _vector_search(self, query_embedding: List[float], bot_id: str,
                       n_results: int) -> List[Dict[str, Any]]:
        """Pure vector similarity search"""
        try:
            results = self.documents_collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where={"bot_id": bot_id}
            )

            chunks = []
            if results['documents'] and results['documents'][0]:
                for i, doc in enumerate(results['documents'][0]):
                    doc_id = results['ids'][0][i] if results['ids'] else f"vec_{i}"
                    distance = results['distances'][0][i] if results['distances'] else 1.0

                    chunks.append({
                        'id': doc_id,
                        'text': doc,
                        'metadata': results['metadatas'][0][i] if results['metadatas'] else {},
                        'distance': distance,
                        'vector_rank': i + 1
                    })

            print(f"  📊 Vector search: {len(chunks)} results")
            if chunks:
                distances_str = [f"{c['distance']:.3f}" for c in chunks[:3]]
                print(f"     Distances: {distances_str}")
            return chunks

        except Exception as e:
            print(f"  ❌ Vector search error: {e}")
            return []

    def _bm25_search(self, query_text: str, bot_id: str,
                     n_results: int) -> List[Dict[str, Any]]:
        """BM25 keyword search"""
        if not query_text:
            return []

        try:
            # Get or build BM25 index
            index = self._get_bm25_index(bot_id)
            if not index:
                return []

            bm25 = index['bm25']
            doc_ids = index['doc_ids']
            documents = index['documents']
            metadatas = index['metadatas']

            # Tokenize query
            query_tokens = self._tokenize_multilingual(query_text)
            if not query_tokens:
                return []

            print(f"  🔤 BM25 query tokens: {query_tokens}")

            # Get BM25 scores for all documents
            scores = bm25.get_scores(query_tokens)

            # Create results with scores
            results = []
            for i, score in enumerate(scores):
                if score > 0:  # Only include documents with positive score
                    results.append({
                        'id': doc_ids[i],
                        'text': documents[i],
                        'metadata': metadatas[i],
                        'bm25_score': score,
                        'bm25_rank': 0  # Will be set after sorting
                    })

            # Sort by score descending
            results.sort(key=lambda x: x['bm25_score'], reverse=True)

            # Set ranks
            for i, r in enumerate(results):
                r['bm25_rank'] = i + 1

            # Take top N
            results = results[:n_results]

            print(f"  📊 BM25 search: {len(results)} results")
            if results:
                scores_str = [f"{r['bm25_score']:.2f}" for r in results[:3]]
                print(f"     Scores: {scores_str}")

            return results

        except Exception as e:
            print(f"  ❌ BM25 search error: {e}")
            return []

    def _rrf_fusion(self, vector_results: List[Dict], bm25_results: List[Dict],
                    n_results: int, k: int = 60) -> List[Dict[str, Any]]:
        """
        Reciprocal Rank Fusion - combines rankings from multiple retrieval methods.

        RRF Score = sum(1 / (k + rank)) for each method

        Args:
            vector_results: Results from vector search with 'vector_rank'
            bm25_results: Results from BM25 search with 'bm25_rank'
            n_results: Number of results to return
            k: RRF constant (default 60, higher = smoother blending)

        Returns:
            Combined and re-ranked results
        """
        # Merge all unique documents
        merged = {}

        # Add vector results
        for doc in vector_results:
            doc_id = doc['id']
            merged[doc_id] = {
                'id': doc_id,
                'text': doc['text'],
                'metadata': doc['metadata'],
                'distance': doc.get('distance', 1.0),
                'vector_rank': doc.get('vector_rank'),
                'bm25_rank': None,
                'bm25_score': 0
            }

        # Add/merge BM25 results
        for doc in bm25_results:
            doc_id = doc['id']
            if doc_id in merged:
                merged[doc_id]['bm25_rank'] = doc.get('bm25_rank')
                merged[doc_id]['bm25_score'] = doc.get('bm25_score', 0)
            else:
                merged[doc_id] = {
                    'id': doc_id,
                    'text': doc['text'],
                    'metadata': doc['metadata'],
                    'distance': 1.0,  # No vector distance
                    'vector_rank': None,
                    'bm25_rank': doc.get('bm25_rank'),
                    'bm25_score': doc.get('bm25_score', 0)
                }

        # Calculate RRF scores
        results = []
        for doc_id, doc in merged.items():
            rrf_score = 0.0

            # Vector contribution
            if doc['vector_rank']:
                rrf_score += 1.0 / (k + doc['vector_rank'])

            # BM25 contribution (weighted higher for keyword matches)
            if doc['bm25_rank']:
                rrf_score += 1.5 / (k + doc['bm25_rank'])  # 1.5x weight for keyword matches

            doc['rrf_score'] = rrf_score
            results.append(doc)

        # Sort by RRF score (higher is better)
        results.sort(key=lambda x: x['rrf_score'], reverse=True)

        # Log top results
        print(f"  🔀 RRF Fusion results:")
        for i, r in enumerate(results[:5]):
            vec_info = f"vec_rank={r['vector_rank']}" if r['vector_rank'] else "no_vec"
            bm25_info = f"bm25_rank={r['bm25_rank']}, score={r['bm25_score']:.2f}" if r['bm25_rank'] else "no_bm25"
            print(f"     #{i+1}: RRF={r['rrf_score']:.4f} | {vec_info} | {bm25_info}")
            # Show preview of text
            preview = r['text'][:80].replace('\n', ' ')
            print(f"         \"{preview}...\"")

        # Return in expected format
        return [{
            'text': r['text'],
            'metadata': r['metadata'],
            'distance': r['distance']
        } for r in results[:n_results]]

    def search_documents_by_ids(self, query_embedding: List[float], document_ids: List[int],
                                 n_results: int = 5, query_text: str = "") -> List[Dict[str, Any]]:
        """
        Hybrid Search for specific document IDs: BM25 + Vector similarity with RRF fusion.

        Used for RAG when documents are linked to agents.

        Args:
            query_embedding: Query embedding vector from Gemini
            document_ids: List of document IDs to search within
            n_results: Number of results to return
            query_text: Original query text for BM25 keyword matching

        Returns:
            List of matching chunks with metadata, ranked by hybrid score
        """
        if not document_ids:
            print("  ⚠️ No document_ids provided for search")
            return []

        print(f"  🔎 Hybrid Search by IDs: document_ids={document_ids}, query='{query_text[:50]}...'")

        try:
            # 1. Vector Search (Semantic)
            vector_results = self._vector_search_by_ids(query_embedding, document_ids, n_results * 3)

            # 2. BM25 Search (Keyword)
            bm25_results = self._bm25_search_by_ids(query_text, document_ids, n_results * 3)

            # 3. Combine using RRF (Reciprocal Rank Fusion)
            combined = self._rrf_fusion(vector_results, bm25_results, n_results)

            if combined:
                print(f"  ✅ Hybrid search by IDs found {len(combined)} chunks")
            else:
                print(f"  ⚠️ Hybrid search by IDs found 0 chunks")

            return combined
        except Exception as e:
            print(f"  ❌ Hybrid search by IDs error: {e}")
            return []

    def _vector_search_by_ids(self, query_embedding: List[float], document_ids: List[int],
                               n_results: int) -> List[Dict[str, Any]]:
        """Pure vector similarity search filtered by document IDs"""
        try:
            # Build filter for document IDs
            where_filter = {"document_id": {"$in": document_ids}}

            results = self.documents_collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where_filter
            )

            chunks = []
            if results['documents'] and results['documents'][0]:
                for i, doc in enumerate(results['documents'][0]):
                    doc_id = results['ids'][0][i] if results['ids'] else f"vec_{i}"
                    distance = results['distances'][0][i] if results['distances'] else 1.0

                    chunks.append({
                        'id': doc_id,
                        'text': doc,
                        'metadata': results['metadatas'][0][i] if results['metadatas'] else {},
                        'distance': distance,
                        'vector_rank': i + 1
                    })

            print(f"  📊 Vector search by IDs: {len(chunks)} results")
            if chunks:
                distances_str = [f"{c['distance']:.3f}" for c in chunks[:3]]
                print(f"     Distances: {distances_str}")
            return chunks

        except Exception as e:
            print(f"  ❌ Vector search by IDs error: {e}")
            return []

    def _bm25_search_by_ids(self, query_text: str, document_ids: List[int],
                            n_results: int) -> List[Dict[str, Any]]:
        """BM25 keyword search filtered by document IDs"""
        if not query_text:
            return []

        try:
            # Get or build BM25 index for these documents
            index = self._build_bm25_index_by_ids(document_ids)
            if not index:
                return []

            bm25 = index['bm25']
            doc_ids = index['doc_ids']
            documents = index['documents']
            metadatas = index['metadatas']

            # Tokenize query
            query_tokens = self._tokenize_multilingual(query_text)
            if not query_tokens:
                return []

            print(f"  🔤 BM25 query tokens (by IDs): {query_tokens}")

            # Get BM25 scores for all documents
            scores = bm25.get_scores(query_tokens)

            # Create results with scores
            results = []
            for i, score in enumerate(scores):
                if score > 0:  # Only include documents with positive score
                    results.append({
                        'id': doc_ids[i],
                        'text': documents[i],
                        'metadata': metadatas[i],
                        'bm25_score': score,
                        'bm25_rank': 0  # Will be set after sorting
                    })

            # Sort by score descending
            results.sort(key=lambda x: x['bm25_score'], reverse=True)

            # Set ranks
            for i, r in enumerate(results):
                r['bm25_rank'] = i + 1

            # Take top N
            results = results[:n_results]

            print(f"  📊 BM25 search by IDs: {len(results)} results")
            if results:
                scores_str = [f"{r['bm25_score']:.2f}" for r in results[:3]]
                print(f"     Scores: {scores_str}")

            return results

        except Exception as e:
            print(f"  ❌ BM25 search by IDs error: {e}")
            return []

    def _build_bm25_index_by_ids(self, document_ids: List[int]) -> Optional[Dict[str, Any]]:
        """
        Build BM25 index for specific document IDs.
        Returns dict with bm25 index, doc_ids, and documents.
        """
        try:
            # Get all chunks for these documents
            results = self.documents_collection.get(
                where={"document_id": {"$in": document_ids}},
                include=["documents", "metadatas"]
            )

            if not results['ids']:
                print(f"  ⚠️ No chunks found for document_ids={document_ids}")
                return None

            # Tokenize all documents
            tokenized_docs = []
            doc_ids = []
            documents = []
            metadatas = []

            for i, doc_text in enumerate(results['documents']):
                tokens = self._tokenize_multilingual(doc_text)
                if tokens:
                    tokenized_docs.append(tokens)
                    doc_ids.append(results['ids'][i])
                    documents.append(doc_text)
                    metadatas.append(results['metadatas'][i] if results['metadatas'] else {})

            if not tokenized_docs:
                return None

            # Build BM25 index
            bm25 = BM25Okapi(tokenized_docs)

            index_data = {
                'bm25': bm25,
                'doc_ids': doc_ids,
                'documents': documents,
                'metadatas': metadatas,
                'count': len(doc_ids)
            }

            print(f"  📚 BM25 index built: {len(doc_ids)} chunks for document_ids={document_ids}")

            return index_data

        except Exception as e:
            print(f"  ❌ BM25 index build by IDs error: {e}")
            return None

    def delete_document_chunks(self, document_id: int):
        """Delete all chunks for a document"""
        # Get all IDs for this document
        results = self.documents_collection.get(
            where={"document_id": document_id}
        )

        if results['ids']:
            self.documents_collection.delete(ids=results['ids'])
            print(f"🗑️  Deleted {len(results['ids'])} chunks for document {document_id}")

            # Invalidate BM25 cache
            self._bm25_cache.clear()

    def delete_version_chunks(self, document_id: int, version_id: int):
        """Delete all chunks for a specific version of a document"""
        # ChromaDB doesn't support $and operator well, so we use id pattern matching
        # Chunk IDs are in format: doc_{document_id}_v{version_id}_chunk_{i}
        prefix = f"doc_{document_id}_v{version_id}_chunk_"

        # Get all chunks for this document and filter by version_id in metadata
        results = self.documents_collection.get(
            where={"document_id": document_id}
        )

        # Filter by version_id in metadata or by ID prefix
        ids_to_delete = []
        for i, chunk_id in enumerate(results.get('ids', [])):
            # Check ID prefix or metadata
            if chunk_id.startswith(prefix):
                ids_to_delete.append(chunk_id)
            elif results.get('metadatas') and i < len(results['metadatas']):
                metadata = results['metadatas'][i]
                if metadata.get('version_id') == version_id:
                    ids_to_delete.append(chunk_id)

        if ids_to_delete:
            self.documents_collection.delete(ids=ids_to_delete)
            print(f"🗑️  Deleted {len(ids_to_delete)} chunks for document {document_id}, version {version_id}")

            # Invalidate BM25 cache
            self._bm25_cache.clear()
        else:
            print(f"ℹ️  No chunks found for document {document_id}, version {version_id}")


# Global instance
_vector_db = None


def get_vector_db() -> Optional[VectorDB]:
    """
    Get global vector DB instance.

    Uses VECTOR_DB_PROVIDER environment variable to choose implementation:
    - "cloud" or "postgres": Use PostgreSQL + pgvector (CloudVectorDB)
    - "local" or unset: Use local ChromaDB (VectorDB)
    """
    global _vector_db

    if _vector_db is None:
        provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

        if provider in ("cloud", "postgres"):
            # Use cloud PostgreSQL + pgvector
            try:
                # Try different import paths depending on how the app is run
                try:
                    # When run from project root (python -m backend.main)
                    from backend.cloud_vector_db import get_cloud_vector_db
                except ImportError:
                    # When run from backend directory
                    from cloud_vector_db import get_cloud_vector_db

                _vector_db = get_cloud_vector_db()
                if _vector_db:
                    print("✅ Using CloudVectorDB (PostgreSQL + pgvector)")
                else:
                    print("⚠️ CloudVectorDB not available, falling back to local ChromaDB")
                    _vector_db = VectorDB()
            except ImportError as e:
                print(f"⚠️ CloudVectorDB import failed: {e}, using local ChromaDB")
                _vector_db = VectorDB()
            except Exception as e:
                print(f"⚠️ CloudVectorDB init failed: {e}, using local ChromaDB")
                _vector_db = VectorDB()
        else:
            # Use local ChromaDB
            try:
                _vector_db = VectorDB()
                print("✅ Using local VectorDB (ChromaDB)")
            except Exception as e:
                print(f"❌ VectorDB init failed: {e}")
                return None

    return _vector_db


if __name__ == "__main__":
    # Test
    vdb = VectorDB()
    print(f"📊 Indexed calls: {vdb.get_count()}")
