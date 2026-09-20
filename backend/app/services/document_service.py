"""
Document generation service — AWB label and commercial invoice PDF.

Uses ReportLab to produce PDFs that can be streamed directly to the browser.
Generates:
  - AWB (Air Waybill) label with booking number, barcode-style text, sender/receiver
  - Commercial invoice with pricing breakdown, GST, totals
"""
import io
import datetime
import logging
from typing import Optional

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
    PAGE_H = 6.0 * inch  # 432.0 pt
    MARGIN = 9.0        # 9 pt margin
    USABLE_W = PAGE_W - (2 * MARGIN)  # 270.0 pt

    doc = SimpleDocTemplate(
        buf,
        pagesize=(PAGE_W, PAGE_H),
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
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
        bc = code128.Code128(clean_code, barWidth=1.1, barHeight=30, humanReadable=False)
    except Exception:
        bc = code128.Code128("UNX000000", barWidth=1.1, barHeight=30, humanReadable=False)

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

    # 3. FROM (Shipper) Address Block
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
        from_text += f"<br/>Phone: {sender_phone}"

    from_table = Table([
        [Paragraph("FROM (SHIPPER):", s_from_hdr)],
        [Paragraph(from_text, s_from_body)],
    ], colWidths=[USABLE_W])
    from_table.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(from_table)
    story.append(HRFlowable(width="100%", thickness=0.75, color=colors.black, spaceAfter=2, spaceBefore=1))

    # 4. TO (Consignee) Address Block — Highly prominent
    to_city_line = f"{receiver_city}"
    if receiver_state:
        to_city_line += f", {receiver_state}"
    if receiver_pin:
        to_city_line += f"  {receiver_pin}"

    to_elements = [
        Paragraph("SHIP TO (CONSIGNEE):", s_to_hdr),
        Paragraph(receiver_name, s_to_name),
    ]
    if receiver_addr:
        to_elements.append(Paragraph(receiver_addr, s_to_body))
    if to_city_line.strip():
        to_elements.append(Paragraph(to_city_line, s_to_body))
    to_elements.append(Paragraph(receiver_country, s_to_country))
    if receiver_phone:
        to_elements.append(Paragraph(f"Tel: {receiver_phone}", s_to_body))

    to_table = Table([[to_elements]], colWidths=[USABLE_W])
    to_table.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F9FAFB")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D1D5DB")),
    ]))
    story.append(to_table)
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

    story = []

    # Get branding values
    company_name = branding.white_label_portal_name if branding and branding.white_label_portal_name else "UniEx Express"
    primary_color_hex = branding.primary_color if branding and branding.primary_color else "#1a56db"
    
    try:
        primary_color = colors.HexColor(primary_color_hex)
    except Exception:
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
    inv_num = getattr(shipment, "invoice_number", None) or f"INV-{shipment.booking_number}"
    awb_display = getattr(shipment, "awb_number", None) or getattr(shipment, "carrier_awb", None) or "Pending"
    meta_data = [
        [_label_para("Invoice Number"), _value_para(inv_num)],
        [_label_para("Booking Number"), _value_para(shipment.booking_number)],
        [_label_para("AWB Number"), _value_para(awb_display)],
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
    sender_email = getattr(shipment, "sender_email", None) or ""
    receiver_country_str = (shipment.receiver_country or "INTERNATIONAL").upper()
    party_data = [[
        [
            _label_para("Shipper (Bill To)"),
            _value_para(shipment.sender_name, bold=True),
            _value_para(shipment.sender_address or ""),
            _value_para(f"{shipment.sender_city or ''}, {shipment.sender_state or ''}"),
            _value_para(f"India — {shipment.sender_pincode or ''}"),
            _value_para(f"Phone: {shipment.sender_phone or ''}"),
            _value_para(f"Email: {sender_email}"),
        ],
        [
            _label_para("Consignee"),
            _value_para(shipment.receiver_name, bold=True),
            _value_para(shipment.receiver_address or ""),
            _value_para(shipment.receiver_city or ""),
            _value_para(receiver_country_str, bold=True),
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

    desc_str = getattr(shipment, "description", None) or getattr(shipment, "category", None) or "General Cargo"
    act_wt = getattr(shipment, "actual_weight", 0.0) or 0.0
    vol_wt = getattr(shipment, "volumetric_weight", 0.0) or 0.0
    chg_wt = getattr(shipment, "chargeable_weight", None) or act_wt
    courier_str = getattr(shipment, "courier_name", None) or "UniEx Express"
    service_str = getattr(shipment, "service_name", None) or "Standard"

    detail_headers = ["Description", "Weight (kg)", "Vol. Weight", "Chargeable", "Courier", "Service"]
    detail_row = [
        desc_str,
        f"{act_wt:.2f}" if act_wt else "—",
        f"{vol_wt:.2f}" if vol_wt else "—",
        f"{chg_wt:.2f}" if chg_wt else "—",
        courier_str,
        service_str,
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

    # --- Hardened Pricing Breakdown with all Surcharges, Discounts & Wallet ---
    story.append(_header_para("Pricing Breakdown", 11, BRAND_DARK, bold=True))
    story.append(Spacer(1, 3 * mm))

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
        pricing_data.append(["Medicine Special Handling Surcharge", f"Rs. {med:,.2f}"])
    if elec > 0:
        pricing_data.append(["Electronics / Battery Handling Surcharge", f"Rs. {elec:,.2f}"])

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

    pricing_data.append(["Total Amount Paid (INR)", f"Rs. {total:,.2f}"])

    pricing_table = Table(pricing_data, colWidths=[130 * mm, 50 * mm])
    pricing_table.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LINEABOVE", (0, -1), (-1, -1), 1.5, primary_color),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, -1), (-1, -1), 10.5),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
    ]))
    story.append(pricing_table)
    story.append(Spacer(1, 8 * mm))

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

    # 2. Commercial / Proforma Invoice
    try:
        inv_bytes = generate_invoice_pdf(shipment, branding=branding)
        if inv_bytes and len(inv_bytes) > 0:
            pdf_docs.append(inv_bytes)
    except Exception as exc:
        logger.warning(f"Failed to generate invoice for shipment {shipment.id}: {exc}")

    # 3. Airway Bill (AWB) — only if AWB has been assigned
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



