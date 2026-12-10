"""
Report Generator Module (Alias for narrative_generator.py & daily_brief.py).
"""
from app.ai.reporting.narrative_generator import (
    ExecutiveNarrativeGenerator,
    ExecutiveNarrativeGenerator as ReportGenerator,
)
from app.ai.reporting.daily_brief import DailyCEOReportGenerator, DailyBriefReport

__all__ = [
    "ExecutiveNarrativeGenerator",
    "ReportGenerator",
    "DailyCEOReportGenerator",
    "DailyBriefReport",
]
