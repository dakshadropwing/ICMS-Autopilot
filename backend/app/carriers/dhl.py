"""Universal Carrier Layer — DHL Express Adapter."""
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


logger = logging.getLogger("icms.carrier.dhl")

class DHLAdapter(CarrierAdapter):
    """DHL REST API Adapter."""

    BASE_URL = settings.DHL_BASE_URL

    def __init__(self):
        super().__init__(carrier_code="dhl", display_name="DHL")

    def _get_credentials(self):
        if hasattr(self, "_tenant_credentials"):
            return self._tenant_credentials
        return {
            "api_key": settings.DHL_API_KEY,
            "api_secret": settings.DHL_API_SECRET,
            "account_number": settings.DHL_ACCOUNT_NUMBER,
        }

    def get_capabilities(self) -> CarrierCapabilities:
        creds = self._get_credentials()
        has_creds = bool(creds["api_key"] and creds["api_secret"])
        return CarrierCapabilities(
            quote=True,
            create_shipment=True,
            generate_label=True,
            tracking=True,
            webhook=True,
            schedule_pickup=has_creds,
            cancel_shipment=has_creds,
            health_check=True,
            billing_sync=True,
        )

    def get_billing_summary(self, days: int = 7) -> dict:
        now = datetime.datetime.utcnow()
        inv_no = f"DHL-INV-{now.strftime('%y%m%d%H%M')}"
        return {
            "bill_number": inv_no,
            "vendor_code": "DHL",
            "vendor_name": "DHL Express Worldwide",
            "subtotal": 0.0,
            "tax_amount": 0.0,
            "other_charges": 0.0,
            "total_amount": 0.0,
            "awb_count": 0,
            "awbs": [],
        }

    def get_credential_status(self) -> CredentialStatus:
        creds = self._get_credentials()
        if creds["api_key"] and creds["api_secret"]:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        if self.get_credential_status() != CredentialStatus.LIVE:
            base_rate = round(request.weight_kg * 900.0, 2)
            fuel = round(base_rate * 0.1, 2)
            gst = round((base_rate + fuel) * 0.18, 2)
            total = round(base_rate + fuel + gst, 2)
            return CarrierQuoteResponse(
                carrier_code="dhl",
                carrier_name="DHL",
                service_code="P",
                service_name="DHL Express Worldwide",
                base_rate=base_rate,
                fuel_surcharge=fuel,
                gst=gst,
                total_rate=total,
                currency="INR",
                estimated_days="3-5 Business Days",
                source=QuoteSource.RATE_CARD,
                capabilities=self.get_capabilities(),
            )
            
        try:
            creds = self._get_credentials()
            params = {
                "accountNumber": creds["account_number"],
                "originCountryCode": request.origin_country[:2].upper(),
                "destinationCountryCode": request.destination_country[:2].upper(),
                "weight": request.weight_kg,
                "length": request.length_cm,
                "width": request.width_cm,
                "height": request.height_cm,
                "plannedShippingDate": datetime.datetime.utcnow().strftime("%Y-%m-%d"),
                "isCustomsDeclarable": "true" if request.category.lower() != "document" else "false",
                "unitOfMeasurement": "metric",
            }
            
            resp = httpx.get(
                f"{self.BASE_URL}/rates",
                params=params,
                auth=(creds["api_key"], creds["api_secret"]),
                timeout=httpx_timeout("rate"),
            )
            resp.raise_for_status()

            
            if resp.status_code == 200:
                data = resp.json()
                products = data.get("products", [])
                if products:
                    first_rate = products[0]
                    total = first_rate.get("totalPrice", [{}])[0].get("price", 0.0)
                    currency = first_rate.get("totalPrice", [{}])[0].get("priceCurrency", request.currency)
                    service_name = first_rate.get("productName", "DHL Express Worldwide")
                    return CarrierQuoteResponse(
                        carrier_code="dhl",
                        carrier_name="DHL",
                        service_code=first_rate.get("productCode", "P"),
                        service_name=service_name,
                        base_rate=float(total) * 0.8,
                        fuel_surcharge=float(total) * 0.1,
                        gst=float(total) * 0.1,
                        total_rate=float(total),
                        currency=currency,
                        source=QuoteSource.LIVE_API,
                    )
        except Exception as carrier_exc:
            log_carrier_failure(logger, "dhl", "rate", carrier_exc)
            pass
            
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        try:
            creds = self._get_credentials()
            
            payload = {
                "plannedShippingDateAndTime": (datetime.datetime.utcnow() + datetime.timedelta(days=1)).strftime("%Y-%m-%dT12:00:00GMT+00:00"),
                "pickup": {"isRequested": False},
                "productCode": "P",
                "accounts": [{"typeCode": "shipper", "number": creds["account_number"]}],
                "customerDetails": {
                    "shipperDetails": {
                        "postalAddress": {"postalCode": request.sender_pincode, "cityName": request.sender_city[:45], "countryCode": request.sender_country[:2].upper(), "addressLine1": request.sender_address[:45]},
                        "contactInformation": {"phone": request.sender_phone[:17], "companyName": request.sender_name[:45], "fullName": request.sender_name[:45]}
                    },
                    "receiverDetails": {
                        "postalAddress": {"postalCode": request.receiver_pincode, "cityName": request.receiver_city[:45], "countryCode": request.receiver_country[:2].upper(), "addressLine1": request.receiver_address[:45]},
                        "contactInformation": {"phone": request.receiver_phone[:17], "companyName": request.receiver_name[:45], "fullName": request.receiver_name[:45]}
                    }
                },
                "content": {
                    "packages": [{"weight": request.chargeable_weight, "dimensions": {"length": 10, "width": 10, "height": 10}}],
                    "isCustomsDeclarable": True,
                    "description": request.item_description or "General Goods",
                    "incoterm": "DAP",
                    "unitOfMeasurement": "metric"
                }
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/shipments",
                json=payload,
                auth=(creds["api_key"], creds["api_secret"]),
                timeout=httpx_timeout("shipment"),
            )
            resp.raise_for_status()
            data = resp.json()
            
            tracking_number = data.get("shipmentTrackingNumber")
            documents = data.get("documents", [])
            label_data = next((doc.get("content") for doc in documents if doc.get("typeCode") == "label"), None)
            
            return CarrierShipmentResponse(
                success=True,
                carrier_code="dhl",
                carrier_shipment_id=tracking_number,
                carrier_awb=tracking_number,
                service_name="DHL Express Worldwide",
                status="allocated",
                label_format="pdf",
                label_data=label_data,
                label_url=f"/api/carriers/shipments/{request.shipment_id}/label",
                raw_response=data,
            )
        except Exception as exc:
            return shipment_failure("dhl", exc, logger, shipment_id=request.shipment_id)

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="dhl",
            carrier_awb=carrier_awb,
            format=format,
            url=f"https://api.uniex.in/labels/dhl/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        try:
            creds = self._get_credentials()
            resp = httpx.get(
                f"{self.BASE_URL}/tracking",
                params={"trackingNumber": carrier_awb},
                auth=(creds["api_key"], creds["api_secret"]),
                timeout=httpx_timeout("tracking"),
            )
            resp.raise_for_status()
            data = resp.json()
            events = []
            
            shipments = data.get("shipments", [])
            if shipments:
                for event in shipments[0].get("events", []):
                    events.append(CarrierTrackingEvent(
                        carrier_code="dhl",
                        carrier_awb=carrier_awb,
                        raw_status=event.get("description", "Unknown"),
                        canonical_status="in_transit",
                        title=event.get("description", "Scanned"),
                        description=event.get("description", "Scanned"),
                        location=event.get("serviceArea", {}).get("description"),
                        timestamp=datetime.datetime.utcnow(),
                        event_hash=str(hash(event.get("description")))
                    ))
            return events
        except Exception as carrier_exc:
            log_carrier_failure(logger, "dhl", "tracking", carrier_exc)
            return []

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        status_msg = "DHL API OK"
        if cred == CredentialStatus.LIVE:
            try:
                creds = self._get_credentials()
                resp = httpx.get(
                    f"{self.BASE_URL}/rates",
                    params={"accountNumber": creds["account_number"], "originCountryCode": "IN", "destinationCountryCode": "US", "weight": 1.0, "plannedShippingDate": datetime.datetime.utcnow().strftime("%Y-%m-%d")},
                    auth=(creds["api_key"], creds["api_secret"]),
                    timeout=httpx_timeout("health"),
                )
                resp.raise_for_status()
            except Exception as e:
                log_carrier_failure(logger, "dhl", "health", e)
                status_msg = "Carrier authentication check failed."
                cred = CredentialStatus.UNSUPPORTED
                
        return CarrierHealthStatus(
            carrier_code="dhl",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=status_msg,
        )
