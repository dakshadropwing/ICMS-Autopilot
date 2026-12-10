import type { AIAssistantChatRequest, AIAssistantChatResponse, LeadQualifyRequest, LeadQualifyResponse, QuotationRequestIn, QuotationRequestResponse, PricingAgentRequestIn, PricingAgentResponse, SupportRequestIn, SupportRequestResponse, OperationsRequestIn, OperationsRequestResponse, PickupAgentRequestIn, PickupAgentResponse, PaymentAgentRequestIn, PaymentAgentResponse, AccountsAgentRequestIn, AccountsAgentResponse, VendorAgentRequestIn, VendorAgentResponse, QAExceptionAgentRequestIn, QAExceptionAgentResponse, MarketingAgentRequestIn, MarketingAgentResponse, RetentionAgentRequestIn, RetentionAgentResponse, BookingAgentRequestIn, BookingAgentResponse, ConciergeMessageIn, ConciergeMessageResponse, ConciergeStatusResponse, OpsConciergeMessageIn, OpsConciergeMessageResponse, DailyBriefReport } from './types';
export declare const aiAssistantApi: {
    chat: (payload: AIAssistantChatRequest) => Promise<AIAssistantChatResponse>;
};
/**
 * Lead Qualification Agent (Agent 2 of the AI integration). Same
 * auth/tenant model as aiAssistantApi.chat — reachable by anonymous
 * visitors, `request()` attaches a bearer token when one exists.
 */
export declare const aiLeadApi: {
    qualify: (payload: LeadQualifyRequest) => Promise<LeadQualifyResponse>;
};
/**
 * Sales & Quotation Agent (Agent 3 of the AI integration). Same
 * auth/tenant model as the other AI endpoints. Every response is either a
 * real, persisted CRMQuotation (via the same backend workflow
 * `POST /api/crm/quotes/request` uses) or an explicit non-success status —
 * never a client-side estimate dressed up as a quotation.
 */
export declare const aiQuotationApi: {
    request: (payload: QuotationRequestIn) => Promise<QuotationRequestResponse>;
};
/**
 * Pricing Agent — public/optional-auth instant pricing endpoint, same
 * auth/tenant model as aiAssistantApi.chat. Every response's `options` array
 * is customer-safe for every caller; `staff_breakdown`/`requires_ceo_approval`
 * come back populated ONLY when the request carries a logged-in staff
 * member's bearer token (enforced server-side in two layers — see
 * app/services/ai_pricing_service.py) and are otherwise always empty/false,
 * so this one wrapper is safe to call from both the public widget and an
 * authenticated staff view without any client-side filtering.
 */
export declare const aiPricingApi: {
    quote: (payload: PricingAgentRequestIn) => Promise<PricingAgentResponse>;
};
/**
 * Customer Support Agent (Agent 4 of the AI integration). Same auth/tenant
 * model as the other AI endpoints. Tracking lookups and ticket filing work
 * anonymously (same as the real public /track page and the existing guest
 * ticket flow); payment-status replies come back with status
 * 'auth_required' when `request()` isn't carrying a bearer token — the
 * backend never guesses or leaks another customer's data either way.
 */
export declare const aiSupportApi: {
    request: (payload: SupportRequestIn) => Promise<SupportRequestResponse>;
};
/**
 * Operations & Shipment Agent (Agent 5 of the AI integration) — INTERNAL,
 * STAFF-ONLY. The backend route hard-requires an authenticated operations
 * role (`require_role`, no optional-auth path); `request()` already attaches
 * the bearer token for logged-in staff the same way every other admin-app
 * call does. Only call this from the admin app — never from the
 * customer-facing unified-portal.
 */
export declare const aiOperationsApi: {
    request: (payload: OperationsRequestIn) => Promise<OperationsRequestResponse>;
};
/**
 * Pickup Agent — INTERNAL, STAFF-ONLY. The backend route hard-requires an
 * authenticated staff role in OPS_ROLES (superadmin/admin/operations/
 * hub_manager — no optional-auth path, mirroring aiOperationsApi.request's
 * own requirement). Only call this from the admin app — never from the
 * customer-facing unified-portal.
 */
export declare const aiPickupApi: {
    message: (payload: PickupAgentRequestIn) => Promise<PickupAgentResponse>;
};
/**
 * Payment Agent — reachable by both authenticated customers (their own
 * shipments) and staff (any shipment in their tenant), same dual-audience
 * model as aiSupportApi.request. Unlike that one, this route is HARD
 * authenticated (no optional-auth path) — `request()` must be carrying a
 * bearer token, same requirement as aiBookingApi.message.
 */
export declare const aiPaymentApi: {
    message: (payload: PaymentAgentRequestIn) => Promise<PaymentAgentResponse>;
};
/**
 * Accounts Agent — INTERNAL, STAFF-ONLY, read-only (no mutating action at
 * all — there is nothing for it to confirm). The backend route hard-requires
 * an authenticated staff role in ALLOWED_INVOICE_ROLES (same tuple
 * app/api/admin_invoices.py uses). Only call this from the admin app.
 */
export declare const aiAccountsApi: {
    message: (payload: AccountsAgentRequestIn) => Promise<AccountsAgentResponse>;
};
/**
 * Vendor/Carrier Performance Agent — INTERNAL, STAFF-ONLY, read-only (no
 * mutating action at all). The backend route hard-requires an authenticated
 * staff role in ALLOWED_ROLES (same tuple app/api/vendor_bills.py uses).
 * Only call this from the admin app.
 */
export declare const aiVendorApi: {
    message: (payload: VendorAgentRequestIn) => Promise<VendorAgentResponse>;
};
/**
 * QA/Exception Agent — INTERNAL, STAFF-ONLY. The backend route hard-requires
 * an authenticated staff role in EXCEPTION_STAFF_ROLES (same tuple
 * app/api/exceptions.py uses). Only call this from the admin app.
 */
export declare const aiExceptionApi: {
    message: (payload: QAExceptionAgentRequestIn) => Promise<QAExceptionAgentResponse>;
};
/**
 * Marketing Agent — INTERNAL, STAFF-ONLY. The backend route hard-requires
 * an authenticated staff role in MARKETING_STAFF_ROLES (same tuple
 * app/api/marketing.py uses). draft_campaign only ever creates an inert
 * draft — approval/sending always happen separately via the REST Marketing
 * workspace. Only call this from the admin app.
 */
export declare const aiMarketingApi: {
    message: (payload: MarketingAgentRequestIn) => Promise<MarketingAgentResponse>;
};
/**
 * Customer Retention Agent — INTERNAL, STAFF-ONLY, read-only. The backend
 * route hard-requires an authenticated staff role in RETENTION_STAFF_ROLES
 * (same tuple app/api/retention.py uses). Only call this from the admin app.
 */
export declare const aiRetentionApi: {
    message: (payload: RetentionAgentRequestIn) => Promise<RetentionAgentResponse>;
};
/**
 * Booking Agent (Agent 4 of the "build a complete agent" track). Unlike
 * every other customer-facing agent above, this one is HARD-authenticated —
 * the backend route requires a real logged-in customer (`Depends(get_current_user)`,
 * no optional-auth path), mirroring shipmentsApi.create's own requirement,
 * since a real Shipment always needs a real customer_id. `idempotencyKey` is
 * optional but strongly recommended on the message that carries a "confirm"
 * reply — it protects against a literal duplicate HTTP submission (a
 * double-click, a network retry) creating two real shipments, reusing the
 * exact same `Idempotency-Key` convention app/api/fulfilment.py already uses.
 */
export declare const aiBookingApi: {
    message: (payload: BookingAgentRequestIn, idempotencyKey?: string) => Promise<BookingAgentResponse>;
};
/**
 * Concierge — the single entry point the unified-portal widget now calls
 * instead of picking one of the seven agents above itself. Same
 * auth/tenant model as aiAssistantApi.chat (optional auth): Payment/Booking
 * intents still require a signed-in visitor, enforced server-side inside
 * the orchestrator once a message is classified into one of those two.
 */
export declare const aiConciergeApi: {
    message: (payload: ConciergeMessageIn) => Promise<ConciergeMessageResponse>;
    status: (sessionId: string) => Promise<ConciergeStatusResponse>;
};
/**
 * Ops Concierge — INTERNAL, STAFF-ONLY. The admin console's single entry
 * point for the eight simple, standalone staff tools (Pricing, Pickup,
 * Payment, Accounts, Vendor Performance, QA & Exception, Marketing,
 * Retention). The backend route hard-requires a staff role in
 * OPS_CONCIERGE_ROLES (the union of all eight tools' own role tuples) —
 * which SPECIFIC role a given message's classified intent needs is
 * enforced inside the orchestrator itself, not by this route. Only call
 * this from the admin app.
 */
export declare const aiOpsConciergeApi: {
    message: (payload: OpsConciergeMessageIn) => Promise<OpsConciergeMessageResponse>;
};
/**
 * CEO Daily Brief — INTERNAL, ADMIN-ONLY. The backend route hard-requires
 * an admin/superadmin role and scopes KPIs to the caller's own tenant (see
 * app/api/ai.py::get_daily_ceo_brief). Real, tenant-scoped, real-time
 * figures computed from actual shipments/exceptions in the last 24h — not
 * a static mock.
 */
export declare const aiReportingApi: {
    getDailyBrief: () => Promise<DailyBriefReport>;
};
//# sourceMappingURL=ai.d.ts.map