import os
import sys
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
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
        
        primary_color = colors.HexColor("#0F172A")
        slate_line = colors.HexColor("#CBD5E1")
        muted_text = colors.HexColor("#64748B")
        
        # Running Header (pages > 1)
        if self._pageNumber > 1:
            self.setStrokeColor(slate_line)
            self.setLineWidth(0.5)
            self.line(40, 805, 555, 805)
            
            self.setFont("Helvetica-Bold", 8)
            self.setFillColor(primary_color)
            self.drawString(40, 811, "UNIEX ICMS — MINUTES OF MEETING (MoM)")
            
            self.setFont("Helvetica", 8)
            self.setFillColor(muted_text)
            self.drawRightString(555, 811, "OPERATIONS & TECHNICAL ARCHITECTURE")
            
        # Running Footer (all pages)
        self.setStrokeColor(slate_line)
        self.setLineWidth(0.5)
        self.line(40, 42, 555, 42)
        
        self.setFont("Helvetica", 7.5)
        self.setFillColor(muted_text)
        self.drawString(40, 31, "CONFIDENTIAL — UniEx International Courier & Freight Services Pvt Ltd | Internal Operations")
        self.drawRightString(555, 31, f"Page {self._pageNumber} of {page_count}")
        
        self.restoreState()

def build_pdf(filename="UniEx_ICMS_Minutes_of_Meeting.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=A4,
        leftMargin=40,
        rightMargin=40,
        topMargin=46,
        bottomMargin=50
    )

    styles = getSampleStyleSheet()
    
    # Custom Color Palette
    c_primary = colors.HexColor("#0F172A")      # Slate 900
    c_accent = colors.HexColor("#1D4ED8")       # Royal Blue 700
    c_accent_light = colors.HexColor("#F0F6FF") # Blue 50
    c_body = colors.HexColor("#1E293B")         # Slate 800
    c_muted = colors.HexColor("#475569")        # Slate 600
    c_border = colors.HexColor("#E2E8F0")       # Slate 200

    # Typography styles
    styles.add(ParagraphStyle(
        name='DocTitle',
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=c_primary,
        spaceAfter=3
    ))

    styles.add(ParagraphStyle(
        name='DocSubtitle',
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=13,
        textColor=c_accent,
        spaceAfter=10,
        textTransform='uppercase'
    ))

    styles.add(ParagraphStyle(
        name='SectionHeader',
        fontName='Helvetica-Bold',
        fontSize=11.5,
        leading=15,
        textColor=c_primary,
        spaceBefore=11,
        spaceAfter=5,
        keepWithNext=True
    ))

    styles.add(ParagraphStyle(
        name='SubSectionHeader',
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=13,
        textColor=c_accent,
        spaceBefore=6,
        spaceAfter=2,
        keepWithNext=True
    ))

    styles.add(ParagraphStyle(
        name='BodyCustom',
        fontName='Helvetica',
        fontSize=8.5,
        leading=11.5,
        textColor=c_body,
        spaceAfter=3
    ))

    styles.add(ParagraphStyle(
        name='BulletCustom',
        fontName='Helvetica',
        fontSize=8.5,
        leading=11.5,
        textColor=c_body,
        leftIndent=10,
        spaceAfter=3
    ))

    styles.add(ParagraphStyle(
        name='TableHead',
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white
    ))

    styles.add(ParagraphStyle(
        name='TableCell',
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=c_body
    ))

    styles.add(ParagraphStyle(
        name='TableCellBold',
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=10,
        textColor=c_body
    ))

    styles.add(ParagraphStyle(
        name='CalloutText',
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=c_primary
    ))

    story = []

    # Title & Header
    story.append(Paragraph("MINUTES OF MEETING (MoM)", styles['DocTitle']))
    story.append(Paragraph("UniEx ICMS — Operations, Architecture & System Modernization Review", styles['DocSubtitle']))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=0, spaceAfter=8))

    # Metadata Table
    meta_data = [
        [
            Paragraph("<b>Project:</b> UniEx ICMS (Enterprise SaaS)", styles['TableCell']),
            Paragraph("<b>Date & Time:</b> Sept 19, 2026 | 10:30 AM - 1:00 PM IST", styles['TableCell'])
        ],
        [
            Paragraph("<b>Venue:</b> Hybrid (Chennai Central Hub & Online)", styles['TableCell']),
            Paragraph("<b>Convener:</b> Head of Technical Architecture & Operations", styles['TableCell'])
        ],
        [
            Paragraph("<b>Meeting Status:</b> Approved & Ratified", styles['TableCellBold']),
            Paragraph("<b>Distribution:</b> Operations, Engineering, Hub Managers, Accounts", styles['TableCell'])
        ],
        [
            Paragraph("<b>Key Stakeholders:</b> Operations Admin Lead, Full-Stack Architecture Lead, Field Logistics Lead, Accounts/Finance Lead, CRM & Compliance Lead", styles['TableCell']),
            Paragraph("<b>Core Modules:</b> Unified Portal, Admin Console, Pickup Field Run Sheet, FastAPI Engine", styles['TableCell'])
        ]
    ]

    meta_table = Table(meta_data, colWidths=[250, 265])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F8FAFC")),
        ('BOX', (0,0), (-1,-1), 0.5, c_border),
        ('INNERGRID', (0,0), (-1,-1), 0.5, c_border),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 7))

    # Executive Summary Box
    exec_summary_html = (
        "<b>EXECUTIVE MANDATE & STRATEGIC CONTEXT:</b><br/>"
        "A comprehensive review of the UniEx International Courier Management System (ICMS) was conducted to resolve "
        "operational bottlenecks, enhance field cash risk controls, accelerate dispatch operations, and streamline the "
        "user experience across both administrative and customer-facing interfaces. Key strategic decisions ratified include: "
        "(1) <b>Hard ₹25,000 ceiling</b> on doorstep cash collections to mitigate cash-in-transit risks; "
        "(2) Introduction of the <b>Hub Field Manager</b> tier in the operational and RBAC hierarchy; "
        "(3) Implementation of field rider <b>balance payment collection</b>; "
        "(4) High-speed <b>A6 AWB pickup sticker</b> and <b>Proforma Invoice (PI)</b> generation with 1-click admin print accessibility; "
        "(5) Consolidation of admin booking into a <b>reduced-page workflow</b> with split-screen (Left/Right) rider assignment; and "
        "(6) Standardization of the public <b>single-tab compact rate calculator</b> with normalized color accessibility."
    )
    summary_table = Table([[Paragraph(exec_summary_html, styles['CalloutText'])]], colWidths=[515])
    summary_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), c_accent_light),
        ('BOX', (0,0), (-1,-1), 1, c_accent),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 7),
        ('RIGHTPADDING', (0,0), (-1,-1), 7),
    ]))
    story.append(summary_table)
    story.append(Spacer(1, 7))

    # Section 1: Customer Portal & Calculator Modernization
    story.append(Paragraph("1. Customer Portal, Homepage & Pricing Experience", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))

    story.append(Paragraph("<b>1.1 Single-Tab Compact Rate Calculator (Homepage Optimization)</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Problem:</b> The existing homepage calculator occupied excessive vertical screen height and required friction-inducing tab transitions between domestic and international options.<br/>"
        "• <b>Resolution:</b> Consolidate the calculator into a streamlined, high-converting single-tab card. Origin and destination country dropdowns dynamically determine shipping zone tariffs and present side-by-side carrier rates (Express, Standard, Economy) with fuel and GST surcharges in real-time.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>1.2 Typography Standardization & Font Color Normalization</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Problem:</b> Low-contrast text colors and disparate font palettes across landing pages and forms reduced readability.<br/>"
        "• <b>Resolution:</b> Enforce a global semantic color token standard (Slate 900 <code>#0F172A</code> for headers/primary text, Slate 600 <code>#475569</code> for descriptive labels) satisfying WCAG AA 4.5:1 contrast standards. Apply system-wide string normalization: uppercase for AWBs, postal codes, and tax IDs; Title Case for customer and consignee names.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>1.3 Consignee ('To Address') Collection, Verification & Recent Shipments Autofill</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Problem:</b> Manual re-entry of destination addresses led to repetitive typos, invalid foreign postal codes, and carrier linehaul customs misroutings.<br/>"
        "• <b>Resolution:</b> Implement a 1-click 'Fill from Recent Shipments' address book selector on the booking wizard (<code>/book</code>). Integrate automated postal code format checking and Delivery Area Surcharge (DAS) pre-flight verification before payment.",
        styles['BulletCustom']
    ))

    # Section 2: Cash Collection Governance & Financial Controls
    story.append(Paragraph("2. Financial Governance, Cash Risk Limits & Rider Operations", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))

    story.append(Paragraph("<b>2.1 Hard ₹25,000 Ceiling on Doorstep Cash Collection</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Mandate:</b> To comply with financial transaction regulatory frameworks and eliminate high-value cash-in-transit liability for field pickup executives, cash-on-pickup is strictly capped at <b>₹25,000 per consignment</b>.<br/>"
        "• <b>Enforcement:</b> Any booking exceeding ₹25,000 automatically disables the cash option, requiring digital settlement via Razorpay (UPI, Netbanking, Cards) or Customer Prepaid Wallet.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>2.2 Field Rider Balance Payment Collection Workflow</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Problem:</b> Parcels with upward weight re-evaluations during doorstep pickup or hub re-weighing frequently had uncollected balance amounts.<br/>"
        "• <b>Resolution:</b> Add a dynamic 'Collect Balance Payment' action on the mobile field run sheet. Riders can collect outstanding balances via dynamic UPI QR display or Doorstep Cash with a 4-digit SMS OTP verification, instantly clearing shipment release gates.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>2.3 Payment Proof Photo Upload & Formal Receipt Corporate Footer</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Admin payment modals and customer receipts must include payment screenshot/cheque image capture (<code>proof_image_url</code>). All receipts, booking summaries, and invoices must feature a standardized corporate footer displaying UniEx CIN, IEC, GSTIN, registered office address, and statutory terms of carriage.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>2.4 Financial & Executive P&L Dashboards</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Upgrade <code>/admin/finance</code> into an executive control dashboard tracking Gross Billed Revenue, Carrier Linehaul Buy Rates (COGS), Gross Profit Margins, Net Branch Profit, Rider Cash-in-Hand reconciliation, and real-time GST liabilities.",
        styles['BulletCustom']
    ))

    # Section 3: Operations Admin Workflow & Interface Optimization
    story.append(Paragraph("3. Operations Admin Console Modernization & Workflow Streamlining", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))

    story.append(Paragraph("<b>3.1 Consolidation of Admin Courier Booking (Page Reduction)</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Problem:</b> Operations counter staff previously had to click through 4 disjointed screens to book a parcel, causing hub check-in queues.<br/>"
        "• <b>Resolution:</b> Consolidate administrative booking into a unified, collapsible single-page interface with a persistent right-hand rate and service summary, reducing booking turnaround from 3.5 minutes to under 45 seconds.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>3.2 Service Tier & Carrier Indicator at Top</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Position a prominent visual indicator bar at the top of admin shipment detail screens displaying the assigned Service Level (<code>EXPRESS</code> / <code>STANDARD</code> / <code>ECONOMY</code>) and Linehaul Partner (DHL, FedEx, UPS, Aramex, etc.) alongside the carrier consignment tracking number.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>3.3 Canonical 12-Stage Visual Progress Tracker</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Embed an interactive horizontal 12-stage stepper (Booked → Pickup Assigned → Picked Up → Received Hub → Weight Verified → AWB Generated → Vendor Allocated → Dispatched → In Transit → Customs Cleared → Out for Delivery → Delivered) displaying real-time timestamps and operator audit logs.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>3.4 Split-Screen (Left / Right) Shipment Assignment Interface</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Redesign <code>/admin/pickup-ops</code> into an interactive dual-pane view: <b>Left Pane</b> displays unassigned bookings filterable by postal zone, weight, and SLA; <b>Right Pane</b> displays active field riders and Hub Field Managers with live load counters, enabling 1-click drag/assign operations.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>3.5 Action Confirmation Modals ('Confirmation Pop')</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Guard all irreversible operations (cancellations, manual rate overrides, carrier linehaul re-allocations, release gate force-approvals) behind standardized confirmation modal dialogs requiring mandatory reason logging.",
        styles['BulletCustom']
    ))

    # Section 4: Barcode Printing & Customs Documentation
    story.append(Paragraph("4. Barcode Labeling, Customs Documentation & Printing Accessibility", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))

    story.append(Paragraph("<b>4.1 Thermal A6 Pickup Sticker with Master AWB Barcode</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Implement dynamic ReportLab generation for standard 4×6 inch thermal adhesive pickup stickers. Stickers feature high-density Code 128 barcodes of the UniEx Master AWB, shipper name/city, destination country code, box sequence (e.g. 1 of 3), stated weight, and hub routing sort codes.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>4.2 Automated Proforma Invoice (PI) Engine</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Implement automatic customs Proforma Invoice generation for pre-clearance and non-commercial shipments, containing itemized HS tariff codes, declared values, reason for export, Incoterms, and formal shipper declaration signatures.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>4.3 Admin 1-Click Print Accessibility & Clean Print CSS</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Add direct 1-click print buttons across shipment lists and detail drawers. Inject specialized <code>@media print</code> CSS that strips navigation sidebars, headers, action buttons, and background colors for clean, unclipped label and invoice printing.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>4.4 AWS Textract Intelligent Document Processing Standard Operating Procedure (SOP)</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Formulate an SOP for automated KYC and commercial packing list data extraction via AWS Textract: uploads to secure S3 compliance buckets trigger Textract Queries/Forms extraction with a 90% confidence threshold for automated approval vs. manual admin dual-verification.",
        styles['BulletCustom']
    ))

    # Section 5: Organizational Restructuring & Hub Field Architecture
    story.append(Paragraph("5. Organizational Hierarchy, Hub Field Management & Staff Roles", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))

    story.append(Paragraph("<b>5.1 Introduction of the 'Hub Field Manager' Role & Architectural Shift</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Architectural Change:</b> Formalize a new middle-management layer between centralized Operations Admins and ground Field Executives:<br/>"
        "&nbsp;&nbsp;&nbsp;&nbsp;<b>Super Admin → Operations Admin → Hub Field Manager → Field Delivery/Pickup Executives</b><br/>"
        "• <b>Responsibilities:</b> Hub Field Managers oversee local cluster runsheet assignments, verify hub inward scale re-weighing, perform end-of-shift rider cash reconciliation, and handle NDR/RTO exceptions.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>5.2 Mandatory Field Rider Digital KYC Onboarding</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Introduce digital KYC verification for all delivery personnel (Aadhaar, Driving License, PAN, Vehicle Registration, and background check). Enforce a system gate: unverified riders cannot be assigned active pickup runsheets.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>5.3 Granular Staff RBAC Permission Matrix</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Implement fine-grained RBAC in <code>backend/app/models/rbac.py</code> across 8 distinct staff roles: Super Admin, Operations Admin, Hub Field Manager, Dispatcher, Accounts Officer, Customer Support, Marketing Staff, and Field Executive.",
        styles['BulletCustom']
    ))

    story.append(Paragraph("<b>5.4 Dedicated Marketing Staff Portal & CRM Lead Pipeline</b>", styles['SubSectionHeader']))
    story.append(Paragraph(
        "• <b>Resolution:</b> Create a dedicated marketing portal (<code>/admin/marketing</code>) to track promotional campaigns, coupon utilization, and referral sources. Enhance <code>/admin/crm</code> with a Kanban sales pipeline (New Lead → Contacted → Quoted → Trial Shipment → Active Corporate Account) with scheduled follow-up alerts.",
        styles['BulletCustom']
    ))

    # Section 6: Vendor Bill Reconciliation
    story.append(Paragraph("6. Vendor Bill Management & Carrier Linehaul Reconciliation", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=5))
    story.append(Paragraph(
        "• <b>Resolution:</b> Deploy an automated 3-way vendor bill audit module in <code>/admin/finance/vendor-bills</code>. Finance officers can ingest monthly carrier billing spreadsheets (DHL, FedEx, UPS, Aramex) to cross-check Carrier Invoiced Weight vs. Central Hub Scale Weight and Invoiced Base Rate vs. Contracted Rate Card, automatically flagging overcharges and discrepancies > ₹200.",
        styles['BulletCustom']
    ))

    # Section 7: Action Item Matrix (RACI)
    story.append(Paragraph("7. Action Items & Responsibility Assignment Matrix (RACI)", styles['SectionHeader']))
    story.append(HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=6))

    raci_data = [
        [
            Paragraph("<b>#</b>", styles['TableHead']),
            Paragraph("<b>Item Description</b>", styles['TableHead']),
            Paragraph("<b>Component / Path</b>", styles['TableHead']),
            Paragraph("<b>Owner</b>", styles['TableHead']),
            Paragraph("<b>Priority</b>", styles['TableHead']),
            Paragraph("<b>Target</b>", styles['TableHead'])
        ],
        [
            Paragraph("1", styles['TableCellBold']),
            Paragraph("Enforce ₹25,000 Cash Ceiling & Banner", styles['TableCell']),
            Paragraph("<code>apps/unified-portal</code> & API", styles['TableCell']),
            Paragraph("Backend / UI", styles['TableCell']),
            Paragraph("<font color='#B91C1C'><b>CRITICAL</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.1", styles['TableCell'])
        ],
        [
            Paragraph("2", styles['TableCellBold']),
            Paragraph("Hub Field Manager Role & RBAC", styles['TableCell']),
            Paragraph("<code>backend/app/models/rbac.py</code>", styles['TableCell']),
            Paragraph("Architect", styles['TableCell']),
            Paragraph("<font color='#B91C1C'><b>CRITICAL</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.1", styles['TableCell'])
        ],
        [
            Paragraph("3", styles['TableCellBold']),
            Paragraph("A6 Pickup Sticker Barcode PDF Generator", styles['TableCell']),
            Paragraph("<code>backend/app/api/documents.py</code>", styles['TableCell']),
            Paragraph("Backend Lead", styles['TableCell']),
            Paragraph("<font color='#B91C1C'><b>CRITICAL</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.1", styles['TableCell'])
        ],
        [
            Paragraph("4", styles['TableCellBold']),
            Paragraph("1-Click Print & @media Print CSS", styles['TableCell']),
            Paragraph("<code>apps/admin</code> shipment tables", styles['TableCell']),
            Paragraph("Frontend Lead", styles['TableCell']),
            Paragraph("<font color='#B45309'><b>HIGH</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.1", styles['TableCell'])
        ],
        [
            Paragraph("5", styles['TableCellBold']),
            Paragraph("Rider Balance Collection & UPI QR", styles['TableCell']),
            Paragraph("<code>apps/admin/pickup-ops</code>", styles['TableCell']),
            Paragraph("Full-Stack", styles['TableCell']),
            Paragraph("<font color='#B45309'><b>HIGH</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.2", styles['TableCell'])
        ],
        [
            Paragraph("6", styles['TableCellBold']),
            Paragraph("Split-Screen (Left/Right) Assignment", styles['TableCell']),
            Paragraph("<code>apps/admin/(portal)/pickup-ops</code>", styles['TableCell']),
            Paragraph("Frontend Lead", styles['TableCell']),
            Paragraph("<font color='#B45309'><b>HIGH</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.2", styles['TableCell'])
        ],
        [
            Paragraph("7", styles['TableCellBold']),
            Paragraph("Single-Tab Compact Rate Calculator", styles['TableCell']),
            Paragraph("<code>apps/unified-portal</code> homepage", styles['TableCell']),
            Paragraph("UI/UX Lead", styles['TableCell']),
            Paragraph("<font color='#B45309'><b>HIGH</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.2", styles['TableCell'])
        ],
        [
            Paragraph("8", styles['TableCellBold']),
            Paragraph("Proforma Customs Invoice (PI) Engine", styles['TableCell']),
            Paragraph("<code>backend/app/api/documents.py</code>", styles['TableCell']),
            Paragraph("Backend Lead", styles['TableCell']),
            Paragraph("<font color='#B45309'><b>HIGH</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.2", styles['TableCell'])
        ],
        [
            Paragraph("9", styles['TableCellBold']),
            Paragraph("Vendor Bill 3-Way Reconciliation", styles['TableCell']),
            Paragraph("<code>apps/admin/(portal)/finance</code>", styles['TableCell']),
            Paragraph("Finance/Backend", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.3", styles['TableCell'])
        ],
        [
            Paragraph("10", styles['TableCellBold']),
            Paragraph("AWS Textract IDP SOP & Pipeline", styles['TableCell']),
            Paragraph("<code>backend/app/services/textract.py</code>", styles['TableCell']),
            Paragraph("Cloud Architect", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.3", styles['TableCell'])
        ],
        [
            Paragraph("11", styles['TableCellBold']),
            Paragraph("Consolidated Admin Booking Single-Page", styles['TableCell']),
            Paragraph("<code>apps/admin/(portal)/booking</code>", styles['TableCell']),
            Paragraph("Frontend Lead", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.3", styles['TableCell'])
        ],
        [
            Paragraph("12", styles['TableCellBold']),
            Paragraph("Field Rider KYC Gate & Verification", styles['TableCell']),
            Paragraph("<code>apps/admin/pickup-executives</code>", styles['TableCell']),
            Paragraph("Compliance Lead", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.4", styles['TableCell'])
        ],
        [
            Paragraph("13", styles['TableCellBold']),
            Paragraph("Marketing Staff Portal & Campaign Tracking", styles['TableCell']),
            Paragraph("<code>apps/admin/(portal)/marketing</code>", styles['TableCell']),
            Paragraph("Frontend Lead", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.4", styles['TableCell'])
        ],
        [
            Paragraph("14", styles['TableCellBold']),
            Paragraph("Consignee Address Book & Quick Autofill", styles['TableCell']),
            Paragraph("<code>apps/unified-portal/book</code>", styles['TableCell']),
            Paragraph("Frontend Lead", styles['TableCell']),
            Paragraph("<font color='#047857'><b>MEDIUM</b></font>", styles['TableCell']),
            Paragraph("Sprint 14.4", styles['TableCell'])
        ]
    ]

    raci_table = Table(raci_data, colWidths=[18, 155, 142, 75, 65, 60])
    raci_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('ALIGN', (0,0), (0,-1), 'CENTER'),
        ('ALIGN', (-2,1), (-1,-1), 'CENTER'),
        ('GRID', (0,0), (-1,-1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor("#F8FAFC")]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 4),
        ('RIGHTPADDING', (0,0), (-1,-1), 4),
    ]))
    
    # Wrap table and sign-off together if possible or let them flow
    story.append(raci_table)
    story.append(Spacer(1, 10))

    # Sign-off & Adjournment Block
    signoff_data = [
        [
            Paragraph("<b>Prepared By:</b><br/><br/>___________________________<br/>Technical Architecture Team", styles['TableCell']),
            Paragraph("<b>Verified By:</b><br/><br/>___________________________<br/>Head of Hub Operations", styles['TableCell']),
            Paragraph("<b>Approved By:</b><br/><br/>___________________________<br/>Executive Director / CTO", styles['TableCell'])
        ]
    ]
    signoff_table = Table(signoff_data, colWidths=[170, 170, 175])
    signoff_table.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 0.5, c_border),
        ('INNERGRID', (0,0), (-1,-1), 0.5, c_border),
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F8FAFC")),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    
    story.append(KeepTogether([
        Paragraph("8. Sign-Off & Approvals", styles['SectionHeader']),
        HRFlowable(width="100%", thickness=0.5, color=c_border, spaceBefore=0, spaceAfter=6),
        signoff_table,
        Spacer(1, 6),
        Paragraph("<i>Meeting officially adjourned at 1:00 PM IST. Next sprint review scheduled for September 26, 2026.</i>", styles['BodyCustom'])
    ]))

    # Build Document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Successfully generated {filename}")

if __name__ == "__main__":
    output_pdf = sys.argv[1] if len(sys.argv) > 1 else "UniEx_ICMS_Minutes_of_Meeting.pdf"
    build_pdf(output_pdf)
