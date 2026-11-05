"""Universal Carrier Layer — UPS Adapter."""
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

logger = logging.getLogger("icms.carrier.ups")

class UPSAdapter(CarrierAdapter):
    """UPS REST API Adapter."""

    BASE_URL = "https://wwwcie.ups.com"

    def __init__(self):
        super().__init__(carrier_code="ups", display_name="UPS")

    def _get_credentials(self):
        if hasattr(self, "_tenant_credentials"):
            return self._tenant_credentials
        return {
            "client_id": settings.UPS_CLIENT_ID,
            "client_secret": settings.UPS_CLIENT_SECRET,
            "account_number": settings.UPS_ACCOUNT_NUMBER,
        }

    def _get_access_token(self) -> str:
        creds = self._get_credentials()
        if not creds["client_id"] or not creds["client_secret"]:
            raise Exception("UPS credentials missing")
        
        response = httpx.post(
            f"{self.BASE_URL}/security/v1/oauth/token",
            data={
                "grant_type": "client_credentials"
            },
            auth=(creds["client_id"], creds["client_secret"]),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=httpx_timeout("auth"),
        )
        response.raise_for_status()
        return response.json().get("access_token")

    def get_capabilities(self) -> CarrierCapabilities:
        creds = self._get_credentials()
        has_creds = bool(creds["client_id"] and creds["client_secret"])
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
        if creds["client_id"] and creds["client_secret"]:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        if self.get_credential_status() != CredentialStatus.LIVE:
            return None
            
        try:
            token = self._get_access_token()
            account = self._get_credentials()["account_number"]
            
            payload = {
                "RateRequest": {
                    "Request": {"TransactionReference": {"CustomerContext": "QuoteRequest"}},
                    "Shipment": {
                        "Shipper": {"ShipperNumber": account, "Address": {"CountryCode": request.origin_country[:2].upper()}},
                        "ShipTo": {"Address": {"CountryCode": request.destination_country[:2].upper()}},
                        "Service": {"Code": "65", "Description": "UPS Saver"},
                        "Package": {
                            "PackagingType": {"Code": "02", "Description": "Package"},
                            "PackageWeight": {"UnitOfMeasurement": {"Code": "KGS"}, "Weight": str(request.weight_kg)}
                        }
                    }
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/api/rating/v1/Shop",
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=httpx_timeout("rate"),
            )
            resp.raise_for_status()

            
            if resp.status_code == 200:
                data = resp.json()
                rated_shipment = data.get("RateResponse", {}).get("RatedShipment", [])
                if isinstance(rated_shipment, list) and rated_shipment:
                    total = rated_shipment[0].get("TotalCharges", {}).get("MonetaryValue", 0.0)
                    return CarrierQuoteResponse(
                        carrier_code="ups",
                        carrier_name="UPS",
                        service_code="65",
                        service_name="UPS Saver",
                        base_rate=float(total) * 0.8,
                        fuel_surcharge=float(total) * 0.1,
                        gst=float(total) * 0.1,
                        total_rate=float(total),
                        currency=request.currency,
                        source=QuoteSource.LIVE_API,
                    )
        except Exception as carrier_exc:
            log_carrier_failure(logger, "ups", "rate", carrier_exc)
            pass
            
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        try:
            token = self._get_access_token()
            account = self._get_credentials()["account_number"]
            
            payload = {
                "ShipmentRequest": {
                    "Request": {"TransactionReference": {"CustomerContext": "CreateShipment"}},
                    "Shipment": {
                        "Shipper": {
                            "Name": request.sender_name[:35],
                            "ShipperNumber": account,
                            "Phone": {"Number": request.sender_phone[:15]},
                            "Address": {"AddressLine": [request.sender_address[:35]], "City": request.sender_city[:30], "CountryCode": request.sender_country[:2].upper()}
                        },
                        "ShipTo": {
                            "Name": request.receiver_name[:35],
                            "Phone": {"Number": request.receiver_phone[:15]},
                            "Address": {"AddressLine": [request.receiver_address[:35]], "City": request.receiver_city[:30], "CountryCode": request.receiver_country[:2].upper()}
                        },
                        "PaymentInformation": {"ShipmentCharge": {"Type": "01", "BillShipper": {"AccountNumber": account}}},
                        "Service": {"Code": "65", "Description": "UPS Saver"},
                        "Package": {
                            "Packaging": {"Code": "02", "Description": "Customer Supplied"},
                            "PackageWeight": {"UnitOfMeasurement": {"Code": "KGS"}, "Weight": str(request.chargeable_weight)}
                        }
                    },
                    "LabelSpecification": {
                        "LabelImageFormat": {"Code": "ZPL"},
                        "HTTPUserAgent": "Mozilla/4.5"
                    }
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/api/shipments/v1/ship",
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=httpx_timeout("shipment"),
            )
            resp.raise_for_status()
            data = resp.json()
            
            results = data.get("ShipmentResponse", {}).get("ShipmentResults", {})
            tracking_number = results.get("ShipmentIdentificationNumber")
            packages = results.get("PackageResults", [])
            label_data = packages[0].get("ShippingLabel", {}).get("GraphicImage") if isinstance(packages, list) and packages else None
            
            return CarrierShipmentResponse(
                success=True,
                carrier_code="ups",
                carrier_shipment_id=tracking_number,
                carrier_awb=tracking_number,
                service_name="UPS Saver",
                status="allocated",
                label_format="zpl",
                label_data=label_data,
                label_url=f"/api/carriers/shipments/{request.shipment_id}/label",
                raw_response=data,
            )
        except Exception as exc:
            return shipment_failure("ups", exc, logger, shipment_id=request.shipment_id)

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="ups",
            carrier_awb=carrier_awb,
            format=format,
            url=f"https://api.uniex.in/labels/ups/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        try:
            token = self._get_access_token()
            resp = httpx.get(
                f"{self.BASE_URL}/api/track/v1/details/{carrier_awb}",
                headers={"Authorization": f"Bearer {token}", "transId": "12345", "transactionSrc": "uniex"},
                timeout=httpx_timeout("tracking"),
            )
            resp.raise_for_status()
            data = resp.json()
            events = []
            
            shipment = data.get("trackResponse", {}).get("shipment", [])
            if shipment:
                for pkg in shipment[0].get("package", []):
                    for act in pkg.get("activity", []):
                        status = act.get("status", {})
                        events.append(CarrierTrackingEvent(
                            carrier_code="ups",
                            carrier_awb=carrier_awb,
                            raw_status=status.get("description", "Unknown"),
                            canonical_status="in_transit",
                            title=status.get("description", "Scanned"),
                            description=status.get("description", "Scanned"),
                            location=act.get("location", {}).get("address", {}).get("city"),
                            timestamp=datetime.datetime.utcnow(),
                            event_hash=str(hash(status.get("description")))
                        ))
            return events
        except Exception as carrier_exc:
            log_carrier_failure(logger, "ups", "tracking", carrier_exc)
            return []

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        status_msg = "UPS API OK"
        if cred == CredentialStatus.LIVE:
            try:
                self._get_access_token()
            except Exception as e:
                log_carrier_failure(logger, "ups", "health", e)
                status_msg = "Carrier authentication check failed."
                cred = CredentialStatus.UNSUPPORTED
                
        return CarrierHealthStatus(
            carrier_code="ups",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=status_msg,
        )
