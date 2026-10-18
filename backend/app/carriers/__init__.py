"""Universal Carrier Layer Package."""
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
from app.carriers.registry import CarrierRegistry, carrier_registry

__all__ = [
    "CarrierAdapter",
    "CarrierCapabilities",
    "CarrierHealthStatus",
    "CarrierLabelResponse",
    "CarrierQuoteRequest",
    "CarrierQuoteResponse",
    "CarrierShipmentRequest",
    "CarrierShipmentResponse",
    "CarrierTrackingEvent",
    "CredentialStatus",
    "QuoteSource",
    "CarrierRegistry",
    "carrier_registry",
]


# Auto-register adapters
try:
    from app.carriers.shiprocket import register_adapter as register_shiprocket
    register_shiprocket(carrier_registry)
except Exception as e:
    import logging
    logging.getLogger("icms.carrier.init").warning(f"Could not load Shiprocket adapter: {e}")
