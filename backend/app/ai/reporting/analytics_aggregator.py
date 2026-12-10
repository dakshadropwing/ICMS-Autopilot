"""
Analytics Aggregator Module (Alias for kpi_aggregator.py).
"""
from app.ai.reporting.kpi_aggregator import (
    KPIAggregator,
    DailyKPISnapshot,
    KPIAggregator as AnalyticsAggregator,
)

__all__ = [
    "KPIAggregator",
    "AnalyticsAggregator",
    "DailyKPISnapshot",
]
