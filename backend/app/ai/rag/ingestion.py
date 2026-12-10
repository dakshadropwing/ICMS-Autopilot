"""
Document Ingestion Pipeline for UniEx Knowledge Base.
Loads raw documents, applies semantic chunking, generates embeddings, and saves the vector store.
"""

import logging
from typing import List, Dict, Any, Optional

from app.ai.rag.chunking import TextChunker, DocumentChunk
from app.ai.rag.embeddings import embedding_service
from app.ai.rag.vector_store import vector_store
from app.ai.rag.knowledge_base_data import KNOWLEDGE_DOCUMENTS

logger = logging.getLogger("icms.ai.rag.ingestion")


class IngestionPipeline:
    def __init__(self, chunk_size: int = 500, chunk_overlap: int = 50):
        self.chunker = TextChunker(chunk_size=chunk_size, chunk_overlap=chunk_overlap)

    async def ingest_documents(
        self,
        documents: Optional[List[Dict[str, Any]]] = None,
        tenant_id: Optional[int] = None,
        save: bool = True,
    ) -> int:
        """Ingest raw documents into the vector store tagged with `tenant_id`."""
        docs_to_ingest = documents or KNOWLEDGE_DOCUMENTS
        all_chunks: List[DocumentChunk] = []

        for doc in docs_to_ingest:
            chunks = self.chunker.chunk_document(doc, tenant_id=tenant_id)
            all_chunks.extend(chunks)

        logger.info("Generated %s chunks from %s documents (tenant_id=%s).", len(all_chunks), len(docs_to_ingest), tenant_id)
        if not all_chunks:
            return 0

        # Batch embedding generation
        texts = [c.text for c in all_chunks]
        vectors = await embedding_service.get_embeddings(texts)

        # Populate vector store
        vector_store.add_batch(all_chunks, vectors)
        if save:
            vector_store.save()

        logger.info("Successfully indexed %s chunks into vector store (tenant_id=%s).", len(all_chunks), tenant_id)
        return len(all_chunks)


ingestion_pipeline = IngestionPipeline()
