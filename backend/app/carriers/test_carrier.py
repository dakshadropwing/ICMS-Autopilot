"""Universal Carrier Layer — Test Carrier Adapter (Extensibility Verification)."""
import datetime
import hashlib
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


class TestCarrierAdapter(CarrierAdapter):
    """Extensibility Test Adapter with partial capabilities."""

    def __init__(self):
        super().__init__(carrier_code="test_carrier", display_name="Test Carrier Express")

    def get_capabilities(self) -> CarrierCapabilities:
        return CarrierCapabilities(
            quote=True,
            create_shipment=False,
            generate_label=False,
            tracking=True,
            webhook=False,
            schedule_pickup=False,
            cancel_shipment=False,
            health_check=True,
        )

    def get_credential_status(self) -> CredentialStatus:
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        base_rate = round(request.weight_kg * 550.0 + 300.0, 2)
        fuel_surcharge = round(base_rate * 0.15, 2)
        gst = round((base_rate + fuel_surcharge) * 0.18, 2)
        total_rate = round(base_rate + fuel_surcharge + gst, 2)

        return CarrierQuoteResponse(
            carrier_code="test_carrier",
            carrier_name="Test Carrier Express",
            service_code="TEST_STANDARD",
            service_name="Test Standard Express",
            base_rate=base_rate,
            fuel_surcharge=fuel_surcharge,
            gst=gst,
            total_rate=total_rate,
            currency="INR",
            estimated_days="3-6 business days",
            source=QuoteSource.RATE_CARD,
            capabilities=self.get_capabilities(),
        )

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        return CarrierShipmentResponse(
            success=False,
            carrier_code="test_carrier",
            carrier_shipment_id="",
            carrier_awb="",
            service_name="Test Standard Express",
            error_message="Shipment creation is not supported by Test Carrier",
        )

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="test_carrier",
            carrier_awb=carrier_awb,
            format=format,
            content=None,
            url=None,
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        now = datetime.datetime.utcnow()
        return [
            CarrierTrackingEvent(
                carrier_code="test_carrier",
                carrier_awb=carrier_awb,
                raw_status="Test checkpoint logged",
                canonical_status="in_transit",
                title="In Transit",
                description="Package moving via Test Carrier network.",
                location="Test Hub",
                timestamp=now,
                event_hash=hashlib.sha256(f"test_carrier|{carrier_awb}|{now.isoformat()}".encode("utf-8")).hexdigest(),
            ),
        ]

    def health_check(self) -> CarrierHealthStatus:
        return CarrierHealthStatus(
            carrier_code="test_carrier",
            display_name=self.display_name,
            status=CredentialStatus.RATE_CARD_ONLY,
            is_live_api_active=False,
            last_checked_at=datetime.datetime.utcnow(),
            details="Test Carrier Extensibility Adapter Active.",
        )
