"""
Document chunking algorithms for the UniEx RAG Pipeline.
Supports semantic paragraph-based splitting and sliding window chunking with metadata preservation.
"""

from typing import List, Dict, Any
import re


class DocumentChunk:
    def __init__(
        self,
        chunk_id: str,
        document_id: str,
        title: str,
        category: str,
        text: str,
        metadata: Dict[str, Any] = None,
    ):
        self.chunk_id = chunk_id
        self.document_id = document_id
        self.title = title
        self.category = category
        self.text = text
        self.metadata = metadata or {}

    def to_dict(self) -> Dict[str, Any]:
        return {
            "chunk_id": self.chunk_id,
            "document_id": self.document_id,
            "title": self.title,
            "category": self.category,
            "text": self.text,
            "metadata": self.metadata,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "DocumentChunk":
        return cls(
            chunk_id=data["chunk_id"],
            document_id=data["document_id"],
            title=data["title"],
            category=data["category"],
            text=data["text"],
            metadata=data.get("metadata", {}),
        )


class TextChunker:
    def __init__(self, chunk_size: int = 500, chunk_overlap: int = 50):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def chunk_document(self, doc: Dict[str, Any]) -> List[DocumentChunk]:
        """Split a single document into semantic chunks with metadata."""
        doc_id = doc.get("id", "doc_unknown")
        title = doc.get("title", "Untitled")
        category = doc.get("category", "general")
        tags = doc.get("tags", [])
        content = doc.get("content", "").strip()

        if not content:
            return []

        # Try semantic paragraph splitting first
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", content) if p.strip()]
        chunks: List[DocumentChunk] = []
        current_chunk_text = ""
        chunk_index = 0

        for p in paragraphs:
            if len(current_chunk_text) + len(p) <= self.chunk_size:
                if current_chunk_text:
                    current_chunk_text += "\n\n" + p
                else:
                    current_chunk_text = p
            else:
                if current_chunk_text:
                    chunks.append(
                        DocumentChunk(
                            chunk_id=f"{doc_id}_chunk_{chunk_index}",
                            document_id=doc_id,
                            title=title,
                            category=category,
                            text=current_chunk_text,
                            metadata={"tags": tags, "chunk_index": chunk_index},
                        )
                    )
                    chunk_index += 1
                
                # If paragraph itself is larger than chunk_size, split by sliding window
                if len(p) > self.chunk_size:
                    sub_chunks = self._sliding_window_split(p, self.chunk_size, self.chunk_overlap)
                    for sc in sub_chunks:
                        chunks.append(
                            DocumentChunk(
                                chunk_id=f"{doc_id}_chunk_{chunk_index}",
                                document_id=doc_id,
                                title=title,
                                category=category,
                                text=sc,
                                metadata={"tags": tags, "chunk_index": chunk_index},
                            )
                        )
                        chunk_index += 1
                    current_chunk_text = ""
                else:
                    current_chunk_text = p

        if current_chunk_text:
            chunks.append(
                DocumentChunk(
                    chunk_id=f"{doc_id}_chunk_{chunk_index}",
                    document_id=doc_id,
                    title=title,
                    category=category,
                    text=current_chunk_text,
                    metadata={"tags": tags, "chunk_index": chunk_index},
                )
            )

        return chunks

    def _sliding_window_split(self, text: str, size: int, overlap: int) -> List[str]:
        """Split long text by characters/words using sliding window."""
        words = text.split()
        chunks = []
        current_words: List[str] = []
        current_len = 0

        for w in words:
            if current_len + len(w) + 1 > size and current_words:
                chunks.append(" ".join(current_words))
                # Retain overlap words
                overlap_words = []
                overlap_len = 0
                for ow in reversed(current_words):
                    if overlap_len + len(ow) + 1 <= overlap:
                        overlap_words.insert(0, ow)
                        overlap_len += len(ow) + 1
                    else:
                        break
                current_words = overlap_words + [w]
                current_len = sum(len(x) + 1 for x in current_words)
            else:
                current_words.append(w)
                current_len += len(w) + 1

        if current_words:
            chunks.append(" ".join(current_words))

        return chunks
