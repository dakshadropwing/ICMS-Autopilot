"""Deterministic Business Intelligence Engine for UniEx Admin Command Center.

Aggregates live operational & financial metrics across Shipments, Finance, KYC &
Compliance, CRM & Sales, Pickup & Operations, Hub Operations, Customer Support,
and Marketing using tenant-scoped queries and timezone-aware boundaries.

Never invents figures or silently hides failed data sources.
"""
import datetime
import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai_admin.access import (
    can_access_department,
    period_bounds_utc,
    resolve_user_timezone,
)
from app.ai_admin.pending_work import collect_pending_work
from app.models.cash import CashTransaction, Exception_
from app.models.crm import CRMFollowUp, CRMLead, CRMQuotation
from app.models.hub import Hub
from app.models.invoice import Invoice
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.manifest import Manifest
from app.models.marketing_campaign import MarketingCampaign
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.user import User
from app.models.vendor_bill import VendorBill
from app.schemas.admin_ai import (
    DailyReportOut,
    DataSourceError,
    DepartmentReportSection,
    OverviewKPIsOut,
    ReportMetricItem,
)

logger = logging.getLogger("icms.ai_admin.bi_engine")


def _safe_float(val: Any) -> float:
    return round(float(val or 0.0), 2)


def _aggregate_department_metrics(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    start_utc: datetime.datetime,
    end_utc: datetime.datetime,
    now_utc: datetime.datetime,
) -> Tuple[List[DepartmentReportSection], List[DataSourceError]]:
    sections: List[DepartmentReportSection] = []
    errors: List[DataSourceError] = []
    hub_id = user.hub_id if getattr(user, "role", None) == "hub_manager" and user.hub_id else None

    # 1. Shipments
    if can_access_department(user, "shipments"):
        try:
            q = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.created_at >= start_utc,
                Shipment.created_at < end_utc,
            )
            q_all = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
            if hub_id is not None:
                q = q.filter(Shipment.hub_id == hub_id)
                q_all = q_all.filter(Shipment.hub_id == hub_id)
            period_ships = q.all()
            in_transit_now = q_all.filter(Shipment.status.in_(["in_transit", "dispatched", "received_hub"])).count()
            delayed_now = q_all.filter(Shipment.status.in_(["delayed", "ndr", "pickup_failed"])).count()
            open_exc_count = (
                db.query(Exception_)
                .join(Shipment, Exception_.shipment_id == Shipment.id)
                .filter(Shipment.tenant_id == tenant_id, Exception_.status.in_(["open", "investigating", "escalated"]))
            )
            if hub_id is not None:
                open_exc_count = open_exc_count.filter(Shipment.hub_id == hub_id)
            open_excs = open_exc_count.count()

            total_bookings = len(period_ships)
            delivered = sum(1 for s in period_ships if s.status == "delivered")
            pickups_comp = sum(1 for s in period_ships if s.status in ("picked_up", "received_hub", "dispatched", "in_transit", "delivered"))
            failed = sum(1 for s in period_ships if s.status in ("ndr", "pickup_failed", "cancelled"))
            sections.append(
                DepartmentReportSection(
                    department="shipments",
                    label="Shipments",
                    pending_count=delayed_now + open_excs,
                    metrics=[
                        ReportMetricItem(key="total_bookings", label="Bookings in Period", value=total_bookings),
                        ReportMetricItem(key="pickups_completed", label="Pickups Completed", value=pickups_comp),
                        ReportMetricItem(key="in_transit", label="Currently In Transit", value=in_transit_now),
                        ReportMetricItem(key="delivered", label="Delivered (Period)", value=delivered),
                        ReportMetricItem(key="delayed", label="Delayed / NDR Shipments", value=delayed_now),
                        ReportMetricItem(key="failed_cancelled", label="Failed / Cancelled (Period)", value=failed),
                        ReportMetricItem(key="open_exceptions", label="Open Shipment Exceptions", value=open_excs),
                    ],
                    highlights=[
                        f"{total_bookings} booking(s) recorded; {in_transit_now} active in transit.",
                        f"{open_excs} open exception(s) and {delayed_now} delayed/NDR shipment(s) require attention.",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Shipments error: %s", e)
            errors.append(DataSourceError(department="shipments", error=str(e)))
            sections.append(DepartmentReportSection(department="shipments", label="Shipments", available=False, error=str(e)))

    # 2. Finance
    if can_access_department(user, "finance") or can_access_department(user, "payments"):
        try:
            q_rev = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.created_at >= start_utc,
                Shipment.created_at < end_utc,
                Shipment.status != "cancelled",
            )
            if hub_id is not None:
                q_rev = q_rev.filter(Shipment.hub_id == hub_id)
            period_ships = q_rev.all()
            booked_revenue = _safe_float(sum(s.total_price or 0.0 for s in period_ships))

            pay_rows = (
                db.query(Payment)
                .join(Shipment, Payment.shipment_id == Shipment.id)
                .filter(
                    Shipment.tenant_id == tenant_id,
                    Payment.created_at >= start_utc,
                    Payment.created_at < end_utc,
                )
            )
            if hub_id is not None:
                pay_rows = pay_rows.filter(Shipment.hub_id == hub_id)
            payments = pay_rows.all()
            collected_gateway = sum(float(p.amount or 0.0) for p in payments if (p.status or "").lower() in ("paid", "captured", "succeeded", "completed"))
            # Include paid shipments without separate Payment rows in period
            paid_ships_total = sum(float(s.total_price or 0.0) for s in period_ships if (s.payment_status or "").lower() == "paid")
            collected_inr = _safe_float(max(collected_gateway, paid_ships_total))
            failed_tx = sum(1 for p in payments if (p.status or "").lower() == "failed")
            pending_pay_ships = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.status != "cancelled",
                Shipment.payment_status.in_(["pending", "failed"]),
            ).count()
            outstanding_inv = db.query(Invoice).filter(
                Invoice.tenant_id == tenant_id,
                Invoice.status.in_(["draft", "pending", "unpaid", "overdue"]),
            ).count()
            unpaid_vb = db.query(VendorBill).filter(
                VendorBill.tenant_id == tenant_id,
                VendorBill.payment_status.in_(["unpaid", "partial", "overdue", "pending"]),
            ).all()
            vb_balance = _safe_float(sum(b.balance_amount or b.total_amount or 0.0 for b in unpaid_vb))
            unrec_cash = (
                db.query(CashTransaction)
                .join(Shipment, CashTransaction.shipment_id == Shipment.id)
                .filter(Shipment.tenant_id == tenant_id, CashTransaction.is_reconciled.is_(False))
                .all()
            )
            unrec_cash_amt = _safe_float(sum(c.amount or 0.0 for c in unrec_cash))

            sections.append(
                DepartmentReportSection(
                    department="finance",
                    label="Finance & Billing",
                    pending_count=pending_pay_ships + outstanding_inv + len(unpaid_vb) + len(unrec_cash),
                    metrics=[
                        ReportMetricItem(key="booked_revenue_inr", label="Booked Revenue (Period)", value=booked_revenue, unit="INR"),
                        ReportMetricItem(key="collected_inr", label="Collected Payments (Period)", value=collected_inr, unit="INR"),
                        ReportMetricItem(key="pending_payments", label="Pending / Failed Payment Shipments", value=pending_pay_ships),
                        ReportMetricItem(key="failed_transactions", label="Failed Payment Transactions (Period)", value=failed_tx),
                        ReportMetricItem(key="outstanding_invoices", label="Outstanding Invoices", value=outstanding_inv),
                        ReportMetricItem(key="unpaid_vendor_bills_count", label="Unpaid Vendor Bills", value=len(unpaid_vb)),
                        ReportMetricItem(key="unpaid_vendor_bills_inr", label="Vendor Bills Balance", value=vb_balance, unit="INR"),
                        ReportMetricItem(key="unreconciled_cash_count", label="Unreconciled Cash Receipts", value=len(unrec_cash)),
                        ReportMetricItem(key="unreconciled_cash_inr", label="Unreconciled Cash Amount", value=unrec_cash_amt, unit="INR"),
                    ],
                    highlights=[
                        f"Booked INR {booked_revenue:,.2f}, collected INR {collected_inr:,.2f}.",
                        f"{len(unpaid_vb)} open vendor bill(s) (INR {vb_balance:,.2f}) and {len(unrec_cash)} unreconciled cash transaction(s).",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Finance error: %s", e)
            errors.append(DataSourceError(department="finance", error=str(e)))
            sections.append(DepartmentReportSection(department="finance", label="Finance & Billing", available=False, error=str(e)))

    # 3. KYC & Compliance
    if can_access_department(user, "kyc") or can_access_department(user, "business_kyc"):
        try:
            sla_cutoff = now_utc - datetime.timedelta(hours=48)
            base_kyc = (
                db.query(KYCDocument)
                .join(User, KYCDocument.user_id == User.id)
                .filter(User.tenant_id == tenant_id, KYCDocument.is_superseded.is_(False))
            )
            cust_pending = base_kyc.filter(KYCDocument.status == "pending", ~KYCDocument.doc_type.startswith("biz_")).all()
            cust_updates = (
                db.query(KYCUpdateRequest)
                .join(User, KYCUpdateRequest.user_id == User.id)
                .filter(User.tenant_id == tenant_id, KYCUpdateRequest.status == "pending")
                .count()
            )
            biz_pending = base_kyc.filter(KYCDocument.status == "pending", KYCDocument.doc_type.startswith("biz_")).count()
            approved_period = base_kyc.filter(
                KYCDocument.status == "approved",
                KYCDocument.reviewed_at.isnot(None),
                KYCDocument.reviewed_at >= start_utc,
                KYCDocument.reviewed_at < end_utc,
            ).count()
            rejected_period = base_kyc.filter(
                KYCDocument.status == "rejected",
                KYCDocument.reviewed_at.isnot(None),
                KYCDocument.reviewed_at >= start_utc,
                KYCDocument.reviewed_at < end_utc,
            ).count()
            exceeding_sla = sum(1 for d in cust_pending if d.created_at and d.created_at <= sla_cutoff)

            sections.append(
                DepartmentReportSection(
                    department="kyc_compliance",
                    label="KYC & Compliance",
                    pending_count=len(cust_pending) + cust_updates + (1 if biz_pending > 0 else 0),
                    metrics=[
                        ReportMetricItem(key="pending_customer_kyc", label="Pending Customer KYC Docs", value=len(cust_pending) + cust_updates),
                        ReportMetricItem(key="pending_business_verification", label="Pending Business Verification Docs", value=biz_pending),
                        ReportMetricItem(key="approved_period", label="Approved (Period)", value=approved_period),
                        ReportMetricItem(key="rejected_period", label="Rejected (Period)", value=rejected_period),
                        ReportMetricItem(key="exceeding_sla_48h", label="Pending Exceeding 48h SLA", value=exceeding_sla),
                    ],
                    highlights=[
                        f"{len(cust_pending) + cust_updates} customer KYC review(s) pending ({exceeding_sla} beyond 48h SLA).",
                        f"{biz_pending} business verification document(s) awaiting compliance check.",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI KYC error: %s", e)
            errors.append(DataSourceError(department="kyc_compliance", error=str(e)))
            sections.append(DepartmentReportSection(department="kyc_compliance", label="KYC & Compliance", available=False, error=str(e)))

    # 4. CRM & Sales
    if can_access_department(user, "crm"):
        try:
            q_leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
            if user.role == "operations":
                q_leads = q_leads.filter(CRMLead.assigned_user_id == user.id)
            new_leads = q_leads.filter(CRMLead.created_at >= start_utc, CRMLead.created_at < end_utc).count()
            qualified = q_leads.filter(CRMLead.pipeline_stage.in_(["Qualified", "Requirement Identified", "Quotation Sent", "Negotiation"])).count()
            converted = q_leads.filter(
                (CRMLead.status == "converted") | (CRMLead.pipeline_stage == "Won"),
                CRMLead.updated_at >= start_utc,
                CRMLead.updated_at < end_utc,
            ).count()
            lost = q_leads.filter(
                (CRMLead.status == "lost") | (CRMLead.pipeline_stage == "Lost"),
                CRMLead.updated_at >= start_utc,
                CRMLead.updated_at < end_utc,
            ).count()
            quotes_period = db.query(CRMQuotation).filter(
                CRMQuotation.tenant_id == tenant_id,
                CRMQuotation.created_at >= start_utc,
                CRMQuotation.created_at < end_utc,
            ).count()
            overdue_followups = db.query(CRMFollowUp).filter(
                CRMFollowUp.tenant_id == tenant_id,
                CRMFollowUp.status.in_(["pending", "scheduled", "open"]),
                CRMFollowUp.due_date < now_utc,
            ).count()
            attention_leads = q_leads.filter(
                CRMLead.status.in_(["active", "open"]),
                CRMLead.pipeline_stage.notin_(["Won", "Lost"]),
                CRMLead.next_follow_up_at.isnot(None),
                CRMLead.next_follow_up_at <= now_utc,
            ).count()
            sections.append(
                DepartmentReportSection(
                    department="crm_sales",
                    label="CRM & Sales",
                    pending_count=overdue_followups + attention_leads,
                    metrics=[
                        ReportMetricItem(key="new_leads", label="New Leads (Period)", value=new_leads),
                        ReportMetricItem(key="qualified_leads", label="Active Qualified Pipeline", value=qualified),
                        ReportMetricItem(key="quotations_generated", label="Quotations Generated (Period)", value=quotes_period),
                        ReportMetricItem(key="converted_leads", label="Converted Leads (Period)", value=converted),
                        ReportMetricItem(key="lost_leads", label="Lost Leads (Period)", value=lost),
                        ReportMetricItem(key="overdue_followups", label="Overdue Follow-ups", value=overdue_followups),
                        ReportMetricItem(key="leads_requiring_attention", label="Leads Needing Follow-up", value=attention_leads),
                    ],
                    highlights=[
                        f"{new_leads} new lead(s) & {quotes_period} quotation(s) in period; {overdue_followups} overdue follow-up(s).",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI CRM error: %s", e)
            errors.append(DataSourceError(department="crm_sales", error=str(e)))
            sections.append(DepartmentReportSection(department="crm_sales", label="CRM & Sales", available=False, error=str(e)))

    # 5. Pickup & Operations
    if can_access_department(user, "pickup"):
        try:
            q_p = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
            if hub_id is not None:
                q_p = q_p.filter(Shipment.hub_id == hub_id)
            pending_pickups = q_p.filter(Shipment.status.in_(["booked", "pending", "confirmed"])).count()
            unassigned_pickups = q_p.filter(Shipment.status.in_(["booked", "pending", "confirmed"]), Shipment.assigned_rider_id.is_(None)).count()
            failed_pickups = q_p.filter(Shipment.status == "pickup_failed").count()
            pending_dispatches = q_p.filter(Shipment.status.in_(["picked_up", "received_hub"])).count()
            on_duty_riders = db.query(User).filter(
                User.tenant_id == tenant_id,
                User.role.in_(["pickup_executive", "driver"]),
                User.is_active.is_(True),
                User.is_on_duty.is_(True),
            )
            if hub_id is not None:
                on_duty_riders = on_duty_riders.filter(User.hub_id == hub_id)
            riders_avail = on_duty_riders.count()
            sections.append(
                DepartmentReportSection(
                    department="pickup_operations",
                    label="Pickup & Operations",
                    pending_count=unassigned_pickups + failed_pickups,
                    metrics=[
                        ReportMetricItem(key="pending_pickups", label="Pending Pickups", value=pending_pickups),
                        ReportMetricItem(key="unassigned_pickups", label="Unassigned Pickups", value=unassigned_pickups),
                        ReportMetricItem(key="failed_pickups", label="Failed Pickups", value=failed_pickups),
                        ReportMetricItem(key="on_duty_riders", label="On-Duty Riders Available", value=riders_avail),
                        ReportMetricItem(key="pending_dispatches", label="Awaiting Dispatch", value=pending_dispatches),
                    ],
                    highlights=[
                        f"{unassigned_pickups} unassigned pickup(s) out of {pending_pickups} pending; {riders_avail} on-duty rider(s).",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Pickup error: %s", e)
            errors.append(DataSourceError(department="pickup_operations", error=str(e)))
            sections.append(DepartmentReportSection(department="pickup_operations", label="Pickup & Operations", available=False, error=str(e)))

    # 6. Hub Operations
    if can_access_department(user, "hub"):
        try:
            q_h = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
            if hub_id is not None:
                q_h = q_h.filter(Shipment.hub_id == hub_id)
            parcels_received = q_h.filter(Shipment.status == "received_hub").count()
            pending_inbound = q_h.filter(Shipment.status == "picked_up").count()
            q_man = db.query(Manifest).filter(Manifest.tenant_id == tenant_id)
            if hub_id is not None:
                q_man = q_man.filter(Manifest.hub_id == hub_id)
            pending_manifests = q_man.filter(Manifest.status.in_(["draft", "pending", "open"])).count()
            dispatched_manifests = q_man.filter(Manifest.status.in_(["dispatched", "closed"]), Manifest.created_at >= start_utc, Manifest.created_at < end_utc).count()
            active_hubs = db.query(Hub).filter(Hub.tenant_id == tenant_id, Hub.is_active.is_(True)).count()
            unrec_hub_cash = (
                db.query(CashTransaction)
                .join(Shipment, CashTransaction.shipment_id == Shipment.id)
                .filter(Shipment.tenant_id == tenant_id, CashTransaction.is_reconciled.is_(False))
            )
            if hub_id is not None:
                unrec_hub_cash = unrec_hub_cash.filter(Shipment.hub_id == hub_id)
            unrec_count = unrec_hub_cash.count()
            sections.append(
                DepartmentReportSection(
                    department="hub_operations",
                    label="Hub Operations",
                    pending_count=pending_manifests + unrec_count,
                    metrics=[
                        ReportMetricItem(key="active_hubs", label="Active Hubs", value=active_hubs),
                        ReportMetricItem(key="parcels_received", label="Parcels at Hub", value=parcels_received),
                        ReportMetricItem(key="pending_inbound", label="Pending Inbound Scans (Picked Up)", value=pending_inbound),
                        ReportMetricItem(key="pending_manifests", label="Pending Manifests", value=pending_manifests),
                        ReportMetricItem(key="dispatched_manifests_period", label="Dispatched Manifests (Period)", value=dispatched_manifests),
                        ReportMetricItem(key="unreconciled_cash", label="Unreconciled Cash Entries", value=unrec_count),
                    ],
                    highlights=[
                        f"{parcels_received} parcel(s) at hub, {pending_manifests} pending manifest(s), {pending_inbound} awaiting inbound scan.",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Hub error: %s", e)
            errors.append(DataSourceError(department="hub_operations", error=str(e)))
            sections.append(DepartmentReportSection(department="hub_operations", label="Hub Operations", available=False, error=str(e)))

    # 7. Customer Support
    if can_access_department(user, "support"):
        try:
            q_s = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id)
            open_tickets = q_s.filter(SupportTicket.status == "open").count()
            critical_tickets = q_s.filter(
                SupportTicket.status.in_(["open", "in_progress", "escalated", "pending"]),
                SupportTicket.priority == "critical",
            ).count()
            unresolved = q_s.filter(SupportTicket.status.in_(["open", "in_progress", "escalated", "pending"])).count()
            escalated = q_s.filter(SupportTicket.status == "escalated").count()
            sections.append(
                DepartmentReportSection(
                    department="customer_support",
                    label="Customer Support",
                    pending_count=unresolved,
                    metrics=[
                        ReportMetricItem(key="open_tickets", label="Open Tickets", value=open_tickets),
                        ReportMetricItem(key="critical_complaints", label="Critical Complaints", value=critical_tickets),
                        ReportMetricItem(key="unresolved_tickets", label="Total Unresolved Tickets", value=unresolved),
                        ReportMetricItem(key="escalated_tickets", label="Escalated Tickets", value=escalated),
                    ],
                    highlights=[
                        f"{unresolved} unresolved support ticket(s) ({critical_tickets} critical, {escalated} escalated).",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Support error: %s", e)
            errors.append(DataSourceError(department="customer_support", error=str(e)))
            sections.append(DepartmentReportSection(department="customer_support", label="Customer Support", available=False, error=str(e)))

    # 8. Marketing
    if can_access_department(user, "marketing"):
        try:
            q_m = db.query(MarketingCampaign).filter(MarketingCampaign.tenant_id == tenant_id)
            drafts = q_m.filter(MarketingCampaign.status == "draft").count()
            pending_app = q_m.filter(MarketingCampaign.status == "pending_approval").count()
            sent_period = q_m.filter(
                MarketingCampaign.status == "sent",
                MarketingCampaign.sent_at.isnot(None),
                MarketingCampaign.sent_at >= start_utc,
                MarketingCampaign.sent_at < end_utc,
            ).count()
            total_recipients_sent = _safe_float(
                sum(
                    c.total_recipients or 0
                    for c in q_m.filter(
                        MarketingCampaign.status == "sent",
                        MarketingCampaign.sent_at.isnot(None),
                        MarketingCampaign.sent_at >= start_utc,
                        MarketingCampaign.sent_at < end_utc,
                    ).all()
                )
            )
            sections.append(
                DepartmentReportSection(
                    department="marketing",
                    label="Marketing",
                    pending_count=drafts + pending_app,
                    metrics=[
                        ReportMetricItem(key="draft_campaigns", label="Draft Campaigns", value=drafts),
                        ReportMetricItem(key="pending_approvals", label="Pending Approval", value=pending_app),
                        ReportMetricItem(key="sent_campaigns_period", label="Sent Campaigns (Period)", value=sent_period),
                        ReportMetricItem(key="recipients_reached_period", label="Campaign Recipients (Period)", value=int(total_recipients_sent)),
                    ],
                    highlights=[
                        f"{drafts} draft and {pending_app} pending-approval campaign(s); {sent_period} sent in period.",
                    ],
                )
            )
        except Exception as e:
            logger.exception("BI Marketing error: %s", e)
            errors.append(DataSourceError(department="marketing", error=str(e)))
            sections.append(DepartmentReportSection(department="marketing", label="Marketing", available=False, error=str(e)))

    return sections, errors


def build_daily_report(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    period: str = "today",
    compare_previous: bool = False,
    now_utc: Optional[datetime.datetime] = None,
) -> DailyReportOut:
    """Build deterministic multi-department report with observations & comparison deltas."""
    now = now_utc or datetime.datetime.utcnow()
    tz_name = resolve_user_timezone(db, user)
    start_utc, end_utc, period_label = period_bounds_utc(period, tz_name, now_utc=now)

    sections, errors = _aggregate_department_metrics(
        db, tenant_id=tenant_id, user=user, start_utc=start_utc, end_utc=end_utc, now_utc=now
    )

    comparison_payload: Optional[Dict[str, Any]] = None
    if compare_previous or period == "today":
        prev_period = "yesterday" if period in ("today", "yesterday") else period
        p_start, p_end, prev_label = period_bounds_utc(prev_period, tz_name, now_utc=now if period == "today" else now - datetime.timedelta(days=1))
        prev_sections, _ = _aggregate_department_metrics(
            db, tenant_id=tenant_id, user=user, start_utc=p_start, end_utc=p_end, now_utc=now
        )
        prev_map = {s.department: {m.key: m.value for m in s.metrics} for s in prev_sections if s.available}
        comp_metrics: Dict[str, Any] = {}
        for sec in sections:
            if not sec.available or sec.department not in prev_map:
                continue
            p_metrics = prev_map[sec.department]
            for m in sec.metrics:
                prev_v = p_metrics.get(m.key)
                if isinstance(m.value, (int, float)) and isinstance(prev_v, (int, float)):
                    m.delta_vs_previous = round(float(m.value) - float(prev_v), 2)
                    comp_metrics[f"{sec.department}.{m.key}"] = {
                        "current": m.value,
                        "previous": prev_v,
                        "delta": m.delta_vs_previous,
                    }
        if compare_previous:
            comparison_payload = {"previous_period": prev_label, "metrics": comp_metrics}

    available_secs = [s for s in sections if s.available]
    top_dept: Optional[str] = None
    total_pending = sum(s.pending_count for s in available_secs)
    if available_secs:
        best = max(available_secs, key=lambda s: s.pending_count)
        if best.pending_count > 0:
            top_dept = f"{best.label} ({best.pending_count})"

    observations: List[str] = []
    rec_actions: List[str] = []
    if top_dept:
        observations.append(f"Highest backlog concentration: {top_dept} out of {total_pending} total departmental pending items.")
    else:
        observations.append("Zero pending departmental items reported across accessible modules.")

    for sec in available_secs:
        if sec.pending_count > 0 and sec.highlights:
            observations.append(f"{sec.label}: {sec.highlights[0]}")

    if errors:
        observations.append(
            f"Warning: {len(errors)} source department(s) failed to report and are marked unavailable instead of zeroed."
        )

    pending_summary = collect_pending_work(db, tenant_id=tenant_id, user=user, limit=5, offset=0, now_utc=now)
    for task in pending_summary.items[:3]:
        rec_actions.append(f"[{task.priority}] {task.title} — {task.recommended_action}")

    return DailyReportOut(
        reporting_period=period_label,
        period_start_utc=start_utc.isoformat(),
        period_end_utc=end_utc.isoformat(),
        timezone=tz_name,
        data_freshness=now.isoformat() + "Z",
        source_departments=[s.department for s in available_secs],
        departments=sections,
        department_with_most_pending_work=top_dept,
        total_pending_work_count=total_pending,
        observations=observations,
        missing_or_unavailable=errors,
        recommended_next_actions=rec_actions,
        comparison=comparison_payload,
    )


def build_overview_kpis(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    now_utc: Optional[datetime.datetime] = None,
) -> OverviewKPIsOut:
    """Fast dashboard overview KPI snapshot scoped to caller role, tenant, and user timezone."""
    now = now_utc or datetime.datetime.utcnow()
    report = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", now_utc=now)
    pending = collect_pending_work(db, tenant_id=tenant_id, user=user, limit=1, offset=0, now_utc=now)

    metric_lookup: Dict[str, Any] = {}
    for sec in report.departments:
        if sec.available:
            for m in sec.metrics:
                metric_lookup[f"{sec.department}.{m.key}"] = m.value

    return OverviewKPIsOut(
        timezone=report.timezone,
        data_freshness=report.data_freshness,
        shipments_today=int(metric_lookup.get("shipments.total_bookings", 0)),
        in_transit_shipments=int(metric_lookup.get("shipments.in_transit", 0)),
        delivered_today=int(metric_lookup.get("shipments.delivered", 0)),
        delayed_shipments=int(metric_lookup.get("shipments.delayed", 0)),
        revenue_today_inr=float(metric_lookup.get("finance.booked_revenue_inr", 0.0)),
        collected_payments_today_inr=float(metric_lookup.get("finance.collected_inr", 0.0)),
        pending_customer_kyc=int(metric_lookup.get("kyc_compliance.pending_customer_kyc", 0)),
        pending_business_verification=int(metric_lookup.get("kyc_compliance.pending_business_verification", 0)),
        overdue_crm_followups=int(metric_lookup.get("crm_sales.overdue_followups", 0)),
        pending_pickups=int(metric_lookup.get("pickup_operations.pending_pickups", 0)),
        open_exceptions=int(metric_lookup.get("shipments.open_exceptions", 0)),
        unreconciled_cash_count=int(metric_lookup.get("finance.unreconciled_cash_count", 0)),
        unreconciled_cash_inr=float(metric_lookup.get("finance.unreconciled_cash_inr", 0.0)),
        pending_invoices=int(metric_lookup.get("finance.outstanding_invoices", 0)),
        open_support_tickets=int(metric_lookup.get("customer_support.unresolved_tickets", 0)),
        total_actionable_tasks=pending.total,
        priority_counts=pending.priority_distribution,
        missing_sources=report.missing_or_unavailable + pending.missing_sources,
    )
