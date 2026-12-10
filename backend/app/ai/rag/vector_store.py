"""
Vector store for persisting and querying document chunk embeddings.
"""

import json
import os
import math
from typing import List, Dict, Any, Optional, Tuple

from app.ai.rag.chunking import DocumentChunk


class VectorStore:
    def __init__(self, persistence_path: Optional[str] = None):
        self.persistence_path = persistence_path or "backend/app/ai/rag/knowledge_store.json"
        self.chunks: Dict[str, DocumentChunk] = {}
        self.vectors: Dict[str, List[float]] = {}
        self.load_if_exists()

    def add_chunk(self, chunk: DocumentChunk, vector: List[float]):
        """Add or update a single chunk and its embedding vector."""
        self.chunks[chunk.chunk_id] = chunk
        self.vectors[chunk.chunk_id] = vector

    def add_batch(self, chunks: List[DocumentChunk], vectors: List[List[float]]):
        """Add a batch of chunks and vectors."""
        for chunk, vector in zip(chunks, vectors):
            self.add_chunk(chunk, vector)

    def search(
        self,
        query_vector: List[float],
        top_k: int = 4,
        similarity_threshold: float = 0.2,
        category_filter: Optional[str] = None,
    ) -> List[Tuple[DocumentChunk, float]]:
        """Search for top_k most similar chunks using cosine similarity."""
        results: List[Tuple[DocumentChunk, float]] = []

        for chunk_id, vector in self.vectors.items():
            chunk = self.chunks.get(chunk_id)
            if not chunk:
                continue

            if category_filter and chunk.category != category_filter:
                continue

            sim = self._cosine_similarity(query_vector, vector)
            if sim >= similarity_threshold:
                results.append((chunk, sim))

        # Sort descending by similarity score
        results.sort(key=lambda x: x[1], reverse=True)
        return results[:top_k]

    def _cosine_similarity(self, vec1: List[float], vec2: List[float]) -> float:
        if not vec1 or not vec2 or len(vec1) != len(vec2):
            return 0.0
        dot = sum(a * b for a, b in zip(vec1, vec2))
        norm1 = math.sqrt(sum(a * a for a in vec1))
        norm2 = math.sqrt(sum(b * b for b in vec2))
        if norm1 == 0.0 or norm2 == 0.0:
            return 0.0
        return dot / (norm1 * norm2)

    def save(self, filepath: Optional[str] = None):
        """Save vector store to disk as JSON."""
        target = filepath or self.persistence_path
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
        
        data = {
            "chunks": {cid: c.to_dict() for cid, c in self.chunks.items()},
            "vectors": self.vectors,
        }
        with open(target, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)

    def load_if_exists(self, filepath: Optional[str] = None) -> bool:
        """Load vector store if file exists."""
        target = filepath or self.persistence_path
        if not os.path.exists(target):
            return False

        try:
            with open(target, "r", encoding="utf-8") as f:
                data = json.load(f)
            
            self.chunks = {
                cid: DocumentChunk.from_dict(cdata)
                for cid, cdata in data.get("chunks", {}).items()
            }
            self.vectors = data.get("vectors", {})
            return True
        except Exception:
            return False


vector_store = VectorStore()
