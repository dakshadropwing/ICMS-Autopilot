import pytest
from app.ai.reporting.kpi_aggregator import KPIAggregator, DailyKPISnapshot
from app.ai.reporting.narrative_generator import ExecutiveNarrativeGenerator
from app.ai.reporting.daily_brief import DailyCEOReportGenerator, DailyBriefReport


def test_kpi_aggregator_db_session(db_session, sample_shipment):
    """Test aggregation directly from SQLAlchemy test DB."""
    kpis = KPIAggregator.aggregate_from_db(db_session, date_str="2026-08-29")

    assert isinstance(kpis, DailyKPISnapshot)
    assert kpis.total_bookings_24h >= 1
    assert kpis.revenue_inr_24h >= 2500.0


def test_executive_narrative_and_multi_format_brief():
    """Test synthesis of CEO narrative and HTML/WhatsApp outputs."""
    snapshot = KPIAggregator.create_synthetic_snapshot(
        total_bookings_24h=50,
        revenue_inr_24h=450000.0,
        collected_inr_24h=420000.0,
        on_time_delivery_rate=98.0,
        active_p1_incidents=0,
    )
    narrative = ExecutiveNarrativeGenerator.generate_narrative(snapshot)
    assert "₹450,000.00" in narrative
    assert "98.0%" in narrative

    report = DailyCEOReportGenerator.generate_report(snapshot=snapshot)
    assert isinstance(report, DailyBriefReport)
    assert "<html" in report.html_email
    assert "₹450,000" in report.whatsapp_summary
    assert len(report.whatsapp_summary) < 500
