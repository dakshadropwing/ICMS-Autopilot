"""
Document generation service — AWB label and commercial invoice PDF.

Uses ReportLab to produce PDFs that can be streamed directly to the browser.
Generates:
  - AWB (Air Waybill) label with booking number, barcode-style text, sender/receiver
  - Commercial invoice with pricing breakdown, GST, totals
"""
import io
import datetime
from typing import Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A6
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, cm
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
)
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT

from app.models.shipment import Shipment


# ---------------------------------------------------------------------------
# Colour palette
# ---------------------------------------------------------------------------
BRAND_BLUE = colors.HexColor("#1a56db")
BRAND_DARK = colors.HexColor("#111827")
LIGHT_GREY = colors.HexColor("#f3f4f6")
MID_GREY = colors.HexColor("#6b7280")


def _header_para(text: str, size: int = 10, color=BRAND_DARK, bold: bool = False) -> Paragraph:
    style = ParagraphStyle(
        "dynamic",
        fontName="Helvetica-Bold" if bold else "Helvetica",
        fontSize=size,
        textColor=color,
        leading=size + 4,
    )
    return Paragraph(text, style)


def _label_para(text: str) -> Paragraph:
    style = ParagraphStyle(
        "label",
        fontName="Helvetica",
        fontSize=7,
        textColor=MID_GREY,
        leading=10,
    )
    return Paragraph(text.upper(), style)


def _value_para(text: str, bold: bool = False, size: int = 9) -> Paragraph:
    style = ParagraphStyle(
        "value",
        fontName="Helvetica-Bold" if bold else "Helvetica",
        fontSize=size,
        textColor=BRAND_DARK,
        leading=size + 3,
    )
    return Paragraph(text or "—", style)


# ---------------------------------------------------------------------------
# AWB Label
# ---------------------------------------------------------------------------

def generate_awb_pdf(shipment: Shipment, branding=None) -> bytes:
    """Return raw PDF bytes for an AWB label (A6 landscape)."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=(148 * mm, 105 * mm),  # A6 landscape
        rightMargin=8 * mm,
        leftMargin=8 * mm,
        topMargin=6 * mm,
        bottomMargin=6 * mm,
    )

    story = []

    # Get branding values
    company_name = branding.white_label_portal_name if branding and branding.white_label_portal_name else "UniEx Express"
    primary_color_hex = branding.primary_color if branding and branding.primary_color else "#1a56db"
    
    try:
        primary_color = colors.HexColor(primary_color_hex)
    except:
        primary_color = BRAND_BLUE

    # --- Header bar ---
    header_data = [
        [
            _header_para(company_name, 14, primary_color, bold=True),
            _header_para("INTERNATIONAL COURIER", 8, MID_GREY),
            _header_para(
                f"AWB: {shipment.awb_number or shipment.booking_number}",
                12, BRAND_DARK, bold=True
            ),
        ]
    ]
    header_table = Table(header_data, colWidths=[50 * mm, 50 * mm, 42 * mm])
    header_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), primary_color),
        ("TEXTCOLOR", (0, 0), (1, 0), colors.white),
        ("TEXTCOLOR", (2, 0), (2, 0), colors.white),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 4 * mm))

    # --- Booking number large ---
    story.append(_header_para(f"Booking #: {shipment.booking_number}", 11, BRAND_DARK, bold=True))
    story.append(Spacer(1, 2 * mm))

    # --- Sender / Receiver ---
    addr_data = [
        [
            [_label_para("FROM"), _value_para(shipment.sender_name, bold=True),
             _value_para(shipment.sender_address or ""),
             _value_para(f"{shipment.sender_city or ''}, {shipment.sender_state or ''} {shipment.sender_pincode or ''}"),
             _value_para("INDIA")],
            [_label_para("TO"), _value_para(shipment.receiver_name, bold=True),
             _value_para(shipment.receiver_address or ""),
             _value_para(f"{shipment.receiver_city or ''}"),
             _value_para(shipment.receiver_country.upper(), bold=True, size=10)],
        ]
    ]
    addr_table = Table(addr_data, colWidths=[71 * mm, 71 * mm])
    addr_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEAFTER", (0, 0), (0, -1), 0.5, colors.lightgrey),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(addr_table)
    story.append(Spacer(1, 3 * mm))

    # --- Weight + Courier row ---
    info_data = [[
        [_label_para("Courier"), _value_para(shipment.courier_name or "TBD")],
        [_label_para("Service"), _value_para(shipment.service_name or "")],
        [_label_para("Weight"), _value_para(f"{shipment.chargeable_weight or shipment.actual_weight} kg")],
        [_label_para("Pickup"), _value_para(shipment.pickup_date or "TBD")],
    ]]
    info_table = Table(info_data, colWidths=[35 * mm, 45 * mm, 30 * mm, 32 * mm])
    info_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_GREY),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("ROUNDEDCORNERS", [2]),
    ]))
    story.append(info_table)

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Commercial Invoice
# ---------------------------------------------------------------------------

def generate_invoice_pdf(shipment: Shipment, branding=None) -> bytes:
    """Return raw PDF bytes for a commercial invoice (A4)."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=20 * mm,
        leftMargin=20 * mm,
        topMargin=15 * mm,
        bottomMargin=15 * mm,
    )

    styles = getSampleStyleSheet()
    story = []

    # Get branding values
    company_name = branding.white_label_portal_name if branding and branding.white_label_portal_name else "UniEx Express"
    primary_color_hex = branding.primary_color if branding and branding.primary_color else "#1a56db"
    
    try:
        primary_color = colors.HexColor(primary_color_hex)
    except:
        primary_color = BRAND_BLUE

    # --- Letterhead ---
    lh_data = [[
        _header_para(company_name, 20, primary_color, bold=True),
        _header_para("COMMERCIAL INVOICE", 14, BRAND_DARK, bold=True),
    ]]
    lh_table = Table(lh_data, colWidths=[90 * mm, 90 * mm])
    lh_table.setStyle(TableStyle([
        ("ALIGN", (1, 0), (1, 0), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
    ]))
    story.append(lh_table)
    story.append(HRFlowable(width="100%", thickness=2, color=primary_color, spaceAfter=8))

    # --- Invoice meta ---
    now = datetime.datetime.utcnow()
    meta_data = [
        [_label_para("Invoice Number"), _value_para(shipment.invoice_number or f"INV-{shipment.booking_number}")],
        [_label_para("Booking Number"), _value_para(shipment.booking_number)],
        [_label_para("Invoice Date"), _value_para(now.strftime("%d %b %Y"))],
        [_label_para("Payment Status"), _value_para((shipment.payment_status or "pending").upper(), bold=True)],
    ]
    meta_table = Table(meta_data, colWidths=[50 * mm, 130 * mm])
    meta_table.setStyle(TableStyle([
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 6 * mm))

    # --- Sender / Receiver ---
    party_data = [[
        [
            _label_para("Shipper (Bill To)"),
            _value_para(shipment.sender_name, bold=True),
            _value_para(shipment.sender_address or ""),
            _value_para(f"{shipment.sender_city or ''}, {shipment.sender_state or ''}"),
            _value_para(f"India — {shipment.sender_pincode or ''}"),
            _value_para(f"Phone: {shipment.sender_phone or ''}"),
            _value_para(f"Email: {shipment.sender_email or ''}"),
        ],
        [
            _label_para("Consignee"),
            _value_para(shipment.receiver_name, bold=True),
            _value_para(shipment.receiver_address or ""),
            _value_para(shipment.receiver_city or ""),
            _value_para(shipment.receiver_country.upper(), bold=True),
            _value_para(f"Phone: {shipment.receiver_phone or ''}"),
        ],
    ]]
    party_table = Table(party_data, colWidths=[90 * mm, 90 * mm])
    party_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_GREY),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.lightgrey),
        ("LINEAFTER", (0, 0), (0, -1), 0.5, colors.lightgrey),
    ]))
    story.append(party_table)
    story.append(Spacer(1, 6 * mm))

    # --- Shipment details table ---
    story.append(_header_para("Shipment Details", 11, BRAND_DARK, bold=True))
    story.append(Spacer(1, 3 * mm))

    detail_headers = ["Description", "Weight (kg)", "Vol. Weight", "Chargeable", "Courier", "Service"]
    detail_row = [
        shipment.description or shipment.category or "General Cargo",
        str(shipment.actual_weight),
        str(shipment.volumetric_weight or "—"),
        str(shipment.chargeable_weight or shipment.actual_weight),
        shipment.courier_name or "—",
        shipment.service_name or "—",
    ]
    detail_data = [detail_headers, detail_row]
    detail_table = Table(detail_data, colWidths=[45 * mm, 22 * mm, 22 * mm, 22 * mm, 30 * mm, 39 * mm])
    detail_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), primary_color),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_GREY]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(detail_table)
    story.append(Spacer(1, 6 * mm))

    # --- Pricing breakdown ---
    story.append(_header_para("Pricing Breakdown", 11, BRAND_DARK, bold=True))
    story.append(Spacer(1, 3 * mm))

    base = shipment.base_price or 0
    fuel = shipment.fuel_surcharge or 0
    gst = shipment.gst or 0
    total = shipment.total_price or 0

    pricing_data = [
        ["Base Freight", f"₹ {base:,.2f}"],
        ["Fuel Surcharge", f"₹ {fuel:,.2f}"],
        ["Subtotal", f"₹ {(base + fuel):,.2f}"],
        ["GST (18%)", f"₹ {gst:,.2f}"],
        ["Total (INR)", f"₹ {total:,.2f}"],
    ]
    pricing_table = Table(pricing_data, colWidths=[130 * mm, 50 * mm])
    pricing_table.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LINEABOVE", (0, -1), (-1, -1), 1.5, primary_color),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, -1), (-1, -1), 11),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(pricing_table)
    story.append(Spacer(1, 10 * mm))

    # --- Footer ---
    story.append(HRFlowable(width="100%", thickness=0.5, color=MID_GREY))
    story.append(Spacer(1, 3 * mm))
    footer_style = ParagraphStyle("footer", fontSize=7, textColor=MID_GREY, alignment=TA_CENTER)
    
    footer_text = f"{company_name}  |  "
    if branding and branding.support_email:
        footer_text += f"{branding.support_email}  |  "
    footer_text += "This is a computer-generated invoice and does not require a signature."
        
    story.append(Paragraph(
        footer_text,
        footer_style,
    ))

    doc.build(story)
    return buf.getvalue()
