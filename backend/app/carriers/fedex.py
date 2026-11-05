"""Universal Carrier Layer — FedEx Adapter."""
import datetime
import logging
import httpx
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.carriers.timeouts import httpx_timeout, log_carrier_failure, shipment_failure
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


logger = logging.getLogger("icms.carrier.fedex")

class FedExAdapter(CarrierAdapter):
    """FedEx REST API Adapter."""

    BASE_URL = settings.FEDEX_BASE_URL

    def __init__(self):
        super().__init__(carrier_code="fedex", display_name="FedEx")

    def _get_credentials(self):
        if hasattr(self, "_tenant_credentials"):
            return self._tenant_credentials
        return {
            "api_key": settings.FEDEX_API_KEY,
            "secret_key": settings.FEDEX_SECRET_KEY,
            "account_number": settings.FEDEX_ACCOUNT_NUMBER,
        }

    def _get_access_token(self) -> str:
        creds = self._get_credentials()
        if not creds["api_key"] or not creds["secret_key"]:
            raise Exception("FedEx credentials missing")
        
        response = httpx.post(
            f"{self.BASE_URL}/oauth/token",
            data={
                "grant_type": "client_credentials",
                "client_id": creds["api_key"],
                "client_secret": creds["secret_key"]
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=httpx_timeout("auth"),
        )
        response.raise_for_status()
        return response.json().get("access_token")

    def get_capabilities(self) -> CarrierCapabilities:
        creds = self._get_credentials()
        has_creds = bool(creds["api_key"] and creds["secret_key"])
        return CarrierCapabilities(
            quote=True,
            create_shipment=True,
            generate_label=True,
            tracking=True,
            webhook=True,
            schedule_pickup=has_creds,
            cancel_shipment=has_creds,
            health_check=True,
        )

    def get_credential_status(self) -> CredentialStatus:
        creds = self._get_credentials()
        if creds["api_key"] and creds["secret_key"]:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        if self.get_credential_status() != CredentialStatus.LIVE:
            return None # Fallback to rate card upstream if needed
            
        try:
            token = self._get_access_token()
            account = self._get_credentials()["account_number"]
            
            payload = {
                "accountNumber": {"value": account},
                "requestedShipment": {
                    "shipper": {"address": {"countryCode": request.origin_country[:2].upper()}},
                    "recipient": {"address": {"countryCode": request.destination_country[:2].upper()}},
                    "pickupType": "DROPOFF_AT_FEDEX_LOCATION",
                    "rateRequestType": ["ACCOUNT", "LIST"],
                    "requestedPackageLineItems": [{
                        "weight": {"units": "KG", "value": request.weight_kg}
                    }]
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/rate/v1/rates/quotes",
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=httpx_timeout("rate"),
            )
            resp.raise_for_status()

            
            if resp.status_code == 200:
                data = resp.json()
                rates = data.get("output", {}).get("rateReplyDetails", [])
                if rates:
                    first_rate = rates[0]
                    total = first_rate.get("ratedShipmentDetails", [{}])[0].get("totalNetCharge", 0.0)
                    service_name = first_rate.get("serviceType", "FEDEX_INTERNATIONAL_PRIORITY")
                    return CarrierQuoteResponse(
                        carrier_code="fedex",
                        carrier_name="FedEx",
                        service_code=service_name,
                        service_name=service_name,
                        base_rate=float(total) * 0.8,
                        fuel_surcharge=float(total) * 0.1,
                        gst=float(total) * 0.1,
                        total_rate=float(total),
                        currency=request.currency,
                        source=QuoteSource.LIVE_API,
                    )
        except Exception as e:
            log_carrier_failure(logger, "fedex", "rate", e)
            pass # Fall back to returning None
            
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        try:
            token = self._get_access_token()
            account = self._get_credentials()["account_number"]
            
            payload = {
                "accountNumber": {"value": account},
                "requestedShipment": {
                    "shipper": {
                        "contact": {"personName": request.sender_name, "phoneNumber": request.sender_phone},
                        "address": {"streetLines": [request.sender_address], "city": request.sender_city, "countryCode": request.sender_country[:2].upper()}
                    },
                    "recipients": [{
                        "contact": {"personName": request.receiver_name, "phoneNumber": request.receiver_phone},
                        "address": {"streetLines": [request.receiver_address], "city": request.receiver_city, "countryCode": request.receiver_country[:2].upper()}
                    }],
                    "pickupType": "USE_SCHEDULED_PICKUP",
                    "serviceType": "INTERNATIONAL_PRIORITY",
                    "packagingType": "YOUR_PACKAGING",
                    "shippingChargesPayment": {"paymentType": "SENDER"},
                    "labelSpecification": {"imageType": "PDF", "labelStockType": "PAPER_4X6"},
                    "requestedPackageLineItems": [{"weight": {"units": "KG", "value": request.chargeable_weight}}]
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/ship/v1/shipments",
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=httpx_timeout("shipment"),
            )
            resp.raise_for_status()
            data = resp.json()
            
            output = data.get("output", {}).get("transactionShipments", [{}])[0]
            tracking_number = output.get("masterTrackingNumber")
            label_data = output.get("pieceResponses", [{}])[0].get("packageDocuments", [{}])[0].get("encodedLabel")
            
            return CarrierShipmentResponse(
                success=True,
                carrier_code="fedex",
                carrier_shipment_id=output.get("shipmentId", f"FDX-{tracking_number}"),
                carrier_awb=tracking_number,
                service_name="FedEx International Priority",
                status="allocated",
                label_format="pdf",
                label_data=label_data,
                label_url=f"/api/carriers/shipments/{request.shipment_id}/label",
                raw_response=data,
            )
        except Exception as exc:
            return shipment_failure("fedex", exc, logger, shipment_id=request.shipment_id)

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="fedex",
            carrier_awb=carrier_awb,
            format=format,
            url=f"https://api.uniex.in/labels/fedex/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        try:
            token = self._get_access_token()
            payload = {
                "trackingInfo": [
                    {
                        "trackingNumberInfo": {
                            "trackingNumber": carrier_awb
                        }
                    }
                ],
                "includeDetailedScans": True
            }
            resp = httpx.post(
                f"{self.BASE_URL}/track/v1/trackingnumbers",
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=httpx_timeout("tracking"),
            )
            resp.raise_for_status()
            data = resp.json()
            events = []
            
            track_results = data.get("output", {}).get("completeTrackResults", [{}])[0].get("trackResults", [{}])[0]
            for scan in track_results.get("scanEvents", []):
                events.append(CarrierTrackingEvent(
                    carrier_code="fedex",
                    carrier_awb=carrier_awb,
                    raw_status=scan.get("eventDescription", "Unknown"),
                    canonical_status="in_transit",
                    title=scan.get("eventDescription", "Scanned"),
                    description=scan.get("eventDescription", "Scanned"),
                    location=scan.get("scanLocation", {}).get("city"),
                    timestamp=datetime.datetime.utcnow(),
                    event_hash=str(hash(scan.get("eventDescription")))
                ))
            return events
        except Exception as carrier_exc:
            log_carrier_failure(logger, "fedex", "tracking", carrier_exc)
            return []

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        status_msg = "FedEx API OK"
        if cred == CredentialStatus.LIVE:
            try:
                self._get_access_token()
            except Exception as e:
                log_carrier_failure(logger, "fedex", "health", e)
                status_msg = "Carrier authentication check failed."
                cred = CredentialStatus.UNSUPPORTED
                
        return CarrierHealthStatus(
            carrier_code="fedex",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=status_msg,
        )

