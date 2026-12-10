#!/usr/bin/env python3
"""Staging smoke test runner covering booking, payment, tracking, and 3 AI conversations.

Automatically logs a support ticket via POST /api/support/tickets for every failed check.
Supports running against a live staging URL (via httpx) or in-process (via FastAPI TestClient).
"""
from __future__ import annotations

import argparse
import dataclasses
import os
import sys
import uuid
from typing import Any, Dict, List, Optional


@dataclasses.dataclass
class SmokeCheckResult:
    name: str
    passed: bool
    detail: str
    ticket_number: Optional[str] = None


def _auth_headers(token: Optional[str], tenant_id: Optional[str] = None) -> Dict[str, str]:
    headers: Dict[str, str] = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if tenant_id is not None:
        headers["X-Tenant-ID"] = str(tenant_id)
    return headers


def login_token(client: Any, email: str, password: str, tenant_id: Optional[str] = None) -> str:
    """Authenticate and return bearer access_token."""
    res = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
        headers=_auth_headers(None, tenant_id),
    )
    if res.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {res.status_code} {res.text[:200]}")
    body = res.json()
    if body.get("mfa_required") and body.get("dev_otp"):
        otp_res = client.post(
            "/api/auth/login-otp/complete",
            json={"mfa_token": body["mfa_token"], "otp": body["dev_otp"]},
            headers=_auth_headers(None, tenant_id),
        )
        if otp_res.status_code != 200:
            raise RuntimeError(f"MFA completion failed for {email}: {otp_res.status_code}")
        body = otp_res.json()
    token = body.get("access_token")
    if not token:
        raise RuntimeError(f"Missing access_token in login response for {email}")
    return token


def _log_failure_ticket(
    client: Any,
    check_name: str,
    detail: str,
    headers: Optional[Dict[str, str]] = None,
) -> Optional[str]:
    """Create a support ticket recording a failed smoke check."""
    payload = {
        "name": "Staging Smoke Bot",
        "email": "smoke-monitor@uniex.local",
        "subject": f"[Staging Smoke Failure] {check_name}",
        "message": f"Automated B-5 smoke check '{check_name}' failed:\n\n{detail}",
        "category": "technical",
        "priority": "high",
        "source": "staging_smoke_test",
    }
    try:
        res = client.post("/api/support/tickets", json=payload, headers=headers or {})
        if res.status_code in (200, 201):
            return res.json().get("ticket_number")
    except Exception:
        pass
    return None


def run_smoke_suite(
    client: Any,
    customer_headers: Dict[str, str],
    staff_headers: Dict[str, str],
    tenant_headers: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Run all 6 required checks and log a ticket for every failure."""
    results: List[SmokeCheckResult] = []
    created_shipment_id: Optional[int] = None
    created_booking_number: Optional[str] = None
    base_headers = tenant_headers or {}

    def record(name: str, fn) -> Any:
        try:
            ok, detail, extra = fn()
        except Exception as exc:
            ok, detail, extra = False, f"Exception: {exc}", None
        ticket_no = None
        if not ok:
            ticket_no = _log_failure_ticket(
                client, name, detail, headers=staff_headers or customer_headers or base_headers
            )
        results.append(SmokeCheckResult(name=name, passed=ok, detail=detail, ticket_number=ticket_no))
        return extra

    # 1. Booking
    def check_booking():
        payload = {
            "sender_name": "Arjun Mehta",
            "sender_phone": "+919820012345",
            "sender_address": "14 Nariman Point, Marine Drive",
            "sender_city": "Mumbai",
            "sender_state": "Maharashtra",
            "sender_pincode": "400021",
            "sender_address_pending": True,
            "receiver_name": "Sarah Jenkins",
            "receiver_phone": "+14155550199",
            "receiver_address": "742 Evergreen Terrace, Suite 4",
            "receiver_city": "San Francisco",
            "receiver_state": "CA",
            "receiver_pincode": "94107",
            "receiver_country": "United States",
            "receiver_address_pending": True,
            "actual_weight": 2.0,
            "length": 20.0,
            "width": 15.0,
            "height": 10.0,
            "category": "parcel",
            "payment_mode": "prepaid_online",
        }
        res = client.post("/api/shipments", json=payload, headers=customer_headers)
        if res.status_code not in (200, 201):
            return False, f"POST /api/shipments returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        sid = data.get("id")
        bk = data.get("booking_number")
        if not sid or not bk:
            return False, f"Missing id or booking_number in booking response: {data}", None
        return True, f"Booked {bk} (id={sid})", (sid, bk)

    booking_out = record("booking_flow", check_booking)
    if booking_out:
        created_shipment_id, created_booking_number = booking_out

    # 2. Payment order creation
    def check_payment():
        if not created_shipment_id:
            return False, "Skipped because booking_flow did not produce a shipment_id.", None
        res = client.post(
            "/api/payments/create-order",
            json={"shipment_id": created_shipment_id},
            headers=customer_headers,
        )
        if res.status_code != 200:
            return False, f"POST /api/payments/create-order returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        order_id = data.get("razorpay_order_id") or data.get("order_id") or data.get("id")
        if not order_id:
            return False, f"Missing order identifier in payment response: {data}", None
        return True, f"Order created ({order_id})", order_id

    record("payment_flow", check_payment)

    # 3. Tracking lookup
    def check_tracking():
        if not created_booking_number:
            return False, "Skipped because booking_flow did not produce a booking_number.", None
        res = client.get(f"/api/tracking/{created_booking_number}", headers=base_headers)
        if res.status_code != 200:
            return False, f"GET /api/tracking/{created_booking_number} returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        if data.get("booking_number") != created_booking_number or not data.get("status"):
            return False, f"Unexpected tracking payload: {data}", None
        return True, f"Tracked {created_booking_number} status={data['status']}", data

    record("tracking_flow", check_tracking)

    # 4. AI Conversation #1 — Customer Concierge rate query
    def check_ai_conv_1():
        sid = f"smoke-c1-{uuid.uuid4().hex[:8]}"
        res = client.post(
            "/api/ai/concierge/message",
            json={"message": "What is the shipping rate for a 2 kg parcel to USA?", "session_id": sid},
            headers=customer_headers,
        )
        if res.status_code != 200:
            return False, f"POST /api/ai/concierge/message returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        if not data.get("reply"):
            return False, f"Empty AI reply: {data}", None
        return True, f"Conv 1 OK (intent={data.get('intent')}, status={data.get('status')})", data

    record("ai_conversation_1_pricing", check_ai_conv_1)

    # 5. AI Conversation #2 — Customer Concierge tracking/support query
    def check_ai_conv_2():
        sid = f"smoke-c2-{uuid.uuid4().hex[:8]}"
        ref = created_booking_number or "BK-SMOKE-CHECK"
        res = client.post(
            "/api/ai/concierge/message",
            json={"message": f"Can you track my shipment {ref}?", "session_id": sid},
            headers=customer_headers,
        )
        if res.status_code != 200:
            return False, f"POST /api/ai/concierge/message returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        if not data.get("reply"):
            return False, f"Empty AI reply: {data}", None
        return True, f"Conv 2 OK (intent={data.get('intent')}, status={data.get('status')})", data

    record("ai_conversation_2_tracking", check_ai_conv_2)

    # 6. AI Conversation #3 — Staff Ops Concierge query
    def check_ai_conv_3():
        sid = f"smoke-ops-{uuid.uuid4().hex[:8]}"
        res = client.post(
            "/api/ai/ops-concierge/message",
            json={"message": "Check pickup status for pending shipments", "session_id": sid},
            headers=staff_headers,
        )
        if res.status_code != 200:
            return False, f"POST /api/ai/ops-concierge/message returned {res.status_code}: {res.text[:250]}", None
        data = res.json()
        if not data.get("reply"):
            return False, f"Empty Ops Concierge reply: {data}", None
        return True, f"Conv 3 OK (agent={data.get('agent')}, status={data.get('status')})", data

    record("ai_conversation_3_ops", check_ai_conv_3)

    failed = [r for r in results if not r.passed]
    return {
        "total": len(results),
        "passed": len(results) - len(failed),
        "failed": len(failed),
        "results": [dataclasses.asdict(r) for r in results],
    }


def main(argv: Optional[List[str]] = None) -> int:
    import httpx

    parser = argparse.ArgumentParser(description="ICMS Autopilot B-5 Staging Smoke Test Suite")
    parser.add_argument("--base-url", default=os.environ.get("SMOKE_BASE_URL", "http://127.0.0.1:8000"))
    parser.add_argument("--tenant-id", default=os.environ.get("SMOKE_TENANT_ID", "1"))
    parser.add_argument("--customer-email", default=os.environ.get("SMOKE_CUSTOMER_EMAIL", ""))
    parser.add_argument("--customer-password", default=os.environ.get("SMOKE_CUSTOMER_PASSWORD", ""))
    parser.add_argument("--staff-email", default=os.environ.get("SMOKE_STAFF_EMAIL", ""))
    parser.add_argument("--staff-password", default=os.environ.get("SMOKE_STAFF_PASSWORD", ""))
    args = parser.parse_args(argv)

    if not args.customer_email or not args.customer_password or not args.staff_email or not args.staff_password:
        print(
            "Missing credentials: provide --customer-email/--customer-password and "
            "--staff-email/--staff-password (or SMOKE_* env vars).",
            file=sys.stderr,
        )
        return 2

    with httpx.Client(base_url=args.base_url.rstrip("/"), timeout=30.0) as client:
        cust_tok = login_token(client, args.customer_email, args.customer_password, args.tenant_id)
        staff_tok = login_token(client, args.staff_email, args.staff_password, args.tenant_id)
        cust_h = _auth_headers(cust_tok, args.tenant_id)
        staff_h = _auth_headers(staff_tok, args.tenant_id)
        tenant_h = _auth_headers(None, args.tenant_id)

        summary = run_smoke_suite(client, cust_h, staff_h, tenant_h)
        for item in summary["results"]:
            state = "PASS" if item["passed"] else "FAIL"
            ticket = f" [ticket={item['ticket_number']}]" if item["ticket_number"] else ""
            print(f"[{state}] {item['name']}: {item['detail']}{ticket}")
        print(f"Summary: {summary['passed']}/{summary['total']} passed, {summary['failed']} failed")
        return 0 if summary["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
