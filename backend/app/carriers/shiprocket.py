import logging
import requests
import datetime
from typing import List, Optional

from app.core.config import settings
from .base import (
    CarrierAdapter, CarrierCapabilities, CarrierQuoteRequest, CarrierQuoteResponse,
    CarrierShipmentRequest, CarrierShipmentResponse, CarrierLabelResponse,
    CarrierTrackingEvent, CarrierHealthStatus, CredentialStatus
)

logger = logging.getLogger("icms.carrier.shiprocket")

class ShiprocketAdapter(CarrierAdapter):
    """Universal Carrier Layer — Shiprocket Adapter."""

    def __init__(self):
        super().__init__(carrier_code="shiprocket", display_name="Shiprocket")
        self.base_url = "https://apiv2.shiprocket.in/v1/external"
        
    def _get_token(self) -> Optional[str]:
        if not settings.SHIPROCKET_EMAIL or not settings.SHIPROCKET_PASSWORD:
            return None
        # In a real impl, we'd cache this token in Redis for 9 days.
        try:
            resp = requests.post(f"{self.base_url}/auth/login", json={
                "email": settings.SHIPROCKET_EMAIL,
                "password": settings.SHIPROCKET_PASSWORD
            }, timeout=5)
            if resp.status_code == 200:
                return resp.json().get("token")
        except Exception as e:
            logger.error(f"Shiprocket auth failed: {e}")
        return None

    def get_capabilities(self) -> CarrierCapabilities:
        return CarrierCapabilities(
            rating=True,
            shipping=True,
            tracking=True,
            label_generation=True,
            pickup_scheduling=False
        )

    def get_credential_status(self) -> CredentialStatus:
        if settings.SHIPROCKET_EMAIL and settings.SHIPROCKET_PASSWORD:
            return CredentialStatus.LIVE
        return CredentialStatus.MISSING

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        # Shiprocket requires pickup and delivery pincodes for rating.
        token = self._get_token()
        if not token:
            return None
            
        try:
            headers = {"Authorization": f"Bearer {token}"}
            params = {
                "pickup_postcode": request.origin_postal_code,
                "delivery_postcode": request.destination_postal_code,
                "weight": request.weight_kg,
                "cod": 0
            }
            resp = requests.get(f"{self.base_url}/courier/serviceability/", headers=headers, params=params, timeout=10)
            if resp.status_code == 200:
                data = resp.json()
                if data.get("data", {}).get("available_courier_companies"):
                    cheapest = data["data"]["available_courier_companies"][0]
                    return CarrierQuoteResponse(
                        carrier_name=cheapest.get("courier_name", "Shiprocket"),
                        service_name="Standard",
                        currency="INR",
                        amount=float(cheapest.get("rate", 0)),
                        transit_days=int(cheapest.get("estimated_delivery_days", 3))
                    )
        except Exception as e:
            logger.error(f"Shiprocket rating failed: {e}")
            
        return None

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        token = self._get_token()
        if not token:
            return CarrierShipmentResponse(success=False, error_message="Shiprocket credentials not configured.")
            
        try:
            headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            payload = {
                "order_id": request.booking_number,
                "order_date": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                "pickup_location": "Primary",
                "billing_customer_name": request.recipient_name,
                "billing_last_name": "",
                "billing_address": request.destination_address,
                "billing_city": request.destination_city,
                "billing_pincode": request.destination_postal_code,
                "billing_state": request.destination_country,
                "billing_country": request.destination_country,
                "billing_email": "customer@example.com",
                "billing_phone": request.recipient_phone or "0000000000",
                "shipping_is_billing": True,
                "order_items": [
                    {
                        "name": request.item_description or "General Goods",
                        "sku": "ITEM1",
                        "units": 1,
                        "selling_price": 1
                    }
                ],
                "payment_method": "Prepaid",
                "sub_total": 1,
                "length": request.length_cm or 10,
                "breadth": request.width_cm or 10,
                "height": request.height_cm or 10,
                "weight": request.weight_kg or 0.5
            }
            
            resp = requests.post(f"{self.base_url}/orders/create/addupdate", headers=headers, json=payload, timeout=10)
            data = resp.json()
            
            if resp.status_code == 200 and data.get("order_id"):
                return CarrierShipmentResponse(
                    success=True,
                    carrier_awb=str(data.get("shipment_id", data.get("order_id"))),
                    carrier_name="Shiprocket",
                    label_url=None
                )
            else:
                return CarrierShipmentResponse(success=False, error_message=str(data))
                
        except Exception as e:
            logger.error(f"Shiprocket shipment creation failed: {e}")
            return CarrierShipmentResponse(success=False, error_message=str(e))

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        return CarrierLabelResponse(success=False, error_message="Label generation requires an active AWB assignment in Shiprocket.")

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        token = self._get_token()
        events = []
        if not token:
            return events
            
        try:
            headers = {"Authorization": f"Bearer {token}"}
            resp = requests.get(f"{self.base_url}/courier/track/shipment/{carrier_awb}", headers=headers, timeout=10)
            if resp.status_code == 200:
                data = resp.json()
                track_data = data.get("tracking_data", {})
                if track_data.get("track_status") == 1:
                    track_url = track_data.get("track_url", [])
                    # Track_url isn't an array in Shiprocket, it's a URL, but shipment_track has activities
                    activities = track_data.get("shipment_track_activities", [])
                    for act in activities:
                        try:
                            # 'date' is usually "2023-01-01 10:00:00"
                            dt = datetime.datetime.strptime(act.get("date", ""), "%Y-%m-%d %H:%M:%S")
                        except Exception:
                            dt = datetime.datetime.utcnow()
                        
                        sr_status = act.get("status", "")
                        
                        # Map Shiprocket internal status to UCL status
                        unified_status = "in_transit"
                        if "DELIVERED" in sr_status.upper():
                            unified_status = "delivered"
                        elif "OUT FOR DELIVERY" in sr_status.upper():
                            unified_status = "out_for_delivery"
                        elif "PICKED" in sr_status.upper():
                            unified_status = "picked_up"
                        elif "CANCELLED" in sr_status.upper():
                            unified_status = "cancelled"
                        elif "RTO" in sr_status.upper() or "RETURN" in sr_status.upper():
                            unified_status = "return_to_origin"

                        events.append(CarrierTrackingEvent(
                            timestamp=dt,
                            location=act.get("location", "Transit Hub"),
                            description=act.get("activity", "In Transit"),
                            raw_status=sr_status,
                            unified_status=unified_status
                        ))
        except Exception as e:
            logger.error(f"Shiprocket tracking failed: {e}")
            
        return events

    def health_check(self) -> CarrierHealthStatus:
        if self.get_credential_status() != CredentialStatus.LIVE:
            return CarrierHealthStatus(is_healthy=False, message="Credentials not set")
        token = self._get_token()
        if token:
            return CarrierHealthStatus(is_healthy=True, message="Connected to Shiprocket API")
        return CarrierHealthStatus(is_healthy=False, message="Authentication failed")

def register_adapter(registry):
    registry.register(ShiprocketAdapter())
