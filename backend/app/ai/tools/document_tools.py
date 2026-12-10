"""
Document AI Tools for Autonomous Agents.
Exposes OCR, classification, structured extraction, and ERP cross-validation capabilities to AI agents.
"""
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session

from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.core.config import settings
from app.core.file_access import UnsafePathError, resolve_in_root, sign_file_token
from app.models.shipment import Shipment
from app.schemas.ai import ToolCallResult, DocumentValidationResult


def validate_shipment_document(
    file_bytes: Optional[bytes] = None,
    filename: str = "document.pdf",
    shipment_context: Optional[Dict[str, Any]] = None,
    confidence_threshold: Optional[float] = None,
    tenant_id: Optional[int] = None,
    user_id: Optional[int] = None,
    booking_number: Optional[str] = None,
    stored_relative_path: Optional[str] = None,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """
    Validates an uploaded shipping or customs document with strict tenant scoping
    and contained signed file-link generation (never returning raw server paths).
    """
    try:
        signed_token: Optional[str] = None
        if booking_number and db is not None and tenant_id is not None:
            owner_tid = db.query(Shipment.tenant_id).filter(Shipment.booking_number == str(booking_number)).scalar()
            if owner_tid is None:
                return ToolCallResult(
                    tool_name="validate_shipment_document",
                    success=False,
                    error="Booking not found in tenant scope.",
                )
            if int(owner_tid) != int(tenant_id):
                return ToolCallResult(
                    tool_name="validate_shipment_document",
                    success=False,
                    error="Cross-tenant document access denied.",
                )

        if stored_relative_path:
            safe_path = resolve_in_root(settings.UPLOAD_DIR, stored_relative_path)
            if file_bytes is None:
                with open(safe_path, "rb") as fh:
                    file_bytes = fh.read()
            signed_token = sign_file_token(
                {
                    "path": stored_relative_path,
                    "tenant_id": tenant_id,
                    "user_id": user_id,
                }
            )

        if file_bytes is None:
            return ToolCallResult(
                tool_name="validate_shipment_document",
                success=False,
                error="No document bytes or stored_relative_path provided.",
            )

        res: DocumentValidationResult = DocumentAIPipeline.process_document(
            file_bytes=file_bytes,
            filename=filename,
            shipment_context=shipment_context,
            confidence_threshold=confidence_threshold,
            tenant_id=tenant_id,
        )
        data = res.model_dump()
        if signed_token is not None:
            data["signed_file_token"] = signed_token
        return ToolCallResult(
            tool_name="validate_shipment_document",
            success=True,
            data=data,
        )
    except UnsafePathError as e:
        return ToolCallResult(
            tool_name="validate_shipment_document",
            success=False,
            error=f"Unsafe document path rejected: {e}",
        )
    except Exception as e:
        return ToolCallResult(
            tool_name="validate_shipment_document",
            success=False,
            error=str(e),
        )
