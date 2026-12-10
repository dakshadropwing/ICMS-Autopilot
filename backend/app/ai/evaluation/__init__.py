"""
AI Evaluation & Accuracy Benchmarking Package.
"""
from app.ai.evaluation.dataset import (
    GOLDEN_DOCUMENT_SAMPLES,
    GOLDEN_PICKUP_REMARKS,
    GOLDEN_MARKETING_LEADS,
)
from app.ai.evaluation.benchmarks import AIEvaluationSuite

__all__ = [
    "GOLDEN_DOCUMENT_SAMPLES",
    "GOLDEN_PICKUP_REMARKS",
    "GOLDEN_MARKETING_LEADS",
    "AIEvaluationSuite",
]
