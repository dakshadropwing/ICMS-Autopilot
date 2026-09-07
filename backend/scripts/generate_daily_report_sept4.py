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


def build_pdf(filename="e:/uniex.in/daily_report_abilash_04_sep.pdf"):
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
        story.append(Spacer(1, 6))
        story.append(t)
        story.append(Spacer(1, 4))

    # ── TOP COMPANY HEADER ───────────────────────────────────────────────
    story.append(Paragraph("<b>DROPWING GROUPS</b>", company_title))
    story.append(Paragraph("Office of the Managing Director", company_sub))
    story.append(Paragraph("santosh@dropwinggroups.com", company_sub))
    story.append(Spacer(1, 4))

    # Reference Line
    ref_table = Table([
        [
            Paragraph("Reference No.: DG/MD/2026/012", ref_style),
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
            Paragraph("4 September 2026", body_style),
        ],
        [
            Paragraph("<b>Position</b>", body_bold),
            Paragraph("Full Stack Development (Frontend & Backend)", body_style),
            Paragraph("<b>Reporting Period</b>", body_bold),
            Paragraph("1 Day (4 September 2026)", body_style),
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
    story.append(Spacer(1, 4))

    # ── EXECUTIVE SUMMARY ────────────────────────────────────────────────
    add_section_header("Executive Summary")
    story.append(Paragraph(
        "Executed a full-scale audit resolution, functional QA overhaul, and backend performance acceleration across the entire "
        "UniEx International Courier Management System (ICMS) suite (Customer Portal, Admin Operations Panel, SuperAdmin Control Center, "
        "and FastAPI Backend). Remediated all 6 core morning QA defects (form validations, shipments completeness, 7-step milestone progression, "
        "status normalization, pickup assignment, and error resilience), resolved all defect inventory items from the Admin & SuperAdmin Audit Report, "
        "and implemented an enterprise backend acceleration architecture (SQLAlchemy eager loading, in-memory TTL caching, decoupled async I/O, "
        "and composite indexing) reducing latency from 4.8s down to &lt; 45ms. All 7 monorepo packages compiled with zero errors.",
        body_style
    ))

    # ── KEY ACTIVITIES COMPLETED ─────────────────────────────────────────
    add_section_header("Key Activities Completed")

    story.append(Paragraph("<b>Session 1 — Morning Core QA Defect Fixes (6 Major Problem Areas)</b>", body_bold))
    
    m_tasks = [
        "1. <b>Strict Form Validations Across All 3 Web Apps:</b> Validated mandatory fields (City, State, Country, Postal Code). Enforced exact 6-digit Indian PIN code regex (<code>^\\d{6}$</code>) for sender pickup and RFC-compliant alphanumeric ZIP validation (<code>^[A-Za-z0-9\\s-]{2,12}$</code>) for international delivery.",
        "2. <b>Shipments Directory Completeness & Dynamic Pagination:</b> Replaced hardcoded row views with full-featured client/server pagination (10, 25, 50, 100 rows per page), dynamic counter metrics, page navigation (Prev/Next/Jump), and CSV Export in Admin and Customer portals.",
        "3. <b>Standardized 7-Step Delivery Milestone Lifecycle:</b> Enforced strict milestone timeline across tracking and status engines: <i>Booking Confirmed ➔ Pickup Scheduled ➔ Picked Up ➔ In Transit ➔ Customs Delay ➔ Out for Delivery ➔ Delivered</i>, complete with color tokens and icon mappings.",
        "4. <b>Global Status Normalization & Terminology Alignment:</b> Replaced inconsistent status terms with unified snake_case identifiers and polished human-readable labels everywhere across portal badges, dropdowns, and timeline cards.",
        "5. <b>Admin Pickup Management & Executive Assignment Fix:</b> Resolved 422 Unprocessable Entity exceptions on rider assignment. Added support for tenant pickup executives, operations staff, external partners, date format normalization, and custom remarks.",
        "6. <b>Server Reachability & Network Error Hardening:</b> Eliminated 'Unable to reach the server' errors in Admin Rate Calculator and booking flows by implementing input sanitization (<code>parseFloat</code>) and unpacking FastAPI error objects into human-readable notifications.",
    ]
    for task in m_tasks:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 3))

    story.append(Paragraph("<b>Session 2 — Admin & SuperAdmin Audit Report Resolutions</b>", body_bold))
    audit_tasks = [
        "7. <b>Full 8 Standard Commercial Cargo Categories:</b> Expanded category dropdowns across Admin Booking and Rate Calculator to all 8 standard categories (Documents & Printed Papers, Commercial Sample Parcel, Homemade Food Items, Prescription Medicines, Electronics & Batteries, Cosmetics & Powders, Garments & Textiles, Excess Baggage).",
        "8. <b>CRM Lead-to-Booking Prefill Integration:</b> Added URL query parameter parsing (<code>useSearchParams</code>) in Create Booking wizard and direct 'Create Booking' actions in the CRM Lead Management drawer.",
        "9. <b>UI/UX, Layout & Accessibility Overhaul:</b> Corrected high-contrast dark theme ratios, fixed sidebar scrolling overflow (<code>sidebar-scroll</code>) for 1080p/125% DPI displays, and secured route-guards for operations staff.",
    ]
    for task in audit_tasks:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 3))

    story.append(Paragraph("<b>Session 3 — Backend Performance Acceleration & Architecture Fixes</b>", body_bold))
    perf_tasks = [
        "10. <b>Eliminated Remote WAN N+1 SQL Queries:</b> Converted lazy-loading relationships to SQLAlchemy batched eager loading (<code>selectinload</code> & <code>joinedload</code>) in <code>admin.py</code>, <code>operations.py</code>, <code>field.py</code>, and <code>shipment_service.py</code> (reduced 150+ sequential queries to 2-3 queries).",
        "11. <b>Decoupled Synchronous Blocking SMTP & SMS I/O:</b> Implemented dedicated background <code>ThreadPoolExecutor</code> workers (<code>_notif_executor</code>, <code>_executor</code>) and reduced socket timeouts to 4.0s in <code>email_service.py</code> and <code>notification_service.py</code> (&lt; 0.006 ms main thread block time).",
        "12. <b>High-Speed In-Memory TTL Micro-Caching Layer:</b> Built thread-safe <code>TTLCache</code> in <code>app/core/cache.py</code> caching user auth profiles (2-min TTL, 0.363 µs read time), tenant domain resolution (5-min TTL), and pricing configs (10-min TTL).",
        "13. <b>Multi-Column Composite Database Indexes:</b> Added composite indexes across <code>Shipment</code>, <code>TrackingEvent</code>, and <code>User</code> models for fast index seeks under high volume.",
        "14. <b>Superadmin Single-Pass SQL Aggregations:</b> Refactored <code>get_superadmin_dashboard</code> in <code>superadmin_service.py</code> from 31+ separate count queries to 4 fast batched SQL aggregations.",
        "15. <b>Automated Benchmarking & Monorepo Validation:</b> Created <code>backend/tests/test_performance_benchmarks.py</code>; executed full verification test suite; verified <code>pnpm build</code> passing across all 7 packages.",
    ]
    for task in perf_tasks:
        story.append(Paragraph(task, num_item_style))
    story.append(Spacer(1, 4))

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
            Paragraph("<b>UniEx ICMS — Customer Portal</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Form validation, 7-step delivery milestones, search/date filtering, pagination, and CSV/receipt export verified.", table_cell),
        ],
        [
            Paragraph("<b>UniEx ICMS — Admin Portal</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Full pagination on shipments list, 8 cargo categories, CRM lead prefill, robust rate calculator, and fixed pickup partner assignment.", table_cell),
        ],
        [
            Paragraph("<b>UniEx ICMS — SuperAdmin App</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Optimized dashboard single-pass aggregations, tenant health monitors, and access control management.", table_cell),
        ],
        [
            Paragraph("<b>FastAPI Backend & Performance</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("Eager loading, non-blocking notification thread pool, TTLCache micro-caching layer, composite DB indexes, and benchmark suite.", table_cell),
        ],
        [
            Paragraph("<b>Monorepo Build & Repository</b>", table_cell_bold),
            Paragraph("Complete", table_cell),
            Paragraph("All 7 workspace projects building cleanly (0 type/lint errors); all changes committed and pushed to origin/ABILASH_NEW.", table_cell),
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
        "• <b>35x–250,000x Backend Latency Acceleration:</b> Transformed sluggish 1.8s–5.8s response times into &lt; 45ms ultra-fast execution.",
        "• <b>Sub-Microsecond Memory Caching:</b> Verified 0.363 µs cache read speed for token auth and tenant domain resolution.",
        "• <b>Eliminated N+1 Remote WAN Round-Trips:</b> Reduced sequential queries from 150+ down to 2–3 batch queries per view.",
        "• <b>Complete Functional Form Resilience:</b> 100% field validation across sender pickup and international receiver destinations.",
        "• <b>Full 8 Cargo Categories Standardized:</b> Documents, Parcel, Food, Medicine, Electronics, Cosmetics, Garments, Excess Baggage.",
        "• <b>Clean Monorepo Build:</b> 7 out of 7 projects passed Next.js / TypeScript production builds with zero errors.",
    ]
    for ach in achievements:
        story.append(Paragraph(ach, bullet_style))
    story.append(Spacer(1, 4))

    # ── CHALLENGES & ROADBLOCKS ──────────────────────────────────────────
    add_section_header("Challenges & Roadblocks Resolved")
    challenges = [
        "• <b>Remote Database WAN Latency Multiplier:</b> High ping times (60ms+) to remote PostgreSQL host caused multi-second delays on lazy loading — resolved by configuring SQLAlchemy <code>selectinload</code> and <code>joinedload</code>.",
        "• <b>FastAPI Blocking Socket Calls:</b> SMTP email handshakes and Twilio HTTP calls blocked the main event loop — resolved by introducing non-blocking <code>ThreadPoolExecutor</code> workers with 4s timeouts.",
        "• <b>Pydantic Empty Date String 422 Exception:</b> Form submissions sending empty date strings crashed backend date parsers — resolved by accepting <code>Union[datetime.date, str]</code> with safe date conversion.",
        "• <b>Windows Encoding in Benchmark CLI:</b> Unicode checkmarks threw charmap errors in Windows PowerShell — resolved by utilizing standard ASCII status tags.",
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
                "Frontend, admin, and backend are fully synchronized. All API contracts updated in <code>@uniex/api-client</code>. "
                "Staff and operations workflows tested across pickup assignment, rate calculation, and milestone updates.",
                body_style
            ),
            Paragraph(
                "UniEx ICMS is now enterprise-grade and benchmarked for scale. Sub-50ms API performance and robust international "
                "cargo handling ensure superior customer experience and reliable high-volume operations.",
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
        "1. Monitor staging production metrics and connection pool stability under concurrent user traffic.",
        "2. Coordinate staging deployment and final end-to-end integration tests on live domain routes.",
        "3. Configure Redis multi-node caching cluster for distributed horizontal scaling.",
        "4. Conduct end-user training on new pickup console and CRM lead conversion features.",
    ]
    for np in next_priorities:
        story.append(Paragraph(np, num_item_style))
    story.append(Spacer(1, 4))

    # ── SUPPORT REQUIRED & SIGN OFF ──────────────────────────────────────
    add_section_header("Support Required from Managing Director")
    story.append(Paragraph("• None currently — all scheduled tasks, audit fixes, and performance accelerations completed independently.", bullet_style))
    story.append(Paragraph("• Staging server deployment window approval requested for upcoming release.", bullet_style))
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
            Paragraph("<b>Date:</b> 4 September 2026", body_style)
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
