"""
Document AI Tools for Autonomous Agents.
Exposes OCR, classification, structured extraction, and ERP cross-validation capabilities to AI agents.
"""
from typing import Dict, Any, Optional
from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.schemas.ai import ToolCallResult, DocumentValidationResult


def validate_shipment_document(
    file_bytes: bytes,
    filename: str = "document.pdf",
    shipment_context: Optional[Dict[str, Any]] = None,
    confidence_threshold: Optional[float] = None,
) -> ToolCallResult:
    """
    Validates an uploaded shipping or customs document against shipment requirements.
    """
    try:
        res: DocumentValidationResult = DocumentAIPipeline.process_document(
            file_bytes=file_bytes,
            filename=filename,
            shipment_context=shipment_context,
            confidence_threshold=confidence_threshold,
        )
        return ToolCallResult(
            tool_name="validate_shipment_document",
            success=True,
            data=res.model_dump(),
        )
    except Exception as e:
        return ToolCallResult(
            tool_name="validate_shipment_document",
            success=False,
            error=str(e),
        )
