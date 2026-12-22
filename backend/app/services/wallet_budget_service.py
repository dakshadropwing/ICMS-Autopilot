"""Wallet Lookup, Filtered Ledger + CSV Export, Budget Management & Alerts Service."""
import csv
import datetime
import io
import re
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.models.finance_budget import (
    BudgetAutomationAlert,
    BudgetChangeRequest,
    FinanceBudget,
    FinanceBudgetAllocation,
)
from app.models.user import User
from app.models.wallet import WalletAccount, WalletTransaction
from app.services import audit_service, wallet_service

FINANCE_APPROVER_ROLES = {"superadmin", "admin", "finance"}


def _parse_dt(val: Optional[str]) -> Optional[datetime.datetime]:
    if not val:
        return None
    s = val.strip()
    if not s:
        return None
    try:
        return datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return None


def _wallet_owner_lookup(db: Session, tenant_id: Optional[int], q: str) -> Optional[User]:
    clean = (q or "").strip()
    if not clean:
        return None
    u_q = db.query(User)
    if tenant_id is not None:
        u_q = u_q.filter(User.tenant_id == tenant_id)

    # 1. Wallet ID syntax e.g. "W-12"
    m_w = re.match(r"^w-(\d+)$", clean, re.IGNORECASE)
    if m_w:
        w = (
            db.query(WalletAccount)
            .join(User, WalletAccount.user_id == User.id)
            .filter(WalletAccount.id == int(m_w.group(1)))
        )
        if tenant_id is not None:
            w = w.filter(User.tenant_id == tenant_id)
        found_w = w.first()
        if found_w:
            return db.query(User).filter(User.id == found_w.user_id).first()

    # 2. Employee badge syntax e.g. "E-102" -> user ID 2
    m_emp = re.match(r"^e-(\d+)$", clean, re.IGNORECASE)
    if m_emp:
        uid = int(m_emp.group(1))
        cand_id = uid - 100 if uid > 100 else uid
        u = u_q.filter(User.id == cand_id).first()
        if u:
            return u

    # 3. Numeric match: try User.id first, then WalletAccount.id
    if clean.isdigit():
        u = u_q.filter(User.id == int(clean)).first()
        if u:
            return u
        w = (
            db.query(WalletAccount)
            .join(User, WalletAccount.user_id == User.id)
            .filter(WalletAccount.id == int(clean))
        )
        if tenant_id is not None:
            w = w.filter(User.tenant_id == tenant_id)
        found_w = w.first()
        if found_w:
            return db.query(User).filter(User.id == found_w.user_id).first()

    like = f"%{clean}%"
    return u_q.filter(or_(User.email.ilike(like), User.phone.ilike(like), User.full_name.ilike(like))).first()


def list_tenant_wallets(
    db: Session,
    tenant_id: Optional[int],
    q: Optional[str] = None,
    wallet_type: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query = db.query(WalletAccount, User).join(User, WalletAccount.user_id == User.id)
    if tenant_id is not None:
        query = query.filter(User.tenant_id == tenant_id)
    if wallet_type and wallet_type.lower() != "all":
        query = query.filter(WalletAccount.wallet_type == wallet_type.lower())
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(User.full_name.ilike(term), User.email.ilike(term), User.phone.ilike(term)))

    rows = query.order_by(WalletAccount.updated_at.desc()).limit(100).all()
    out = []
    for w, u in rows:
        reserved = round(float(w.reserved_balance or 0.0), 2)
        bal = round(float(w.balance or 0.0), 2)
        out.append({
            "wallet_id": w.id,
            "wallet_code": f"W-{w.id}",
            "user_id": u.id,
            "owner_name": u.full_name or u.email,
            "email": u.email,
            "role": u.role,
            "wallet_type": w.wallet_type or ("staff" if u.role != "customer" else "customer"),
            "balance": bal,
            "reserved_balance": reserved,
            "available_balance": round(max(0.0, bal - reserved), 2),
            "currency": w.currency,
            "is_active": w.is_active,
            "last_transaction_date": w.last_transaction_at.isoformat() if w.last_transaction_at else None,
        })
    return out


def get_filtered_wallet_transactions(
    db: Session,
    *,
    user_id: int,
    tenant_id: int,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    transaction_type: Optional[str] = None,
    tx_status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    q = (
        db.query(WalletTransaction)
        .join(User, WalletTransaction.user_id == User.id)
        .filter(WalletTransaction.user_id == user_id, User.tenant_id == tenant_id)
    )
    dt_from = _parse_dt(from_date)
    dt_to = _parse_dt(to_date)
    if dt_from:
        q = q.filter(WalletTransaction.created_at >= dt_from)
    if dt_to:
        q = q.filter(WalletTransaction.created_at <= dt_to + datetime.timedelta(days=1))
    if transaction_type and transaction_type.lower() != "all":
        q = q.filter(WalletTransaction.transaction_type == transaction_type.strip())
    if tx_status and tx_status.lower() != "all":
        q = q.filter(WalletTransaction.status == tx_status.strip().lower())
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(or_(WalletTransaction.description.ilike(term), WalletTransaction.reference_id.ilike(term)))

    rows = q.order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc()).limit(limit).all()
    return [
        {
            "id": t.id,
            "wallet_id": t.wallet_id,
            "amount": t.amount,
            "credit_amount": round(t.amount, 2) if t.amount >= 0 else 0.0,
            "debit_amount": round(abs(t.amount), 2) if t.amount < 0 else 0.0,
            "transaction_type": t.transaction_type,
            "status": getattr(t, "status", "completed") or "completed",
            "reference_id": t.reference_id,
            "related_payment_id": getattr(t, "related_payment_id", None),
            "related_invoice_id": getattr(t, "related_invoice_id", None),
            "description": t.description,
            "balance_after": t.balance_after,
            "created_at": t.created_at.isoformat() if t.created_at else "",
        }
        for t in rows
    ]


def export_wallet_transactions_csv(
    db: Session,
    *,
    user_id: int,
    tenant_id: int,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    transaction_type: Optional[str] = None,
    tx_status: Optional[str] = None,
    search: Optional[str] = None,
) -> str:
    rows = get_filtered_wallet_transactions(
        db,
        user_id=user_id,
        tenant_id=tenant_id,
        from_date=from_date,
        to_date=to_date,
        transaction_type=transaction_type,
        tx_status=tx_status,
        search=search,
        limit=500,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["tx_id", "wallet_id", "type", "status", "credit", "debit", "balance_after", "reference", "payment_id", "invoice_id", "description", "date"])
    for r in rows:
        writer.writerow([
            r["id"], r["wallet_id"], r["transaction_type"], r["status"], r["credit_amount"], r["debit_amount"],
            r["balance_after"], r["reference_id"] or "", r["related_payment_id"] or "", r["related_invoice_id"] or "",
            r["description"] or "", r["created_at"],
        ])
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Budget Management & Governance
# ---------------------------------------------------------------------------

def serialize_budget(b: FinanceBudget, emp_name: Optional[str] = None) -> Dict[str, Any]:
    alloc = round(float(b.allocated_amount or 0.0), 2)
    spent = round(float(b.spent_amount or 0.0), 2)
    committed = round(float(b.committed_amount or 0.0), 2)
    utilised = round(spent + committed, 2)
    remaining = round(alloc - utilised, 2)
    util_pct = round((utilised / alloc) * 100.0, 2) if alloc > 0 else 0.0
    now = datetime.datetime.utcnow()
    eff_status = "expired" if (b.effective_to and b.effective_to < now and b.status == "active") else b.status
    return {
        "id": b.id,
        "budget_name": b.budget_name or f"{b.category.replace('_', ' ').title()} ({b.fiscal_period})",
        "category": b.category,
        "department": b.department,
        "employee_id": b.employee_id,
        "employee_name": emp_name,
        "vendor_code": b.vendor_code,
        "fiscal_period": b.fiscal_period,
        "currency": b.currency or "INR",
        "allocated_amount": alloc,
        "spent_amount": spent,
        "committed_amount": committed,
        "utilised_amount": utilised,
        "remaining_amount": remaining,
        "utilisation_pct": util_pct,
        "warning_threshold_pct": b.warning_threshold_pct,
        "effective_from": b.effective_from.isoformat() if b.effective_from else None,
        "effective_to": b.effective_to.isoformat() if b.effective_to else None,
        "status": eff_status,
        "notes": b.notes,
        "updated_at": b.updated_at.isoformat() if b.updated_at else None,
    }


def list_budgets(db: Session, tenant_id: int, fiscal_period: Optional[str] = None, category: Optional[str] = None) -> List[Dict[str, Any]]:
    q = db.query(FinanceBudget).filter(FinanceBudget.tenant_id == tenant_id)
    if fiscal_period:
        q = q.filter(FinanceBudget.fiscal_period == fiscal_period)
    if category and category.lower() != "all":
        q = q.filter(FinanceBudget.category == category.lower())
    rows = q.order_by(desc(FinanceBudget.fiscal_period), FinanceBudget.id.desc()).all()
    emp_ids = {b.employee_id for b in rows if b.employee_id}
    emp_map = {}
    if emp_ids:
        for u in db.query(User).filter(User.id.in_(emp_ids)).all():
            emp_map[u.id] = u.full_name or u.email
    return [serialize_budget(b, emp_map.get(b.employee_id)) for b in rows]


def create_or_update_budget(db: Session, tenant_id: int, data: Dict[str, Any], actor: User) -> FinanceBudget:
    if (actor.role or "").lower() not in FINANCE_APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can create or allocate budgets.")
    alloc_amt = float(data.get("allocated_amount", 0.0))
    if alloc_amt < 0:
        raise HTTPException(422, "Allocated budget cannot be negative.")
    cat = (data.get("category") or "general").strip().lower()
    period = (data.get("fiscal_period") or datetime.datetime.utcnow().strftime("%Y-%m")).strip()
    hub_id = data.get("hub_id")

    existing = (
        db.query(FinanceBudget)
        .filter(
            FinanceBudget.tenant_id == tenant_id,
            FinanceBudget.hub_id == hub_id,
            FinanceBudget.category == cat,
            FinanceBudget.fiscal_period == period,
        )
        .first()
    )
    if existing:
        existing.allocated_amount = round(alloc_amt, 2)
        if data.get("budget_name") is not None:
            existing.budget_name = data["budget_name"]
        if data.get("department") is not None:
            existing.department = data["department"]
        if data.get("employee_id") is not None:
            existing.employee_id = data["employee_id"]
        if data.get("vendor_code") is not None:
            existing.vendor_code = data["vendor_code"]
        if data.get("currency") is not None:
            existing.currency = str(data["currency"]).upper()
        if data.get("warning_threshold_pct") is not None:
            existing.warning_threshold_pct = float(data["warning_threshold_pct"])
        if data.get("effective_from") is not None:
            existing.effective_from = _parse_dt(str(data["effective_from"]))
        if data.get("effective_to") is not None:
            existing.effective_to = _parse_dt(str(data["effective_to"]))
        if data.get("notes") is not None:
            existing.notes = data["notes"]
        budget = existing
    else:
        budget = FinanceBudget(
            tenant_id=tenant_id,
            hub_id=hub_id,
            budget_name=data.get("budget_name") or f"{cat.replace('_', ' ').title()} ({period})",
            category=cat,
            department=data.get("department"),
            employee_id=data.get("employee_id"),
            vendor_code=data.get("vendor_code"),
            fiscal_period=period,
            currency=str(data.get("currency") or "INR").upper(),
            allocated_amount=round(alloc_amt, 2),
            warning_threshold_pct=float(data.get("warning_threshold_pct", 80.0)),
            effective_from=_parse_dt(str(data["effective_from"])) if data.get("effective_from") else None,
            effective_to=_parse_dt(str(data["effective_to"])) if data.get("effective_to") else None,
            notes=data.get("notes"),
            owner_user_id=actor.id,
        )
        db.add(budget)
        db.flush()

    db.add(FinanceBudgetAllocation(
        tenant_id=tenant_id,
        budget_id=budget.id,
        action_type="allocate",
        amount=round(alloc_amt, 2),
        notes=data.get("notes") or f"Budget configured by {actor.email}",
        actor_user_id=actor.id,
    ))
    audit_service.record(
        db,
        action="budget.allocated",
        actor=actor,
        entity_type="FinanceBudget",
        entity_id=budget.id,
        new_value={"category": cat, "fiscal_period": period, "allocated_amount": budget.allocated_amount},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(budget)
    return budget


def record_budget_expenditure(db: Session, tenant_id: int, budget_id: int, amount: float, reference: Optional[str], notes: Optional[str], actor: User) -> FinanceBudget:
    if amount <= 0:
        raise HTTPException(422, "Expenditure amount must be positive.")
    budget = db.query(FinanceBudget).filter(FinanceBudget.id == budget_id, FinanceBudget.tenant_id == tenant_id).first()
    if not budget:
        raise HTTPException(404, "Budget not found.")
    if budget.status in ("frozen", "closed"):
        raise HTTPException(400, f"Cannot spend against {budget.status} budget.")

    old_spent = float(budget.spent_amount or 0.0)
    budget.spent_amount = round(old_spent + amount, 2)
    db.add(FinanceBudgetAllocation(
        tenant_id=tenant_id,
        budget_id=budget.id,
        action_type="spend",
        amount=round(amount, 2),
        reference=reference,
        notes=notes or "Recorded expenditure",
        actor_user_id=actor.id,
    ))

    # Immediate unusual/exceeded detection
    if budget.spent_amount > budget.allocated_amount:
        _ensure_budget_alert(
            db,
            tenant_id=tenant_id,
            budget_id=budget.id,
            alert_type="exceeded",
            severity="high",
            title=f"Budget Exceeded: {budget.budget_name or budget.category}",
            message=f"Spent ₹{budget.spent_amount:,.2f} exceeds allocated ₹{budget.allocated_amount:,.2f}.",
        )
    elif budget.allocated_amount > 0 and amount >= (budget.allocated_amount * 0.5):
        _ensure_budget_alert(
            db,
            tenant_id=tenant_id,
            budget_id=budget.id,
            alert_type="unusual_expenditure",
            severity="medium",
            title=f"Large Single Spend: {budget.budget_name or budget.category}",
            message=f"Single spend of ₹{amount:,.2f} equals >= 50% of total allocation.",
        )

    audit_service.record(
        db,
        action="budget.spend",
        actor=actor,
        entity_type="FinanceBudget",
        entity_id=budget.id,
        old_value={"spent_amount": old_spent},
        new_value={"spent_amount": budget.spent_amount, "reference": reference},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(budget)
    return budget


def request_budget_change(
    db: Session,
    *,
    tenant_id: int,
    budget_id: int,
    request_type: str,
    amount: float,
    reason: str,
    target_budget_id: Optional[int],
    actor: User,
) -> BudgetChangeRequest:
    if amount <= 0:
        raise HTTPException(422, "Requested change amount must be positive.")
    budget = db.query(FinanceBudget).filter(FinanceBudget.id == budget_id, FinanceBudget.tenant_id == tenant_id).first()
    if not budget:
        raise HTTPException(404, "Budget not found.")
    req_t = request_type.strip().lower()
    if req_t not in ("increase", "transfer"):
        raise HTTPException(422, "request_type must be 'increase' or 'transfer'.")
    if req_t == "transfer":
        if not target_budget_id or target_budget_id == budget_id:
            raise HTTPException(422, "Valid target_budget_id required for budget transfer.")
        tgt = db.query(FinanceBudget).filter(FinanceBudget.id == target_budget_id, FinanceBudget.tenant_id == tenant_id).first()
        if not tgt:
            raise HTTPException(404, "Target budget not found.")

    # Never auto-approve allocation changes — always starts pending
    req = BudgetChangeRequest(
        tenant_id=tenant_id,
        budget_id=budget.id,
        target_budget_id=target_budget_id,
        request_type=req_t,
        amount=round(amount, 2),
        reason=reason.strip(),
        status="pending",
        requested_by_user_id=actor.id,
    )
    db.add(req)
    db.flush()
    _ensure_budget_alert(
        db,
        tenant_id=tenant_id,
        budget_id=budget.id,
        alert_type="pending_approval",
        severity="medium",
        title=f"Pending Budget {req_t.title()} Request (#{req.id})",
        message=f"Requested ₹{amount:,.2f} on {budget.budget_name or budget.category}: {req.reason}",
    )
    audit_service.record(
        db,
        action=f"budget.request_{req_t}",
        actor=actor,
        entity_type="BudgetChangeRequest",
        entity_id=req.id,
        new_value={"budget_id": budget.id, "amount": amount, "status": "pending"},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(req)
    return req


def decide_budget_change_request(
    db: Session,
    *,
    tenant_id: int,
    request_id: int,
    action: str,
    review_notes: Optional[str],
    actor: User,
) -> BudgetChangeRequest:
    if (actor.role or "").lower() not in FINANCE_APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can approve or reject budget change requests.")
    req = db.query(BudgetChangeRequest).filter(BudgetChangeRequest.id == request_id, BudgetChangeRequest.tenant_id == tenant_id).first()
    if not req:
        raise HTTPException(404, "Budget change request not found.")
    if req.status != "pending":
        raise HTTPException(400, f"Budget change request already {req.status}.")

    act = action.strip().lower()
    now = datetime.datetime.utcnow()
    if act == "approve":
        src = db.query(FinanceBudget).filter(FinanceBudget.id == req.budget_id, FinanceBudget.tenant_id == tenant_id).with_for_update().first()
        if not src:
            raise HTTPException(404, "Source budget not found.")
        if req.request_type == "increase":
            src.allocated_amount = round(float(src.allocated_amount or 0.0) + float(req.amount), 2)
            db.add(FinanceBudgetAllocation(
                tenant_id=tenant_id,
                budget_id=src.id,
                action_type="topup",
                amount=req.amount,
                reference=f"BCR-{req.id}",
                notes=f"Approved budget increase: {req.reason}",
                actor_user_id=actor.id,
            ))
        elif req.request_type == "transfer":
            tgt = db.query(FinanceBudget).filter(FinanceBudget.id == req.target_budget_id, FinanceBudget.tenant_id == tenant_id).with_for_update().first()
            if not tgt:
                raise HTTPException(404, "Target budget not found.")
            available_src = round(float(src.allocated_amount or 0.0) - float(src.spent_amount or 0.0) - float(src.committed_amount or 0.0), 2)
            if available_src < req.amount:
                raise HTTPException(400, f"Insufficient available balance (₹{available_src:,.2f}) in source budget for transfer.")
            src.allocated_amount = round(float(src.allocated_amount) - float(req.amount), 2)
            tgt.allocated_amount = round(float(tgt.allocated_amount) + float(req.amount), 2)
            db.add(FinanceBudgetAllocation(
                tenant_id=tenant_id,
                budget_id=src.id,
                action_type="transfer_out",
                amount=req.amount,
                reference=f"BCR-{req.id}",
                notes=f"Transferred to budget #{tgt.id}: {req.reason}",
                actor_user_id=actor.id,
            ))
            db.add(FinanceBudgetAllocation(
                tenant_id=tenant_id,
                budget_id=tgt.id,
                action_type="transfer_in",
                amount=req.amount,
                reference=f"BCR-{req.id}",
                notes=f"Transferred from budget #{src.id}: {req.reason}",
                actor_user_id=actor.id,
            ))
        req.status = "approved"
    elif act == "reject":
        req.status = "rejected"
    else:
        raise HTTPException(422, "action must be 'approve' or 'reject'.")

    req.reviewed_by_user_id = actor.id
    req.review_notes = review_notes
    req.reviewed_at = now
    audit_service.record(
        db,
        action=f"budget_request.{act}",
        actor=actor,
        entity_type="BudgetChangeRequest",
        entity_id=req.id,
        new_value={"status": req.status, "amount": req.amount, "review_notes": review_notes},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(req)
    return req


def _ensure_budget_alert(
    db: Session,
    *,
    tenant_id: int,
    budget_id: int,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
) -> bool:
    existing = db.query(BudgetAutomationAlert).filter(
        BudgetAutomationAlert.tenant_id == tenant_id,
        BudgetAutomationAlert.budget_id == budget_id,
        BudgetAutomationAlert.alert_type == alert_type,
        BudgetAutomationAlert.is_resolved.is_(False),
    ).first()
    if existing:
        return False
    db.add(BudgetAutomationAlert(
        tenant_id=tenant_id,
        budget_id=budget_id,
        alert_type=alert_type,
        severity=severity,
        title=title,
        message=message,
    ))
    return True


def run_budget_controls_scan(db: Session, tenant_id: int, actor: Optional[User] = None) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    expiry_cutoff = now + datetime.timedelta(days=14)
    created = 0
    budgets = db.query(FinanceBudget).filter(FinanceBudget.tenant_id == tenant_id).all()
    for b in budgets:
        alloc = float(b.allocated_amount or 0.0)
        util = float(b.spent_amount or 0.0) + float(b.committed_amount or 0.0)
        pct = (util / alloc) * 100.0 if alloc > 0 else 0.0
        label = b.budget_name or b.category
        if alloc > 0 and util > alloc:
            if _ensure_budget_alert(db, tenant_id=tenant_id, budget_id=b.id, alert_type="exceeded", severity="high", title=f"Budget Exceeded: {label}", message=f"Utilised ₹{util:,.2f} exceeds allocated ₹{alloc:,.2f}."):
                created += 1
        elif alloc > 0 and util == alloc:
            if _ensure_budget_alert(db, tenant_id=tenant_id, budget_id=b.id, alert_type="exhausted", severity="high", title=f"Budget Exhausted: {label}", message=f"100% of allocated ₹{alloc:,.2f} is utilised."):
                created += 1
        elif alloc > 0 and pct >= float(b.warning_threshold_pct or 80.0):
            if _ensure_budget_alert(db, tenant_id=tenant_id, budget_id=b.id, alert_type="nearing_limit", severity="medium", title=f"Budget Nearing Limit ({pct:.1f}%): {label}", message=f"Threshold {b.warning_threshold_pct}% reached (₹{util:,.2f} / ₹{alloc:,.2f})."):
                created += 1

        if b.effective_to and b.effective_to < now and b.status == "active":
            b.status = "expired"
            if _ensure_budget_alert(db, tenant_id=tenant_id, budget_id=b.id, alert_type="budget_expiry", severity="medium", title=f"Budget Expired: {label}", message=f"Period {b.fiscal_period} expired on {b.effective_to.date().isoformat()}; renewal required."):
                created += 1
        elif b.effective_to and now <= b.effective_to <= expiry_cutoff:
            if _ensure_budget_alert(db, tenant_id=tenant_id, budget_id=b.id, alert_type="budget_renewal", severity="low", title=f"Budget Renewal Due: {label}", message=f"Budget period {b.fiscal_period} expires on {b.effective_to.date().isoformat()}."):
                created += 1

    if actor:
        audit_service.record(
            db,
            action="budget.controls_scan",
            actor=actor,
            entity_type="FinanceBudget",
            entity_id=0,
            new_value={"alerts_created": created},
            tenant_id=tenant_id,
        )
    db.commit()
    return {"alerts_created": created, "scanned_at": now.isoformat()}
