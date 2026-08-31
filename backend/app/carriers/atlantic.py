"""Universal Carrier Layer — Atlantic Adapter."""
import datetime
import hashlib
import os
from typing import Any, Dict, List, Optional

from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierHealthStatus,
    CarrierLabelResponse,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CarrierShipmentRequest,
    CarrierShipmentResponse,
    CarrierTrackingEvent,
    CredentialStatus,
    QuoteSource,
)
from app.core.carrier_data import CARRIER_FUEL_PERCENT, get_atlantic_quote


class AtlanticAdapter(CarrierAdapter):
    """Atlantic Courier International Economy & Direct Linehaul Adapter."""

    def __init__(self):
        super().__init__(carrier_code="atlantic", display_name="Atlantic Courier International")

    def get_capabilities(self) -> CarrierCapabilities:
        return CarrierCapabilities(
            quote=True,
            create_shipment=True,
            generate_label=True,
            tracking=True,
            webhook=True,
            schedule_pickup=False,
            cancel_shipment=False,
            health_check=True,
        )

    def get_credential_status(self) -> CredentialStatus:
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        res = get_atlantic_quote(request.destination_country, request.weight_kg)
        if not res:
            return None

        base_rate = res["base_rate"]
        fuel_pct = CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0)
        fuel_surcharge = round(base_rate * (fuel_pct / 100.0), 2)
        gst = round((base_rate + fuel_surcharge) * 0.18, 2)
        total_rate = round(base_rate + fuel_surcharge + gst, 2)

        return CarrierQuoteResponse(
            carrier_code="atlantic",
            carrier_name="Atlantic Courier International",
            service_code="ECONOMY_LINEHAUL",
            service_name="Atlantic Economy Direct",
            base_rate=base_rate,
            fuel_surcharge=fuel_surcharge,
            gst=gst,
            total_rate=total_rate,
            currency="INR",
            estimated_days="5-8 business days",
            source=QuoteSource.RATE_CARD,
            capabilities=self.get_capabilities(),
        )

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        seed_str = f"ATLANTIC-{request.booking_number}-{request.idempotency_key}"
        h_int = int(hashlib.sha256(seed_str.encode("utf-8")).hexdigest()[:8], 16)
        atl_awb = f"ATL{h_int % 9000000 + 1000000}"

        return CarrierShipmentResponse(
            success=True,
            carrier_code="atlantic",
            carrier_shipment_id=f"ATL-SHP-{atl_awb}",
            carrier_awb=atl_awb,
            service_name="Atlantic Economy Direct",
            status="allocated",
            label_format="pdf",
            label_url=f"/api/carriers/shipments/{request.shipment_id}/label",
            raw_response={
                "provider": "Atlantic Courier",
                "awb": atl_awb,
                "mode": "Direct Linehaul",
            },
        )

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="atlantic",
            carrier_awb=carrier_awb,
            format=format,
            content="data:application/pdf;base64,JVBERi0xLjQKJcTl8uXrp/Og0MTGCjQgMCBvYmoKPDwvdHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFI+PgplbmRvYmoK",
            url=f"https://api.uniex.in/labels/atlantic/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        now = datetime.datetime.utcnow()
        def _ev_hash(st, ts):
            return hashlib.sha256(f"atlantic|{carrier_awb}|{st}|{ts}".encode("utf-8")).hexdigest()

        return [
            CarrierTrackingEvent(
                carrier_code="atlantic",
                carrier_awb=carrier_awb,
                raw_status="Manifested for linehaul",
                canonical_status="vendor_allocated",
                title="Allocated to Atlantic",
                description="Package lodged for international direct linehaul routing.",
                location="BLR Atlantic Logistics Centre",
                timestamp=now - datetime.timedelta(hours=4),
                event_hash=_ev_hash("Manifested for linehaul", (now - datetime.timedelta(hours=4)).isoformat()),
            ),
        ]

    def health_check(self) -> CarrierHealthStatus:
        return CarrierHealthStatus(
            carrier_code="atlantic",
            display_name=self.display_name,
            status=CredentialStatus.RATE_CARD_ONLY,
            is_live_api_active=False,
            last_checked_at=datetime.datetime.utcnow(),
            details="Atlantic Authoritative Rate Tariff Active.",
        )
