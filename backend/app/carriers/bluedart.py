import logging
from typing import List, Optional

from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CarrierShipmentRequest,
    CarrierShipmentResponse,
    CarrierTrackingResponse,
    CredentialStatus,
)

logger = logging.getLogger("icms.carrier.bluedart")

class BlueDartAdapter(CarrierAdapter):
    carrier_code = "bluedart"
    display_name = "BlueDart"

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
            success=False,
            carrier_awb=carrier_awb,
            carrier_code=self.carrier_code,
            current_status="error",
            events=[],
            error_message="Not implemented",
        )
