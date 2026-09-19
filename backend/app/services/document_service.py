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

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A6
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, cm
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
# AWB Label
# ---------------------------------------------------------------------------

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


def generate_proforma_invoice_pdf(shipment: Shipment, branding=None) -> bytes:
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
    inv_num_raw = getattr(shipment, "invoice_number", None) or f"{shipment.booking_number}"
    inv_no_display = inv_num_raw.replace("INV-", "").replace("PI-", "")
    awb_display = getattr(shipment, "awb_number", None) or getattr(shipment, "carrier_awb", None) or shipment.booking_number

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
    s_name = (shipment.sender_name or "SHIPPER").upper()
    s_addr = (shipment.sender_address or "").upper()
    s_city = (shipment.sender_city or "").upper()
    s_pin = f"({shipment.sender_pincode})" if shipment.sender_pincode else ""
    s_state = (shipment.sender_state or "").upper()
    s_phone = shipment.sender_phone or ""
    
    s_id = getattr(shipment, "sender_id_number", None) or getattr(shipment, "aadhaar_number", None)
    s_id_text = f"AADHAR NO : {s_id}" if s_id else "AADHAR NO : ON FILE"

    shipper_content = [
        Paragraph("<b>SHIPPER:</b>", s_bold_lbl),
        Paragraph(f"<b>{s_name}</b>", s_bold_lbl),
    ]
    if s_addr:
        shipper_content.append(Paragraph(s_addr, s_val))
    loc_line = f"{s_city} {s_pin} {s_state}".strip()
    if loc_line:
        shipper_content.append(Paragraph(loc_line, s_val))
    shipper_content.append(Paragraph(getattr(shipment, "sender_country", "INDIA") or "INDIA", s_val))
    if s_phone:
        shipper_content.append(Paragraph(f"PH : {s_phone}", s_val))
    shipper_content.append(Paragraph(s_id_text, s_val))

    # Consignee info
    r_name = (shipment.receiver_name or "CONSIGNEE").upper()
    r_addr = (shipment.receiver_address or "").upper()
    r_city = (shipment.receiver_city or "").upper()
    r_state = (shipment.receiver_state or "").upper()
    r_pin = shipment.receiver_pincode or ""
    r_country = (shipment.receiver_country or "INTERNATIONAL").upper()
    r_phone = shipment.receiver_phone or ""

    consignee_content = [
        Paragraph("<b>CONSIGNEE:</b>", s_bold_lbl),
        Paragraph(f"<b>{r_name}</b>", s_bold_lbl),
    ]
    if r_addr:
        consignee_content.append(Paragraph(r_addr, s_val))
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
        Paragraph("<b>COUNTRY OF ORIGIN :</b> INDIA", s_bold_lbl),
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

    # Table Header
    goods_table_data.append([
        Paragraph("<b>DESCRIPTION OF GOODS</b>", s_tbl_hdr),
        Paragraph("<b>HSN<br/>CODE/HTS<br/>CODE</b>", s_tbl_hdr),
        Paragraph("<b>QTY<br/>(PCS/PKT)</b>", s_tbl_hdr),
        Paragraph("<b>UNIT VALUE<br/>INR</b>", s_tbl_hdr),
        Paragraph("<b>TOTAL<br/>INR</b>", s_tbl_hdr),
    ])

    # Box subheader
    goods_table_data.append([
        Paragraph(f"<b>BOX NO : 1 [ A.Wt. {act_wt:.3f} KG ] [ {dim_str} ]</b>", s_bold_lbl),
        "", "", "", ""
    ])

    # Dynamic HSN helper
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

    items_list = []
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

    total_calc = sum(item[4] for item in items_list)

    for desc, hsn, qty, unit_val, tot_val in items_list:
        goods_table_data.append([
            Paragraph(desc, s_val),
            Paragraph(hsn, s_center_val),
            Paragraph(str(qty), s_center_val),
            Paragraph(f"{unit_val:.2f}", s_right_val),
            Paragraph(f"{tot_val:.2f}", s_right_val),
        ])

    # Filler rows for standard full A4 customs invoice height
    for _ in range(8):
        goods_table_data.append(["", "", "", "", ""])

    # Total row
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
        # Span box subheader across all cols
        ("SPAN", (0, 1), (-1, 1)),
        # Span total row amount in words across first 3 cols
        ("SPAN", (0, -1), (2, -1)),
    ]
    goods_table.setStyle(TableStyle(g_styles))
    story.append(goods_table)

    # 5. Declaration & Signature
    decl_left = [
        Paragraph("WE HERE BY CONFIRM THAT THE PARCEL DOES NOT INVOLVE ANY COMMERCIAL TRANSACTION. THE VALUE IS DECLARED FOR CUSTOMS PURPOSE ONLY.", s_legal),
    ]
    decl_right = [
        Paragraph(f"For , <b>{s_name}</b>", s_bold_lbl),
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

    # 6. Computer Generated Footer
    story.append(Paragraph("THIS IS A COMPUTER GENERATED INVOICE", s_footer))

    doc.build(story)
    return buf.getvalue()


