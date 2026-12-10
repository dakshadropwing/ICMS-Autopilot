"""
Hybrid Retriever combining Dense Vector Search with BM25 Lexical Keyword Search using Reciprocal Rank Fusion (RRF).
"""

import math
import re
from typing import List, Dict, Any, Optional, Tuple

from app.ai.config import ai_settings
from app.ai.rag.chunking import DocumentChunk
from app.ai.rag.embeddings import embedding_service
from app.ai.rag.vector_store import vector_store, VectorStore


class RetrievalResult:
    def __init__(self, chunk: DocumentChunk, score: float, match_type: str = "hybrid"):
        self.chunk = chunk
        self.score = score
        self.match_type = match_type

    def to_dict(self) -> Dict[str, Any]:
        return {
            "chunk_id": self.chunk.chunk_id,
            "document_id": self.chunk.document_id,
            "tenant_id": self.chunk.tenant_id,
            "title": self.chunk.title,
            "category": self.chunk.category,
            "text": self.chunk.text,
            "score": round(self.score, 4),
            "match_type": self.match_type,
        }


class HybridRetriever:
    def __init__(self, store: Optional[VectorStore] = None):
        self.store = store or vector_store

    async def retrieve(
        self,
        query: str,
        top_k: int = 4,
        category_filter: Optional[str] = None,
        min_score: float = 0.15,
        tenant_id: Optional[int] = None,
        include_shared: bool = True,
    ) -> List[RetrievalResult]:
        """Perform hybrid retrieval strictly within the caller's tenant scope."""
        if not self.store.chunks:
            return []

        # 1. Dense vector search
        query_vector = await embedding_service.get_embedding(query)
        dense_results = self.store.search(
            query_vector=query_vector,
            top_k=top_k * 2,
            similarity_threshold=min_score,
            category_filter=category_filter,
            tenant_id=tenant_id,
            include_shared=include_shared,
        )

        # 2. Lexical BM25 keyword search (also strictly tenant-scoped)
        lexical_results = self._lexical_search(
            query,
            top_k=top_k * 2,
            category_filter=category_filter,
            tenant_id=tenant_id,
            include_shared=include_shared,
        )

        # 3. Reciprocal Rank Fusion (RRF)
        rrf_scores: Dict[str, float] = {}
        chunk_map: Dict[str, DocumentChunk] = {}
        k = 60  # RRF smoothing constant

        # Add dense ranks
        for rank, (chunk, score) in enumerate(dense_results):
            cid = chunk.chunk_id
            chunk_map[cid] = chunk
            rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (k + rank + 1))

        # Add lexical ranks
        for rank, (chunk, score) in enumerate(lexical_results):
            cid = chunk.chunk_id
            chunk_map[cid] = chunk
            rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (k + rank + 1))

        # Sort combined results
        sorted_cids = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)

        final_results = []
        for cid in sorted_cids[:top_k]:
            chunk = chunk_map[cid]
            final_results.append(
                RetrievalResult(
                    chunk=chunk,
                    score=rrf_scores[cid],
                    match_type="hybrid" if cid in [c.chunk_id for c, _ in dense_results] and cid in [c.chunk_id for c, _ in lexical_results] else "semantic",
                )
            )

        return final_results

    def _lexical_search(
        self,
        query: str,
        top_k: int = 8,
        category_filter: Optional[str] = None,
        tenant_id: Optional[int] = None,
        include_shared: bool = True,
    ) -> List[Tuple[DocumentChunk, float]]:
        """BM25-style keyword search strictly scoped to permitted tenant chunks."""
        query_terms = set(re.findall(r"\b\w{3,}\b", query.lower()))
        if not query_terms:
            return []

        scoped_chunks = [
            c for c in self.store.chunks.values()
            if VectorStore.chunk_matches_tenant(c, tenant_id, include_shared=include_shared)
            and (not category_filter or c.category == category_filter)
        ]
        if not scoped_chunks:
            return []

        scores: List[Tuple[DocumentChunk, float]] = []
        total_docs = len(scoped_chunks)
        avg_doc_len = sum(len(c.text.split()) for c in scoped_chunks) / max(total_docs, 1)

        # Term frequency & doc frequency computed strictly on scoped chunks
        doc_freq = {}
        for term in query_terms:
            doc_freq[term] = sum(1 for c in scoped_chunks if term in c.text.lower() or term in c.title.lower())

        for chunk in scoped_chunks:
            doc_text = f"{chunk.title} {chunk.text}".lower()
            doc_words = doc_text.split()
            doc_len = len(doc_words)

            score = 0.0
            k1 = 1.5
            b = 0.75

            for term in query_terms:
                tf = doc_text.count(term)
                if tf > 0:
                    df = doc_freq.get(term, 1)
                    idf = math.log(1 + (total_docs - df + 0.5) / (df + 0.5))
                    numerator = tf * (k1 + 1)
                    denominator = tf + k1 * (1 - b + b * (doc_len / max(avg_doc_len, 1)))
                    score += idf * (numerator / denominator)

            if score > 0:
                scores.append((chunk, score))

        scores.sort(key=lambda x: x[1], reverse=True)
        return scores[:top_k]

    def format_context_for_prompt(self, results: List[RetrievalResult]) -> str:
        """Format retrieved chunks into a clean context string for LLM system prompt."""
        if not results:
            return ""

        context_blocks = []
        for i, res in enumerate(results, 1):
            context_blocks.append(
                f"--- SOURCE [{i}]: {res.chunk.title} ({res.chunk.category}) ---\n"
                f"{res.chunk.text.strip()}"
            )

        return "\n\n".join(context_blocks)


retriever = HybridRetriever()
