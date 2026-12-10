"""
Golden Benchmark Datasets for AI Subsystems Evaluation.
Contains verified ground-truth test cases for Document AI, Failure Taxonomy, and Marketing Lead Scoring.
"""
from typing import List, Dict, Any


GOLDEN_DOCUMENT_SAMPLES: List[Dict[str, Any]] = [
    {
        "text": "COMMERCIAL INVOICE\nInvoice No: INV-1001\nExporter: Global Tech Exports\nImporter: USA Hub LLC\nCountry: United States\nTotal Invoice Value: 25000.00",
        "expected_type": "commercial_invoice",
        "expected_inv_no": "INV-1001",
        "expected_total": 25000.00,
    },
    {
        "text": "COMMERCIAL INVOICE\nInvoice #: INV-1002\nExporter: Alpha Fabrics India\nImporter: Berlin Fashion GMBH\nCountry: Germany\nTotal Amount: 12400.50",
        "expected_type": "commercial_invoice",
        "expected_inv_no": "INV-1002",
        "expected_total": 12400.50,
    },
    {
        "text": "Government of India\nUnique Identification Authority of India\nName: Ramesh Patel\nAadhaar Number: 9876 5432 1098\nPIN: 560001",
        "expected_type": "kyc_aadhaar",
        "expected_masked_id": "XXXX-XXXX-1098",
        "expected_pincode": "560001",
    },
    {
        "text": "Passport Republic of India\nPassport No: Z9876543\nGiven Names: Ananya\nSurname: Rao",
        "expected_type": "kyc_passport",
        "expected_masked_id": "XXXX6543",
    },
    {
        "text": "Goods and Services Tax\nGSTIN: 29AAAAA0000A1Z5\nLegal Name: Beta Logistics",
        "expected_type": "kyc_gstin",
        "expected_masked_id": "29XXXXXA1Z5",
    },
]


GOLDEN_PICKUP_REMARKS: List[Dict[str, Any]] = [
    {"remarks": "Customer phone was switched off", "expected_class": "customer_unreachable"},
    {"remarks": "Door was locked and gate closed", "expected_class": "premises_closed"},
    {"remarks": "Customer is still packing parcel items", "expected_class": "package_unready"},
    {"remarks": "Cannot find building, wrong address provided", "expected_class": "wrong_address"},
    {"remarks": "Parcel is too heavy for bike capacity", "expected_class": "capacity_exceeded"},
    {"remarks": "Driver was delayed in heavy traffic", "expected_class": "executive_delay"},
]


GOLDEN_MARKETING_LEADS: List[Dict[str, Any]] = [
    {
        "customer_name": "Mega Importers",
        "destination": "United States",
        "weight": 100.0,
        "is_commercial": True,
        "expected_qualification": "hot",
    },
    {
        "customer_name": "Small Trader",
        "destination": "United Kingdom",
        "weight": 15.0,
        "is_commercial": False,
        "expected_qualification": "warm",
    },
    {
        "customer_name": "Casual Inquiry",
        "destination": "Nepal",
        "weight": 0.5,
        "is_commercial": False,
        "expected_qualification": "cold",
    },
]
