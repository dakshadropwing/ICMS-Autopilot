"""
Document Type Classification Engine.
Classifies raw OCR text streams into standardized logistics and regulatory document categories.
"""
import re
from typing import Tuple
from app.schemas.ai import DocumentType


class DocumentClassifier:
    """Classifies document text into logistics document categories."""

    @classmethod
    def classify_document(cls, text: str, filename: str = "") -> Tuple[DocumentType, float]:
        """
        Returns: (DocumentType, confidence_score: float)
        """
        combined = (filename + " " + text).lower()

        # 1. Commercial Invoice
        if any(w in combined for w in ["commercial invoice", "invoice no", "exporter", "consignee", "hsn code", "total invoice value"]):
            return DocumentType.COMMERCIAL_INVOICE, 0.95

        # 2. Packing List
        if any(w in combined for w in ["packing list", "net weight", "gross weight", "carton count", "number of packages"]):
            return DocumentType.PACKING_LIST, 0.93

        # 3. KYC Aadhaar
        if any(w in combined for w in ["aadhaar", "uidai", "unique identification authority of india", "mera aadhaar"]) or re.search(r"\b\d{4}\s\d{4}\s\d{4}\b", text):
            return DocumentType.KYC_AADHAAR, 0.96

        # 4. KYC Passport
        if any(w in combined for w in ["passport", "republic of india", "type p", "passport no", "given names", "place of issue"]):
            return DocumentType.KYC_PASSPORT, 0.95

        # 5. KYC GSTIN
        if any(w in combined for w in ["gstin", "goods and services tax", "registration certificate", "principal place of business"]):
            return DocumentType.KYC_GSTIN, 0.94

        # 6. Customs Declaration / Shipping Bill
        if any(w in combined for w in ["customs declaration", "shipping bill", "bill of entry", "cbic", "export declaration"]):
            return DocumentType.CUSTOMS_DECLARATION, 0.92

        # 7. Carrier AWB
        if any(w in combined for w in ["air waybill", "awb", "carrier manifest", "waybill number", "consignor copy"]):
            return DocumentType.CARRIER_AWB, 0.92

        return DocumentType.UNKNOWN, 0.30
