"""Authoritative Finance Overview aggregation: summary cards, trends, ageing, budgets & operational alerts."""
from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.delivery_partner import DeliveryPartner
from app.models.finance_budget import FinanceBudget
from app.models.incentive import StaffIncentive
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.user import User
from app.models.vendor_bill import VendorBill, VendorBillPayment
from app.models.wallet import WalletAccount
from app.services.finance_payment_service import list_payment_ledger


def build_finance_dashboard(
    db: Session,
    *,
    tenant_id: int,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    payment_status: Optional[str] = None,
    vendor_code: Optional[str] = None,
    customer_id: Optional[int] = None,
    category: Optional[str] = None,
) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    today = datetime.date.today()

    start_dt: Optional[datetime.datetime] = None
    end_dt: Optional[datetime.datetime] = None
    if from_date:
        try:
            start_dt = datetime.datetime.fromisoformat(from_date[:10])
        except ValueError:
            pass
    if to_date:
        try:
            end_dt = datetime.datetime.fromisoformat(to_date[:10]) + datetime.timedelta(days=1)
        except ValueError:
            pass

    # ── 1. Shipments (Revenue, Receivables, Carrier Cost) ──
    ship_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.status != "cancelled")
    if customer_id is not None:
        ship_q = ship_q.filter(Shipment.customer_id == customer_id)
    if vendor_code and vendor_code != "ALL":
        ship_q = ship_q.filter(func.upper(Shipment.courier_name).contains(vendor_code.upper()))
    if start_dt:
        ship_q = ship_q.filter(Shipment.created_at >= start_dt)
    if end_dt:
        ship_q = ship_q.filter(Shipment.created_at < end_dt)
    shipments = ship_q.all()

    total_revenue = round(
        sum(float(s.total_price or 0.0) for s in shipments if s.payment_status == "paid"),
        2,
    )
    carrier_cost = round(
        sum(float(s.base_price or 0.0) + float(s.fuel_surcharge or 0.0) for s in shipments),
        2,
    )
    pending_receivables = round(
        sum(float(s.total_price or 0.0) for s in shipments if (s.payment_status or "pending") in ("pending", "failed", "payment_pending", "unpaid")),
        2,
    )
    gross_margin_percentage = round(((total_revenue - carrier_cost) / total_revenue) * 100.0, 2) if total_revenue > 0 else 0.0

    # ── 2. Payment Ledger & Overdue / Ageing ──
    ledger = list_payment_ledger(
        db,
        tenant_id=tenant_id,
        status_filter=payment_status if payment_status and payment_status != "all" else None,
        vendor_code=vendor_code,
        customer_id=customer_id,
        from_date=from_date,
        to_date=to_date,
        page=1,
        page_size=200,
    )
    all_ledger_items = ledger["items"]
    total_payments_received = ledger["summary"]["total_collected_inr"]
    total_overdue_payments = round(
        sum(i["outstanding_amount"] for i in all_ledger_items if i["is_overdue"] and i["direction"] == "incoming"),
        2,
    )

    ageing_buckets: Dict[str, List[Any]] = {"0-7d": [0, 0.0], "8-15d": [0, 0.0], "16-30d": [0, 0.0], "30+d": [0, 0.0]}
    status_dist: Dict[str, List[Any]] = {}
    monthly_pay_map: Dict[str, Dict[str, float]] = {}

    for it in all_ledger_items:
        st_key = it["status"]
        if st_key not in status_dist:
            status_dist[st_key] = [0, 0.0]
        status_dist[st_key][0] += 1
        status_dist[st_key][1] = round(status_dist[st_key][1] + it["amount"], 2)

        if it["direction"] == "incoming" and it["outstanding_amount"] > 0.01 and it.get("created_at"):
            try:
                days_old = max(0, (now - datetime.datetime.fromisoformat(it["created_at"])).days)
            except ValueError:
                days_old = 0
            bk = "0-7d" if days_old <= 7 else "8-15d" if days_old <= 15 else "16-30d" if days_old <= 30 else "30+d"
            ageing_buckets[bk][0] += 1
            ageing_buckets[bk][1] = round(ageing_buckets[bk][1] + it["outstanding_amount"], 2)

        m_dt = it.get("payment_date") or it.get("created_at")
        if m_dt:
            ym = m_dt[:7]
            if ym not in monthly_pay_map:
                monthly_pay_map[ym] = {"incoming_inr": 0.0, "outgoing_inr": 0.0}
            if it["direction"] == "incoming":
                monthly_pay_map[ym]["incoming_inr"] = round(monthly_pay_map[ym]["incoming_inr"] + it["paid_amount"], 2)
            else:
                monthly_pay_map[ym]["outgoing_inr"] = round(monthly_pay_map[ym]["outgoing_inr"] + it["paid_amount"], 2)

    # ── 3. Vendor Bills ──
    vb_q = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id)
    if vendor_code and vendor_code != "ALL":
        vb_q = vb_q.filter(VendorBill.vendor_code == vendor_code.upper())
    if start_dt:
        vb_q = vb_q.filter(VendorBill.bill_date >= start_dt.date())
    if end_dt:
        vb_q = vb_q.filter(VendorBill.bill_date < end_dt.date())
    bills = vb_q.all()

    total_vendor_liabilities = round(sum(float(b.total_amount or 0.0) for b in bills), 2)
    total_paid_vendor_bills = round(sum(float(b.paid_amount or 0.0) for b in bills), 2)
    outstanding_vendor_bills = round(sum(float(b.balance_amount or 0.0) for b in bills), 2)

    vb_by_vendor: Dict[str, Dict[str, Any]] = {}
    vendor_trend: Dict[str, Dict[str, float]] = {}
    due_soon_bills: List[VendorBill] = []
    overdue_bills: List[VendorBill] = []
    for b in bills:
        if b.vendor_code not in vb_by_vendor:
            vb_by_vendor[b.vendor_code] = {"vendor_code": b.vendor_code, "vendor_name": b.vendor_name, "total_billed_inr": 0.0, "balance_inr": 0.0}
        vb_by_vendor[b.vendor_code]["total_billed_inr"] = round(vb_by_vendor[b.vendor_code]["total_billed_inr"] + float(b.total_amount or 0.0), 2)
        vb_by_vendor[b.vendor_code]["balance_inr"] = round(vb_by_vendor[b.vendor_code]["balance_inr"] + float(b.balance_amount or 0.0), 2)
        if b.bill_date:
            ym = b.bill_date.strftime("%Y-%m")
            if ym not in vendor_trend:
                vendor_trend[ym] = {"billed_inr": 0.0, "paid_inr": 0.0}
            vendor_trend[ym]["billed_inr"] = round(vendor_trend[ym]["billed_inr"] + float(b.total_amount or 0.0), 2)
            vendor_trend[ym]["paid_inr"] = round(vendor_trend[ym]["paid_inr"] + float(b.paid_amount or 0.0), 2)
        if (b.balance_amount or 0.0) > 0.01 and b.due_date:
            if b.due_date < today:
                overdue_bills.append(b)
            elif (b.due_date - today).days <= 3:
                due_soon_bills.append(b)

    # ── 4. Approved Proforma Invoices, Wallets, Incentives & Budgets ──
    inv_q = db.query(Invoice).filter(Invoice.tenant_id == tenant_id)
    invoices_all = inv_q.all()
    confirmed_invoices = [i for i in invoices_all if i.status == "confirmed"]
    draft_invoices = [i for i in invoices_all if i.status == "draft"]
    total_approved_proforma_invoices = len(confirmed_invoices)
    approved_proforma_value = round(sum(float(i.grand_total or 0.0) for i in confirmed_invoices), 2)

    ship_pay_map = {s.id: (s.payment_status or "pending") for s in shipments}
    unpaid_approved_invs = [i for i in confirmed_invoices if ship_pay_map.get(i.shipment_id, "pending") != "paid"]

    wallet_total = float(
        db.query(func.coalesce(func.sum(WalletAccount.balance), 0.0))
        .join(User, WalletAccount.user_id == User.id)
        .filter(User.tenant_id == tenant_id)
        .scalar()
        or 0.0
    )

    accrued_incentives_rows = (
        db.query(StaffIncentive)
        .join(User, StaffIncentive.user_id == User.id)
        .filter(User.tenant_id == tenant_id, StaffIncentive.status.in_(["accrued", "approved", "pending"]))
        .all()
    )
    accrued_staff_incentives = round(sum(float(i.amount or 0.0) for i in accrued_incentives_rows), 2)

    budgets_q = db.query(FinanceBudget).filter(FinanceBudget.tenant_id == tenant_id)
    if category and category != "all":
        budgets_q = budgets_q.filter(FinanceBudget.category == category)
    budgets = budgets_q.order_by(desc(FinanceBudget.fiscal_period)).all()
    allocated_budget = round(sum(float(b.allocated_amount or 0.0) for b in budgets), 2)
    spent_budget = round(sum(float(b.spent_amount or 0.0) + float(b.committed_amount or 0.0) for b in budgets), 2)
    available_budget = round(max(0.0, allocated_budget - spent_budget), 2)
    budget_utilisation = []
    for b in budgets:
        used = float(b.spent_amount or 0.0) + float(b.committed_amount or 0.0)
        alloc = float(b.allocated_amount or 0.0)
        util_pct = round((used / alloc) * 100.0, 1) if alloc > 0 else 0.0
        budget_utilisation.append({
            "id": b.id,
            "category": b.category,
            "fiscal_period": b.fiscal_period,
            "allocated_amount": alloc,
            "spent_amount": float(b.spent_amount or 0.0),
            "committed_amount": float(b.committed_amount or 0.0),
            "remaining_amount": round(max(0.0, alloc - used), 2),
            "utilisation_pct": util_pct,
            "warning_threshold_pct": float(b.warning_threshold_pct or 80.0),
            "status": b.status,
        })

    # ── 5. Revenue vs Expenses Monthly Trend ──
    rev_exp_map: Dict[str, Dict[str, float]] = {}
    for s in shipments:
        if s.created_at and s.payment_status == "paid":
            ym = s.created_at.strftime("%Y-%m")
            rev_exp_map.setdefault(ym, {"revenue_inr": 0.0, "vendor_expense_inr": 0.0, "incentive_expense_inr": 0.0})
            rev_exp_map[ym]["revenue_inr"] = round(rev_exp_map[ym]["revenue_inr"] + float(s.total_price or 0.0), 2)
    for ym, vals in vendor_trend.items():
        rev_exp_map.setdefault(ym, {"revenue_inr": 0.0, "vendor_expense_inr": 0.0, "incentive_expense_inr": 0.0})
        rev_exp_map[ym]["vendor_expense_inr"] = vals["billed_inr"]

    # ── 6. Recent Widgets (backward compatible with existing UI) ──
    recent_invoices = [
        {
            "id": s.id,
            "booking_number": s.booking_number or "",
            "invoice_number": s.invoice_number or "",
            "customer_name": s.sender_name or "Walk-in",
            "amount": float(s.total_price or 0.0),
            "status": s.payment_status or "pending",
            "created_at": s.created_at.isoformat() if s.created_at else now.isoformat(),
        }
        for s in sorted([x for x in shipments if x.invoice_number], key=lambda x: x.created_at or now, reverse=True)[:10]
    ]

    cash_txns = (
        db.query(CashTransaction)
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id)
        .order_by(desc(CashTransaction.collected_at))
        .limit(10)
        .all()
    )
    recent_payments = [
        {
            "id": tx.id,
            "transaction_ref": tx.transaction_ref,
            "amount": tx.amount,
            "customer_name": (tx.customer.full_name or tx.customer.email) if tx.customer else (tx.shipment.sender_name if tx.shipment else "Customer"),
            "collected_at": tx.collected_at.isoformat() if tx.collected_at else now.isoformat(),
            "is_reconciled": tx.is_reconciled,
        }
        for tx in cash_txns
    ]

    # Legacy partner margin alerts
    partner_alerts: List[Dict[str, str]] = []
    for p in db.query(DeliveryPartner).all():
        if not p.is_active:
            partner_alerts.append({"code": p.code, "name": p.name, "issue": "Inactive partner configuration"})
        elif (p.margin_percentage or 0.0) < 5.0 and (p.margin_flat_inr or 0.0) == 0:
            partner_alerts.append({"code": p.code, "name": p.name, "issue": "Margin < 5% configured"})

    # Comprehensive Actionable Finance Alerts
    finance_alerts: List[Dict[str, Any]] = []
    overdue_in = [i for i in all_ledger_items if i["is_overdue"] and i["direction"] == "incoming"]
    if overdue_in:
        finance_alerts.append({
            "severity": "high",
            "category": "overdue_customer_payment",
            "title": f"{len(overdue_in)} Overdue Customer Payment(s)",
            "detail": f"INR {total_overdue_payments:,.2f} past due date — inspect receivables and follow up.",
            "target_route": "/payments",
        })
    if unpaid_approved_invs:
        finance_alerts.append({
            "severity": "medium",
            "category": "unpaid_approved_invoice",
            "title": f"{len(unpaid_approved_invs)} Unpaid Approved Proforma Invoice(s)",
            "detail": "Confirmed commercial invoices awaiting customer settlement.",
            "target_route": "/invoices",
        })
    if overdue_bills:
        finance_alerts.append({
            "severity": "high",
            "category": "overdue_vendor_bill",
            "title": f"{len(overdue_bills)} Overdue Vendor Bill(s)",
            "detail": f"Carrier bills past due date totalling INR {sum(float(b.balance_amount or 0) for b in overdue_bills):,.2f}.",
            "target_route": "/vendor-bills",
        })
    if due_soon_bills:
        finance_alerts.append({
            "severity": "medium",
            "category": "vendor_bill_due_soon",
            "title": f"{len(due_soon_bills)} Vendor Bill(s) Due Within 3 Days",
            "detail": "Schedule NEFT/RTGS payout to preserve carrier credit terms.",
            "target_route": "/vendor-bills",
        })
    for bu in budget_utilisation:
        if bu["utilisation_pct"] >= bu["warning_threshold_pct"]:
            finance_alerts.append({
                "severity": "high" if bu["utilisation_pct"] >= 100 else "medium",
                "category": "budget_threshold",
                "title": f"Budget Alert: {bu['category']} ({bu['fiscal_period']})",
                "detail": f"{bu['utilisation_pct']}% used (threshold {bu['warning_threshold_pct']}%).",
                "target_route": "/wallet",
            })
    discrepancies = [i for i in all_ledger_items if i["reconciliation_status"] in ("mismatch", "duplicate", "discrepancy")]
    if discrepancies:
        finance_alerts.append({
            "severity": "high",
            "category": "reconciliation_discrepancy",
            "title": f"{len(discrepancies)} Payment Reconciliation Discrepancy(ies)",
            "detail": "Duplicate reference, amount mismatch, or failed/refunded flag requires finance review.",
            "target_route": "/payments",
        })
    if accrued_staff_incentives > 0 or draft_invoices:
        finance_alerts.append({
            "severity": "low",
            "category": "pending_approvals",
            "title": f"Pending Approvals: {len(draft_invoices)} Draft Invoice(s), INR {accrued_staff_incentives:,.0f} Incentives",
            "detail": "Review draft proforma invoices or settle approved staff bonuses.",
            "target_route": "/incentives" if accrued_staff_incentives > 0 else "/invoices",
        })

    # Activity Timeline
    audit_logs = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.entity_type.in_(["Payment", "VendorBill", "FinanceBudget", "StaffIncentive", "Invoice"]))
        .order_by(desc(AuditLog.created_at))
        .limit(12)
        .all()
    )
    timeline = [
        {
            "timestamp": a.created_at.isoformat() if a.created_at else now.isoformat(),
            "type": a.entity_type or "Finance",
            "title": a.action,
            "description": a.new_value or a.reason or f"Entity #{a.entity_id}",
            "actor": a.actor_email or "System",
        }
        for a in audit_logs
    ]

    return {
        # Legacy fields preserved
        "total_revenue": total_revenue,
        "pending_receivables": pending_receivables,
        "gross_margin_percentage": gross_margin_percentage,
        "carrier_cost_accrued": carrier_cost,
        "recent_invoices": recent_invoices,
        "recent_payments": recent_payments,
        "alerts": partner_alerts,
        # Prompt 2 Extended Summary Metrics
        "total_revenue_received": total_revenue,
        "total_payments_received": total_payments_received,
        "total_pending_receivables": pending_receivables,
        "total_overdue_payments": total_overdue_payments,
        "total_vendor_liabilities": total_vendor_liabilities,
        "total_paid_vendor_bills": total_paid_vendor_bills,
        "outstanding_vendor_bills": outstanding_vendor_bills,
        "total_approved_proforma_invoices": total_approved_proforma_invoices,
        "approved_proforma_value_inr": approved_proforma_value,
        "total_wallet_balances": round(wallet_total, 2),
        "allocated_budget": allocated_budget,
        "available_budget": available_budget,
        "accrued_staff_incentives": accrued_staff_incentives,
        # Visualizations
        "monthly_payment_collection_trend": [{"month": k, **v} for k, v in sorted(monthly_pay_map.items())],
        "paid_vs_unpaid_distribution": [{"status": k, "count": v[0], "amount_inr": v[1]} for k, v in status_dist.items()],
        "receivables_ageing": [{"bucket": k, "count": v[0], "amount_inr": v[1]} for k, v in ageing_buckets.items()],
        "vendor_payment_trend": [{"month": k, **v} for k, v in sorted(vendor_trend.items())],
        "revenue_vs_expenses": [{"month": k, **v} for k, v in sorted(rev_exp_map.items())],
        "outstanding_vendor_liabilities_by_vendor": sorted(vb_by_vendor.values(), key=lambda x: -x["balance_inr"]),
        "budget_utilisation": budget_utilisation,
        "financial_activity_timeline": timeline,
        "finance_alerts": finance_alerts,
    }
