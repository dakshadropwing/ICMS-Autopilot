'use client';

/**
 * Admin Agent 1 — Customer Assistant Console.
 *
 * Read-only staff view over Website Customer Assistant conversations
 * (backend/app/api/ai_conversations_admin.py — a new, dedicated admin-read
 * API over the existing AIConversation/AIMessage tables; no second
 * conversation store, no duplicated agent logic).
 *
 * Human takeover (claim/transfer/release/reply/assignment-history) IS now
 * present, but only for agent_type="website_assistant" — the one agent
 * `AIConversation.responder_status` is actually wired into (see
 * app/services/ai_assistant_service.py's guard and
 * app/services/ai_conversation_takeover_service.py). Every other mode here
 * stays read-only exactly as before: their conversations have no
 * responder_status concept, since no other agent's service checks it.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  aiConversationsAdminApi,
  adminApi,
  aiOpsConciergeApi,
  aiReportingApi,
  crmApi,
  supportApi,
  type AIConversationListItem,
  type AIConversationDetail,
  type AIConversationAssignmentEvent,
  type AIConsoleAgentType,
  type CRMLead,
  type QuotationBreakdown,
  type SupportTicket,
  type UserOut,
  type PricingOption,
  type PricingStaffBreakdownRow,
  type DailyBriefReport,
} from '@uniex/api-client';
import {
  Bot, RefreshCw, Loader2, AlertCircle, Search, MessageSquare,
  AlertTriangle, Lock, User as UserIcon, UserCheck, ExternalLink, ShieldAlert,
  Receipt, LifeBuoy, UserPlus, ArrowLeftRight, RotateCcw, History, Send, Calculator,
  ThumbsUp, ThumbsDown, TrendingUp, ChevronDown, ChevronUp,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { useAuth } from '@/contexts/AuthContext';
import PageIntro from '../components/PageIntro';
import { IconChip, Tag, TONES, stageTone } from '../components/crm/CrmDashboardPanels';
import { QUOTE_STATES, quoteMoney } from '../components/crm/quoteModel';

// Mirrors backend/app/api/ai_conversations_admin.py::STAFF_ROLES exactly —
// the takeover endpoints use the SAME general staff gate for website_assistant
// conversations, not the customer_support_agent-specific support.view branch.
const TAKEOVER_STAFF_ROLES = ['superadmin', 'admin', 'operations', 'crm', 'marketing', 'finance', 'hub_manager', 'support'];
// Mirrors ai_conversation_takeover_service.py::ADMIN_OVERRIDE_ROLES — only
// these roles may transfer/release a conversation they don't currently hold;
// reply_as_staff has no such override (see that service's module docstring).
const TAKEOVER_ADMIN_OVERRIDE_ROLES = ['superadmin', 'admin'];

// Admin Agent 5 completes the lineup with Operations & Shipment — unlike
// the other four, this agent is ALREADY staff-only end to end and ALREADY
// has a real staff-compose UI (ShipmentOpsAssistantPanel.tsx, embedded as a
// tab in ShipmentDetailModal.tsx). This mode does NOT replace or wrap that
// panel; it's a second, independent, read-only view over the same
// underlying conversations, for browsing past Ops Assistant sessions across
// shipments rather than one shipment's own embedded tab. See
// backend/app/api/ai_conversations_admin.py's module docstring for the full
// reasoning on why this stays read-only and what "isolated session context"
// means for an agent that never sets linked_entity_id at all.
// 'staff_tools' is a frontend-only mode value, not part of
// AIConsoleAgentType: it has no browsable conversation list of its own
// (see isStaffToolsMode's own comment below) — it's a single live chat
// spanning eight agent_types, not one more of them. Named "Staff Tools"
// rather than "Ops Assistant" specifically to avoid colliding with the
// EXISTING, unrelated "Ops Assistant" terminology used elsewhere on this
// page for Admin Agent 5 (Operations & Shipment, isOpsMode below).
type ConsoleMode = AIConsoleAgentType | 'staff_tools';

const AGENT_MODES: { value: ConsoleMode; label: string; enabled: boolean }[] = [
  { value: 'website_assistant', label: 'Customer Assistant', enabled: true },
  { value: 'lead_agent', label: 'Lead Qualification', enabled: true },
  { value: 'quotation_agent', label: 'Sales & Quotation', enabled: true },
  { value: 'customer_support_agent', label: 'Customer Support', enabled: true },
  { value: 'operations_agent', label: 'Operations & Shipment', enabled: true },
  { value: 'booking_agent', label: 'Booking', enabled: true },
  // Pricing, Pickup, Payment, Accounts, Vendor Performance, QA & Exceptions,
  // Marketing, and Retention used to be eight separate entries here, each
  // its own standalone compose box with no shared context. They're now one
  // live chat (see handleOpsSend) that classifies each message and
  // dispatches to whichever of the eight actually fits — same pattern as
  // the customer-facing unified-portal widget's own Concierge. Browsing
  // PAST conversations for any of the eight individually (as their own
  // AIConversation rows, which still exist and are untouched) is no longer
  // possible through this dropdown — only through the live chat going
  // forward.
  { value: 'staff_tools', label: 'Staff Tools', enabled: true },
];

// Short, in-chat label for which of the eight Staff Tools agents handled a
// given turn — purely cosmetic, never used for routing (that's the
// backend's OpsConciergeMessageResponse.intent, taken verbatim).
const INTENT_LABELS: Record<string, string> = {
  pricing: 'Pricing',
  pickup: 'Pickup',
  payment: 'Payment',
  accounts: 'Accounts',
  vendor: 'Vendor',
  qa_exception: 'QA & Exceptions',
  marketing: 'Marketing',
  retention: 'Retention',
};

// Mirrors the real 8-status lifecycle (app/schemas/enums.py::TicketStatus /
// app/services/support_service.py::TICKET_TRANSITIONS) — the existing
// /support page's own STATUS_CONFIG only covers 4 of these (it predates the
// full 8-status spec), so it isn't reused verbatim; this is a superset
// using the same color semantics (amber=needs attention, sky=in motion,
// brand=good, rose=urgent, slate=closed) already established there and via
// Tag/TONES elsewhere in this app.
const TICKET_STATUS_META: Record<string, { label: string; tone: keyof typeof TONES }> = {
  open: { label: 'Open', tone: 'amber' },
  assigned: { label: 'Assigned', tone: 'sky' },
  in_progress: { label: 'In Progress', tone: 'sky' },
  waiting_customer: { label: 'Waiting on Customer', tone: 'amber' },
  waiting_vendor: { label: 'Waiting on Vendor', tone: 'amber' },
  escalated: { label: 'Escalated', tone: 'rose' },
  resolved: { label: 'Resolved', tone: 'brand' },
  closed: { label: 'Closed', tone: 'slate' },
};

const TICKET_PRIORITY_META: Record<string, { label: string; tone: keyof typeof TONES }> = {
  low: { label: 'Low', tone: 'slate' },
  normal: { label: 'Normal', tone: 'sky' },
  high: { label: 'High', tone: 'amber' },
  critical: { label: 'Critical', tone: 'rose' },
};

const LEAD_REQUIRED_FIELD_LABELS: Record<string, string> = {
  full_name: 'full name',
  phone: 'phone number',
};

const QUOTE_REQUIRED_FIELD_LABELS: Record<string, string> = {
  customer_name: 'customer name',
  customer_phone: 'phone number',
  destination_country: 'destination country',
  actual_weight: 'weight',
};

const BOOKING_REQUIRED_FIELD_LABELS: Record<string, string> = {
  sender_name: 'sender name',
  sender_phone: 'sender phone',
  sender_address: 'pickup address',
  sender_city: 'pickup city',
  sender_pincode: 'pickup pincode',
  receiver_name: 'receiver name',
  receiver_phone: 'receiver phone',
  receiver_address: 'delivery address',
  receiver_city: 'delivery city',
  receiver_pincode: 'delivery pincode',
  receiver_country: 'destination country',
  actual_weight: 'weight',
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// Staff Tools console compose panel — one live chat spanning the eight
// agents that used to be eight separate compose boxes (Pricing, Pickup,
// Payment, Accounts, Vendor Performance, QA & Exceptions, Marketing,
// Retention), each turn hitting the real POST /api/ai/ops-concierge/message,
// which classifies the message and dispatches to whichever of the eight
// fits — same "classify, then call the real, unchanged endpoint" pattern
// as the customer-facing unified-portal widget's own Concierge. `intent`
// says which of the eight actually handled a given turn — used only to
// pick the right badge/confirm-banner copy and to render Pricing's option
// cards, never to show the staff member a mode switch. `status: 'forbidden'`
// means the classified intent needs a role this staff member doesn't have.
type OpsTurn = {
  role: 'user' | 'assistant';
  content: string;
  intent?:
    | 'pricing' | 'pickup' | 'payment' | 'accounts' | 'vendor' | 'qa_exception' | 'marketing' | 'retention'
    | 'hub' | 'cash' | 'kyc_review' | 'crm' | 'coupon' | 'cms';
  status?: string;
  options?: PricingOption[];
  staffBreakdown?: PricingStaffBreakdownRow[];
  requiresCeoApproval?: boolean;
};

// CEO Daily Brief — admin/superadmin only (mirrors the backend route's own
// gate, app/api/ai.py::get_daily_ceo_brief). Real, tenant-scoped figures
// over the last 24h; fetched once on mount, not auto-refreshed.
function CeoBriefCard({ visible }: { visible: boolean }) {
  const [open, setOpen] = useState(false);
  const [brief, setBrief] = useState<DailyBriefReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || brief || loading) return;
    setLoading(true);
    aiReportingApi
      .getDailyBrief()
      .then((res) => setBrief(res))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load the CEO brief.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const k = brief?.kpis;

  return (
    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-hover)]"
      >
        <div className="flex items-center gap-2">
          <TrendingUp size={16} className="text-[var(--brand-primary)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">CEO Daily Brief</span>
          {k && <span className="text-xs text-[var(--text-secondary)]">— {brief?.date}</span>}
        </div>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="border-t border-[var(--border-default)] px-4 py-3 text-sm">
          {loading && (
            <div className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Loader2 size={14} className="animate-spin" /> Loading real-time KPIs…
            </div>
          )}
          {error && <p className="text-red-600">{error}</p>}
          {k && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Bookings (24h)</p>
                  <p className="font-semibold">{k.total_bookings_24h}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Revenue (24h)</p>
                  <p className="font-semibold">INR {k.revenue_inr_24h.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Deliveries (24h)</p>
                  <p className="font-semibold">{k.total_deliveries_24h}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Clean-delivery rate</p>
                  <p className="font-semibold">{k.on_time_delivery_rate}%</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Open exceptions</p>
                  <p className="font-semibold">{k.sla_breaches_count}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">P1 incidents</p>
                  <p className="font-semibold">{k.active_p1_incidents}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Pickup success</p>
                  <p className="font-semibold">{k.pickup_success_rate}%</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Pending collection</p>
                  <p className="font-semibold">INR {k.pending_inr_24h.toLocaleString()}</p>
                </div>
              </div>
              {k.carrier_breakdown.length > 0 && (
                <div className="mb-3">
                  <p className="text-xs font-semibold text-[var(--text-secondary)] mb-1">Carrier split (24h)</p>
                  <div className="flex flex-wrap gap-2">
                    {k.carrier_breakdown.map((c) => (
                      <span key={c.carrier} className="text-xs rounded-full border border-[var(--border-default)] px-2 py-0.5">
                        {c.carrier}: {c.count} ({c.on_time_pct}% clean)
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[var(--text-secondary)] whitespace-pre-wrap">{brief?.executive_narrative}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function AIAssistantConsolePage() {
  const [agentType, setAgentType] = useState<ConsoleMode>('website_assistant');
  const [conversations, setConversations] = useState<AIConversationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [filter, setFilter] = useState<'all' | 'escalated'>('all');
  const [searchQ, setSearchQ] = useState('');

  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AIConversationDetail | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState('');

  // Lead Qualification's "related CRM information" — fetched separately,
  // through the existing, independently-authorized CRM lead API
  // (crmApi.getLead), never recomputed from collected_fields/agent_state.
  // Its own role check is narrower than this console's STAFF_ROLES (no
  // hub_manager/support) — see crmLeadError's 403 handling below.
  const [crmLead, setCrmLead] = useState<CRMLead | null>(null);
  const [loadingCrmLead, setLoadingCrmLead] = useState(false);
  const [crmLeadError, setCrmLeadError] = useState('');

  // Sales & Quotation's "related CRM information" — same pattern as the CRM
  // lead fetch above: a separate, real, staff-authorized call
  // (crmApi.getQuoteBreakdown, GET /api/crm/quotes/{id}/breakdown), the only
  // existing single-quote-by-id read endpoint. It returns the authoritative,
  // backend-computed price and margin (never recalculated here) — this
  // console has no write path onto it at all, so bullet 9 ("never let the
  // LLM calculate or override prices/margins") holds by construction.
  const [crmQuote, setCrmQuote] = useState<QuotationBreakdown | null>(null);
  const [loadingCrmQuote, setLoadingCrmQuote] = useState(false);
  const [crmQuoteError, setCrmQuoteError] = useState('');

  // Customer Support's linked ticket — unlike Lead Qualification/Sales &
  // Quotation's linked CRM record, this one is a REAL, persisted
  // SupportTicket (not an ephemeral construct), fetched through the
  // existing supportApi.getTicket (GET /api/support/tickets/{id}), which
  // already allows same-tenant support staff, not just the ticket's owner.
  // Its own role check (support_service.SUPPORT_STAFF_ROLES) is yet a THIRD
  // distinct role set in this codebase — includes pickup_executive/manager,
  // excludes finance/marketing — so a marketing/finance staff member who
  // passes this console's STAFF_ROLES can still 403 here, same as the
  // CRM-role gaps in Lead Qualification/Sales & Quotation.
  const [supportTicket, setSupportTicket] = useState<SupportTicket | null>(null);
  const [loadingSupportTicket, setLoadingSupportTicket] = useState(false);
  const [supportTicketError, setSupportTicketError] = useState('');

  // Website Assistant human takeover — every mutation here resolves with the
  // server's fresh AIConversationDetail (re-fetched after the write), and
  // `detail`/`conversations` are only ever updated FROM that resolved value,
  // never optimistically — `aiConversationsAdminApi`'s claim/transfer/
  // release/reply throw (via core.request) on any 403/404/400/409, so a
  // rejected takeover action can never leave this UI showing success.
  const { user: currentStaffUser } = useAuth();
  const [takeoverBusy, setTakeoverBusy] = useState(false);
  const [takeoverError, setTakeoverError] = useState('');
  const [replyText, setReplyText] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<number | ''>('');
  const [staffOptions, setStaffOptions] = useState<UserOut[]>([]);
  const [loadingStaffOptions, setLoadingStaffOptions] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<AIConversationAssignmentEvent[] | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Staff Tools console compose panel — see OpsTurn's own comment.
  const [opsTurns, setOpsTurns] = useState<OpsTurn[]>([]);
  const [opsInput, setOpsInput] = useState('');
  const [opsSending, setOpsSending] = useState(false);
  const [opsError, setOpsError] = useState('');
  const [opsSessionId, setOpsSessionId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    // Staff Tools has no browsable conversation list of its own — it spans
    // eight different agent_types behind one live chat, and
    // ai_conversations_admin.py's list endpoint only ever filters by ONE
    // real AIConsoleAgentType. Skip the fetch entirely rather than querying
    // for a type that was never a real agent_type to begin with.
    if (agentType === 'staff_tools') {
      setLoading(false);
      setError('');
      setAccessDenied(false);
      setConversations([]);
      return;
    }
    setLoading(true);
    setError('');
    setAccessDenied(false);
    try {
      const data = await aiConversationsAdminApi.list({
        agentType,
        escalatedOnly: agentType === 'website_assistant' && filter === 'escalated',
        search: searchQ.trim() || undefined,
      });
      setConversations(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to load conversations.';
      if (message.includes('403') || message.toLowerCase().includes('forbidden')) {
        setAccessDenied(true);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [agentType, filter, searchQ]);

  useEffect(() => {
    const t = setTimeout(loadList, searchQ ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentType, filter, searchQ]);

  // Switching agent mode must never leave the previous mode's active
  // conversation, thread, or CRM lead panel on screen — a stale `detail`
  // here would mean "Lead Qualification" briefly showing a Customer
  // Assistant thread (or vice versa) under the new mode's chrome.
  useEffect(() => {
    setActiveId(null);
    setDetail(null);
    setThreadError('');
    setCrmLead(null);
    setCrmLeadError('');
    setCrmQuote(null);
    setCrmQuoteError('');
    setSupportTicket(null);
    setSupportTicketError('');
    setFilter('all');
    setTakeoverError('');
    setReplyText('');
    setShowTransfer(false);
    setTransferTargetId('');
    setShowHistory(false);
    setHistory(null);
    setOpsTurns([]);
    setOpsInput('');
    setOpsError('');
    setOpsSessionId(null);
  }, [agentType]);

  // "Related CRM information" for Lead Qualification: a separate, real API
  // call per bullet 5 (never folded into the conversation-detail response,
  // never recomputed from collected_fields) — and one that can legitimately
  // 403 for a staff member whose role passes STAFF_ROLES but not the CRM
  // API's own narrower _CRM_ROLES (no hub_manager/support). That is handled
  // as a local, non-blocking error in the lead panel, not the page-wide
  // accessDenied state used for the console itself.
  useEffect(() => {
    if (agentType !== 'lead_agent' || !detail?.linked_entity_id) {
      setCrmLead(null);
      setCrmLeadError('');
      return;
    }
    let cancelled = false;
    setLoadingCrmLead(true);
    setCrmLeadError('');
    crmApi.getLead(detail.linked_entity_id)
      .then((lead) => { if (!cancelled) setCrmLead(lead); })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to load CRM lead details.';
        setCrmLead(null);
        setCrmLeadError(
          message.includes('403') || message.toLowerCase().includes('forbidden')
            ? "Your role doesn't have permission to view CRM lead details (score, stage, status)."
            : message.includes('404')
            ? 'This lead no longer exists in the CRM.'
            : message,
        );
      })
      .finally(() => { if (!cancelled) setLoadingCrmLead(false); });
    return () => { cancelled = true; };
  }, [agentType, detail?.linked_entity_id]);

  useEffect(() => {
    if (agentType !== 'quotation_agent' || !detail?.linked_entity_id) {
      setCrmQuote(null);
      setCrmQuoteError('');
      return;
    }
    let cancelled = false;
    setLoadingCrmQuote(true);
    setCrmQuoteError('');
    crmApi.getQuoteBreakdown(detail.linked_entity_id)
      .then((breakdown) => { if (!cancelled) setCrmQuote(breakdown); })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to load CRM quotation details.';
        setCrmQuote(null);
        setCrmQuoteError(
          message.includes('403') || message.toLowerCase().includes('forbidden')
            ? "Your role doesn't have permission to view CRM quotation pricing/margin details."
            : message.includes('404')
            ? 'This quotation no longer exists in the CRM.'
            : message,
        );
      })
      .finally(() => { if (!cancelled) setLoadingCrmQuote(false); });
    return () => { cancelled = true; };
  }, [agentType, detail?.linked_entity_id]);

  useEffect(() => {
    if (agentType !== 'customer_support_agent' || !detail?.linked_entity_id) {
      setSupportTicket(null);
      setSupportTicketError('');
      return;
    }
    let cancelled = false;
    setLoadingSupportTicket(true);
    setSupportTicketError('');
    supportApi.getTicket(detail.linked_entity_id)
      .then((ticket) => { if (!cancelled) setSupportTicket(ticket); })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to load support ticket details.';
        setSupportTicket(null);
        setSupportTicketError(
          message.includes('403') || message.toLowerCase().includes('forbidden')
            ? "Your role doesn't have permission to view this support ticket."
            : message.includes('404')
            ? 'This ticket no longer exists, or you do not have access to it.'
            : message,
        );
      })
      .finally(() => { if (!cancelled) setLoadingSupportTicket(false); });
    return () => { cancelled = true; };
  }, [agentType, detail?.linked_entity_id]);

  const openConversation = useCallback(async (id: number) => {
    setActiveId(id);
    setLoadingThread(true);
    setThreadError('');
    setDetail(null);
    // A fresh conversation means none of the previous one's takeover UI
    // state (a half-typed reply, an open transfer picker, a stale error)
    // belongs on screen.
    setTakeoverError('');
    setReplyText('');
    setShowTransfer(false);
    setTransferTargetId('');
    setShowHistory(false);
    setHistory(null);
    try {
      // Same agentType the list was loaded with — the backend 404s a
      // conversation id that belongs to a different agent_type, so a stale
      // `detail` from the previous mode can never surface under this one's
      // chrome even if `openConversation` somehow fired during a switch.
      // Cast is safe: openConversation(id) is only ever called from a
      // conversation-list row click, and Staff Tools never renders any
      // (see loadList's own guard) — agentType can never actually be
      // 'staff_tools' here.
      const data = await aiConversationsAdminApi.get(id, agentType as AIConsoleAgentType);
      setDetail(data);
    } catch (err: unknown) {
      setThreadError(err instanceof Error ? err.message : 'Unable to load this conversation.');
    } finally {
      setLoadingThread(false);
    }
  }, [agentType]);

  // Resyncs `detail` to the server's actual current state — used after a
  // rejected takeover action so a concurrent claim/transfer by someone else
  // shows up immediately instead of leaving a stale, now-wrong view on screen.
  const refreshDetail = useCallback(async () => {
    if (!activeId) return;
    try {
      // Cast is safe: activeId can never be set while agentType ===
      // 'staff_tools' (see the guard above and loadList's own comment).
      const data = await aiConversationsAdminApi.get(activeId, agentType as AIConsoleAgentType);
      setDetail(data);
    } catch { /* keep the last-known detail; the user can retry */ }
  }, [activeId, agentType]);

  const syncListRow = useCallback((updated: AIConversationDetail) => {
    setConversations((prev) => prev.map((c) => (
      c.id === updated.id
        ? { ...c, responder_status: updated.responder_status, assigned_to_id: updated.assigned_to_id, assigned_to_name: updated.assigned_to_name }
        : c
    )));
  }, []);

  const handleClaim = useCallback(async () => {
    if (!detail) return;
    setTakeoverBusy(true);
    setTakeoverError('');
    try {
      const updated = await aiConversationsAdminApi.claim(detail.id);
      setDetail(updated);
      syncListRow(updated);
    } catch (err: unknown) {
      setTakeoverError(err instanceof Error ? err.message : 'Unable to claim this conversation.');
      await refreshDetail();
    } finally {
      setTakeoverBusy(false);
    }
  }, [detail, refreshDetail, syncListRow]);

  const handleRelease = useCallback(async (target: 'ai' | 'queue') => {
    if (!detail) return;
    setTakeoverBusy(true);
    setTakeoverError('');
    try {
      const updated = await aiConversationsAdminApi.release(detail.id, { target });
      setDetail(updated);
      syncListRow(updated);
    } catch (err: unknown) {
      setTakeoverError(err instanceof Error ? err.message : 'Unable to release this conversation.');
      await refreshDetail();
    } finally {
      setTakeoverBusy(false);
    }
  }, [detail, refreshDetail, syncListRow]);

  const handleTransfer = useCallback(async () => {
    if (!detail || !transferTargetId) return;
    setTakeoverBusy(true);
    setTakeoverError('');
    try {
      const updated = await aiConversationsAdminApi.transfer(detail.id, { to_user_id: Number(transferTargetId) });
      setDetail(updated);
      syncListRow(updated);
      setShowTransfer(false);
      setTransferTargetId('');
    } catch (err: unknown) {
      setTakeoverError(err instanceof Error ? err.message : 'Unable to transfer this conversation.');
      await refreshDetail();
    } finally {
      setTakeoverBusy(false);
    }
  }, [detail, transferTargetId, refreshDetail, syncListRow]);

  const handleStaffReply = useCallback(async () => {
    if (!detail || !replyText.trim()) return;
    setTakeoverBusy(true);
    setTakeoverError('');
    try {
      const updated = await aiConversationsAdminApi.reply(detail.id, { message: replyText.trim() });
      setDetail(updated);
      syncListRow(updated);
      setReplyText('');
    } catch (err: unknown) {
      setTakeoverError(err instanceof Error ? err.message : 'Unable to send this reply.');
      await refreshDetail();
    } finally {
      setTakeoverBusy(false);
    }
  }, [detail, replyText, refreshDetail, syncListRow]);

  const toggleAssignmentHistory = useCallback(async () => {
    if (!detail) return;
    const next = !showHistory;
    setShowHistory(next);
    if (next && !history) {
      setLoadingHistory(true);
      try {
        const events = await aiConversationsAdminApi.getAssignmentHistory(detail.id);
        setHistory(events);
      } catch (err: unknown) {
        setTakeoverError(err instanceof Error ? err.message : 'Unable to load assignment history.');
      } finally {
        setLoadingHistory(false);
      }
    }
  }, [detail, showHistory, history]);

  // Single handler for all eight Staff Tools agents — POST
  // /api/ai/ops-concierge/message classifies the message itself; this
  // layer only renders whatever `intent`/`status` comes back. No
  // loadList() call here, unlike the old per-agent handlers: Staff Tools
  // has no conversation list of its own (see loadList's own guard above).
  const handleOpsSend = useCallback(async (overrideText?: string) => {
    const message = (overrideText ?? opsInput).trim();
    if (!message || opsSending) return;
    setOpsError('');
    setOpsInput('');
    setOpsTurns((prev) => [...prev, { role: 'user', content: message }]);
    setOpsSending(true);
    try {
      const res = await aiOpsConciergeApi.message({ message, session_id: opsSessionId });
      setOpsSessionId(res.session_id);
      setOpsTurns((prev) => [...prev, {
        role: 'assistant',
        content: res.reply,
        intent: res.intent,
        status: res.status,
        options: res.options,
        staffBreakdown: res.staff_breakdown,
        requiresCeoApproval: res.requires_ceo_approval,
      }]);
    } catch (err: unknown) {
      setOpsError(err instanceof Error ? err.message : 'Unable to reach the Ops Concierge.');
    } finally {
      setOpsSending(false);
    }
  }, [opsInput, opsSending, opsSessionId]);

  // Lazily loads the staff-transfer picker's options only once it's opened —
  // adminApi.getUsers is the existing, already-established pattern this app
  // uses for staff-assignment dropdowns elsewhere (e.g. CRM task assignment
  // in TaskDialogs.tsx), filtered client-side the same way; there is no
  // dedicated tenant-wide "staff directory" endpoint to call instead.
  useEffect(() => {
    if (!showTransfer || staffOptions.length > 0) return;
    let cancelled = false;
    setLoadingStaffOptions(true);
    adminApi.getUsers(0, 200)
      .then((users) => {
        if (cancelled) return;
        setStaffOptions(users.filter((u) => u.is_active && TAKEOVER_STAFF_ROLES.includes(u.role)));
      })
      .catch(() => { if (!cancelled) setStaffOptions([]); })
      .finally(() => { if (!cancelled) setLoadingStaffOptions(false); });
    return () => { cancelled = true; };
  }, [showTransfer, staffOptions.length]);

  const isLeadMode = agentType === 'lead_agent';
  const isQuoteMode = agentType === 'quotation_agent';
  const isSupportMode = agentType === 'customer_support_agent';
  // Deliberately NOT part of hasLinkedRecordConcept: operations_agent never
  // sets linked_entity_id at all (see backend module docstring) — there is
  // no "recorded vs awaiting info" concept to honestly show for it.
  const isOpsMode = agentType === 'operations_agent';
  // Unlike pricing_agent, a confirmed booking_agent conversation DOES
  // produce a real linked record (a Shipment) — it belongs in this set.
  const isBookingMode = agentType === 'booking_agent';
  // Staff Tools has no linked-record concept and no browsable conversation
  // list (see loadList's own guard) — it's a live chat only, like the
  // customer-facing unified-portal widget's own Concierge.
  const isStaffToolsMode = agentType === 'staff_tools';
  const hasLinkedRecordConcept = isLeadMode || isQuoteMode || isSupportMode || isBookingMode;
  const isWebsiteAssistantMode = agentType === 'website_assistant';
  const isMyConversation = !!detail && !!currentStaffUser && detail.assigned_to_id === currentStaffUser.id;
  const isTakeoverAdminOverride = !!currentStaffUser && TAKEOVER_ADMIN_OVERRIDE_ROLES.includes(currentStaffUser.role);

  // Distinct staff members who've used the Ops Assistant across the loaded
  // conversations — a real, derivable-from-the-list-response metric (unlike
  // "escalated"/"recorded", which don't apply here), not a guess.
  const distinctStaffCount = useMemo(
    () => new Set(conversations.map((c) => c.user_id).filter((id): id is number => id != null)).size,
    [conversations],
  );

  const escalatedCount = useMemo(() => conversations.filter(c => c.is_escalated).length, [conversations]);
  const recordedCount = useMemo(() => conversations.filter(c => c.linked_entity_id != null).length, [conversations]);

  if (accessDenied) {
    return (
      <div className="crm-smooth max-w-2xl mx-auto mt-16 flex flex-col items-center text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <Lock size={26} className="text-rose-600" />
        </div>
        <h2 className="text-base font-bold text-[var(--text-primary)]">Access restricted</h2>
        <p className="text-sm text-[var(--text-muted)] max-w-sm">
          Your role doesn&apos;t have permission to view Customer Assistant conversations.
        </p>
      </div>
    );
  }

  return (
    <div className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 animate-in fade-in duration-200">
      <CeoBriefCard visible={currentStaffUser?.role === 'admin' || currentStaffUser?.role === 'superadmin'} />
      <PageIntro
        icon={Bot}
        title="AI Conversation Console"
        description={
          isLeadMode
            ? 'Read-only view of Lead Qualification conversations — collected details, missing fields, and the real CRM lead they produced.'
            : isQuoteMode
            ? 'Read-only view of Sales & Quotation conversations — collected shipment details and the real CRM quotation (status, authoritative pricing) they produced.'
            : isSupportMode
            ? 'Read-only view of Customer Support conversations — history and the real support ticket (status, priority, assignment, escalation) they produced.'
            : isOpsMode
            ? 'Read-only view of Ops Assistant conversations across shipments — the embedded assistant in each shipment’s own detail modal stays the place to actually ask it something.'
            : isBookingMode
            ? 'Read-only view of Booking Agent conversations — collected shipment details, the priced summary the customer confirmed, and the real booked shipment it produced.'
            : isStaffToolsMode
            ? 'Ask below — Pricing, Pickup, Payment, Accounts, Vendor Performance, QA & Exceptions, Marketing, Retention, Hub status, Cash reconciliation, KYC review, CRM pipeline, Coupons, and Content drafting all live in this one chat now. Each message is classified and routed to the real agent that fits; mutating actions (reschedule, assign, escalate, resolve, draft a campaign, create a coupon) still need your explicit confirmation.'
            : 'Website Customer Assistant conversations — history, escalations, customer context, and real human takeover (claim, transfer, return to AI or queue).'
        }
        stat={`${conversations.length} Conversations`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ai-assistant"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Bot size={13} className="text-[var(--brand-primary)]" />
              <span>Command Center</span>
            </Link>
            <select
              value={agentType}
              onChange={(e) => {
                const mode = AGENT_MODES.find((m) => m.value === e.target.value);
                if (mode?.enabled) setAgentType(e.target.value as ConsoleMode);
              }}
              className="h-9 px-3 rounded-lg text-xs font-semibold border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 cursor-pointer"
            >
              {AGENT_MODES.map((m) => (
                <option key={m.value} value={m.value} disabled={!m.enabled}>
                  {m.label}{!m.enabled ? ' (coming soon)' : ''}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)] cursor-pointer"
              onClick={loadList}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-[var(--brand-primary)]' : ''} />
              <span>Refresh</span>
            </Button>
          </div>
        }
      />

      {error && (
        <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="text-xs underline hover:no-underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 lg:grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total</span>
                <IconChip icon={Bot} tone="brand" />
              </span>
              <span className="mt-2 text-xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">{conversations.length}</span>
              <span className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">Conversations loaded</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  {isQuoteMode ? 'Quoted' : isSupportMode ? 'Ticketed' : isOpsMode ? 'Staff' : hasLinkedRecordConcept ? 'Recorded' : 'Escalated'}
                </span>
                <IconChip
                  icon={isQuoteMode ? Receipt : isSupportMode ? LifeBuoy : isOpsMode ? UserIcon : hasLinkedRecordConcept ? UserCheck : AlertTriangle}
                  tone={isOpsMode ? 'indigo' : hasLinkedRecordConcept ? 'brand' : 'rose'}
                />
              </span>
              <span className="mt-2 text-xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                {isOpsMode ? distinctStaffCount : hasLinkedRecordConcept ? recordedCount : escalatedCount}
              </span>
              <span className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">
                {isQuoteMode
                  ? 'Produced a real CRM quotation'
                  : isLeadMode
                  ? 'Produced a real CRM lead'
                  : isSupportMode
                  ? 'Produced a real support ticket'
                  : isBookingMode
                  ? 'Produced a real booked shipment'
                  : isOpsMode
                  ? 'Distinct staff who used the assistant'
                  : 'Handed off to a human ticket'}
              </span>
            </div>
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 overflow-hidden grid grid-cols-1 lg:grid-cols-[380px_1fr] min-h-[640px] h-[calc(100vh-270px)]">

        {/* LEFT: conversation list.
            min-h-0 is load-bearing here, not decorative: a grid/flex item's
            default min-height is "auto" (= its content's natural height),
            which silently overrides h-full and makes the flex-1 scroll
            child below grow to fit its content instead of being clipped to
            the available height — so the pane never actually scrolls, the
            whole page does instead. min-h-0 removes that implicit floor. */}
        <div className="border-r border-[var(--border-soft)] flex flex-col h-full min-h-0 bg-[var(--bg-card)]">
          <div className="p-3.5 border-b border-[var(--border-soft)] space-y-3 bg-[var(--bg-surface)]/30">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Search by session, customer, or ticket..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
              />
            </div>
            {/* The escalation concept is Website Assistant-specific — only
                that agent ever sets escalation_ticket_id (see
                app/ai/agents/website_assistant.py's escalation path). None
                of the other agent types populate it, so an "Escalated"
                filter here would just always return empty — hidden rather
                than shown-but-useless. */}
            {agentType === 'website_assistant' && (
              <div className="flex gap-1">
                {(['all', 'escalated'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                      filter === f
                        ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    {f === 'all' ? 'All' : 'Escalated'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-soft)]">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <Loader2 size={22} className="animate-spin text-[var(--brand-primary)]" />
              </div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-56 text-center px-4 text-[var(--text-muted)]">
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center mb-2">
                  <MessageSquare size={20} className="text-[var(--text-muted)]" />
                </div>
                <p className="text-xs font-bold text-[var(--text-primary)]">No conversations found</p>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {isLeadMode
                    ? 'No Lead Qualification conversations match this filter.'
                    : isQuoteMode
                    ? 'No Sales & Quotation conversations match this filter.'
                    : isSupportMode
                    ? 'No Customer Support conversations match this filter.'
                    : isOpsMode
                    ? 'No Ops Assistant conversations found yet.'
                    : isBookingMode
                    ? 'No Booking Agent conversations match this filter.'
                    : isStaffToolsMode
                    ? "Staff Tools doesn't keep a separate conversation list — use the live chat on the right."
                    : 'No assistant conversations match this filter.'}
                </p>
              </div>
            ) : (
              conversations.map((c) => {
                const isSelected = c.id === activeId;
                const name = c.customer_name || c.customer_email || `Anonymous visitor (${c.session_id.slice(0, 8)})`;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer flex items-start gap-3 ${
                      isSelected
                        ? 'bg-[var(--brand-light)]/40 dark:bg-emerald-950/20 border-l-3 border-[var(--brand-primary)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      isSelected ? 'bg-[var(--brand-primary)] text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]'
                    }`}>
                      {c.customer_name || c.customer_email ? initials(name) : <UserIcon size={14} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">{name}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {c.message_count} message{c.message_count === 1 ? '' : 's'} · session {c.session_id.slice(0, 10)}…
                      </div>
                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-[var(--border-soft)]/50">
                        {isOpsMode ? (
                          // No linked-record or escalation concept applies to
                          // this agent (see module docstring) — showing
                          // nothing here is more honest than a badge implying
                          // a status this conversation doesn't actually have.
                          <span />
                        ) : hasLinkedRecordConcept ? (
                          // Derived honestly from real, current state — never a
                          // reconstructed history. linked_entity_id set means a
                          // real CRM lead/quotation exists now; its absence plus
                          // missing_fields means the agent is still waiting on
                          // the visitor. See the completion report for why
                          // "invalid"/"unavailable" (ephemeral per-turn states,
                          // never persisted) can't be shown for past turns.
                          c.linked_entity_id != null ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40">
                              <UserCheck size={10} /> {isQuoteMode ? 'Quote created' : isSupportMode ? 'Ticket filed' : isBookingMode ? 'Shipment booked' : 'Lead recorded'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40">
                              <AlertCircle size={10} /> {isSupportMode ? 'No ticket' : 'Awaiting info'}
                            </span>
                          )
                        ) : c.is_escalated ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/40">
                            <AlertTriangle size={10} /> Escalated
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40">
                            <Bot size={10} /> AI handled
                          </span>
                        )}
                        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">{formatTime(c.last_message_at)}</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: thread + escalation detail */}
        {/* RIGHT: thread + escalation detail. min-h-0 — see the identical
            note on the left pane above; without it this pane's long message
            thread grows the whole page instead of scrolling independently. */}
        <div className="flex flex-col h-full min-h-0 bg-[var(--bg-surface)]/20">
          {!activeId && isStaffToolsMode ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] shrink-0">
                <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Bot size={14} className="text-[var(--brand-primary)]" /> Staff Tools
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  One chat for Pricing, Pickup, Payment, Accounts, Vendor Performance, QA &amp; Exceptions, Marketing, and Retention — each message is classified and routed to the real agent that fits.
                </p>
              </div>

              {opsError && (
                <div className="mx-5 mt-3 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-[11px] font-semibold shrink-0">
                  <span>{opsError}</span>
                  <button type="button" onClick={() => setOpsError('')} className="underline hover:no-underline cursor-pointer shrink-0">Dismiss</button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {opsTurns.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    e.g. &ldquo;2kg parcel to United States&rdquo;, &ldquo;reschedule BK-2026-00123 to tomorrow 2pm&rdquo;, &ldquo;billing summary for customer X&rdquo;, or &ldquo;performance scorecard for DHL&rdquo;
                  </p>
                ) : (
                  opsTurns.map((t, i) => (
                    <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-lg px-3 py-2 text-xs ${
                        t.role === 'user'
                          ? 'bg-[var(--brand-primary)] text-white'
                          : t.status === 'invalid_input' || t.status === 'unavailable' || t.status === 'forbidden'
                          ? 'border border-amber-300 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                          : t.status === 'action_taken'
                          ? 'border border-emerald-300 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                          : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
                      }`}>
                        {t.role === 'assistant' && (
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--brand-primary)]">
                            <Bot size={11} /> AI
                            {t.intent && (
                              <span className="ml-1 normal-case font-semibold text-[var(--text-muted)]">
                                · {INTENT_LABELS[t.intent]}
                              </span>
                            )}
                          </div>
                        )}
                        {t.status === 'forbidden' && (
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            <Lock size={11} /> Access restricted
                          </div>
                        )}
                        {t.status === 'action_taken' && (
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            <UserCheck size={11} /> Action completed
                          </div>
                        )}
                        <div className="whitespace-pre-wrap">{t.content}</div>
                        {t.intent === 'pricing' && t.options && t.options.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            {t.options.map((opt, oi) => (
                              <div key={oi} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[var(--text-primary)]">{opt.courier_name} · {opt.service_name}</p>
                                  {opt.estimated_days != null && (
                                    <p className="text-[var(--text-muted)]">{opt.estimated_days}</p>
                                  )}
                                </div>
                                <p className="shrink-0 font-bold text-[var(--brand-primary)]">{opt.currency} {opt.total.toFixed(2)}</p>
                              </div>
                            ))}
                          </div>
                        )}
                        {/* Authoritative margin/approval view — populated by the
                            backend ONLY for an authenticated staff caller whose
                            role is in ai_pricing_service.py's own (narrower)
                            STAFF_ROLES — never recomputed here. */}
                        {t.intent === 'pricing' && t.staffBreakdown && t.staffBreakdown.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-[var(--border-soft)]/70 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">Staff breakdown</span>
                              {t.requiresCeoApproval && (
                                <Tag tone={TONES.rose}>Needs CEO approval</Tag>
                              )}
                            </div>
                            {t.staffBreakdown.map((row, ri) => (
                              <div key={ri} className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2 text-[11px] grid grid-cols-2 gap-x-3 gap-y-0.5">
                                {Object.entries(row).map(([k, v]) => (
                                  <div key={k} className="flex items-baseline gap-1 min-w-0">
                                    <span className="text-[var(--text-muted)] capitalize shrink-0">{k.replace(/_/g, ' ')}:</span>
                                    <span className="text-[var(--text-primary)] font-medium truncate">{String(v)}</span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                        {/* Confirm/Cancel — covers Pickup (reschedule/assign),
                            Payment (create_payment_order), QA/Exception
                            (assign/escalate/resolve), and Marketing
                            (draft_campaign). */}
                        {t.status === 'needs_confirmation' && i === opsTurns.length - 1 && (
                          <div className="mt-2.5 rounded-lg border border-amber-300 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-700/50 p-2.5 space-y-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                              <ShieldAlert size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                              <span>Explicit Staff Approval Required — Review Before Executing</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                disabled={opsSending}
                                className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                onClick={() => handleOpsSend('Yes, confirm.')}
                              >
                                <ThumbsUp size={12} /> Confirm &amp; Execute
                              </Button>
                              <Button
                                type="button"
                                disabled={opsSending}
                                variant="outline"
                                className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                onClick={() => handleOpsSend('No, cancel.')}
                              >
                                <ThumbsDown size={12} /> Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
                {opsSending && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-muted)]">
                      <Loader2 size={13} className="animate-spin" /> Working…
                    </div>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => { e.preventDefault(); handleOpsSend(); }}
                className="flex items-center gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-card)] p-3 shrink-0"
              >
                <input
                  type="text"
                  value={opsInput}
                  onChange={(e) => setOpsInput(e.target.value)}
                  placeholder="Ask about pricing, pickups, payments, accounts, vendors, exceptions, marketing, or retention…"
                  maxLength={2000}
                  disabled={opsSending}
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg text-xs border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                />
                <Button
                  type="submit"
                  className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
                  disabled={opsSending || !opsInput.trim()}
                >
                  <Send size={13} /> Send
                </Button>
              </form>
            </div>
          ) : !activeId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[var(--text-muted)]">
              <div className="w-16 h-16 rounded-2xl bg-[var(--bg-surface)] flex items-center justify-center mb-3">
                <MessageSquare size={28} className="text-[var(--text-muted)]" />
              </div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Select a conversation</h3>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                Choose a conversation from the list to review its full history and customer context.
              </p>
            </div>
          ) : loadingThread ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 size={22} className="animate-spin text-[var(--brand-primary)]" />
            </div>
          ) : threadError ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <AlertCircle size={24} className="text-rose-500 mb-2" />
              <p className="text-xs font-semibold text-[var(--text-primary)]">{threadError}</p>
            </div>
          ) : detail ? (
            <>
              <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] border border-[var(--brand-primary)]/20 flex items-center justify-center font-bold text-xs shrink-0">
                    {detail.customer_name ? initials(detail.customer_name) : <UserIcon size={16} />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {detail.customer_name || detail.customer_email || 'Anonymous visitor'}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {detail.customer_email || `Session ${detail.session_id}`}
                    </p>
                  </div>
                </div>
                {detail.is_escalated && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider border bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/40">
                    <AlertTriangle size={12} /> Escalated{detail.escalation_ticket_id ? ` · ${detail.escalation_ticket_id}` : ''}
                  </span>
                )}
                {hasLinkedRecordConcept && (
                  detail.linked_entity_id != null ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40">
                      <UserCheck size={12} /> {isQuoteMode ? 'Quote created' : isSupportMode ? 'Ticket filed' : isBookingMode ? 'Shipment booked' : 'Lead recorded'} · #{detail.linked_entity_id}
                    </span>
                  ) : isSupportMode ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider border bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10">
                      No ticket filed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40">
                      <AlertCircle size={12} /> Awaiting information
                    </span>
                  )
                )}
              </div>

              {detail.is_escalated && (
                <div className="px-5 py-3 border-b border-[var(--border-soft)] bg-rose-50/60 dark:bg-rose-950/10">
                  {detail.escalation_detail ? (
                    <div className="text-xs text-[var(--text-secondary)] space-y-0.5">
                      <p><span className="font-semibold">Severity:</span> {String(detail.escalation_detail.severity ?? '—')}</p>
                      <p><span className="font-semibold">Category:</span> {String(detail.escalation_detail.category ?? '—')}</p>
                      <p><span className="font-semibold">Reason:</span> {String(detail.escalation_detail.issue_summary ?? '—')}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)] italic">
                      Escalation detail unavailable (the server may have restarted since this ticket was raised).
                    </p>
                  )}
                </div>
              )}

              {isWebsiteAssistantMode && (
                <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] space-y-2.5 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-subtle)]">Responder</span>
                      {detail.responder_status === 'human' ? (
                        <Tag tone={TONES.brand}>
                          <UserCheck size={11} className="inline -mt-0.5 mr-1" />
                          {isMyConversation ? 'You' : detail.assigned_to_name || `Staff #${detail.assigned_to_id}`}
                        </Tag>
                      ) : detail.responder_status === 'pending_human' ? (
                        <Tag tone={TONES.amber}>
                          <AlertTriangle size={11} className="inline -mt-0.5 mr-1" /> Queued for a human
                        </Tag>
                      ) : (
                        <Tag tone={TONES.slate}>
                          <Bot size={11} className="inline -mt-0.5 mr-1" /> AI handling
                        </Tag>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={toggleAssignmentHistory}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--brand-primary)] cursor-pointer"
                    >
                      <History size={12} /> {showHistory ? 'Hide history' : 'History'}
                    </button>
                  </div>

                  {takeoverError && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-[11px] font-semibold">
                      <span>{takeoverError}</span>
                      <button type="button" onClick={() => setTakeoverError('')} className="underline hover:no-underline cursor-pointer shrink-0">Dismiss</button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(detail.responder_status === 'ai' || detail.responder_status === 'pending_human') && (
                      <Button
                        variant="outline"
                        className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                        onClick={handleClaim}
                        disabled={takeoverBusy}
                      >
                        <UserPlus size={12} /> Claim conversation
                      </Button>
                    )}
                    {detail.responder_status === 'human' && isMyConversation && (
                      <>
                        <Button
                          variant="outline"
                          className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                          onClick={() => handleRelease('ai')}
                          disabled={takeoverBusy}
                        >
                          <RotateCcw size={12} /> Return to AI
                        </Button>
                        <Button
                          variant="outline"
                          className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                          onClick={() => handleRelease('queue')}
                          disabled={takeoverBusy}
                        >
                          <RotateCcw size={12} /> Return to queue
                        </Button>
                        <Button
                          variant="outline"
                          className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                          onClick={() => setShowTransfer((v) => !v)}
                          disabled={takeoverBusy}
                        >
                          <ArrowLeftRight size={12} /> Transfer…
                        </Button>
                      </>
                    )}
                    {detail.responder_status === 'human' && !isMyConversation && isTakeoverAdminOverride && (
                      <>
                        <Button
                          variant="outline"
                          className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                          onClick={() => handleRelease('queue')}
                          disabled={takeoverBusy}
                        >
                          <RotateCcw size={12} /> Force release to queue
                        </Button>
                        <Button
                          variant="outline"
                          className="btn-compact h-7 px-2.5 gap-1 text-[11px] font-semibold cursor-pointer"
                          onClick={() => setShowTransfer((v) => !v)}
                          disabled={takeoverBusy}
                        >
                          <ArrowLeftRight size={12} /> Reassign…
                        </Button>
                      </>
                    )}
                  </div>

                  {showTransfer && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <select
                        value={transferTargetId}
                        onChange={(e) => setTransferTargetId(e.target.value ? Number(e.target.value) : '')}
                        className="h-7 px-2 rounded-lg text-[11px] font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 cursor-pointer flex-1 min-w-0"
                      >
                        <option value="">
                          {loadingStaffOptions ? 'Loading staff…' : 'Select staff member…'}
                        </option>
                        {staffOptions
                          .filter((u) => u.id !== detail.assigned_to_id)
                          .map((u) => (
                            <option key={u.id} value={u.id}>{u.full_name || u.email} · {u.role}</option>
                          ))}
                      </select>
                      <Button
                        className="btn-compact h-7 px-2.5 text-[11px] font-semibold cursor-pointer"
                        onClick={handleTransfer}
                        disabled={!transferTargetId || takeoverBusy}
                      >
                        Transfer
                      </Button>
                    </div>
                  )}

                  {showHistory && (
                    loadingHistory ? (
                      <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <Loader2 size={12} className="animate-spin" /> Loading assignment history…
                      </div>
                    ) : history && history.length > 0 ? (
                      <ul className="space-y-1 pt-1 border-t border-[var(--border-soft)]/70">
                        {history.map((e) => (
                          <li key={e.id} className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between gap-2">
                            <span className="capitalize">
                              {e.event_type.replace(/_/g, ' ')}
                              {e.actor_name ? ` · ${e.actor_name}` : e.event_type === 'auto_reclaimed_stale' ? ' · system' : ''}
                            </span>
                            <span className="text-[var(--text-muted)] tabular-nums shrink-0">{formatTime(e.created_at)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-[var(--text-muted)] italic pt-1 border-t border-[var(--border-soft)]/70">No assignment activity yet.</p>
                    )
                  )}
                </div>
              )}

              {hasLinkedRecordConcept && (
                <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] space-y-3 shrink-0">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-subtle)]">Collected details</h4>
                    {detail.missing_fields.length > 0 && (
                      <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Still missing: {detail.missing_fields
                          .map((f) => (isQuoteMode ? QUOTE_REQUIRED_FIELD_LABELS[f] : isBookingMode ? BOOKING_REQUIRED_FIELD_LABELS[f] : LEAD_REQUIRED_FIELD_LABELS[f]) ?? f)
                          .join(', ')}
                      </span>
                    )}
                  </div>
                  {detail.collected_fields && Object.keys(detail.collected_fields).length > 0 ? (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      {Object.entries(detail.collected_fields).map(([key, value]) => (
                        <div key={key} className="flex items-baseline gap-1.5 min-w-0">
                          <span className="text-[var(--text-muted)] capitalize shrink-0">{key.replace(/_/g, ' ')}:</span>
                          <span className="text-[var(--text-primary)] font-medium truncate">{String(value)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)] italic">No details collected from this visitor yet.</p>
                  )}

                  <div className="pt-2 border-t border-[var(--border-soft)]/70">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-subtle)] mb-1.5">
                      {isQuoteMode ? 'CRM quotation' : isSupportMode ? 'Support ticket' : isBookingMode ? 'Shipment' : 'CRM lead'}
                    </h4>
                    {detail.linked_entity_id == null ? (
                      <p className="text-xs text-[var(--text-muted)] italic">
                        {isQuoteMode
                          ? 'No CRM quotation recorded yet — still awaiting required information from the visitor.'
                          : isSupportMode
                          ? 'No support ticket was filed for this conversation — it may have been a tracking or payment-status lookup that never needed one.'
                          : isBookingMode
                          ? 'No shipment booked yet — still awaiting required information or the customer’s confirmation.'
                          : 'No CRM lead recorded yet — still awaiting required information from the visitor.'}
                      </p>
                    ) : isBookingMode ? (
                      <div className="flex items-center gap-2">
                        <Tag tone={TONES.brand}>Shipment #{detail.linked_entity_id}</Tag>
                        <a
                          href="/shipments"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline"
                        >
                          Open in Shipments <ExternalLink size={11} />
                        </a>
                      </div>
                    ) : isSupportMode ? (
                      loadingSupportTicket ? (
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <Loader2 size={13} className="animate-spin" /> Loading ticket details…
                        </div>
                      ) : supportTicketError ? (
                        <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                          <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                          <span>{supportTicketError}</span>
                        </div>
                      ) : supportTicket ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Tag tone={TONES.slate}>{supportTicket.ticket_number}</Tag>
                            <Tag tone={TONES[(TICKET_STATUS_META[supportTicket.status]?.tone) ?? 'slate']}>
                              {TICKET_STATUS_META[supportTicket.status]?.label ?? supportTicket.status}
                            </Tag>
                            <Tag tone={TONES[(TICKET_PRIORITY_META[supportTicket.priority]?.tone) ?? 'slate']}>
                              {TICKET_PRIORITY_META[supportTicket.priority]?.label ?? supportTicket.priority} priority
                            </Tag>
                            {supportTicket.is_sla_breached && (
                              <Tag tone={TONES.rose}>SLA breached</Tag>
                            )}
                            <a
                              href="/support"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline ml-auto"
                            >
                              Open in Support Helpdesk <ExternalLink size={11} />
                            </a>
                          </div>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Category:</span><span className="font-medium text-[var(--text-primary)] capitalize">{supportTicket.category}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Assigned to:</span><span className="font-medium text-[var(--text-primary)]">{supportTicket.assigned_to_id ? `Staff #${supportTicket.assigned_to_id}` : 'Unassigned'}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Subject:</span><span className="font-medium text-[var(--text-primary)] truncate">{supportTicket.subject}</span></div>
                          </div>
                        </div>
                      ) : null
                    ) : isQuoteMode ? (
                      loadingCrmQuote ? (
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <Loader2 size={13} className="animate-spin" /> Loading quotation details…
                        </div>
                      ) : crmQuoteError ? (
                        <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                          <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                          <span>{crmQuoteError}</span>
                        </div>
                      ) : crmQuote ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {(() => {
                              const meta = QUOTE_STATES.find((s) => s.key === crmQuote.status.toLowerCase())
                                ?? { label: crmQuote.status, tone: 'slate' as const };
                              return <Tag tone={TONES[meta.tone]}>{meta.label}</Tag>;
                            })()}
                            <Tag tone={TONES.slate}>{crmQuote.quote_number}</Tag>
                            <Tag tone={crmQuote.requires_ceo_approval ? TONES.rose : TONES.brand}>
                              {crmQuote.margin_floor_status === 'MANAGER_APPROVAL_REQUIRED' || crmQuote.requires_ceo_approval
                                ? 'Needs approval'
                                : 'Margin OK'}
                            </Tag>
                            <a
                              href="/crm/quotes"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline ml-auto"
                            >
                              Open in CRM <ExternalLink size={11} />
                            </a>
                          </div>
                          {/* Authoritative pricing breakdown straight from
                              GET /crm/quotes/{id}/breakdown — never recomputed
                              here; this console has no write path onto any of
                              these numbers. */}
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Courier:</span><span className="font-medium text-[var(--text-primary)]">{crmQuote.courier_name} · {crmQuote.service_name}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Est. days:</span><span className="font-medium text-[var(--text-primary)]">{crmQuote.estimated_days}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Vendor cost:</span><span className="font-medium text-[var(--text-primary)]">{quoteMoney(crmQuote.total_vendor_cost, crmQuote.currency)}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Margin:</span><span className="font-medium text-[var(--text-primary)]">{quoteMoney(crmQuote.gross_margin_amount, crmQuote.currency)} ({crmQuote.gross_margin_percentage.toFixed(1)}%)</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Discount:</span><span className="font-medium text-[var(--text-primary)]">{quoteMoney(crmQuote.discount_amount, crmQuote.currency)}</span></div>
                            <div className="flex items-baseline gap-1.5"><span className="text-[var(--text-muted)]">Final price:</span><span className="font-bold text-[var(--text-primary)]">{quoteMoney(crmQuote.final_customer_price, crmQuote.currency)}</span></div>
                          </div>
                        </div>
                      ) : null
                    ) : loadingCrmLead ? (
                      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <Loader2 size={13} className="animate-spin" /> Loading lead details…
                      </div>
                    ) : crmLeadError ? (
                      <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                        <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                        <span>{crmLeadError}</span>
                      </div>
                    ) : crmLead ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Tag tone={stageTone(crmLead.pipeline_stage)}>{crmLead.pipeline_stage}</Tag>
                        <Tag tone={TONES[
                          crmLead.score_category === 'Hot' ? 'red'
                            : crmLead.score_category === 'Warm' ? 'amber'
                            : 'sky'
                        ]}>
                          {crmLead.lead_score} pts · {crmLead.score_category}
                        </Tag>
                        <Tag tone={TONES.slate}>{crmLead.status}</Tag>
                        <a
                          href="/crm/leads"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline ml-auto"
                        >
                          Open in CRM <ExternalLink size={11} />
                        </a>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {isOpsMode && (
                <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] space-y-2 shrink-0">
                  <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-subtle)]">Shipment referenced</h4>
                  {/* operations_agent never links a real shipment row (no
                      linked_entity_id — see module docstring); this is only
                      ever the free-text reference the staff member typed or
                      had pre-filled from the embedded panel. Never fetched
                      or re-resolved here — bullet 7 ("do not duplicate
                      operational logic in the frontend") and bullet 8
                      ("do not invent missing APIs") both argue against
                      building a new reference→shipment lookup just for this
                      read-only view; staff already have the real Shipments
                      page and the embedded Ops Assistant tab for that. */}
                  {typeof detail.collected_fields?.last_reference === 'string' && detail.collected_fields.last_reference ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag tone={TONES.slate}>{detail.collected_fields.last_reference}</Tag>
                      <a
                        href="/shipments"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline ml-auto"
                      >
                        Find in Shipments <ExternalLink size={11} />
                      </a>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)] italic">
                      No shipment reference was mentioned in this conversation.
                    </p>
                  )}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {detail.messages.map((m, i) => (
                  <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] rounded-lg px-3 py-2 text-xs ${
                      m.role === 'user'
                        ? 'bg-[var(--brand-primary)] text-white'
                        : m.role === 'staff'
                        ? 'bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 text-[var(--text-primary)]'
                        : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
                    }`}>
                      {m.role === 'assistant' && (
                        <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--brand-primary)]">
                          <Bot size={11} /> AI
                        </div>
                      )}
                      {m.role === 'staff' && (
                        <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          <UserIcon size={11} /> {m.author_name || 'Staff'}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      <div className={`text-[10px] mt-1 ${m.role === 'user' ? 'text-white/70' : 'text-[var(--text-muted)]'}`}>
                        {formatTime(m.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {isWebsiteAssistantMode && isMyConversation && (
                <form
                  onSubmit={(e) => { e.preventDefault(); handleStaffReply(); }}
                  className="flex items-center gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-card)] p-3 shrink-0"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply to this customer as yourself…"
                    maxLength={2000}
                    disabled={takeoverBusy}
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg text-xs border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                  />
                  <Button
                    type="submit"
                    className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
                    disabled={takeoverBusy || !replyText.trim()}
                  >
                    <Send size={13} /> Send
                  </Button>
                </form>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
