"""
Customer Retention Agent (Alias module for retention_agent.py).
"""
from app.ai.agents.retention_agent import (
    RetentionAgent,
    RetentionAnalysisInput,
    RetentionAnalysisOutput,
    RetentionAgent as CustomerRetentionAgent,
)

__all__ = [
    "RetentionAgent",
    "CustomerRetentionAgent",
    "RetentionAnalysisInput",
    "RetentionAnalysisOutput",
]
