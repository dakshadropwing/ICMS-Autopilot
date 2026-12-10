"""
End-to-End Document AI Processing Pipeline.
Integrates OCR text extraction, document classification, field extraction, and ERP cross-validation.
"""
from typing import Optional, Dict, Any
from app.schemas.ai import DocumentValidationResult, DocumentType
from app.ai.document_ai.ocr import OCREngine
from app.ai.document_ai.classifier import DocumentClassifier
from app.ai.document_ai.extractors import CommercialInvoiceExtractor, KYCExtractor
from app.ai.document_ai.validator import DocumentValidator


class DocumentAIPipeline:
    """Orchestrates end-to-end multi-modal document extraction and validation."""

    @classmethod
    def process_document(
        cls,
        file_bytes: bytes,
        filename: str = "document.pdf",
        shipment_context: Optional[Dict[str, Any]] = None,
        confidence_threshold: Optional[float] = None,
        tenant_id: Optional[int] = None,
    ) -> DocumentValidationResult:
        """
        Processes uploaded document binary end-to-end.
        """
        ctx = dict(shipment_context or {})
        if tenant_id is not None:
            ctx.setdefault("tenant_id", int(tenant_id))

        # 1. OCR text extraction
        text, ocr_conf = OCREngine.extract_text_from_bytes(file_bytes, filename=filename)

        # 2. Classification
        doc_type, class_conf = DocumentClassifier.classify_document(text, filename=filename)

        # 3. Field Extraction
        if doc_type == DocumentType.COMMERCIAL_INVOICE or "invoice" in filename.lower():
            extracted = CommercialInvoiceExtractor.extract(text)
            extracted_dict = extracted.model_dump()
        elif doc_type in (DocumentType.KYC_AADHAAR, DocumentType.KYC_PASSPORT, DocumentType.KYC_GSTIN):
            extracted = KYCExtractor.extract(text, doc_type)
            extracted_dict = extracted.model_dump()
        else:
            extracted_dict = {
                "raw_text_snippet": text[:200],
                "confidence_score": 0.40,
            }

        # 4. Cross-Validation & Confidence Gating
        return DocumentValidator.validate_document(
            extracted_data=extracted_dict,
            doc_type=doc_type,
            shipment_context=ctx,
            confidence_threshold=confidence_threshold,
        )
