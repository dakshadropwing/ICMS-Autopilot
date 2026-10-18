"""Universal Carrier Layer — Base Abstract Adapter and Data Models."""
from abc import ABC, abstractmethod
import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class QuoteSource(str, Enum):
    RATE_CARD = "RATE_CARD"
    LIVE_API = "LIVE_API"


class CredentialStatus(str, Enum):
    LIVE = "LIVE"
    IMPLEMENTED = "IMPLEMENTED"
    CREDENTIAL_REQUIRED = "CREDENTIAL_REQUIRED"
    RATE_CARD_ONLY = "RATE_CARD_ONLY"
    UNSUPPORTED = "UNSUPPORTED"


class CarrierCapabilities(BaseModel):
    quote: bool = True
    create_shipment: bool = False
    generate_label: bool = False
    tracking: bool = False
    webhook: bool = False
    schedule_pickup: bool = False
    cancel_shipment: bool = False
    health_check: bool = False
    billing_sync: bool = False


class CarrierQuoteRequest(BaseModel):
    origin_country: str = "India"
    origin_pincode: Optional[str] = None
    destination_country: str
    destination_pincode: Optional[str] = None
    weight_kg: float
    length_cm: Optional[float] = 10.0
    width_cm: Optional[float] = 10.0
    height_cm: Optional[float] = 10.0
    category: str = "parcel"  # document, parcel, medicine, etc.
    customs_value: Optional[float] = None
    currency: str = "INR"


class CarrierQuoteResponse(BaseModel):
    carrier_code: str
    carrier_name: str
    service_code: str
    service_name: str
    base_rate: float
    fuel_surcharge: float
    gst: float
    total_rate: float
    currency: str = "INR"
    estimated_days: str = "3-5 business days"
    source: QuoteSource = QuoteSource.RATE_CARD
    integration_mode: str = "LIVE" # LIVE, MOCK, RATE_CARD
    capabilities: CarrierCapabilities = Field(default_factory=CarrierCapabilities)


class CarrierShipmentRequest(BaseModel):
    shipment_id: int
    booking_number: str
    master_awb: str
    service_code: Optional[str] = None
    sender_name: str
    sender_phone: str
    sender_address: str
    sender_city: str
    sender_state: Optional[str] = None
    sender_pincode: str
    sender_country: str = "India"
    receiver_name: str
    receiver_phone: str
    receiver_address: str
    receiver_city: str
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: str
    actual_weight: float
    volumetric_weight: Optional[float] = 0.0
    chargeable_weight: float
    category: str = "parcel"
    item_description: Optional[str] = None
    declared_value: Optional[float] = 0.0
    currency: str = "INR"
    idempotency_key: str
    boxes: Optional[List[Any]] = None
    items: Optional[List[Any]] = None
    invoice_number: Optional[str] = None


class CarrierShipmentResponse(BaseModel):
    success: bool
    carrier_code: str = ""
    carrier_shipment_id: str = ""
    carrier_awb: str = ""
    service_name: str = ""
    status: str = "allocated"
    label_format: Optional[str] = "pdf"
    label_data: Optional[str] = None
    label_url: Optional[str] = None
    raw_response: Dict[str, Any] = Field(default_factory=dict)
    error_message: Optional[str] = None
    integration_mode: str = "LIVE" # LIVE, MOCK, RATE_CARD


class CarrierLabelResponse(BaseModel):
    carrier_code: str
    carrier_awb: str
    format: str  # pdf, zpl, png, url, base64
    content: Optional[str] = None
    url: Optional[str] = None


class CarrierTrackingEvent(BaseModel):
    carrier_code: str
    carrier_awb: str
    raw_status: str
    canonical_status: str
    title: str
    description: str
    location: Optional[str] = None
    timestamp: datetime.datetime
    event_hash: str


class CarrierTrackingResponse(BaseModel):
    """Response model for carrier tracking calls."""
    carrier_code: str
    carrier_awb: str
    current_status: str
    canonical_status: str
    events: List[CarrierTrackingEvent] = Field(default_factory=list)
    estimated_delivery: Optional[str] = None
    last_updated: Optional[datetime.datetime] = None


class CarrierHealthStatus(BaseModel):
    carrier_code: str
    display_name: str
    status: CredentialStatus
    is_live_api_active: bool
    last_checked_at: datetime.datetime
    details: Optional[str] = None


class CarrierAdapter(ABC):
    """Abstract Base Class for all Carrier Integrations."""

    def __init__(self, carrier_code: str, display_name: str):
        self.carrier_code = carrier_code.lower().strip()
        self.display_name = display_name

    @abstractmethod
    def get_capabilities(self) -> CarrierCapabilities:
        """Returns the capabilities supported by this carrier adapter."""
        pass

    @abstractmethod
    def get_credential_status(self) -> CredentialStatus:
        """Determines if the carrier has live API credentials configured."""
        pass

    @abstractmethod
    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        """Calculates or fetches a quote for this carrier."""
        pass

    @abstractmethod
    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        """Creates a shipment with the carrier and returns carrier AWB/tracking."""
        pass

    @abstractmethod
    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        """Generates or retrieves the shipping label."""
        pass

    @abstractmethod
    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        """Fetches tracking milestones from the carrier."""
        pass

    @abstractmethod
    def health_check(self) -> CarrierHealthStatus:
        """Checks API connectivity and authentication status."""
        pass


    def get_billing_summary(self, days: int = 7) -> dict:
        """
        Fetch aggregated billing/invoicing data from the carrier for the last N days.
        Returns a dict: {"bill_number": str, "total_amount": float, "awb_count": int, "tax_amount": float}
        """
        raise NotImplementedError
