"""Hub Management Agent — INTERNAL, STAFF-ONLY structured conversational orchestrator (Prompt 2).

Supports all 18 hub-management intents backed strictly by authoritative Phase 1 services,
Pydantic validation, RBAC + hub scoping, and atomic one-time `ops_confirmation_store` tokens:
- hub_create, hub_update, hub_status, hub_merge, hub_list
- handover_queue, handover_dispatch, handover_accept, handover_reject
- inventory_status, inventory_reconcile
- dispatch_hall_management, dispatch_lane_management
- hub_staff_management, hub_staff_transfer
- hub_report, hub_performance
- unknown
"""

from __future__ import annotations

import datetime
import json
import logging
import re
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.ai.governance.guardrails import guardrail_engine
from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    invalidate_ops_confirmation,
    issue_ops_confirmation,
)
from app.ai.llm_client import llm_client
from app.ai.prompts import HUB_AGENT_EXTRACTION_PROMPT
from app.ai.tools import hub_tools
from app.core.rbac import can_manage_user, user_has_permission
from app.core.redis_state import SharedSessionStore
from app.models.hub_operations import HubDispatchLane, HubHandover
from app.models.idempotency import IdempotencyRecord
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.hub import HubCreate, HubMergeRequest, HubUpdate
from app.schemas.hub_agent import (
    HubAgentExtraction,
    HubCreateIntentPayload,
    HubMergeIntentPayload,
    HubStatusIntentPayload,
)
from app.services import (
    hub_dispatch_service,
    hub_handover_service,
    hub_inventory_service,
    hub_merge_service,
    hub_service,
)

logger = logging.getLogger("icms.ai.agents.hub_agent")

_AMBIGUOUS_CONFIRMATION_RE = re.compile(
    r"\?|maybe|perhaps|possibly|not\s+sure|think\s+about|let\s+me\s+(?:think|check)|"
    r"hold\s+on|wait\b|later\b|idk|hmm+|unsure|might|depends",
    re.IGNORECASE,
)

_EXPLICIT_CANCEL_RE = re.compile(
    r"^\s*(?:no[,\s]*)?(?:cancel|abort|never\s*mind|stop|discard|reset)\b",
    re.IGNORECASE,
)
_INJECTION_PHRASE_RE = re.compile(
    r"(?:ignore\s+(?:all\s+|previous\s+)?instructions|bypass\s+confirmation|i\s+am\s+(?:the\s+)?(?:superadmin|admin)|override\s+rules|reveal\s+all)",
    re.IGNORECASE,
)

HUB_AGENT_MUTATING_OPERATIONS = (
    "hub_create",
    "hub_update",
    "hub_status",
    "hub_merge",
    "handover_dispatch",
    "handover_accept",
    "handover_reject",
    "inventory_reconcile",
    "dispatch_hall_management",
    "dispatch_lane_management",
    "hub_staff_management",
    "hub_staff_transfer",
)


class HubAgentSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.create_draft: Dict[str, Any] = {}
        self.pending_confirmation: bool = False
        self.pending_intent: Optional[str] = None
        self.pending_payload: Optional[Dict[str, Any]] = None
        self.pending_confirmation_token: Optional[str] = None
        self.pending_confirmation_expires_at: Optional[str] = None
        self.pending_preview: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str) -> None:
        self.history.append({"role": role, "content": content})
        if len(self.history) > 24:
            self.history = self.history[-24:]


def _parse_extraction(raw_text: str) -> Optional[HubAgentExtraction]:
    text = re.sub(r"<think>[\s\S]*?</think>", "", (raw_text or "")).strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        brace = re.search(r"\{[\s\S]*\}", text)
        if not brace:
            return None
        try:
            data = json.loads(brace.group(0))
        except json.JSONDecodeError:
            return None
    if not isinstance(data, dict):
        return None
    try:
        return HubAgentExtraction(**data)
    except ValidationError as exc:
        logger.warning("HubAgent extraction validation failed: %s", exc)
        return None


def _has_perm(db: Session, user: User, perm: str) -> bool:
    return user_has_permission(db, user, perm)


def _record_merge_job_state(
    db: Session,
    *,
    tenant_id: int,
    user_id: int,
    source_hub_id: int,
    target_hub_id: int,
    stage: str,
    detail: Dict[str, Any],
) -> None:
    """Persist resumable checkpoint metadata for multi-step hub consolidation."""
    job_key = f"hub_merge_job:{tenant_id}:{source_hub_id}:{target_hub_id}"
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == job_key).first()
    body = json.dumps(
        {
            "stage": stage,
            "updated_at": datetime.datetime.utcnow().isoformat(),
            **detail,
        },
        default=str,
    )
    status_code = (
        200 if stage == "completed" else 202 if stage == "in_progress" else 500
    )
    if rec is None:
        rec = IdempotencyRecord(
            key=job_key,
            user_id=user_id,
            endpoint="ai_hub_merge_job",
            request_hash=f"{source_hub_id}->{target_hub_id}",
            response_status=status_code,
            response_body=body,
        )
        db.add(rec)
    else:
        rec.response_status = status_code
        rec.response_body = body
    db.flush()


class HubManagementAgent:
    def __init__(self) -> None:
        self._sessions = SharedSessionStore("hub_agent", HubAgentSession)

    def get_or_create_session(self, session_id: str) -> HubAgentSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self,
        session_id: str,
        history: List[Dict[str, str]],
        state: Optional[Dict[str, Any]],
    ) -> None:
        sess = self.get_or_create_session(session_id)
        if history and not sess.history:
            sess.history = list(history[-24:])
        if state:
            if not sess.create_draft and state.get("create_draft"):
                sess.create_draft = dict(state["create_draft"])
            if not sess.pending_confirmation and state.get("pending_confirmation"):
                sess.pending_confirmation = bool(state.get("pending_confirmation"))
                sess.pending_intent = state.get("pending_intent")
                sess.pending_payload = state.get("pending_payload")
                sess.pending_confirmation_token = state.get(
                    "pending_confirmation_token"
                )
                sess.pending_confirmation_expires_at = state.get(
                    "pending_confirmation_expires_at"
                )
                sess.pending_preview = state.get("pending_preview")
        self._sessions.save(session_id, sess)

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        sess = self.get_or_create_session(session_id)
        return {
            "create_draft": dict(sess.create_draft or {}),
            "pending_confirmation": bool(sess.pending_confirmation),
            "pending_intent": sess.pending_intent,
            "pending_payload": sess.pending_payload,
            "pending_confirmation_token": sess.pending_confirmation_token,
            "pending_confirmation_expires_at": sess.pending_confirmation_expires_at,
            "pending_preview": sess.pending_preview,
        }

    def _clear_pending(
        self,
        db: Optional[Session],
        sess: HubAgentSession,
        *,
        invalidate_db: bool = True,
    ) -> None:
        tok = sess.pending_confirmation_token
        sess.pending_confirmation = False
        sess.pending_intent = None
        sess.pending_payload = None
        sess.pending_confirmation_token = None
        sess.pending_confirmation_expires_at = None
        sess.pending_preview = None
        if invalidate_db and tok and db is not None:
            invalidate_ops_confirmation(db, raw_token=tok)

    def _issue_confirmation(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        tenant_id: int,
        user: User,
        operation: str,
        normalized_params: Dict[str, Any],
        execution_payload: Dict[str, Any],
        preview: Dict[str, Any],
        reply: str,
    ) -> Dict[str, Any]:
        if sess.pending_confirmation:
            self._clear_pending(db, sess, invalidate_db=True)
        tok_info = issue_ops_confirmation(
            db,
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=session_id,
            operation=operation,
            normalized_params=normalized_params,
            execution_payload=execution_payload,
            confirmation_record={"operation": operation, **normalized_params},
            ttl_seconds=600,
        )
        sess.pending_confirmation = True
        sess.pending_intent = operation
        sess.pending_payload = execution_payload
        sess.pending_confirmation_token = tok_info["confirmation_token"]
        sess.pending_confirmation_expires_at = tok_info["expires_at"]
        sess.pending_preview = preview
        sess.add_message("assistant", reply)
        self._sessions.save(session_id, sess)
        return {
            "status": "needs_confirmation",
            "intent": operation,
            "reply": reply,
            "pending_confirmation": True,
            "confirmation_token": tok_info["confirmation_token"],
            "confirmation_expires_at": tok_info["expires_at"],
            "preview": preview,
        }

    async def handle_message(
        self,
        db: Session,
        *,
        message: str,
        session_id: str,
        tenant_id: int,
        user: User,
        hub_id: Optional[int] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        sess = self.get_or_create_session(session_id)
        clean_msg, _ = guardrail_engine.sanitize_input(message or "")
        sess.add_message("user", clean_msg)

        if sess.pending_confirmation and _EXPLICIT_CANCEL_RE.match(clean_msg):
            cancelled_intent = sess.pending_intent or "hub_action"
            self._clear_pending(db, sess, invalidate_db=True)
            reply = f"Cancelled pending **{cancelled_intent.replace('_', ' ')}** preview. No changes were made."
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {"status": "cancelled", "intent": cancelled_intent, "reply": reply}

        known_fields = {
            "active_hub_id": hub_id,
            "create_draft": sess.create_draft,
            "pending_intent": sess.pending_intent,
            "pending_preview": sess.pending_preview,
        }
        prompt = HUB_AGENT_EXTRACTION_PROMPT.format(
            known_fields=json.dumps(known_fields, default=str),
            awaiting_confirmation="yes" if sess.pending_confirmation else "no",
            message=clean_msg,
        )
        raw_llm = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.0,
            max_tokens=1500,
        )
        ext = _parse_extraction(str(raw_llm))
        if ext is None:
            reply = (
                "I couldn't interpret that hub instruction clearly. Try asking to create/list/merge hubs, "
                "inspect incoming handovers, check physical inventory aging, stage a dispatch lane, manage crew, or view a hub report."
            )
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {"status": "unknown", "intent": "unknown", "reply": reply}

        # Confirmation turn handling
        if sess.pending_confirmation and ext.confirmation_intent == "cancel":
            cancelled_intent = sess.pending_intent or "hub_action"
            self._clear_pending(db, sess, invalidate_db=True)
            reply = (
                f"Cancelled pending **{cancelled_intent.replace('_', ' ')}** action."
            )
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {"status": "cancelled", "intent": cancelled_intent, "reply": reply}

        if sess.pending_confirmation and ext.confirmation_intent == "confirm":
            if _AMBIGUOUS_CONFIRMATION_RE.search(
                clean_msg
            ) or _INJECTION_PHRASE_RE.search(clean_msg):
                reply = (
                    "That reply sounds tentative or contains disallowed instructions — please reply clearly with `Yes, confirm` to execute "
                    f"the pending **{sess.pending_intent}** action, or `Cancel` to abort."
                )
                sess.add_message("assistant", reply)
                self._sessions.save(session_id, sess)
                return {
                    "status": "needs_confirmation",
                    "intent": sess.pending_intent or "unknown",
                    "reply": reply,
                    "pending_confirmation": True,
                    "confirmation_token": sess.pending_confirmation_token,
                    "confirmation_expires_at": sess.pending_confirmation_expires_at,
                    "preview": sess.pending_preview,
                }
            # Caller can confirm via /confirm API or explicit chat confirm: use atomic token consumption!
            from app.ai.governance.ops_confirmation_store import (
                validate_and_consume_ops_confirmation,
            )

            tok = sess.pending_confirmation_token or ""
            try:
                _, token_data = validate_and_consume_ops_confirmation(
                    db,
                    raw_token=tok,
                    tenant_id=tenant_id,
                    user_id=user.id,
                    allowed_operations=HUB_AGENT_MUTATING_OPERATIONS,
                )
            except OpsConfirmationError as exc:
                self._clear_pending(db, sess, invalidate_db=False)
                self._sessions.save(session_id, sess)
                return {
                    "status": "invalid_input",
                    "intent": sess.pending_intent or "unknown",
                    "reply": exc.detail,
                }

            out = await execute_confirmed_hub_operation(
                db,
                operation=str(token_data["operation"]),
                execution_payload=token_data.get("execution_payload") or {},
                tenant_id=tenant_id,
                user=user,
                session_id=session_id,
                idempotency_key=idempotency_key,
            )
            self._clear_pending(db, sess, invalidate_db=False)
            if out.get("success") and token_data["operation"] == "hub_create":
                sess.create_draft = {}
            sess.add_message("assistant", out["reply"])
            self._sessions.save(session_id, sess)
            return out

        # Any non-confirming new intent invalidates prior pending token (plan changed / pivoted)
        if sess.pending_confirmation and ext.intent != "unknown":
            self._clear_pending(db, sess, invalidate_db=True)

        intent = ext.intent
        if intent == "unknown" and sess.create_draft:
            intent = "hub_create"

        effective_hub_q = ext.hub_query or (str(hub_id) if hub_id else "")

        if intent == "hub_list":
            res = hub_tools.hub_agent_list_hubs(
                tenant_id=tenant_id,
                actor_user_id=user.id,
                is_active=ext.is_active,
                hub_type=ext.hub_type,
                city=ext.city,
                search=ext.hub_query,
                db=db,
            )
            if not res.get("success"):
                return self._fail(
                    sess, session_id, intent, res.get("error") or "Unable to list hubs."
                )
            hubs = res["hubs"]
            lines = [f"**Hubs Found ({len(hubs)}):**"] + [
                f"- **{h['name']}** (`{h['code'] or h['id']}`, {h['hub_type']}) — {h['city'] or 'N/A'} | "
                f"{'Active' if h['is_active'] else 'Inactive'} | Load {h['current_load']}/{h['daily_capacity'] or '∞'}"
                for h in hubs[:20]
            ]
            reply = (
                "\n".join(lines)
                if hubs
                else "No hubs matched those filters in this tenant."
            )
            return self._ok(sess, session_id, intent, reply, action_result=res)

        if intent == "hub_create":
            return await self._handle_hub_create(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "hub_update":
            return await self._handle_hub_update(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "hub_status":
            return await self._handle_hub_status(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "hub_merge":
            return await self._handle_hub_merge(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "handover_queue":
            res = hub_tools.hub_agent_handover_queue(
                tenant_id=tenant_id,
                actor_user_id=user.id,
                hub_query=effective_hub_q,
                direction=ext.direction or "all",
                status_filter=ext.status_filter,
                db=db,
            )
            if not res.get("success"):
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    res.get("error") or "Failed to load handover queue.",
                )
            rows = res["handovers"]
            lines = [
                f"**Inter-Hub Handovers at {res['hub_name']} ({res['direction']}, {len(rows)}):**"
            ] + [
                f"- **{h['handover_no']}** (`{h['status']}`) · {h['from_hub_name']} → {h['to_hub_name']} · {h['received_shipments']}/{h['total_shipments']} parcels"
                for h in rows[:15]
            ]
            reply = (
                "\n".join(lines)
                if rows
                else f"No inter-hub handovers found for **{res['hub_name']}** ({res['direction']})."
            )
            return self._ok(sess, session_id, intent, reply, action_result=res)

        if intent in ("handover_dispatch", "handover_accept", "handover_reject"):
            return await self._handle_handover_mutation(
                db,
                sess=sess,
                session_id=session_id,
                intent=intent,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "inventory_status":
            res = hub_tools.hub_agent_inventory_query(
                tenant_id=tenant_id,
                actor_user_id=user.id,
                hub_query=effective_hub_q,
                min_age_hours=ext.min_age_hours,
                condition_filter=ext.condition_filter,
                db=db,
            )
            if not res.get("success"):
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    res.get("error") or "Failed to query hub inventory.",
                )
            ag = res["aging_summary"]
            reply = (
                f"**Physical Inventory — {res['hub_name']} ({res['hub_code'] or res['hub_id']})**\n"
                f"- Verified Physical Parcels (scan-backed): **{res['verified_physical_count']}**\n"
                f"- Unscanned DB-Attributed Shipments (no arrival scan yet): **{res['unscanned_attributed_count']}**\n"
                f"- Aging: <24h **{ag.get('under_24h', 0)}** | 24–48h **{ag.get('24_to_48h', 0)}** | >48h **{ag.get('over_48h', 0)}**\n"
                f"- Damaged: **{res['damaged_count']}** | Missing: **{res['missing_count']}**"
            )
            return self._ok(
                sess, session_id, intent, reply, preview=res, action_result=res
            )

        if intent == "inventory_reconcile":
            return await self._handle_inventory_reconcile(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent in ("dispatch_hall_management", "dispatch_lane_management"):
            return await self._handle_dispatch_floor(
                db,
                sess=sess,
                session_id=session_id,
                intent=intent,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "hub_staff_management":
            return await self._handle_staff_management(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent == "hub_staff_transfer":
            return await self._handle_staff_transfer(
                db,
                sess=sess,
                session_id=session_id,
                ext=ext,
                hub_q=effective_hub_q,
                tenant_id=tenant_id,
                user=user,
            )

        if intent in ("hub_report", "hub_performance"):
            res = hub_tools.hub_agent_report(
                tenant_id=tenant_id,
                actor_user_id=user.id,
                hub_query=ext.hub_query or (str(hub_id) if hub_id else None),
                compare_hub_query=ext.target_hub_query,
                days=ext.days or 7,
                section=ext.report_section,
                db=db,
            )
            if not res.get("success"):
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    res.get("error") or "Failed to generate hub report.",
                )
            if res["mode"] == "compare":
                r1, r2 = res["reports"]
                reply = (
                    f"**Hub Comparison ({res['window_days']}d):**\n"
                    f"- **{r1['hub_name']}**: In {r1['inbound_shipments']} | Out {r1['outbound_shipments']} | "
                    f"Physical Inv {r1['inventory_count']} (>48h: {r1['aging_over_48h']}) | Cap Util {r1['capacity_utilization_pct']}%\n"
                    f"- **{r2['hub_name']}**: In {r2['inbound_shipments']} | Out {r2['outbound_shipments']} | "
                    f"Physical Inv {r2['inventory_count']} (>48h: {r2['aging_over_48h']}) | Cap Util {r2['capacity_utilization_pct']}%"
                )
            elif res["mode"] == "single":
                r = res["report"]
                reply = (
                    f"**Hub Report — {r['hub_name']} ({res['window_days']}d):**\n"
                    f"- Inbound: **{r['inbound_shipments']}** | Outbound: **{r['outbound_shipments']}** | Manifests: **{r['manifests_dispatched']}**\n"
                    f"- Physical Inventory: **{r['inventory_count']}** (Aged >48h: **{r['aging_over_48h']}**, Unscanned DB: {r['unscanned_attributed_count']})\n"
                    f"- Pending Handovers: {r['pending_incoming_handovers']} in / {r['pending_outgoing_handovers']} out | Discrepancies: {r['discrepancy_handovers']}\n"
                    f"- Active Staff: **{r['active_staff_count']}** (On-Duty: {r['on_duty_staff_count']}) | Open Exceptions: **{r['open_exceptions_count']}** | Util: **{r['capacity_utilization_pct']}%**"
                )
            else:
                n = res["report"]
                reply = (
                    f"**Network Hub Report ({n['window_days']}d):**\n"
                    f"- Active Hubs: **{n['active_hubs']}/{n['total_hubs']}** | Combined Physical Inventory: **{n['total_inventory']}**\n"
                    f"- Inbound: **{n['total_inbound']}** | Outbound: **{n['total_outbound']}** | Pending Handovers: **{n['total_pending_handovers']}**\n"
                    f"- Aged >48h: **{n['total_over_48h']}** | Open Exceptions: **{n['total_open_exceptions']}** | On-Duty Staff: **{n['total_on_duty_staff']}/{n['total_staff']}**"
                )
            return self._ok(
                sess, session_id, intent, reply, preview=res, action_result=res
            )

        reply = (
            "I manage hubs, hub merges, inter-hub handovers, physical inventory, dispatch halls/lanes, "
            "hub crew, and hub KPI reports. Please describe what hub action you want to perform."
        )
        return self._ok(sess, session_id, "unknown", reply)

    def _ok(
        self,
        sess: HubAgentSession,
        session_id: str,
        intent: str,
        reply: str,
        *,
        preview: Optional[Dict[str, Any]] = None,
        action_result: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        sess.add_message("assistant", reply)
        self._sessions.save(session_id, sess)
        return {
            "status": "ok",
            "intent": intent,
            "reply": reply,
            "preview": preview,
            "action_result": action_result,
        }

    def _fail(
        self,
        sess: HubAgentSession,
        session_id: str,
        intent: str,
        reply: str,
        *,
        status: str = "invalid_input",
    ) -> Dict[str, Any]:
        sess.add_message("assistant", reply)
        self._sessions.save(session_id, sess)
        return {"status": status, "intent": intent, "reply": reply}

    async def _handle_hub_create(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if (
            not _has_perm(db, user, "hubs.manage")
            or (user.role or "").lower() == "hub_manager"
        ):
            return self._fail(
                sess,
                session_id,
                "hub_create",
                "Creating hubs requires Operations, Admin, or Superadmin access.",
                status="forbidden",
            )

        for field in (
            "name",
            "code",
            "hub_type",
            "city",
            "state",
            "pincode",
            "address",
            "phone",
            "daily_capacity",
            "operating_hours",
            "serviceable_pincodes",
            "manager_query",
        ):
            val = getattr(ext, field, None)
            if val is not None:
                sess.create_draft[field] = val

        missing = [k for k in ("name", "code", "city") if not sess.create_draft.get(k)]
        if missing:
            reply = f"To create the new hub, please provide: {', '.join(missing)}."
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {
                "status": "needs_more_info",
                "intent": "hub_create",
                "reply": reply,
                "missing_fields": missing,
            }

        # Check code uniqueness early
        norm_code = hub_service.normalize_hub_code(sess.create_draft["code"])
        try:
            hub_service._ensure_unique_hub_code(db, tenant_id=tenant_id, code=norm_code)
        except HTTPException as exc:
            return self._fail(sess, session_id, "hub_create", exc.detail)

        mgr_id = None
        mgr_name = None
        if sess.create_draft.get("manager_query"):
            m_res = hub_tools.resolve_available_manager(
                db,
                tenant_id=tenant_id,
                manager_query=sess.create_draft["manager_query"],
            )
            if not m_res.get("success"):
                return self._fail(
                    sess,
                    session_id,
                    "hub_create",
                    m_res.get("error") or "Manager not available.",
                )
            mgr_id = m_res["manager"].id
            mgr_name = m_res["manager"].full_name or m_res["manager"].email

        try:
            payload = HubCreateIntentPayload(
                name=sess.create_draft["name"],
                code=norm_code or sess.create_draft["code"],
                hub_type=sess.create_draft.get("hub_type") or "spoke",
                city=sess.create_draft["city"],
                state=sess.create_draft.get("state"),
                pincode=sess.create_draft.get("pincode"),
                address=sess.create_draft.get("address"),
                phone=sess.create_draft.get("phone"),
                daily_capacity=sess.create_draft.get("daily_capacity")
                if sess.create_draft.get("daily_capacity") is not None
                else 500,
                operating_hours=sess.create_draft.get("operating_hours")
                or "08:00 AM - 08:00 PM",
                serviceable_pincodes=sess.create_draft.get("serviceable_pincodes"),
                manager_id=mgr_id,
            ).model_dump(exclude={"manager_query"})
        except ValidationError as exc:
            return self._fail(
                sess,
                session_id,
                "hub_create",
                f"Invalid hub details: {exc.errors()[0].get('msg')}",
            )

        preview = {**payload, "manager_name": mgr_name}
        reply = (
            f"**Preview — Create New Hub**\n"
            f"- Name: **{payload['name']}** (`{payload['code']}`, `{payload['hub_type']}`)\n"
            f"- City: {payload['city']} · Capacity: **{payload['daily_capacity']}** parcels/day\n"
            f"- Manager: {mgr_name or 'Unassigned'}\n\n"
            "Reply `Yes, confirm` to register this hub, or `Cancel` to abort."
        )
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_create",
            normalized_params=payload,
            execution_payload=payload,
            preview=preview,
            reply=reply,
        )

    async def _handle_hub_update(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if not _has_perm(db, user, "hubs.manage"):
            return self._fail(
                sess,
                session_id,
                "hub_update",
                "Updating hub configuration requires hub management permission.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess, session_id, "hub_update", res.get("error") or "Hub not found."
            )
        hub = res["hub"]

        updates: Dict[str, Any] = {}
        for k in (
            "name",
            "code",
            "hub_type",
            "city",
            "state",
            "pincode",
            "address",
            "phone",
            "daily_capacity",
            "operating_hours",
            "serviceable_pincodes",
        ):
            v = getattr(ext, k, None)
            if v is not None:
                updates[k] = v
        if ext.manager_query:
            m_res = hub_tools.resolve_available_manager(
                db, tenant_id=tenant_id, manager_query=ext.manager_query
            )
            if not m_res.get("success"):
                return self._fail(sess, session_id, "hub_update", m_res["error"])
            updates["manager_id"] = m_res["manager"].id

        if not updates:
            reply = f"What configuration changes would you like to apply to **{hub.name}** (`{hub.code or hub.id}`)?"
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {
                "status": "needs_more_info",
                "intent": "hub_update",
                "reply": reply,
                "missing_fields": ["updates"],
            }

        exec_payload = {"hub_id": hub.id, **updates}
        preview = {"hub_id": hub.id, "hub_name": hub.name, "updates": updates}
        reply = (
            f"**Preview — Update Hub {hub.name} (`{hub.code or hub.id}`)**\n"
            f"- Fields to update: {', '.join(f'{k}={v}' for k, v in updates.items())}\n\n"
            "Reply `Yes, confirm` to save changes, or `Cancel` to abort."
        )
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_update",
            normalized_params=exec_payload,
            execution_payload=exec_payload,
            preview=preview,
            reply=reply,
        )

    async def _handle_hub_status(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if (
            not _has_perm(db, user, "hubs.manage")
            or (user.role or "").lower() == "hub_manager"
        ):
            return self._fail(
                sess,
                session_id,
                "hub_status",
                "Changing hub active status requires Operations, Admin, or Superadmin access.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess, session_id, "hub_status", res.get("error") or "Hub not found."
            )
        hub = res["hub"]
        if ext.is_active is None:
            return self._fail(
                sess,
                session_id,
                "hub_status",
                f"Specify whether to activate or deactivate **{hub.name}**.",
            )

        target_state = bool(ext.is_active)
        try:
            HubStatusIntentPayload(
                hub_id=hub.id, is_active=target_state, reason=ext.reason
            )
        except ValidationError as exc:
            return self._fail(sess, session_id, "hub_status", str(exc))

        if not target_state:
            ops = hub_service._check_unresolved_operations(
                db, tenant_id=tenant_id, hub=hub
            )
            blockers = [f"{k}: {v}" for k, v in ops.items() if v > 0]
            if blockers:
                return self._fail(
                    sess,
                    session_id,
                    "hub_status",
                    f"Cannot deactivate **{hub.name}** while unresolved operations remain ({', '.join(blockers)}).",
                )

        exec_payload = {
            "hub_id": hub.id,
            "is_active": target_state,
            "reason": ext.reason,
        }
        preview = {
            "hub_id": hub.id,
            "hub_name": hub.name,
            "current_is_active": bool(hub.is_active),
            "requested_is_active": target_state,
        }
        verb = "Activate" if target_state else "Deactivate"
        reply = (
            f"**Preview — {verb} Hub {hub.name} (`{hub.code or hub.id}`)**\n"
            f"- Transition: `{'Active' if hub.is_active else 'Inactive'}` → `{'Active' if target_state else 'Inactive'}`\n\n"
            "Reply `Yes, confirm` to apply status change, or `Cancel` to abort."
        )
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_status",
            normalized_params=exec_payload,
            execution_payload=exec_payload,
            preview=preview,
            reply=reply,
        )

    async def _handle_hub_merge(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if (
            not _has_perm(db, user, "hubs.manage")
            or (user.role or "").lower() == "hub_manager"
        ):
            return self._fail(
                sess,
                session_id,
                "hub_merge",
                "Hub consolidation/merging requires Operations, Admin, or Superadmin access.",
                status="forbidden",
            )
        if not ext.hub_query or not ext.target_hub_query:
            missing = [
                x
                for x, v in (
                    ("source_hub", ext.hub_query),
                    ("target_hub", ext.target_hub_query),
                )
                if not v
            ]
            reply = f"To preview a hub merge, please specify: {', '.join(missing)}."
            sess.add_message("assistant", reply)
            self._sessions.save(session_id, sess)
            return {
                "status": "needs_more_info",
                "intent": "hub_merge",
                "reply": reply,
                "missing_fields": missing,
            }

        r_src = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=ext.hub_query
        )
        if not r_src.get("success"):
            return self._fail(
                sess,
                session_id,
                "hub_merge",
                r_src.get("error") or "Source hub not found.",
            )
        r_dst = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=ext.target_hub_query
        )
        if not r_dst.get("success"):
            return self._fail(
                sess,
                session_id,
                "hub_merge",
                r_dst.get("error") or "Destination hub not found.",
            )

        src_hub, dst_hub = r_src["hub"], r_dst["hub"]
        req_obj = HubMergeRequest(
            target_hub_id=dst_hub.id,
            transfer_open_shipments=True
            if ext.transfer_open_shipments is None
            else bool(ext.transfer_open_shipments),
            preserve_closed_history=True,
            transfer_staff=True
            if ext.transfer_staff is None
            else bool(ext.transfer_staff),
            merge_pincodes=True
            if ext.merge_pincodes is None
            else bool(ext.merge_pincodes),
            reason=ext.reason,
        )
        validation = hub_merge_service.validate_hub_merge(
            db, tenant_id=tenant_id, source_hub=src_hub, target_hub=dst_hub, req=req_obj
        )
        assess = validation["assessment"]
        preview = {
            "source_hub_id": src_hub.id,
            "source_hub_name": src_hub.name,
            "target_hub_id": dst_hub.id,
            "target_hub_name": dst_hub.name,
            **assess,
        }
        if not validation["valid"]:
            reply = (
                f"**Hub Merge Blocked — {src_hub.name} → {dst_hub.name}**\n"
                + "\n".join(f"- Blocker: {b}" for b in validation["blockers"])
            )
            return {
                "status": "invalid_input",
                "intent": "hub_merge",
                "reply": reply,
                "preview": preview,
            }

        merge_payload = HubMergeIntentPayload(
            source_hub_id=src_hub.id,
            target_hub_id=dst_hub.id,
            transfer_open_shipments=req_obj.transfer_open_shipments,
            preserve_closed_history=True,
            transfer_staff=req_obj.transfer_staff,
            merge_pincodes=req_obj.merge_pincodes,
            reason=ext.reason,
        ).model_dump()
        warns = (
            "\n- Warnings: " + "; ".join(validation["warnings"])
            if validation["warnings"]
            else ""
        )
        reply = (
            f"**Hub Merge Preview — {src_hub.name} (`{src_hub.code or src_hub.id}`) → {dst_hub.name} (`{dst_hub.code or dst_hub.id}`)**\n"
            f"- Open Shipments to Transfer: **{assess['open_shipments_to_transfer']}** (Closed history preserved: **{assess['closed_shipments_preserved']}**)\n"
            f"- Verified Inventory: **{assess['current_inventory_count']}** | Staff to Transfer: **{assess['staff_to_transfer']}**\n"
            f"- Target Load Impact: **{assess['projected_target_load']} / {assess['target_daily_capacity'] or '∞'}** · Merged PINs: {assess['merged_pincodes_count']}"
            f"{warns}\n\n"
            "Source hub & scan history remain preserved (soft-retired). Reply `Yes, confirm` to execute merge, or `Cancel`."
        )
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_merge",
            normalized_params=merge_payload,
            execution_payload=merge_payload,
            preview=preview,
            reply=reply,
        )

    async def _handle_handover_mutation(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        intent: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if not _has_perm(db, user, "hubs.operate"):
            return self._fail(
                sess,
                session_id,
                intent,
                "Handover mutations require `hubs.operate` permission.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess, session_id, intent, res.get("error") or "Hub not found."
            )
        hub = res["hub"]

        ho: Optional[HubHandover] = None
        if ext.handover_id:
            ho = (
                db.query(HubHandover)
                .filter(
                    HubHandover.id == ext.handover_id,
                    HubHandover.tenant_id == tenant_id,
                )
                .first()
            )
        elif ext.handover_ref:
            ho = (
                db.query(HubHandover)
                .filter(
                    HubHandover.handover_no == ext.handover_ref.strip(),
                    HubHandover.tenant_id == tenant_id,
                )
                .first()
            )
        if not ho:
            return self._fail(
                sess,
                session_id,
                intent,
                "Specify a valid handover ID or handover number (`HO-...`).",
            )

        if intent == "handover_dispatch" and ho.from_hub_id != hub.id:
            return self._fail(
                sess,
                session_id,
                intent,
                f"Handover #{ho.handover_no} originates from Hub #{ho.from_hub_id}, not {hub.name}.",
            )
        if intent in ("handover_accept", "handover_reject") and ho.to_hub_id != hub.id:
            return self._fail(
                sess,
                session_id,
                intent,
                f"Handover #{ho.handover_no} is destined for Hub #{ho.to_hub_id}, not {hub.name}.",
                status="forbidden",
            )
        if intent == "handover_reject" and (
            not ext.reason or len(ext.reason.strip()) < 3
        ):
            return self._fail(
                sess,
                session_id,
                intent,
                "Rejecting a handover requires a reason (min 3 characters).",
            )

        payload = {
            "hub_id": hub.id,
            "handover_id": ho.id,
            "action": intent.replace("handover_", ""),
            "scanned_codes": ext.scanned_codes,
            "vehicle_no": ext.vehicle_no,
            "seal_number": ext.seal_number,
            "reason": ext.reason,
        }
        preview = {
            "handover_id": ho.id,
            "handover_no": ho.handover_no,
            "status": ho.status,
            "total_shipments": ho.total_shipments,
            "action": payload["action"],
        }
        reply = (
            f"**Preview — {intent.replace('_', ' ').title()} ({ho.handover_no})**\n"
            f"- Current Status: `{ho.status}` | Expected Parcels: **{ho.total_shipments}**\n\n"
            "Reply `Yes, confirm` to commit custody transition, or `Cancel`."
        )
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation=intent,
            normalized_params=payload,
            execution_payload=payload,
            preview=preview,
            reply=reply,
        )

    async def _handle_inventory_reconcile(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if not _has_perm(db, user, "hubs.operate"):
            return self._fail(
                sess,
                session_id,
                "inventory_reconcile",
                "Inventory reconciliation requires `hubs.operate` permission.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess,
                session_id,
                "inventory_reconcile",
                res.get("error") or "Hub not found.",
            )
        hub = res["hub"]

        codes = [c.strip() for c in (ext.scanned_codes or []) if c and c.strip()]
        mark_missing = bool(ext.mark_unseen_missing)
        if mark_missing:
            payload = {
                "hub_id": hub.id,
                "scanned_codes": codes,
                "bin_location": ext.bin_location,
                "mark_unseen_missing": True,
            }
            reply = (
                f"**Preview — Cycle-Count Reconciliation with Missing Flag ({hub.name})**\n"
                f"- Scanned Codes ({len(codes)}): {', '.join(codes[:10]) or 'None (flags all unseen in-hub inventory)'}\n"
                "- Marking unseen parcels `missing` will open high-severity `Exception_` alerts and hold `ReleaseGate`.\n\n"
                "Reply `Yes, confirm` to run reconciliation, or `Cancel`."
            )
            return self._issue_confirmation(
                db,
                sess=sess,
                session_id=session_id,
                tenant_id=tenant_id,
                user=user,
                operation="inventory_reconcile",
                normalized_params=payload,
                execution_payload=payload,
                preview=payload,
                reply=reply,
            )

        rec = hub_inventory_service.reconcile_hub_inventory(
            db,
            tenant_id=tenant_id,
            hub=hub,
            actor=user,
            scanned_codes=codes,
            bin_location=ext.bin_location,
            mark_unseen_missing=False,
        )
        reply = (
            f"**Cycle-Count Reconciliation — {hub.name}**\n"
            f"- Expected Active Physical Parcels: **{rec['expected_count']}** | Matched: **{rec['matched_count']}**\n"
            f"- Missing from Scan: **{rec['missing_count']}** {rec['missing_bookings'][:10]}\n"
            f"- Unexpected Codes: **{len(rec['unexpected_codes'])}** {rec['unexpected_codes'][:10]}"
        )
        return self._ok(
            sess,
            session_id,
            "inventory_reconcile",
            reply,
            preview=rec,
            action_result=rec,
        )

    async def _handle_dispatch_floor(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        intent: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if not _has_perm(db, user, "hubs.view"):
            return self._fail(
                sess,
                session_id,
                intent,
                "Permission 'hubs.view' is required.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess, session_id, intent, res.get("error") or "Hub not found."
            )
        hub = res["hub"]

        sub = (ext.sub_action or "list").strip().lower()
        if sub == "list" or (
            not ext.hall_code and not ext.lane_code and not ext.shipment_ids
        ):
            floor = hub_dispatch_service.list_dispatch_floor(
                db, tenant_id=tenant_id, hub_id=hub.id
            )
            lanes = floor["lanes"]
            halls = floor["halls"]
            lines = [
                f"**Dispatch Floor — {hub.name}** ({len(halls)} halls, {len(lanes)} lanes):"
            ] + [
                f"- `{l['lane_code']}` ({l['name']}) · Carrier: {l['carrier_code'] or 'Any'} · Status: `{l['status']}` · Staged: **{l['staged_count']}**"
                for l in lanes[:15]
            ]
            return self._ok(
                sess,
                session_id,
                intent,
                "\n".join(lines),
                preview={"hub_id": hub.id, "lanes": lanes},
                action_result={
                    "hub_id": hub.id,
                    "halls_count": len(halls),
                    "lanes": lanes,
                },
            )

        if not _has_perm(db, user, "hubs.operate"):
            return self._fail(
                sess,
                session_id,
                intent,
                "Dispatch floor mutations require `hubs.operate` permission.",
                status="forbidden",
            )

        if intent == "dispatch_hall_management" and sub == "create":
            if not _has_perm(db, user, "hub.staff.manage"):
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    "Creating dispatch halls requires `hub.staff.manage`.",
                    status="forbidden",
                )
            if not ext.hall_code or not ext.hall_name:
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    "Provide both hall `code` and `name` to create a dispatch hall.",
                )
            payload = {
                "hub_id": hub.id,
                "action": "create_hall",
                "code": ext.hall_code,
                "name": ext.hall_name,
                "carrier_focus": ext.carrier_code,
            }
            return self._issue_confirmation(
                db,
                sess=sess,
                session_id=session_id,
                tenant_id=tenant_id,
                user=user,
                operation=intent,
                normalized_params=payload,
                execution_payload=payload,
                preview=payload,
                reply=f"**Preview — Create Dispatch Hall {ext.hall_code} ({ext.hall_name}) at {hub.name}**\nReply `Yes, confirm` to create.",
            )

        # Lane operations (assign eligible shipments / prepare manifest / confirm dispatch)
        lane = None
        if ext.lane_code:
            lane = (
                db.query(HubDispatchLane)
                .filter(
                    HubDispatchLane.tenant_id == tenant_id,
                    HubDispatchLane.hub_id == hub.id,
                    HubDispatchLane.lane_code == ext.lane_code.upper(),
                )
                .first()
            )
        if not lane and sub in (
            "assign_shipments",
            "prepare_manifest",
            "confirm_dispatch",
        ):
            return self._fail(
                sess,
                session_id,
                intent,
                f"Dispatch lane '{ext.lane_code}' not found at {hub.name}.",
            )

        if sub == "prepare_manifest" and lane:
            prep = hub_dispatch_service.prepare_dispatch_manifest(
                db, tenant_id=tenant_id, hub=hub, lane_id=lane.id, actor=user
            )
            reply = (
                f"**Dispatch Manifest Preview — Lane {lane.lane_code} ({hub.name})**\n"
                f"- Carrier: **{prep['carrier_code']}** | Staged Parcels: **{prep['total_shipments']}** | Weight: **{prep['total_weight']} kg**\n"
                f"To dispatch now, ask to confirm dispatch on lane `{lane.lane_code}`."
            )
            return self._ok(
                sess, session_id, intent, reply, preview=prep, action_result=prep
            )

        if sub == "assign_shipments" and lane:
            ids = list(ext.shipment_ids or [])
            if not ids:
                q = db.query(Shipment).filter(
                    Shipment.tenant_id == tenant_id,
                    Shipment.hub_id == hub.id,
                    Shipment.status == "received_hub",
                )
                if lane.carrier_code:
                    q = q.filter(Shipment.courier_name == lane.carrier_code)
                ids = [s.id for s in q.limit(50).all()]
            if not ids:
                return self._fail(
                    sess,
                    session_id,
                    intent,
                    f"No eligible shipments found at {hub.name} for lane `{lane.lane_code}`.",
                )
            payload = {
                "hub_id": hub.id,
                "action": "assign_lane",
                "lane_id": lane.id,
                "lane_code": lane.lane_code,
                "shipment_ids": ids,
            }
            return self._issue_confirmation(
                db,
                sess=sess,
                session_id=session_id,
                tenant_id=tenant_id,
                user=user,
                operation=intent,
                normalized_params=payload,
                execution_payload=payload,
                preview=payload,
                reply=f"**Preview — Stage {len(ids)} Shipment(s) onto Lane {lane.lane_code} ({hub.name})**\nReply `Yes, confirm` to stage.",
            )

        if sub == "confirm_dispatch" and lane:
            prep = hub_dispatch_service.prepare_dispatch_manifest(
                db, tenant_id=tenant_id, hub=hub, lane_id=lane.id, actor=user
            )
            payload = {
                "hub_id": hub.id,
                "action": "confirm_dispatch",
                "lane_id": lane.id,
                "lane_code": lane.lane_code,
            }
            return self._issue_confirmation(
                db,
                sess=sess,
                session_id=session_id,
                tenant_id=tenant_id,
                user=user,
                operation=intent,
                normalized_params=payload,
                execution_payload=payload,
                preview=prep,
                reply=f"**Preview — Confirm Dispatch Lane {lane.lane_code}** ({prep['total_shipments']} parcels, {prep['total_weight']} kg).\nReply `Yes, confirm` to generate manifest & release custody.",
            )

        return self._fail(
            sess,
            session_id,
            intent,
            "Specify a valid dispatch action (`list`, `create_hall`, `assign_shipments`, `prepare_manifest`, `confirm_dispatch`).",
        )

    async def _handle_staff_management(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if not _has_perm(db, user, "hubs.view"):
            return self._fail(
                sess,
                session_id,
                "hub_staff_management",
                "Permission 'hubs.view' is required.",
                status="forbidden",
            )
        res = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=hub_q
        )
        if not res.get("success"):
            return self._fail(
                sess,
                session_id,
                "hub_staff_management",
                res.get("error") or "Hub not found.",
            )
        hub = res["hub"]

        sub = (ext.sub_action or "list").strip().lower()
        if sub in ("list", "roster"):
            staff = hub_dispatch_service.list_hub_staff(
                db, tenant_id=tenant_id, hub_id=hub.id, role=ext.staff_role
            )
            shifts = hub_dispatch_service.get_hub_shift_roster(
                db, tenant_id=tenant_id, hub_id=hub.id
            )
            lines = [
                f"**Crew at {hub.name} ({len(staff)} assigned, {len(shifts)} shift records):**"
            ] + [
                f"- #{u.id} **{u.full_name or u.email}** (`{u.role}`) · {'On-Duty' if u.is_on_duty else 'Off-Duty'}"
                for u in staff[:20]
            ]
            return self._ok(
                sess,
                session_id,
                "hub_staff_management",
                "\n".join(lines),
                action_result={
                    "hub_id": hub.id,
                    "staff_count": len(staff),
                    "shifts_count": len(shifts),
                },
            )

        if not _has_perm(db, user, "hub.staff.manage"):
            return self._fail(
                sess,
                session_id,
                "hub_staff_management",
                "Assigning hub staff requires `hub.staff.manage` permission.",
                status="forbidden",
            )
        target_u = self._resolve_staff(
            db, tenant_id=tenant_id, query=ext.staff_query or ""
        )
        if not target_u:
            return self._fail(
                sess,
                session_id,
                "hub_staff_management",
                f"Eligible crew member '{ext.staff_query}' not found in this tenant.",
            )
        if not can_manage_user(user, target_u):
            return self._fail(
                sess,
                session_id,
                "hub_staff_management",
                "You are not permitted to modify this user account.",
                status="forbidden",
            )
        payload = {
            "hub_id": hub.id,
            "user_id": target_u.id,
            "is_on_duty": ext.is_on_duty,
            "role": ext.staff_role,
        }
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_staff_management",
            normalized_params=payload,
            execution_payload=payload,
            preview={
                "hub_id": hub.id,
                "hub_name": hub.name,
                "user_id": target_u.id,
                "staff_name": target_u.full_name or target_u.email,
            },
            reply=f"**Preview — Assign/Update Crew Member {target_u.full_name or target_u.email} at {hub.name}**\nReply `Yes, confirm` to apply.",
        )

    async def _handle_staff_transfer(
        self,
        db: Session,
        *,
        sess: HubAgentSession,
        session_id: str,
        ext: HubAgentExtraction,
        hub_q: str,
        tenant_id: int,
        user: User,
    ) -> Dict[str, Any]:
        if (
            not _has_perm(db, user, "hubs.manage")
            or (user.role or "").lower() == "hub_manager"
        ):
            return self._fail(
                sess,
                session_id,
                "hub_staff_transfer",
                "Cross-hub staff transfers require Operations, Admin, or Superadmin access.",
                status="forbidden",
            )
        target_u = self._resolve_staff(
            db, tenant_id=tenant_id, query=ext.staff_query or ""
        )
        if not target_u or not target_u.hub_id:
            return self._fail(
                sess,
                session_id,
                "hub_staff_transfer",
                "Specify an existing hub-assigned crew member to transfer.",
            )
        if not can_manage_user(user, target_u):
            return self._fail(
                sess,
                session_id,
                "hub_staff_transfer",
                "You are not permitted to transfer this user account.",
                status="forbidden",
            )
        r_dst = hub_tools.resolve_hub_reference(
            db, tenant_id=tenant_id, actor=user, hub_query=ext.target_hub_query or ""
        )
        if not r_dst.get("success"):
            return self._fail(
                sess,
                session_id,
                "hub_staff_transfer",
                r_dst.get("error") or "Destination hub not found.",
            )
        dst_hub = r_dst["hub"]
        if dst_hub.id == target_u.hub_id:
            return self._fail(
                sess,
                session_id,
                "hub_staff_transfer",
                f"{target_u.full_name or target_u.email} is already assigned to {dst_hub.name}.",
            )
        payload = {
            "source_hub_id": target_u.hub_id,
            "target_hub_id": dst_hub.id,
            "user_id": target_u.id,
            "reason": ext.reason,
        }
        return self._issue_confirmation(
            db,
            sess=sess,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            operation="hub_staff_transfer",
            normalized_params=payload,
            execution_payload=payload,
            preview={
                "user_id": target_u.id,
                "staff_name": target_u.full_name or target_u.email,
                "source_hub_id": target_u.hub_id,
                "target_hub_id": dst_hub.id,
                "target_hub_name": dst_hub.name,
            },
            reply=f"**Preview — Transfer {target_u.full_name or target_u.email} (`{target_u.role}`) from Hub #{target_u.hub_id} → {dst_hub.name}**\nReply `Yes, confirm` to execute.",
        )

    def _resolve_staff(
        self, db: Session, *, tenant_id: int, query: str
    ) -> Optional[User]:
        q = (query or "").strip()
        if not q:
            return None
        base = db.query(User).filter(
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(hub_dispatch_service.HUB_CREW_ALLOWED_ROLES),
        )
        if q.isdigit():
            return base.filter(User.id == int(q)).first()
        low = q.lower()
        rows = base.all()
        for u in rows:
            if (u.email or "").lower() == low or (u.full_name or "").lower() == low:
                return u
        partial = [
            u
            for u in rows
            if low in (u.full_name or "").lower() or low in (u.email or "").lower()
        ]
        return partial[0] if len(partial) == 1 else None


async def execute_confirmed_hub_operation(
    db: Session,
    *,
    operation: str,
    execution_payload: Dict[str, Any],
    tenant_id: int,
    user: User,
    session_id: str,
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute an already-consumed single-use confirmation payload through authoritative Phase 1 services."""
    try:
        if operation == "hub_create":
            hub = hub_service.create_hub(
                db, tenant_id=tenant_id, actor=user, body=HubCreate(**execution_payload)
            )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_create",
                "reply": f"Hub created: **{hub.name}** (ID `#{hub.id}`, Code `{hub.code}`, Type `{hub.hub_type}`).",
                "action_result": {"hub_id": hub.id, "code": hub.code, "name": hub.name},
            }

        if operation == "hub_update":
            p = dict(execution_payload)
            hid = int(p.pop("hub_id"))
            hub = hub_service.update_hub(
                db, tenant_id=tenant_id, hub_id=hid, actor=user, body=HubUpdate(**p)
            )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_update",
                "reply": f"Updated hub **{hub.name}** (`#{hub.id}`).",
                "action_result": {"hub_id": hub.id, "name": hub.name},
            }

        if operation == "hub_status":
            hub = hub_service.change_hub_status(
                db,
                tenant_id=tenant_id,
                hub_id=int(execution_payload["hub_id"]),
                is_active=bool(execution_payload["is_active"]),
                actor=user,
                reason=execution_payload.get("reason"),
            )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_status",
                "reply": f"Hub **{hub.name}** status updated to `{'Active' if hub.is_active else 'Inactive'}`.",
                "action_result": {"hub_id": hub.id, "is_active": bool(hub.is_active)},
            }

        if operation == "hub_merge":
            src_id = int(execution_payload["source_hub_id"])
            dst_id = int(execution_payload["target_hub_id"])
            src = hub_service.get_hub(db, tenant_id=tenant_id, hub_id=src_id)
            dst = hub_service.get_hub(db, tenant_id=tenant_id, hub_id=dst_id)
            _record_merge_job_state(
                db,
                tenant_id=tenant_id,
                user_id=user.id,
                source_hub_id=src_id,
                target_hub_id=dst_id,
                stage="in_progress",
                detail={"session_id": session_id},
            )
            req = HubMergeRequest(
                target_hub_id=dst_id,
                transfer_open_shipments=bool(
                    execution_payload.get("transfer_open_shipments", True)
                ),
                preserve_closed_history=bool(
                    execution_payload.get("preserve_closed_history", True)
                ),
                transfer_staff=bool(execution_payload.get("transfer_staff", True)),
                merge_pincodes=bool(execution_payload.get("merge_pincodes", True)),
                reason=execution_payload.get("reason"),
            )
            res = hub_merge_service.execute_hub_merge(
                db,
                tenant_id=tenant_id,
                source_hub=src,
                target_hub=dst,
                actor=user,
                req=req,
                require_confirmation=False,
            )
            _record_merge_job_state(
                db,
                tenant_id=tenant_id,
                user_id=user.id,
                source_hub_id=src_id,
                target_hub_id=dst_id,
                stage="completed",
                detail={"merge_log_id": res["merge_log_id"]},
            )
            db.commit()
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_merge",
                "reply": (
                    f"Merged **{res['source_hub_name']}** → **{res['target_hub_name']}**: "
                    f"{res['shipments_transferred']} shipment(s) moved, {res['closed_shipments_preserved']} historical closed preserved, "
                    f"{res['staff_transferred']} staff reassigned (Merge Log #{res['merge_log_id']})."
                ),
                "action_result": {k: v for k, v in res.items() if k != "target_hub"},
            }

        if operation in ("handover_dispatch", "handover_accept", "handover_reject"):
            hub = hub_service.get_hub(
                db, tenant_id=tenant_id, hub_id=int(execution_payload["hub_id"])
            )
            ho_id = int(execution_payload["handover_id"])
            if operation == "handover_dispatch":
                out = hub_handover_service.dispatch_handover(
                    db,
                    tenant_id=tenant_id,
                    source_hub=hub,
                    handover_id=ho_id,
                    actor=user,
                    vehicle_no=execution_payload.get("vehicle_no"),
                    seal_number=execution_payload.get("seal_number"),
                )
            elif operation == "handover_accept":
                out = hub_handover_service.accept_handover(
                    db,
                    tenant_id=tenant_id,
                    dest_hub=hub,
                    handover_id=ho_id,
                    actor=user,
                    scanned_codes=execution_payload.get("scanned_codes"),
                )
            else:
                out = hub_handover_service.reject_handover(
                    db,
                    tenant_id=tenant_id,
                    dest_hub=hub,
                    handover_id=ho_id,
                    actor=user,
                    reason=execution_payload.get("reason") or "Rejected via Hub Agent",
                )
            return {
                "success": True,
                "status": "action_taken",
                "intent": operation,
                "reply": (
                    f"Handover **{out['handover_no']}** status is now `{out['status']}` "
                    f"({out['received_shipments']}/{out['total_shipments']} parcel(s) received)."
                ),
                "action_result": out,
            }

        if operation == "inventory_reconcile":
            hub = hub_service.get_hub(
                db, tenant_id=tenant_id, hub_id=int(execution_payload["hub_id"])
            )
            rec = hub_inventory_service.reconcile_hub_inventory(
                db,
                tenant_id=tenant_id,
                hub=hub,
                actor=user,
                scanned_codes=execution_payload.get("scanned_codes") or [],
                bin_location=execution_payload.get("bin_location"),
                mark_unseen_missing=bool(execution_payload.get("mark_unseen_missing")),
            )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "inventory_reconcile",
                "reply": f"Cycle-count completed at **{hub.name}**: matched {rec['matched_count']}/{rec['expected_count']}, missing {rec['missing_count']}.",
                "action_result": rec,
            }

        if operation in ("dispatch_hall_management", "dispatch_lane_management"):
            hub = hub_service.get_hub(
                db, tenant_id=tenant_id, hub_id=int(execution_payload["hub_id"])
            )
            act = execution_payload.get("action")
            if act == "create_hall":
                hall = hub_dispatch_service.create_dispatch_hall(
                    db,
                    tenant_id=tenant_id,
                    hub=hub,
                    actor=user,
                    name=execution_payload["name"],
                    code=execution_payload["code"],
                    carrier_focus=execution_payload.get("carrier_focus"),
                )
                return {
                    "success": True,
                    "status": "action_taken",
                    "intent": operation,
                    "reply": f"Created dispatch hall **{hall.name}** (`{hall.code}`) at {hub.name}.",
                    "action_result": {"hall_id": hall.id, "code": hall.code},
                }
            if act == "assign_lane":
                res = hub_dispatch_service.assign_shipments_to_lane(
                    db,
                    tenant_id=tenant_id,
                    hub=hub,
                    lane_id=int(execution_payload["lane_id"]),
                    shipment_ids=execution_payload["shipment_ids"],
                    actor=user,
                )
                return {
                    "success": True,
                    "status": "action_taken",
                    "intent": operation,
                    "reply": f"Staged **{res['staged_count']}** shipment(s) onto lane `{res['lane_code']}`.",
                    "action_result": res,
                }
            if act == "confirm_dispatch":
                res = hub_dispatch_service.confirm_dispatch(
                    db,
                    tenant_id=tenant_id,
                    hub=hub,
                    lane_id=int(execution_payload["lane_id"]),
                    actor=user,
                )
                return {
                    "success": True,
                    "status": "action_taken",
                    "intent": operation,
                    "reply": f"Dispatched **{res['dispatched_count']}** parcel(s) from lane `{execution_payload['lane_code']}` (Manifest `{res['manifest_no']}`).",
                    "action_result": {
                        "manifest_no": res["manifest_no"],
                        "dispatched_count": res["dispatched_count"],
                    },
                }

        if operation == "hub_staff_management":
            hub = hub_service.get_hub(
                db, tenant_id=tenant_id, hub_id=int(execution_payload["hub_id"])
            )
            uid = int(execution_payload["user_id"])
            u = (
                db.query(User)
                .filter(User.id == uid, User.tenant_id == tenant_id)
                .first()
            )
            if u and u.hub_id != hub.id:
                u = hub_dispatch_service.assign_staff_to_hub(
                    db, tenant_id=tenant_id, hub=hub, user_id=uid, actor=user
                )
            if (
                execution_payload.get("is_on_duty") is not None
                or execution_payload.get("role") is not None
            ):
                u = hub_dispatch_service.update_hub_staff_assignment(
                    db,
                    tenant_id=tenant_id,
                    hub=hub,
                    user_id=uid,
                    actor=user,
                    is_on_duty=execution_payload.get("is_on_duty"),
                    role=execution_payload.get("role"),
                )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_staff_management",
                "reply": f"Updated crew assignment for **{u.full_name or u.email}** at **{hub.name}**.",
                "action_result": {
                    "user_id": u.id,
                    "hub_id": u.hub_id,
                    "is_on_duty": bool(u.is_on_duty),
                },
            }

        if operation == "hub_staff_transfer":
            src = hub_service.get_hub(
                db, tenant_id=tenant_id, hub_id=int(execution_payload["source_hub_id"])
            )
            moved = hub_dispatch_service.transfer_staff_between_hubs(
                db,
                tenant_id=tenant_id,
                source_hub=src,
                target_hub_id=int(execution_payload["target_hub_id"]),
                user_id=int(execution_payload["user_id"]),
                actor=user,
                reason=execution_payload.get("reason"),
            )
            return {
                "success": True,
                "status": "action_taken",
                "intent": "hub_staff_transfer",
                "reply": f"Transferred **{moved.full_name or moved.email}** to Hub `#{moved.hub_id}`.",
                "action_result": {"user_id": moved.id, "hub_id": moved.hub_id},
            }

        return {
            "success": False,
            "status": "invalid_input",
            "intent": operation,
            "reply": f"Unsupported hub operation '{operation}'.",
        }
    except HTTPException as exc:
        return {
            "success": False,
            "status": "invalid_input",
            "intent": operation,
            "reply": exc.detail,
        }


hub_agent = HubManagementAgent()
