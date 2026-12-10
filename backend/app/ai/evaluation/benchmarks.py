"""
AI Quality & Accuracy Benchmark Suite.
Runs automated precision, recall, and classification benchmarks against golden datasets.
"""
from typing import Dict, Any

from app.ai.evaluation.dataset import (
    GOLDEN_DOCUMENT_SAMPLES,
    GOLDEN_PICKUP_REMARKS,
    GOLDEN_MARKETING_LEADS,
)
from app.ai.document_ai.classifier import DocumentClassifier
from app.ai.document_ai.extractors import CommercialInvoiceExtractor, KYCExtractor
from app.ai.agents.pickup_agent import PickupAgent
from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput
from app.schemas.ai import DocumentType


class AIEvaluationSuite:
    """Automated evaluation harness for all AI capabilities."""

    @classmethod
    def evaluate_pickup_classifier(cls) -> Dict[str, Any]:
        total = len(GOLDEN_PICKUP_REMARKS)
        correct = 0

        for item in GOLDEN_PICKUP_REMARKS:
            pred = PickupAgent.classify_failure_reason(item["remarks"])
            if pred == item["expected_class"]:
                correct += 1

        accuracy = round((correct / total) * 100.0, 2) if total > 0 else 100.0
        return {
            "subsystem": "pickup_failure_classifier",
            "total_samples": total,
            "correct_predictions": correct,
            "accuracy_pct": accuracy,
            "passed": accuracy >= 90.0,
        }

    @classmethod
    def evaluate_document_ai(cls) -> Dict[str, Any]:
        total = len(GOLDEN_DOCUMENT_SAMPLES)
        correct_types = 0
        correct_fields = 0

        for item in GOLDEN_DOCUMENT_SAMPLES:
            text = item["text"]
            doc_type, _ = DocumentClassifier.classify_document(text)
            if doc_type.value == item["expected_type"]:
                correct_types += 1

            if doc_type == DocumentType.COMMERCIAL_INVOICE:
                ext = CommercialInvoiceExtractor.extract(text)
                if ext.invoice_number == item.get("expected_inv_no") and ext.total_invoice_value == item.get("expected_total"):
                    correct_fields += 1
            elif "kyc" in doc_type.value:
                ext = KYCExtractor.extract(text, doc_type)
                if ext.identification_number == item.get("expected_masked_id"):
                    correct_fields += 1

        type_acc = round((correct_types / total) * 100.0, 2)
        field_acc = round((correct_fields / total) * 100.0, 2)

        return {
            "subsystem": "document_ai",
            "total_samples": total,
            "classification_accuracy_pct": type_acc,
            "field_extraction_accuracy_pct": field_acc,
            "passed": type_acc >= 90.0 and field_acc >= 90.0,
        }

    @classmethod
    def evaluate_marketing_scorer(cls) -> Dict[str, Any]:
        total = len(GOLDEN_MARKETING_LEADS)
        correct = 0

        for item in GOLDEN_MARKETING_LEADS:
            inp = MarketingLeadInput(
                customer_name=item["customer_name"],
                customer_phone="+919876543210",
                customer_email="lead@test.com",
                inquiry_destination=item["destination"],
                estimated_weight_kg=item["weight"],
                is_commercial=item["is_commercial"],
            )
            out = MarketingAgent.qualify_and_segment_lead(inp)
            if out.lead_qualification == item["expected_qualification"]:
                correct += 1

        acc = round((correct / total) * 100.0, 2)
        return {
            "subsystem": "marketing_lead_scorer",
            "total_samples": total,
            "accuracy_pct": acc,
            "passed": acc >= 90.0,
        }

    @classmethod
    def run_full_evaluation_suite(cls) -> Dict[str, Any]:
        pickup_eval = cls.evaluate_pickup_classifier()
        doc_eval = cls.evaluate_document_ai()
        mkt_eval = cls.evaluate_marketing_scorer()

        all_passed = pickup_eval["passed"] and doc_eval["passed"] and mkt_eval["passed"]
        return {
            "overall_passed": all_passed,
            "results": {
                "pickup_classifier": pickup_eval,
                "document_ai": doc_eval,
                "marketing_scorer": mkt_eval,
            },
        }
