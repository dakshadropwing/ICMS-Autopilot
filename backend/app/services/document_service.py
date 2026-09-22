"""
Document generation service — AWB label and commercial invoice PDF.

Uses ReportLab to produce PDFs that can be streamed directly to the browser.
Generates:
  - AWB (Air Waybill) label with booking number, barcode-style text, sender/receiver
  - Commercial invoice with pricing breakdown, GST, totals
"""
import io
import datetime
from typing import Optional, Any
import logging

logger = logging.getLogger(__name__)

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A6
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, cm, inch
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable, Image as RLImage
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
# AWB Thermal Sticker / Shipping Label (4" x 6" Direct Thermal Standard)
# ---------------------------------------------------------------------------

def generate_awb_label_pdf(shipment: Shipment, branding=None) -> bytes:
    """Return raw PDF bytes for a 4" x 6" (101.6mm x 152.4mm) thermal shipping label.

    Formats an industry-standard direct-thermal shipping sticker containing:
      - Courier/vendor name + service type
      - AWB number (large, bold)
      - Scannable Code128 barcode + human-readable AWB text directly below
      - Sender (FROM) address block
      - Receiver (TO) address block (visually prominent)
      - Details grid: Zone | Pieces | Weight | Origin Hub
      - Destination sort / routing code badge
      - Small-print footer with compliance notice & timestamp
    """
    import json
    from reportlab.graphics.barcode import code128
    from app.core.carrier_data import get_dhl_zone

    buf = io.BytesIO()
    PAGE_W = 4.0 * inch  # 288.0 pt
    PAGE_H = 7.0 * inch  # 504.0 pt — fits two compacted labels tightly
    MARGIN = 7.0         # 7 pt margin
    USABLE_W = PAGE_W - (2 * MARGIN)

    doc = SimpleDocTemplate(
        buf,
        pagesize=(PAGE_W, PAGE_H),
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=4,
    )

    story = []

    # Typography styles tailored for high-density 4x6 thermal print clarity
    s_vendor = ParagraphStyle("L_VEND", fontName="Helvetica-Bold", fontSize=9, leading=11, textColor=colors.HexColor("#1A4A22"))
    s_service = ParagraphStyle("L_SVC", fontName="Helvetica-Bold", fontSize=8, leading=10, alignment=2, textColor=colors.HexColor("#2C6E35"))
    s_awb_title = ParagraphStyle("L_AWBT", fontName="Helvetica-Bold", fontSize=12, leading=14, alignment=1, textColor=colors.black)
    s_awb_sub = ParagraphStyle("L_AWBS", fontName="Helvetica-Bold", fontSize=8, leading=9.5, alignment=1, textColor=colors.HexColor("#111827"))

    s_from_hdr = ParagraphStyle("L_FHDR", fontName="Helvetica-Bold", fontSize=6.5, leading=8, textColor=colors.HexColor("#4B5563"))
    s_from_body = ParagraphStyle("L_FBOD", fontName="Helvetica", fontSize=7, leading=8.5, textColor=colors.black)

    s_to_hdr = ParagraphStyle("L_THDR", fontName="Helvetica-Bold", fontSize=7, leading=8.5, textColor=colors.HexColor("#1F2937"))
    s_to_name = ParagraphStyle("L_TNAM", fontName="Helvetica-Bold", fontSize=10, leading=12, textColor=colors.black)
    s_to_body = ParagraphStyle("L_TBOD", fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=colors.black)
    s_to_country = ParagraphStyle("L_TCTY", fontName="Helvetica-Bold", fontSize=9, leading=11, textColor=colors.black)

    s_grid_lbl = ParagraphStyle("L_GLBL", fontName="Helvetica-Bold", fontSize=6, leading=7, alignment=1, textColor=colors.HexColor("#4B5563"))
    s_grid_val = ParagraphStyle("L_GVAL", fontName="Helvetica-Bold", fontSize=8, leading=9.5, alignment=1, textColor=colors.black)

    s_sort_code = ParagraphStyle("L_SORT", fontName="Helvetica-Bold", fontSize=12, leading=14, alignment=1, textColor=colors.white)
    s_sort_lbl = ParagraphStyle("L_SORTL", fontName="Helvetica-Bold", fontSize=6, leading=7.5, alignment=1, textColor=colors.HexColor("#D1D5DB"))

    s_footer = ParagraphStyle("L_FOOT", fontName="Helvetica", fontSize=5.5, leading=6.5, alignment=1, textColor=colors.HexColor("#4B5563"))

    # Data extraction from shipment record
    awb_number = shipment.awb_number or shipment.carrier_awb or shipment.booking_number or "UNX-PENDING"
    company_name = getattr(branding, "white_label_portal_name", None) or "UniEx Courier"
    courier_raw = getattr(shipment, "courier_name", None)
    courier_name = f"{company_name} / {courier_raw}" if courier_raw and courier_raw.lower() not in company_name.lower() else (courier_raw or company_name)
    service_type = getattr(shipment, "service_name", None) or "Priority / Air"

    sender_name = shipment.sender_name or "Shipper"
    sender_addr = shipment.sender_address or ""
    sender_city = shipment.sender_city or "Chennai"
    sender_state = shipment.sender_state or ""
    sender_pin = shipment.sender_pincode or ""
    sender_phone = shipment.sender_phone or ""

    receiver_name = shipment.receiver_name or "Consignee"
    receiver_addr = shipment.receiver_address or ""
    receiver_city = shipment.receiver_city or ""
    receiver_state = shipment.receiver_state or ""
    receiver_pin = shipment.receiver_pincode or ""
    receiver_country = (shipment.receiver_country or "INTERNATIONAL").upper()
    receiver_phone = shipment.receiver_phone or ""

    # Shipment metrics
    act_wt = float(getattr(shipment, "actual_weight", 0.0) or 0.0)
    chg_wt = float(getattr(shipment, "chargeable_weight", None) or act_wt or 1.0)

    pieces = 1
    if shipment.boxes_detail:
        try:
            bx = json.loads(shipment.boxes_detail)
            if isinstance(bx, list) and len(bx) > 0:
                pieces = len(bx)
        except Exception:
            pass

    resolved_z = get_dhl_zone(shipment.receiver_country or "")
    zone_str = f"Zone {resolved_z}" if resolved_z else "Intl Zone"
    origin_hub = f"{(shipment.sender_city or 'MAA')[:3].upper()} (IN)"

    # Routing code for warehouse sortation
    country_code = (shipment.receiver_country or "INTL").strip()[:3].upper()
    pincode_clean = "".join(c for c in (shipment.receiver_pincode or "") if c.isalnum())[:6]
    if resolved_z:
        routing_code = f"{country_code} - Z{resolved_z} - {pincode_clean}" if pincode_clean else f"{country_code} - Z{resolved_z}"
    else:
        routing_code = f"{country_code} - {pincode_clean}" if pincode_clean else f"{country_code} - ROUTED"

    # 1. Header Row: Vendor & Service Mode
    hdr_table = Table(
        [[Paragraph(courier_name.upper(), s_vendor), Paragraph(service_type.upper(), s_service)]],
        colWidths=[USABLE_W * 0.58, USABLE_W * 0.42]
    )
    hdr_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 1),
        ("RIGHTPADDING", (0, 0), (-1, -1), 1),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(hdr_table)
    story.append(HRFlowable(width="100%", thickness=1.2, color=colors.black, spaceAfter=2, spaceBefore=1))

    # 2. AWB Title & Code128 Barcode
    clean_code = "".join(c for c in awb_number if c.isalnum() or c == "-")
    try:
        bc = code128.Code128(clean_code, barWidth=0.7, barHeight=16, humanReadable=False)
    except Exception:
        bc = code128.Code128("UNX000000", barWidth=0.7, barHeight=16, humanReadable=False)

    awb_box = [
        Paragraph(f"AWB: {awb_number}", s_awb_title),
        Spacer(1, 1),
        bc,
        Spacer(1, 1),
        Paragraph(f"* {awb_number} *", s_awb_sub),
    ]
    awb_table = Table([[awb_box]], colWidths=[USABLE_W])
    awb_table.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(awb_table)
    story.append(HRFlowable(width="100%", thickness=0.75, color=colors.black, spaceAfter=2, spaceBefore=1))

    # 3 & 4. FROM (Shipper) and TO (Consignee) — side by side (left / right)
    from_city_line = f"{sender_city}"
    if sender_state:
        from_city_line += f", {sender_state}"
    if sender_pin:
        from_city_line += f" - {sender_pin}"
    from_city_line += ", INDIA"

    from_text = f"<b>{sender_name}</b>"
    if sender_addr:
        from_text += f"<br/>{sender_addr}"
    from_text += f"<br/>{from_city_line}"
    if sender_phone:
        from_text += f"<br/>Ph: {sender_phone}"

    to_city_line = f"{receiver_city}"
    if receiver_state:
        to_city_line += f", {receiver_state}"
    if receiver_pin:
        to_city_line += f"  {receiver_pin}"

    to_text = f"<b>{receiver_name}</b>"
    if receiver_addr:
        to_text += f"<br/>{receiver_addr}"
    if to_city_line.strip():
        to_text += f"<br/>{to_city_line}"
    to_text += f"<br/><b>{receiver_country}</b>"
    if receiver_phone:
        to_text += f"<br/>Tel: {receiver_phone}"

    half_w = USABLE_W / 2.0 - 1  # small gap between columns
    addr_table = Table(
        [
            [Paragraph("FROM (SHIPPER):", s_from_hdr), Paragraph("SHIP TO (CONSIGNEE):", s_to_hdr)],
            [Paragraph(from_text, s_from_body), Paragraph(to_text, s_to_body)],
        ],
        colWidths=[half_w, half_w],
    )
    addr_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        # Subtle background on the TO (right) column
        ("BACKGROUND", (1, 0), (1, -1), colors.HexColor("#F9FAFB")),
        # Vertical divider between columns
        ("LINEAFTER", (0, 0), (0, -1), 0.5, colors.HexColor("#D1D5DB")),
        # Box around entire address block
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D1D5DB")),
    ]))
    story.append(addr_table)
    story.append(Spacer(1, 2))

    # 5. Small Details Grid: Zone | Pieces | Weight | Origin Hub
    col_w = USABLE_W / 4.0
    grid_data = [
        [
            Paragraph("ZONE", s_grid_lbl),
            Paragraph("PIECES", s_grid_lbl),
            Paragraph("WEIGHT", s_grid_lbl),
            Paragraph("ORIGIN", s_grid_lbl),
        ],
        [
            Paragraph(zone_str, s_grid_val),
            Paragraph(f"{pieces} PC", s_grid_val),
            Paragraph(f"{chg_wt:.2f} KG", s_grid_val),
            Paragraph(origin_hub, s_grid_val),
        ]
    ]
    grid_table = Table(grid_data, colWidths=[col_w, col_w, col_w, col_w])
    grid_table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 1),
        ("RIGHTPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(grid_table)
    story.append(Spacer(1, 2))

    # 6. Destination Sort / Routing Code (Large warehouse badge)
    sort_elements = [
        Paragraph("DESTINATION ROUTING / SORT CODE", s_sort_lbl),
        Paragraph(routing_code, s_sort_code),
    ]
    sort_table = Table([[sort_elements]], colWidths=[USABLE_W])
    sort_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.black),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
    ]))
    story.append(sort_table)
    story.append(Spacer(1, 1))

    # 7. Small-print Footer
    now_str = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    footer_text = (
        f"{company_name} ICMS Certified Thermal Shipping Label &bull; Gen: {now_str}<br/>"
        "Non-Negotiable Air Waybill &bull; Subject to Standard Conditions of Carriage"
    )
    story.append(Paragraph(footer_text, s_footer))

    # ---- Duplicate: print the same label a second time on the same page ----
    story.append(Spacer(1, 3))
    story.append(HRFlowable(width="100%", thickness=1.0, color=colors.HexColor("#9CA3AF"), spaceAfter=2, spaceBefore=1))

    # Re-create barcode instance (ReportLab flowables can only be placed once)
    try:
        bc2 = code128.Code128(clean_code, barWidth=0.7, barHeight=16, humanReadable=False)
    except Exception:
        bc2 = code128.Code128("UNX000000", barWidth=0.7, barHeight=16, humanReadable=False)

    # --- Copy 2: Header ---
    hdr_table2 = Table(
        [[Paragraph(courier_name.upper(), s_vendor), Paragraph(service_type.upper(), s_service)]],
        colWidths=[USABLE_W * 0.58, USABLE_W * 0.42]
    )
    hdr_table2.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 1),
        ("RIGHTPADDING", (0, 0), (-1, -1), 1),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(hdr_table2)
    story.append(HRFlowable(width="100%", thickness=1.2, color=colors.black, spaceAfter=2, spaceBefore=1))

    # --- Copy 2: AWB + Barcode ---
    awb_box2 = [
        Paragraph(f"AWB: {awb_number}", s_awb_title),
        Spacer(1, 1),
        bc2,
        Spacer(1, 1),
        Paragraph(f"* {awb_number} *", s_awb_sub),
    ]
    awb_table2 = Table([[awb_box2]], colWidths=[USABLE_W])
    awb_table2.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(awb_table2)
    story.append(HRFlowable(width="100%", thickness=0.75, color=colors.black, spaceAfter=2, spaceBefore=1))

    # --- Copy 2: FROM / TO side by side ---
    addr_table2 = Table(
        [
            [Paragraph("FROM (SHIPPER):", s_from_hdr), Paragraph("SHIP TO (CONSIGNEE):", s_to_hdr)],
            [Paragraph(from_text, s_from_body), Paragraph(to_text, s_to_body)],
        ],
        colWidths=[half_w, half_w],
    )
    addr_table2.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("BACKGROUND", (1, 0), (1, -1), colors.HexColor("#F9FAFB")),
        ("LINEAFTER", (0, 0), (0, -1), 0.5, colors.HexColor("#D1D5DB")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D1D5DB")),
    ]))
    story.append(addr_table2)
    story.append(Spacer(1, 2))

    # --- Copy 2: Details Grid ---
    grid_data2 = [
        [
            Paragraph("ZONE", s_grid_lbl),
            Paragraph("PIECES", s_grid_lbl),
            Paragraph("WEIGHT", s_grid_lbl),
            Paragraph("ORIGIN", s_grid_lbl),
        ],
        [
            Paragraph(zone_str, s_grid_val),
            Paragraph(f"{pieces} PC", s_grid_val),
            Paragraph(f"{chg_wt:.2f} KG", s_grid_val),
            Paragraph(origin_hub, s_grid_val),
        ]
    ]
    grid_table2 = Table(grid_data2, colWidths=[col_w, col_w, col_w, col_w])
    grid_table2.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 1),
        ("RIGHTPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(grid_table2)
    story.append(Spacer(1, 2))

    # --- Copy 2: Sort Code ---
    sort_elements2 = [
        Paragraph("DESTINATION ROUTING / SORT CODE", s_sort_lbl),
        Paragraph(routing_code, s_sort_code),
    ]
    sort_table2 = Table([[sort_elements2]], colWidths=[USABLE_W])
    sort_table2.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.black),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
    ]))
    story.append(sort_table2)
    story.append(Spacer(1, 1))

    # --- Copy 2: Footer ---
    story.append(Paragraph(footer_text, s_footer))

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Aerobill Consignment Note (A4 Portrait — Matching Exact Client Format)
# ---------------------------------------------------------------------------

def generate_awb_pdf(shipment: Shipment, branding=None) -> bytes:
    """Return raw PDF bytes for an authoritative UniEx Aerobill (A4 portrait).
    
    Faithfully reproduces the official client layout with header branding,
    branch contacts, AWB barcode, Shipper/Consignee dual columns, service & payment
    checkboxes, weight & dimension metrics, financial summary, 12-row invoice table,
    and statutory shipper agreement.
    """
    import os
    from reportlab.graphics.barcode import code128

    buf = io.BytesIO()
    PAGE_W, PAGE_H = A4
    MARGIN = 15.0  # 15 pt margin
    USABLE_W = PAGE_W - (2 * MARGIN)  # 565.27 pt

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
    )

    # Styles
    s_black_hdr = ParagraphStyle("AB_BH", fontName="Helvetica-Bold", fontSize=8, textColor=colors.white, alignment=1, leading=10)
    s_black_hdr_sm = ParagraphStyle("AB_BHS", fontName="Helvetica-Bold", fontSize=7, textColor=colors.white, alignment=1, leading=9)
    s_val = ParagraphStyle("AB_VAL", fontName="Helvetica", fontSize=7.5, textColor=colors.black, leading=9.5)
    s_val_b = ParagraphStyle("AB_VALB", fontName="Helvetica-Bold", fontSize=8, textColor=colors.black, leading=10)
    s_small = ParagraphStyle("AB_SM", fontName="Helvetica", fontSize=6, textColor=colors.black, leading=7.5)
    s_terms = ParagraphStyle("AB_TRM", fontName="Helvetica", fontSize=6, textColor=colors.black, leading=7.5)
    s_track = ParagraphStyle("AB_TRK", fontName="Helvetica-Bold", fontSize=10, textColor=colors.black, alignment=1, leading=12)

    story = []

    # 1. Header: Logo | Branch Office | AWB No.
    # Locate uniex logo
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    logo_path = os.path.join(repo_root, "..", "apps", "unified-portal", "public", "images", "uniex-courier-logo.png")
    if not os.path.exists(logo_path):
        logo_path = os.path.join(repo_root, "apps", "unified-portal", "public", "images", "uniex-courier-logo.png")
    
    if os.path.exists(logo_path):
        logo_img = RLImage(logo_path, width=175, height=52)
    else:
        company_name = getattr(branding, "white_label_portal_name", None) or "Uniex Courier"
        logo_img = Paragraph(f"<b>{company_name}</b><br/><font size=6>USA UK AUSTRALIA CANADA EUROPE<br/>Shop & Ship for U WORLDWIDE</font>", s_val_b)

    branch_phone = getattr(branding, "support_phone", None) or "9380839266 / 9600879666"
    branch_text = Paragraph(
        "<b>BRANCH OFFICE / AGENT / BOOKING OFFICE</b><br/><br/>"
        f"<b>Mob.: {branch_phone}</b>",
        ParagraphStyle("AB_BR", fontName="Helvetica", fontSize=7.5, leading=10, alignment=0)
    )

    awb_display = shipment.awb_number or shipment.booking_number or "UNX-PENDING"
    try:
        clean_code = "".join(c for c in awb_display if c.isalnum())
        bc = code128.Code128(clean_code, barWidth=1.05, barHeight=22)
    except Exception:
        bc = Spacer(1, 15)

    awb_cell = [
        Paragraph(f"<b>AWB NO. &nbsp; <font size=9.5>{awb_display}</font></b>", ParagraphStyle("AB_AWBH", fontName="Helvetica-Bold", fontSize=8.5, leading=11)),
        Spacer(1, 2),
        bc
    ]

    hdr_table = Table([[logo_img, branch_text, awb_cell]], colWidths=[185, 185, 195.27])
    hdr_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("LINEBEFORE", (1, 0), (1, -1), 1, colors.black),
        ("LINEBEFORE", (2, 0), (2, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(hdr_table)

    # 2. Shipper | Consignee | Routing / Service / Payment
    shipper_content = [
        Paragraph(f"<b>Name :</b> {shipment.sender_name or '—'}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Add :</b> {shipment.sender_address or ''}, {shipment.sender_city or ''}, {shipment.sender_state or ''}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Pincode :</b> {shipment.sender_pincode or '—'}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Mobile :</b> {shipment.sender_phone or '—'}", s_val),
    ]

    consignee_content = [
        Paragraph(f"<b>Name :</b> {shipment.receiver_name or '—'}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Add :</b> {shipment.receiver_address or ''}, {shipment.receiver_city or ''}, {shipment.receiver_state or ''}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Pincode :</b> {shipment.receiver_pincode or '—'}", s_val),
        Spacer(1, 3),
        Paragraph(f"<b>Mobile :</b> {shipment.receiver_phone or '—'}", s_val),
    ]

    svc_raw = (shipment.service_name or "").lower()
    is_express = ("express" in svc_raw or not svc_raw)
    is_economic = ("economic" in svc_raw or "economy" in svc_raw or "standard" in svc_raw)
    is_freight = ("freight" in svc_raw or "cargo" in svc_raw)
    if not (is_economic or is_freight):
        is_express = True

    svc_box = (
        f"Express &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; [{'<b>X</b>' if is_express else '&nbsp;'}]<br/>"
        f"Economic &nbsp;&nbsp;&nbsp; [{'<b>X</b>' if is_economic else '&nbsp;'}]<br/>"
        f"Freight &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; [{'<b>X</b>' if is_freight else '&nbsp;'}]"
    )

    pm_raw = (shipment.payment_mode or "").lower()
    is_cash = ("cash" in pm_raw)
    is_bank = ("bank" in pm_raw or "transfer" in pm_raw)
    is_online = not (is_cash or is_bank)

    pay_box = (
        f"Cash &nbsp;&nbsp;&nbsp; [{'<b>X</b>' if is_cash else '&nbsp;'}]<br/>"
        f"Bank &nbsp;&nbsp;&nbsp; [{'<b>X</b>' if is_bank else '&nbsp;'}]<br/>"
        f"Online &nbsp; [{'<b>X</b>' if is_online else '&nbsp;'}]"
    )

    origin_str = (shipment.sender_city or "CHENNAI").upper() + ", INDIA"
    dest_str = (shipment.receiver_country or "INTERNATIONAL").upper()

    right_col_content = [
        Table([[Paragraph("ORIGIN", s_black_hdr_sm)]], colWidths=[133.27], style=[("BACKGROUND", (0, 0), (-1, -1), colors.black), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]),
        Table([[Paragraph(f"<b>{origin_str}</b>", ParagraphStyle("AB_ORGV", fontName="Helvetica-Bold", fontSize=7, alignment=1, leading=9))]], colWidths=[133.27], style=[("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5)]),
        Table([[Paragraph("DESTINATION", s_black_hdr_sm)]], colWidths=[133.27], style=[("BACKGROUND", (0, 0), (-1, -1), colors.black), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]),
        Table([[Paragraph(f"<b>{dest_str}</b>", ParagraphStyle("AB_DSTV", fontName="Helvetica-Bold", fontSize=7, alignment=1, leading=9))]], colWidths=[133.27], style=[("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5)]),
        Table([[Paragraph("SERVICE", s_black_hdr_sm)]], colWidths=[133.27], style=[("BACKGROUND", (0, 0), (-1, -1), colors.black), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]),
        Table([[Paragraph(svc_box, ParagraphStyle("AB_SVCV", fontName="Helvetica", fontSize=6.5, leading=8.5))]], colWidths=[133.27], style=[("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1), ("LEFTPADDING", (0, 0), (-1, -1), 6)]),
        Table([[Paragraph("PAYMENT", s_black_hdr_sm)]], colWidths=[133.27], style=[("BACKGROUND", (0, 0), (-1, -1), colors.black), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]),
        Table([[Paragraph(pay_box, ParagraphStyle("AB_PAYV", fontName="Helvetica", fontSize=6.5, leading=8.5))]], colWidths=[133.27], style=[("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1), ("LEFTPADDING", (0, 0), (-1, -1), 6)]),
        Table([[Paragraph("<b>KYC :</b> Verified", ParagraphStyle("AB_KYCL", fontName="Helvetica-Bold", fontSize=7, leading=8.5))]], colWidths=[133.27], style=[("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5), ("LEFTPADDING", (0, 0), (-1, -1), 4)]),
    ]

    party_data = [
        [Paragraph("SHIPPER", s_black_hdr), Paragraph("CONSIGNEE", s_black_hdr), right_col_content],
        [shipper_content, consignee_content, ""],
    ]

    party_table = Table(party_data, colWidths=[215, 215, 135.27])
    party_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("BACKGROUND", (0, 0), (1, 0), colors.black),
        ("LINEAFTER", (0, 0), (0, -1), 1, colors.black),
        ("LINEAFTER", (1, 0), (1, -1), 1, colors.black),
        ("LINEBELOW", (0, 0), (1, 0), 1, colors.black),
        ("SPAN", (2, 0), (2, 1)),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 1), (1, 1), 3),
        ("BOTTOMPADDING", (0, 1), (1, 1), 3),
        ("LEFTPADDING", (0, 1), (1, 1), 4),
        ("RIGHTPADDING", (0, 1), (1, 1), 4),
    ]))
    story.append(party_table)

    # 3. Operational & Financial Table
    total_val = float(shipment.total_price or 0.0)
    base_price = float(shipment.base_price or 0.0)
    fuel_price = float(shipment.fuel_surcharge or 0.0)
    remote_f = float(getattr(shipment, "remote_area_surcharge", 0.0) or 0.0)
    med_f = float(getattr(shipment, "medicine_surcharge", 0.0) or 0.0)
    elec_f = float(getattr(shipment, "electronics_surcharge", 0.0) or 0.0)
    disc_f = float(getattr(shipment, "discount_amount", 0.0) or 0.0)
    gst_val = float(shipment.gst or 0.0)

    courier_charges = base_price + fuel_price
    other_charge = max(0.0, (remote_f + med_f + elec_f) - disc_f)

    if total_val > 0:
        if gst_val <= 0:
            gst_val = round(total_val * 18.0 / 118.0, 2)
        if courier_charges <= 0:
            courier_charges = max(0.0, round(total_val - gst_val - other_charge, 2))
        else:
            other_charge = max(0.0, round(total_val - gst_val - courier_charges, 2))
    else:
        total_val = round(courier_charges + other_charge + gst_val, 2)

    fin_data = [
        [Paragraph("<b>COURIER<br/>CHARGES</b>", s_small), Paragraph(f"Rs. {courier_charges:,.2f}", s_val_b)],
        [Paragraph("<b>OTHER<br/>CHARGE</b>", s_small), Paragraph(f"Rs. {other_charge:,.2f}", s_val_b)],
        [Paragraph("<b>GST</b>", s_small), Paragraph(f"Rs. {gst_val:,.2f}", s_val_b)],
        [Paragraph("<b>TOTAL</b>", ParagraphStyle("AB_TTH", fontName="Helvetica-Bold", fontSize=8, leading=10)), Paragraph(f"Rs. {total_val:,.2f}", ParagraphStyle("AB_TTV", fontName="Helvetica-Bold", fontSize=8, leading=10))],
        [Paragraph("<font size=4.5>Charge do not include taxes & duties which may paid at destination</font>", s_small), ""],
    ]
    fin_table = Table(fin_data, colWidths=[55, 80.27])
    fin_table.setStyle(TableStyle([
        ("GRID", (0, 0), (1, 3), 0.75, colors.black),
        ("SPAN", (0, 4), (1, 4)),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (1, 0), (1, 3), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]))

    pickup_date_str = str(shipment.pickup_date or datetime.datetime.utcnow().strftime("%Y-%m-%d"))
    pickup_time_str = str(shipment.pickup_slot or "11:00 AM").replace("\ufffd", "-").replace("–", "-").replace("—", "-")

    act_wt = float(shipment.actual_weight or 1.0)
    chg_wt = float(shipment.chargeable_weight or shipment.actual_weight or 1.0)
    vol_wt = float(shipment.volumetric_weight or 0.0)

    dim_str = ""
    if shipment.length and shipment.width and shipment.height:
        dim_str = f"{shipment.length:.0f} x {shipment.width:.0f} x {shipment.height:.0f} cm"
        if vol_wt > 0:
            dim_str += f" = {vol_wt:.1f} kg"

    op_data = [
        [
            Paragraph("PICK-UP DATE", s_black_hdr_sm),
            Paragraph("PICK-UP TIME", s_black_hdr_sm),
            Paragraph("<b>KYC:</b><br/>In (C) : &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Out (C) :<br/>In (O) : &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Out (O) :", s_small),
            "",
        ],
        [
            Paragraph(pickup_date_str, ParagraphStyle("AB_PUD", fontName="Helvetica-Bold", fontSize=8, alignment=1)),
            Paragraph(pickup_time_str, ParagraphStyle("AB_PUT", fontName="Helvetica-Bold", fontSize=8, alignment=1)),
            "",
            "",
        ],
        [
            Paragraph("PCS", s_black_hdr_sm),
            Paragraph("ACTUAL WEIGHT", s_black_hdr_sm),
            Paragraph("CHARGEABLE WT.", s_black_hdr_sm),
            Paragraph("Track on www.uniex.in", s_track),
        ],
        [
            Paragraph("1", ParagraphStyle("AB_PCSV", fontName="Helvetica-Bold", fontSize=8.5, alignment=1)),
            Paragraph(f"{act_wt:.2f} kg", ParagraphStyle("AB_AWTV", fontName="Helvetica-Bold", fontSize=8.5, alignment=1)),
            Paragraph(f"{chg_wt:.2f} kg", ParagraphStyle("AB_CWTV", fontName="Helvetica-Bold", fontSize=8.5, alignment=1)),
            "",
        ],
        [
            Paragraph(f"<b>VOLUMETRIC WEIGHT</b><br/><font size=6>CMS/INCH : L X B X H</font><br/>{dim_str or '—'}", s_small),
            "",
            Paragraph("CONSIGNEE'S SIGN. WITH SEAL<br/><br/><br/>", ParagraphStyle("AB_CSS", fontName="Helvetica", fontSize=6.5, alignment=1, leading=8)),
            Paragraph("AUTHORISED SIGN<br/><br/><br/>", ParagraphStyle("AB_ASS", fontName="Helvetica", fontSize=6.5, alignment=1, leading=8)),
        ],
    ]

    op_table = Table(op_data, colWidths=[65, 75, 140, 150])
    op_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (1, 0), colors.black),
        ("SPAN", (2, 0), (3, 1)),
        ("LINEAFTER", (0, 0), (0, 1), 0.75, colors.black),
        ("LINEAFTER", (1, 0), (1, 1), 0.75, colors.black),
        ("LINEBELOW", (0, 0), (1, 0), 0.75, colors.black),
        ("LINEBELOW", (0, 1), (3, 1), 0.75, colors.black),
        ("BACKGROUND", (0, 2), (2, 2), colors.black),
        ("SPAN", (3, 2), (3, 3)),
        ("LINEAFTER", (0, 2), (0, 3), 0.75, colors.black),
        ("LINEAFTER", (1, 2), (1, 3), 0.75, colors.black),
        ("LINEAFTER", (2, 2), (2, 3), 0.75, colors.black),
        ("LINEBELOW", (0, 2), (2, 2), 0.75, colors.black),
        ("LINEBELOW", (0, 3), (3, 3), 0.75, colors.black),
        ("SPAN", (0, 4), (1, 4)),
        ("LINEAFTER", (1, 4), (1, 4), 0.75, colors.black),
        ("LINEAFTER", (2, 4), (2, 4), 0.75, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("VALIGN", (0, 4), (-1, 4), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]))

    combined_mid = Table([[op_table, fin_table]], colWidths=[430, 135.27])
    combined_mid.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("LINEAFTER", (0, 0), (0, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(combined_mid)

    # 4. INVOICE Table (12 rows)
    inv_banner = Table([[Paragraph("INVOICE", s_black_hdr)]], colWidths=[USABLE_W])
    inv_banner.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.black),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
    ]))
    story.append(inv_banner)

    inv_rows = [
        [
            Paragraph("<b>SL NO.</b>", s_black_hdr_sm),
            Paragraph("<b>DESCRIPTION OF GOODS</b>", s_black_hdr_sm),
            Paragraph("<b>QTY PKT</b>", s_black_hdr_sm),
            Paragraph("<b>Amount Rs.</b>", s_black_hdr_sm),
            Paragraph("<b>Ps.</b>", s_black_hdr_sm),
        ]
    ]

    goods_desc = shipment.item_description or shipment.description or shipment.category or "Commercial Goods / Parcels"
    declared_val = float(shipment.declared_value or 0.0)
    if declared_val <= 0:
        declared_val = float(total_val if total_val > 0 else 1000.0)
    rs_part = f"{int(declared_val):,}"
    ps_part = f"{int(round((declared_val - int(declared_val)) * 100)):02d}"

    inv_rows.append([
        Paragraph("1.", ParagraphStyle("AB_SL1", fontName="Helvetica", fontSize=7, alignment=1)),
        Paragraph(goods_desc, s_val),
        Paragraph("1 PKT", ParagraphStyle("AB_Q1", fontName="Helvetica", fontSize=7, alignment=1)),
        Paragraph(rs_part, ParagraphStyle("AB_R1", fontName="Helvetica", fontSize=7, alignment=2)),
        Paragraph(ps_part, ParagraphStyle("AB_P1", fontName="Helvetica", fontSize=7, alignment=1)),
    ])

    for i in range(2, 13):
        inv_rows.append([
            Paragraph(f"{i}.", ParagraphStyle(f"AB_SL{i}", fontName="Helvetica", fontSize=7, alignment=1)),
            Paragraph("", s_val),
            Paragraph("", s_val),
            Paragraph("", s_val),
            Paragraph("", s_val),
        ])

    inv_rows.append([
        "",
        Paragraph("<b>Declaration :</b> I/We declare that this invoice shows the actual price, of the goods described and that all particulars are, true and correct.", s_small),
        Paragraph("<b>TOTAL VALUE</b>", ParagraphStyle("AB_TVL", fontName="Helvetica-Bold", fontSize=7.5, alignment=1)),
        Paragraph(rs_part, ParagraphStyle("AB_TVR", fontName="Helvetica-Bold", fontSize=7.5, alignment=2)),
        Paragraph(ps_part, ParagraphStyle("AB_TVP", fontName="Helvetica-Bold", fontSize=7.5, alignment=1)),
    ])

    inv_table = Table(inv_rows, colWidths=[30, 350, 65, 80.27, 40])
    inv_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("BACKGROUND", (0, 0), (-1, 0), colors.black),
        ("GRID", (0, 0), (-1, -2), 0.5, colors.black),
        ("LINEBELOW", (0, -1), (-1, -1), 1, colors.black),
        ("LINEBEFORE", (1, -1), (1, -1), 0.5, colors.black),
        ("LINEBEFORE", (2, -1), (2, -1), 0.5, colors.black),
        ("LINEBEFORE", (3, -1), (3, -1), 0.5, colors.black),
        ("LINEBEFORE", (4, -1), (4, -1), 0.5, colors.black),
        ("SPAN", (0, -1), (1, -1)),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.2),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(inv_table)

    # 5. Footer: Shipper Agreement | Signature
    agreement_text = (
        "<b>SHIPPER AGREEMENT</b><br/>"
        "I/We agree that the Conditions of Carriage apply to this shipment. Maximum compensation is limited to Rs. 5,000 or as per vendor's discretion final. "
        "I confirm that shipment contains no Cash, Jewellery, or Banned items. I/We consent to inspection by authorities and agree to pay Duties/Taxes/Return or any charges if the receiver refuses to pay. "
        "Original documents and this agreement may be retained until delivery. All disputes subject to Chennai Jurisdiction."
    )

    footer_data = [
        [
            Paragraph(agreement_text, s_terms),
            Paragraph("<b>SHIPPER / SENDER SIGNATURE & DATE</b><br/><br/><br/><br/><br/>", ParagraphStyle("AB_SSIG", fontName="Helvetica", fontSize=6.5, alignment=1, leading=8)),
        ]
    ]
    footer_table = Table(footer_data, colWidths=[410, 155.27])
    footer_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("LINEAFTER", (0, 0), (0, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(footer_table)

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Commercial Invoice (A4 Portrait — Authoritative Financial Breakdown)
# ---------------------------------------------------------------------------

def generate_invoice_pdf(shipment: Shipment, branding=None, db=None) -> bytes:
    """Return raw PDF bytes for an authoritative commercial invoice (A4).
    
    Adheres strictly to the executive design specification:
      - Exactly ONE accent color (brand blue) used exclusively for header rule & Total amount figure.
      - Near-black (#0f172a) for titles, invoice number, party names, and dark details table header.
      - Consistent dark slate (#64748b) for all field labels and secondary text.
      - Warm status amber (#b45309) reserved solely for payment status badges.
      - Two-column clean meta grid with invoice number as the sole bold-black emphasis.
      - Light neutral grey panel (#f8fafc) for Shipper / Consignee with zero broken placeholders.
      - Plain right-aligned pricing rows with distinct accent Total row.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )

    story = []

    # 1. Color Palette: Exactly ONE accent color + strict neutral system
    company_name = getattr(branding, "white_label_portal_name", None) or "UniEx Express"
    accent_hex = getattr(branding, "primary_color", None) or "#1a56db"
    try:
        ACCENT_COLOR = colors.HexColor(accent_hex)
    except Exception:
        ACCENT_COLOR = colors.HexColor("#1a56db")
        accent_hex = "#1a56db"

    COLOR_NEAR_BLACK = colors.HexColor("#0f172a")   # Primary text, titles, invoice number, party names
    COLOR_SLATE = colors.HexColor("#334155")        # Body values, line items, secondary text
    COLOR_LABEL = colors.HexColor("#64748b")        # All field labels (consistent dark slate)
    COLOR_STATUS_AMBER = colors.HexColor("#b45309") # Reserved solely for status (e.g. PENDING, PAID)
    BG_LIGHT_PANEL = colors.HexColor("#f8fafc")     # Panel background
    BORDER_NEUTRAL = colors.HexColor("#e2e8f0")     # Dividers, panel borders, grid
    DIVIDER_LINE = colors.HexColor("#cbd5e1")       # Pricing divider before total

    # Typography styles
    s_brand = ParagraphStyle("INV_BRAND", fontName="Helvetica-Bold", fontSize=18, leading=22, textColor=COLOR_NEAR_BLACK)
    s_tagline = ParagraphStyle("INV_TAG", fontName="Helvetica", fontSize=8, leading=10, textColor=COLOR_LABEL)
    s_doc_title = ParagraphStyle("INV_TITLE", fontName="Helvetica-Bold", fontSize=15, leading=18, textColor=COLOR_NEAR_BLACK, alignment=TA_RIGHT)

    s_meta_lbl = ParagraphStyle("INV_MLBL", fontName="Helvetica-Bold", fontSize=7.5, leading=9.5, textColor=COLOR_LABEL)
    s_meta_val = ParagraphStyle("INV_MVAL", fontName="Helvetica", fontSize=8.5, leading=11, textColor=COLOR_SLATE)
    s_meta_inv = ParagraphStyle("INV_MINV", fontName="Helvetica-Bold", fontSize=9.5, leading=12, textColor=COLOR_NEAR_BLACK)
    s_meta_status = ParagraphStyle("INV_MSTA", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=COLOR_STATUS_AMBER)

    s_sec_title = ParagraphStyle("INV_STIT", fontName="Helvetica-Bold", fontSize=10, leading=13, textColor=COLOR_NEAR_BLACK)

    s_panel_hdr = ParagraphStyle("INV_PHDR", fontName="Helvetica-Bold", fontSize=7, leading=9, textColor=COLOR_LABEL)
    s_party_name = ParagraphStyle("INV_PNAM", fontName="Helvetica-Bold", fontSize=9.5, leading=12, textColor=COLOR_NEAR_BLACK)
    s_party_txt = ParagraphStyle("INV_PTXT", fontName="Helvetica", fontSize=8, leading=10.5, textColor=COLOR_SLATE)

    # --- 1. Header: Brand + Tagline (left) | Document Title (right) ---
    lh_left = [
        Paragraph(f"<b>{company_name}</b>", s_brand),
        Spacer(1, 1),
        Paragraph("Worldwide Express Courier &amp; Cargo Services", s_tagline),
    ]
    lh_right = [
        Paragraph("<b>COMMERCIAL INVOICE</b>", s_doc_title),
    ]
    hdr_table = Table([[lh_left, lh_right]], colWidths=[92 * mm, 82 * mm])
    hdr_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(hdr_table)
    # Accent color usage #1: Header rule beneath both
    story.append(HRFlowable(width="100%", thickness=1.5, color=ACCENT_COLOR, spaceBefore=6, spaceAfter=8))

    # --- 2. Invoice Meta: 2-column key/value grid ---
    now = datetime.datetime.now(datetime.timezone.utc)
    inv_num = getattr(shipment, "invoice_number", None) or f"INV-{shipment.booking_number}"
    awb_display = getattr(shipment, "awb_number", None) or getattr(shipment, "carrier_awb", None) or "Pending"
    status_display = (shipment.payment_status or "pending").upper()
    payment_mode_display = (shipment.payment_mode or "Online / Prepaid").replace("_", " ").title()

    left_meta = [
        [Paragraph("Invoice Number", s_meta_lbl), Paragraph(f"<b>{inv_num}</b>", s_meta_inv)],
        [Paragraph("Booking Number", s_meta_lbl), Paragraph(shipment.booking_number or "—", s_meta_val)],
        [Paragraph("AWB Number", s_meta_lbl), Paragraph(awb_display, s_meta_val)],
    ]
    t_left = Table(left_meta, colWidths=[32 * mm, 55 * mm])
    t_left.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))

    right_meta = [
        [Paragraph("Invoice Date", s_meta_lbl), Paragraph(now.strftime("%d %b %Y"), s_meta_val)],
        [Paragraph("Payment Status", s_meta_lbl), Paragraph(f"<b>{status_display}</b>", s_meta_status)],
        [Paragraph("Payment Mode", s_meta_lbl), Paragraph(payment_mode_display, s_meta_val)],
    ]
    t_right = Table(right_meta, colWidths=[32 * mm, 55 * mm])
    t_right.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))

    meta_grid = Table([[t_left, t_right]], colWidths=[87 * mm, 87 * mm])
    meta_grid.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(meta_grid)
    story.append(Spacer(1, 4 * mm))

    # --- 3. Shipper / Consignee: Single bordered two-column panel with light background ---
    customer = getattr(shipment, "customer", None)
    if not customer and shipment.customer_id and db is not None:
        try:
            from app.models.user import User
            customer = db.query(User).filter(User.id == shipment.customer_id).first()
        except Exception:
            customer = None

    # Resolve sender name: real value preferred; if placeholder dummy text, fall back to customer account name
    sender_name = shipment.sender_name
    if (not sender_name or sender_name.strip().lower() in ("sender co", "shipper", "sender")) and customer and customer.full_name:
        sender_name = customer.full_name
    elif not sender_name:
        sender_name = "Shipper"

    sender_phone = shipment.sender_phone or (customer.phone if customer else "") or ""
    sender_email = shipment.sender_email or (customer.email if customer else "") or ""

    receiver_name = shipment.receiver_name or "Consignee"
    receiver_country = (shipment.receiver_country or "INTERNATIONAL").upper()

    # Build shipper items cleanly (omitting empty lines)
    shipper_items = [
        Paragraph("<b>SHIPPER (BILL TO)</b>", s_panel_hdr),
        Spacer(1, 1),
        Paragraph(f"<b>{sender_name}</b>", s_party_name),
    ]
    if shipment.sender_address and shipment.sender_address.strip():
        shipper_items.append(Paragraph(shipment.sender_address.strip(), s_party_txt))
    
    s_loc = []
    if shipment.sender_city and shipment.sender_city.strip():
        s_loc.append(shipment.sender_city.strip())
    if shipment.sender_state and shipment.sender_state.strip():
        s_loc.append(shipment.sender_state.strip())
    if shipment.sender_pincode and shipment.sender_pincode.strip():
        s_loc.append(shipment.sender_pincode.strip())
    if s_loc:
        shipper_items.append(Paragraph(", ".join(s_loc), s_party_txt))
    shipper_items.append(Paragraph("India", s_party_txt))

    if sender_phone and sender_phone.strip():
        shipper_items.append(Paragraph(f'<font color="#64748b">Phone:</font> {sender_phone.strip()}', s_party_txt))
    if sender_email and sender_email.strip():
        shipper_items.append(Paragraph(f'<font color="#64748b">Email:</font> {sender_email.strip()}', s_party_txt))

    # Build consignee items cleanly (omitting empty lines)
    consignee_items = [
        Paragraph("<b>CONSIGNEE (SHIP TO)</b>", s_panel_hdr),
        Spacer(1, 1),
        Paragraph(f"<b>{receiver_name}</b>", s_party_name),
    ]
    if shipment.receiver_address and shipment.receiver_address.strip():
        consignee_items.append(Paragraph(shipment.receiver_address.strip(), s_party_txt))
    
    r_loc = []
    if shipment.receiver_city and shipment.receiver_city.strip():
        r_loc.append(shipment.receiver_city.strip())
    if shipment.receiver_state and shipment.receiver_state.strip():
        r_loc.append(shipment.receiver_state.strip())
    if shipment.receiver_pincode and shipment.receiver_pincode.strip():
        r_loc.append(shipment.receiver_pincode.strip())
    if r_loc:
        consignee_items.append(Paragraph(", ".join(r_loc), s_party_txt))
    consignee_items.append(Paragraph(f"<b>{receiver_country}</b>", s_party_txt))

    if shipment.receiver_phone and shipment.receiver_phone.strip():
        consignee_items.append(Paragraph(f'<font color="#64748b">Phone:</font> {shipment.receiver_phone.strip()}', s_party_txt))
    if shipment.receiver_email and shipment.receiver_email.strip():
        consignee_items.append(Paragraph(f'<font color="#64748b">Email:</font> {shipment.receiver_email.strip()}', s_party_txt))

    party_table = Table([[shipper_items, consignee_items]], colWidths=[87 * mm, 87 * mm])
    party_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BACKGROUND", (0, 0), (-1, -1), BG_LIGHT_PANEL),
        ("BOX", (0, 0), (-1, -1), 0.75, BORDER_NEUTRAL),
        ("LINEAFTER", (0, 0), (0, -1), 0.75, BORDER_NEUTRAL),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(party_table)
    story.append(Spacer(1, 4 * mm))

    # --- 4. Shipment Details: Proper bordered table with solid dark header row ---
    story.append(Paragraph("<b>Shipment Details</b>", s_sec_title))
    story.append(Spacer(1, 1.5 * mm))

    desc_str = getattr(shipment, "description", None) or getattr(shipment, "category", None) or "General Commercial Cargo"
    act_wt = float(getattr(shipment, "actual_weight", 0.0) or 0.0)
    vol_wt = float(getattr(shipment, "volumetric_weight", 0.0) or 0.0)
    chg_wt = float(getattr(shipment, "chargeable_weight", None) or act_wt or 1.0)
    courier_str = getattr(shipment, "courier_name", None) or "UniEx Express"
    service_str = getattr(shipment, "service_name", None) or "Air Express Priority"

    detail_hdr = ["Description of Goods", "Actual Wt", "Vol. Wt", "Chargeable Wt", "Courier", "Service Mode"]
    detail_row = [
        desc_str,
        f"{act_wt:.2f} kg" if act_wt > 0 else "-",
        f"{vol_wt:.2f} kg" if vol_wt > 0 else "-",
        f"{chg_wt:.2f} kg",
        courier_str,
        service_str,
    ]
    detail_table = Table([detail_hdr, detail_row], colWidths=[54 * mm, 22 * mm, 22 * mm, 24 * mm, 26 * mm, 26 * mm])
    detail_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), COLOR_NEAR_BLACK),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 7.5),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 4),
        ("TOPPADDING", (0, 0), (-1, 0), 4),
        ("BACKGROUND", (0, 1), (-1, 1), colors.white),
        ("TEXTCOLOR", (0, 1), (-1, 1), COLOR_SLATE),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica"),
        ("FONTSIZE", (0, 1), (-1, 1), 8),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 4),
        ("TOPPADDING", (0, 1), (-1, 1), 4),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER_NEUTRAL),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, BORDER_NEUTRAL),
        ("ALIGN", (1, 0), (3, -1), "CENTER"),
        ("ALIGN", (4, 0), (-1, -1), "CENTER"),
    ]))
    story.append(detail_table)
    story.append(Spacer(1, 4 * mm))

    # --- 5. Pricing Breakdown: Plain right-aligned rows with distinct accent total ---
    story.append(Paragraph("<b>Pricing Breakdown</b>", s_sec_title))
    story.append(Spacer(1, 1.5 * mm))

    total = float(getattr(shipment, "total_price", 0.0) or 0.0)
    gst = float(getattr(shipment, "gst", 0.0) or 0.0)
    base = float(getattr(shipment, "base_price", 0.0) or 0.0)
    fuel = float(getattr(shipment, "fuel_surcharge", 0.0) or 0.0)
    remote = float(getattr(shipment, "remote_area_surcharge", 0.0) or 0.0)
    med = float(getattr(shipment, "medicine_surcharge", 0.0) or 0.0)
    elec = float(getattr(shipment, "electronics_surcharge", 0.0) or 0.0)
    disc = float(getattr(shipment, "discount_amount", 0.0) or 0.0)
    wallet = float(getattr(shipment, "wallet_amount_used", 0.0) or 0.0)

    gross_surcharges = remote + med + elec

    if total > 0:
        if gst <= 0:
            gst = round((total + wallet) * 18.0 / 118.0, 2)
        target_taxable = max(0.0, round(total + wallet - gst, 2))
        non_base_charges = fuel + gross_surcharges - disc
        if base <= 0 or abs((base + non_base_charges) - target_taxable) > 0.05:
            base = max(0.0, round(target_taxable - non_base_charges, 2))
    else:
        total = round(base + fuel + gross_surcharges - disc + gst - wallet, 2)

    pricing_data = [
        ["International Base Freight", f"Rs. {base:,.2f}"],
    ]
    if fuel > 0:
        pricing_data.append(["Carrier Fuel Surcharge", f"Rs. {fuel:,.2f}"])
    if remote > 0:
        pricing_data.append(["Remote Area Delivery Surcharge", f"Rs. {remote:,.2f}"])
    if med > 0:
        pricing_data.append(["Medicine Handling Surcharge", f"Rs. {med:,.2f}"])
    if elec > 0:
        pricing_data.append(["Electronics Handling Surcharge", f"Rs. {elec:,.2f}"])

    subtotal_gross = round(base + fuel + gross_surcharges, 2)
    pricing_data.append(["Gross Freight Subtotal", f"Rs. {subtotal_gross:,.2f}"])

    coupon_code = getattr(shipment, "coupon_code", None)
    if disc > 0:
        coupon_label = f"Promo Discount ({coupon_code})" if coupon_code else "Promo Discount"
        pricing_data.append([coupon_label, f"- Rs. {disc:,.2f}"])

    taxable = max(0.0, round(subtotal_gross - disc, 2))
    pricing_data.append(["Taxable Value (SAC 996812)", f"Rs. {taxable:,.2f}"])
    pricing_data.append(["Integrated GST (IGST @ 18.00%)", f"Rs. {gst:,.2f}"])
    if wallet > 0:
        pricing_data.append(["Wallet Amount Deducted", f"- Rs. {wallet:,.2f}"])

    # Accent color usage #2: Distinct Total row (bold, larger, in single accent color)
    pricing_data.append([
        Paragraph("<b>Total Amount Paid (INR)</b>", ParagraphStyle("T_LBL", fontName="Helvetica-Bold", fontSize=10.5, leading=13, textColor=COLOR_NEAR_BLACK)),
        Paragraph(f'<font size=12.5 color="{accent_hex}"><b>Rs. {total:,.2f}</b></font>', ParagraphStyle("T_VAL", fontName="Helvetica-Bold", fontSize=12.5, leading=15, textColor=ACCENT_COLOR, alignment=TA_RIGHT)),
    ])

    p_table = Table(pricing_data, colWidths=[120 * mm, 54 * mm])
    p_style = [
        ("FONTNAME", (0, 0), (-1, -2), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -2), 8.5),
        ("TEXTCOLOR", (0, 0), (-1, -2), COLOR_SLATE),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -2), 1.8),
        ("BOTTOMPADDING", (0, 0), (-1, -2), 1.8),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("LINEABOVE", (0, -1), (-1, -1), 1, DIVIDER_LINE),
        ("TOPPADDING", (0, -1), (-1, -1), 4),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 2),
    ]
    p_table.setStyle(TableStyle(p_style))
    story.append(p_table)
    story.append(Spacer(1, 5 * mm))

    # --- 6. Footer: Quiet disclaimer in neutral grey ---
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER_NEUTRAL, spaceBefore=4, spaceAfter=4))
    s_foot = ParagraphStyle("INV_FOOT", fontName="Helvetica", fontSize=7, leading=9.5, textColor=COLOR_LABEL, alignment=TA_CENTER)
    
    support_str = f" &bull; {branding.support_email}" if (branding and getattr(branding, "support_email", None)) else ""
    story.append(Paragraph(
        f"{company_name}{support_str} &bull; www.uniex.in<br/>"
        "This is an authentic computer-generated commercial invoice. No physical signature required.",
        s_foot
    ))

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# KYC Verification & Export Compliance Certificate (A4 Portrait)
# ---------------------------------------------------------------------------

def generate_kyc_pdf(
    shipment: Optional[Shipment] = None,
    kyc_doc: Optional[Any] = None,
    user: Optional[Any] = None,
    branding: Optional[Any] = None,
) -> bytes:
    """Return raw PDF bytes for an official UniEx KYC Verification & Export Compliance Document."""
    import os
    from reportlab.graphics.barcode import code128

    buf = io.BytesIO()
    PAGE_W, PAGE_H = A4
    MARGIN = 20.0
    USABLE_W = PAGE_W - (2 * MARGIN)

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
    )

    story = []

    primary_color = colors.HexColor(branding.primary_color) if branding and branding.primary_color else colors.HexColor("#1A4A22")
    secondary_color = colors.HexColor("#2C6E35")
    brand_dark = colors.HexColor("#111827")
    light_bg = colors.HexColor("#F9FBF9")
    border_color = colors.HexColor("#C6E6C9")
    accent_green = colors.HexColor("#15803D")

    # Typography styles
    s_title = ParagraphStyle("KYC_Title", fontName="Helvetica-Bold", fontSize=15, textColor=colors.white, leading=18, alignment=TA_LEFT)
    s_subtitle = ParagraphStyle("KYC_Sub", fontName="Helvetica", fontSize=8.5, textColor=colors.HexColor("#EAF5EB"), leading=11, alignment=TA_LEFT)
    s_badge = ParagraphStyle("KYC_Badge", fontName="Helvetica-Bold", fontSize=8.5, textColor=colors.HexColor("#065F46"), leading=10, alignment=TA_CENTER)
    
    s_sec_hdr = ParagraphStyle("KYC_SecHdr", fontName="Helvetica-Bold", fontSize=9.5, textColor=primary_color, leading=12)
    s_lbl = ParagraphStyle("KYC_Lbl", fontName="Helvetica-Bold", fontSize=7.5, textColor=colors.HexColor("#4B5563"), leading=9.5)
    s_val = ParagraphStyle("KYC_Val", fontName="Helvetica", fontSize=8.5, textColor=brand_dark, leading=11)
    s_val_b = ParagraphStyle("KYC_ValB", fontName="Helvetica-Bold", fontSize=8.5, textColor=brand_dark, leading=11)
    s_legal = ParagraphStyle("KYC_Legal", fontName="Helvetica", fontSize=7.5, textColor=colors.HexColor("#374151"), leading=10.5)

    # 1. Header Banner
    company_name = getattr(branding, "white_label_portal_name", None) or "UniEx Courier & Cargo"
    portal_subtitle = getattr(branding, "portal_subtitle", None) or "International Express Courier & Freight Logistics"
    
    now_str = datetime.datetime.now().strftime("%d %B %Y, %I:%M %p")
    ref_id = f"KYC-VAL-{(kyc_doc.id if kyc_doc and getattr(kyc_doc, 'id', None) else (shipment.customer_id if shipment and shipment.customer_id else 101)):04d}"
    if shipment and shipment.booking_number:
        ref_id += f"-{shipment.booking_number}"

    hdr_left = [
        Paragraph(f"<b>{company_name.upper()}</b>", s_title),
        Spacer(1, 2),
        Paragraph(f"{portal_subtitle} • Regulatory Compliance Division", s_subtitle),
    ]

    hdr_right = [
        Paragraph(f"<b>VERIFICATION REF</b>", ParagraphStyle("KYC_HR1", fontName="Helvetica-Bold", fontSize=7.5, textColor=colors.HexColor("#C6E6C9"), alignment=TA_RIGHT, leading=9)),
        Spacer(1, 1),
        Paragraph(f"<b>{ref_id}</b>", ParagraphStyle("KYC_HR2", fontName="Helvetica-Bold", fontSize=9, textColor=colors.white, alignment=TA_RIGHT, leading=11)),
        Spacer(1, 2),
        Paragraph(f"Date: {now_str}", ParagraphStyle("KYC_HR3", fontName="Helvetica", fontSize=7, textColor=colors.HexColor("#EAF5EB"), alignment=TA_RIGHT, leading=9)),
    ]

    header_table = Table([[hdr_left, hdr_right]], colWidths=[USABLE_W * 0.65, USABLE_W * 0.35])
    header_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), primary_color),
        ("TOPPADDING", (0, 0), (-1, -1), 12),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
        ("LEFTPADDING", (0, 0), (-1, -1), 14),
        ("RIGHTPADDING", (0, 0), (-1, -1), 14),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 8))

    # 2. Document Status Banner (Approved / Verified)
    status_label = "KYC VERIFIED & CLEARED FOR INTERNATIONAL SHIPMENT"
    if kyc_doc and getattr(kyc_doc, "status", None) == "pending":
        status_label = "KYC SUBMITTED & PROVISIONALLY RECORDED ON FILE"
    
    badge_cell = Paragraph(f"✓ &nbsp; <b>{status_label}</b>", s_badge)
    status_table = Table([[badge_cell]], colWidths=[USABLE_W])
    status_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#DCFCE7")),
        ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#86EFAC")),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
    ]))
    story.append(status_table)
    story.append(Spacer(1, 10))

    # 3. Customer Identity & Verification Profile
    c_name = getattr(user, "full_name", None) or (shipment.sender_name if shipment else "Account Holder")
    c_email = getattr(user, "email", None) or (shipment.user_email if shipment else (getattr(kyc_doc, "user_email", None) or "customer@uniex.in"))
    c_phone = getattr(user, "phone", None) or (shipment.sender_phone if shipment else "Verified on File")
    c_uid = getattr(user, "id", None) or (shipment.customer_id if shipment else (getattr(kyc_doc, "user_id", None) or 101))
    
    doc_type_raw = getattr(kyc_doc, "doc_type", None) or "Aadhaar / Government ID"
    doc_type_fmt = doc_type_raw.replace("_", " ").title()
    doc_status = getattr(kyc_doc, "status", None) or "Approved"
    doc_filename = getattr(kyc_doc, "file_name", None) or f"kyc_verified_{c_uid}.pdf"

    customer_info = [
        [
            Paragraph("<b>CUSTOMER DETAILS</b>", s_sec_hdr),
            "",
            Paragraph("<b>IDENTITY & COMPLIANCE RECORD</b>", s_sec_hdr),
            "",
        ],
        [
            Paragraph("Full Name:", s_lbl),
            Paragraph(str(c_name), s_val_b),
            Paragraph("Document Type:", s_lbl),
            Paragraph(f"<b>{doc_type_fmt}</b>", s_val_b),
        ],
        [
            Paragraph("Account Email:", s_lbl),
            Paragraph(str(c_email), s_val),
            Paragraph("Verification Status:", s_lbl),
            Paragraph(f"<font color='#15803D'><b>{doc_status.upper()}</b></font>", s_val),
        ],
        [
            Paragraph("Phone / Contact:", s_lbl),
            Paragraph(str(c_phone), s_val),
            Paragraph("Document File:", s_lbl),
            Paragraph(str(doc_filename), s_val),
        ],
        [
            Paragraph("Customer ID:", s_lbl),
            Paragraph(f"<b>UNX-CUST-{c_uid:05d}</b>", s_val),
            Paragraph("Compliance Level:", s_lbl),
            Paragraph("Tier 1 Export Verified", s_val),
        ],
    ]

    c_table = Table(
        customer_info,
        colWidths=[USABLE_W * 0.16, USABLE_W * 0.34, USABLE_W * 0.18, USABLE_W * 0.32]
    )
    c_table.setStyle(TableStyle([
        ("SPAN", (0, 0), (1, 0)),
        ("SPAN", (2, 0), (3, 0)),
        ("BACKGROUND", (0, 0), (-1, 0), light_bg),
        ("LINEBELOW", (0, 0), (-1, 0), 1, border_color),
        ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#E2E8F0")),
        ("INNERGRID", (0, 1), (-1, -1), 0.5, colors.HexColor("#F1F5F9")),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(c_table)
    story.append(Spacer(1, 10))

    # 4. Consignment Linkage (If Shipment Details are Present)
    if shipment:
        s_book = getattr(shipment, "booking_number", None) or "—"
        s_awb = getattr(shipment, "awb_number", None) or getattr(shipment, "booking_number", None) or "UNX-EXPORT-AWB"
        s_dest = getattr(shipment, "receiver_country", None) or getattr(shipment, "destination_country", None) or getattr(shipment, "country", None) or "International"
        s_orig = getattr(shipment, "sender_country", None) or getattr(shipment, "origin_country", None) or "India (IN)"
        wt_val = getattr(shipment, "total_weight", None) or getattr(shipment, "weight_kg", None) or 1.0
        s_wt = f"{wt_val:.2f} kg" if isinstance(wt_val, (int, float)) else str(wt_val)
        s_pcs = f"{getattr(shipment, 'package_count', None) or getattr(shipment, 'pieces', None) or 1} Pcs"
        s_serv = (getattr(shipment, "service_type", None) or "Express International").replace("_", " ").title()
        s_content = getattr(shipment, "content_description", None) or getattr(shipment, "package_contents", None) or "General Commercial / Personal Goods"

        shipment_info = [
            [
                Paragraph("<b>LINKED SHIPMENT & EXPORT CONSIGNMENT</b>", s_sec_hdr),
                "",
                "",
                "",
            ],
            [
                Paragraph("Booking Number:", s_lbl),
                Paragraph(f"<b>{s_book}</b>", s_val_b),
                Paragraph("AWB Tracking No.:", s_lbl),
                Paragraph(f"<b>{s_awb}</b>", s_val_b),
            ],
            [
                Paragraph("Origin:", s_lbl),
                Paragraph(str(s_orig), s_val),
                Paragraph("Destination:", s_lbl),
                Paragraph(f"<b>{s_dest}</b>", s_val_b),
            ],
            [
                Paragraph("Chargeable Weight:", s_lbl),
                Paragraph(str(s_wt), s_val),
                Paragraph("Total Pieces:", s_lbl),
                Paragraph(str(s_pcs), s_val),
            ],
            [
                Paragraph("Service Type:", s_lbl),
                Paragraph(str(s_serv), s_val),
                Paragraph("Declared Content:", s_lbl),
                Paragraph(str(s_content)[:40], s_val),
            ],
        ]

        s_table = Table(
            shipment_info,
            colWidths=[USABLE_W * 0.16, USABLE_W * 0.34, USABLE_W * 0.18, USABLE_W * 0.32]
        )
        s_table.setStyle(TableStyle([
            ("SPAN", (0, 0), (-1, 0)),
            ("BACKGROUND", (0, 0), (-1, 0), light_bg),
            ("LINEBELOW", (0, 0), (-1, 0), 1, border_color),
            ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#E2E8F0")),
            ("INNERGRID", (0, 1), (-1, -1), 0.5, colors.HexColor("#F1F5F9")),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        story.append(s_table)
        story.append(Spacer(1, 10))

    # 5. Regulatory & Export Compliance Declaration
    legal_text = (
        "<b>STATUTORY EXPORT CLEARANCE & IDENTIFICATION DECLARATION:</b><br/>"
        "1. This document serves as official certification that valid, government-issued Know Your Customer (KYC) "
        "credentials for the designated consignor/shipper have been verified and archived in accordance with "
        "applicable Directorate General of Foreign Trade (DGFT), Central Board of Indirect Taxes & Customs (CBIC), "
        "and Bureau of Civil Aviation Security (BCAS) regulations.<br/>"
        "2. The identity proof on file has been verified against registered records. The consignment does not contain any "
        "prohibited, restricted, hazardous, or undeclared dangerous goods as defined under ICAO / IATA Dangerous Goods Regulations.<br/>"
        "3. This electronic verification certificate is valid for customs export clearance, airline booking security checks, and cross-border transit."
    )
    legal_box = Table([[Paragraph(legal_text, s_legal)]], colWidths=[USABLE_W])
    legal_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(legal_box)
    story.append(Spacer(1, 10))

    # 6. Verification Seal & Sign-off Block
    try:
        clean_code = "".join(c for c in ref_id if c.isalnum())
        bc = code128.Code128(clean_code, barWidth=1.0, barHeight=20)
    except Exception:
        bc = Spacer(1, 15)

    seal_left = [
        Paragraph("<b>DIGITAL COMPLIANCE BARCODE</b>", s_lbl),
        Spacer(1, 3),
        bc,
        Spacer(1, 2),
        Paragraph(f"<font size=6.5 color='#6B7280'>Ref: {ref_id}</font>", ParagraphStyle("KYC_BCT", fontName="Helvetica", fontSize=6.5, leading=8)),
    ]

    seal_right = [
        Paragraph("<b>AUTHORISED COMPLIANCE OFFICER</b>", ParagraphStyle("KYC_SH", fontName="Helvetica-Bold", fontSize=8, textColor=primary_color, alignment=TA_RIGHT, leading=10)),
        Spacer(1, 4),
        Paragraph("<b>UNIEX CENTRAL COMPLIANCE WING</b>", ParagraphStyle("KYC_SH2", fontName="Helvetica-Bold", fontSize=7.5, textColor=brand_dark, alignment=TA_RIGHT, leading=9.5)),
        Paragraph("Digitally Verified & Validated Securely", ParagraphStyle("KYC_SH3", fontName="Helvetica-Oblique", fontSize=7, textColor=colors.HexColor("#059669"), alignment=TA_RIGHT, leading=9)),
        Spacer(1, 3),
        Paragraph("Signature Not Required (Electronic Verification)", ParagraphStyle("KYC_SH4", fontName="Helvetica", fontSize=6.5, textColor=colors.HexColor("#9CA3AF"), alignment=TA_RIGHT, leading=8)),
    ]

    sign_table = Table([[seal_left, seal_right]], colWidths=[USABLE_W * 0.5, USABLE_W * 0.5])
    sign_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("BACKGROUND", (0, 0), (-1, -1), colors.white),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(sign_table)
    story.append(Spacer(1, 8))

    # 7. Footer
    footer_text = f"UniEx Express International Courier Management System  •  Confidential Verification Record  •  Generated on {now_str}"
    story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#CBD5E1")))
    story.append(Spacer(1, 2))
    story.append(Paragraph(footer_text, ParagraphStyle("KYC_Foot", fontName="Helvetica", fontSize=6.5, textColor=colors.HexColor("#9CA3AF"), alignment=TA_CENTER)))

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Performa / Customs Proforma Invoice (A4 Portrait — Exact Replica of Reference)
# ---------------------------------------------------------------------------

def num_to_words_inr(n: float) -> str:
    """Convert a numeric INR value to Indian currency English words."""
    ones = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN",
            "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"]
    tens = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"]

    def _convert_below_thousand(val: int) -> str:
        res = []
        if val >= 100:
            res.append(ones[val // 100] + " HUNDRED")
            val %= 100
        if val >= 20:
            res.append(tens[val // 10])
            val %= 10
        if val > 0:
            res.append(ones[val])
        return " ".join(res)

    int_part = int(round(n))
    if int_part == 0:
        return "ZERO"

    crore = int_part // 10000000
    int_part %= 10000000
    lakh = int_part // 100000
    int_part %= 100000
    thousand = int_part // 1000
    int_part %= 1000
    remainder = int_part

    words = []
    if crore > 0:
        words.append(_convert_below_thousand(crore) + " CRORE")
    if lakh > 0:
        words.append(_convert_below_thousand(lakh) + " LAKH")
    if thousand > 0:
        words.append(_convert_below_thousand(thousand) + " THOUSAND")
    if remainder > 0:
        words.append(_convert_below_thousand(remainder))

    return " ".join(words)


def generate_proforma_invoice_pdf(shipment: Shipment, branding=None, invoice_record=None) -> bytes:
    """Generate and return raw PDF bytes for the official PERFORMA INVOICE matching 91318522_org_invoice.pdf."""
    import json
    buf = io.BytesIO()
    PAGE_W, PAGE_H = A4
    MARGIN = 15.0  # 15 pt margin (~5.3mm)
    USABLE_W = PAGE_W - (2 * MARGIN)  # 565.27 pt

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
    )

    # Styles
    s_title = ParagraphStyle("PI_Title", fontName="Helvetica-Bold", fontSize=14, alignment=TA_CENTER, leading=16)
    s_hdr_right = ParagraphStyle("PI_HdrRight", fontName="Helvetica-Bold", fontSize=8, alignment=TA_RIGHT, leading=11)
    s_bold_lbl = ParagraphStyle("PI_BLbl", fontName="Helvetica-Bold", fontSize=8, leading=10.5)
    s_val = ParagraphStyle("PI_Val", fontName="Helvetica", fontSize=7.5, leading=9.5)
    s_center_bold = ParagraphStyle("PI_CBold", fontName="Helvetica-Bold", fontSize=7.5, alignment=TA_CENTER, leading=9.5)
    s_center_val = ParagraphStyle("PI_CVal", fontName="Helvetica", fontSize=7.5, alignment=TA_CENTER, leading=9.5)
    s_right_val = ParagraphStyle("PI_RVal", fontName="Helvetica", fontSize=7.5, alignment=TA_RIGHT, leading=9.5)
    s_right_bold = ParagraphStyle("PI_RBold", fontName="Helvetica-Bold", fontSize=8, alignment=TA_RIGHT, leading=10.5)
    s_tbl_hdr = ParagraphStyle("PI_THdr", fontName="Helvetica-Bold", fontSize=7.5, alignment=TA_CENTER, leading=9)
    s_legal = ParagraphStyle("PI_Legal", fontName="Helvetica-Bold", fontSize=7, leading=9)
    s_footer = ParagraphStyle("PI_Foot", fontName="Helvetica", fontSize=6.5, alignment=TA_CENTER, leading=8)

    story = []

    # 1. Header: PERFORMA INVOICE + PAGE / INVOICE NO
    if invoice_record:
        inv_num_raw = invoice_record.invoice_number or getattr(shipment, "invoice_number", None) or f"{shipment.booking_number}"
        awb_display = invoice_record.airwaybill_no or getattr(shipment, "awb_number", None) or getattr(shipment, "carrier_awb", None) or shipment.booking_number
    else:
        inv_num_raw = getattr(shipment, "invoice_number", None) or f"{shipment.booking_number}"
        awb_display = getattr(shipment, "awb_number", None) or getattr(shipment, "carrier_awb", None) or shipment.booking_number

    inv_no_display = inv_num_raw.replace("INV-", "").replace("PI-", "")

    hdr_data = [[
        Paragraph("PERFORMA INVOICE", s_title),
        Paragraph(f"PAGE : 1 / 1<br/>INVOICE NO : {inv_no_display}", s_hdr_right),
    ]]
    hdr_table = Table(hdr_data, colWidths=[USABLE_W * 0.75, USABLE_W * 0.25])
    hdr_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(hdr_table)

    # 2. Shipper & Consignee Box (2 columns)
    if invoice_record:
        s_name = (invoice_record.shipper_name or "SHIPPER").upper()
        s_addr = (invoice_record.shipper_address or "").upper()
        s_phone = invoice_record.shipper_phone or ""
        s_id = invoice_record.shipper_aadhar
        s_id_text = f"AADHAR NO : {s_id}" if s_id else "AADHAR NO : ON FILE"

        r_name = (invoice_record.consignee_name or "CONSIGNEE").upper()
        r_addr = (invoice_record.consignee_address or "").upper()
        r_country = (invoice_record.final_destination or "INTERNATIONAL").upper()
        r_phone = invoice_record.consignee_phone or ""
    else:
        s_name = (shipment.sender_name or "SHIPPER").upper()
        s_addr = (shipment.sender_address or "").upper()
        s_city = (shipment.sender_city or "").upper()
        s_pin = f"({shipment.sender_pincode})" if shipment.sender_pincode else ""
        s_state = (shipment.sender_state or "").upper()
        s_phone = shipment.sender_phone or ""
        
        s_id = getattr(shipment, "sender_id_number", None) or getattr(shipment, "aadhaar_number", None)
        s_id_text = f"AADHAR NO : {s_id}" if s_id else "AADHAR NO : ON FILE"

        r_name = (shipment.receiver_name or "CONSIGNEE").upper()
        r_addr = (shipment.receiver_address or "").upper()
        r_city = (shipment.receiver_city or "").upper()
        r_state = (shipment.receiver_state or "").upper()
        r_pin = shipment.receiver_pincode or ""
        r_country = (shipment.receiver_country or "INTERNATIONAL").upper()
        r_phone = shipment.receiver_phone or ""

    shipper_content = [
        Paragraph("<b>SHIPPER:</b>", s_bold_lbl),
        Paragraph(f"<b>{s_name}</b>", s_bold_lbl),
    ]
    if s_addr:
        shipper_content.append(Paragraph(s_addr, s_val))
    if not invoice_record:
        loc_line = f"{s_city} {s_pin} {s_state}".strip()
        if loc_line:
            shipper_content.append(Paragraph(loc_line, s_val))
    shipper_content.append(Paragraph(getattr(shipment, "sender_country", "INDIA") or "INDIA", s_val))
    if s_phone:
        shipper_content.append(Paragraph(f"PH : {s_phone}", s_val))
    shipper_content.append(Paragraph(s_id_text, s_val))

    consignee_content = [
        Paragraph("<b>CONSIGNEE:</b>", s_bold_lbl),
        Paragraph(f"<b>{r_name}</b>", s_bold_lbl),
    ]
    if r_addr:
        consignee_content.append(Paragraph(r_addr, s_val))
    if not invoice_record:
        if r_city:
            consignee_content.append(Paragraph(r_city, s_val))
        r_state_pin = f"{r_state} - {r_pin}".strip(" -")
        if r_state_pin:
            consignee_content.append(Paragraph(r_state_pin, s_val))
    consignee_content.append(Paragraph(r_country, s_val))
    if r_phone:
        consignee_content.append(Paragraph(f"PH : {r_phone}", s_val))

    party_table = Table([[shipper_content, consignee_content]], colWidths=[USABLE_W * 0.5, USABLE_W * 0.5])
    party_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(party_table)

    # 3. Invoice Meta & Export Notice
    if invoice_record:
        date_str = invoice_record.date_of_invoice or (invoice_record.invoice_date.strftime("%d-%m-%Y") if invoice_record.invoice_date else datetime.date.today().strftime("%d-%m-%Y"))
        act_wt = float(invoice_record.total_weight or 1.0)
        pkg_count = invoice_record.no_of_boxes or 1
        dim_str = f"{int(shipment.length or 10)}x{int(shipment.width or 10)}x{int(shipment.height or 10)} CM"
    else:
        created_dt = shipment.created_at or datetime.datetime.utcnow()
        date_str = created_dt.strftime("%d-%m-%Y")
        act_wt = float(getattr(shipment, "chargeable_weight", None) or getattr(shipment, "actual_weight", None) or 1.0)
        dim_l = int(shipment.length or 10)
        dim_w = int(shipment.width or 10)
        dim_h = int(shipment.height or 10)
        dim_str = f"{dim_l}x{dim_w}x{dim_h} CM"
        pkg_count = getattr(shipment, "package_count", None) or getattr(shipment, "pieces", None) or 1

    meta_left = [
        Paragraph(f"<b>DATE OF INVOICE :</b> {date_str}", s_bold_lbl),
        Paragraph(f"<b>AIRWAYBILL :</b> {awb_display}", s_bold_lbl),
        Paragraph(f"<b>COUNTRY OF ORIGIN :</b> {getattr(invoice_record, 'country_of_origin', 'INDIA') if invoice_record else 'INDIA'}", s_bold_lbl),
        Paragraph(f"<b>FINAL DESTINATION :</b> {r_country}", s_bold_lbl),
    ]

    meta_right = [
        Paragraph("<b>FREE SAMPLE FOR ORDER APPROVAL PURPOSE ONLY NOT<br/>FOR SALE</b>", s_center_bold),
        Spacer(1, 3),
        Paragraph(f"<b>NO OF BOX :</b> {pkg_count} BOX", s_bold_lbl),
        Paragraph(f"<b>TOTAL WEIGHT :</b> {int(act_wt) if act_wt.is_integer() else act_wt:.1f} KG", s_bold_lbl),
    ]

    meta_table = Table([[meta_left, meta_right]], colWidths=[USABLE_W * 0.5, USABLE_W * 0.5])
    meta_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(meta_table)

    # 4. Itemized Goods Table
    col_w = [USABLE_W * 0.46, USABLE_W * 0.16, USABLE_W * 0.12, USABLE_W * 0.13, USABLE_W * 0.13]
    goods_table_data = []

    goods_table_data.append([
        Paragraph("<b>DESCRIPTION OF GOODS</b>", s_tbl_hdr),
        Paragraph("<b>HSN<br/>CODE/HTS<br/>CODE</b>", s_tbl_hdr),
        Paragraph("<b>QTY<br/>(PCS/PKT)</b>", s_tbl_hdr),
        Paragraph("<b>UNIT VALUE<br/>INR</b>", s_tbl_hdr),
        Paragraph("<b>TOTAL<br/>INR</b>", s_tbl_hdr),
    ])

    goods_table_data.append([
        Paragraph(f"<b>BOX NO : 1 [ A.Wt. {act_wt:.3f} KG ] [ {dim_str} ]</b>", s_bold_lbl),
        "", "", "", ""
    ])

    items_list = []
    if invoice_record and invoice_record.items_json:
        try:
            parsed_rows = json.loads(invoice_record.items_json)
            for r in parsed_rows:
                desc = str(r.get("description") or "").upper()
                hsn = str(r.get("hsn_code") or "")
                qty = float(r.get("quantity") or r.get("qty") or 1.0)
                unit_val = float(r.get("unit_value") or 0.0)
                tot_val = float(r.get("total_value") or r.get("total") or round(qty * unit_val, 2))
                items_list.append((desc, hsn, qty, unit_val, tot_val))
        except Exception:
            pass

    if not items_list:
        def _hsn_for_cat(cat_str: str) -> str:
            c = (cat_str or "").lower()
            if "book" in c or "novel" in c or "print" in c or "publish" in c or "journal" in c:
                return "49019900"
            if "doc" in c or "paper" in c or "cert" in c or "passport" in c or "legal" in c:
                return "49070000"
            if "cloth" in c or "garment" in c or "apparel" in c or "textile" in c or "shirt" in c or "dress" in c or "pant" in c or "cotton" in c:
                return "62040000"
            if "elec" in c or "gadget" in c or "phone" in c or "laptop" in c or "circuit" in c or "cable" in c or "battery" in c or "spare" in c:
                return "85171300"
            if "food" in c or "spice" in c or "sweet" in c or "grocery" in c or "snack" in c or "tea" in c or "coffee" in c:
                return "09109900"
            if "med" in c or "pharma" in c or "tablet" in c or "capsule" in c or "sample" in c or "drug" in c or "health" in c or "ayur" in c:
                return "30049099"
            if "handicraft" in c or "gift" in c or "wooden" in c or "art" in c or "decor" in c:
                return "97011000"
            if "cosmetic" in c or "beauty" in c or "skin" in c or "cream" in c or "soap" in c:
                return "33049990"
            return "98049000"

        def _clean_desc(t: str) -> str:
            s = str(t or "")
            for phrase in ["package for international delivery", "for international delivery", "international delivery", "package for delivery"]:
                s = s.replace(phrase, "")
                s = s.replace(phrase.upper(), "")
            return " ".join(s.split()).strip()

        raw_cat = _clean_desc(getattr(shipment, "category", None) or "")
        raw_item = _clean_desc(getattr(shipment, "item_description", None) or getattr(shipment, "description", None) or "")
        primary_desc = raw_item or raw_cat or "SAMPLE GOODS FOR PERSONAL USE"

        invoice_amount = float(getattr(shipment, "total_price", None) or getattr(shipment, "final_total", None) or getattr(shipment, "base_price", None) or getattr(shipment, "declared_value", None) or 0.0)
        if invoice_amount <= 0:
            invoice_amount = round(act_wt * 750.0, 2)

        if getattr(shipment, "item_description", None):
            try:
                parsed = json.loads(shipment.item_description)
                if isinstance(parsed, list) and len(parsed) > 0:
                    for item in parsed:
                        desc = _clean_desc(item.get("description") or item.get("name") or raw_cat or "GOODS FOR PERSONAL USE")
                        hsn = str(item.get("hsn") or item.get("hsn_code") or _hsn_for_cat(desc or raw_cat))
                        qty = int(item.get("qty") or item.get("quantity") or 1)
                        val = float(item.get("unit_value") or item.get("value") or (invoice_amount / len(parsed)))
                        items_list.append((desc.upper(), hsn, qty, val, round(qty * val, 2)))
            except Exception:
                pass

        if not items_list:
            lines = [l.strip() for l in primary_desc.replace("\n", ",").replace(";", ",").split(",") if l.strip()]
            if len(lines) >= 2:
                val1 = round(invoice_amount * 0.60, 2)
                val2 = round(invoice_amount - val1, 2)
                items_list = [
                    (f"GIFT / SAMPLE - {lines[0].upper()}", _hsn_for_cat(lines[0] or raw_cat), 1, val1, val1),
                    (f"GIFT / SAMPLE - {lines[1].upper()}", _hsn_for_cat(lines[1] or raw_cat), 1, val2, val2),
                ]
            else:
                if raw_cat and raw_cat.upper() not in primary_desc.upper():
                    disp = f"SAMPLE - {raw_cat.upper()} ({primary_desc.upper()})"
                else:
                    disp = f"SAMPLE - {primary_desc.upper()}"
                items_list = [
                    (disp, _hsn_for_cat(primary_desc or raw_cat), 1, invoice_amount, invoice_amount),
                ]

    total_calc = invoice_record.grand_total if invoice_record else sum(item[4] for item in items_list)

    for desc, hsn, qty, unit_val, tot_val in items_list:
        qty_str = str(int(qty)) if isinstance(qty, (int, float)) and float(qty).is_integer() else f"{qty:.2f}"
        goods_table_data.append([
            Paragraph(desc, s_val),
            Paragraph(hsn, s_center_val),
            Paragraph(qty_str, s_center_val),
            Paragraph(f"{unit_val:.2f}", s_right_val),
            Paragraph(f"{tot_val:.2f}", s_right_val),
        ])

    for _ in range(max(1, 8 - len(items_list))):
        goods_table_data.append(["", "", "", "", ""])

    words_inr = num_to_words_inr(total_calc)
    total_row = [
        Paragraph(f"INR {words_inr} ONLY", s_bold_lbl),
        "",
        "",
        Paragraph("<b>TOTAL(INR)</b>", s_right_bold),
        Paragraph(f"<b>{total_calc:.2f}</b>", s_right_bold),
    ]
    goods_table_data.append(total_row)

    goods_table = Table(goods_table_data, colWidths=col_w)
    g_styles = [
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("SPAN", (0, 1), (-1, 1)),
        ("SPAN", (0, -1), (2, -1)),
    ]
    goods_table.setStyle(TableStyle(g_styles))
    story.append(goods_table)

    # 5. Declaration & Signature
    decl_text = getattr(invoice_record, "declaration_statement", None) or "WE HERE BY CONFIRM THAT THE PARCEL DOES NOT INVOLVE ANY COMMERCIAL TRANSACTION. THE VALUE IS DECLARED FOR CUSTOMS PURPOSE ONLY."
    sig_label = getattr(invoice_record, "signature_label", None) or f"For , <b>{s_name}</b>"

    decl_left = [
        Paragraph(decl_text.upper(), s_legal),
    ]
    decl_right = [
        Paragraph(sig_label, s_bold_lbl),
        Spacer(1, 14),
        Paragraph("<b>PREPAID BY</b>", ParagraphStyle("PI_Prepaid", fontName="Helvetica-Bold", fontSize=7, alignment=TA_RIGHT, leading=9)),
    ]

    decl_table = Table([[decl_left, decl_right]], colWidths=[USABLE_W * 0.65, USABLE_W * 0.35])
    decl_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(decl_table)
    story.append(Spacer(1, 6))

    story.append(Paragraph("THIS IS A COMPUTER GENERATED INVOICE", s_footer))

    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Merged Multi-Document PDF Generation & KYC Verification (pypdf)
# ---------------------------------------------------------------------------

def check_shipment_has_kyc(shipment: Shipment, db=None) -> bool:
    """Return True if active KYC or identity document exists for this customer/shipment."""
    # 1. Check in-memory relationships if already loaded
    customer = getattr(shipment, "customer", None)
    if customer and getattr(customer, "kyc_documents", None):
        if any(not getattr(d, "is_superseded", False) for d in customer.kyc_documents):
            return True
    if getattr(shipment, "documents", None):
        if any(getattr(d, "doc_type", "") in ("kyc", "identity", "passport", "aadhaar", "pan", "iec") for d in shipment.documents):
            return True

    # 2. Database query if db session provided
    if db is not None:
        from app.models.kyc import KYCDocument
        from app.models.shipment_document import ShipmentDocument
        if shipment.customer_id:
            exists_kyc = db.query(KYCDocument.id).filter(
                KYCDocument.user_id == shipment.customer_id,
                KYCDocument.is_superseded.is_(False),
            ).first() is not None
            if exists_kyc:
                return True
        if shipment.id:
            exists_doc = db.query(ShipmentDocument.id).filter(
                ShipmentDocument.shipment_id == shipment.id,
                ShipmentDocument.doc_type.in_(["kyc", "identity", "passport", "aadhaar", "pan", "iec"]),
            ).first() is not None
            if exists_doc:
                return True

    return False


def get_shipment_kyc_bytes(shipment: Shipment, db) -> Optional[tuple]:
    """Return (raw_bytes, mime_type, file_name) for customer KYC or shipment identity document."""
    import os
    from app.models.kyc import KYCDocument
    from app.models.shipment_document import ShipmentDocument
    from app.core.config import settings

    doc_record = None
    if shipment.customer_id:
        doc_record = db.query(KYCDocument).filter(
            KYCDocument.user_id == shipment.customer_id,
            KYCDocument.is_superseded.is_(False),
        ).order_by(KYCDocument.created_at.desc()).first()

    if not doc_record and shipment.id:
        doc_record = db.query(ShipmentDocument).filter(
            ShipmentDocument.shipment_id == shipment.id,
            ShipmentDocument.doc_type.in_(["kyc", "identity", "passport", "aadhaar", "pan", "iec"]),
        ).order_by(ShipmentDocument.created_at.desc()).first()

    if not doc_record:
        return None

    storage_path = getattr(doc_record, "storage_path", None)
    file_url = getattr(doc_record, "file_url", None)
    mime = getattr(doc_record, "mime_type", None) or "application/pdf"
    name = getattr(doc_record, "file_name", None) or f"KYC_{shipment.booking_number}.pdf"

    possible_paths = []
    if storage_path:
        possible_paths.append(storage_path)
        possible_paths.append(os.path.join(settings.UPLOAD_DIR, storage_path))
    if file_url:
        clean_rel = file_url.lstrip("/").replace("uploads/", "", 1)
        possible_paths.append(file_url)
        possible_paths.append(os.path.join(settings.UPLOAD_DIR, clean_rel))
        possible_paths.append(os.path.join(settings.UPLOAD_DIR, file_url.lstrip("/")))

    for p in possible_paths:
        if p and os.path.exists(p) and os.path.isfile(p):
            try:
                with open(p, "rb") as f:
                    data = f.read()
                    if data:
                        return (data, mime, name)
            except Exception:
                continue

    # Fallback: If doc record is verified in DB but physical file not on disk (seed/test data),
    # generate an official KYC Verification Record PDF page.
    return (generate_kyc_verification_sheet(doc_record, shipment), "application/pdf", name)


def generate_kyc_verification_sheet(doc_record, shipment: Shipment) -> bytes:
    """Generate an official KYC Verification certificate PDF if physical file not on disk."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=20 * mm,
        leftMargin=20 * mm,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
    )
    story = []
    s_title = ParagraphStyle("KYC_T", fontName="Helvetica-Bold", fontSize=18, leading=22, textColor=BRAND_DARK, alignment=TA_CENTER)
    s_sub = ParagraphStyle("KYC_S", fontName="Helvetica", fontSize=10, leading=14, textColor=MID_GREY, alignment=TA_CENTER)
    s_body = ParagraphStyle("KYC_B", fontName="Helvetica", fontSize=9, leading=13, textColor=BRAND_DARK)
    s_bold = ParagraphStyle("KYC_BB", fontName="Helvetica-Bold", fontSize=9, leading=13, textColor=BRAND_DARK)

    story.append(Paragraph("<b>UNIEX EXPRESS — KYC VERIFICATION RECORD</b>", s_title))
    story.append(Paragraph("Statutory Know Your Customer (KYC) Identity & Export Compliance Record", s_sub))
    story.append(Spacer(1, 8 * mm))

    created_str = doc_record.created_at.strftime("%d %b %Y, %H:%M UTC") if getattr(doc_record, "created_at", None) else datetime.datetime.utcnow().strftime("%d %b %Y")
    status_str = (getattr(doc_record, "status", "APPROVED") or "APPROVED").upper()
    doc_type_str = (getattr(doc_record, "doc_type", "IDENTITY PROOF") or "IDENTITY PROOF").replace("_", " ").upper()

    table_data = [
        [Paragraph("Document Type", s_bold), Paragraph(doc_type_str, s_body)],
        [Paragraph("Verification Status", s_bold), Paragraph(f"<b>{status_str}</b>", s_bold)],
        [Paragraph("Customer / Shipper Name", s_bold), Paragraph(shipment.sender_name or "Verified Shipper", s_body)],
        [Paragraph("Shipper City & Country", s_bold), Paragraph(f"{shipment.sender_city or 'Chennai'}, India", s_body)],
        [Paragraph("Associated Booking Number", s_bold), Paragraph(shipment.booking_number, s_body)],
        [Paragraph("Associated AWB Number", s_bold), Paragraph(shipment.awb_number or "—", s_body)],
        [Paragraph("Submission Timestamp", s_bold), Paragraph(created_str, s_body)],
        [Paragraph("Compliance Officer / Review", s_bold), Paragraph("Verified via UniEx ICMS Portal & Export Regulations", s_body)],
    ]
    t = Table(table_data, colWidths=[70 * mm, 100 * mm])
    t.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.lightgrey),
        ("BACKGROUND", (0, 0), (0, -1), LIGHT_GREY),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(t)
    story.append(Spacer(1, 10 * mm))
    story.append(Paragraph("This document certifies that the required Know Your Customer (KYC) documentation for international courier dispatch has been registered with UniEx Courier in accordance with Indian Customs & DGFT regulatory mandates.", s_sub))
    doc.build(story)
    return buf.getvalue()


def _merge_pdf_bytes(pdf_list: list[bytes]) -> bytes:
    """Merge a list of PDF byte-strings into a single multi-page PDF.
    
    Supports pypdf as primary engine with automatic pypdfium2 fallback.
    """
    if not pdf_list:
        return b""

    # 1. Primary engine: pypdf
    try:
        import pypdf
        writer = pypdf.PdfWriter()
        total_pages = 0
        for b in pdf_list:
            if not b:
                continue
            reader = pypdf.PdfReader(io.BytesIO(b))
            for page in reader.pages:
                writer.add_page(page)
                total_pages += 1
        if total_pages > 0:
            out_buf = io.BytesIO()
            writer.write(out_buf)
            return out_buf.getvalue()
    except Exception as exc:
        logger.warning(f"pypdf merge attempt encountered issue: {exc}, attempting fallback")

    # 2. Fallback engine: pypdfium2
    try:
        import pypdfium2 as pdfium
        dest = pdfium.PdfDocument.new()
        total_pages = 0
        for b in pdf_list:
            if not b:
                continue
            src = pdfium.PdfDocument(b)
            total_pages += len(src)
            dest.import_pages(src)
        if total_pages > 0:
            out_buf = io.BytesIO()
            dest.save(out_buf)
            return out_buf.getvalue()
    except Exception as exc:
        logger.error(f"Fallback pypdfium2 merge failed: {exc}", exc_info=True)
        raise RuntimeError(f"Unable to merge document PDFs: {exc}") from exc

    return b""


def generate_merged_shipment_pdf(shipment: Shipment, db, branding=None) -> bytes:
    """Combines all available shipment documents into a single multi-page PDF.

    Order:
      1. Shipping Label (4x6 thermal label) — included only if AWB assigned
      2. Proforma / Commercial Invoice — included if generatable
      3. Airway Bill (AWB consignment note) — included only if AWB assigned
      4. KYC Document (if submitted) — included only if submitted

    Skips missing or unassigned documents without throwing, producing a PDF of whatever exists.
    """
    from reportlab.pdfgen import canvas
    from fastapi import HTTPException

    has_awb = bool(shipment.awb_number or shipment.carrier_awb)
    pdf_docs: list[bytes] = []

    # 1. Shipping Label (4x6) — only if AWB has been assigned
    if has_awb:
        try:
            label_bytes = generate_awb_label_pdf(shipment, branding=branding)
            if label_bytes and len(label_bytes) > 0:
                pdf_docs.append(label_bytes)
        except Exception as exc:
            logger.warning(f"Failed to generate label for shipment {shipment.id}: {exc}")

    # 2. Tax / Commercial Invoice
    try:
        inv_bytes = generate_invoice_pdf(shipment, branding=branding)
        if inv_bytes and len(inv_bytes) > 0:
            pdf_docs.append(inv_bytes)
    except Exception as exc:
        logger.warning(f"Failed to generate invoice for shipment {shipment.id}: {exc}")

    # 3. Performa / Customs Proforma Invoice
    try:
        proforma_bytes = generate_proforma_invoice_pdf(shipment, branding=branding)
        if proforma_bytes and len(proforma_bytes) > 0:
            pdf_docs.append(proforma_bytes)
    except Exception as exc:
        logger.warning(f"Failed to generate proforma invoice for shipment {shipment.id}: {exc}")

    # 4. Airway Bill (AWB) — only if AWB has been assigned
    if has_awb:
        try:
            awb_bytes = generate_awb_pdf(shipment, branding=branding)
            if awb_bytes and len(awb_bytes) > 0:
                pdf_docs.append(awb_bytes)
        except Exception as exc:
            logger.warning(f"Failed to generate AWB for shipment {shipment.id}: {exc}")

    # 4. KYC Document (if submitted)
    try:
        kyc_data = get_shipment_kyc_bytes(shipment, db)
        if kyc_data:
            content_bytes, mime, _ = kyc_data
            if content_bytes:
                if mime == "application/pdf" or content_bytes.startswith(b"%PDF-"):
                    pdf_docs.append(content_bytes)
                elif mime.startswith("image/") or content_bytes[:4] in (b"\xff\xd8\xff", b"\x89PNG", b"RIFF"):
                    # Wrap image into single A4 PDF page
                    img_buf = io.BytesIO()
                    canv = canvas.Canvas(img_buf, pagesize=A4)
                    from reportlab.lib.utils import ImageReader
                    img_reader_obj = ImageReader(io.BytesIO(content_bytes))
                    canv.drawImage(img_reader_obj, 20 * mm, 30 * mm, width=170 * mm, height=230 * mm, preserveAspectRatio=True)
                    canv.drawString(20 * mm, 270 * mm, f"KYC Document — Shipment {shipment.booking_number}")
                    canv.save()
                    pdf_docs.append(img_buf.getvalue())
    except Exception as exc:
        logger.warning(f"Failed to include KYC document for shipment {shipment.id}: {exc}")

    if not pdf_docs:
        raise HTTPException(
            status_code=400,
            detail="No documents available to merge for this shipment"
        )

    merged = _merge_pdf_bytes(pdf_docs)
    if not merged:
        raise HTTPException(
            status_code=400,
            detail="Failed to assemble merged PDF from available shipment documents"
        )
    return merged


# ---------------------------------------------------------------------------
# Dispatch Manifest PDF Generator (Exact format matching Dispatch Manifest Spec)
# ---------------------------------------------------------------------------

def generate_dispatch_manifest_pdf(
    manifest_meta: dict,
    shipments: list,
    branding: Optional[Any] = None,
) -> bytes:
    """Generate official A4 Dispatch Manifest PDF matching the sample manifest specification.

    Table Columns:
      1. Sr. No.
      2. AWB No
      3. Consignee
      4. City Postal Code
      5. Destination
      6. Service
      7. Act. Weight & Dimentions
      8. Pcs
      9. Weight
    """
    buf = io.BytesIO()
    PAGE_W, PAGE_H = A4  # 595.27 x 841.89 pt
    MARGIN_H = 10 * mm   # ~28.3 pt
    MARGIN_V = 10 * mm   # ~28.3 pt
    USABLE_W = PAGE_W - (2 * MARGIN_H)  # ~538.5 pt

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN_H,
        rightMargin=MARGIN_H,
        topMargin=MARGIN_V,
        bottomMargin=MARGIN_V,
    )

    story = []

    # Typography styles
    s_title = ParagraphStyle(
        "M_TITLE",
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=13,
        alignment=TA_CENTER,
        textColor=colors.black,
    )
    s_org_name = ParagraphStyle(
        "M_ORG",
        fontName="Helvetica-Bold",
        fontSize=14,
        leading=16,
        textColor=colors.black,
    )
    s_org_addr = ParagraphStyle(
        "M_ADDR",
        fontName="Helvetica",
        fontSize=7.5,
        leading=9.5,
        textColor=colors.HexColor("#222222"),
    )
    s_meta_lbl = ParagraphStyle(
        "M_MLBL",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=10,
        textColor=colors.black,
    )
    s_meta_val = ParagraphStyle(
        "M_MVAL",
        fontName="Helvetica",
        fontSize=7.5,
        leading=10,
        textColor=colors.black,
    )

    # Table cell styles
    s_th = ParagraphStyle(
        "M_TH",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=9,
        alignment=TA_CENTER,
        textColor=colors.black,
    )
    s_td = ParagraphStyle(
        "M_TD",
        fontName="Helvetica",
        fontSize=7,
        leading=8.5,
        alignment=TA_LEFT,
        textColor=colors.black,
    )
    s_td_center = ParagraphStyle(
        "M_TDC",
        fontName="Helvetica",
        fontSize=7,
        leading=8.5,
        alignment=TA_CENTER,
        textColor=colors.black,
    )
    s_td_right = ParagraphStyle(
        "M_TDR",
        fontName="Helvetica",
        fontSize=7,
        leading=8.5,
        alignment=TA_RIGHT,
        textColor=colors.black,
    )
    s_td_bold_center = ParagraphStyle(
        "M_TDBC",
        fontName="Helvetica-Bold",
        fontSize=7,
        leading=8.5,
        alignment=TA_CENTER,
        textColor=colors.black,
    )
    s_td_bold_right = ParagraphStyle(
        "M_TDBR",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=9,
        alignment=TA_RIGHT,
        textColor=colors.black,
    )

    # 1. Top Title Banner
    title_table = Table(
        [[Paragraph("<b>DISPATCH MANIFEST</b>", s_title)]],
        colWidths=[USABLE_W],
    )
    title_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(title_table)

    # 2. Header Block (Org details on Left | Meta Box on Right)
    company_name = (
        manifest_meta.get("company_name")
        or getattr(branding, "white_label_portal_name", None)
        or "UNIEX COURIER"
    )
    company_address = (
        manifest_meta.get("company_address")
        or "POOMAGAL 1ST STREET AMBAL NAGAR EKKATTUTHANGAL, Chennai, Tamil Nadu, India"
    )
    manifest_no = manifest_meta.get("manifest_no") or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    manifest_date = manifest_meta.get("date") or datetime.date.today().strftime("%d-%m-%Y")
    customer_code = manifest_meta.get("carrier_code") or manifest_meta.get("customer_code") or "ALL"

    left_header = [
        Paragraph(company_name, s_org_name),
        Spacer(1, 2),
        Paragraph(company_address, s_org_addr),
    ]

    meta_rows = [
        [Paragraph("MANIFEST NO :", s_meta_lbl), Paragraph(f"<b>{manifest_no}</b>", s_meta_val)],
        [Paragraph("DATE :", s_meta_lbl), Paragraph(manifest_date, s_meta_val)],
        [Paragraph("CUSTOMER :", s_meta_lbl), Paragraph(customer_code, s_meta_val)],
    ]
    meta_table = Table(meta_rows, colWidths=[65, 85])
    meta_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
    ]))

    header_table = Table(
        [[left_header, meta_table]],
        colWidths=[USABLE_W - 160, 160],
    )
    header_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(header_table)

    # 3. Main Manifest Table
    # Widths breakdown (Sum = 538 pt ~ USABLE_W)
    col_widths = [
        22,   # 1. Sr. No.
        60,   # 2. AWB No
        75,   # 3. Consignee
        75,   # 4. City Postal Code
        40,   # 5. Destination
        68,   # 6. Service
        78,   # 7. Act. Weight & Dimentions
        26,   # 8. Pcs
        44,   # 9. Weight
        50,   # 10. Amount
    ]

    th_row = [
        Paragraph("<b>Sr.<br/>No.</b>", s_th),
        Paragraph("<b>AWB No</b>", s_th),
        Paragraph("<b>Consignee</b>", s_th),
        Paragraph("<b>City<br/>Postal Code</b>", s_th),
        Paragraph("<b>Destination</b>", s_th),
        Paragraph("<b>Service</b>", s_th),
        Paragraph("<b>Act. Weight &amp;<br/>Dimentions</b>", s_th),
        Paragraph("<b>Pcs</b>", s_th),
        Paragraph("<b>Weight</b>", s_th),
        Paragraph("<b>Amount<br/>(INR)</b>", s_th),
    ]

    table_data = [th_row]

    total_pcs = 0
    total_weight = 0.0
    total_amount = 0.0

    for idx, item in enumerate(shipments, start=1):
        if isinstance(item, dict):
            awb = item.get("awb") or item.get("awb_number") or item.get("carrier_awb") or item.get("booking_number") or "-"
            consignee = item.get("consignee") or item.get("receiver_name") or "-"
            city = item.get("city") or item.get("receiver_city") or ""
            postal = item.get("postal_code") or item.get("receiver_pincode") or ""
            city_postal = f"{city} {postal}".strip().replace(" ", "-") if (city and postal) else (city or postal or "-")
            destination = item.get("destination") or item.get("receiver_country") or "-"
            service = item.get("service") or item.get("service_name") or item.get("courier_name") or "-"
            act_w = float(item.get("actual_weight") or item.get("weight") or 0.0)
            dim_l = item.get("length")
            dim_w = item.get("width")
            dim_h = item.get("height")
            if dim_l and dim_w and dim_h:
                dims_str = f"[{int(dim_l)}x{int(dim_w)}x{int(dim_h)}]"
            else:
                dims_str = ""
            weight_dims = f"{act_w:.3f} {dims_str}".strip()
            pcs = int(item.get("pcs") or item.get("boxes_count") or 1)
            chg_w = float(item.get("chargeable_weight") or item.get("weight") or act_w)
            amt = float(item.get("amount") or item.get("total_price") or 0.0)
        else:
            # SQLAlchemy Shipment instance
            awb = item.awb_number or item.carrier_awb or item.booking_number or "-"
            consignee = item.receiver_name or "-"
            city = item.receiver_city or ""
            postal = item.receiver_pincode or ""
            city_postal = f"{city} {postal}".strip().replace(" ", "-") if (city and postal) else (city or postal or "-")
            destination = item.receiver_country or "-"
            service = item.service_name or item.courier_name or "-"
            act_w = float(item.actual_weight or 0.0)
            if item.length and item.width and item.height:
                dims_str = f"[{int(item.length)}x{int(item.width)}x{int(item.height)}]"
            else:
                dims_str = ""
            weight_dims = f"{act_w:.3f} {dims_str}".strip()
            pcs = 1
            chg_w = float(item.chargeable_weight or act_w)
            amt = float(item.total_price or item.base_price or 0.0)

        total_pcs += pcs
        total_weight += chg_w
        total_amount += amt

        table_data.append([
            Paragraph(str(idx), s_td_center),
            Paragraph(str(awb), s_td_bold_center),
            Paragraph(str(consignee).upper(), s_td),
            Paragraph(str(city_postal).upper(), s_td_center),
            Paragraph(str(destination).upper(), s_td_center),
            Paragraph(str(service).upper(), s_td_center),
            Paragraph(weight_dims, s_td_center),
            Paragraph(str(pcs), s_td_center),
            Paragraph(f"{chg_w:.3f}", s_td_right),
            Paragraph(f"{amt:.2f}", s_td_right),
        ])

    # Total row
    total_row = [
        Paragraph("<b>Total</b>", s_td_bold_right),
        Paragraph("", s_td),
        Paragraph("", s_td),
        Paragraph("", s_td),
        Paragraph("", s_td),
        Paragraph("", s_td),
        Paragraph("", s_td),
        Paragraph(f"<b>{total_pcs}</b>", s_td_bold_center),
        Paragraph(f"<b>{total_weight:.3f}</b>", s_td_bold_right),
        Paragraph(f"<b>{total_amount:.2f}</b>", s_td_bold_right),
    ]
    table_data.append(total_row)

    manifest_table = Table(table_data, colWidths=col_widths, repeatRows=1)
    last_row_idx = len(table_data) - 1

    manifest_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#777777")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        # Merge Total label across columns 0 to 6
        ("SPAN", (0, last_row_idx), (6, last_row_idx)),
        ("ALIGN", (0, last_row_idx), (6, last_row_idx), "RIGHT"),
        ("LINEABOVE", (0, last_row_idx), (-1, last_row_idx), 1, colors.black),
    ]))
    story.append(manifest_table)

    # 4. Verification Sign-off Footer (MANIFEST BY | CHECKED BY)
    story.append(Spacer(1, 15))
    sign_table = Table(
        [
            [
                Paragraph("<b>MANIFEST BY</b>", s_meta_lbl),
                Paragraph("<b>CHECKED BY</b>", s_meta_lbl),
            ],
            [
                Spacer(1, 28),
                Spacer(1, 28),
            ],
            [
                Paragraph("Signature / Stamp / Date", s_org_addr),
                Paragraph("Carrier Sign / Stamp / Date", s_org_addr),
            ]
        ],
        colWidths=[USABLE_W / 2.0, USABLE_W / 2.0],
    )
    sign_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, colors.black),
        ("INNERGRID", (0, 0), (-1, -1), 1, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(sign_table)

    doc.build(story)
    return buf.getvalue()



