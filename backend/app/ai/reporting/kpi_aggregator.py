"""
Operational and Financial KPI Aggregator for Executive Intelligence.
Extracts 24-hour summary snapshots from the ERP database and active telemetry.
"""
import datetime
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.models.cash import Exception_
from app.models.shipment import Shipment


class DailyKPISnapshot(BaseModel):
    snapshot_date: str
    total_bookings_24h: int = 0
    revenue_inr_24h: float = 0.0
    collected_inr_24h: float = 0.0
    pending_inr_24h: float = 0.0
    total_deliveries_24h: int = 0
    on_time_delivery_rate: float = 100.0
    sla_breaches_count: int = 0
    pickups_scheduled: int = 0
    pickups_completed: int = 0
    pickups_failed: int = 0
    pickup_success_rate: float = 100.0
    active_p1_incidents: int = 0
    top_destinations: List[Dict[str, Any]] = Field(default_factory=list)
    carrier_breakdown: List[Dict[str, Any]] = Field(default_factory=list)


class KPIAggregator:
    """Aggregates executive metrics from database tables."""

    @classmethod
    def aggregate_from_db(
        cls, db: Session, tenant_id: Optional[int] = None, date_str: Optional[str] = None,
    ) -> DailyKPISnapshot:
        """
        Real, tenant-scoped 24h shipment lifecycle and payment totals — no
        hardcoded figures. Where this system genuinely has no reliable
        signal for a metric (e.g. a promised-vs-actual delivery SLA), that
        metric is derived from the closest real proxy available (see
        on_time_delivery_rate below) rather than a fabricated constant.
        """
        date_str = date_str or datetime.date.today().isoformat()
        window_start = datetime.datetime.utcnow() - datetime.timedelta(hours=24)

        query = db.query(Shipment).filter(Shipment.created_at >= window_start)
        if tenant_id is not None:
            query = query.filter(Shipment.tenant_id == tenant_id)
        shipments = query.all()

        total_bookings = len(shipments)
        revenue = sum(s.total_price or 0.0 for s in shipments)
        collected = sum(s.total_price or 0.0 for s in shipments if (s.payment_status or "") == "paid")
        pending = revenue - collected

        delivered_shipments = [s for s in shipments if s.status == "delivered"]
        delivered = len(delivered_shipments)
        pickups_sched = sum(1 for s in shipments if s.status in ("booked", "pickup_assigned"))
        pickups_comp = sum(1 for s in shipments if s.status not in ("booked", "pickup_assigned", "cancelled"))
        pickups_fail = sum(1 for s in shipments if s.status == "ndr")

        pickup_rate = round((pickups_comp / pickups_sched * 100.0) if pickups_sched > 0 else 100.0, 1)

        # Real proxy for "on time": of delivered shipments in-window, the
        # share that never had an open exception raised against them (NDR,
        # damage, etc.) — this system has no promised-vs-actual delivery
        # timestamp pair to compute a true SLA rate from, so this is the
        # closest honest signal rather than a fabricated percentage.
        if delivered_shipments:
            delivered_ids = [s.id for s in delivered_shipments]
            exception_shipment_ids = {
                row[0] for row in db.query(Exception_.shipment_id)
                .filter(Exception_.shipment_id.in_(delivered_ids))
                .distinct()
                .all()
            }
            clean_deliveries = sum(1 for sid in delivered_ids if sid not in exception_shipment_ids)
            on_time_rate = round((clean_deliveries / len(delivered_ids)) * 100.0, 1)
        else:
            on_time_rate = 100.0

        exception_query = db.query(Exception_).join(Shipment, Exception_.shipment_id == Shipment.id).filter(
            Shipment.created_at >= window_start, Exception_.status == "open",
        )
        if tenant_id is not None:
            exception_query = exception_query.filter(Shipment.tenant_id == tenant_id)
        open_exceptions = exception_query.all()
        sla_breaches = len(open_exceptions)
        p1_incidents = sum(1 for e in open_exceptions if e.severity == "high")

        # Destination distribution
        dest_counts: Dict[str, int] = {}
        for s in shipments:
            c = getattr(s, "receiver_country", "Unknown") or "Unknown"
            dest_counts[c] = dest_counts.get(c, 0) + 1

        top_dests = [{"country": k, "count": v} for k, v in sorted(dest_counts.items(), key=lambda x: x[1], reverse=True)[:5]]

        # Real carrier split from each shipment's own courier_name — never a
        # fabricated fixed DHL/FedEx breakdown.
        carrier_counts: Dict[str, int] = {}
        carrier_delivered: Dict[str, int] = {}
        for s in shipments:
            name = s.courier_name or "Unassigned"
            carrier_counts[name] = carrier_counts.get(name, 0) + 1
            if s.status == "delivered":
                carrier_delivered[name] = carrier_delivered.get(name, 0) + 1
        carrier_breakdown = [
            {
                "carrier": name,
                "count": count,
                "on_time_pct": round((carrier_delivered.get(name, 0) / count) * 100.0, 1) if count else 0.0,
            }
            for name, count in sorted(carrier_counts.items(), key=lambda x: x[1], reverse=True)
        ]

        return DailyKPISnapshot(
            snapshot_date=date_str,
            total_bookings_24h=total_bookings,
            revenue_inr_24h=round(revenue, 2),
            collected_inr_24h=round(collected, 2),
            pending_inr_24h=round(pending, 2),
            total_deliveries_24h=delivered,
            on_time_delivery_rate=on_time_rate,
            sla_breaches_count=sla_breaches,
            pickups_scheduled=pickups_sched,
            pickups_completed=pickups_comp,
            pickups_failed=pickups_fail,
            pickup_success_rate=pickup_rate,
            active_p1_incidents=p1_incidents,
            top_destinations=top_dests,
            carrier_breakdown=carrier_breakdown,
        )

    @classmethod
    def create_synthetic_snapshot(cls, date_str: str = "2026-08-29", **overrides) -> DailyKPISnapshot:
        """Utility for testing or standalone reporting runs."""
        data = {
            "snapshot_date": date_str,
            "total_bookings_24h": 42,
            "revenue_inr_24h": 325400.0,
            "collected_inr_24h": 298000.0,
            "pending_inr_24h": 27400.0,
            "total_deliveries_24h": 38,
            "on_time_delivery_rate": 97.4,
            "sla_breaches_count": 1,
            "pickups_scheduled": 45,
            "pickups_completed": 43,
            "pickups_failed": 2,
            "pickup_success_rate": 95.5,
            "active_p1_incidents": 0,
            "top_destinations": [
                {"country": "United States", "count": 22},
                {"country": "United Kingdom", "count": 10},
                {"country": "United Arab Emirates", "count": 6},
            ],
            "carrier_breakdown": [
                {"carrier": "DHL", "count": 25, "on_time_pct": 98.0},
                {"carrier": "FedEx", "count": 12, "on_time_pct": 96.0},
            ],
        }
        data.update(overrides)
        return DailyKPISnapshot(**data)
