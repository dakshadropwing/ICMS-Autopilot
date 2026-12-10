import pytest
from app.ai.evaluation.benchmarks import AIEvaluationSuite


def test_ai_evaluation_suite_pickup_classifier():
    """Verify pickup taxonomy accuracy on golden dataset."""
    res = AIEvaluationSuite.evaluate_pickup_classifier()
    assert res["passed"] is True
    assert res["accuracy_pct"] == 100.0


def test_ai_evaluation_suite_document_ai():
    """Verify document AI classification and field extraction on golden dataset."""
    res = AIEvaluationSuite.evaluate_document_ai()
    assert res["passed"] is True
    assert res["classification_accuracy_pct"] == 100.0
    assert res["field_extraction_accuracy_pct"] == 100.0


def test_ai_evaluation_suite_marketing_scorer():
    """Verify lead qualification precision on golden dataset."""
    res = AIEvaluationSuite.evaluate_marketing_scorer()
    assert res["passed"] is True
    assert res["accuracy_pct"] == 100.0


def test_ai_evaluation_full_suite():
    """Verify overall benchmark suite execution."""
    full = AIEvaluationSuite.run_full_evaluation_suite()
    assert full["overall_passed"] is True
    assert "results" in full
