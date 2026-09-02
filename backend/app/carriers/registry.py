"""Universal Carrier Layer — Centralized Carrier Registry."""
import logging
from typing import Dict, List, Optional

from app.carriers.aramex import AramexAdapter
from app.carriers.atlantic import AtlanticAdapter
from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierHealthStatus,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CredentialStatus,
)
from app.carriers.dhl import DHLAdapter
from app.carriers.dpd import DPDAdapter
from app.carriers.fedex import FedExAdapter
from app.carriers.skynet import SkynetAdapter
from app.carriers.test_carrier import TestCarrierAdapter
from app.carriers.ups import UPSAdapter
from app.carriers.shiprocket import ShiprocketAdapter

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
            TestCarrierAdapter(),
            ShiprocketAdapter(),
        ]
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

    def get_quotes_for_all_carriers(self, request: CarrierQuoteRequest) -> List[CarrierQuoteResponse]:
        """Retrieve normalized quotes from all registered carriers capable of quoting."""
        quotes: List[CarrierQuoteResponse] = []
        for code, adapter in self._adapters.items():
            caps = adapter.get_capabilities()
            if not caps.quote:
                continue
            try:
                q = adapter.get_quote(request)
                if q:
                    quotes.append(q)
            except Exception as exc:
                logger.warning(f"Failed to fetch quote from carrier '{code}': {exc}")
        # Sort by total rate ascending
        quotes.sort(key=lambda x: x.total_rate)
        return quotes

    def health_check_all(self) -> List[CarrierHealthStatus]:
        """Perform health checks across all registered carriers."""
        results = []
        for adapter in self._adapters.values():
            try:
                results.append(adapter.health_check())
            except Exception as exc:
                logger.error(f"Health check failed for {adapter.carrier_code}: {exc}")
                results.append(CarrierHealthStatus(
                    carrier_code=adapter.carrier_code,
                    display_name=adapter.display_name,
                    status=CredentialStatus.UNSUPPORTED,
                    is_live_api_active=False,
                    last_checked_at=datetime.datetime.utcnow(),
                    details=f"Health check error: {exc}",
                ))
        return results


# Global Registry Singleton
carrier_registry = CarrierRegistry()
