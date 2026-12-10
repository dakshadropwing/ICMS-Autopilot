"""Exception lifecycle service — real list/assign/escalate/resolve over
app.models.cash.Exception_, tenant isolation, idempotency, stale-state
rejection, high-impact resolution approval, resolution audit, and the
release-gate re-validation that must follow every resolve.
"""
import datetime
import uuid

from app.models.audit_log import AuditLog
from app.models.cash import Exception_
from app.models.release_gate import ReleaseGate
from app.models.shipment import Shipment
from app.models.shipment_document import ShipmentDocument
from app.models.user import User
from app.services import exception_service
from app.services.exception_service import ExceptionServiceError
from app.services.release_service import evaluate_release_gate


def _make_shipment(db, *, tenant_id=1, **overrides):
    uniq = uuid.uuid4().hex[:8]
    defaults = dict(
        tenant_id=tenant_id, booking_number=f"BK-EXC-{uniq}", customer_id=1,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="United Kingdom", actual_weight=5.0,
        status="booked",
    )
    defaults.update(overrides)
    s = Shipment(**defaults)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _make_exception(db, shipment=None, *, severity="medium", status="open", exception_type="ndr", tenant_id=1):
    if shipment is None:
        shipment = _make_shipment(db, tenant_id=tenant_id)
    exc = Exception_(
        exception_type=exception_type, severity=severity, status=status,
        shipment_id=shipment.id, title=f"{exception_type} on {shipment.booking_number}",
    )
    db.add(exc)
    db.commit()
    db.refresh(exc)
    return exc, shipment


def _staff(db, make_user, role="operations", tenant_id=1):
    u = make_user(role=role)
    row = db.query(User).filter(User.id == u["user_id"]).first()
    if tenant_id != 1:
        row.tenant_id = tenant_id
        db.commit()
        db.refresh(row)
    return row


# ---------------------------------------------------------------------------
# List filtering / tenant isolation
# ---------------------------------------------------------------------------

def test_list_filters_by_status_severity_and_type(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 10_000
    s1 = _make_shipment(db, tenant_id=tenant)
    s2 = _make_shipment(db, tenant_id=tenant)
    exc_open_high, _ = _make_exception(db, s1, severity="high", status="open", exception_type="ndr")
    exc_resolved, _ = _make_exception(db, s2, severity="low", status="resolved", exception_type="weight_mismatch")

    open_rows = exception_service.list_exceptions(db, tenant_id=tenant, status="open")
    assert {r.id for r in open_rows} == {exc_open_high.id}

    high_rows = exception_service.list_exceptions(db, tenant_id=tenant, severity="high")
    assert {r.id for r in high_rows} == {exc_open_high.id}

    type_rows = exception_service.list_exceptions(db, tenant_id=tenant, exception_type="weight_mismatch")
    assert {r.id for r in type_rows} == {exc_resolved.id}


def test_tenant_isolation_on_list_and_get(client, db, make_user):
    tenant_a = uuid.uuid4().int % 1000 + 20_000
    tenant_b = tenant_a + 1
    exc_a, _ = _make_exception(db, tenant_id=tenant_a)
    exc_b, _ = _make_exception(db, tenant_id=tenant_b)

    rows_a = exception_service.list_exceptions(db, tenant_id=tenant_a)
    assert exc_b.id not in {r.id for r in rows_a}
    assert exc_a.id in {r.id for r in rows_a}

    assert exception_service.get_exception(db, tenant_id=tenant_a, exception_id=exc_b.id) is None
    assert exception_service.get_exception(db, tenant_id=tenant_b, exception_id=exc_b.id) is not None


# ---------------------------------------------------------------------------
# Assignment
# ---------------------------------------------------------------------------

def test_assign_exception_success_and_audit(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 30_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    assignee = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant)

    result = exception_service.assign_exception(
        db, tenant_id=tenant, exception_id=exc.id, assignee_reference=str(assignee.id), actor=actor,
    )
    assert result.assigned_to_id == assignee.id
    assert result.assigned_at is not None

    audit_row = (
        db.query(AuditLog)
        .filter(AuditLog.action == "exception.assigned", AuditLog.entity_id == str(exc.id))
        .order_by(AuditLog.id.desc())
        .first()
    )
    assert audit_row is not None
    assert audit_row.actor_id == actor.id


def test_assign_resolves_staff_by_partial_name_when_unambiguous(client, db, make_user):
    """Real staff `full_name` values commonly carry a descriptive suffix
    (e.g. "Arun Prakash (Admin)") that nobody would naturally type in full
    when referring to them in conversation. Regression test for a real
    defect found via live manual testing: assigning by the bare name
    ("Arun Prakash") failed with "no staff member found" because
    `_resolve_staff` only tried an exact (case-insensitive) match."""
    tenant = uuid.uuid4().int % 1000 + 30_500
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    assignee = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    assignee.full_name = "Arun Prakash (Admin)"
    db.commit()
    exc, _ = _make_exception(db, tenant_id=tenant)

    result = exception_service.assign_exception(
        db, tenant_id=tenant, exception_id=exc.id, assignee_reference="Arun Prakash", actor=actor,
    )
    assert result.assigned_to_id == assignee.id


def test_assign_rejects_ambiguous_partial_name_match(client, db, make_user):
    """An ambiguous partial-name match (more than one candidate) must return
    None rather than guessing who to hand the exception to."""
    tenant = uuid.uuid4().int % 1000 + 30_600
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    first = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    first.full_name = "Arun Prakash (Admin)"
    second = _staff(db, make_user, role="finance", tenant_id=tenant)
    second.full_name = "Arun Prakash (Finance)"
    db.commit()
    exc, _ = _make_exception(db, tenant_id=tenant)

    try:
        exception_service.assign_exception(
            db, tenant_id=tenant, exception_id=exc.id, assignee_reference="Arun Prakash", actor=actor,
        )
        assert False, "expected ExceptionServiceError for an ambiguous match"
    except ExceptionServiceError as e:
        assert e.code == "not_found"


def test_assign_exception_is_idempotent(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 31_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    assignee = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant)

    exception_service.assign_exception(db, tenant_id=tenant, exception_id=exc.id, assignee_reference=str(assignee.id), actor=actor)
    before_count = db.query(AuditLog).filter(AuditLog.action == "exception.assigned").count()

    exception_service.assign_exception(db, tenant_id=tenant, exception_id=exc.id, assignee_reference=str(assignee.id), actor=actor)
    after_count = db.query(AuditLog).filter(AuditLog.action == "exception.assigned").count()
    assert after_count == before_count  # repeated identical assignment writes no new audit row


def test_assign_rejects_stale_already_resolved_exception(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 32_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    assignee = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, status="resolved")

    try:
        exception_service.assign_exception(db, tenant_id=tenant, exception_id=exc.id, assignee_reference=str(assignee.id), actor=actor)
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "stale_state"


def test_assign_rejects_ineligible_assignee_role(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 33_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    ineligible = _staff(db, make_user, role="customer", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant)

    try:
        exception_service.assign_exception(db, tenant_id=tenant, exception_id=exc.id, assignee_reference=str(ineligible.id), actor=actor)
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "invalid_assignee"


# ---------------------------------------------------------------------------
# Escalation
# ---------------------------------------------------------------------------

def test_escalate_exception_raises_severity_and_audits(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 34_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    senior = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="medium")

    result = exception_service.escalate_exception(
        db, tenant_id=tenant, exception_id=exc.id,
        escalate_to_reference=str(senior.id), reason="Customer threatening legal action", actor=actor,
    )
    assert result.escalated_to_id == senior.id
    assert result.severity == "high"  # raised from medium

    audit_row = db.query(AuditLog).filter(AuditLog.action == "exception.escalated", AuditLog.entity_id == str(exc.id)).first()
    assert audit_row is not None


def test_escalate_never_downgrades_critical_severity(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 35_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    senior = _staff(db, make_user, role="finance", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="critical")

    result = exception_service.escalate_exception(
        db, tenant_id=tenant, exception_id=exc.id,
        escalate_to_reference=str(senior.id), reason="Needs review", actor=actor,
    )
    assert result.severity == "critical"


def test_escalate_rejects_non_senior_target(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 36_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    junior = _staff(db, make_user, role="operations", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant)

    try:
        exception_service.escalate_exception(
            db, tenant_id=tenant, exception_id=exc.id,
            escalate_to_reference=str(junior.id), reason="reason", actor=actor,
        )
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "invalid_escalation_target"


def test_escalate_requires_a_reason(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 37_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    senior = _staff(db, make_user, role="admin", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant)

    try:
        exception_service.escalate_exception(
            db, tenant_id=tenant, exception_id=exc.id,
            escalate_to_reference=str(senior.id), reason="   ", actor=actor,
        )
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "invalid_input"


def test_escalate_rejects_stale_already_resolved_exception(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 38_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    senior = _staff(db, make_user, role="admin", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, status="resolved")

    try:
        exception_service.escalate_exception(
            db, tenant_id=tenant, exception_id=exc.id,
            escalate_to_reference=str(senior.id), reason="reason", actor=actor,
        )
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "stale_state"


# ---------------------------------------------------------------------------
# Resolution permissions + audit
# ---------------------------------------------------------------------------

def test_resolve_low_severity_allowed_for_operations(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 39_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    exc, shipment = _make_exception(db, tenant_id=tenant, severity="low")

    result = exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc.id, resolution_note="Confirmed false positive.", actor=actor,
    )
    assert result["already_resolved"] is False
    assert result["exception"].status == "resolved"
    assert result["exception"].resolved_by_id == actor.id


def test_resolve_high_severity_requires_senior_role(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 40_000
    junior = _staff(db, make_user, role="operations", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="high")

    try:
        exception_service.resolve_exception(
            db, tenant_id=tenant, exception_id=exc.id, resolution_note="Fixed it.", actor=junior,
        )
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "approval_required"

    db.refresh(exc)
    assert exc.status == "open"  # never mutated on a rejected resolve


def test_resolve_high_severity_allowed_for_hub_manager(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 41_000
    senior = _staff(db, make_user, role="hub_manager", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="critical")

    result = exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc.id, resolution_note="Escalated resolution confirmed.", actor=senior,
    )
    assert result["exception"].status == "resolved"


def test_resolve_records_full_audit_entry(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 42_000
    actor = _staff(db, make_user, role="finance", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="medium")

    exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc.id, resolution_note="Cash reconciled manually.", actor=actor,
    )
    audit_row = (
        db.query(AuditLog)
        .filter(AuditLog.action == "exception.resolved", AuditLog.entity_id == str(exc.id))
        .order_by(AuditLog.id.desc())
        .first()
    )
    assert audit_row is not None
    assert audit_row.actor_id == actor.id
    assert audit_row.tenant_id == tenant
    assert "Cash reconciled manually." in (audit_row.reason or "")
    assert audit_row.old_value is not None
    assert audit_row.new_value is not None


def test_resolve_requires_a_note(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 43_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="low")

    try:
        exception_service.resolve_exception(db, tenant_id=tenant, exception_id=exc.id, resolution_note="  ", actor=actor)
        assert False, "expected ExceptionServiceError"
    except ExceptionServiceError as e:
        assert e.code == "invalid_input"


# ---------------------------------------------------------------------------
# Repeated requests (idempotency) / stale state on resolve
# ---------------------------------------------------------------------------

def test_resolve_is_idempotent_on_repeat(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 44_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    exc, _ = _make_exception(db, tenant_id=tenant, severity="low")

    first = exception_service.resolve_exception(db, tenant_id=tenant, exception_id=exc.id, resolution_note="Done.", actor=actor)
    assert first["already_resolved"] is False
    before_count = db.query(AuditLog).filter(AuditLog.action == "exception.resolved").count()

    second = exception_service.resolve_exception(db, tenant_id=tenant, exception_id=exc.id, resolution_note="Done again?", actor=actor)
    assert second["already_resolved"] is True
    after_count = db.query(AuditLog).filter(AuditLog.action == "exception.resolved").count()
    assert after_count == before_count  # a retried resolve never writes a second audit entry


# ---------------------------------------------------------------------------
# Unresolved-exception release blocking + re-validation after resolve
# ---------------------------------------------------------------------------

def _make_release_ready_shipment(db, tenant_id):
    """A shipment that passes payment/weight/destination/carrier/documents —
    the ONLY failing condition is the exception hold."""
    return _make_shipment(
        db, tenant_id=tenant_id, payment_status="paid", chargeable_weight=5.0,
        courier_name="DHL", awb_number=f"AWB{uuid.uuid4().hex[:8].upper()}",
        status="booked",
    )


def test_open_exception_holds_the_release_gate(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 45_000
    shipment = _make_release_ready_shipment(db, tenant)
    exc, _ = _make_exception(db, shipment, tenant_id=tenant, severity="low")

    gate = evaluate_release_gate(db, shipment)
    assert gate.is_no_exception_hold is False
    assert gate.is_ready_for_release is False
    # Every OTHER condition genuinely passes — isolating the exception hold
    # as the one and only failing condition.
    assert gate.is_payment_verified is True
    assert gate.is_weight_verified is True
    assert gate.is_destination_valid is True
    assert gate.is_carrier_assigned is True
    assert gate.is_documents_verified is True


def test_resolving_exception_independently_revalidates_full_gate(client, db, make_user):
    """Resolving the exception must re-check ALL six conditions, not just
    flip the hold flag — a shipment still failing another condition stays
    held even after its exception is resolved."""
    tenant = uuid.uuid4().int % 1000 + 46_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    # Deliberately NOT release-ready: no courier/AWB assigned.
    shipment = _make_shipment(db, tenant_id=tenant, payment_status="paid", chargeable_weight=5.0)
    exc, _ = _make_exception(db, shipment, tenant_id=tenant, severity="low")
    evaluate_release_gate(db, shipment)

    result = exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc.id, resolution_note="Exception cleared.", actor=actor,
    )
    gate = result["release_gate"]
    assert gate is not None
    assert gate.is_no_exception_hold is True  # the exception itself no longer holds it
    assert gate.is_carrier_assigned is False  # but it's still genuinely not release-ready
    assert gate.is_ready_for_release is False


def test_resolving_the_only_blocking_exception_releases_a_ready_shipment(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 47_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    shipment = _make_release_ready_shipment(db, tenant)
    exc, _ = _make_exception(db, shipment, tenant_id=tenant, severity="low")
    evaluate_release_gate(db, shipment)

    result = exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc.id, resolution_note="Exception cleared.", actor=actor,
    )
    gate = result["release_gate"]
    assert gate.is_ready_for_release is True
    assert gate.released_at is not None


def test_resolving_one_of_two_open_exceptions_keeps_shipment_held(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 48_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)
    shipment = _make_release_ready_shipment(db, tenant)
    exc1, _ = _make_exception(db, shipment, tenant_id=tenant, severity="low", exception_type="ndr")
    exc2, _ = _make_exception(db, shipment, tenant_id=tenant, severity="low", exception_type="weight_mismatch")

    result = exception_service.resolve_exception(
        db, tenant_id=tenant, exception_id=exc1.id, resolution_note="First one cleared.", actor=actor,
    )
    gate = result["release_gate"]
    assert gate.is_no_exception_hold is False  # exc2 is still open
    assert gate.is_ready_for_release is False


# ---------------------------------------------------------------------------
# Not-found
# ---------------------------------------------------------------------------

def test_operations_on_nonexistent_exception_are_not_found(client, db, make_user):
    tenant = uuid.uuid4().int % 1000 + 49_000
    actor = _staff(db, make_user, role="operations", tenant_id=tenant)

    for fn, kwargs in [
        (exception_service.assign_exception, {"assignee_reference": str(actor.id)}),
        (exception_service.escalate_exception, {"escalate_to_reference": str(actor.id), "reason": "r"}),
        (exception_service.resolve_exception, {"resolution_note": "n"}),
    ]:
        try:
            fn(db, tenant_id=tenant, exception_id=999_999_999, actor=actor, **kwargs)
            assert False, "expected ExceptionServiceError"
        except ExceptionServiceError as e:
            assert e.code == "not_found"
