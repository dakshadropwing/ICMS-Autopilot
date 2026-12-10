"""
Automation Engine Core.
Central orchestrator for event listening, deduplication, rule resolution,
condition tree evaluation, and action plan dispatching.
"""
import logging
import datetime
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.schemas.ai import (
    AutomationEvent,
    ConditionRule,
    ActionDefinition,
    ActionResult,
)
from app.ai.automation.idempotency import IdempotencyManager
from app.ai.automation.conditions import evaluate_condition_tree
from app.ai.automation.executor import ActionExecutor

logger = logging.getLogger("icms.ai.automation.engine")


class AutomationRule(BaseModel):
    rule_id: str
    name: str
    trigger_event_type: str
    condition: Optional[ConditionRule] = None
    actions: List[ActionDefinition] = Field(default_factory=list)
    enabled: bool = True


class AutomationEngine:
    """Core rule execution engine."""

    def __init__(self, idempotency_manager: Optional[IdempotencyManager] = None):
        self.rules: Dict[str, AutomationRule] = {}
        self.idempotency_mgr = idempotency_manager or IdempotencyManager()

    def register_rule(self, rule: AutomationRule) -> None:
        """Registers a new automation rule into the active engine."""
        self.rules[rule.rule_id] = rule
        logger.info(f"Registered automation rule [{rule.rule_id}]: {rule.name} for trigger '{rule.trigger_event_type}'")

    def unregister_rule(self, rule_id: str) -> None:
        """Removes a rule by ID."""
        if rule_id in self.rules:
            del self.rules[rule_id]

    def clear_rules(self) -> None:
        """Clears all registered rules."""
        self.rules.clear()

    def _tenant_rule_allowed(self, rule_id: str, db: Optional[Session], tenant_id: Optional[int]) -> bool:
        """Check TenantFeature.config allow/deny workflow overrides when AUTO-FLOW config customizes rules."""
        if db is None or tenant_id is None:
            return True
        import json
        from app.models.tenant import TenantFeature
        tf = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == int(tenant_id),
            TenantFeature.feature_key == "automation_workflows",
        ).first()
        if not tf or not tf.config:
            return True
        try:
            cfg = json.loads(tf.config) if isinstance(tf.config, str) else tf.config
        except Exception:
            return True
        if not isinstance(cfg, dict):
            return True
        disabled = cfg.get("disabled_workflows") or []
        if isinstance(disabled, list) and rule_id in disabled:
            return False
        enabled = cfg.get("enabled_workflows")
        if isinstance(enabled, list) and enabled and "all" not in enabled and rule_id not in enabled:
            return False
        return True

    def _check_automation_enabled(self, event: AutomationEvent, db: Optional[Session]) -> Optional[Dict[str, Any]]:
        if db is None:
            return None
        tid = (event.payload or {}).get("tenant_id")
        if tid is None:
            return None
        from app.core.tenant import has_tenant_feature
        if not has_tenant_feature(db, int(tid), "automation_workflows"):
            logger.info("Automation skipped for tenant=%s event=%s: AUTO-FLOW disabled.", tid, event.event_type)
            return {
                "status": "skipped",
                "reason": "feature_disabled:automation_workflows",
                "event_id": event.event_id,
                "executed_rules_count": 0,
            }
        return None

    async def process_event_async(
        self,
        event: AutomationEvent,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        """
        Asynchronously processes an event with idempotency deduplication and action execution.
        """
        blocked = self._check_automation_enabled(event, db)
        if blocked is not None:
            return blocked

        # 1. Idempotency Lock Check
        acquired, lock_key = self.idempotency_mgr.acquire_event_lock(
            event_type=event.event_type,
            entity_id=event.entity_id,
            state_version=event.state_version,
        )
        if not acquired:
            logger.info(f"Duplicate event suppressed: {event.event_type} on {event.entity_id} ({event.state_version})")
            return {
                "status": "skipped",
                "reason": "duplicate_event",
                "event_id": event.event_id,
                "lock_key": lock_key,
            }

        tid = (event.payload or {}).get("tenant_id")
        tid_int = int(tid) if tid is not None else None

        # 2. Rule Resolution
        matching_rules = [
            r for r in self.rules.values()
            if r.enabled and r.trigger_event_type == event.event_type and self._tenant_rule_allowed(r.rule_id, db, tid_int)
        ]

        if not matching_rules:
            logger.debug(f"No rules registered for event trigger: {event.event_type}")
            return {
                "status": "no_rules_matched",
                "event_id": event.event_id,
                "executed_rules": 0,
            }

        executed_reports = []

        # 3. Evaluate and Execute each rule
        for rule in matching_rules:
            cond_passed = evaluate_condition_tree(rule.condition, event.payload)
            if not cond_passed:
                logger.debug(f"Rule [{rule.rule_id}] condition evaluated to False for event {event.event_id}")
                continue

            logger.info(f"Rule [{rule.rule_id}] triggered. Executing {len(rule.actions)} actions...")
            results = await ActionExecutor.execute_plan_async(
                actions=rule.actions,
                context=event.payload,
                db=db,
            )
            executed_reports.append({
                "rule_id": rule.rule_id,
                "rule_name": rule.name,
                "action_results": [r.model_dump() for r in results],
            })

        return {
            "status": "success",
            "event_id": event.event_id,
            "event_type": event.event_type,
            "entity_id": event.entity_id,
            "executed_rules_count": len(executed_reports),
            "reports": executed_reports,
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }

    def process_event_sync(
        self,
        event: AutomationEvent,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        """Synchronous runner for testing and blocking workflows."""
        blocked = self._check_automation_enabled(event, db)
        if blocked is not None:
            return blocked

        acquired, lock_key = self.idempotency_mgr.acquire_event_lock(
            event_type=event.event_type,
            entity_id=event.entity_id,
            state_version=event.state_version,
        )
        if not acquired:
            return {
                "status": "skipped",
                "reason": "duplicate_event",
                "event_id": event.event_id,
            }

        tid = (event.payload or {}).get("tenant_id")
        tid_int = int(tid) if tid is not None else None

        matching_rules = [
            r for r in self.rules.values()
            if r.enabled and r.trigger_event_type == event.event_type and self._tenant_rule_allowed(r.rule_id, db, tid_int)
        ]

        executed_reports = []
        for rule in matching_rules:
            if evaluate_condition_tree(rule.condition, event.payload):
                results = ActionExecutor.execute_plan_sync(
                    actions=rule.actions,
                    context=event.payload,
                    db=db,
                )
                executed_reports.append({
                    "rule_id": rule.rule_id,
                    "rule_name": rule.name,
                    "action_results": [r.model_dump() for r in results],
                })

        return {
            "status": "success",
            "event_id": event.event_id,
            "executed_rules_count": len(executed_reports),
            "reports": executed_reports,
        }

    def run_quote_delivery(self, quote_number: str, db) -> Dict[str, Any]:
        """Automation #7 (app/api/quotations.py): deliver a just-generated
        quotation to its customer by whatever real contact info is on file.
        Real send via the same communication tools every other automation
        action uses — never a fabricated "delivered" status."""
        from app.models.crm import CRMQuotation
        from app.ai.tools.communication_tools import send_whatsapp_message, send_email_notification
        from app.ai.tools.quotation_tools import render_quotation_summary

        quote = db.query(CRMQuotation).filter(CRMQuotation.quote_number == quote_number).first()
        if not quote:
            return {"success": False, "error": f"Quotation '{quote_number}' not found."}

        lead = quote.lead
        summary = render_quotation_summary(quote_number, "text", db)
        text = summary["data"]["summary"] if summary["success"] else f"Your UniEx quotation {quote_number} is ready."

        sent_via = []
        if lead and lead.phone:
            res = send_whatsapp_message(
                recipient_phone=lead.phone,
                message=text,
                db=db,
                tenant_id=getattr(quote, "tenant_id", None),
            )
            if res.success:
                sent_via.append("whatsapp")
        if lead and lead.email:
            res = send_email_notification(
                recipient_email=lead.email,
                subject=f"Your UniEx Quotation {quote_number}",
                body_html=text.replace("\n", "<br>"),
                db=db,
            )
            if res.success:
                sent_via.append("email")

        if quote.status == "requested":
            quote.status = "sent"
            db.commit()

        return {"success": True, "data": {"quote_number": quote_number, "sent_via": sent_via}}

    def run_quote_to_booking(
        self,
        quote_number: str,
        customer_id: int,
        sender_address: str,
        receiver_address: str,
        receiver_city: str,
        db,
        pickup_date: Optional[str] = None,
        pickup_slot: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Automation #10 — 1-click quote-to-booking. Real conversion: books
        a real Shipment through the real shipment_service.create_shipment
        (same pricing/validation path any other booking goes through), using
        the quotation's own already-quoted weight/category/courier as the
        shipment's package details."""
        from app.models.crm import CRMQuotation
        from app.schemas.shipment import ShipmentCreate
        from app.services.shipment_service import create_shipment

        quote = db.query(CRMQuotation).filter(CRMQuotation.quote_number == quote_number).first()
        if not quote:
            return {"success": False, "error": f"Quotation '{quote_number}' not found."}
        if quote.status == "converted" or quote.converted_shipment_id:
            return {"success": False, "error": f"Quotation '{quote_number}' was already converted."}
        if quote.status not in ("accepted", "sent", "requested"):
            return {"success": False, "error": f"Cannot convert a quotation in '{quote.status}' status."}

        lead = quote.lead
        req = ShipmentCreate(
            sender_name=(lead.full_name if lead else "Customer"),
            sender_address=sender_address,
            receiver_name=(lead.full_name if lead else "Customer"),
            receiver_address=receiver_address,
            receiver_city=receiver_city,
            receiver_country=quote.destination_country,
            actual_weight=quote.actual_weight,
            length=quote.length,
            width=quote.width,
            height=quote.height,
            category=quote.category,
        )
        shipment = create_shipment(db=db, req=req, customer_id=customer_id, tenant_id=quote.tenant_id)

        quote.status = "accepted"
        quote.converted_shipment_id = shipment.id
        db.commit()

        return {
            "success": True,
            "data": {
                "quote_number": quote_number,
                "shipment_id": shipment.id,
                "booking_number": shipment.booking_number,
            },
        }


# Global default automation engine instance
automation_engine = AutomationEngine()
