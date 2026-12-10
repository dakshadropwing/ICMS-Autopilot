"""
Multi-engine OCR Processing Engine for UniEx Document AI.
Extracts clean, normalized text from PDF and Image documents (Invoices, KYC, AWB manifests).
"""
import re
import io
import logging
from typing import Optional, Tuple, Dict, Any

logger = logging.getLogger("icms.ai.document_ai.ocr")


class OCREngine:
    """Preprocesses binary documents and extracts raw text."""

    @staticmethod
    def extract_text_from_bytes(
        file_bytes: bytes,
        filename: str = "document.pdf",
    ) -> Tuple[str, float]:
        """
        Extracts text from binary payload with confidence estimation.
        Returns: (extracted_text: str, ocr_confidence: float)
        """
        if not file_bytes or len(file_bytes) == 0:
            return "", 0.0

        filename_lower = filename.lower()
        extracted_text = ""
        confidence = 0.90

        # 1. Plain text / Markdown / CSV direct decode
        if any(filename_lower.endswith(ext) for ext in [".txt", ".csv", ".json", ".md"]):
            try:
                extracted_text = file_bytes.decode("utf-8", errors="ignore")
                return extracted_text.strip(), 0.98
            except Exception:
                pass

        # 2. PDF parsing using PyMuPDF (fitz) if available
        if filename_lower.endswith(".pdf") or file_bytes.startswith(b"%PDF"):
            try:
                import fitz  # PyMuPDF
                doc = fitz.open(stream=file_bytes, filetype="pdf")
                pages_text = []
                for page in doc:
                    pages_text.append(page.get_text())
                doc.close()
                extracted_text = "\n".join(pages_text).strip()
                if extracted_text:
                    return extracted_text, 0.95
            except Exception as e:
                logger.debug(f"PyMuPDF direct extraction fallback: {str(e)}")

        # 3. Image OCR using pytesseract if available
        if any(filename_lower.endswith(ext) for ext in [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff"]):
            try:
                from PIL import Image
                import pytesseract
                img = Image.open(io.BytesIO(file_bytes))
                extracted_text = pytesseract.image_to_string(img)
                if extracted_text.strip():
                    return extracted_text.strip(), 0.92
            except Exception as e:
                logger.debug(f"Pytesseract fallback: {str(e)}")

        # 4. Fallback text heuristic for synthetic / plain text payloads
        try:
            decoded = file_bytes.decode("utf-8", errors="ignore")
            # Filter visible ASCII characters
            printable = "".join(c for c in decoded if c.isprintable() or c in "\n\r\t")
            if len(printable.strip()) > 20:
                return printable.strip(), 0.85
        except Exception:
            pass

        return extracted_text.strip(), 0.50
