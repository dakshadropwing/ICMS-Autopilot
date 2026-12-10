"""Universal Carrier Layer — Centralized Carrier Registry."""
import logging
import copy
from typing import Dict, List, Optional

from app.carriers.aramex import AramexAdapter
from app.carriers.atlantic import AtlanticAdapter
from app.core.config import settings
from app.carriers.timeouts import shipment_failure
from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierHealthStatus,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CarrierShipmentResponse,
    CredentialStatus,
)
from app.carriers.dhl import DHLAdapter
from app.carriers.dpd import DPDAdapter
from app.carriers.fedex import FedExAdapter
from app.carriers.skynet import SkynetAdapter
from app.carriers.test_carrier import TestCarrierAdapter
from app.carriers.ups import UPSAdapter
from app.carriers.shiprocket import ShiprocketAdapter
from app.carriers.dtdc import DTDCAdapter
from app.carriers.bluedart import BlueDartAdapter
from app.carriers.aftership import AfterShipAdapter

logger = logging.getLogger("icms.carrier.registry")


class CarrierRegistry:
    """Centralized Registry managing all Universal Carrier Layer Adapters."""

    def __init__(self):
        self._adapters: Dict[str, CarrierAdapter] = {}
        self._register_default_adapters()

    def _register_default_adapters(self):
        defaults = [
            DHLAdapter(),
            FedExAdapter(),
            UPSAdapter(),
            AramexAdapter(),
            DPDAdapter(),
            AtlanticAdapter(),
            SkynetAdapter(),
            ShiprocketAdapter(),
            DTDCAdapter(),
            BlueDartAdapter(),
            AfterShipAdapter(),
        ]
        if not settings.is_production:
            defaults.append(TestCarrierAdapter())
        for adapter in defaults:
            self.register(adapter)

    def register(self, adapter: CarrierAdapter) -> None:
        """Register or override a carrier adapter."""
        code = adapter.carrier_code.lower().strip()
        self._adapters[code] = adapter
        logger.info(f"Registered carrier adapter: {code} ({adapter.display_name})")

    def unregister(self, carrier_code: str) -> None:
        """Unregister a carrier adapter."""
        code = carrier_code.lower().strip()
        if code in self._adapters:
            del self._adapters[code]
            logger.info(f"Unregistered carrier adapter: {code}")

    def get(self, carrier_code: str) -> Optional[CarrierAdapter]:
        """Retrieve adapter for a given carrier code (case-insensitive)."""
        if not carrier_code:
            return None
        return self._adapters.get(carrier_code.lower().strip())

    def get_for_tenant(self, db, tenant_id: Optional[int], carrier_code: str) -> Optional[CarrierAdapter]:
        """Return a per-request adapter using only this tenant's credential override.

        A platform configured account remains the default when no tenant secret
        is configured. An explicit disabled or malformed tenant override fails
        closed and cannot fall through to another tenant or platform credentials.
        """
        adapter = self.get(carrier_code)
        if not adapter or not tenant_id or adapter.carrier_code not in {"dhl", "fedex", "ups", "aramex"}:
            return adapter

        from app.core.integration_credentials import tenant_carrier_credentials
        exists, enabled, configured, raw = tenant_carrier_credentials(db, tenant_id, adapter.carrier_code)
        if not exists:
            return adapter
        if not enabled or (configured and not raw):
            credentials = {}
        elif not configured:
            return adapter
        elif adapter.carrier_code == "dhl":
            credentials = {
                "api_key": raw.get("api_key", ""),
                "api_secret": raw.get("api_secret", ""),
                "account_number": raw.get("account_number", ""),
            }
        elif adapter.carrier_code == "fedex":
            credentials = {
                "api_key": raw.get("api_key", ""),
                "secret_key": raw.get("api_secret", ""),
                "account_number": raw.get("account_number", ""),
            }
        elif adapter.carrier_code == "ups":
            credentials = {
                "client_id": raw.get("api_key", ""),
                "client_secret": raw.get("api_secret", ""),
                "account_number": raw.get("account_number", ""),
            }
        else:
            credentials = {
                "username": raw.get("api_key", ""),
                "password": raw.get("api_secret", ""),
                "account_number": raw.get("account_number", ""),
                "account_pin": raw.get("account_pin", ""),
                "account_entity": raw.get("account_entity", ""),
                "account_country_code": raw.get("account_country_code", ""),
            }

        scoped = copy.copy(adapter)
        scoped._tenant_credentials = credentials
        return scoped

    def list_carriers(self) -> List[Dict]:
        """Return summary of all registered carriers with dynamic capabilities and status."""
        result = []
        for code, adapter in self._adapters.items():
            caps = adapter.get_capabilities()
            cred_status = adapter.get_credential_status()
            result.append({
                "carrier_code": code,
                "display_name": adapter.display_name,
                "enabled": True,
                "credential_status": cred_status.value,
                "is_live_api_active": (cred_status == CredentialStatus.LIVE),
                "capabilities": caps.dict(),
            })
        return result

    def keys(self):
        return self._adapters.keys()

    def resolve_carrier_code(self, candidate: Optional[str]) -> Optional[str]:
        """Resolve a carrier code from a code, display name, or partial string."""
        if not candidate:
            return None
        c_clean = candidate.strip().lower()
        # 1. Exact match against registered keys
        if c_clean in self._adapters:
            return c_clean
        # 2. Match against display names
        for code, ad in self._adapters.items():
            if ad.display_name.strip().lower() == c_clean:
                return code
        # 3. Substring match
        for code, ad in self._adapters.items():
            if code in c_clean or c_clean in ad.display_name.lower():
                return code
        return None

    def get_quotes_for_all_carriers(self, request: CarrierQuoteRequest, db=None, tenant_id: Optional[int] = None) -> List[CarrierQuoteResponse]:
        """Retrieve normalized quotes from all registered carriers, excluding
        Shiprocket — quotes now come from UniEx's own imported rate cards
        (see app/services/pricing_service.py), not Shiprocket's panel."""
        all_quotes: List[CarrierQuoteResponse] = []

        for code, base_adapter in self._adapters.items():
            adapter = self.get_for_tenant(db, tenant_id, code) if db is not None else base_adapter
            if code == "shiprocket":
                continue

            caps = adapter.get_capabilities()
            if not caps.quote:
                continue

            try:
                q = adapter.get_quote(request)
            except Exception as exc:
                logger.warning("carrier_request_failed carrier=%s operation=rate failure_type=%s", code, type(exc).__name__)
                continue

            if not q:
                continue

            if adapter.get_credential_status() == CredentialStatus.LIVE:
                q.carrier_name = f"{adapter.display_name} (Direct)"

            all_quotes.append(q)

        all_quotes.sort(key=lambda x: x.total_rate)
        return all_quotes

    def create_shipment_with_fallback(
        self,
        carrier_code: str,
        request: "CarrierShipmentRequest",
        fallback_to_shiprocket: bool = False,
        db=None,
        tenant_id: Optional[int] = None,
    ) -> "CarrierShipmentResponse":
        """Book a shipment with the given carrier.

        Primary: direct adapter for carrier_code (when LIVE). Shiprocket is no
        longer used as a fallback — bookings go direct to the vendor whose
        rate card produced the quote, or fall through to a simulated
        allocation so ops flow isn't blocked while direct credentials are
        pending. `fallback_to_shiprocket` is kept only for callers that
        explicitly opt back in.
        """
        from app.carriers.base import CarrierShipmentResponse

        primary = self.get_for_tenant(db, tenant_id, carrier_code) if db is not None else self._adapters.get(carrier_code)
        sr_adapter = self._adapters.get("shiprocket") if fallback_to_shiprocket else None

        def _try(adapter) -> "CarrierShipmentResponse":
            resp = adapter.create_shipment(request)
            return resp

        # Try primary carrier if it supports live create_shipment
        if primary:
            caps = primary.get_capabilities()
            cred = primary.get_credential_status()
            if caps.create_shipment and cred == CredentialStatus.LIVE:
                try:
                    response = _try(primary)
                    if response.success or response.status == "pending_confirmation" or not fallback_to_shiprocket:
                        return response
                except Exception as exc:
                    return shipment_failure(carrier_code, exc, logger, shipment_id=request.shipment_id)

        if sr_adapter:
            try:
                response = _try(sr_adapter)
                return response
            except Exception as exc:
                return shipment_failure("shiprocket", exc, logger, shipment_id=request.shipment_id)

        # Never fabricate mock AWBs when carrier is unconfigured, non-live, or failed.
        if primary is None:
            err_msg = f"Carrier '{carrier_code}' adapter is not registered."
        elif not primary.get_capabilities().create_shipment:
            err_msg = f"Carrier '{carrier_code}' is rate-card / manual only (live shipment creation disabled)."
        else:
            err_msg = f"Carrier '{carrier_code}' credentials are not configured ({primary.get_credential_status().value})."

        logger.warning(
            "Honest carrier failure (no fake AWB generated) carrier=%s shipment_id=%s reason=%s",
            carrier_code, request.shipment_id, err_msg,
        )
        return CarrierShipmentResponse(
            success=False,
            carrier_code=carrier_code,
            carrier_shipment_id="",
            carrier_awb="",
            service_name=primary.display_name if primary else carrier_code.upper(),
            status="error",
            integration_mode="UNAVAILABLE",
            error_message=err_msg,
            raw_response={"outcome": "unavailable", "fake_awb_suppressed": True},
        )

    def health_check_all(self) -> List[CarrierHealthStatus]:
        """Perform health checks across all registered carriers."""
        results = []
        for adapter in self._adapters.values():
            try:
                results.append(adapter.health_check())
            except Exception as exc:
                logger.warning("carrier_request_failed carrier=%s operation=health failure_type=%s", adapter.carrier_code, type(exc).__name__)
                results.append(CarrierHealthStatus(
                    carrier_code=adapter.carrier_code,
                    display_name=adapter.display_name,
                    status=CredentialStatus.UNSUPPORTED,
                    is_live_api_active=False,
                    last_checked_at=datetime.datetime.utcnow(),
                    details="Carrier health check failed.",
                ))
        return results

    def create_shipment_with_carrier_failover(
        self,
        preferred_carriers: List[str],
        request: "CarrierShipmentRequest",
    ) -> "CarrierShipmentResponse":
        """Book a shipment using an ordered list of preferred carriers.

        Tries each carrier in order — if one is down or rejects, moves to the
        next. Falls back to a simulated allocation if all live carriers fail.
        This is the multi-carrier intelligent routing path for tenants with
        configured carrier preference lists (stored in tenant integration overrides).

        Args:
            preferred_carriers: ordered list of carrier codes to try, e.g.
                ["dhl", "fedex", "ups"] — the order encodes the tenant's routing
                preference (cheapest first, fastest first, etc.)
            request: carrier-agnostic shipment request.
        """
        from app.carriers.base import CarrierShipmentResponse

        last_exc: Optional[Exception] = None

        for code in preferred_carriers:
            adapter = self._adapters.get(code.lower().strip())
            if not adapter:
                logger.warning("Preferred carrier '%s' not registered — skipping", code)
                continue

            caps = adapter.get_capabilities()
            cred = adapter.get_credential_status()

            if not caps.create_shipment:
                logger.debug("Carrier '%s' does not support create_shipment — skipping", code)
                continue

            if cred != CredentialStatus.LIVE:
                logger.debug("Carrier '%s' credentials not LIVE — skipping", code)
                continue

            try:
                resp = adapter.create_shipment(request)
                if resp.success:
                    logger.info("Shipment booked via '%s' (failover chain length=%s)", code, len(preferred_carriers))
                    return resp
                if resp.status == "pending_confirmation":
                    return resp
                logger.warning("carrier_request_failed carrier=%s operation=create_shipment outcome=rejected", code)
                last_exc = RuntimeError("Carrier rejected shipment")
            except Exception as exc:
                return shipment_failure(code, exc, logger, shipment_id=request.shipment_id)

        fallback_code = preferred_carriers[0] if preferred_carriers else "uni"
        err_msg = f"All preferred carriers {preferred_carriers} are non-live or unavailable" + (
            f" ({last_exc})" if last_exc else ""
        )
        logger.warning(
            "All preferred carriers %s unavailable (no fake AWB generated): %s",
            preferred_carriers, err_msg,
        )
        return CarrierShipmentResponse(
            success=False,
            carrier_code=fallback_code,
            carrier_shipment_id="",
            carrier_awb="",
            service_name=None,
            status="error",
            integration_mode="UNAVAILABLE",
            error_message=err_msg,
            raw_response={"outcome": "unavailable", "fake_awb_suppressed": True},
        )

    def get_healthy_carriers(self) -> List[str]:
        """Return carrier codes that are currently LIVE and passed their last health check."""
        healthy = []
        for code, adapter in self._adapters.items():
            if code == "shiprocket":
                continue
            try:
                status = adapter.health_check()
                if status.is_live_api_active:
                    healthy.append(code)
            except Exception:
                pass
        return healthy


# Global Registry Singleton
carrier_registry = CarrierRegistry()
