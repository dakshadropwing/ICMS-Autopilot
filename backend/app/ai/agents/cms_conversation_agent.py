"""CMS/Blog Drafting Agent (conversational) — staff-only content drafting.

Supports `draft_blog_post` and `draft_cms_section` with:
- Pre-sanitization against stored XSS (`app.services.content_sanitizer`)
- Mandatory two-phase server-bound confirmation (`app.ai.governance.confirmation`)
- Always saves as unpublished/inactive draft (`is_published=False` / `is_active=False`)
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.ai.llm_client import llm_client
from app.ai.prompts import CMS_EXTRACTION_PROMPT
from app.ai.tools.cms_tools import CMS_SECTION_TYPES
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.cms import CmsPage
from app.schemas.ai import CmsExtraction
from app.services.content_sanitizer import sanitize_plain_text, sanitize_rich_html

logger = logging.getLogger("icms.ai.agents.cms_conversation_agent")


class CmsSession:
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


def _parse_extraction(raw_text: str) -> Optional[CmsExtraction]:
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
        return CmsExtraction(**data)
    except ValidationError as e:
        logger.warning("CMS extraction output failed schema validation: %s", e)
        return None


class CmsConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("cms_agent", CmsSession)

    def get_or_create_session(self, session_id: str) -> CmsSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> CmsSession:
        session = CmsSession(session_id)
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

    def _clear_pending(self, session: CmsSession) -> None:
        session.pending_confirmation = False
        session.pending_intent = None
        session.pending_confirmation_record = None

    @sync_agent_session
    async def handle_message(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
        actor_user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = CMS_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.2, max_tokens=800,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — want to draft a new blog post, or a new CMS page section?"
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
        for field in ("title", "content_text", "category", "page_slug", "section_type"):
            value = getattr(extraction, field)
            if value is not None and session.collected.get(field) != value:
                session.collected[field] = value
                changed = True

        if session.pending_confirmation and changed:
            self._clear_pending(session)

        if session.pending_confirmation and session.pending_intent:
            intent = session.pending_intent
        else:
            intent = extraction.intent

        if intent == "unclear":
            reply = "Would you like to draft a new blog post, or a new section for an existing CMS page?"
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "draft_blog_post":
            missing = [f for f in ("title", "content_text") if not session.collected.get(f)]
            if missing:
                reply = extraction.follow_up_question or "What's the blog post title, and what should it say?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            clean_title = sanitize_plain_text(session.collected["title"]) or ""
            clean_body = sanitize_rich_html(session.collected["content_text"])
            if not clean_title or not clean_body:
                self._clear_pending(session)
                reply = "The blog title or body had no safe text left after HTML sanitization — please provide valid content."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "post_id": None, "missing_fields": []}

            payload = {
                "title": clean_title,
                "content": clean_body,
                "category": sanitize_plain_text(session.collected.get("category")),
            }

            if session.pending_confirmation and session.pending_intent == "draft_blog_post":
                if extraction.confirmation_intent == "cancel":
                    self._clear_pending(session)
                    session.collected = {}
                    reply = "No problem, cancelled — no blog draft was saved."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "post_id": None, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    ok, reason = validate_pending_confirmation(
                        session.pending_confirmation_record,
                        user_id=actor_user_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        agent_type="cms_agent",
                        action="draft_blog_post",
                        payload=payload,
                    )
                    if not ok:
                        self._clear_pending(session)
                        reply = reason or "Confirmation verification failed."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "post_id": None, "missing_fields": []}

                    result = await tool_registry.execute_tool(
                        "draft_blog_post",
                        {"tenant_id": tenant_id, **payload},
                    )
                    session.pending_confirmation_record = mark_confirmation_consumed(
                        session.pending_confirmation_record
                    )
                    self._clear_pending(session)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = data.get("error") or "Couldn't draft that blog post."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "post_id": None, "missing_fields": []}

                    reply = f"Drafted blog post '{data['title']}' (slug: {data['slug']}). {data['note']}"
                    session.add_message("assistant", reply)
                    session.collected = {}
                    return {"status": "action_taken", "reply": reply, "post_id": data["post_id"], "missing_fields": []}

                summary = (
                    f"Save unpublished blog DRAFT titled '{clean_title}'? "
                    "It will stay hidden (`is_published=False`) until a human reviews and publishes it. Proceed?"
                )
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="cms_agent",
                action="draft_blog_post",
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = "draft_blog_post"
            summary = (
                f"Save unpublished blog DRAFT titled '{clean_title}'? "
                "It will stay hidden (`is_published=False`) until a human reviews and publishes it. Proceed?"
            )
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        if intent == "draft_cms_section":
            missing = [f for f in ("page_slug", "section_type", "content_text") if not session.collected.get(f)]
            if missing:
                reply = extraction.follow_up_question or "Which page, which section type (hero/features/testimonials/cta), and what should it say?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            section_type = session.collected["section_type"]
            page_slug = session.collected["page_slug"]
            if section_type not in CMS_SECTION_TYPES:
                reply = f"'{section_type}' is not a valid CMS section type ({', '.join(CMS_SECTION_TYPES)})."
                session.collected.pop("section_type", None)
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "section_id": None, "missing_fields": []}

            db = SessionLocal()
            try:
                page = db.query(CmsPage.id).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == page_slug).first()
            finally:
                db.close()
            if not page:
                reply = f"No CMS page with slug '{page_slug}' found for this tenant."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "section_id": None, "missing_fields": []}

            safe_title = sanitize_plain_text(session.collected["content_text"]) or ""
            if not safe_title:
                reply = "CMS section text cannot be empty after sanitization."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "section_id": None, "missing_fields": []}

            payload = {
                "page_slug": page_slug,
                "section_type": section_type,
                "content": {"title": safe_title},
            }

            if session.pending_confirmation and session.pending_intent == "draft_cms_section":
                if extraction.confirmation_intent == "cancel":
                    self._clear_pending(session)
                    session.collected = {}
                    reply = "No problem, cancelled — no CMS section draft was saved."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "section_id": None, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    ok, reason = validate_pending_confirmation(
                        session.pending_confirmation_record,
                        user_id=actor_user_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        agent_type="cms_agent",
                        action="draft_cms_section",
                        payload=payload,
                    )
                    if not ok:
                        self._clear_pending(session)
                        reply = reason or "Confirmation verification failed."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "section_id": None, "missing_fields": []}

                    result = await tool_registry.execute_tool(
                        "draft_cms_section",
                        {"tenant_id": tenant_id, **payload},
                    )
                    session.pending_confirmation_record = mark_confirmation_consumed(
                        session.pending_confirmation_record
                    )
                    self._clear_pending(session)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = data.get("error") or "Couldn't draft that CMS section."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "section_id": None, "missing_fields": []}

                    reply = f"Drafted a {data['section_type']} section on '{data['page_slug']}'. {data['note']}"
                    session.add_message("assistant", reply)
                    session.collected = {}
                    return {"status": "action_taken", "reply": reply, "section_id": data["section_id"], "missing_fields": []}

                summary = (
                    f"Save inactive {section_type} CMS section DRAFT on page '{page_slug}'? "
                    "It will stay inactive (`is_active=False`) until a human reviews and activates it. Proceed?"
                )
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="cms_agent",
                action="draft_cms_section",
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = "draft_cms_section"
            summary = (
                f"Save inactive {section_type} CMS section DRAFT on page '{page_slug}'? "
                "It will stay inactive (`is_active=False`) until a human reviews and activates it. Proceed?"
            )
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


cms_conversation_agent = CmsConversationAgent()
