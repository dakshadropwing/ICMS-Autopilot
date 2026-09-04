import logging
import datetime
from typing import List, Optional

from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CarrierShipmentRequest,
    CarrierShipmentResponse,
    CarrierTrackingResponse,
    CarrierTrackingEvent,
    CarrierLabelResponse,
    CarrierHealthStatus,
    CredentialStatus,
)

logger = logging.getLogger("icms.carrier.bluedart")

class BlueDartAdapter(CarrierAdapter):
    def __init__(self):
        super().__init__(carrier_code="bluedart", display_name="BlueDart")

    def get_credential_status(self) -> CredentialStatus:
        return CredentialStatus.UNSUPPORTED

    def get_capabilities(self) -> CarrierCapabilities:
        return CarrierCapabilities(
            quote=False,
            create_shipment=False,
            tracking=False,
            cancel_shipment=False,
        )

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        return CarrierShipmentResponse(
            success=False,
            carrier_code=self.carrier_code,
            carrier_shipment_id="",
            carrier_awb="",
            service_name=self.display_name,
            status="error",
            error_message="Not implemented",
        )

    def track_shipment(self, carrier_awb: str) -> CarrierTrackingResponse:
        return CarrierTrackingResponse(
            carrier_awb=carrier_awb,
            carrier_code=self.carrier_code,
            current_status="unknown",
            canonical_status="unknown",
            events=[],
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        return []

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code=self.carrier_code,
            carrier_awb=carrier_awb,
            format=format,
            content=None,
            url=None,
        )

    def health_check(self) -> CarrierHealthStatus:
        return CarrierHealthStatus(
            carrier_code=self.carrier_code,
            display_name=self.display_name,
            status=CredentialStatus.UNSUPPORTED,
            is_live_api_active=False,
            last_checked_at=datetime.datetime.utcnow(),
            details="BlueDart integration not implemented",
        )
