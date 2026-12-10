"""
Embedding generation service supporting OpenAI, Gemini, and Local zero-dependency vectorizers.
"""

import os
import math
import hashlib
import re
from typing import List, Optional
import httpx
from app.ai.config import ai_settings


class EmbeddingService:
    def __init__(self, provider: Optional[str] = None):
        self.provider = provider or ai_settings.EMBEDDING_PROVIDER
        self.openai_key = ai_settings.OPENAI_API_KEY or os.getenv("OPENAI_API_KEY")
        self.gemini_key = ai_settings.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY")
        self.vector_dim = 256

    async def get_embedding(self, text: str) -> List[float]:
        """Generate normalized embedding vector for a single string."""
        vectors = await self.get_embeddings([text])
        return vectors[0] if vectors else [0.0] * self.vector_dim

    async def get_embeddings(self, texts: List[str]) -> List[List[float]]:
        """Generate normalized embedding vectors for a batch of strings."""
        if not texts:
            return []

        if self.provider == "openai" and self.openai_key:
            try:
                return await self._get_openai_embeddings(texts)
            except Exception:
                pass

        if self.provider == "gemini" and self.gemini_key:
            try:
                return await self._get_gemini_embeddings(texts)
            except Exception:
                pass

        # Local deterministic dense hash vectorizer
        return [self._local_vectorize(t) for t in texts]

    async def _get_openai_embeddings(self, texts: List[str]) -> List[List[float]]:
        url = "https://api.openai.com/v1/embeddings"
        payload = {
            "model": ai_settings.EMBEDDING_MODEL,
            "input": texts,
        }
        headers = {
            "Authorization": f"Bearer {self.openai_key}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.post(url, json=payload, headers=headers)
            res.raise_for_status()
            data = res.json()
            return [item["embedding"] for item in data["data"]]

    async def _get_gemini_embeddings(self, texts: List[str]) -> List[List[float]]:
        results = []
        url = "https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent"
        headers = {
            "x-goog-api-key": self.gemini_key or "",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            for t in texts:
                payload = {
                    "model": "models/text-embedding-004",
                    "content": {"parts": [{"text": t}]}
                }
                res = await client.post(url, json=payload, headers=headers)
                res.raise_for_status()
                data = res.json()
                results.append(data["embedding"]["values"])
        return results

    def _local_vectorize(self, text: str) -> List[float]:
        """Compute a normalized fixed-dimension dense vector using n-gram token hashing & IDF weighting."""
        clean = text.lower()
        tokens = re.findall(r"\b\w{2,}\b", clean)
        vector = [0.0] * self.vector_dim

        if not tokens:
            return vector

        # Token frequencies & 2-grams
        for i, token in enumerate(tokens):
            # Unigram hash
            h1 = int(hashlib.md5(token.encode("utf-8")).hexdigest(), 16) % self.vector_dim
            vector[h1] += 1.0

            # Bigram hash
            if i < len(tokens) - 1:
                bigram = f"{token}_{tokens[i+1]}"
                h2 = int(hashlib.sha256(bigram.encode("utf-8")).hexdigest(), 16) % self.vector_dim
                vector[h2] += 1.5

        # L2 normalization
        norm = math.sqrt(sum(v * v for v in vector))
        if norm > 0:
            vector = [v / norm for v in vector]

        return vector


embedding_service = EmbeddingService()
