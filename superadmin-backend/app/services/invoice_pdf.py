"""Renders an issued invoice from its stored snapshot. Nothing is recomputed here."""
import io
import json
from decimal import Decimal

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.billing import Invoice

TREATMENT_LABEL = {
    "intra_state": "Intra-state supply (CGST + SGST)",
    "inter_state": "Inter-state supply (IGST)",
}


def _esc(value) -> str:
    text = "" if value is None else str(value)
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _money(value) -> str:
    return f"INR {Decimal(str(value)):,.2f}"


def render_invoice_pdf(invoice: Invoice) -> bytes:
    seller = json.loads(invoice.seller_snapshot)
    buyer = json.loads(invoice.buyer_snapshot)
    items = json.loads(invoice.line_items)

    styles = getSampleStyleSheet()
    body = ParagraphStyle("body", parent=styles["Normal"], fontName="Helvetica", fontSize=9, leading=12)
    small = ParagraphStyle("small", parent=body, fontSize=8, leading=10, textColor=colors.HexColor("#475569"))
    title = ParagraphStyle("title", parent=body, fontName="Helvetica-Bold", fontSize=16, leading=20)
    heading = ParagraphStyle("heading", parent=body, fontName="Helvetica-Bold", fontSize=10, leading=13)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"Tax Invoice {invoice.invoice_number}")
    story = []

    story.append(Paragraph("TAX INVOICE", title))
    story.append(Spacer(1, 4 * mm))

    seller_lines = [
        f"<b>{_esc(seller.get('legal_name'))}</b>",
        _esc(seller.get("address")),
        f"{_esc(seller.get('state'))} {_esc(seller.get('pincode') or '')}".strip(),
        f"GSTIN: {_esc(seller.get('gstin'))}",
    ]
    if seller.get("email"):
        seller_lines.append(f"Email: {_esc(seller.get('email'))}")
    if seller.get("phone"):
        seller_lines.append(f"Phone: {_esc(seller.get('phone'))}")
    buyer_lines = [
        f"<b>{_esc(buyer.get('legal_name'))}</b>",
        _esc(buyer.get("address")),
        _esc(buyer.get("state")),
        f"GSTIN: {_esc(buyer.get('gstin') or 'Not provided')}",
    ]
    if buyer.get("email"):
        buyer_lines.append(f"Email: {_esc(buyer.get('email'))}")

    meta = [
        [Paragraph("Invoice No.", small), Paragraph(_esc(invoice.invoice_number), body)],
        [Paragraph("Issue date", small), Paragraph(invoice.issue_date.isoformat(), body)],
        [Paragraph("Due date", small), Paragraph(invoice.due_date.isoformat() if invoice.due_date else "On receipt", body)],
        [Paragraph("Payment status", small), Paragraph(_esc(invoice.payment_status).upper(), body)],
        [Paragraph("Supply type", small), Paragraph(TREATMENT_LABEL.get(invoice.tax_treatment, invoice.tax_treatment), body)],
    ]
    party = Table(
        [[Paragraph("<br/>".join(seller_lines), body), Table(meta, colWidths=[30 * mm, 56 * mm])],
         [Paragraph("<b>Bill to</b><br/>" + "<br/>".join(buyer_lines), body), ""]],
        colWidths=[90 * mm, 90 * mm],
    )
    party.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOX", (0, 0), (0, 0), 0.4, colors.HexColor("#CBD5E1")),
        ("BOX", (0, 1), (0, 1), 0.4, colors.HexColor("#CBD5E1")),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(party)
    story.append(Spacer(1, 6 * mm))

    rows = [[Paragraph("#", heading), Paragraph("Description", heading), Paragraph("Qty", heading),
             Paragraph("Unit price", heading), Paragraph("Amount", heading)]]
    for idx, item in enumerate(items, start=1):
        rows.append([
            Paragraph(str(idx), body),
            Paragraph(_esc(item["description"]), body),
            Paragraph(item["quantity"], body),
            Paragraph(_money(item["unit_price"]), body),
            Paragraph(_money(item["amount"]), body),
        ])
    lines = Table(rows, colWidths=[10 * mm, 86 * mm, 18 * mm, 32 * mm, 34 * mm], repeatRows=1)
    lines.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
        ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.HexColor("#94A3B8")),
        ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
        ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(lines)
    story.append(Spacer(1, 4 * mm))

    totals = [["Taxable value", _money(invoice.subtotal)]]
    if invoice.tax_treatment == "intra_state":
        totals.append([f"CGST @ {Decimal(str(invoice.tax_rate)) / 2:.2f}%", _money(invoice.cgst_amount)])
        totals.append([f"SGST @ {Decimal(str(invoice.tax_rate)) / 2:.2f}%", _money(invoice.sgst_amount)])
    else:
        totals.append([f"IGST @ {Decimal(str(invoice.tax_rate)):.2f}%", _money(invoice.igst_amount)])
    totals.append(["Total", _money(invoice.total)])
    totals_table = Table(totals, colWidths=[60 * mm, 40 * mm], hAlign="RIGHT")
    totals_table.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LINEABOVE", (0, -1), (-1, -1), 0.8, colors.HexColor("#0F172A")),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
    ]))
    story.append(totals_table)
    story.append(Spacer(1, 6 * mm))

    if invoice.notes:
        story.append(Paragraph(f"<b>Notes:</b> {_esc(invoice.notes)}", body))
        story.append(Spacer(1, 4 * mm))
    story.append(Paragraph(
        "This is a computer-generated invoice and does not require a signature.", small))

    doc.build(story)
    return buf.getvalue()
