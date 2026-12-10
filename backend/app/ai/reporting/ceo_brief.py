"""
CEO Briefing Module (Alias for daily_brief.py).
"""
from app.ai.reporting.daily_brief import (
    DailyCEOReportGenerator,
    DailyBriefReport,
    DailyCEOReportGenerator as CEOBriefGenerator,
)

__all__ = [
    "DailyCEOReportGenerator",
    "CEOBriefGenerator",
    "DailyBriefReport",
]
