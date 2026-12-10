import pytest
from app.schemas.ai import DocumentType, DocumentValidationResult
from app.ai.document_ai.classifier import DocumentClassifier
from app.ai.document_ai.extractors import (
    CommercialInvoiceExtractor,
    KYCExtractor,
    mask_pii_identifier,
)
from app.ai.document_ai.validator import DocumentValidator
from app.ai.document_ai.pipeline import DocumentAIPipeline


def test_pii_masking():
    """Verify masking of sensitive government IDs."""
    assert mask_pii_identifier("123456789012", "aadhaar") == "XXXX-XXXX-9012"
    assert mask_pii_identifier("Z1234567", "passport") == "XXXX4567"
    assert mask_pii_identifier("29ABCDE1234F1Z5", "gstin") == "29XXXXXF1Z5"


def test_commercial_invoice_extraction_and_cross_validation():
    """Test commercial invoice OCR text parsing and cross-validation against shipment."""
    invoice_text = """
    COMMERCIAL INVOICE
    Invoice No: INV-2026-8899
    Date: 2026-08-29
    Exporter: Rajesh Exports India Pvt Ltd
    Importer: Global Import LLC
    Country of Destination: United States

    Description        Qty   Rate   Total
    Cotton Garments     50   100.0  5000.00
    Silk Scarves        20   250.0  5000.00

    Total Invoice Value: INR 10,000.00
    """
    doc_type, conf = DocumentClassifier.classify_document(invoice_text, "invoice.pdf")
    assert doc_type == DocumentType.COMMERCIAL_INVOICE

    extracted = CommercialInvoiceExtractor.extract(invoice_text)
    assert extracted.invoice_number == "INV-2026-8899"
    assert extracted.total_invoice_value == 10000.0
    assert "Rajesh" in extracted.exporter_name

    # 1. Matching shipment context
    val_pass = DocumentValidator.validate_document(
        extracted_data=extracted.model_dump(),
        doc_type=doc_type,
        shipment_context={"sender_name": "Rajesh Exports", "receiver_country": "United States"},
    )
    assert val_pass.is_valid is True
    assert val_pass.requires_human_review is False

    # 2. Country mismatch shipment context -> triggers error / human review
    val_fail = DocumentValidator.validate_document(
        extracted_data=extracted.model_dump(),
        doc_type=doc_type,
        shipment_context={"sender_name": "Rajesh Exports", "receiver_country": "Germany"},
    )
    assert val_fail.is_valid is False
    assert val_fail.requires_human_review is True
    assert any("mismatch" in e.lower() for e in val_fail.errors)


def test_kyc_aadhaar_extraction():
    """Test Aadhaar KYC identification extraction and masking."""
    aadhaar_text = """
    Government of India
    Unique Identification Authority of India (UIDAI)
    Name: Santhosh Kumar
    Aadhaar Number: 5432 9876 1234
    Address: Peenya Industrial Area, Bangalore
    PIN: 560058
    """
    doc_type, _ = DocumentClassifier.classify_document(aadhaar_text)
    assert doc_type == DocumentType.KYC_AADHAAR

    extracted = KYCExtractor.extract(aadhaar_text, doc_type)
    assert "XXXX-XXXX-1234" == extracted.identification_number
    assert extracted.pincode == "560058"


def test_document_ai_pipeline_end_to_end():
    """Test complete binary to validation report pipeline."""
    sample_bytes = b"COMMERCIAL INVOICE\nInvoice No: INV-9900\nExporter: Acme Corp\nTotal Invoice Value: 15000.00\nDestination: USA"
    res = DocumentAIPipeline.process_document(
        file_bytes=sample_bytes,
        filename="commercial_invoice.txt",
        shipment_context={"receiver_country": "USA"},
    )
    assert isinstance(res, DocumentValidationResult)
    assert res.document_type == DocumentType.COMMERCIAL_INVOICE
    assert res.is_valid is True
