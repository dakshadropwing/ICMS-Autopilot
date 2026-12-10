"""Admin Portal Knowledge Assistant & Workflow Retrieval Engine.

Combines verified UniEx domain & Admin Portal operational documentation with
lexical BM25-style retrieval (zero external API requirement) plus role-filtered
Portal navigation links. Strictly separated from live database queries.
"""
import math
import re
from typing import Any, Dict, List, Optional

from app.ai.rag.knowledge_base_data import KNOWLEDGE_DOCUMENTS
from app.models.user import User
from app.schemas.admin_ai import KnowledgeAnswerOut

# Authoritative Admin Portal operational SOPs & formulas verified against the codebase.
ADMIN_KNOWLEDGE_DOCS: List[Dict[str, Any]] = [
    {
        "id": "admin-kyc-workflow",
        "title": "How to Review & Approve Customer KYC and Business Verification",
        "category": "kyc_compliance",
        "routes": [{"label": "KYC Queue", "url": "/kyc"}, {"label": "Business Verification", "url": "/business-kyc"}],
        "roles": ["superadmin", "admin", "operations"],
        "tags": ["kyc", "aadhaar", "passport", "business verification", "approve", "reject", "sla"],
        "content": (
            "Customer KYC documents (Passport, Aadhaar, PAN, Voter ID) cannot be viewed or approved inside AI chat for privacy compliance. "
            "Open the KYC Queue (/kyc) to inspect uploaded images, check authenticity, and click Approve or Reject with a clear rejection reason. "
            "The standard review SLA is 48 hours; pending applications older than 48h are automatically flagged P1 HIGH.\n\n"
            "Agency/Business Verification documents (doc_type prefix 'biz_': Registration Certificate, GSTIN, Business PAN, Address Proof, Signatory ID) "
            "are reviewed separately on /business-kyc by Admin/Superadmin."
        ),
    },
    {
        "id": "admin-pricing-engine",
        "title": "How the UniEx Pricing Engine & Margin Calculations Work",
        "category": "pricing_and_profit",
        "routes": [
            {"label": "Pricing Console", "url": "/pricing"},
            {"label": "Vendor Profit", "url": "/finance/vendor-profit"},
            {"label": "Profit Decisions", "url": "/finance/profit-decisions"},
        ],
        "roles": ["superadmin", "admin", "finance", "operations", "crm"],
        "tags": ["pricing", "volumetric", "gst", "margin", "gross profit", "net profit", "profit decision", "surcharge"],
        "content": (
            "1. Chargeable Weight = max(Actual Weight, Volumetric Weight), where Volumetric Weight = (L * W * H cm) / 5000 (configurable via tenant ops_defaults).\n"
            "2. Customer Subtotal (pre-GST) = Carrier Zone Base Freight + Fuel Surcharge (FSC %) + Remote Area Surcharge (RAS) + Category/Special Surcharges (e.g. Medicine/Electronics) - Coupon Discount.\n"
            "3. GST = 18% applied on Customer Subtotal.\n"
            "4. Gross Profit = Customer Pre-GST Revenue minus Carrier Buy Cost (from PartnerRateSlab / PartnerZone).\n"
            "5. Risk-Adjusted Net Profit (Profit Decision Agent) deducts expected operational leakages from Gross Profit: RTO loss probability exposure, re-weight balance-due shortfall risk, claim exposure, and delay/SLA risk. "
            "Internal buy costs and margins are strictly restricted to Finance, Admin, Superadmin, and Operations roles (never exposed to CRM or customers)."
        ),
    },
    {
        "id": "admin-manifest-workflow",
        "title": "How to Generate & Dispatch a Shipment Manifest",
        "category": "operations_manifest",
        "routes": [{"label": "Manifest", "url": "/manifest"}, {"label": "Hub Workspaces", "url": "/hubs"}],
        "roles": ["superadmin", "admin", "operations", "finance", "hub_manager"],
        "tags": ["manifest", "dispatch", "hub", "handover", "carrier", "pdf"],
        "content": (
            "To generate a carrier handover manifest:\n"
            "1. Navigate to /manifest and filter eligible hub-received or ready-to-dispatch shipments by Carrier Code and Hub.\n"
            "2. Select the verified shipments (passing KYC and payment release gates) and click Generate Manifest.\n"
            "3. Review total shipment count, pieces, weight, and value, download the PDF sheet if needed, and click Dispatch Manifest before the hub cutoff time."
        ),
    },
    {
        "id": "admin-vendor-bill-recon",
        "title": "How to Reconcile Vendor Bills Against Shipments & AWBs",
        "category": "finance_vendor_bills",
        "routes": [{"label": "Vendor Bills", "url": "/vendor-bills"}, {"label": "Vendor Profit", "url": "/finance/vendor-profit"}],
        "roles": ["superadmin", "admin", "finance", "operations", "hub_manager"],
        "tags": ["vendor", "vendor bill", "reconcile", "csv", "awb", "discrepancy", "payout"],
        "content": (
            "On /vendor-bills:\n"
            "1. Create a bill manually, upload an invoice attachment, generate from a dispatched Manifest, or sync from carrier.\n"
            "2. Upload the carrier billing CSV or run AWB reconciliation (/api/vendor-bills/{id}/reconcile) to compare billed vendor AWB weights/amounts against UniEx estimated buy costs.\n"
            "3. Review flagged variance AWBs, then record payments once verified. Disputed/overdue bills above SLA surface automatically in Pending Work."
        ),
    },
    {
        "id": "admin-crm-quotations",
        "title": "How to Manage CRM Leads, Pipeline Stages & Create Quotations",
        "category": "crm_sales",
        "routes": [
            {"label": "CRM Dashboard", "url": "/crm"},
            {"label": "Leads", "url": "/crm/leads"},
            {"label": "Pipeline", "url": "/crm/pipeline"},
            {"label": "Quotations", "url": "/crm/quotes"},
        ],
        "roles": ["superadmin", "admin", "operations", "crm", "marketing"],
        "tags": ["crm", "lead", "quotation", "quote", "pipeline", "follow-up", "stage"],
        "content": (
            "Leads progress across stages: New -> Qualified -> Requirement Identified -> Quotation Sent -> Negotiation -> Won / Lost.\n"
            "- Use Staff Tools or AI Command Center to search leads, view due follow-ups, or update pipeline stages with explicit confirmation (Operations reps can only update leads assigned to them).\n"
            "- Quotations can be created from /crm/quotes or via Quotation Agent using live deterministic rate calculations and optional coupon rules, tracked via validity dates."
        ),
    },
    {
        "id": "admin-exceptions-sla",
        "title": "How Shipment Exceptions & Release Gates Work",
        "category": "exceptions_qa",
        "routes": [{"label": "Exceptions", "url": "/exceptions"}, {"label": "Claims & Disputes", "url": "/claims"}],
        "roles": ["superadmin", "admin", "operations", "finance", "hub_manager"],
        "tags": ["exception", "resolve", "escalate", "critical", "release gate", "ndr", "delayed", "hold"],
        "content": (
            "Exceptions capture operational holds (KYC missing, payment/balance-due hold, NDR, customs hold, weight mismatch, cash discrepancy).\n"
            "- Medium/Low exceptions can be assigned, escalated, or resolved by Operations/Hub Manager/Finance/Admin.\n"
            "- High and Critical severity exceptions require Hub Manager, Finance, Admin, or Superadmin (Critical exceptions are blocked from Operations self-resolution and require Admin/Superadmin).\n"
            "- Resolving an exception automatically re-evaluates the shipment's full Release Gate rather than releasing blindly."
        ),
    },
    {
        "id": "admin-cash-reconciliation",
        "title": "Cash Collection OTP vs Reconciliation Workflow",
        "category": "finance_cash",
        "routes": [{"label": "Cash Reconciliation", "url": "/cash-reconciliation"}],
        "roles": ["superadmin", "admin", "operations", "finance", "hub_manager"],
        "tags": ["cash", "reconciliation", "otp", "discrepancy", "collector", "handover"],
        "content": (
            "UniEx strictly separates Cash OTP (used only to verify physical cash collection on Cash-on-Pickup bookings) from Pickup OTP (handover).\n"
            "Collected receipts appear as unreconciled CashTransactions until treasury/finance reconciles deposits against rider handover batches on /cash-reconciliation."
        ),
    },
    {
        "id": "admin-shipment-statuses",
        "title": "UniEx Shipment Lifecycle & Status Meanings",
        "category": "shipments_lifecycle",
        "routes": [{"label": "Shipments", "url": "/shipments"}],
        "roles": ["superadmin", "admin", "operations", "finance", "hub_manager"],
        "tags": ["status", "booked", "pickup_assigned", "picked_up", "received_hub", "dispatched", "in_transit", "ndr", "rto", "delivered"],
        "content": (
            "booked/pending/confirmed -> awaiting pickup executive assignment; pickup_assigned -> rider assigned; "
            "picked_up -> collected with OTP, awaiting hub inbound scan; received_hub -> scanned at hub, awaiting manifest/dispatch; "
            "dispatched/in_transit -> handed over to international/domestic carrier; ndr -> non-delivery report requiring retry/customer contact/RTO; "
            "delayed -> transit SLA lag flagged; delivered -> POD completed."
        ),
    },
    {
        "id": "admin-portal-map",
        "title": "Where to Find Every Feature in the UniEx Admin Portal",
        "category": "navigation_map",
        "routes": [
            {"label": "AI Command Center", "url": "/ai-assistant"},
            {"label": "Finance Overview", "url": "/finance"},
            {"label": "Coupons", "url": "/coupons"},
            {"label": "Marketing", "url": "/marketing"},
            {"label": "Staff", "url": "/staff"},
            {"label": "Settings", "url": "/settings"},
        ],
        "roles": ["superadmin", "admin", "operations", "finance", "hub_manager", "crm", "marketing"],
        "tags": ["where", "find", "menu", "page", "coupons", "marketing", "blog", "cms", "staff", "settings", "subscription"],
        "content": (
            "- CRM & Sales: /crm, /crm/leads, /crm/pipeline, /crm/followups, /crm/tasks, /crm/quotes, /marketing\n"
            "- Operations: / (Overview), /shipments, /booking, /manifest, /reports/day-end, /delivery, /claims, /exceptions\n"
            "- Hub Management: /hubs, /hub-reports\n"
            "- Finance & Pricing: /finance, /finance/vendor-profit, /finance/profit-decisions, /invoices, /payments, /vendor-bills, /cash-reconciliation, /incentives, /wallet, /pricing\n"
            "- People & Compliance: /customers, /staff (Admin/Superadmin), /kyc, /business-kyc\n"
            "- Content & Support: /blog, /cms, /coupons, /support, /live-support, /ai-assistant-console, /settings, /subscription"
        ),
    },
]


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9_]+", (text or "").lower())


def answer_admin_knowledge_question(
    query: str,
    *,
    user: User,
    top_k: int = 3,
) -> KnowledgeAnswerOut:
    """Retrieve matching Admin Portal SOPs + general UniEx knowledge using lexical BM25 scoring."""
    q_tokens = _tokenize(query)
    q_set = set(q_tokens)
    role = getattr(user, "role", "") or ""

    candidates: List[Dict[str, Any]] = []
    for doc in ADMIN_KNOWLEDGE_DOCS:
        candidates.append(doc)
    for kdoc in KNOWLEDGE_DOCUMENTS:
        candidates.append(
            {
                "id": kdoc["id"],
                "title": kdoc["title"],
                "category": kdoc["category"],
                "routes": [],
                "roles": [],
                "tags": kdoc.get("tags", []),
                "content": kdoc["content"],
            }
        )

    scored: List[tuple[float, Dict[str, Any]]] = []
    for doc in candidates:
        title_tokens = set(_tokenize(doc["title"]))
        tag_tokens = set(_tokenize(" ".join(doc.get("tags", []))))
        body_tokens = _tokenize(doc["content"])
        if not q_set:
            continue
        score = 0.0
        for tok in q_set:
            if tok in title_tokens:
                score += 3.0
            if tok in tag_tokens:
                score += 2.5
            tf = body_tokens.count(tok)
            if tf > 0:
                score += 1.0 + math.log1p(tf)
        # Boost slightly when Admin SOP matches user role
        if doc.get("roles") and role in doc["roles"]:
            score += 0.5
        if score > 0:
            scored.append((score, doc))

    scored.sort(key=lambda pair: -pair[0])
    top_docs = [doc for _, doc in scored[:top_k]]

    if not top_docs:
        return KnowledgeAnswerOut(
            query=query,
            answer=(
                "I couldn't find an exact Admin SOP match for that topic. You can check the Admin Portal Navigation Map "
                "or ask specifically about KYC (/kyc), Manifests (/manifest), Pricing & Margins (/pricing, /finance/profit-decisions), "
                "Vendor Bills (/vendor-bills), Exceptions (/exceptions), or Cash Reconciliation (/cash-reconciliation)."
            ),
            sources=[],
            suggested_routes=[{"label": "AI Command Center", "url": "/ai-assistant"}],
        )

    answer_parts: List[str] = []
    suggested_routes: List[Dict[str, str]] = []
    seen_urls: set[str] = set()
    sources: List[Dict[str, Any]] = []

    for doc in top_docs:
        answer_parts.append(f"### {doc['title']}\n{doc['content']}")
        sources.append({"id": doc["id"], "title": doc["title"], "category": doc["category"]})
        allowed_roles = doc.get("roles") or []
        if not allowed_roles or role in ("superadmin", "admin") or role in allowed_roles:
            for r in doc.get("routes", []):
                if r["url"] not in seen_urls:
                    seen_urls.add(r["url"])
                    suggested_routes.append(r)

    return KnowledgeAnswerOut(
        query=query,
        answer="\n\n".join(answer_parts),
        sources=sources,
        suggested_routes=suggested_routes[:5],
    )
