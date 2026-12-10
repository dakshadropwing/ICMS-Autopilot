"""
Specialized AI QA & Operational Exception Agent.
Scans system logs, tracking feeds, and shipment lifecycles for operational anomalies,
stuck statuses, failure clusters, and assigns severity ratings (P1 to P4) with corrective action plans.
"""
import uuid
import datetime
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field


class QAIncidentInput(BaseModel):
    tenant_id: Optional[int] = None
    stuck_shipments: List[Dict[str, Any]] = Field(default_factory=list)
    system_errors: List[Dict[str, Any]] = Field(default_factory=list)
    failed_automations: List[Dict[str, Any]] = Field(default_factory=list)


class QAIncident(BaseModel):
    incident_id: str
    severity: Literal["low", "medium", "high", "critical"]
    priority_level: Literal["P1", "P2", "P3", "P4"]
    title: str
    root_cause: str
    affected_entities: List[str]
    remediation_action: str


class QAIncidentOutput(BaseModel):
    total_anomalies_detected: int
    incidents: List[QAIncident]
    highest_severity: Literal["low", "medium", "high", "critical"]
    executive_summary: str


class QAExceptionAgent:
    """Intelligent operational anomaly detector and incident triage engine."""

    @classmethod
    def analyze_operational_exceptions(cls, input_data: QAIncidentInput) -> QAIncidentOutput:
        """
        Analyzes stuck shipments, system errors, and automation failures to create prioritized incidents.
        """
        incidents: List[QAIncident] = []

        # 1. Triage Stuck Shipments
        for s in input_data.stuck_shipments:
            b_num = s.get("booking_number", "Unknown")
            issue = s.get("issue", "Stalled shipment")
            hrs = float(s.get("hours_stuck", 0.0))

            if hrs >= 48.0 or "chronic" in issue.lower():
                severity = "critical"
                p_level = "P1"
                remed = f"Immediately alert Ops Lead to contact regional hub manager for {b_num}."
            elif hrs >= 24.0:
                severity = "high"
                p_level = "P2"
                remed = f"Auto-assign high priority dispatch task to generate carrier AWB for {b_num}."
            else:
                severity = "medium"
                p_level = "P3"
                remed = f"Re-queue pickup assignment for {b_num}."

            incidents.append(
                QAIncident(
                    incident_id=f"INC-{uuid.uuid4().hex[:6].upper()}",
                    severity=severity,
                    priority_level=p_level,
                    title=f"Stuck Shipment: {b_num} ({issue})",
                    root_cause=f"Shipment remained in '{s.get('status', 'unknown')}' state for {hrs:.1f} hours.",
                    affected_entities=[b_num],
                    remediation_action=remed,
                )
            )

        # 2. Cluster System Errors & API Failures
        endpoint_counts: Dict[str, List[str]] = {}
        for err in input_data.system_errors:
            ep = err.get("endpoint", "unknown_api")
            msg = err.get("message", "Error")
            if ep not in endpoint_counts:
                endpoint_counts[ep] = []
            endpoint_counts[ep].append(msg)

        for ep, msgs in endpoint_counts.items():
            count = len(msgs)
            if count >= 5:
                severity = "critical"
                p_level = "P1"
                title = f"API Outage / Failure Spike on {ep} ({count} failures)"
                root_cause = f"High error density on {ep}. Sample error: {msgs[0]}"
                remed = "Trigger P1 Slack alert to DevOps on-call and activate circuit breaker."
            else:
                severity = "medium"
                p_level = "P3"
                title = f"API Error Spike on {ep} ({count} failures)"
                root_cause = f"Minor error rate on {ep}."
                remed = "Log warning in telemetry and monitor error threshold."

            incidents.append(
                QAIncident(
                    incident_id=f"INC-{uuid.uuid4().hex[:6].upper()}",
                    severity=severity,
                    priority_level=p_level,
                    title=title,
                    root_cause=root_cause,
                    affected_entities=[ep],
                    remediation_action=remed,
                )
            )

        # 3. Triage Failed Automations
        for auto in input_data.failed_automations:
            rule_id = auto.get("rule_id", "auto_rule")
            err_msg = auto.get("error", "Action dispatch failed")
            incidents.append(
                QAIncident(
                    incident_id=f"INC-{uuid.uuid4().hex[:6].upper()}",
                    severity="high",
                    priority_level="P2",
                    title=f"Automation Failure: {rule_id}",
                    root_cause=f"Automation rule failed during execution: {err_msg}",
                    affected_entities=[rule_id],
                    remediation_action="Retry event with jittered backoff or reroute to fallback channel.",
                )
            )

        # Calculate highest severity
        severities = [i.severity for i in incidents]
        if "critical" in severities:
            highest_sev = "critical"
        elif "high" in severities:
            highest_sev = "high"
        elif "medium" in severities:
            highest_sev = "medium"
        elif "low" in severities:
            highest_sev = "low"
        else:
            highest_sev = "low"

        total_anomalies = len(incidents)
        p1_count = sum(1 for i in incidents if i.priority_level == "P1")
        p2_count = sum(1 for i in incidents if i.priority_level == "P2")

        summary = (
            f"QA Exception Scan: Detected {total_anomalies} anomalies ({p1_count} P1 Critical, {p2_count} P2 High). "
            f"System Health: {'DEGRADED' if p1_count > 0 else 'STABLE'}."
        )

        return QAIncidentOutput(
            total_anomalies_detected=total_anomalies,
            incidents=incidents,
            highest_severity=highest_sev,
            executive_summary=summary,
        )
