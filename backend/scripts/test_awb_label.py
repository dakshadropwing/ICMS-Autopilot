import io
import json
import datetime
from reportlab.lib import colors
from reportlab.lib.units import inch
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
)
from reportlab.graphics.barcode import code128

def generate_test_label():
    buf = io.BytesIO()
    PAGE_W = 4.0 * inch  # 288.0 pt
    PAGE_H = 6.0 * inch  # 432.0 pt
    MARGIN = 10.0        # 10 pt margin
    USABLE_W = PAGE_W - (2 * MARGIN)  # 268.0 pt

    doc = SimpleDocTemplate(
        buf,
        pagesize=(PAGE_W, PAGE_H),
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
    )

    story = []

    # Styles
    s_vendor = ParagraphStyle("L_VEND", fontName="Helvetica-Bold", fontSize=9, leading=11, textColor=colors.HexColor("#1A4A22"))
    s_service = ParagraphStyle("L_SVC", fontName="Helvetica-Bold", fontSize=8, leading=10, alignment=2, textColor=colors.HexColor("#2C6E35"))
    s_awb_title = ParagraphStyle("L_AWBT", fontName="Helvetica-Bold", fontSize=13, leading=15, alignment=1, textColor=colors.black)
    s_awb_sub = ParagraphStyle("L_AWBS", fontName="Helvetica-Bold", fontSize=8.5, leading=10, alignment=1, textColor=colors.HexColor("#111827"))
    
    s_from_hdr = ParagraphStyle("L_FHDR", fontName="Helvetica-Bold", fontSize=6.5, leading=8, textColor=colors.HexColor("#4B5563"))
    s_from_body = ParagraphStyle("L_FBOD", fontName="Helvetica", fontSize=7, leading=8.5, textColor=colors.black)
    
    s_to_hdr = ParagraphStyle("L_THDR", fontName="Helvetica-Bold", fontSize=7.5, leading=9, textColor=colors.HexColor("#1F2937"))
    s_to_name = ParagraphStyle("L_TNAM", fontName="Helvetica-Bold", fontSize=10.5, leading=12.5, textColor=colors.black)
    s_to_body = ParagraphStyle("L_TBOD", fontName="Helvetica", fontSize=8, leading=10, textColor=colors.black)
    s_to_country = ParagraphStyle("L_TCTY", fontName="Helvetica-Bold", fontSize=9.5, leading=11.5, textColor=colors.black)

    s_grid_lbl = ParagraphStyle("L_GLBL", fontName="Helvetica-Bold", fontSize=6, leading=7, alignment=1, textColor=colors.HexColor("#4B5563"))
    s_grid_val = ParagraphStyle("L_GVAL", fontName="Helvetica-Bold", fontSize=8.5, leading=10, alignment=1, textColor=colors.black)

    s_sort_code = ParagraphStyle("L_SORT", fontName="Helvetica-Bold", fontSize=13, leading=15, alignment=1, textColor=colors.white)
    s_sort_lbl = ParagraphStyle("L_SORTL", fontName="Helvetica-Bold", fontSize=6.5, leading=8, alignment=1, textColor=colors.HexColor("#D1D5DB"))

    s_footer = ParagraphStyle("L_FOOT", fontName="Helvetica", fontSize=5.5, leading=6.5, alignment=1, textColor=colors.HexColor("#4B5563"))

    # Sample shipment data
    awb_number = "UNX-88294103-IN"
    courier_name = "UniEx Express / DHL"
    service_type = "PRIORITY AIR"
    
    sender_name = "Rajesh Sharma"
    sender_address = "Flat 4B, Lotus Enclave, Mount Road"
    sender_city = "Chennai"
    sender_state = "TN"
    sender_pincode = "600002"
    sender_phone = "+91 98401 23456"

    receiver_name = "Alexander Hamilton"
    receiver_address = "450 Lexington Avenue, Suite 1200"
    receiver_city = "New York, NY"
    receiver_pincode = "10017"
    receiver_country = "UNITED STATES (USA)"
    receiver_phone = "+1 (212) 555-0199"

    weight_kg = 3.50
    pieces = 1
    zone = "Zone 12"
    origin_hub = "MAA (IN)"
    routing_code = "USA - Z12 - 10017"

    # 1. Header Row: Vendor & Service Mode
    hdr_table = Table(
        [[Paragraph(courier_name.upper(), s_vendor), Paragraph(service_type.upper(), s_service)]],
        colWidths=[USABLE_W * 0.58, USABLE_W * 0.42]
    )
    hdr_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(hdr_table)
    story.append(HRFlowable(width="100%", thickness=1.5, color=colors.black, spaceAfter=2, spaceBefore=1))

    # 2. AWB Title & Barcode
    clean_code = "".join(c for c in awb_number if c.isalnum() or c == "-")
    # Code128 barcode
    try:
        bc = code128.Code128(clean_code, barWidth=1.12, barHeight=32, humanReadable=False)
    except Exception:
        bc = code128.Code128("UNX000000", barWidth=1.12, barHeight=32, humanReadable=False)

    awb_box = [
        Paragraph(f"AWB: {awb_number}", s_awb_title),
        Spacer(1, 2),
        bc,
        Spacer(1, 2),
        Paragraph(f"* {awb_number} *", s_awb_sub),
    ]
    awb_table = Table([[awb_box]], colWidths=[USABLE_W])
    awb_table.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(awb_table)
    story.append(HRFlowable(width="100%", thickness=1.0, color=colors.black, spaceAfter=2, spaceBefore=2))

    # 3. FROM (Shipper) Address Block
    from_text = (
        f"<b>{sender_name}</b><br/>"
        f"{sender_address}<br/>"
        f"{sender_city}, {sender_state} - {sender_pincode}, INDIA<br/>"
        f"Phone: {sender_phone}"
    )
    from_table = Table([
        [Paragraph("FROM (SHIPPER):", s_from_hdr)],
        [Paragraph(from_text, s_from_body)],
    ], colWidths=[USABLE_W])
    from_table.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(from_table)
    story.append(HRFlowable(width="100%", thickness=1.0, color=colors.black, spaceAfter=2, spaceBefore=2))

    # 4. TO (Consignee) Address Block — Highly prominent
    to_elements = [
        Paragraph("SHIP TO (CONSIGNEE):", s_to_hdr),
        Paragraph(receiver_name, s_to_name),
        Paragraph(receiver_address, s_to_body),
        Paragraph(f"{receiver_city} &nbsp; {receiver_pincode}", s_to_body),
        Paragraph(receiver_country, s_to_country),
        Paragraph(f"Tel: {receiver_phone}", s_to_body),
    ]
    to_table = Table([[to_elements]], colWidths=[USABLE_W])
    to_table.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F9FAFB")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D1D5DB")),
    ]))
    story.append(to_table)
    story.append(Spacer(1, 2))

    # 5. Small Details Grid: Zone | Pieces | Weight | Origin Hub
    grid_data = [
        [
            Paragraph("ZONE", s_grid_lbl),
            Paragraph("PIECES", s_grid_lbl),
            Paragraph("WEIGHT", s_grid_lbl),
            Paragraph("ORIGIN", s_grid_lbl),
        ],
        [
            Paragraph(zone, s_grid_val),
            Paragraph(f"{pieces} PC", s_grid_val),
            Paragraph(f"{weight_kg:.2f} KG", s_grid_val),
            Paragraph(origin_hub, s_grid_val),
        ]
    ]
    col_w = USABLE_W / 4.0
    grid_table = Table(grid_data, colWidths=[col_w, col_w, col_w, col_w])
    grid_table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.75, colors.black),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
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
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(sort_table)
    story.append(Spacer(1, 2))

    # 7. Small-print Footer
    now_str = datetime.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    footer_text = (
        f"UniEx ICMS Certified Shipping Label &bull; Gen: {now_str}<br/>"
        "Non-Negotiable Air Waybill &bull; Subject to Standard Terms of Carriage"
    )
    story.append(Paragraph(footer_text, s_footer))

    doc.build(story)
    pdf_bytes = buf.getvalue()
    return pdf_bytes

if __name__ == "__main__":
    b = generate_test_label()
    with open("test_label_4x6.pdf", "wb") as f:
        f.write(b)
    print(f"Generated test_label_4x6.pdf with {len(b)} bytes")
