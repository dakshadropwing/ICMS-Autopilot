import os
import sys
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super(NumberedCanvas, self).showPage()
        super(NumberedCanvas, self).save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#475569"))
        
        # Bottom rule & footer
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(40, 36, 612 - 40, 36)
        self.drawString(40, 24, "DROPWING GROUPS — Office of the Managing Director — santosh@dropwinggroups.com")
        self.drawRightString(612 - 40, 24, f"Page {self._pageNumber} of {page_count}")
        self.restoreState()


def build_pdf(filename="e:/uniex.in/daily_report_abilash_05_sep.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=40,
        rightMargin=40,
        topMargin=36,
        bottomMargin=46
    )

    styles = getSampleStyleSheet()

    # Exact Colors from reference PDF
    c_blue_banner = colors.HexColor("#0D47A1")   # Deep navy blue header banner
    c_header_dark = colors.HexColor("#1E293B")
    c_text_dark = colors.HexColor("#0F172A")
    c_text_body = colors.HexColor("#334155")
    c_meta_bg = colors.HexColor("#F8FAFC")
    c_border_gray = colors.HexColor("#CBD5E1")
    c_table_alt = colors.HexColor("#F1F5F9")

    # Typography Styles matching reference
    company_title = ParagraphStyle(
        'CompanyTitle',
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=17,
        textColor=c_text_dark,
        alignment=1,
        spaceAfter=2
    )

    company_sub = ParagraphStyle(
        'CompanySub',
        fontName='Helvetica',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor("#475569"),
        alignment=1,
        spaceAfter=1
    )

    ref_style = ParagraphStyle(
        'RefStyle',
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#475569"),
    )

    ref_style_right = ParagraphStyle(
        'RefStyleRight',
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#475569"),
        alignment=2
    )

    banner_text = ParagraphStyle(
        'BannerText',
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=13,
        textColor=colors.white,
        alignment=1
    )

    section_banner_text = ParagraphStyle(
        'SectionBannerText',
        fontName='Helvetica-Bold',
        fontSize=9,
        leading=11,
        textColor=colors.white,
    )

    body_style = ParagraphStyle(
        'BodyCustom',
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=c_text_body,
        spaceAfter=4
    )

    body_bold = ParagraphStyle(
        'BodyBold',
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=11,
        textColor=c_text_dark,
        spaceAfter=3
    )

    bullet_style = ParagraphStyle(
        'BulletCustom',
        fontName='Helvetica',
        fontSize=7.8,
        leading=10.5,
        textColor=c_text_body,
        leftIndent=14,
        firstLineIndent=-10,
        spaceAfter=2.5
    )

    num_item_style = ParagraphStyle(
        'NumItemCustom',
        fontName='Helvetica',
        fontSize=7.8,
        leading=10.5,
        textColor=c_text_body,
        leftIndent=14,
        firstLineIndent=-10,
        spaceAfter=2.5
    )

    table_header = ParagraphStyle(
        'TableHeader',
        fontName='Helvetica-Bold',
        fontSize=7.8,
        leading=10,
        textColor=colors.white
    )

    table_cell = ParagraphStyle(
        'TableCell',
        fontName='Helvetica',
        fontSize=7.5,
        leading=9.5,
        textColor=c_text_dark
    )

    table_cell_bold = ParagraphStyle(
        'TableCellBold',
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=9.5,
        textColor=c_text_dark
    )

    story = []

    def add_section_header(title):
        t = Table([[Paragraph(f"<b>{title}</b>", section_banner_text)]], colWidths=[532])
        t.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), c_blue_banner),
            ('TOPPADDING', (0, 0), (-1, -1), 3),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
        ]))
        story.append(Spacer(1, 5))
        story.append(t)
        story.append(Spacer(1, 3))

    # ── TOP COMPANY HEADER ───────────────────────────────────────────────
    story.append(Paragraph("<b>DROPWING GROUPS</b>", company_title))
    story.append(Paragraph("Office of the Managing Director", company_sub))
    story.append(Paragraph("santosh@dropwinggroups.com", company_sub))
    story.append(Spacer(1, 4))

    # Reference Line
    ref_table = Table([
        [
            Paragraph("Reference No.: DG/MD/2026/013", ref_style),
            Paragraph("Document Type: Daily Work Report", ref_style_right)
        ]
    ], colWidths=[266, 266])
    ref_table.setStyle(TableStyle([
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(ref_table)
    story.append(Spacer(1, 2))

    # Big Banner: DAILY WORK REPORT
    main_banner = Table([[Paragraph("DAILY WORK REPORT", banner_text)]], colWidths=[532])
    main_banner.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_blue_banner),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(main_banner)
    story.append(Spacer(1, 2))

    # Metadata 2x2 Grid
    meta_info = [
        [
            Paragraph("<b>Name</b>", body_bold),
            Paragraph("Abilash K", body_style),
            Paragraph("<b>Report Date</b>", body_bold),
            Paragraph("5 September 2026", body_style),
        ],
        [
            Paragraph("<b>Position</b>", body_bold),
            Paragraph("Full Stack Development (Frontend & Backend)", body_style),
            Paragraph("<b>Reporting Period</b>", body_bold),
            Paragraph("1 Day (5 September 2026)", body_style),
        ]
    ]
    meta_table = Table(meta_info, colWidths=[80, 186, 90, 176])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_meta_bg),
        ('GRID', (0, 0), (-1, -1), 0.5, c_border_gray),
        ('TOPPADDING', (0, 0), (-1, -1), 2.5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5),
        ('LEFTPADDING', (0, 0), (-1, -1), 5),
        ('RIGHTPADDING', (0, 0), (-1, -1), 5),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 3))

    # ── EXECUTIVE SUMMARY ────────────────────────────────────────────────
    add_section_header("Executive Summary")
    story.append(Paragraph(
        "Delivered a comprehensive full-stack stability and feature integration release across the UniEx ICMS platform. "
        "Engineered strict form validation parity across Admin and Customer booking interfaces with instantaneous Indian postal PIN code auto-resolution "
        "(City/State lookup) and strict international ZIP/postal code format enforcement. Resolved critical backend 500 HTTP exceptions across CRM leads, "
        "support tickets, and pricing configuration endpoints. Configured and separated the FastAPI SuperAdmin backend service (Port 8100) with independent "
        "database connection pooling and Alembic migration orchestration. Polished the Pickup Operations dispatch console and Master Address directories, "
        "and streamlined multi-process service launcher architecture.",
        body_style
    ))

    # ── KEY ACTIVITIES COMPLETED ─────────────────────────────────────────
    add_section_header("Key Activities Completed")

    story.append(Paragraph("<b>Session 1 — Enterprise Form Validation & Live Postal Pincode Resolution</b>", body_bold))
    tasks_s1 = [
        "1. <b>Customer-Parity Admin Booking Validation:</b> Engineered complete field validation in Admin Create Booking (<code>CreateBookingSection.tsx</code>) ensuring strict parity with customer portals: full name, 10-digit mobile phone, valid email format, street address, and KYC document checks.",
        "2. <b>Live Indian Postal Pincode Auto-Resolution:</b> Built an integrated, zero-latency offline PIN code resolver library (<code>apps/admin/src/lib/pincode.ts</code>, <code>apps/unified-portal/src/lib/pincode.ts</code>) mapping all Indian PIN prefixes to respective City and State across all 28 states & union territories.",
        "3. <b>International ZIP & Destination Postal Code Rules:</b> Implemented strict validation for US ZIP codes (5-digit <code>^\\d{5}$</code> and ZIP+4 <code>^\\d{5}-\\d{4}$</code>), UK alphanumeric postcodes, and international postal specifications across destination address forms.",
        "4. <b>Master Address Management Overhaul:</b> Added comprehensive validation and instant pincode resolution in Sender and Receiver Master Address Modals (<code>SenderMasterSection.tsx</code>, <code>ReceiverMasterSection.tsx</code>), preventing malformed records.",
    ]
    for task in tasks_s1:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 2))

    story.append(Paragraph("<b>Session 2 — Backend 500 Defect Remediation & Schema Migrations</b>", body_bold))
    tasks_s2 = [
        "5. <b>CRM Leads & Support Ticket 500 Bugfix:</b> Resolved 500 Internal Server Errors in <code>/api/crm/leads</code>, <code>/api/support/tickets</code>, and KYC queries by sanitizing optional filter parameters and updating Pydantic schema coercion in <code>crm_service.py</code>.",
        "6. <b>Pricing Config & Field Run-Sheet Endpoints:</b> Fixed crashing database queries in <code>backend/app/api/pricing.py</code> and operations field run-sheets by handling nullable foreign key relationships and schema mismatches.",
        "7. <b>Database Column Migrations (Alembic):</b> Authored and executed Alembic database migrations <code>r0028fba0f66_cash_handover_columns.py</code> and <code>q0027fba0f65_add_measured_weight_columns.py</code> for field pickup operations tracking.",
    ]
    for task in tasks_s2:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 2))

    story.append(Paragraph("<b>Session 3 — SuperAdmin Multi-Backend Architecture & Operational Polish</b>", body_bold))
    tasks_s3 = [
        "8. <b>SuperAdmin Dedicated FastAPI Backend (Port 8100):</b> Configured <code>superadmin-backend</code> environment resolution, independent PostgreSQL database pool, and dedicated JWT authentication token handling.",
        "9. <b>API Client & WebSocket Separation:</b> Updated <code>@uniex/api-client</code> (<code>superadmin.ts</code>, <code>core.ts</code>) to route SuperAdmin API requests and live support WebSockets to dedicated backend endpoints dynamically.",
        "10. <b>Pickup Operations Card & Executive Assignment:</b> Fixed tracking identifier, location route, package weight, and piece counts in Admin Pickup Ops cards (<code>pickup-ops/page.tsx</code>) and added validation to executive creation forms.",
        "11. <b>Multi-Service Launcher & Proxy Clean-up:</b> Upgraded <code>start.py</code> orchestrator to boot both FastAPI services with automated migration checks; migrated Next.js middleware to clean proxy routing.",
    ]
    for task in tasks_s3:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 3))

    # ── PROJECTS & CLIENT UPDATES ────────────────────────────────────────
    story.append(PageBreak())
    add_section_header("Projects & Client Updates")

    p_data = [
        [
            Paragraph("Project / Module", table_header),
            Paragraph("Status", table_header),
            Paragraph("Update Description", table_header),
        ],
        [
            Paragraph("<b>UniEx ICMS — Admin Portal</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Admin booking form validation parity, offline pincode auto-resolution, pickup ops card UI fixes, and master address modals.", table_cell),
        ],
        [
            Paragraph("<b>UniEx ICMS — Customer Portal</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Strict US ZIP and international destination postal validation, reactive form error alerts, and address lookup parity.", table_cell),
        ],
        [
            Paragraph("<b>SuperAdmin Backend (:8100)</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Configured standalone FastAPI service, environment resolution, live support WebSocket URL routing, and database pool.", table_cell),
        ],
        [
            Paragraph("<b>FastAPI Core Backend (:8000)</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Resolved 500 errors on CRM leads and pricing endpoints; authored Alembic migrations for weight and cash handover.", table_cell),
        ],
        [
            Paragraph("<b>API Client & Platform Launcher</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Upgraded @uniex/api-client with dual-backend support; start.py orchestrates dual migrations and 5 concurrent services.", table_cell),
        ],
    ]
    p_table = Table(p_data, colWidths=[130, 52, 350])
    p_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_blue_banner),
        ('GRID', (0, 0), (-1, -1), 0.5, c_border_gray),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 2.5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_table_alt]),
    ]))
    story.append(p_table)
    story.append(Spacer(1, 4))

    # ── ACHIEVEMENTS & MILESTONES ────────────────────────────────────────
    add_section_header("Achievements & Milestones")
    achievements = [
        "• <b>100% Form Parity & Zero Input Anomalies:</b> Eliminated silent booking submission failures across Admin and Customer portals.",
        "• <b>Zero-Latency Indian Postal Auto-Fill:</b> Offline pincode library resolves City and State immediately without external API calls.",
        "• <b>Zero 500 Server Errors in CRM & Support:</b> Sanitized query parameter serialization across all CRM lead listings and support queues.",
        "• <b>Clean Dual FastAPI Architecture:</b> SuperAdmin backend (:8100) operates autonomously alongside Core API (:8000).",
        "• <b>Single-Command Full Monorepo Orchestration:</b> <code>start.py</code> handles database health checks, migrations, and service startup cleanly.",
        "• <b>100% Monorepo Build & TypeScript Health:</b> All 7 packages compiled and type-checked with zero errors.",
    ]
    for ach in achievements:
        story.append(Paragraph(ach, bullet_style))
    story.append(Spacer(1, 4))

    # ── CHALLENGES & ROADBLOCKS ──────────────────────────────────────────
    add_section_header("Challenges & Roadblocks Resolved")
    challenges = [
        "• <b>Pydantic Query Parameter Type Coercion:</b> FastAPI CRM query parameters raised 500 errors when empty strings were passed for optional integers — resolved with custom Pydantic validators and query sanitization in <code>crm_service.py</code>.",
        "• <b>Missing Database Columns in Field Run-Sheets:</b> Runtime exceptions occurred on measured weight and cash handover queries — resolved by creating and applying two new Alembic migration scripts.",
        "• <b>SuperAdmin WebSocket Base URL Mismatch:</b> Live support chat tried connecting to Core API (:8000) instead of SuperAdmin (:8100) — resolved by adding <code>getSuperadminApiBaseUrl()</code> in <code>@uniex/api-client</code>.",
        "• <b>Next.js Loop Warnings in start.py:</b> Middleware watcher output triggered repeated restart notifications — resolved by moving rewrite logic to <code>proxy.ts</code>.",
    ]
    for ch in challenges:
        story.append(Paragraph(ch, bullet_style))
    story.append(Spacer(1, 4))

    # ── TEAM & BUSINESS DEVELOPMENT UPDATES (2 COLUMNS) ──────────────────
    team_bd_data = [
        [
            Paragraph("<b>Team Updates</b>", body_bold),
            Paragraph("<b>Business Development Updates</b>", body_bold),
        ],
        [
            Paragraph(
                "Full-stack alignment achieved across all packages. Admin booking, pickup dispatch, CRM leads, and SuperAdmin services "
                "are fully tested. Shared packages (<code>@uniex/api-client</code>, <code>tenant-config</code>) updated with full type safety.",
                body_style
            ),
            Paragraph(
                "Operational readiness enhanced for live tenant onboarding. Instant pincode lookup and bulletproof address validation "
                "significantly reduce booking entry time and prevent downstream courier dispatch failures.",
                body_style
            ),
        ]
    ]
    team_bd_table = Table(team_bd_data, colWidths=[266, 266])
    team_bd_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_meta_bg),
        ('GRID', (0, 0), (-1, -1), 0.5, c_border_gray),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
        ('LEFTPADDING', (0, 0), (-1, -1), 5),
        ('RIGHTPADDING', (0, 0), (-1, -1), 5),
    ]))
    story.append(team_bd_table)
    story.append(Spacer(1, 4))

    # ── PRIORITIES FOR NEXT WORKING DAY ──────────────────────────────────
    add_section_header("Priorities for Next Working Day")
    next_priorities = [
        "1. Complete end-to-end integration testing of SuperAdmin tenant provisioning and billing workflows.",
        "2. Perform live carrier API rate shopping and label generation validation across DHL, FedEx, and Aramex.",
        "3. Optimize database connection pool sizing under high-concurrency stress testing.",
        "4. Conduct pre-deployment security scan and prepare staging release rollout.",
    ]
    for np in next_priorities:
        story.append(Paragraph(np, num_item_style))
    story.append(Spacer(1, 4))

    # ── SUPPORT REQUIRED & SIGN OFF ──────────────────────────────────────
    add_section_header("Support Required from Managing Director")
    story.append(Paragraph("• None currently — all scheduled features, bugfixes, and system integrations completed independently.", bullet_style))
    story.append(Paragraph("• Review of tenant onboarding workflow and carrier API test credentials requested when convenient.", bullet_style))
    story.append(Spacer(1, 6))

    # Sign-off Statement
    story.append(Paragraph(
        "I hereby confirm that the information provided in this report is accurate and reflects the work activities carried out during the stated reporting period.",
        ParagraphStyle('Confirm', fontName='Helvetica-Oblique', fontSize=7.5, textColor=colors.HexColor("#475569"), spaceAfter=8)
    ))

    # Signature Block
    sig_data = [
        [
            Paragraph("<b>Developer Signature:</b> ___________________________", body_style),
            Paragraph("<b>Date:</b> 5 September 2026", body_style)
        ]
    ]
    sig_table = Table(sig_data, colWidths=[332, 200])
    sig_table.setStyle(TableStyle([
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(sig_table)

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Daily Work Report PDF successfully generated at: {filename}")


if __name__ == '__main__':
    build_pdf()
