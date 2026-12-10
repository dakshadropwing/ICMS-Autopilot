"""
Document Cross-Validation and Confidence Verification Engine.
Cross-references extracted document fields against ERP shipment records to prevent customs mismatch.
"""
from typing import Dict, Any, Optional, List
from app.schemas.ai import DocumentValidationResult, DocumentType
from app.core.config import settings


class DocumentValidator:
    """Validates extracted document data against ERP database state."""

    @classmethod
    def validate_document(
        cls,
        extracted_data: Dict[str, Any],
        doc_type: DocumentType,
        shipment_context: Optional[Dict[str, Any]] = None,
        confidence_threshold: Optional[float] = None,
    ) -> DocumentValidationResult:
        threshold = confidence_threshold if confidence_threshold is not None else getattr(settings, "AI_CONFIDENCE_THRESHOLD", 0.85)
        raw_conf = float(extracted_data.get("confidence_score", 0.0))

        errors: List[str] = []
        warnings: List[str] = []
        missing_fields: List[str] = []
        ctx = shipment_context or {}

        # 1. Document-specific sanity checks
        if doc_type == DocumentType.COMMERCIAL_INVOICE:
            for req_field in ("invoice_number", "invoice_date", "exporter_name", "importer_name", "importer_country"):
                if not str(extracted_data.get(req_field) or "").strip():
                    missing_fields.append(req_field)
            if missing_fields:
                warnings.append(f"Missing extracted field(s): {', '.join(missing_fields)} — needs human review.")

            val = float(extracted_data.get("total_invoice_value", 0.0) or 0.0)
            if val <= 0:
                missing_fields.append("total_invoice_value")
                errors.append("Total invoice value is zero or missing.")

            # Cross-reference with shipment context if available
            if ctx:
                exp_sender = ctx.get("sender_name", "").lower()
                doc_sender = str(extracted_data.get("exporter_name", "")).lower()
                if exp_sender and doc_sender and not any(part in doc_sender for part in exp_sender.split()[:2]):
                    warnings.append(f"Exporter name '{doc_sender}' does not closely match shipment sender '{exp_sender}'.")

                exp_country = ctx.get("receiver_country", "").lower()
                doc_country = str(extracted_data.get("importer_country", "")).lower()
                if exp_country and doc_country and exp_country not in doc_country and doc_country not in exp_country:
                    errors.append(f"Destination country mismatch: Document '{doc_country}' vs Shipment '{exp_country}'.")

        elif doc_type in (DocumentType.KYC_AADHAAR, DocumentType.KYC_PASSPORT, DocumentType.KYC_GSTIN):
            id_num = str(extracted_data.get("identification_number") or "").strip()
            holder_name = str(extracted_data.get("holder_name") or "").strip()
            if not id_num:
                missing_fields.append("identification_number")
                errors.append("Could not extract valid government identification number.")
            if not holder_name:
                missing_fields.append("holder_name")
                warnings.append("Missing holder name — needs human review.")

        elif doc_type == DocumentType.UNKNOWN:
            errors.append("Unrecognized document category. Manual classification required.")

        # Compute final decision: never clear review when fields are missing or errors exist.
        is_valid = (len(errors) == 0)
        requires_review = (not is_valid) or (raw_conf < threshold) or (len(warnings) > 0) or (len(missing_fields) > 0)

        return DocumentValidationResult(
            document_type=doc_type,
            is_valid=is_valid,
            confidence_score=raw_conf,
            requires_human_review=requires_review,
            needs_review=requires_review,
            missing_fields=missing_fields,
            errors=errors,
            warnings=warnings,
            extracted_data=extracted_data,
        )
