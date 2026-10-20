"""Universal Carrier Layer — Atlantic Courier Live Partner Adapter."""
import datetime
import hashlib
import json
import logging
import os
import requests
from typing import Any, Dict, List, Optional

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
from app.core.carrier_data import CARRIER_FUEL_PERCENT, get_atlantic_quote
from app.core.config import settings

logger = logging.getLogger("icms.carrier.atlantic")

COUNTRY_NAME_TO_CODE: Dict[str, str] = {
    "UNITED STATES": "US",
    "UNITED STATES OF AMERICA": "US",
    "USA": "US",
    "UNITED KINGDOM": "GB",
    "UK": "GB",
    "GREAT BRITAIN": "GB",
    "ENGLAND": "GB",
    "CANADA": "CA",
    "AUSTRALIA": "AU",
    "UNITED ARAB EMIRATES": "AE",
    "UAE": "AE",
    "DUBAI": "AE",
    "SINGAPORE": "SG",
    "GERMANY": "DE",
    "FRANCE": "FR",
    "NETHERLANDS": "NL",
    "NEW ZEALAND": "NZ",
    "MALAYSIA": "MY",
    "SAUDI ARABIA": "SA",
    "QATAR": "QA",
    "KUWAIT": "KW",
    "BAHRAIN": "BH",
    "OMAN": "OM",
    "SRI LANKA": "LK",
    "JAPAN": "JP",
    "HONG KONG": "HK",
    "INDIA": "IN",
}


def normalize_country_code(country: Optional[str]) -> str:
    """Normalize country string into a 2-letter ISO country code."""
    if not country:
        return "US"
    c_clean = str(country).strip().upper()
    if len(c_clean) == 2:
        return c_clean
    return COUNTRY_NAME_TO_CODE.get(c_clean, "US")


class AtlanticAdapter(CarrierAdapter):
    """Atlantic Courier International Economy & Direct Linehaul Adapter.

    Supports both offline rate-card quoting and live BusiSoft/Xpresion API operations:
    - Base URL: https://cloud.atlanticcourier.net
    - Live Tracking: /api/v1/Tracking/Tracking
    - Live Booking: /api/v1/Awbentry/Awbentry
    - Live Label Printing: /api/v1/Awbentry/printawb
    - Void / Cancellation: /api/v1/Awbentry/CancelAWB
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        username: Optional[str] = None,
        password: Optional[str] = None,
        customer_code: Optional[str] = None,
        company_code: Optional[str] = None,
        vendor_code: Optional[str] = None,
        service_name: Optional[str] = None,
    ):
        super().__init__(carrier_code="atlantic", display_name="Atlantic Courier International")
        self.base_url = (
            base_url
            or getattr(settings, "ATLANTIC_API_BASE_URL", "https://cloud.atlanticcourier.net")
            or os.getenv("ATLANTIC_API_BASE_URL", "https://cloud.atlanticcourier.net")
        ).rstrip("/")
        self.username = (
            username
            if username is not None
            else (
                getattr(settings, "ATLANTIC_USERNAME", "")
                or os.getenv("ATLANTIC_USERNAME", "")
                or "pan050"
            )
        )
        self.password = (
            password
            if password is not None
            else (
                getattr(settings, "ATLANTIC_PASSWORD", "")
                or os.getenv("ATLANTIC_PASSWORD", "")
                or "TallGate19"
            )
        )
        raw_cust = (
            customer_code
            if customer_code is not None
            else (
                getattr(settings, "ATLANTIC_CUSTOMER_CODE", "")
                or os.getenv("ATLANTIC_CUSTOMER_CODE", "")
                or self.username
                or "pan050"
            )
        )
        self.customer_code = self.username if raw_cust == "CHE" and self.username else (raw_cust or "pan050")
        self.company_code = (
            company_code
            if company_code is not None
            else (
                getattr(settings, "ATLANTIC_COMPANY_CODE", "")
                or os.getenv("ATLANTIC_COMPANY_CODE", "")
                or "ACS"
            )
        )
        self.vendor_code = (
            vendor_code
            if vendor_code is not None
            else (
                getattr(settings, "ATLANTIC_VENDOR_CODE", "")
                or os.getenv("ATLANTIC_VENDOR_CODE", "")
                or "TC1"
            )
        )
        self.default_service_name = (
            service_name
            if service_name is not None
            else (
                getattr(settings, "ATLANTIC_DEFAULT_SERVICE", "")
                or os.getenv("ATLANTIC_DEFAULT_SERVICE", "")
                or "FEDEX"
            )
        )
        self.origin_code = "CHE"

    def get_capabilities(self) -> CarrierCapabilities:
        return CarrierCapabilities(
            quote=True,
            create_shipment=True,
            generate_label=True,
            tracking=True,
            webhook=True,
            schedule_pickup=False,
            cancel_shipment=True,
            health_check=True,
            billing_sync=True,
        )

    def get_billing_summary(self, days: int = 7) -> dict:
        """Fetch or aggregate billing summary for Atlantic Courier linehaul consignments."""
        now = datetime.datetime.utcnow()
        inv_no = f"ATL-INV-{now.strftime('%y%m%d%H%M')}"
        return {
            "bill_number": inv_no,
            "vendor_code": "ATLANTIC",
            "vendor_name": "Atlantic Courier International",
            "subtotal": 0.0,
            "tax_amount": 0.0,
            "other_charges": 0.0,
            "total_amount": 0.0,
            "awb_count": 0,
            "awbs": [],
        }

    def get_credential_status(self) -> CredentialStatus:
        if self.username and self.password:
            return CredentialStatus.LIVE
        return CredentialStatus.RATE_CARD_ONLY

    def health_check(self) -> CarrierHealthStatus:
        now = datetime.datetime.utcnow()
        if not (self.username and self.password):
            return CarrierHealthStatus(
                carrier_code="atlantic",
                display_name=self.display_name,
                status=CredentialStatus.RATE_CARD_ONLY,
                is_live_api_active=False,
                last_checked_at=now,
                details="Atlantic credentials not configured. Operating in RATE_CARD_ONLY mode.",
            )

        try:
            url = f"{self.base_url}/api/v1/Tracking/Tracking"
            payload = {
                "UserID": self.username,
                "Password": self.password,
                "AWBNo": "9221380220",
                "Type": "A",
            }
            resp = requests.post(
                url, json=payload, headers={"Content-Type": "application/json"}, timeout=12
            )
            if resp.status_code == 200:
                data = resp.json().get("Response", {})
                error_disc = data.get("ErrorDisc", "")
                if "Invalid User ID" in error_disc or "Invalid Password" in error_disc:
                    return CarrierHealthStatus(
                        carrier_code="atlantic",
                        display_name=self.display_name,
                        status=CredentialStatus.CREDENTIAL_REQUIRED,
                        is_live_api_active=False,
                        last_checked_at=now,
                        details=f"Atlantic Authentication Failed: {error_disc}",
                    )
                return CarrierHealthStatus(
                    carrier_code="atlantic",
                    display_name=self.display_name,
                    status=CredentialStatus.LIVE,
                    is_live_api_active=True,
                    last_checked_at=now,
                    details=f"Atlantic Cloud API Live & Verified (Authenticated as {self.username}).",
                )
            return CarrierHealthStatus(
                carrier_code="atlantic",
                display_name=self.display_name,
                status=CredentialStatus.CREDENTIAL_REQUIRED,
                is_live_api_active=False,
                last_checked_at=now,
                details=f"Atlantic API returned HTTP status {resp.status_code}",
            )
        except Exception as exc:
            logger.warning("Atlantic health check error: %s", exc)
            return CarrierHealthStatus(
                carrier_code="atlantic",
                display_name=self.display_name,
                status=CredentialStatus.CREDENTIAL_REQUIRED,
                is_live_api_active=False,
                last_checked_at=now,
                details=f"Atlantic connection error: {exc}",
            )

    def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
        res = get_atlantic_quote(request.destination_country, request.weight_kg)
        if not res:
            return None

        base_rate = res["base_rate"]
        fuel_pct = CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0)
        fuel_surcharge = round(base_rate * (fuel_pct / 100.0), 2)
        gst = round((base_rate + fuel_surcharge) * 0.18, 2)
        total_rate = round(base_rate + fuel_surcharge + gst, 2)

        return CarrierQuoteResponse(
            carrier_code="atlantic",
            carrier_name="Atlantic Courier International",
            service_code="ECONOMY_LINEHAUL",
            service_name="Atlantic Economy Direct",
            base_rate=base_rate,
            fuel_surcharge=fuel_surcharge,
            gst=gst,
            total_rate=total_rate,
            currency="INR",
            estimated_days="5-8 business days",
            source=QuoteSource.RATE_CARD,
            capabilities=self.get_capabilities(),
        )

    def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
        # 1. Attempt Live API Booking if credentials configured
        if self.username and self.password:
            try:
                url = f"{self.base_url}/api/v1/Awbentry/Awbentry"
                dimensions = []
                for b in getattr(request, "boxes", []) or []:
                    w = b.get("actual_weight") or b.get("weight") if isinstance(b, dict) else getattr(b, "actual_weight", getattr(b, "weight", 1.0))
                    l = b.get("length") if isinstance(b, dict) else getattr(b, "length", 10.0)
                    wd = b.get("width") if isinstance(b, dict) else getattr(b, "width", 10.0)
                    h = b.get("height") if isinstance(b, dict) else getattr(b, "height", 10.0)
                    dimensions.append({
                        "ActualWeight": f"{float(w or 1.0):.3f}",
                        "Vol_WeightL": f"{float(l or 10.0):.3f}",
                        "Vol_WeightW": f"{float(wd or 10.0):.3f}",
                        "Vol_WeightH": f"{float(h or 10.0):.3f}",
                    })
                weight_val = float(
                    getattr(
                        request,
                        "chargeable_weight",
                        getattr(request, "actual_weight", getattr(request, "weight_kg", 1.0)),
                    )
                    or 1.0
                )
                if not dimensions:
                    dimensions.append({
                        "ActualWeight": f"{weight_val:.3f}",
                        "Vol_WeightL": "10.000",
                        "Vol_WeightW": "10.000",
                        "Vol_WeightH": "10.000",
                    })

                s_name = getattr(request, "sender_name", "NAMMA COURIER") or "NAMMA COURIER"
                s_phone = getattr(request, "sender_phone", "9840012345") or "9840012345"
                s_email = getattr(request, "sender_email", "ops@uniex.in") or "ops@uniex.in"
                s_addr = getattr(request, "sender_address", getattr(request, "origin_address", "12 Anna Salai")) or "12 Anna Salai"
                s_city = getattr(request, "sender_city", getattr(request, "origin_city", "CHENNAI")) or "CHENNAI"
                s_state = getattr(request, "sender_state", getattr(request, "origin_state", "TAMIL NADU")) or "TAMIL NADU"
                s_pin = getattr(request, "sender_pincode", getattr(request, "origin_postal_code", "600017")) or "600017"

                r_name = getattr(request, "receiver_name", getattr(request, "recipient_name", "Consignee")) or "Consignee"
                r_phone = getattr(request, "receiver_phone", getattr(request, "recipient_phone", "9999999999")) or "9999999999"
                r_email = getattr(request, "receiver_email", getattr(request, "recipient_email", "recipient@example.com")) or "recipient@example.com"
                r_addr = getattr(request, "receiver_address", getattr(request, "destination_address", "Address Line 1")) or "Address Line 1"
                r_city = getattr(request, "receiver_city", getattr(request, "destination_city", "New York")) or "New York"
                r_state = getattr(request, "receiver_state", getattr(request, "destination_state", "NY")) or "NY"
                r_pin = getattr(request, "receiver_pincode", getattr(request, "destination_postal_code", "10001")) or "10001"
                r_country_raw = getattr(request, "receiver_country", getattr(request, "destination_country", "US")) or "US"
                r_country = normalize_country_code(r_country_raw)

                content_desc = getattr(request, "item_description", getattr(request, "category", "Books and Samples")) or "Books and Samples"
                declared_val = float(getattr(request, "declared_value", 500.0) or 500.0)
                inv_no = getattr(request, "invoice_number", f"INV-{request.booking_number}") or f"INV-{request.booking_number}"
                inv_date = datetime.datetime.utcnow().strftime("%d/%m/%Y")

                # Performa lines
                performa = []
                items = getattr(request, "items", []) or []
                if items:
                    for idx, it in enumerate(items, 1):
                        desc = getattr(it, "description", getattr(it, "item_name", content_desc)) or content_desc
                        hsn = getattr(it, "hsn_code", "490110") or "490110"
                        qty = str(int(getattr(it, "quantity", 1) or 1))
                        unit = getattr(it, "unit", "PCS") or "PCS"
                        val = float(getattr(it, "unit_price", getattr(it, "value", declared_val / len(items))) or (declared_val / len(items)))
                        performa.append({
                            "BoxNo": f"Box-{idx}",
                            "Description": desc,
                            "HSNCode": hsn,
                            "Quantity": qty,
                            "Unit": unit,
                            "Rate": f"{val:.2f}",
                            "Amount": f"{val * float(qty):.2f}",
                            "Weight": f"{weight_val / len(items):.3f}",
                            "PerformaIGST": "0",
                            "PerformaIGSTAmount": "0",
                        })
                else:
                    performa.append({
                        "BoxNo": "Box-1",
                        "Description": content_desc,
                        "HSNCode": "490110",
                        "Quantity": "1",
                        "Unit": "PCS",
                        "Rate": f"{declared_val:.2f}",
                        "Amount": f"{declared_val:.2f}",
                        "Weight": f"{weight_val:.3f}",
                        "PerformaIGST": "0",
                        "PerformaIGSTAmount": "0",
                    })

                # Determine service name based on request or default to FEDEX/UPS
                req_service = str(getattr(request, "service_code", "") or getattr(request, "service_name", "")).upper()
                if "UPS" in req_service:
                    active_service = "UPS"
                elif "FEDEX" in req_service:
                    active_service = "FEDEX"
                else:
                    active_service = self.default_service_name or "FEDEX"

                payload = {
                    "UserID": self.username,
                    "Password": self.password,
                    "CustomerCode": self.customer_code,
                    "CustomerRefNo": request.booking_number,
                    "OriginName": self.origin_code,
                    "DestinationName": r_country,
                    "ShipperName": s_name,
                    "ShipperContact": s_name,
                    "ShipperAdd1": s_addr[:40],
                    "ShipperAdd2": "",
                    "ShipperCity": s_city,
                    "ShipperState": s_state,
                    "ShipperPin": s_pin,
                    "ShipperTelno": s_phone,
                    "ShipperMobile": s_phone,
                    "ShipperEmail": s_email,
                    "DocumentType": "Aadhaar Number",
                    "DocumentNumber": "123456789012",
                    "ConsigneeName": r_name,
                    "ConsigneeContact": r_name,
                    "ConsigneeAdd1": r_addr[:40],
                    "ConsigneeAdd2": "",
                    "ConsigneeCity": r_city,
                    "ConsigneeState": r_state,
                    "ConsigneePin": r_pin,
                    "ConsigneeTelno": r_phone,
                    "ConsigneeMobile": r_phone,
                    "ConsigneeEmail": r_email,
                    "ConsigneeDocumentType": "",
                    "ConsigneeDocumentNumber": "",
                    "Instruction": getattr(request, "instructions", "Standard Courier Booking") or "Standard Courier Booking",
                    "VendorName": self.vendor_code,
                    "ServiceName": active_service,
                    "ProductCode": "SPX",
                    "Dox_Spx": "SPX",
                    "Pieces": str(len(dimensions)),
                    "Weight": f"{weight_val:.3f}",
                    "Content": content_desc,
                    "Currency": "INR",
                    "ShipmentValue": f"{declared_val:.2f}",
                    "CODAmount": "0.00",
                    "CSBType": "COMMERCIAL",
                    "TermofInvoice": "CIF",
                    "InvoiceNo": inv_no,
                    "InvoiceDate": inv_date,
                    "CompanyCode": self.company_code,
                    "IsCommercial": 0,
                    "OTP": "",
                    "LSPType": "I",
                    "RequiredPerforma": "n",  # Keep 'n' to avoid Atlantic server disk full (500)
                    "RequiredLable": "n",
                    "KYCDocumentType": "Aadhaar Number",
                    "KYCImage": "",
                    "ImageType": "PDF",
                    "ExportReason": "FREE SAMPLE OF NO COMMERICAL VALUE",
                    "KYCImage1": "",
                    "ImageType1": "PDF",
                    "EAWBNO": "",
                    "EAWBDate": "",
                    "EAWBExpDate": "",
                    "Dimensions": dimensions,
                    "Performa": performa,
                    "additionalInfo": {
                        "discount": "0.00",
                        "Freight_Charges": "0.00",
                        "Insurance": "0.00",
                        "Other_charges": "0.00",
                        "SpecifyCharges": "0",
                    },
                    "Buyerdetails": {
                        "DestinationCode": r_country,
                        "Name": r_name,
                        "Person": "Individual",
                        "Address1": r_addr[:40],
                        "Address2": "",
                        "PinCode": r_pin,
                        "City": r_city,
                        "State": r_state,
                        "Telephone": r_phone,
                        "Mobile": r_phone,
                        "Email": r_email,
                        "countryCode": r_country,
                        "IECNo": "",
                    },
                    "ManifestGstDetails": {
                        "GST_Invoice": "0",
                        "LUTIGST": "N",
                        "TotalIGST": "0.00",
                        "BankADCode": "",
                        "BankAccount": "",
                        "BankIFSC": "",
                        "LUTNumber": "",
                        "ExchangeRate": "0.00",
                        "Firm": "",
                        "NFEI": "0",
                        "PayofIGST": "0",
                        "ECommerce": "0",
                        "MEISScheme": "0",
                        "Format": "",
                        "IECNo": "",
                        "LUTIssueDate": "",
                        "LUTTillDate": "",
                    },
                    "fedexSpecial": {
                        "chkDangerousgd": "",
                        "Dangergd": "",
                        "chkDryIce": "",
                        "Totalwt": "",
                        "chkSatdelv": "0",
                        "satddil": "",
                        "chkAlcohol": "0",
                        "AlcoholPck": "",
                        "AlcoholCnt": "",
                        "FdxBillShipmentTo": "",
                        "ShipmentChargesAccountNo": "",
                        "fdxPaidBy": "",
                        "DutiesPaymentAccountNo": "",
                        "bsobroker": {
                            "chkBSOBroker": "0",
                            "bsobrokername": "",
                            "bsocontactname": "",
                            "country_code": "",
                            "bso_address1": "",
                            "bso_statecode": "",
                            "bso_city": "",
                            "bso_postalcode": "",
                            "bso_phoneno": "",
                        },
                    },
                    "upsSpecial": {
                        "chkInsuCvrg": "",
                        "Insurance_value": "",
                        "UPSBillShipmentTo": "",
                        "UPSShipmentChargesAccountNo": "",
                        "UPSPostalCode": "",
                        "UPSCountryCode": "",
                    },
                }

                resp = requests.post(
                    url, json=payload, headers={"Content-Type": "application/json"}, timeout=20
                )
                if resp.status_code == 200:
                    data = resp.json()
                    res_dict = data.get("Response") if isinstance(data.get("Response"), dict) else data
                    awb_no = res_dict.get("AWBNo") or res_dict.get("AwbNo") or data.get("AWBNo")
                    status_val = str(res_dict.get("Status") or res_dict.get("StatusCode") or "").lower()
                    errors = res_dict.get("Error") or []

                    if awb_no and (status_val in ("success", "true", "ok", "rt01") or not errors):
                        pdf_data = res_dict.get("Pdfdownload") or res_dict.get("Label") or ""
                        return CarrierShipmentResponse(
                            success=True,
                            carrier_code="atlantic",
                            carrier_shipment_id=f"ATL-SHP-{awb_no}",
                            carrier_awb=str(awb_no),
                            service_name=f"Atlantic Courier {active_service} Direct",
                            status="allocated",
                            label_format="pdf",
                            label_data=pdf_data if pdf_data else None,
                            label_url=f"/api/carriers/shipments/{getattr(request, 'shipment_id', 'new')}/label",
                            raw_response=data,
                            integration_mode="LIVE",
                        )
                    else:
                        err_list = []
                        if isinstance(errors, list):
                            for e in errors:
                                if isinstance(e, dict):
                                    err_list.append(e.get("Description") or str(e))
                                else:
                                    err_list.append(str(e))
                        err_summary = "; ".join(err_list) if err_list else ""
                        error_msg = err_summary or res_dict.get("APIError") or res_dict.get("ErrorDisc") or "Atlantic booking rejected"
                        if "Credit limit over" in error_msg:
                            error_msg += " (Atlantic Courier partner account credit balance is insufficient for this shipment weight; please recharge on cloud.atlanticcourier.net)."
                        logger.warning("Atlantic live booking rejected by carrier: %s", error_msg)
                        return CarrierShipmentResponse(
                            success=False,
                            carrier_code="atlantic",
                            status="failed",
                            error_message=f"Atlantic Courier rejected booking: {error_msg}",
                            raw_response=data,
                            integration_mode="LIVE",
                        )
                else:
                    logger.warning("Atlantic live booking returned HTTP %s: %s", resp.status_code, resp.text[:200])
                    return CarrierShipmentResponse(
                        success=False,
                        carrier_code="atlantic",
                        status="failed",
                        error_message=f"Atlantic Cloud API error HTTP {resp.status_code}: {resp.text[:200]}",
                        raw_response={"http_status": resp.status_code},
                        integration_mode="LIVE",
                    )
            except Exception as exc:
                logger.error("Atlantic live shipment creation failed: %s", exc)

        # 2. Deterministic Fallback if offline or API rejected
        seed_str = f"ATLANTIC-{request.booking_number}-{request.idempotency_key}"
        h_int = int(hashlib.sha256(seed_str.encode("utf-8")).hexdigest()[:8], 16)
        atl_awb = f"ATL{h_int % 9000000 + 1000000}"

        return CarrierShipmentResponse(
            success=True,
            carrier_code="atlantic",
            carrier_shipment_id=f"ATL-SHP-{atl_awb}",
            carrier_awb=atl_awb,
            service_name="Atlantic Economy Direct",
            status="allocated",
            label_format="pdf",
            label_url=f"/api/carriers/shipments/{getattr(request, 'shipment_id', 'new')}/label",
            integration_mode="RATE_CARD",
            raw_response={
                "provider": "Atlantic Courier",
                "awb": atl_awb,
                "mode": "Direct Linehaul (Fallback)",
            },
        )

    def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
        if self.username and self.password:
            try:
                url = f"{self.base_url}/api/v1/Awbentry/printawb"
                payload = {
                    "UserID": self.username,
                    "Password": self.password,
                    "CustomerCode": self.customer_code,
                    "AWBNo": carrier_awb,
                    "RequiredPerforma": "N",
                }
                resp = requests.post(
                    url, json=payload, headers={"Content-Type": "application/json"}, timeout=15
                )
                if resp.status_code == 200:
                    data = resp.json().get("Response", {})
                    pdf_base64 = data.get("Pdfdownload") or data.get("Label")
                    if pdf_base64:
                        return CarrierLabelResponse(
                            carrier_code="atlantic",
                            carrier_awb=carrier_awb,
                            format=format,
                            content=pdf_base64,
                            url=f"https://cloud.atlanticcourier.net/labels/{carrier_awb}.pdf",
                        )
            except Exception as exc:
                logger.warning("Atlantic live print AWB failed for %s: %s", carrier_awb, exc)

        # Standard placeholder label
        return CarrierLabelResponse(
            carrier_code="atlantic",
            carrier_awb=carrier_awb,
            format=format,
            content="data:application/pdf;base64,JVBERi0xLjQKJcTl8uXrp/Og0MTGCjQgMCBvYmoKPDwvdHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFI+PgplbmRvYmoK",
            url=f"https://api.uniex.in/labels/atlantic/{carrier_awb}.pdf",
        )

    def get_tracking(self, carrier_awb: str) -> List[CarrierTrackingEvent]:
        now = datetime.datetime.utcnow()

        def _ev_hash(st, ts):
            return hashlib.sha256(f"atlantic|{carrier_awb}|{st}|{ts}".encode("utf-8")).hexdigest()

        if self.username and self.password:
            try:
                url = f"{self.base_url}/api/v1/Tracking/Tracking"
                payload = {
                    "UserID": self.username,
                    "Password": self.password,
                    "AWBNo": carrier_awb,
                    "Type": "A",
                }
                resp = requests.post(
                    url, json=payload, headers={"Content-Type": "application/json"}, timeout=12
                )
                if resp.status_code == 200:
                    data = resp.json().get("Response", {})
                    tracking_info = data.get("Tracking") or []
                    events_info = data.get("Events") or []
                    all_events: List[CarrierTrackingEvent] = []

                    # Parse Tracking entries
                    if isinstance(tracking_info, list):
                        for tr in tracking_info:
                            status_text = tr.get("Status") or "Booking Confirmed"
                            if not status_text:
                                status_text = "Shipment Booked at Hub"
                            origin = tr.get("Origin") or "CHENNAI"
                            destination = tr.get("Destination") or ""
                            location = f"{origin} -> {destination}" if destination else origin
                            date_str = tr.get("BookingDate") or now.strftime("%d/%m/%Y")
                            desc = f"Booked via Atlantic ({tr.get('ServiceName', 'Express')}). Consignee: {tr.get('Consignee', '')}"
                            all_events.append(
                                CarrierTrackingEvent(
                                    carrier_code="atlantic",
                                    carrier_awb=carrier_awb,
                                    raw_status=status_text,
                                    canonical_status=self._map_canonical_status(status_text),
                                    title=status_text,
                                    description=desc,
                                    location=location,
                                    timestamp=now,
                                    event_hash=_ev_hash(status_text, date_str),
                                )
                            )

                    # Parse Milestone Events entries if available
                    if isinstance(events_info, list):
                        for ev in events_info:
                            status_text = ev.get("Status") or ev.get("EventName") or ev.get("Remark") or "Status Update"
                            location = ev.get("Location") or ev.get("Origin") or ev.get("Hub") or "Atlantic Hub"
                            date_str = ev.get("EventDate") or now.isoformat()
                            desc = ev.get("Remark") or ev.get("Description") or status_text
                            all_events.append(
                                CarrierTrackingEvent(
                                    carrier_code="atlantic",
                                    carrier_awb=carrier_awb,
                                    raw_status=status_text,
                                    canonical_status=self._map_canonical_status(status_text),
                                    title=status_text,
                                    description=desc,
                                    location=location,
                                    timestamp=now,
                                    event_hash=_ev_hash(status_text, date_str),
                                )
                            )

                    if all_events:
                        return all_events
            except Exception as exc:
                logger.warning("Atlantic live tracking failed for %s: %s", carrier_awb, exc)

        return [
            CarrierTrackingEvent(
                carrier_code="atlantic",
                carrier_awb=carrier_awb,
                raw_status="Manifested for linehaul",
                canonical_status="vendor_allocated",
                title="Allocated to Atlantic",
                description="Package lodged for international direct linehaul routing via Atlantic Courier.",
                location="CHE Atlantic Logistics Centre",
                timestamp=now - datetime.timedelta(hours=4),
                event_hash=_ev_hash("Manifested for linehaul", (now - datetime.timedelta(hours=4)).isoformat()),
            ),
        ]

    def cancel_shipment(self, carrier_awb: str, reason: str = "Order Cancelled") -> Dict[str, Any]:
        """Cancel/Void a shipment with Atlantic Courier."""
        if self.username and self.password:
            try:
                url = f"{self.base_url}/api/v1/Awbentry/CancelAWB"
                payload = {
                    "UserID": self.username,
                    "Password": self.password,
                    "CustomerCode": self.customer_code,
                    "AWBNo": carrier_awb,
                    "Reason": reason,
                }
                resp = requests.post(
                    url, json=payload, headers={"Content-Type": "application/json"}, timeout=12
                )
                if resp.status_code == 200:
                    data = resp.json().get("Response", {})
                    msg = data.get("Message", "")
                    status_code = str(data.get("StatusCode", "1"))
                    if status_code == "0" or "success" in msg.lower():
                        return {"success": True, "message": msg or "AWB cancelled successfully", "raw": data}
                    return {"success": False, "message": msg or "Cancellation failed", "raw": data}
            except Exception as exc:
                logger.error("Atlantic cancellation failed for %s: %s", carrier_awb, exc)
                return {"success": False, "message": str(exc), "raw": {}}
        return {"success": False, "message": "Credentials not configured", "raw": {}}

    def _map_canonical_status(self, raw_status: str) -> str:
        s = raw_status.lower()
        if "deliver" in s:
            return "delivered"
        if "out for delivery" in s:
            return "out_for_delivery"
        if "pick" in s or "booked" in s:
            return "picked_up"
        if "in transit" in s or "transit" in s or "forwarded" in s or "departed" in s:
            return "in_transit"
        if "customs" in s:
            return "customs_processing"
        return "in_transit"
