"""Universal Carrier Layer — Skynet Adapter."""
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
)

logger = logging.getLogger("icms.carrier.skynet")

class SkynetAdapter(CarrierAdapter):
    """Skynet (Skylink) REST API Adapter."""

    BASE_URL = "https://skylink.skynetww.com/docket_api"
    TRACKING_BASE_URL = "https://admin.skylink.skynetww.com/api/tracking_api"

    def __init__(self):
        super().__init__(carrier_code="skynet", display_name="Skynet")
        self._token = None
        self._customer_id = None

    def _get_credentials(self):
        return {
            "email": settings.SKYNET_EMAIL,
            "password": settings.SKYNET_PASSWORD,
        }

    def _authenticate(self):
        """Fetch token and customer_id."""
        if self._token and self._customer_id:
            return self._token, self._customer_id
            
        creds = self._get_credentials()
        if not creds["email"] or not creds["password"]:
            raise Exception("Skynet credentials missing")
            
        payload = {
            "email": creds["email"],
            "password": creds["password"]
        }
        
        resp = httpx.post(
            f"{self.BASE_URL}/get_token",
            json=payload,
            headers={"Content-Type": "application/json"},
            timeout=httpx_timeout("auth"),
        )
        resp.raise_for_status()
        data = resp.json()
        
        if data.get("success"):
            self._token = data["data"].get("token")
            self._customer_id = data["data"].get("customer_id")
            return self._token, self._customer_id
        else:
            raise Exception("Skynet auth failed: " + str(data.get("errors")))

    def get_capabilities(self) -> CarrierCapabilities:
        creds = self._get_credentials()
        has_creds = bool(creds["email"] and creds["password"])
        return CarrierCapabilities(
            quote=False,  # No quoting API provided, fallback to Rate Card
            create_shipment=has_creds,
            generate_label=has_creds,
            tracking=has_creds,
            webhook=False,
            schedule_pickup=False,
            cancel_shipment=False,
            health_check=True,
        )

    def get_credential_status(self) -> CredentialStatus:
        creds = self._get_credentials()
        if creds["email"] and creds["password"]:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        # Skynet API documentation provided does not include a quoting endpoint.
        # Returning None forces the system to use the local Rate Card engine.
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        try:
            token, customer_id = self._authenticate()
            
            payload = {
                "label_no": request.booking_number,
                "tracking_no": request.booking_number,
                "reference_name": request.sender_name[:50],
                "customer_id": int(customer_id) if customer_id else 0,
                "origin_code": request.sender_country[:2].upper(),
                "product_code": "NONDOX" if request.category != "document" else "DOX",
                "destination_code": request.receiver_country[:2].upper(),
                "booking_date": datetime.datetime.utcnow().strftime("%Y-%m-%d"),
                "booking_time": datetime.datetime.utcnow().strftime("%H:%M:%S"),
                "pcs": "1",
                "shipment_value": str(request.declared_value or 10.0),
                "shipment_value_currency": request.currency,
                "actual_weight": str(request.chargeable_weight),
                "shipment_invoice_no": request.booking_number,
                "shipment_invoice_date": datetime.datetime.utcnow().strftime("%Y-%m-%d"),
                "shipment_content": request.item_description or "General Goods",
                "remark": "",
                "entry_type": 2,
                "api_service_code": request.service_code or "SKYNET PREMIUM",
                "new_docket_free_form_invoice": "0",
                "shipper_name": request.sender_name[:50],
                "shipper_company_name": request.sender_name[:50],
                "shipper_contact_no": request.sender_phone[:20],
                "shipper_email": "shipper@example.com",
                "shipper_address_line_1": request.sender_address[:50],
                "shipper_address_line_2": request.sender_address[50:100],
                "shipper_city": request.sender_city[:50],
                "shipper_state": request.sender_state[:50] if request.sender_state else "",
                "shipper_country": request.sender_country[:2].upper(),
                "shipper_zip_code": request.sender_pincode,
                "shipper_gstin_type": "Others",
                "shipper_gstin_no": "NA",
                "consignee_name": request.receiver_name[:50],
                "consignee_company_name": request.receiver_name[:50],
                "consignee_contact_no": request.receiver_phone[:20],
                "consignee_email": "consignee@example.com",
                "consignee_address_line_1": request.receiver_address[:50],
                "consignee_address_line_2": request.receiver_address[50:100],
                "consignee_city": request.receiver_city[:50],
                "consignee_state": request.receiver_state[:50] if request.receiver_state else "",
                "consignee_country": request.receiver_country[:2].upper(),
                "consignee_zip_code": request.receiver_pincode or "",
                "docket_items": [
                    {
                        "actual_weight": str(request.chargeable_weight),
                        "length": str(request.length_cm or 10),
                        "width": str(request.width_cm or 10),
                        "height": str(request.height_cm or 10),
                        "number_of_boxes": "1"
                    }
                ]
            }
            
            resp = httpx.post(
                f"{self.BASE_URL}/create_docket",
                json=payload,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {token}"
                },
                timeout=httpx_timeout("shipment"),
            )
            resp.raise_for_status()
            data = resp.json()
            
            if data.get("success"):
                awb = data.get("data", {}).get("tracking_no", request.booking_number)
                label_url = data.get("data", {}).get("label_url")
                
                return CarrierShipmentResponse(
                    success=True,
                    carrier_code="skynet",
                    carrier_shipment_id=awb,
                    carrier_awb=awb,
                    service_name="Skynet Express",
                    status="allocated",
                    label_format="pdf",
                    label_url=label_url,
                    raw_response=data,
                )
            else:
                return rejected_shipment("skynet", logger, shipment_id=request.shipment_id)
                
        except Exception as exc:
            return shipment_failure("skynet", exc, logger, shipment_id=request.shipment_id)

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(
            carrier_code="skynet",
            carrier_awb=carrier_awb,
            format=format,
            url=f"https://api.uniex.in/labels/skynet/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        try:
            _, customer_id = self._authenticate()
            resp = httpx.get(
                f"{self.TRACKING_BASE_URL}/get_tracking_data",
                params={
                    "api_company_id": "3",
                    "customer_code": str(customer_id) if customer_id else "T001",
                    "tracking_no": carrier_awb
                },
                timeout=httpx_timeout("tracking"),
            )
            resp.raise_for_status()
            data = resp.json()
            events = []
            
            if data.get("success") and "data" in data:
                tracking_results = data.get("data", [])
                if isinstance(tracking_results, dict) and "tracking_history" in tracking_results:
                    tracking_results = tracking_results["tracking_history"]
                    
                for val in tracking_results:
                    desc = val.get("status", val.get("description", "Update"))
                    events.append(CarrierTrackingEvent(
                        carrier_code="skynet",
                        carrier_awb=carrier_awb,
                        raw_status=desc,
                        canonical_status="in_transit",
                        title=desc,
                        description=desc,
                        location=val.get("location", "Unknown"),
                        timestamp=datetime.datetime.utcnow(),
                        event_hash=str(hash(desc))
                    ))
            return events
        except Exception as carrier_exc:
            log_carrier_failure(logger, "skynet", "tracking", carrier_exc)
            return []

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        status_msg = "Skynet API OK"
        if cred == CredentialStatus.LIVE:
            try:
                self._authenticate()
            except Exception as e:
                log_carrier_failure(logger, "skynet", "health", e)
                status_msg = "Carrier authentication check failed."
                cred = CredentialStatus.UNSUPPORTED
                
        return CarrierHealthStatus(
            carrier_code="skynet",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=status_msg,
        )
