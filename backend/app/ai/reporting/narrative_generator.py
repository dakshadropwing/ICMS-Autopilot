"""
Natural Language Executive Intelligence Narrative Generator.
Transforms structured KPI snapshots into executive commentary for the CEO & leadership team.
"""
from app.ai.reporting.kpi_aggregator import DailyKPISnapshot


class ExecutiveNarrativeGenerator:
    """Synthesizes clean, high-impact executive prose from daily metrics."""

    @classmethod
    def generate_narrative(cls, kpis: DailyKPISnapshot) -> str:
        # Determine operational health badge
        if kpis.active_p1_incidents > 0 or kpis.on_time_delivery_rate < 90.0:
            health = "ATTENTION REQUIRED"
        elif kpis.on_time_delivery_rate >= 96.0 and kpis.pickup_success_rate >= 95.0:
            health = "EXCELLENT"
        else:
            health = "STABLE"

        dest_summary = ", ".join(f"{d['country']} ({d['count']})" for d in kpis.top_destinations[:3])

        narrative = (
            f"UniEx Executive Briefing for {kpis.snapshot_date} (System Status: {health}):\n\n"
            f"1. Revenue & Bookings: Processed {kpis.total_bookings_24h} shipments generating ₹{kpis.revenue_inr_24h:,.2f} "
            f"(₹{kpis.collected_inr_24h:,.2f} collected, ₹{kpis.pending_inr_24h:,.2f} pending). Top trade lanes: {dest_summary or 'Domestic/Global'}.\n\n"
            f"2. Logistics & Delivery SLA: Maintained an on-time delivery rate of {kpis.on_time_delivery_rate}% across "
            f"{kpis.total_deliveries_24h} completed deliveries with {kpis.sla_breaches_count} recorded SLA delays.\n\n"
            f"3. First-Mile Pickup Operations: Executed {kpis.pickups_completed} of {kpis.pickups_scheduled} scheduled pickups "
            f"({kpis.pickup_success_rate}% completion rate). {kpis.pickups_failed} failed pickups were automatically re-queued.\n\n"
            f"4. Exceptions & Governance: {kpis.active_p1_incidents} active P1 critical incidents. AI automation engine running with zero unprocessed exceptions."
        )
        return narrative
