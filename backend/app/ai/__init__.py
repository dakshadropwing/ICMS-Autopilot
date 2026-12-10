"""
AI Subsystem root package for International Courier Management System (ICMS / UniEx).

NOTE (Agent 1 / Website Customer Assistant): this used to eagerly import
`app.ai.automation.engine`, which imports `app.ai.automation.conditions`,
which requires `ConditionRule`/`ConditionOperator` from `app.schemas.ai`.
Those were never defined anywhere in the repository, so `import app.ai`
failed unconditionally (see UNIEX_AI_INTEGRATION_AUDIT.md §2.1) — every
submodule of this package, including the two working agents, inherited that
failure regardless of whether they used automation at all.

`app/schemas/ai.py` now exists, but scoped to what Agent 1 actually needs
(tool results, document-AI types, governance/approval types). The automation
subsystem's schema needs (`ConditionRule`, `ActionDefinition`,
`AutomationEvent`, etc.) are a separate, larger surface belonging to whichever
later agent actually drives it — so the automation import stays out of this
package's eager load path until that work happens, rather than widening
`schemas/ai.py` with types nothing yet calls.
"""
from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.ai.reporting.daily_brief import DailyCEOReportGenerator
from app.ai.monitoring.telemetry import AITelemetryManager
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.monitoring.circuit_breaker import AICircuitBreaker

__all__ = [
    "DocumentAIPipeline",
    "DailyCEOReportGenerator",
    "AITelemetryManager",
    "CostTracker",
    "AICircuitBreaker",
]
