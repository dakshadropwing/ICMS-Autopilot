"""
PDF Generator for UniEx Platform — Customer Digital Wallet & Admin Settings (Item 10) Technical Audit Report.
Generates an executive, publication-grade multi-page PDF using ReportLab with embedded high-resolution verification screenshots.
"""
import os
import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    PageBreak,
    HRFlowable,
    Image as PlatypusImage,
)
from reportlab.pdfgen import canvas


class NumberedCanvas(canvas.Canvas):
    """
    Two-pass canvas to dynamically compute and print 'Page X of Y' on all pages,
    plus running headers and footers.
    """
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica-Bold", 7.5)
        self.setFillColor(colors.HexColor("#64748B"))

        # Top Running Header (Pages > 1)
        if self._pageNumber > 1:
            self.drawString(42, 755, "UNIEX LOGISTICS PLATFORM — TECHNICAL AUDIT & IMPLEMENTATION REPORT")
            self.drawRightString(570, 755, "CUSTOMER WALLET & ADMIN SETTINGS")
            self.setStrokeColor(colors.HexColor("#CBD5E1"))
            self.setLineWidth(0.6)
            self.line(42, 747, 570, 747)

        # Bottom Running Footer (All pages)
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.6)
        self.line(42, 42, 570, 42)

        self.setFont("Helvetica", 7.5)
        self.drawString(42, 30, "CONFIDENTIAL & PROPRIETARY — FOR UNIEX PLATFORM ENGINEERING USE ONLY")
        self.drawRightString(570, 30, f"Page {self._pageNumber} of {page_count}")
        self.restoreState()


def build_pdf(filename="docs/UNIEX_WALLET_AND_ADMIN_SETTINGS_AUDIT_REPORT.pdf"):
    os.makedirs(os.path.dirname(filename), exist_ok=True)
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=42,
        rightMargin=42,
        topMargin=50,
        bottomMargin=50,
    )

    styles = getSampleStyleSheet()

    # Custom Color Palette
    PRIMARY = colors.HexColor("#0F172A")    # Deep Slate
    SECONDARY = colors.HexColor("#1E293B")  # Slate 800
    BRAND_EMERALD = colors.HexColor("#047857") # Brand Emerald
    ACCENT_TEAL = colors.HexColor("#0D9488")
    BG_LIGHT = colors.HexColor("#F8FAFC")
    BORDER_COLOR = colors.HexColor("#E2E8F0")

    # Typography Styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=PRIMARY,
        spaceAfter=3,
    )
    subtitle_style = ParagraphStyle(
        'DocSubTitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    h1_style = ParagraphStyle(
        'SectionH1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        textColor=BRAND_EMERALD,
        spaceBefore=10,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12.5,
        textColor=colors.HexColor("#334155"),
        spaceAfter=6,
    )
    body_bold = ParagraphStyle(
        'BodyDarkBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=12.5,
        textColor=PRIMARY,
    )
    caption_style = ParagraphStyle(
        'Caption',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#64748B"),
        alignment=1, # Center
        spaceAfter=8,
    )
    th_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white,
    )
    td_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10.5,
        textColor=PRIMARY,
    )
    td_bold = ParagraphStyle(
        'TableCellBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=10.5,
        textColor=PRIMARY,
    )
    pass_badge = ParagraphStyle(
        'PassBadge',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#065F46"),
        alignment=1,
    )

    story = []

    # ─────────────────────────────────────────────────────────────────────────
    # PAGE 1: HEADER & EXECUTIVE SUMMARY
    # ─────────────────────────────────────────────────────────────────────────
    story.append(Paragraph("UNIEX LOGISTICS ECOSYSTEM — TECHNICAL VERIFICATION REPORT", ParagraphStyle('TopBadge', fontName='Helvetica-Bold', fontSize=8, leading=10, textColor=BRAND_EMERALD, spaceAfter=4)))
    story.append(Paragraph("Customer Digital Wallet & Admin Settings (Item 10) Implementation", title_style))
    story.append(Paragraph(f"Publication Date: {datetime.datetime.now().strftime('%B %d, %Y')} &nbsp;|&nbsp; Branch: <b>Sanjay</b> &nbsp;|&nbsp; Target Portals: <b>Customer (:3000) &amp; Admin (:3001)</b>", subtitle_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=BRAND_EMERALD, spaceAfter=10))

    # Executive Summary Card
    exec_text = (
        "<b>EXECUTIVE SUMMARY:</b> This engineering document confirms the complete implementation, manual browser verification, "
        "and automated production build validation of two mission-critical modules for the UniEx platform:<br/>"
        "<b>1. Customer Portal Digital Wallet & Payment Integration:</b> Full-stack digital wallet ledger, live balance ribbons, "
        "and multi-tier Razorpay checkout integration with seamless mock verification fallback for zero-downtime testing.<br/>"
        "<b>2. Item 10: Admin Portal Settings Audit:</b> End-to-end audit of Tab 4 (API &amp; Webhooks) with secret regeneration and "
        "carrier events; Tab 5 (Operations &amp; Logistics) with dispatch cutoff times, minimum driver payouts, and auto-allocation toggles; "
        "and Global Pricing Rules with 18% fuel surcharge, remote area fees (ODA), and GST tax modes."
    )
    exec_table = Table([[Paragraph(exec_text, body_style)]], colWidths=[528])
    exec_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F0FDF4")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#BBF7D0")),
        ('TOPPADDING', (0,0), (-1,-1), 8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(exec_table)
    story.append(Spacer(1, 10))

    # Metric KPI Grid
    kpi_data = [
        [
            Paragraph("<b>PORTAL BUILD STATUS</b><br/><font size='11' color='#047857'><b>CLEAN PASS</b></font><br/>frontend &amp; admin-app (59/59)", body_style),
            Paragraph("<b>TOP-UP PRESETS</b><br/><font size='11' color='#0F172A'><b>₹500 — ₹5,000</b></font><br/>Instant Razorpay Credit", body_style),
            Paragraph("<b>LOGISTICS CUTOFF</b><br/><font size='11' color='#0F172A'><b>18:00 DAILY</b></font><br/>Divisor 5000 Air Express", body_style),
            Paragraph("<b>MIN DRIVER PAYOUT</b><br/><font size='11' color='#047857'><b>₹120 / PICKUP</b></font><br/>Floor Guaranteed Payout", body_style),
        ]
    ]
    kpi_table = Table(kpi_data, colWidths=[132, 132, 132, 132])
    kpi_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F8FAFC")),
        ('BOX', (0,0), (-1,-1), 0.8, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(kpi_table)
    story.append(Spacer(1, 10))

    story.append(Paragraph("1. Deliverables & Verification Checklist", h1_style))
    checklist_data = [
        [
            Paragraph("Area / Module", th_style),
            Paragraph("Component / Endpoint", th_style),
            Paragraph("Verified Capability", th_style),
            Paragraph("Result", th_style),
        ],
        [
            Paragraph("Customer Portal", td_bold),
            Paragraph("NavbarClient.tsx &amp; dashboard", td_style),
            Paragraph("Direct 'UniEx Wallet &amp; Top-up' nav links in desktop profile menu &amp; mobile drawer", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
        [
            Paragraph("Customer Portal", td_bold),
            Paragraph("dashboard/page.tsx", td_style),
            Paragraph("KPI ribbon wallet balance card with 1-click '+ Add Money' action to wallet tab", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
        [
            Paragraph("Customer Portal", td_bold),
            Paragraph("wallet/page.tsx &amp; API", td_style),
            Paragraph("Multi-tier top-up modal, preset buttons, Razorpay Standard Checkout &amp; ledger audit table", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
        [
            Paragraph("Admin Item 10", td_bold),
            Paragraph("Settings Tab 4: Webhooks", td_style),
            Paragraph("Scoped API keys, webhook endpoint ping, carrier events selection &amp; HMAC secret regeneration", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
        [
            Paragraph("Admin Item 10", td_bold),
            Paragraph("Settings Tab 5: Operations", td_style),
            Paragraph("18:00 cutoff deadline, 5000 volumetric divisor, ₹120 min driver payout &amp; auto-allocation toggle", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
        [
            Paragraph("Admin Item 10", td_bold),
            Paragraph("Pricing Rules: /pricing", td_style),
            Paragraph("18% Fuel Surcharge, 18% Baseline GST, GST inclusive/exclusive toggle &amp; ₹850 ODA fee", td_style),
            Paragraph("<b>VERIFIED</b>", pass_badge),
        ],
    ]
    check_table = Table(checklist_data, colWidths=[90, 120, 248, 70])
    check_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), BRAND_EMERALD),
        ('ALIGN', (3,0), (3,-1), 'CENTER'),
        ('BOX', (0,0), (-1,-1), 0.8, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, BG_LIGHT]),
        ('TOPPADDING', (0,0), (-1,-1), 4.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(check_table)

    # ─────────────────────────────────────────────────────────────────────────
    # PAGE 2: CUSTOMER PORTAL WALLET & PAYMENT INTEGRATION
    # ─────────────────────────────────────────────────────────────────────────
    story.append(PageBreak())
    story.append(Paragraph("2. Customer Portal Digital Wallet Architecture", h1_style))
    story.append(Paragraph(
        "The Customer Digital Wallet is architected as an instant settlement layer that eliminates payment gateway network "
        "timeouts during urgent international courier bookings. Balances can be used for instant 1-click checkout deductions, "
        "automated dispute refunds, and weight adjustments.",
        body_style
    ))

    wallet_summary_box = [
        [
            Paragraph("<b>Live Balance &amp; Prepaid Reserve:</b><br/>Displays real-time available funds in INR with encrypted account tokens and PCI-DSS compliance badges.", body_style),
            Paragraph("<b>Razorpay Standard Checkout:</b><br/>Supports UPI QR, PhonePe, Google Pay, NetBanking, and Debit/Credit cards with automatic fallback mock verification for dev.", body_style),
        ],
        [
            Paragraph("<b>Searchable Transaction Ledger:</b><br/>Audit history with instant credit/debit filters, reference ID clipboard copying, and running balance tracking.", body_style),
            Paragraph("<b>KPI Integration:</b><br/>Embedded within the Customer Dashboard metrics ribbon with immediate '+ Add Money' action routing to the wallet drawer.", body_style),
        ]
    ]
    wt_table = Table(wallet_summary_box, colWidths=[264, 264])
    wt_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F8FAFC")),
        ('BOX', (0,0), (-1,-1), 0.8, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('PADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(wt_table)
    story.append(Spacer(1, 8))

    story.append(Paragraph("<b>Visual Evidence 2.1: Customer Portal Digital Wallet &amp; Ledger</b>", body_bold))
    img_path1 = "docs/assets/customer_portal_wallet_page.png"
    if os.path.exists(img_path1):
        story.append(PlatypusImage(img_path1, width=515, height=210))
        story.append(Paragraph("Figure 1: Digital Wallet Dashboard displaying ₹0.00 Live Balance, Active status, and Transaction Ledger.", caption_style))
    story.append(Spacer(1, 6))

    story.append(Paragraph("<b>Visual Evidence 2.2: Razorpay Multi-Tier Top-Up Modal</b>", body_bold))
    img_path2 = "docs/assets/customer_portal_wallet_modal.png"
    if os.path.exists(img_path2):
        story.append(PlatypusImage(img_path2, width=515, height=210))
        story.append(Paragraph("Figure 2: Top-Up Digital Wallet modal with ₹500 - ₹5,000 quick selection and Razorpay authorization flow.", caption_style))

    # ─────────────────────────────────────────────────────────────────────────
    # PAGE 3: ITEM 10 — TAB 4 & TAB 5 ADMIN AUDIT
    # ─────────────────────────────────────────────────────────────────────────
    story.append(PageBreak())
    story.append(Paragraph("3. Item 10: Admin Settings — Tab 4 (API &amp; Webhooks)", h1_style))
    story.append(Paragraph(
        "Tab 4 provides cryptographically secured API keys and real-time outbound webhooks for ERP, warehouse, and B2B partner integrations. "
        "During this audit, we verified carrier event payloads and implemented one-click HMAC signing secret regeneration.",
        body_style
    ))

    tab4_points = (
        "• <b>Carrier Webhook Events:</b> Added support for <code>carrier.event_received</code>, <code>carrier.status_synced</code>, "
        "<code>carrier.exception_raised</code>, <code>customs.held</code>, and <code>customs.cleared</code> in backend dispatch service.<br/>"
        "• <b>Secret Regeneration Endpoint:</b> Implemented <code>POST /api/developer/webhooks/{id}/regenerate-secret</code> in "
        "<code>backend/app/api/developer.py</code> to safely rotate compromised signing secrets.<br/>"
        "• <b>API Client Method:</b> Added <code>developerApi.regenerateWebhookSecret(id)</code> in <code>@uniex/api-client</code>.<br/>"
        "• <b>Interactive UI:</b> Added confirmation-gated 'Regenerate Secret' button with loading spinners in <code>DeveloperSettingsPanel.tsx</code>."
    )
    story.append(Table([[Paragraph(tab4_points, body_style)]], colWidths=[528], style=[
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F1F5F9")),
        ('BOX', (0,0), (-1,-1), 0.8, BORDER_COLOR),
        ('PADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(Spacer(1, 6))

    img_path3 = "docs/assets/admin_settings_tab4_webhooks.png"
    if os.path.exists(img_path3):
        story.append(PlatypusImage(img_path3, width=515, height=195))
        story.append(Paragraph("Figure 3: Tab 4 Webhook Registration modal displaying carrier webhook events and target HTTPS endpoint.", caption_style))
    story.append(Spacer(1, 6))

    story.append(Paragraph("4. Item 10: Admin Settings — Tab 5 (Operations &amp; Logistics)", h1_style))
    story.append(Paragraph(
        "Tab 5 governs daily cutoff times, volumetric calculations, driver compensation floors, automated dispatch logic, and POD enforcement.",
        body_style
    ))

    img_path4 = "docs/assets/admin_settings_tab5_operations.png"
    if os.path.exists(img_path4):
        story.append(PlatypusImage(img_path4, width=515, height=195))
        story.append(Paragraph("Figure 4: Tab 5 Operations Settings showing 18:00 Cutoff, ₹120 Min Driver Payout, Auto-Allocation, and POD Gates.", caption_style))

    # ─────────────────────────────────────────────────────────────────────────
    # PAGE 4: PRICING RULES & GIT AUDIT
    # ─────────────────────────────────────────────────────────────────────────
    story.append(PageBreak())
    story.append(Paragraph("5. Pricing Rules & Carrier Surcharges Audit", h1_style))
    story.append(Paragraph(
        "Global pricing rules in <code>PricingRulesPanel.tsx</code> establish system-wide baseline taxes, fuel indices, and commercial safety margins "
        "applied across all 3PL air carriers (DHL, FedEx, UPS, Aramex) unless specifically overridden in carrier rate cards.",
        body_style
    ))

    pricing_summary_text = (
        "• <b>Fuel Surcharge Percentage:</b> Configured and verified at <b>18%</b> (aligned with monthly aviation jet fuel index).<br/>"
        "• <b>Baseline GST &amp; Mode:</b> Set to <b>18% GST</b> with real-time toggle between <b>inclusive (baked in)</b> and <b>exclusive (on top)</b>.<br/>"
        "• <b>Remote Area Fees (ODA):</b> Integrated dedicated <b>Remote Area Fee (ODA)</b> input in Special Surcharges (set to <b>₹850</b>).<br/>"
        "• <b>Protected Margin Engine:</b> Verified <b>22% baseline commercial margin</b> with live formula calculation preview."
    )
    story.append(Table([[Paragraph(pricing_summary_text, body_style)]], colWidths=[528], style=[
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F0FDF4")),
        ('BOX', (0,0), (-1,-1), 0.8, colors.HexColor("#BBF7D0")),
        ('PADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(Spacer(1, 6))

    img_path5 = "docs/assets/admin_pricing_rules_surcharges.png"
    if os.path.exists(img_path5):
        story.append(PlatypusImage(img_path5, width=515, height=200))
        story.append(Paragraph("Figure 5: Global Defaults Tab showing 18% Fuel Surcharge, 18% Baseline GST, GST Mode, and Margin Engine.", caption_style))
    story.append(Spacer(1, 8))

    story.append(Paragraph("6. Audit Sign-off & Source Control Verification", h1_style))
    git_table_data = [
        [Paragraph("Repository Item", th_style), Paragraph("Branch / Path", th_style), Paragraph("Status", th_style)],
        [
            Paragraph("Customer Portal App", td_bold),
            Paragraph("<code>apps/unified-portal</code> (Port 3000)", td_style),
            Paragraph("<b>PASSED (33/33 Pages)</b>", pass_badge),
        ],
        [
            Paragraph("Admin Portal App", td_bold),
            Paragraph("<code>apps/admin</code> (Port 3001)", td_style),
            Paragraph("<b>PASSED (59/59 Pages)</b>", pass_badge),
        ],
        [
            Paragraph("API Client Package", td_bold),
            Paragraph("<code>packages/api-client</code>", td_style),
            Paragraph("<b>BUILD CLEAN</b>", pass_badge),
        ],
        [
            Paragraph("Active Branch", td_bold),
            Paragraph("<code>origin/Sanjay</code>", td_style),
            Paragraph("<b>PUSHED &amp; SYNCED</b>", pass_badge),
        ],
        [
            Paragraph("Main Integration", td_bold),
            Paragraph("<code>origin/main</code>", td_style),
            Paragraph("<b>MERGED CLEANLY</b>", pass_badge),
        ],
    ]
    git_table = Table(git_table_data, colWidths=[130, 268, 130])
    git_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), SECONDARY),
        ('ALIGN', (2,0), (2,-1), 'CENTER'),
        ('BOX', (0,0), (-1,-1), 0.8, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, BG_LIGHT]),
        ('PADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(git_table)

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"[SUCCESS] Generated publication-grade PDF: {filename}")


if __name__ == "__main__":
    build_pdf()
