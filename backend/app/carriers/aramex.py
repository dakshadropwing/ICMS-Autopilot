"""Universal Carrier Layer — Aramex Adapter."""
import datetime
import logging
import httpx
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.carriers.timeouts import httpx_timeout, log_carrier_failure, shipment_failure, rejected_shipment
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

logger = logging.getLogger("icms.carrier.aramex")

class AramexAdapter(CarrierAdapter):
    """Aramex REST API Adapter."""

    BASE_URL = "https://ws.dev.aramex.net/ShippingAPI.V2"

    def __init__(self):
        super().__init__(carrier_code="aramex", display_name="Aramex")

    def _get_credentials(self):
        if hasattr(self, "_tenant_credentials"):
            return self._tenant_credentials
        return {
            "username": settings.ARAMEX_USERNAME,
            "password": settings.ARAMEX_PASSWORD,
            "account_number": settings.ARAMEX_ACCOUNT_NUMBER,
            "account_pin": settings.ARAMEX_ACCOUNT_PIN,
            "account_entity": settings.ARAMEX_ACCOUNT_ENTITY,
            "account_country_code": settings.ARAMEX_ACCOUNT_COUNTRY_CODE,
        }

    def _get_client_info(self):
        creds = self._get_credentials()
        if not creds["username"] or not creds["password"]:
            raise Exception("Aramex credentials missing")
        return {
            "UserName": creds["username"],
            "Password": creds["password"],
            "Version": "v1.0",
            "AccountNumber": creds["account_number"],
            "AccountPin": creds["account_pin"],
            "AccountEntity": creds["account_entity"],
            "AccountCountryCode": creds["account_country_code"],
        }

    def get_capabilities(self) -> CarrierCapabilities:
        creds = self._get_credentials()
        has_creds = bool(creds["username"] and creds["password"])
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
        if creds["username"] and creds["password"]:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        if self.get_credential_status() != CredentialStatus.LIVE:
            return None
            
        try:
            payload = {
                "ClientInfo": self._get_client_info(),
                "Transaction": {"Reference1": "QuoteRequest"},
                "OriginAddress": {"CountryCode": request.origin_country[:2].upper()},
                "DestinationAddress": {"CountryCode": request.destination_country[:2].upper()},
                "ShipmentDetails": {
                    "PaymentType": "P",
                    "ProductGroup": "EXP",
                    "ProductType": "PPX",
                    "ActualWeight": {"Value": request.weight_kg, "Unit": "KG"},
                    "ChargeableWeight": {"Value": request.weight_kg, "Unit": "KG"},
                    "NumberOfPieces": 1
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/RateCalculator/Service_1_0.svc/json/CalculateRate",
                json=payload,
                headers={"Content-Type": "application/json"},
                timeout=httpx_timeout("rate"),
            )
            resp.raise_for_status()

            
            if resp.status_code == 200:
                data = resp.json()
                if not data.get("HasErrors"):
                    total = data.get("TotalAmount", {}).get("Value", 0.0)
                    currency = data.get("TotalAmount", {}).get("CurrencyCode", request.currency)
                    return CarrierQuoteResponse(
                        carrier_code="aramex",
                        carrier_name="Aramex",
                        service_code="PPX",
                        service_name="Aramex Parcel Express",
                        base_rate=float(total) * 0.8,
                        fuel_surcharge=float(total) * 0.1,
                        gst=float(total) * 0.1,
                        total_rate=float(total),
                        currency=currency,
                        source=QuoteSource.LIVE_API,
                    )
        except Exception as carrier_exc:
            log_carrier_failure(logger, "aramex", "rate", carrier_exc)
            pass
            
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        try:
            payload = {
                "ClientInfo": self._get_client_info(),
                "Transaction": {"Reference1": request.booking_number},
                "Shipments": [
                    {
                        "Reference1": request.booking_number,
                        "Shipper": {
                            "PartyAddress": {"Line1": request.sender_address[:50], "City": request.sender_city[:50], "CountryCode": request.sender_country[:2].upper()},
                            "Contact": {"PersonName": request.sender_name[:50], "CompanyName": request.sender_name[:50], "PhoneNumber1": request.sender_phone[:20]}
                        },
                        "Consignee": {
                            "PartyAddress": {"Line1": request.receiver_address[:50], "City": request.receiver_city[:50], "CountryCode": request.receiver_country[:2].upper()},
                            "Contact": {"PersonName": request.receiver_name[:50], "CompanyName": request.receiver_name[:50], "PhoneNumber1": request.receiver_phone[:20]}
                        },
                        "Details": {
                            "Dimensions": {"Length": 10, "Width": 10, "Height": 10, "Unit": "cm"},
                            "ActualWeight": {"Value": request.chargeable_weight, "Unit": "KG"},
                            "ProductGroup": "EXP",
                            "ProductType": "PPX",
                            "PaymentType": "P",
                            "PaymentOptions": "",
                            "DescriptionOfGoods": request.item_description or "General Goods",
                            "GoodsOriginCountry": request.sender_country[:2].upper(),
                            "NumberOfPieces": 1
                        }
                    }
                ],
                "LabelInfo": {"ReportID": 9729, "ReportType": "URL"}
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/Shipping/Service_1_0.svc/json/CreateShipments",
                json=payload,
                headers={"Content-Type": "application/json"},
                timeout=httpx_timeout("shipment"),
            )
            resp.raise_for_status()
            data = resp.json()
            
            if data.get("HasErrors"):
                return rejected_shipment("aramex", logger, shipment_id=request.shipment_id)
                
            shipment_results = data.get("Shipments", [])
            tracking_number = shipment_results[0].get("ID")
            label_url = shipment_results[0].get("ShipmentLabel", {}).get("LabelURL")
            
            return CarrierShipmentResponse(
                success=True,
                carrier_code="aramex",
                carrier_shipment_id=tracking_number,
                carrier_awb=tracking_number,
                service_name="Aramex Parcel Express",
                status="allocated",
                label_format="pdf",
                label_url=label_url or f"/api/carriers/shipments/{request.shipment_id}/label",
                raw_response=data,
            )
        except Exception as exc:
            return shipment_failure("aramex", exc, logger, shipment_id=request.shipment_id)

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="aramex",
            carrier_awb=carrier_awb,
            format=format,
            url=f"https://api.uniex.in/labels/aramex/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        try:
            payload = {
                "ClientInfo": self._get_client_info(),
                "Transaction": {"Reference1": "Track"},
                "Shipments": [carrier_awb]
            }
            resp = httpx.post(
                f"{self.BASE_URL}/Tracking/Service_1_0.svc/json/TrackShipments",
                json=payload,
                headers={"Content-Type": "application/json"},
                timeout=httpx_timeout("tracking"),
            )
            resp.raise_for_status()
            data = resp.json()
            events = []
            
            if not data.get("HasErrors"):
                tracking_results = data.get("TrackingResults", [])
                if tracking_results:
                    for val in tracking_results[0].get("Value", []):
                        events.append(CarrierTrackingEvent(
                            carrier_code="aramex",
                            carrier_awb=carrier_awb,
                            raw_status=val.get("UpdateDescription", "Unknown"),
                            canonical_status="in_transit",
                            title=val.get("UpdateDescription", "Scanned"),
                            description=val.get("UpdateDescription", "Scanned"),
                            location=val.get("UpdateLocation", "Unknown"),
                            timestamp=datetime.datetime.utcnow(),
                            event_hash=str(hash(val.get("UpdateDescription")))
                        ))
            return events
        except Exception as carrier_exc:
            log_carrier_failure(logger, "aramex", "tracking", carrier_exc)
            return []

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        status_msg = "Aramex API OK"
        if cred == CredentialStatus.LIVE:
            try:
                self._get_client_info()
            except Exception as e:
                log_carrier_failure(logger, "aramex", "health", e)
                status_msg = "Carrier authentication check failed."
                cred = CredentialStatus.UNSUPPORTED
                
        return CarrierHealthStatus(
            carrier_code="aramex",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=status_msg,
        )
