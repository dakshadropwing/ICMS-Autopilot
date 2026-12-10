"""
Structured Visual Document Understanding (VDU) Field Extractors.
Extracts normalized Pydantic schemas for Commercial Invoices and KYC documents with PII masking.
"""
import re
from typing import Optional, Dict, Any, List
from app.schemas.ai import (
    ExtractedCommercialInvoice,
    ExtractedKYCDocument,
    InvoiceLineItem,
    DocumentType,
)


def mask_pii_identifier(raw_id: str, doc_type: str) -> str:
    """Masks sensitive government IDs to comply with data privacy policies."""
    clean = re.sub(r"[\s\-]", "", raw_id.strip())
    if "aadhaar" in doc_type.lower():
        # Mask 12 digits -> XXXX-XXXX-1234
        if len(clean) >= 4:
            return f"XXXX-XXXX-{clean[-4:]}"
        return "XXXX-XXXX-XXXX"
    elif "passport" in doc_type.lower():
        # Mask passport -> XXXX1234
        if len(clean) >= 4:
            return f"XXXX{clean[-4:]}"
        return "XXXXXXXX"
    elif "gstin" in doc_type.lower():
        if len(clean) >= 6:
            return f"{clean[:2]}XXXXX{clean[-4:]}"
        return "XXXXXXXXXXXXXXX"
    else:
        if len(clean) >= 4:
            return f"***{clean[-4:]}"
        return "****"


class CommercialInvoiceExtractor:
    """Extracts structured line items and entities from Commercial Invoice OCR text."""

    @staticmethod
    def extract(text: str, default_currency: str = "") -> ExtractedCommercialInvoice:
        # 1. Invoice number regex
        inv_match = re.search(r"(?:invoice\s*(?:no\.?|number|#)\s*[:\s]*|invoice\s*:\s*)([A-Za-z0-9\-\/]+)", text, re.IGNORECASE)
        inv_no = inv_match.group(1).strip() if inv_match else ""

        # 2. Date
        date_match = re.search(r"(?:date[:\s]*)([0-9]{4}[-/][0-9]{2}[-/][0-9]{2}|[0-9]{2}[-/][0-9]{2}[-/][0-9]{4})", text, re.IGNORECASE)
        inv_date: Optional[str] = date_match.group(1).strip() if date_match else None

        # 3. Exporter / Consignor
        exporter_match = re.search(r"(?:exporter|consignor|seller)[:\s]*([^\n]+)", text, re.IGNORECASE)
        exporter_name = exporter_match.group(1).strip() if exporter_match else ""

        # 4. Importer / Consignee
        importer_match = re.search(r"(?:importer|consignee|buyer)[:\s]*([^\n]+)", text, re.IGNORECASE)
        importer_name = importer_match.group(1).strip() if importer_match else ""

        # 5. Destination country
        country_match = re.search(r"(?:country of destination|destination|country)[:\s]*([A-Za-z\s]+)", text, re.IGNORECASE)
        importer_country = country_match.group(1).strip() if country_match else ""

        # 6. Currency if explicitly present in text
        currency = default_currency
        if not currency:
            if re.search(r"\bUSD\b|\$", text):
                currency = "USD"
            elif re.search(r"\bINR\b|Rs\.?|₹", text, re.IGNORECASE):
                currency = "INR"
            elif re.search(r"\bEUR\b|€", text):
                currency = "EUR"

        # 7. Total value
        total_match = re.search(r"(?:total(?: invoice)? value|grand total|total amount)[:\s]*(?:₹|Rs\.?|\$|USD|INR)?\s*([0-9,]+\.?[0-9]*)", text, re.IGNORECASE)
        if total_match:
            try:
                total_val = float(total_match.group(1).replace(",", ""))
            except ValueError:
                total_val = 0.0
        else:
            total_val = 0.0

        # 8. Line items heuristic
        items: List[InvoiceLineItem] = []
        item_matches = re.findall(r"([A-Za-z\s]{3,30})\s+(\d+)\s+([0-9\.]+)\s+([0-9\.]+)", text)
        for desc, qty, rate, amount in item_matches[:5]:
            try:
                items.append(
                    InvoiceLineItem(
                        description=desc.strip(),
                        quantity=float(qty),
                        unit_price=float(rate),
                        total_value=float(amount),
                    )
                )
            except ValueError:
                pass

        # Confidence calculated strictly from extracted fields — never high when fields are absent.
        extracted_fields = [bool(inv_no), bool(inv_date), bool(exporter_name), bool(importer_name), bool(importer_country), total_val > 0]
        confidence = sum(1 for present in extracted_fields if present) / len(extracted_fields)

        return ExtractedCommercialInvoice(
            invoice_number=inv_no,
            invoice_date=inv_date,
            exporter_name=exporter_name,
            exporter_address="",
            importer_name=importer_name,
            importer_address="",
            importer_country=importer_country,
            items=items,
            total_invoice_value=total_val,
            currency=currency,
            incoterms="",
            confidence_score=round(min(1.0, confidence), 2),
        )


class KYCExtractor:
    """Extracts holder details and masked identity numbers from KYC documents."""

    @staticmethod
    def extract(text: str, doc_type: DocumentType) -> ExtractedKYCDocument:
        doc_type_str = doc_type.value

        # Extract name (return empty string if missing — never invent placeholder names)
        name_match = re.search(r"(?:name|holder|to)[:\s]*([A-Za-z\s]{3,35})", text, re.IGNORECASE)
        holder_name = name_match.group(1).strip() if name_match else ""

        # Extract ID number (return empty string if missing — never invent dummy numbers)
        raw_id = ""
        if doc_type == DocumentType.KYC_AADHAAR:
            id_match = re.search(r"\b(\d{4}\s?\d{4}\s?\d{4})\b", text)
            raw_id = id_match.group(1) if id_match else ""
        elif doc_type == DocumentType.KYC_PASSPORT:
            id_match = re.search(r"(?:passport\s*(?:no|number)?[:\s]*|\b)([A-Za-z][0-9]{7})\b", text, re.IGNORECASE)
            raw_id = id_match.group(1) if id_match else ""
        elif doc_type == DocumentType.KYC_GSTIN:
            id_match = re.search(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1})\b", text)
            raw_id = id_match.group(1) if id_match else ""

        masked_id = mask_pii_identifier(raw_id, doc_type_str) if raw_id else ""

        # PIN code
        pin_match = re.search(r"\b([1-9]\d{5})\b", text)
        pincode = pin_match.group(1) if pin_match else None

        if masked_id and holder_name:
            confidence = 0.90
        elif masked_id:
            confidence = 0.55
        elif holder_name:
            confidence = 0.30
        else:
            confidence = 0.0

        return ExtractedKYCDocument(
            document_type=doc_type_str,
            identification_number=masked_id,
            holder_name=holder_name,
            pincode=pincode,
            confidence_score=confidence,
        )
