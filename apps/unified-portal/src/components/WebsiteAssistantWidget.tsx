'use client';

/**
 * UniEx Assistant — floating chat widget, single unified conversation.
 *
 * Reachable by anonymous visitors and logged-in customers alike — it goes
 * through @uniex/api-client's `request()`, which already attaches the bearer
 * token when one exists and the tenant-slug header on every call, same as
 * every other API call in this app. No separate auth wiring needed here.
 *
 * This used to be seven separate tabs (General Chat / Business Quote / Get a
 * Quote / Instant Price / Support / Payment / Book Shipment), each its own
 * agent with its own session and history, switched by hand. It now talks to
 * a single endpoint — POST /api/ai/concierge/message — which classifies
 * each message and dispatches to whichever of those seven agents fits,
 * behind one conversation the customer never has to manage themselves. See
 * backend/app/services/ai_concierge_service.py and
 * backend/app/ai/orchestrator/ for the server side of that; every agent it
 * dispatches to is the exact same, unchanged one its own dedicated tab used
 * to call directly. `res.intent` on each reply says which agent actually
 * handled that turn — used below only to pick the right badge/confirm-banner
 * copy and to render Pricing's option cards, never to show the customer a
 * mode switch.
 *
 * Human takeover: once a staff member claims this conversation in the admin
 * console (or it's queued for one via escalation) — only possible while the
 * concierge is routing to the General Chat agent — that agent's own response
 * carries `status: "human_assigned"` / `"pending_human"` instead of the AI
 * actually answering. While the widget is open in a waiting/assigned state,
 * it polls GET /api/ai/concierge/status every 5s so staff replies appear
 * live without requiring another visitor prompt.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  MessageCircle,
  X,
  Send,
  Loader2,
  AlertTriangle,
  UserCheck,
  CheckCircle2,
  Package,
  ThumbsUp,
  ThumbsDown,
  Calculator,
  CreditCard,
  Sparkles,
  Truck,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { aiConciergeApi } from '@uniex/api-client';
import type {
  AutocorrectionOut,
  ConciergeMessageResponse,
  CustomerCourierOptionOut,
  PricingOption,
  RejectedFieldOut,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useBookingSession } from '@/contexts/BookingSessionContext';

/**
 * Minimal, scoped prose styling for assistant replies — this repo has no
 * @tailwindcss/typography plugin, so child-selector utilities on this one
 * wrapper stand in for it rather than pulling in another dependency.
 */
function renderInlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)$/.exec(tok);
      if (m) {
        const [, label, href] = m;
        const isInternal = href.startsWith('/');
        parts.push(
          isInternal ? (
            <Link key={k++} href={href} className="underline text-[#1F7A3D]">
              {label}
            </Link>
          ) : (
            <a key={k++} href={href} target="_blank" rel="noopener noreferrer" className="underline text-[#1F7A3D]">
              {label}
            </a>
          ),
        );
      } else {
        parts.push(tok);
      }
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(
        <code key={k++} className="rounded bg-black/5 px-1 py-0.5 text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      parts.push(<strong key={k++} className="font-semibold">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    }
    lastIndex = tokenRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderAssistantMarkdown(content: string): ReactNode {
  const lines = normalizeMathDelimiters(content).split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let keyIdx = 0;
  while (i < lines.length) {
    const trimmed = (lines[i] ?? '').trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={keyIdx++} className="my-1.5 list-disc pl-4 space-y-0.5">
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ul>,
      );
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={keyIdx++} className="my-1.5 list-decimal pl-4 space-y-0.5">
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ol>,
      );
      continue;
    }
    blocks.push(
      <p key={keyIdx++} className="my-1.5 first:mt-0 last:mb-0">
        {renderInlineMarkdown(lines[i] ?? '')}
      </p>,
    );
    i += 1;
  }
  return blocks;
}

type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  status?: ConciergeMessageResponse['status'] | string;
  intent?: ConciergeMessageResponse['intent'] | string;
  actionType?: string;
  autocorrections?: AutocorrectionOut[];
  rejectedFields?: RejectedFieldOut[];
  options?: PricingOption[];
  quoteOptions?: CustomerCourierOptionOut[];
  quoteRef?: string | null;
  selectedCourier?: string | null;
  finalPayable?: number | null;
  paymentCheckout?: Record<string, any> | null;
  shipmentId?: number | null;
  bookingNumber?: string | null;
  awbNumber?: string | null;
  trackingSummary?: Record<string, any> | null;
  staffMessageId?: number;
};

const HUMAN_ESCALATION_RE = /\b(talk\s+to\s+(?:human|agent|support)|human\s+(?:agent|support)|connect\s+to\s+(?:agent|support)|speak\s+to\s+someone|raise\s+(?:a\s+)?ticket|complaint|refund\s+policy|privacy\s+policy|terms\s+of\s+service)\b/i;
const LOGISTICS_BOOKING_RE = /\b(ship|send|parcel|package|courier|rate|price|quote|cost|kg|kilogram|weight|dimension|cm|postal|postcode|zip|pin\s*code|dhl|fedex|ups|aramex|atlantic|switch|promo|coupon|book|booking|pickup|sender|receiver|recipient|consignee|track|tracking|awb|icms|order|invoice|history|clothes|apparel|medicine|electronics|document|perfume|london|uk|usa|dubai|uae|canada|australia|germany|singapore|india)\b/i;

/**
 * `remark-math` only recognizes the Pandoc-style `$...$` / `$$...$$`
 * delimiters — it does NOT parse the `\(...\)` / `\[...\]` LaTeX delimiters
 * that LLMs (including this one, verified against a live response) commonly
 * emit. Without this, math passes through as literal backslash/bracket text
 * instead of rendering. Converts both forms before handing content to
 * ReactMarkdown; `$`/`$$` content the model already wrote is left untouched.
 */
function normalizeMathDelimiters(content: string): string {
  return content
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, expr) => `$$${expr}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, expr) => `$${expr}$`);
}

const SESSION_KEY = 'uniex_ai_concierge_session_id';
const HISTORY_KEY = 'uniex_ai_concierge_history';

/**
 * sessionStorage (and therefore the session_id above) is scoped to the
 * BROWSER TAB, not to whoever happens to be logged in — if person A chats,
 * logs out, and person B logs into the same browser tab, B would otherwise
 * silently continue A's conversation (the backend's own session_id lookup
 * has no way to know the browser changed hands). This key tracks whose
 * identity last touched the widget so a real identity change (not just the
 * one-time anonymous-visitor-logs-in promotion the backend already handles
 * in app/services/ai_concierge_service.py's `_get_or_create_conversation`,
 * mirroring every other agent's own) resets the session/history instead of
 * silently merging two different people's conversations.
 */
const IDENTITY_MARKER_KEY = 'uniex_ai_widget_identity_v3';

function currentIdentityKey(userId: number | undefined | null): string {
  return userId != null ? String(userId) : 'anon';
}

export default function WebsiteAssistantWidget() {
  const { user, loading: authLoading } = useAuth();
  const { flags, loading: flagsLoading, hasFeature } = useFeatureFlags();
  const { config: tenantConfig } = useTenantConfig();
  const router = useRouter();
  const pathname = usePathname();
  const {
    session: bookingSession,
    sendBookingMessage,
    startNewSession,
    refreshSession,
    syncing: bookingSyncing,
  } = useBookingSession();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const lastFailedMessageRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    // Wait for auth to settle before comparing identities — `user` is
    // briefly null while AuthContext checks a saved token on first mount,
    // even for an already-logged-in visitor, and reacting to that transient
    // state would misfire a reset on every single page load.
    if (authLoading) return;

    const currentIdentity = currentIdentityKey(user?.id);
    const storedIdentity = sessionStorage.getItem(IDENTITY_MARKER_KEY);
    const hasExistingSession = sessionStorage.getItem(SESSION_KEY) !== null;

    // A real identity change: two different logged-in users (or a logout)
    // sharing this browser tab. NOT a reset for the "anon -> first login"
    // transition (storedIdentity === 'anon' moving to a real id) — that
    // case is exactly what the backend's one-way conversation promotion
    // handles, and resetting here would just throw that away.
    //
    // Second clause covers the one-time migration gap: storedIdentity===null
    // doesn't only mean "brand new tab" — it also means "this tab already had
    // a conversation before this marker existed." If the visitor is already
    // logged in AND there's a leftover session/history, we can't tell whether
    // it's genuinely theirs (fine to promote) or inherited from a previous,
    // different person on the same shared tab. Treat that ambiguous case as
    // a reset rather than silently trusting leftover state.
    const isRealIdentityChange =
      (storedIdentity !== null &&
        storedIdentity !== currentIdentity &&
        !(storedIdentity === 'anon' && currentIdentity !== 'anon')) ||
      (storedIdentity === null && currentIdentity !== 'anon' && hasExistingSession);

    if (isRealIdentityChange) {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(HISTORY_KEY);
      sessionIdRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTurns([]);
      sessionStorage.setItem(IDENTITY_MARKER_KEY, currentIdentity);
      return;
    }

    sessionStorage.setItem(IDENTITY_MARKER_KEY, currentIdentity);

    // Client-side continuity only (which conversation to keep talking to
    // across a page refresh) — the actual durable record is the backend's
    // AIConversation/AIMessage tables, keyed by this same session_id.
    sessionIdRef.current = sessionStorage.getItem(SESSION_KEY);
    const savedHistory = sessionStorage.getItem(HISTORY_KEY);
    if (savedHistory) {
      try {
        setTurns(JSON.parse(savedHistory));
      } catch { /* corrupt/old-shape value — ignore */ }
    }
  }, [authLoading, user?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, open]);

  // Poll for live human specialist replies when escalated / human-assigned.
  const latestAssistantStatus = [...turns].reverse().find((t) => t.role === 'assistant')?.status;
  const awaitingHuman = latestAssistantStatus === 'pending_human' || latestAssistantStatus === 'human_assigned';

  useEffect(() => {
    if (!open || !awaitingHuman) return;
    const sid = sessionIdRef.current;
    if (!sid) return;

    let cancelled = false;
    const pollStatus = async () => {
      try {
        const res = await aiConciergeApi.status(sid);
        if (cancelled || res.status === 'not_found') return;
        if (res.staff_messages.length > 0) {
          setTurns((prev) => {
            const seenIds = new Set(prev.map((t) => t.staffMessageId).filter((id): id is number => id != null));
            const fresh = res.staff_messages.filter((m) => !seenIds.has(m.id));
            if (fresh.length === 0) return prev;
            const mapped: ChatTurn[] = fresh.map((m) => ({
              role: 'assistant',
              content: m.content,
              status: res.status === 'ai' ? 'ok' : res.status,
              intent: 'general',
              staffMessageId: m.id,
            }));
            const next = [...prev, ...mapped];
            sessionStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(-40)));
            return next;
          });
        }
      } catch {
        // Transient network error during background poll — ignore quietly.
      }
    };

    const timer = setInterval(pollStatus, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open, awaitingHuman]);

  const persistHistory = (next: ChatTurn[]) => {
    setTurns(next);
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(-40)));
  };

  // One-click confirm/cancel for a booking/payment summary — goes through
  // the exact same text-message pipeline as typing "yes"/"no" would (no
  // separate confirm API); the concierge's own sticky routing (see
  // backend/app/ai/orchestrator/orchestrator.py) keeps a reply like this
  // routed back to whichever agent asked for it, not reclassified.
  function quickReply(text: string) {
    void sendMessage(text);
  }

  async function sendMessage(overrideText?: string) {
    const message = (overrideText ?? input).trim();
    if (!message || sending) return;

    setLoadError(null);
    lastFailedMessageRef.current = null;
    setInput('');
    const withUserTurn = [...turns, { role: 'user' as const, content: message }];
    persistHistory(withUserTurn);
    setSending(true);

    try {
      const hasActiveBookingContext = Boolean(
        bookingSession &&
          !bookingSession.shipment_id &&
          (bookingSession.package_data?.origin_country ||
            bookingSession.package_data?.destination_country ||
            bookingSession.package_data?.actual_weight ||
            bookingSession.state !== 'INITIAL'),
      );
      const isShortConfirmOrCancel = /^\s*(yes|yeah|confirm|proceed|book\s+it|cancel|no|skip|don'?t\s+know\s+weight)\b/i.test(message);
      const isAwaitingBookingSlot = Boolean(
        hasActiveBookingContext &&
          ((bookingSession?.missing_fields?.length ?? 0) > 0 ||
            bookingSession?.state === 'BOOKING_REVIEW' ||
            isShortConfirmOrCancel),
      );
      const shouldUseBookingEngine =
        !HUMAN_ESCALATION_RE.test(message) &&
        !awaitingHuman &&
        (LOGISTICS_BOOKING_RE.test(message) ||
          pathname?.startsWith('/book') ||
          isAwaitingBookingSlot);

      if (shouldUseBookingEngine) {
        const res = await sendBookingMessage(message, sessionIdRef.current);
        const s = res.session;
        const mappedStatus: ChatTurn['status'] =
          res.action_type === 'blocked' ||
          res.action_type === 'validation_error' ||
          (res.rejected_fields && res.rejected_fields.length > 0)
            ? 'invalid_input'
            : res.action_type === 'auth_required'
            ? 'auth_required'
            : res.action_type === 'review'
            ? 'needs_confirmation'
            : res.action_type === 'booked'
            ? 'booked'
            : res.action_type === 'payment_ready'
            ? 'action_taken'
            : res.action_type === 'quoted' || res.action_type === 'recommend'
            ? 'quoted'
            : 'ok';

        persistHistory([
          ...withUserTurn,
          {
            role: 'assistant',
            content: res.reply,
            status: mappedStatus,
            intent: res.intent === 'confirm' ? 'booking' : res.intent,
            actionType: res.action_type,
            autocorrections: res.autocorrections || [],
            rejectedFields: res.rejected_fields || [],
            quoteOptions: s?.quote_data?.options || [],
            quoteRef: s?.quote_data?.quote_ref || null,
            selectedCourier: s?.quote_data?.selected_courier || null,
            finalPayable: s?.quote_data?.final_payable ?? null,
            paymentCheckout: res.payment_checkout || null,
            shipmentId: s?.shipment_id || null,
            bookingNumber: s?.booking_number || null,
            awbNumber: s?.awb_number || null,
            trackingSummary: res.tracking_summary || null,
          },
        ]);
      } else {
        const res = await aiConciergeApi.message({ message, session_id: sessionIdRef.current });
        sessionIdRef.current = res.session_id;
        sessionStorage.setItem(SESSION_KEY, res.session_id);
        persistHistory([
          ...withUserTurn,
          {
            role: 'assistant',
            content: res.intent === 'booking' && res.status === 'needs_confirmation' ? res.summary || res.reply : res.reply,
            status: res.status,
            intent: res.intent,
            options: res.options,
          },
        ]);
      }
    } catch (err: unknown) {
      // A network/HTTP failure reaching our own backend — distinct from the
      // backend's own "unavailable" status (upstream LLM provider down),
      // which arrives as a normal 200 response and is rendered inline above.
      const errMsg = err instanceof Error ? err.message : undefined;
      lastFailedMessageRef.current = message;
      persistHistory(turns);
      setLoadError(errMsg || 'Unable to reach the assistant. Please try again.');
    } finally {
      setSending(false);
    }
  }

  const conciergeEnabled = !('ai_customer_concierge' in flags) || flags.ai_customer_concierge === true;
  if (flagsLoading || !hasFeature('ai_agent') || !conciergeEnabled) {
    return null;
  }

  return (
    // Docked just to the left of WhatsAppButton (see that component's own
    // bottom-20/sm:bottom-6, right-4/sm:right-6 — same breakpoints here,
    // offset further right so the two floating buttons never overlap)
    // rather than both sitting in the same bottom-right corner.
    <div className="fixed bottom-20 right-4 z-[55] flex flex-col items-end pointer-events-none sm:bottom-6 sm:right-24">
      {open && (
        <div className="mb-3 flex h-[min(520px,calc(100dvh-8.5rem))] w-[calc(100vw-2rem)] sm:w-[360px] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl pointer-events-auto">
          <div className="bg-[#1F7A3D] text-white">
            <div className="flex items-center justify-between px-4 py-3">
              <div className="min-w-0">
                <p className="font-semibold leading-tight flex items-center gap-1.5">
                  <Sparkles size={14} className="text-emerald-200 shrink-0" />
                  <span>ICMS-AUTOPILOT Concierge</span>
                </p>
                <p className="truncate text-[11px] text-white/85">
                  {bookingSession?.package_data?.origin_country && bookingSession?.package_data?.destination_country
                    ? `Synced: ${bookingSession.package_data.origin_country} → ${bookingSession.package_data.destination_country}${bookingSession.quote_data?.final_payable ? ` · ₹${Math.round(bookingSession.quote_data.final_payable).toLocaleString('en-IN')}` : ''}`
                    : bookingSession?.package_data?.origin_country
                    ? `Synced Origin: ${bookingSession.package_data.origin_country} (choose destination)`
                    : bookingSession?.package_data?.destination_country
                    ? `Synced Dest: ${bookingSession.package_data.destination_country} (choose origin)`
                    : 'Live quotes, couriers, booking & tracking'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {bookingSession && !pathname?.startsWith('/book') && (
                  <Link
                    href="/book"
                    title="Open synchronized booking form"
                    className="rounded-full px-2 py-1 text-[10px] font-bold bg-white/15 hover:bg-white/25 flex items-center gap-1"
                  >
                    Form <ExternalLink size={10} />
                  </Link>
                )}
                {bookingSession?.shipment_id && (
                  <button
                    type="button"
                    title="Start a new shipment"
                    onClick={() => {
                      void startNewSession();
                      persistHistory([]);
                    }}
                    className="rounded-full p-1 hover:bg-white/10"
                  >
                    <RotateCcw size={15} />
                  </button>
                )}
                <button
                  aria-label="Close assistant"
                  onClick={() => setOpen(false)}
                  className="rounded-full p-1 hover:bg-white/10"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            {tenantConfig?.payment_mock_mode && (
              <div className="border-t border-white/15 bg-amber-500/20 px-4 py-1 text-[11px] font-semibold text-amber-100 flex items-center gap-1.5">
                <AlertTriangle size={12} className="shrink-0" />
                <span>Simulated / Sandbox Mode — Test Quotes &amp; Payments Only</span>
              </div>
            )}
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-gray-50 px-3 py-3">
            {turns.length === 0 && (
              <p className="mt-6 text-center text-sm text-gray-500">
                Tell me your origin &amp; destination countries to quote or book a shipment, or ask about tracking and courier policies.{' '}
                {user ? 'You can complete the entire shipment right here.' : 'Sign in when ready to confirm payment.'}
              </p>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] min-w-0 break-words rounded-lg px-3 py-2 text-sm ${
                    t.role === 'user'
                      ? 'whitespace-pre-wrap bg-[#1F7A3D] text-white'
                      : t.status === 'unavailable' || t.status === 'invalid_input' || t.status === 'auth_required'
                      ? 'border border-amber-300 bg-amber-50 text-amber-900'
                      : t.status === 'recorded' || t.status === 'booked' || t.status === 'already_booked' || t.status === 'quoted' || t.status === 'action_taken'
                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                      : t.status === 'needs_confirmation'
                      ? 'border border-sky-300 bg-sky-50 text-sky-900'
                      : t.status === 'pending_human'
                      ? 'border border-amber-300 bg-amber-50 text-amber-900'
                      : t.status === 'human_assigned'
                      ? 'border border-indigo-300 bg-indigo-50 text-indigo-900'
                      : 'border border-gray-200 bg-white text-gray-800'
                  }`}
                >
                  {t.status === 'escalated' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]">
                      <UserCheck size={14} /> Connecting you with support
                    </div>
                  )}
                  {t.status === 'pending_human' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <UserCheck size={14} /> Waiting for a team member
                    </div>
                  )}
                  {t.status === 'human_assigned' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-indigo-700">
                      <UserCheck size={14} /> A team member is helping you
                    </div>
                  )}
                  {t.status === 'unavailable' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle size={14} />{' '}
                      {t.intent === 'lead'
                        ? 'Unable to process your enquiry right now'
                        : t.intent === 'quotation'
                        ? 'Unable to generate a quote right now'
                        : t.intent === 'pricing'
                        ? 'Unable to calculate a price right now'
                        : t.intent === 'support'
                        ? 'Unable to help with that right now'
                        : t.intent === 'payment'
                        ? 'Unable to check or start that payment right now'
                        : 'Assistant temporarily unavailable'}
                    </div>
                  )}
                  {t.status === 'auth_required' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle size={14} /> Sign in required
                    </div>
                  )}
                  {t.status === 'invalid_input' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle size={14} /> Validation check — please fix below
                    </div>
                  )}
                  {t.autocorrections && t.autocorrections.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {t.autocorrections.map((ac, ai) => (
                        <span
                          key={ai}
                          title={ac.note}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                        >
                          <Sparkles size={9} /> Corrected: &ldquo;{ac.original}&rdquo; → &ldquo;{ac.corrected}&rdquo;
                        </span>
                      ))}
                    </div>
                  )}
                  {t.rejectedFields && t.rejectedFields.length > 0 && (
                    <div className="mb-2 space-y-1.5">
                      {t.rejectedFields.map((rf, ri) => (
                        <div
                          key={ri}
                          className="rounded-md border border-red-200 bg-red-50/90 px-2.5 py-1.5 text-[11px] text-red-900"
                        >
                          <p className="font-bold">
                            Invalid {rf.label}: <span className="font-mono">&ldquo;{rf.submitted_value}&rdquo;</span>
                          </p>
                          <p className="text-red-800">{rf.reason}</p>
                          <p className="mt-0.5 text-[10px] text-red-700">
                            Expected: {rf.expected_format}
                            {rf.example ? ` (e.g., ${rf.example})` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {t.status === 'recorded' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 size={14} /> {t.intent === 'quotation' ? 'Quote recorded' : 'Enquiry recorded'}
                    </div>
                  )}
                  {t.status === 'quoted' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <Calculator size={14} /> Live rate
                    </div>
                  )}
                  {(t.status === 'booked' || t.status === 'already_booked') && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 size={14} /> {t.status === 'already_booked' ? 'Already booked' : 'Shipment booked'}
                    </div>
                  )}
                  {t.status === 'action_taken' && t.intent === 'payment' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CreditCard size={14} /> Payment started
                    </div>
                  )}
                  {t.status === 'cancelled' && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-gray-600">
                      <AlertTriangle size={14} /> {t.intent === 'payment' ? 'Payment cancelled' : 'Booking cancelled'}
                    </div>
                  )}
                  {t.status === 'needs_confirmation' && (t.intent === 'payment' || t.intent === 'booking') && (
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-sky-700">
                      {t.intent === 'payment' ? <CreditCard size={14} /> : <Package size={14} />}
                      {t.intent === 'payment' ? 'Confirm to start payment' : 'Review before booking'}
                    </div>
                  )}
                  {t.role === 'assistant' ? (
                    <div>{renderAssistantMarkdown(t.content)}</div>
                  ) : (
                    t.content
                  )}
                  {/* Live ProfitDecisionAgent Recommendation & Courier Options */}
                  {t.quoteOptions && t.quoteOptions.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {t.quoteOptions.map((opt, oi) => {
                        const isSelected = t.selectedCourier === opt.courier_name;
                        return (
                          <div
                            key={oi}
                            className={`rounded-lg border px-2.5 py-2 text-xs transition-all ${
                              opt.is_recommended
                                ? 'border-emerald-400 bg-white shadow-xs ring-1 ring-emerald-500/20'
                                : 'border-gray-200 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                {opt.is_recommended && (
                                  <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    <Sparkles size={10} /> {opt.recommendation_label || 'ICMS-AUTOPILOT Preferred'}
                                  </span>
                                )}
                                <p className="truncate font-semibold text-gray-900">
                                  {opt.courier_name} · {opt.service_name}
                                </p>
                                {opt.estimated_days && (
                                  <p className="text-[11px] text-gray-500">{opt.estimated_days}</p>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-bold text-[#1F7A3D]">
                                  INR {opt.total_payable.toLocaleString('en-IN')}
                                </p>
                                {!isSelected && i === turns.length - 1 && !sending && (
                                  <button
                                    type="button"
                                    onClick={() => quickReply(`Switch to ${opt.courier_name}`)}
                                    className="mt-1 rounded bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-800 hover:bg-emerald-100 hover:text-emerald-900"
                                  >
                                    Select
                                  </button>
                                )}
                                {isSelected && (
                                  <span className="mt-1 inline-block text-[10px] font-bold text-emerald-700">✓ Selected</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Review Confirmation Actions */}
                  {t.actionType === 'review' && i === turns.length - 1 && (
                    <div className="mt-2.5 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900">
                        <ShieldAlert size={13} className="shrink-0 text-amber-600" />
                        <span>Explicit Confirmation Required</span>
                      </div>
                      {(t.selectedCourier || t.finalPayable != null) && (
                        <p className="text-[11px] text-amber-900/90">
                          {t.selectedCourier ? `${t.selectedCourier}` : 'Selected courier'}
                          {t.finalPayable != null ? ` · Total: INR ${t.finalPayable.toLocaleString('en-IN')}` : ''}
                        </p>
                      )}
                      {tenantConfig?.payment_mock_mode && (
                        <p className="text-[10px] font-semibold text-amber-800">
                          Sandbox mode active — no real charge applied.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('Confirm booking')}
                          className="flex items-center gap-1 rounded-full bg-[#1F7A3D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#19622f] disabled:opacity-50"
                        >
                          <ThumbsUp size={12} /> Confirm &amp; Pay
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('Cancel booking')}
                          className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                          <ThumbsDown size={12} /> Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Razorpay Checkout Action */}
                  {t.actionType === 'payment_ready' && t.shipmentId && (
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(`/pay/${t.shipmentId}`);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#1F7A3D] px-3 py-2 text-xs font-bold text-white hover:bg-[#19622f]"
                      >
                        <CreditCard size={14} /> Complete Payment (Checkout)
                      </button>
                    </div>
                  )}

                  {/* Shipment Booked + AWB Card */}
                  {t.actionType === 'booked' && t.bookingNumber && (
                    <div className="mt-2 rounded-lg border border-emerald-200 bg-white p-2.5 text-xs space-y-1">
                      <p className="font-bold text-emerald-900">Booking: {t.bookingNumber}</p>
                      {t.awbNumber && <p className="text-gray-700">AWB: <span className="font-mono font-bold">{t.awbNumber}</span></p>}
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(`/track?booking=${encodeURIComponent(t.bookingNumber || '')}`);
                        }}
                        className="mt-1 inline-flex items-center gap-1 font-bold text-[#1F7A3D] hover:underline"
                      >
                        <Truck size={12} /> Live Tracking
                      </button>
                    </div>
                  )}

                  {/* Live Tracking Summary Card */}
                  {t.actionType === 'tracking' && t.trackingSummary && (
                    <div className="mt-2 rounded-lg border border-gray-200 bg-white p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-gray-900">
                        <span>{t.trackingSummary.booking_number}</span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] uppercase text-emerald-800">
                          {t.trackingSummary.status}
                        </span>
                      </div>
                      {t.trackingSummary.awb_number && (
                        <p className="text-[11px] text-gray-600">AWB: {t.trackingSummary.awb_number}</p>
                      )}
                      {t.trackingSummary.latest_event && (
                        <p className="text-[11px] text-gray-700">
                          {t.trackingSummary.latest_event.title} · {t.trackingSummary.latest_event.location || 'Hub'}
                        </p>
                      )}
                    </div>
                  )}

                  {t.intent === 'pricing' && t.options && t.options.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {t.options.map((opt, oi) => (
                        <div
                          key={oi}
                          className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-gray-800">
                              {opt.courier_name} · {opt.service_name}
                            </p>
                            {opt.estimated_days != null && (
                              <p className="text-gray-500">{opt.estimated_days}</p>
                            )}
                          </div>
                          <p className="shrink-0 font-bold text-[#1F7A3D]">
                            {opt.currency} {opt.total.toFixed(2)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {t.intent === 'booking' && t.status === 'needs_confirmation' && i === turns.length - 1 && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900">
                        <ShieldAlert size={13} className="shrink-0 text-amber-600" />
                        <span>Confirm Shipment Booking</span>
                      </div>
                      <p className="text-[11px] text-amber-900/90">Review shipment details above before creating booking.</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('Yes, please confirm and book it.')}
                          className="flex items-center gap-1 rounded-full bg-[#1F7A3D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#19622f] disabled:opacity-50"
                        >
                          <ThumbsUp size={12} /> Confirm booking
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('No, cancel this booking.')}
                          className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                          <ThumbsDown size={12} /> Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {t.intent === 'payment' && t.status === 'needs_confirmation' && i === turns.length - 1 && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900">
                        <ShieldAlert size={13} className="shrink-0 text-amber-600" />
                        <span>Confirm Payment Start</span>
                      </div>
                      {tenantConfig?.payment_mock_mode && (
                        <p className="text-[10px] font-semibold text-amber-800">Simulated payment mode active.</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('Yes, confirm.')}
                          className="flex items-center gap-1 rounded-full bg-[#1F7A3D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#19622f] disabled:opacity-50"
                        >
                          <ThumbsUp size={12} /> Start payment
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => quickReply('No, cancel.')}
                          className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                          <ThumbsDown size={12} /> Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500">
                  <Loader2 size={14} className="animate-spin" /> Thinking…
                </div>
              </div>
            )}
            {loadError && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <span className="flex items-center gap-1.5 min-w-0">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span className="break-words">{loadError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLoadError(null);
                    if (lastFailedMessageRef.current) void sendMessage(lastFailedMessageRef.current);
                  }}
                  className="shrink-0 rounded border border-red-300 bg-white px-2 py-0.5 font-semibold text-red-800 hover:bg-red-100"
                >
                  {lastFailedMessageRef.current ? 'Retry' : 'Dismiss'}
                </button>
              </div>
            )}
          </div>

          {/* Guided quick-action pills for optional/weight-pending slots when actively booking */}
          {bookingSession && !bookingSession.shipment_id && (pathname?.startsWith('/book') || turns.length > 0) && (() => {
            const p = bookingSession.package_data || {};
            const s = bookingSession.sender_data || {};
            const r = bookingSession.receiver_data || {};
            const miss = bookingSession.missing_fields || [];
            const top = miss[0] || '';
            const showSkipAddr2 = !s.address_pending && s.address_line1 && !s.address_line2 && !s.address_line2_skipped && (!top || !top.startsWith('sender.') || top === 'sender.city' || top === 'sender.state');
            const showSkipRcvEmail = !r.address_pending && r.phone && !r.email && !r.email_skipped && top.startsWith('receiver.');
            const showWeightEst = top === 'package.actual_weight' && !p.weight_pending;
            const showSkipDims = miss.length === 0 && !p.weight_pending && p.actual_weight && !p.dimensions_skipped && !(p.length && p.width && p.height) && p.category !== 'Document & Parcels';
            if (!showSkipAddr2 && !showSkipRcvEmail && !showWeightEst && !showSkipDims) return null;
            return (
              <div className="flex flex-wrap gap-1.5 border-t border-gray-100 bg-gray-50 px-3 py-1.5">
                {showSkipAddr2 && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => quickReply('skip')}
                    className="rounded-full border border-gray-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-100"
                  >
                    Skip Address Line 2
                  </button>
                )}
                {showSkipRcvEmail && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => quickReply('skip')}
                    className="rounded-full border border-gray-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-100"
                  >
                    Skip Receiver Email
                  </button>
                )}
                {showWeightEst && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => quickReply("don't know weight")}
                    className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Don&apos;t know weight (1 kg estimate)
                  </button>
                )}
                {showSkipDims && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => quickReply('skip')}
                    className="rounded-full border border-gray-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-100"
                  >
                    Skip L×W×H Dimensions
                  </button>
                )}
              </div>
            );
          })()}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-gray-200 bg-white p-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about rates, tracking, or booking…"
              className="flex-1 rounded-full border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#1F7A3D]"
              disabled={sending}
              maxLength={2000}
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={sending || !input.trim()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1F7A3D] text-white disabled:opacity-40"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#1F7A3D] text-white shadow-xl transition-transform hover:scale-105 ${!open ? 'mr-16 sm:mr-0' : ''}`}
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
    </div>
  );
}
