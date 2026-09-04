"""Universal Carrier Layer — Shiprocket Adapter.

Shiprocket REST API v2 (https://apiv2.shiprocket.in/v1/external/)

Capabilities implemented:
  quote            — POST /courier/serviceability/   (live rate from Shiprocket panel)
  create_shipment  — POST /orders/create/adhoc  →  POST /courier/assign/awb/shipment
  generate_label   — POST /courier/generate/label
  tracking         — GET  /courier/track/awb/{awb}
  cancel_shipment  — POST /orders/cancel
  health_check     — auth token round-trip

Token lifecycle:
  Shiprocket tokens are valid for 24 h. We cache them in-process with an
  expiry timestamp and re-authenticate automatically when they expire.

Env vars required:
  SHIPROCKET_EMAIL
  SHIPROCKET_PASSWORD
"""
from __future__ import annotations

import datetime
import hashlib
import logging
import os
import time
from typing import Any, Dict, List, Optional

import httpx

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

logger = logging.getLogger("icms.carrier.shiprocket")

# Country-code helpers (Shiprocket expects ISO 2-letter codes for international)
_COUNTRY_MAP: Dict[str, str] = {
    "india": "IN",
    "united kingdom": "GB",
    "united states": "US",
    "canada": "CA",
    "australia": "AU",
    "germany": "DE",
    "france": "FR",
    "singapore": "SG",
    "united arab emirates": "AE",
    "saudi arabia": "SA",
    "japan": "JP",
    "netherlands": "NL",
    "china": "CN",
    "hong kong": "HK",
    "malaysia": "MY",
    "thailand": "TH",
    "italy": "IT",
    "spain": "ES",
    "belgium": "BE",
    "switzerland": "CH",
    "new zealand": "NZ",
    "south africa": "ZA",
    "kenya": "KE",
    "bangladesh": "BD",
    "sri lanka": "LK",
    "pakistan": "PK",
    "nepal": "NP",
    "maldives": "MV",
}


def _country_iso2(name: str) -> str:
    return _COUNTRY_MAP.get(name.strip().lower(), name.strip().upper()[:2])


# Shiprocket → UniEx canonical status mapping
_STATUS_MAP: Dict[str, str] = {
    "new": "booked",
    "pending": "booked",
    "pickup scheduled": "booked",
    "pickup queued": "booked",
    "ready to ship": "confirmed",
    "picked up": "picked_up",
    "in transit": "in_transit",
    "out for delivery": "out_for_delivery",
    "delivered": "delivered",
    "undelivered": "ndr",
    "ndr": "ndr",
    "cancelled": "cancelled",
    "return initiated": "return_initiated",
    "returned": "returned",
    "lost": "lost",
    "damaged": "damaged",
}


def _canonical(raw: str) -> str:
    return _STATUS_MAP.get(raw.strip().lower(), "in_transit")


class ShiprocketAdapter(CarrierAdapter):
    """Full Shiprocket REST API v2 Adapter."""

    BASE_URL = "https://apiv2.shiprocket.in/v1/external"
    # Token TTL is 24 h — refresh 10 min early to avoid mid-request expiry
    _TOKEN_TTL_SECONDS = 23 * 3600 + 50 * 60

    def __init__(self) -> None:
        super().__init__(carrier_code="shiprocket", display_name="Shiprocket")
        self._token: Optional[str] = None
        self._token_expiry: float = 0.0  # epoch seconds

    # ------------------------------------------------------------------ #
    # Credentials / auth
    # ------------------------------------------------------------------ #

    def _email(self) -> str:
        return (os.getenv("SHIPROCKET_EMAIL") or "").strip()

    def _password(self) -> str:
        return (os.getenv("SHIPROCKET_PASSWORD") or "").strip()

    def _has_creds(self) -> bool:
        return bool(self._email() and self._password())

    def _authenticate(self) -> str:
        """Return a valid Bearer token, re-authenticating if needed."""
        if self._token and time.time() < self._token_expiry:
            return self._token

        if not self._has_creds():
            raise RuntimeError("SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD not set")

        resp = httpx.post(
            f"{self.BASE_URL}/auth/login",
            json={"email": self._email(), "password": self._password()},
            timeout=15.0,
        )
        resp.raise_for_status()
        data = resp.json()
        token = data.get("token")
        if not token:
            raise RuntimeError(f"Shiprocket auth failed: {data}")

        self._token = token
        self._token_expiry = time.time() + self._TOKEN_TTL_SECONDS
        logger.info("Shiprocket token refreshed (valid ~24 h)")
        return token

    def _headers(self) -> Dict[str, str]:
        return {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self._authenticate()}",
        }

    def _get(self, path: str, **kwargs) -> httpx.Response:
        return httpx.get(f"{self.BASE_URL}{path}", headers=self._headers(), timeout=15.0, **kwargs)

    def _post(self, path: str, json: Any) -> httpx.Response:
        return httpx.post(f"{self.BASE_URL}{path}", json=json, headers=self._headers(), timeout=20.0)

    # ------------------------------------------------------------------ #
    # Base interface
    # ------------------------------------------------------------------ #

    def get_credential_status(self) -> CredentialStatus:
        if self._has_creds():
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def get_capabilities(self) -> CarrierCapabilities:
        live = self._has_creds()
        return CarrierCapabilities(
            quote=live,
            create_shipment=live,
            generate_label=live,
            tracking=live,
            webhook=False,          # Shiprocket webhooks need dashboard setup
            schedule_pickup=live,
            cancel_shipment=live,
            health_check=True,
        )

    # ------------------------------------------------------------------ #
    # Quote helpers
    # ------------------------------------------------------------------ #

    def _serviceability_params(self, request: CarrierQuoteRequest) -> Dict[str, Any]:
        """Build params for the Shiprocket serviceability GET call."""
        is_international = request.destination_country.strip().lower() not in ("india", "in")
        payload: Dict[str, Any] = {
            "weight": round(request.weight_kg, 3),
            "cod": 0,
            "declared_value": int(request.customs_value or 500),
            "pickup_postcode": request.origin_pincode or "600001",
        }
        if is_international:
            payload["is_international"] = 1
            payload["destination_country_code"] = _country_iso2(request.destination_country)
            payload["delivery_postcode"] = request.origin_pincode or "600001"
        else:
            payload["delivery_postcode"] = request.destination_pincode or "110001"
        return payload

    def _fetch_couriers(self, request: CarrierQuoteRequest) -> List[Dict]:
        """Call Shiprocket serviceability and return raw courier list."""
        if not self._has_creds():
            return []
        try:
            resp = self._get("/courier/serviceability/", params=self._serviceability_params(request))
        except Exception as exc:
            logger.warning("Shiprocket serviceability request failed: %s", exc)
            return []
        if not resp.is_success:
            logger.warning("Shiprocket serviceability HTTP %d: %s", resp.status_code, resp.text[:200])
            return []
        data = resp.json()
        return (
            data.get("data", {}).get("available_courier_companies")
            or data.get("available_courier_companies")
            or []
        )

    @staticmethod
    def _courier_to_quote(c: Dict, caps: "CarrierCapabilities") -> CarrierQuoteResponse:
        """Convert a single Shiprocket courier dict to a CarrierQuoteResponse."""
        base = float(c.get("freight_charge", c.get("rate", 0)))
        fuel = float(c.get("fuel_surcharge", 0))
        gst = round((base + fuel) * 0.18, 2)
        total = round(base + fuel + gst, 2)
        eta = c.get("estimated_delivery_days") or c.get("etd") or "3-7"
        courier_name = c.get("courier_name", "Shiprocket")
        service_code = f"SR_{c.get('courier_company_id', 'STD')}"
        return CarrierQuoteResponse(
            carrier_code="shiprocket",
            carrier_name=f"{courier_name} (via Shiprocket)",
            service_code=service_code,
            service_name=courier_name,
            base_rate=base,
            fuel_surcharge=fuel,
            gst=gst,
            total_rate=total,
            currency="INR",
            estimated_days=f"{eta} business days" if str(eta).isdigit() else str(eta),
            source=QuoteSource.LIVE_API,
            integration_mode="LIVE",
            capabilities=caps,
        )

    # ------------------------------------------------------------------ #
    # Quote — single (cheapest)
    # ------------------------------------------------------------------ #

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        """Return the cheapest Shiprocket courier for this route."""
        couriers = self._fetch_couriers(request)
        if not couriers:
            logger.info("Shiprocket: no couriers available for %s→%s",
                        request.origin_pincode, request.destination_country)
            return None
        best = min(couriers, key=lambda c: float(c.get("freight_charge", c.get("rate", 9999))))
        return self._courier_to_quote(best, self.get_capabilities())

    # ------------------------------------------------------------------ #
    # Quote — all sub-carriers (used by registry for full comparison)
    # ------------------------------------------------------------------ #

    def get_all_quotes(self, request: CarrierQuoteRequest) -> List[CarrierQuoteResponse]:
        """Return ALL Shiprocket couriers for this route, sorted by price."""
        couriers = self._fetch_couriers(request)
        if not couriers:
            return []
        caps = self.get_capabilities()
        quotes = [self._courier_to_quote(c, caps) for c in couriers]
        quotes.sort(key=lambda q: q.total_rate)
        logger.info("Shiprocket: %d courier options for %s→%s",
                    len(quotes), request.origin_pincode, request.destination_country)
        return quotes

    # ------------------------------------------------------------------ #
    # Create shipment
    # ------------------------------------------------------------------ #

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        """Create a Shiprocket order and assign AWB in two steps."""
        if not self._has_creds():
            return CarrierShipmentResponse(
                success=False,
                carrier_code="shiprocket",
                carrier_shipment_id="",
                carrier_awb="",
                service_name="Shiprocket",
                status="error",
                error_message="SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD not configured",
            )

        # Step 1: Create order
        order_payload: Dict[str, Any] = {
            "order_id": request.booking_number,
            "order_date": datetime.datetime.utcnow().strftime("%Y-%m-%d %H:%M"),
            "pickup_location": "Primary",  # configured in Shiprocket panel
            "billing_customer_name": request.sender_name,
            "billing_last_name": "",
            "billing_address": request.sender_address,
            "billing_city": request.sender_city,
            "billing_pincode": request.sender_pincode,
            "billing_state": request.sender_state or "Tamil Nadu",
            "billing_country": "India",
            "billing_email": "",
            "billing_phone": request.sender_phone.lstrip("+").replace(" ", ""),
            "shipping_is_billing": True,
            "shipping_customer_name": request.receiver_name,
            "shipping_last_name": "",
            "shipping_address": request.receiver_address,
            "shipping_city": request.receiver_city,
            "shipping_pincode": request.receiver_pincode or "000000",
            "shipping_country": _country_iso2(request.receiver_country),
            "shipping_state": request.receiver_state or "",
            "shipping_email": "",
            "shipping_phone": request.receiver_phone.lstrip("+").replace(" ", ""),
            "order_items": [
                {
                    "name": request.item_description or "General Cargo",
                    "sku": request.booking_number,
                    "units": 1,
                    "selling_price": str(int(request.declared_value or 500)),
                }
            ],
            "payment_method": "Prepaid",
            "sub_total": int(request.declared_value or 500),
            "length": int(request.length_cm or 10) if hasattr(request, "length_cm") else 10,
            "breadth": int(request.width_cm or 10) if hasattr(request, "width_cm") else 10,
            "height": int(request.height_cm or 10) if hasattr(request, "height_cm") else 10,
            "weight": round(request.chargeable_weight, 2),
        }

        try:
            resp = self._post("/orders/create/adhoc", order_payload)
        except Exception as exc:
            logger.error("Shiprocket create_order request error: %s", exc)
            return CarrierShipmentResponse(
                success=False, carrier_code="shiprocket",
                carrier_shipment_id="", carrier_awb="", service_name="Shiprocket",
                status="error", error_message=str(exc),
            )

        if not resp.is_success:
            err = resp.text[:300]
            logger.error("Shiprocket create_order HTTP %d: %s", resp.status_code, err)
            return CarrierShipmentResponse(
                success=False, carrier_code="shiprocket",
                carrier_shipment_id="", carrier_awb="", service_name="Shiprocket",
                status="error", error_message=f"HTTP {resp.status_code}: {err}",
            )

        order_data = resp.json()
        shipment_id = str(order_data.get("shipment_id", ""))
        if not shipment_id:
            err = order_data.get("message", str(order_data))
            logger.error("Shiprocket create_order: no shipment_id returned — %s", err)
            return CarrierShipmentResponse(
                success=False, carrier_code="shiprocket",
                carrier_shipment_id="", carrier_awb="", service_name="Shiprocket",
                status="error", error_message=err,
            )

        logger.info("Shiprocket order created: shipment_id=%s booking=%s", shipment_id, request.booking_number)

        # Step 2: Assign AWB (auto-assigns cheapest courier)
        awb_payload = {"shipment_id": [int(shipment_id)]}
        try:
            awb_resp = self._post("/courier/assign/awb/shipment", awb_payload)
        except Exception as exc:
            logger.warning("Shiprocket AWB assignment failed: %s", exc)
            # Return shipment_id even without AWB — can be retried
            return CarrierShipmentResponse(
                success=True, carrier_code="shiprocket",
                carrier_shipment_id=shipment_id, carrier_awb="",
                service_name="Shiprocket", status="allocated",
                integration_mode="LIVE",
                raw_response=order_data,
                error_message=f"AWB assignment error: {exc}",
            )

        awb_data = awb_resp.json()
        awb_number = (
            awb_data.get("awb_assign_status", {}).get("awb_code")
            or awb_data.get("awb_code")
            or awb_data.get("response", {}).get("data", {}).get("awb_code")
            or ""
        )
        courier_name = awb_data.get("courier_name", "Shiprocket")

        logger.info("Shiprocket AWB assigned: awb=%s courier=%s", awb_number, courier_name)

        return CarrierShipmentResponse(
            success=True,
            carrier_code="shiprocket",
            carrier_shipment_id=shipment_id,
            carrier_awb=awb_number,
            service_name=courier_name,
            status="allocated",
            integration_mode="LIVE",
            raw_response={**order_data, **awb_data},
        )

    # ------------------------------------------------------------------ #
    # Label generation
    # ------------------------------------------------------------------ #

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        """Generate shipping label PDF URL from Shiprocket."""
        if not self._has_creds():
            raise RuntimeError("Shiprocket credentials not set")

        # Need the shipment_id from AWB — track to get it
        try:
            track_resp = self._get(f"/courier/track/awb/{carrier_awb}")
            track_data = track_resp.json()
            shipment_id = (
                track_data.get("tracking_data", {}).get("shipment_track_activities", [{}])[0]
                    .get("id")
                or track_data.get("shipment_id")
                or ""
            )
        except Exception:
            shipment_id = ""

        payload = {"shipment_id": [shipment_id] if shipment_id else []}
        try:
            resp = self._post("/courier/generate/label", payload)
            data = resp.json()
            label_url = data.get("label_url") or data.get("url") or ""
        except Exception as exc:
            logger.warning("Shiprocket label generation failed: %s", exc)
            label_url = ""

        return CarrierLabelResponse(
            carrier_code="shiprocket",
            carrier_awb=carrier_awb,
            format="url",
            url=label_url,
        )

    # ------------------------------------------------------------------ #
    # Tracking
    # ------------------------------------------------------------------ #

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        """Fetch tracking events for an AWB from Shiprocket."""
        if not self._has_creds():
            return []

        try:
            resp = self._get(f"/courier/track/awb/{carrier_awb}")
        except Exception as exc:
            logger.warning("Shiprocket track request failed for %s: %s", carrier_awb, exc)
            return []

        if not resp.is_success:
            logger.warning("Shiprocket track HTTP %d for %s", resp.status_code, carrier_awb)
            return []

        data = resp.json()
        activities = (
            data.get("tracking_data", {}).get("shipment_track_activities")
            or data.get("tracking_data", {}).get("track_url")  # external URL only
            or []
        )

        events: List[CarrierTrackingEvent] = []
        for act in activities:
            raw_status = str(act.get("sr-status-label") or act.get("activity") or "")
            location = str(act.get("location") or "")
            date_str = str(act.get("date") or act.get("updated_at") or "")

            try:
                ts = datetime.datetime.strptime(date_str[:19], "%Y-%m-%d %H:%M:%S")
            except Exception:
                ts = datetime.datetime.utcnow()

            canonical = _canonical(raw_status)
            event_hash = hashlib.md5(
                f"{carrier_awb}|{raw_status}|{date_str}|{location}".encode()
            ).hexdigest()

            events.append(
                CarrierTrackingEvent(
                    carrier_code="shiprocket",
                    carrier_awb=carrier_awb,
                    raw_status=raw_status,
                    canonical_status=canonical,
                    title=raw_status.title() or canonical.replace("_", " ").title(),
                    description=f"{raw_status} — {location}" if location else raw_status,
                    location=location or None,
                    timestamp=ts,
                    event_hash=event_hash,
                )
            )

        return sorted(events, key=lambda e: e.timestamp, reverse=True)

    # ------------------------------------------------------------------ #
    # Cancel
    # ------------------------------------------------------------------ #

    def cancel_shipment(self, carrier_awb: str) -> bool:
        """Cancel a Shiprocket shipment by AWB number."""
        if not self._has_creds():
            return False
        try:
            # Shiprocket cancel accepts AWB or order_id
            resp = self._post("/orders/cancel", {"awbs": [carrier_awb]})
            data = resp.json()
            ok = (
                resp.is_success
                and data.get("message", "").lower().find("success") != -1
                or data.get("status") == 1
            )
            if ok:
                logger.info("Shiprocket shipment cancelled: awb=%s", carrier_awb)
            else:
                logger.warning("Shiprocket cancel returned unexpected: %s", data)
            return ok
        except Exception as exc:
            logger.error("Shiprocket cancel error for %s: %s", carrier_awb, exc)
            return False

    # ------------------------------------------------------------------ #
    # Schedule pickup
    # ------------------------------------------------------------------ #

    def schedule_pickup(self, shipment_id: str, pickup_date: str) -> bool:
        """Schedule pickup for a Shiprocket shipment (shipment_id, date YYYY-MM-DD)."""
        if not self._has_creds():
            return False
        try:
            resp = self._post(
                "/courier/generate/pickup",
                {"shipment_id": [int(shipment_id)], "pickup_date": [pickup_date]},
            )
            data = resp.json()
            ok = resp.is_success and "pickup" in str(data).lower()
            if ok:
                logger.info("Shiprocket pickup scheduled: shipment_id=%s date=%s", shipment_id, pickup_date)
            return ok
        except Exception as exc:
            logger.error("Shiprocket schedule_pickup error: %s", exc)
            return False

    # ------------------------------------------------------------------ #
    # Health check
    # ------------------------------------------------------------------ #

    def health_check(self) -> CarrierHealthStatus:
        cred = self.get_credential_status()
        details = "Shiprocket credentials not configured"

        if cred == CredentialStatus.LIVE:
            try:
                self._authenticate()
                details = "Shiprocket API reachable — token OK"
            except Exception as exc:
                details = f"Auth failed: {exc}"
                cred = CredentialStatus.UNSUPPORTED

        return CarrierHealthStatus(
            carrier_code="shiprocket",
            display_name=self.display_name,
            status=cred,
            is_live_api_active=(cred == CredentialStatus.LIVE),
            last_checked_at=datetime.datetime.utcnow(),
            details=details,
        )
