"""Security regression tests for Concierge session isolation (P0-01)."""

from app.models.ai_conversation import AIConversation
from app.services import ai_concierge_service


def test_p0_01_concierge_cross_user_and_anonymous_isolation(client, db, make_user, monkeypatch):
    """P0-01: Reusing another user's concierge session_id must isolate cleanly."""
    user_a = make_user(email="concierge_owner_a@example.com")
    user_b = make_user(email="concierge_attacker_b@example.com")

    observed_calls = []
    real_dispatch = ai_concierge_service.route_and_dispatch

    async def spy_dispatch(*args, **kwargs):
        user_arg = kwargs.get("user") if "user" in kwargs else (args[4] if len(args) > 4 else None)
        known_arg = kwargs.get("known_fields") if "known_fields" in kwargs else (args[6] if len(args) > 6 else {})
        child_arg = kwargs.get("child_sessions") if "child_sessions" in kwargs else (args[5] if len(args) > 5 else {})
        sess_arg = kwargs.get("session_id") if "session_id" in kwargs else (args[2] if len(args) > 2 else None)
        observed_calls.append({
            "caller_id": user_arg.id if user_arg else None,
            "session_id": sess_arg,
            "child_sessions": dict(child_arg or {}),
            "known_fields": dict(known_arg or {}),
        })
        return await real_dispatch(*args, **kwargs)

    monkeypatch.setattr(ai_concierge_service, "route_and_dispatch", spy_dispatch)

    # 1. User A starts a session and builds state/known_fields.
    resp_a1 = client.post(
        "/api/ai/concierge/message",
        json={"message": "What is the shipping rate for 5 kg to Germany?"},
        headers=user_a["headers"],
    )
    assert resp_a1.status_code == 200
    sess_a = resp_a1.json()["session_id"]

    conv_a = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == sess_a, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_a is not None
    assert conv_a.user_id == user_a["user_id"]

    # Seed explicit sensitive known_fields & child_sessions on User A's conversation
    # to guarantee zero leakage across callers even before multi-turn harvesting.
    conv_a.agent_state = {
        "child_sessions": {"pricing": "secret-child-sess-a"},
        "known_fields": {"destination_country": "Germany", "actual_weight": 5.0, "last_reference": "BK-SECRET-99"},
        "last_intent": "pricing",
    }
    db.add(conv_a)
    db.commit()

    # 2. User B attempts to reuse User A's session_id.
    resp_b = client.post(
        "/api/ai/concierge/message",
        json={"message": "Hello, what did I ask earlier?", "session_id": sess_a},
        headers=user_b["headers"],
    )
    assert resp_b.status_code == 200
    sess_b = resp_b.json()["session_id"]
    assert sess_b != sess_a
    assert observed_calls[-1]["caller_id"] == user_b["user_id"]
    assert observed_calls[-1]["known_fields"] == {}
    assert observed_calls[-1]["child_sessions"] == {}

    db.expire_all()
    conv_a_after_b = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == sess_a, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_a_after_b.user_id == user_a["user_id"]
    assert conv_a_after_b.agent_state["known_fields"]["last_reference"] == "BK-SECRET-99"
    assert conv_a_after_b.agent_state["child_sessions"] == {"pricing": "secret-child-sess-a"}

    # 3. Anonymous user attempts to reuse User A's session_id.
    resp_anon = client.post(
        "/api/ai/concierge/message",
        json={"message": "Track my shipment", "session_id": sess_a},
    )
    assert resp_anon.status_code == 200
    sess_anon = resp_anon.json()["session_id"]
    assert sess_anon not in (sess_a, sess_b)
    assert observed_calls[-1]["caller_id"] is None
    assert observed_calls[-1]["known_fields"] == {}
    assert observed_calls[-1]["child_sessions"] == {}

    conv_anon = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == sess_anon, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_anon is not None
    assert conv_anon.user_id is None

    # 4. User A continues seamlessly on original session_id with intact state.
    resp_a2 = client.post(
        "/api/ai/concierge/message",
        json={"message": "Thanks!", "session_id": sess_a},
        headers=user_a["headers"],
    )
    assert resp_a2.status_code == 200
    assert resp_a2.json()["session_id"] == sess_a
    assert observed_calls[-1]["caller_id"] == user_a["user_id"]
    assert observed_calls[-1]["known_fields"]["last_reference"] == "BK-SECRET-99"
    assert observed_calls[-1]["child_sessions"].get("pricing") == "secret-child-sess-a"


def test_p0_01_anonymous_promotion_then_cross_user_isolation(client, db, make_user):
    """P0-01: Anonymous -> logged-in promotion succeeds once; another user cannot hijack it afterward."""
    user_a = make_user(email="promo_owner_a@example.com")
    user_b = make_user(email="promo_attacker_b@example.com")

    # 5. Anonymous session starts with no user_id, then same user logs in with same session_id.
    anon_resp = client.post(
        "/api/ai/concierge/message",
        json={"message": "Hi there"},
    )
    assert anon_resp.status_code == 200
    promoted_sess = anon_resp.json()["session_id"]

    conv_before = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == promoted_sess, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_before is not None
    assert conv_before.user_id is None

    login_resp = client.post(
        "/api/ai/concierge/message",
        json={"message": "Here is my follow-up question", "session_id": promoted_sess},
        headers=user_a["headers"],
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["session_id"] == promoted_sess

    db.expire_all()
    conv_promoted = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == promoted_sess, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_promoted.user_id == user_a["user_id"]

    # 6. User B tries to reuse promoted_sess -> gets a distinct isolated session.
    hijack_resp = client.post(
        "/api/ai/concierge/message",
        json={"message": "Use previous quote", "session_id": promoted_sess},
        headers=user_b["headers"],
    )
    assert hijack_resp.status_code == 200
    assert hijack_resp.json()["session_id"] != promoted_sess

    db.expire_all()
    conv_after = (
        db.query(AIConversation)
        .filter(AIConversation.session_id == promoted_sess, AIConversation.agent_type == "concierge")
        .first()
    )
    assert conv_after.user_id == user_a["user_id"]


def test_p0_04_cvv_redaction_patterns():
    """P0-04: Both label-before-digit and digit-before-label CVV/CVC/Security Code variants are redacted."""
    from app.ai.governance.guardrails import guardrail_engine

    samples = [
        ("Pay with CVV 123", "123"),
        ("My cvv: 456 please process", "456"),
        ("cvv=789", "789"),
        ("cvv is 321", "321"),
        ("CVC 9876", "9876"),
        ("Security code: 654", "654"),
        ("123 CVV", "123"),
        ("456 cvc", "456"),
        ("9876 security code", "9876"),
        ("My CVV2 is 246", "246"),
    ]
    for raw, secret in samples:
        clean, _ = guardrail_engine.sanitize_input(raw)
        assert secret not in clean, f"CVV {secret} leaked in {raw!r} -> {clean!r}"
        assert "[REDACTED_CVV]" in clean, f"Expected [REDACTED_CVV] in {clean!r}"

    # Non-CVV 3-digit numbers in shipping queries must not be over-redacted.
    normal_msg = "Ship 500 kg package to Germany pincode 400001 and what is CVV?"
    normal_clean, _ = guardrail_engine.sanitize_input(normal_msg)
    assert "500" in normal_clean
    assert "400001" in normal_clean


def test_p0_04_cvv_never_persisted_in_concierge_messages_or_state(client, db, make_user):
    """P0-04: Concierge + child agent must persist redacted placeholders, never raw CVV."""
    from app.models.ai_conversation import AIMessage

    user = make_user(email="cvv_test_user@example.com")
    resp = client.post(
        "/api/ai/concierge/message",
        json={"message": "Please charge my card ending 4242, CVV 737 and cvc: 8489"},
        headers=user["headers"],
    )
    assert resp.status_code == 200
    assert "737" not in resp.json()["reply"]
    assert "8489" not in resp.json()["reply"]

    messages = db.query(AIMessage).all()
    for m in messages:
        assert "737" not in (m.content or "")
        assert "8489" not in (m.content or "")

    convs = db.query(AIConversation).all()
    for c in convs:
        assert "737" not in str(c.agent_state or {})
        assert "8489" not in str(c.agent_state or {})

