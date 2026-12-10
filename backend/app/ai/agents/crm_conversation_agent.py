"""CRM Pipeline Agent (conversational) — staff-only pipeline management.

Supports `list_due_followups` (read-only), `create_lead`, and `move_stage`.
Both mutating actions (`create_lead` and `move_stage`) enforce:
- Ambiguity detection & disambiguation (`_resolve_lead_candidates`) — never picks `.first()` on partial matches
- Assignee/role ownership enforcement (`crm_tools.can_actor_modify_lead`)
- Server-bound two-phase confirmation (`app.ai.governance.confirmation`)
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from pydantic import ValidationError
from sqlalchemy import func

from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.ai.llm_client import llm_client
from app.ai.prompts import CRM_EXTRACTION_PROMPT
from app.ai.tools.crm_tools import PIPELINE_STAGES, can_actor_modify_lead
from app.ai.tools.registry import tool_registry
from app.models.crm import CRMLead
from app.models.user import User
from app.schemas.ai import CrmExtraction

logger = logging.getLogger("icms.ai.agents.crm_conversation_agent")


class CrmSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.pending_confirmation: bool = False
        self.pending_intent: Optional[str] = None
        self.pending_confirmation_record: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[CrmExtraction]:
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        brace_match = re.search(r"\{[\s\S]*\}", text)
        if not brace_match:
            return None
        try:
            data = json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            return None
    try:
        return CrmExtraction(**data)
    except ValidationError as e:
        logger.warning("CRM extraction output failed schema validation: %s", e)
        return None


def _resolve_lead_candidates(db, tenant_id: int, reference: str) -> List[CRMLead]:
    """Resolve exact ID, exact full name, or partial-name candidates (never arbitrary .first())."""
    clean = (reference or "").strip()
    if not clean:
        return []
    if clean.isdigit():
        found = db.query(CRMLead).filter(CRMLead.id == int(clean), CRMLead.tenant_id == tenant_id).first()
        return [found] if found else []

    exact = (
        db.query(CRMLead)
        .filter(CRMLead.tenant_id == tenant_id, func.lower(CRMLead.full_name) == clean.lower())
        .all()
    )
    if exact:
        return exact

    return (
        db.query(CRMLead)
        .filter(CRMLead.tenant_id == tenant_id, CRMLead.full_name.ilike(f"%{clean}%"))
        .order_by(CRMLead.id.asc())
        .limit(10)
        .all()
    )


def _disambiguation_reply(reference: str, candidates: List[CRMLead]) -> str:
    lines = [
        f"- ID #{c.id}: {c.full_name} (Stage: {c.pipeline_stage or 'New'}"
        + (f", Company: {c.company_name}" if c.company_name else "")
        + ")"
        for c in candidates
    ]
    return (
        f"Multiple CRM leads match '{reference}'. Please reply with the exact lead ID or full name:\n"
        + "\n".join(lines)
    )


class CrmConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("crm_agent", CrmSession)

    def get_or_create_session(self, session_id: str) -> CrmSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> CrmSession:
        session = CrmSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.pending_intent = state.get("pending_intent")
        session.pending_confirmation_record = state.get("pending_confirmation_record")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {
                "collected": {},
                "pending_confirmation": False,
                "pending_intent": None,
                "pending_confirmation_record": None,
            }
        return {
            "collected": dict(session.collected),
            "pending_confirmation": session.pending_confirmation,
            "pending_intent": session.pending_intent,
            "pending_confirmation_record": session.pending_confirmation_record,
        }

    def _clear_pending(self, session: CrmSession) -> None:
        session.pending_confirmation = False
        session.pending_intent = None
        session.pending_confirmation_record = None

    @sync_agent_session
    async def handle_message(
        self, message: str, session_id: str, tenant_id: int, actor_user_id: int, db,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prior_turns = session.history[:-1][-6:]
        recent_history = (
            "\n".join(f"{t['role']}: {t['content']}" for t in prior_turns)
            if prior_turns
            else "(first message)"
        )
        prompt = CRM_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            recent_history=recent_history,
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=400,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — want to generate a new lead, see due follow-ups, or move a lead to a new stage?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if (
            session.pending_confirmation
            and extraction.intent not in ("unclear", session.pending_intent)
            and extraction.confirmation_intent is None
        ):
            self._clear_pending(session)
            session.collected = {}

        changed = False
        for key in (
            "lead_reference",
            "new_stage",
            "full_name",
            "phone",
            "email",
            "company_name",
            "preferred_destination_countries",
            "notes",
        ):
            val = getattr(extraction, key, None)
            if val is not None and val != "" and session.collected.get(key) != val:
                session.collected[key] = val
                changed = True

        if session.pending_confirmation and changed:
            self._clear_pending(session)

        if session.pending_confirmation and session.pending_intent:
            intent = session.pending_intent
        else:
            intent = extraction.intent
            if intent == "unclear" and session.collected.get("_active_intent") in ("create_lead", "move_stage"):
                intent = session.collected["_active_intent"]
            if intent in ("create_lead", "move_stage"):
                session.collected["_active_intent"] = intent

        if intent == "unclear":
            reply = (
                "I can generate a new CRM lead, show your due follow-ups, or move an existing lead "
                "to a new pipeline stage. What would you like to do?"
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "list_followups":
            result = await tool_registry.execute_tool(
                "list_due_followups", {"tenant_id": tenant_id, "assigned_user_id": actor_user_id},
            )
            data = result.get("result") or {}
            due = data.get("due_count") or 0
            if due == 0:
                reply = "No due or overdue follow-ups right now."
            else:
                lines = [
                    f"- {f['lead_name'] or ('lead #' + str(f['lead_id']))}: {f['title']} ({f['type']}, "
                    f"{f['priority']} priority, overdue {f['overdue_hours']}h)"
                    for f in (data.get("followups") or [])[:10]
                ]
                reply = f"{due} follow-up(s) due now or overdue:\n" + "\n".join(lines)
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "create_lead":
            missing = []
            if not session.collected.get("full_name"):
                missing.append("full_name")
            if not session.collected.get("phone"):
                missing.append("phone")
            if missing:
                reply = extraction.follow_up_question or (
                    f"To create the CRM lead, could you share the contact's {' and '.join(missing).replace('full_name', 'full name')}?"
                )
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            raw_phone = str(session.collected["phone"]).strip()
            digits = re.sub(r"\D", "", raw_phone)
            if len(digits) < 10:
                session.collected.pop("phone", None)
                reply = "That phone number looks incomplete — please share a valid 10-digit mobile number (or E.164 format)."
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["phone"]}

            from app.services.notification_service import normalize_phone_e164
            clean_phone = normalize_phone_e164(raw_phone) or raw_phone

            lookup = await tool_registry.execute_tool(
                "find_crm_lead_by_contact",
                {"tenant_id": tenant_id, "phone": clean_phone, "email": session.collected.get("email")},
            )
            existing = lookup.get("result") or {}
            existing_id = existing.get("lead_id") if existing.get("found") else None

            if existing_id:
                existing_lead = db.query(CRMLead).filter(CRMLead.id == existing_id, CRMLead.tenant_id == tenant_id).first()
                actor = db.query(User).filter(User.id == actor_user_id, User.tenant_id == tenant_id).first()
                if existing_lead and actor:
                    allowed, err = can_actor_modify_lead(actor, existing_lead)
                    if not allowed:
                        session.add_message("assistant", err)
                        return {"status": "invalid_input", "reply": err, "lead_id": None, "missing_fields": []}

            payload = {
                "existing_lead_id": existing_id,
                "full_name": session.collected["full_name"],
                "phone": clean_phone,
                "email": session.collected.get("email"),
                "company_name": session.collected.get("company_name"),
                "preferred_destination_countries": session.collected.get("preferred_destination_countries"),
                "notes": session.collected.get("notes"),
            }

            if session.pending_confirmation and session.pending_intent == "create_lead":
                if extraction.confirmation_intent == "cancel":
                    self._clear_pending(session)
                    session.collected = {}
                    reply = "No problem, cancelled — no CRM lead was created or updated."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "lead_id": None, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    ok, reason = validate_pending_confirmation(
                        session.pending_confirmation_record,
                        user_id=actor_user_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        agent_type="crm_agent",
                        action="create_lead",
                        payload=payload,
                    )
                    if not ok:
                        self._clear_pending(session)
                        reply = reason or "Confirmation verification failed."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "lead_id": None, "missing_fields": []}

                    create_res = await tool_registry.execute_tool(
                        "create_or_update_crm_lead",
                        {
                            "tenant_id": tenant_id,
                            "existing_lead_id": existing_id,
                            "fields": {
                                "full_name": payload["full_name"],
                                "phone": payload["phone"],
                                "email": payload["email"],
                                "company_name": payload["company_name"],
                                "preferred_destination_countries": payload["preferred_destination_countries"],
                                "notes": payload["notes"],
                            },
                            "created_by_user_id": actor_user_id,
                        },
                    )
                    session.pending_confirmation_record = mark_confirmation_consumed(
                        session.pending_confirmation_record
                    )
                    self._clear_pending(session)
                    data = create_res.get("result") or {}
                    if not create_res.get("success") or not data.get("lead_id"):
                        reply = create_res.get("error") or "I couldn't save that lead — please double-check the name and phone."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "lead_id": None, "missing_fields": []}

                    action_word = "Created" if data.get("created") else "Updated existing"
                    reply = (
                        f"{action_word} CRM lead **{data['full_name']}** (ID #{data['lead_id']}, "
                        f"Stage: {data['pipeline_stage']}, Score: {data['lead_score']} — {data['score_category']})."
                    )
                    session.add_message("assistant", reply)
                    session.collected = {}
                    return {
                        "status": "action_taken",
                        "action_type": "create_lead" if data.get("created") else "update_lead",
                        "reply": reply,
                        "lead_id": data["lead_id"],
                        "missing_fields": [],
                    }

                verb = f"Update existing CRM lead #{existing_id}" if existing_id else "Create new CRM lead"
                summary = f"{verb} **{payload['full_name']}** ({payload['phone']}). Proceed?"
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="crm_agent",
                action="create_lead",
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = "create_lead"
            verb = f"Update existing CRM lead #{existing_id}" if existing_id else "Create new CRM lead"
            summary = f"{verb} **{payload['full_name']}** ({payload['phone']}). Proceed?"
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        if intent == "move_stage":
            missing = []
            if not session.collected.get("lead_reference"):
                missing.append("lead_reference")
            if not session.collected.get("new_stage"):
                missing.append("new_stage")
            if missing:
                reply = extraction.follow_up_question or "Which lead, and which pipeline stage should it move to?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            if session.collected["new_stage"] not in PIPELINE_STAGES:
                reply = f"'{session.collected['new_stage']}' is not a valid pipeline stage. Choose one of: {', '.join(PIPELINE_STAGES)}."
                session.collected.pop("new_stage", None)
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            candidates = _resolve_lead_candidates(db, tenant_id, session.collected["lead_reference"])
            if not candidates:
                reply = f"I couldn't find a lead matching '{session.collected['lead_reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            if len(candidates) > 1:
                self._clear_pending(session)
                reply = _disambiguation_reply(session.collected["lead_reference"], candidates)
                session.collected.pop("lead_reference", None)
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["lead_reference"]}

            target_lead = candidates[0]
            actor = db.query(User).filter(User.id == actor_user_id, User.tenant_id == tenant_id).first()
            allowed, err = can_actor_modify_lead(actor, target_lead)
            if not allowed:
                self._clear_pending(session)
                session.add_message("assistant", err)
                return {"status": "invalid_input", "reply": err, "lead_id": None, "missing_fields": []}

            payload = {"lead_id": target_lead.id, "new_stage": session.collected["new_stage"]}

            if session.pending_confirmation and session.pending_intent == "move_stage":
                if extraction.confirmation_intent == "cancel":
                    self._clear_pending(session)
                    session.collected = {}
                    reply = "No problem, cancelled — pipeline stage unchanged."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "lead_id": None, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    ok, reason = validate_pending_confirmation(
                        session.pending_confirmation_record,
                        user_id=actor_user_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        agent_type="crm_agent",
                        action="move_stage",
                        payload=payload,
                    )
                    if not ok:
                        self._clear_pending(session)
                        reply = reason or "Confirmation verification failed."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "lead_id": None, "missing_fields": []}

                    result = await tool_registry.execute_tool(
                        "move_pipeline_stage",
                        {
                            "tenant_id": tenant_id,
                            "lead_id": target_lead.id,
                            "new_stage": payload["new_stage"],
                            "actor_user_id": actor_user_id,
                        },
                    )
                    session.pending_confirmation_record = mark_confirmation_consumed(
                        session.pending_confirmation_record
                    )
                    self._clear_pending(session)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = data.get("error") or "Couldn't move that lead's stage."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "lead_id": None, "missing_fields": []}

                    reply = f"Moved {data['lead_name']} from '{data['previous_stage']}' to '{data['new_stage']}'."
                    session.add_message("assistant", reply)
                    session.collected = {}
                    return {
                        "status": "action_taken",
                        "action_type": "move_stage",
                        "reply": reply,
                        "lead_id": data["lead_id"],
                        "missing_fields": [],
                    }

                summary = (
                    f"Move CRM lead **{target_lead.full_name}** (ID #{target_lead.id}) "
                    f"from '{target_lead.pipeline_stage or 'New'}' to '{payload['new_stage']}'. Proceed?"
                )
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="crm_agent",
                action="move_stage",
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = "move_stage"
            summary = (
                f"Move CRM lead **{target_lead.full_name}** (ID #{target_lead.id}) "
                f"from '{target_lead.pipeline_stage or 'New'}' to '{payload['new_stage']}'. Proceed?"
            )
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


crm_conversation_agent = CrmConversationAgent()
