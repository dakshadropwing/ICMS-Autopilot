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

    async def ingest_documents(self, documents: Optional[List[Dict[str, Any]]] = None) -> int:
        """Ingest a list of raw documents into the vector store."""
        docs_to_ingest = documents or KNOWLEDGE_DOCUMENTS
        all_chunks: List[DocumentChunk] = []

        for doc in docs_to_ingest:
            chunks = self.chunker.chunk_document(doc)
            all_chunks.extend(chunks)

        logger.info(f"Generated {len(all_chunks)} chunks from {len(docs_to_ingest)} documents.")

        # Batch embedding generation
        texts = [c.text for c in all_chunks]
        vectors = await embedding_service.get_embeddings(texts)

        # Populate vector store
        vector_store.add_batch(all_chunks, vectors)
        vector_store.save()

        logger.info(f"Successfully indexed and persisted {len(all_chunks)} chunks into vector store.")
        return len(all_chunks)


ingestion_pipeline = IngestionPipeline()
