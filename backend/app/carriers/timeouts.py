"""Shared bounded timeout profiles and safe carrier failure mapping."""
import logging
from typing import Literal

import httpx
import requests

from app.core.config import settings
from app.carriers.base import CarrierShipmentResponse

Operation = Literal["auth", "rate", "shipment", "label", "tracking", "health", "billing"]

_READ_TIMEOUTS = {
    "auth": settings.CARRIER_AUTH_READ_TIMEOUT_SECONDS,
    "rate": settings.CARRIER_RATE_READ_TIMEOUT_SECONDS,
    "shipment": settings.CARRIER_SHIPMENT_READ_TIMEOUT_SECONDS,
    "label": settings.CARRIER_LABEL_READ_TIMEOUT_SECONDS,
    "tracking": settings.CARRIER_TRACKING_READ_TIMEOUT_SECONDS,
    "health": settings.CARRIER_HEALTH_READ_TIMEOUT_SECONDS,
    "billing": settings.CARRIER_BILLING_READ_TIMEOUT_SECONDS,
}


def httpx_timeout(operation: Operation) -> httpx.Timeout:
    """Build explicit connect/read/write/pool budgets for HTTPX."""
    read = _READ_TIMEOUTS[operation]
    connect = settings.CARRIER_CONNECT_TIMEOUT_SECONDS
    return httpx.Timeout(connect=connect, read=read, write=min(read, 10.0), pool=connect)


def requests_timeout(operation: Operation) -> tuple[float, float]:
    """Requests uses a (connect, read) tuple rather than HTTPX's Timeout type."""
    return settings.CARRIER_CONNECT_TIMEOUT_SECONDS, _READ_TIMEOUTS[operation]


def log_carrier_failure(logger: logging.Logger, carrier: str, operation: str, exc: Exception, *, shipment_id: int | None = None) -> None:
    """Log operational context and exception type only; exception strings may carry URLs or payload data."""
    logger.warning(
        "carrier_request_failed carrier=%s operation=%s failure_type=%s shipment_id=%s",
        carrier, operation, type(exc).__name__, shipment_id if shipment_id is not None else "-",
    )


def pending_shipment(carrier: str) -> CarrierShipmentResponse:
    """Represent a remotely ambiguous create without exposing provider details."""
    return CarrierShipmentResponse(
        success=False, carrier_code=carrier, status="pending_confirmation",
        error_message="Carrier booking outcome is being verified. Do not retry this booking yet.",
        raw_response={"outcome": "unknown", "retry_safe": False}, integration_mode="LIVE",
    )


def shipment_failure(carrier: str, exc: Exception, logger: logging.Logger, *, shipment_id: int | None = None) -> CarrierShipmentResponse:
    """Map failed creates to a safe result; a timeout is uncertain and must never trigger blind retry/fallback."""
    log_carrier_failure(logger, carrier, "create_shipment", exc, shipment_id=shipment_id)
    response = getattr(exc, "response", None)
    status_code = getattr(response, "status_code", None)
    uncertain = not (status_code is not None and 400 <= status_code < 500)
    if uncertain:
        return pending_shipment(carrier)
    return CarrierShipmentResponse(
        success=False,
        carrier_code=carrier,
        status="failed",
        error_message="Carrier booking could not be completed. Contact operations before retrying.",
        raw_response={"outcome": "failed"},
        integration_mode="LIVE",
    )


def rejected_shipment(carrier: str, logger: logging.Logger, *, shipment_id: int | None = None) -> CarrierShipmentResponse:
    """Represent an explicit provider rejection without returning its response body."""
    logger.warning(
        "carrier_request_failed carrier=%s operation=create_shipment outcome=rejected shipment_id=%s",
        carrier, shipment_id if shipment_id is not None else "-",
    )
    return CarrierShipmentResponse(
        success=False, carrier_code=carrier, status="failed",
        error_message="Carrier rejected shipment creation.",
        raw_response={"outcome": "rejected"}, integration_mode="LIVE",
    )
