'use client';

import React, {
  useCallback, useEffect, useRef, useState, Suspense,
} from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  supportApi,
  type SupportTicket,
  tenantLiveSupportApi as liveSupportApi,
  tenantSupportWsUrl as supportWsUrl,
  type LiveMessage,
  type LiveConversationDetail,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertCircle, ArrowLeft, Bot, CheckCircle2, Clock,
  Loader2, MessageSquare, Plus, Send, Ticket, X,
} from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  open: 'Open', in_progress: 'Active', resolved: 'Resolved', closed: 'Closed',
};

const STATUS_DOT: Record<string, string> = {
  open: 'bg-amber-400', in_progress: 'bg-blue-400',
  resolved: 'bg-emerald-500', closed: 'bg-slate-300',
};

const STATUS_BADGE: Record<string, string> = {
  open: 'bg-amber-50 text-amber-800 border border-amber-200',
  in_progress: 'bg-blue-50 text-blue-700 border border-blue-200',
  resolved: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  closed: 'bg-slate-100 text-slate-500 border border-slate-200',
};

function statusDot(s: string) { return STATUS_DOT[s] ?? STATUS_DOT.open; }
function statusBadge(s: string) { return STATUS_BADGE[s] ?? STATUS_BADGE.open; }
function statusLabel(s: string) { return STATUS_LABEL[s] ?? 'Open'; }

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ── Main content ──────────────────────────────────────────────────────────────

type View = 'home' | 'ticket' | 'chat';

function SupportContent() {
  const router = useRouter();
  useAuth();
  const searchParams = useSearchParams();
  const initialTicketParam = searchParams.get('ticket');

  const [view, setView] = useState<View>('home');

  // ── Ticket state ──
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketSearch, setTicketSearch] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [customerReply, setCustomerReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState('');

  // New ticket modal
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newCategory, setNewCategory] = useState('general');
  const [newTicketError, setNewTicketError] = useState('');
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [createdRef, setCreatedRef] = useState('');

  // ── Live chat state ──
  const [liveMessages, setLiveMessages] = useState<LiveMessage[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [activeLiveId, setActiveLiveId] = useState<number | null>(null);
  const [activeLiveDetail, setActiveLiveDetail] = useState<LiveConversationDetail | null>(null);
  const [, setLiveConnected] = useState(false);
  const [liveDraft, setLiveDraft] = useState('');
  const [liveSending, setLiveSending] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [startingChat, setStartingChat] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);

  // ── Load tickets ──────────────────────────────────────────────────────────

  const fetchTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const data = await supportApi.listTickets();
      setTickets(data ?? []);
    } catch { /* non-blocking */ } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);

  // Handle ?ticket= URL param
  useEffect(() => {
    if (!initialTicketParam) return;
    (async () => {
      try {
        const t = await supportApi.trackTicketByNumber(initialTicketParam.trim());
        setActiveTicket(t);
        setView('ticket');
        setTickets(prev => [t, ...prev.filter(x => x.id !== t.id)]);
      } catch { /* ignore */ }
    })();
  }, [initialTicketParam]);

  // ── Ticket actions ────────────────────────────────────────────────────────

  const openTicket = async (t: SupportTicket) => {
    setActiveTicket(t);
    setReplyError('');
    setView('ticket');
    try {
      const updated = await supportApi.getTicket(t.id);
      setActiveTicket(updated);
      setTickets(prev => prev.map(x => x.id === t.id ? updated : x));
    } catch { /* show cached */ }
  };

  const lookupTicket = async () => {
    const q = ticketSearch.trim();
    if (!q) return;
    setLookupError('');
    setTicketsLoading(true);
    try {
      const t = await supportApi.trackTicketByNumber(q);
      setTickets(prev => [t, ...prev.filter(x => x.id !== t.id)]);
      openTicket(t);
      setTicketSearch('');
    } catch {
      setLookupError(`"${q}" not found. Check the reference number and try again.`);
    } finally {
      setTicketsLoading(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !customerReply.trim() || sendingReply) return;
    setSendingReply(true);
    setReplyError('');
    try {
      await supportApi.reply(activeTicket.id, customerReply.trim());
      setCustomerReply('');
      const updated = await supportApi.getTicket(activeTicket.id);
      setActiveTicket(updated);
      setTickets(prev => prev.map(x => x.id === updated.id ? updated : x));
      setTimeout(() => {
        threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
      }, 100);
    } catch (err: unknown) {
      setReplyError(err instanceof Error ? err.message : 'Could not send reply. Please try again.');
    } finally {
      setSendingReply(false);
    }
  };

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    setCreatingTicket(true);
    setNewTicketError('');
    setCreatedRef('');
    try {
      const created = await supportApi.createTicket({
        subject: newSubject.trim() || 'Customer Support Request',
        message: newMessage.trim(),
        category: newCategory,
      });
      setCreatedRef(created.ticket_number);
      setTickets(prev => [created, ...prev.filter(x => x.id !== created.id)]);
      // Clear form fields but keep modal open to show success
      setNewSubject('');
      setNewMessage('');
      setNewCategory('general');
    } catch (err: unknown) {
      setNewTicketError(err instanceof Error ? err.message : 'Failed to submit. Please try again.');
    } finally {
      setCreatingTicket(false);
    }
  };

  const closeTicketModal = () => {
    setShowTicketModal(false);
    setNewTicketError('');
    setCreatedRef('');
    setNewSubject('');
    setNewMessage('');
    setNewCategory('general');
  };

  // ── Live chat ─────────────────────────────────────────────────────────────

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* noop */ }
      wsRef.current = null;
    }
    setLiveConnected(false);
  }, []);

  const connectChat = useCallback(async (id: number) => {
    closeSocket();
    setActiveLiveId(id);
    setLoadingChat(true);
    setLiveError('');
    try {
      const detail = await liveSupportApi.getConversation(id);
      setActiveLiveDetail(detail);
      setLiveMessages(detail.messages ?? []);

      const ws = new WebSocket(supportWsUrl(id));
      wsRef.current = ws;
      ws.onopen  = () => setLiveConnected(true);
      ws.onclose = () => setLiveConnected(false);
      ws.onerror = () => setLiveConnected(false);
      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.type === 'message' && payload.message) {
            setLiveMessages(prev =>
              prev.some(m => m.id === payload.message.id) ? prev : [...prev, payload.message],
            );
          } else if (payload.type === 'status' && activeLiveDetail) {
            setActiveLiveDetail(prev => prev ? { ...prev, status: payload.status } : prev);
          }
        } catch { /* ignore */ }
      };
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : 'Could not connect to chat.');
    } finally {
      setLoadingChat(false);
    }
  }, [closeSocket, activeLiveDetail]);

  const startChat = async (initialMessage?: string) => {
    setStartingChat(true);
    setLiveError('');
    try {
      const msg = initialMessage ?? liveDraft.trim();
      if (!msg) return;
      const conv = await liveSupportApi.createConversation({
        message: msg,
        subject: msg.slice(0, 50),
      });
      setLiveDraft('');
      setView('chat');
      await connectChat(conv.id);
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : 'Could not start chat.');
    } finally {
      setStartingChat(false);
    }
  };

  const sendChatMessage = async () => {
    const text = liveDraft.trim();
    if (!text || liveSending) return;
    if (!activeLiveId) { await startChat(text); return; }
    setLiveSending(true);
    try {
      const msg = await liveSupportApi.sendMessage(activeLiveId, text);
      setLiveMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
      setLiveDraft('');
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : 'Failed to send message.');
    } finally {
      setLiveSending(false);
    }
  };

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [liveMessages]);

  const goBack = () => {
    closeSocket();
    setView('home');
    setActiveTicket(null);
    setReplyError('');
    setLiveError('');
  };

  const isChatClosed = activeLiveDetail?.status === 'resolved' || activeLiveDetail?.status === 'closed';

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-canvas flex flex-col">

      {/* ── HOME ─────────────────────────────────────────────────────────── */}
      {view === 'home' && (
        <main className="flex-1">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-10 pb-16">

            {/* Back */}
            <button
              onClick={() => (typeof window !== 'undefined' && window.history.length > 1 ? router.back() : router.push('/dashboard'))}
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink mb-8 transition-colors"
            >
              <ArrowLeft size={14} /> Back
            </button>

            {/* Hero */}
            <h1 className="text-3xl font-semibold text-ink">How can we help you?</h1>
            <p className="text-sm text-ink-soft mt-2 font-normal">
              Get support for your shipment, track a parcel, or chat with our team.
            </p>

            {/* Primary actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-8">
              <button
                onClick={() => setShowTicketModal(true)}
                className="flex flex-col items-start gap-2 p-5 bg-brand text-white rounded-2xl shadow-xs hover:bg-brand-dark hover:shadow-md transition-all text-left cursor-pointer active:scale-[0.99]"
              >
                <Ticket size={20} className="opacity-90" />
                <div>
                  <div className="text-sm font-semibold">Open a Ticket</div>
                  <div className="text-xs opacity-75 font-normal mt-0.5">Submit a support request</div>
                </div>
              </button>

              <button
                onClick={() => setView('chat')}
                className="flex flex-col items-start gap-2 p-5 bg-surface border border-hairline rounded-2xl shadow-xs hover:border-brand/40 hover:bg-brand/5 hover:shadow-md transition-all text-left cursor-pointer active:scale-[0.99]"
              >
                <Bot size={20} className="text-brand" />
                <div>
                  <div className="text-sm font-semibold text-ink">Chat with Us</div>
                  <div className="text-xs text-ink-muted font-normal mt-0.5">Live agent & AI support</div>
                </div>
              </button>

              <button
                onClick={() => document.getElementById('lookup-input')?.focus()}
                className="flex flex-col items-start gap-2 p-5 bg-surface border border-hairline rounded-2xl shadow-xs hover:border-brand/40 hover:bg-brand/5 hover:shadow-md transition-all text-left cursor-pointer active:scale-[0.99]"
              >
                <MessageSquare size={20} className="text-brand" />
                <div>
                  <div className="text-sm font-semibold text-ink">Track a Ticket</div>
                  <div className="text-xs text-ink-muted font-normal mt-0.5">Enter your reference number</div>
                </div>
              </button>
            </div>

            {/* Ticket lookup */}
            <div className="mt-8">
              <form
                onSubmit={e => { e.preventDefault(); lookupTicket(); }}
                className="flex gap-2"
              >
                <input
                  id="lookup-input"
                  type="text"
                  value={ticketSearch}
                  onChange={e => { setTicketSearch(e.target.value); setLookupError(''); }}
                  placeholder="Enter ticket reference, e.g. TKT-RFPX1K"
                  className="flex-1 bg-surface border border-hairline rounded-xl focus:border-brand focus:ring-2 focus:ring-brand/20 px-4 py-2.5 min-h-11 text-sm text-ink placeholder:text-ink-muted outline-none transition-colors"
                />
                <button
                  type="submit"
                  disabled={!ticketSearch.trim() || ticketsLoading}
                  className="btn-primary rounded-xl px-5 py-2.5 min-h-11 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {ticketsLoading ? <Loader2 size={16} className="animate-spin" /> : 'Find'}
                </button>
              </form>
              {lookupError && (
                <p className="mt-2 text-xs text-red-600 flex items-center gap-1.5">
                  <AlertCircle size={13} /> {lookupError}
                </p>
              )}
            </div>

            {/* Your tickets */}
            <div className="mt-10">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-ink">Your Support Requests</h2>
                {tickets.length > 0 && (
                  <button
                    onClick={() => setShowTicketModal(true)}
                    className="text-xs font-medium text-brand hover:text-brand-dark flex items-center gap-1 transition-colors"
                  >
                    <Plus size={13} /> New
                  </button>
                )}
              </div>

              {ticketsLoading ? (
                <div className="flex items-center justify-center py-12 gap-2 text-ink-muted">
                  <Loader2 size={18} className="animate-spin text-brand" />
                  <span className="text-sm">Loading…</span>
                </div>
              ) : tickets.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-hairline-strong">
                  <Ticket size={28} className="mx-auto text-ink-muted mb-3" />
                  <p className="text-sm text-ink-soft font-medium">No support requests yet</p>
                  <p className="text-xs text-ink-muted mt-1">Open a ticket and we&apos;ll get back to you.</p>
                  <button
                    onClick={() => setShowTicketModal(true)}
                    className="btn-primary mt-4 px-5 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} /> Open a Ticket
                  </button>
                </div>
              ) : (
                <div className="border border-hairline divide-y divide-hairline rounded-2xl overflow-hidden bg-white shadow-2xs">
                  {tickets.map(t => (
                    <button
                      key={t.id}
                      onClick={() => openTicket(t)}
                      className="w-full flex items-center gap-4 px-4 py-3.5 text-left hover:bg-brand/5 transition-colors group"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot(t.status)}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-brand">{t.ticket_number}</span>
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 ${statusBadge(t.status)}`}>
                            {statusLabel(t.status)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-ink truncate mt-0.5">{t.subject}</p>
                      </div>
                      <div className="text-xs text-ink-muted shrink-0 font-normal">
                        {fmtDate(t.updated_at ?? t.created_at)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

          </div>
        </main>
      )}

      {/* ── TICKET CONVERSATION ───────────────────────────────────────────── */}
      {view === 'ticket' && activeTicket && (
        <main className="flex-1">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-16">

            {/* Back */}
            <button
              onClick={goBack}
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink mb-6 transition-colors"
            >
              <ArrowLeft size={14} /> Back to support
            </button>

            {/* Ticket header */}
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-hairline">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-mono text-xs font-semibold text-brand">{activeTicket.ticket_number}</span>
                  <span className={`text-[10px] font-medium px-2 py-0.5 inline-flex items-center gap-1.5 ${statusBadge(activeTicket.status)}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusDot(activeTicket.status)}`} />
                    {statusLabel(activeTicket.status)}
                  </span>
                  {activeTicket.category && (
                    <span className="text-[10px] font-medium px-2 py-0.5 bg-slate-100 text-slate-600 uppercase tracking-wide">
                      {activeTicket.category.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <h1 className="text-xl font-semibold text-ink">{activeTicket.subject}</h1>
                <p className="text-xs text-ink-muted mt-1 font-normal">
                  Opened {fmtDateTime(activeTicket.created_at)}
                </p>
              </div>
            </div>

            {/* Conversation thread */}
            <div ref={threadRef} className="mt-6 space-y-6">

              {/* Original message */}
              <div>
                <div className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-2">
                  Your message
                </div>
                <div className="bg-canvas border border-hairline p-4 text-sm text-ink leading-relaxed whitespace-pre-wrap font-normal">
                  {activeTicket.message}
                </div>
              </div>

              {/* Replies */}
              {activeTicket.replies && activeTicket.replies.length > 0 ? (
                <div className="space-y-4">
                  {activeTicket.replies.map(reply => {
                    const isStaff = Boolean(reply.is_staff_reply);
                    return (
                      <div key={reply.id} className={`flex flex-col ${isStaff ? 'items-start' : 'items-end'}`}>
                        <div className="flex items-center gap-2 mb-1.5 text-xs">
                          {isStaff ? (
                            <>
                              <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[10px] font-semibold uppercase tracking-wide">
                                UniEx Support
                              </span>
                              <span className="text-ink-muted">{fmtDateTime(reply.created_at)}</span>
                            </>
                          ) : (
                            <>
                              <span className="text-ink-muted">{fmtDateTime(reply.created_at)}</span>
                              <span className="text-ink-soft font-medium">You</span>
                            </>
                          )}
                        </div>
                        <div className={`max-w-[90%] sm:max-w-[80%] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap font-normal border ${
                          isStaff
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : 'bg-brand text-white border-transparent'
                        }`}>
                          {reply.message}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <Clock size={24} className="text-ink-muted" />
                  <div>
                    <p className="text-sm font-medium text-ink-soft">Waiting for our team</p>
                    <p className="text-xs text-ink-muted mt-1">We typically respond within 2 hours.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Reply composer or closed state */}
            <div className="mt-8 border-t border-hairline pt-6">
              {(activeTicket.status === 'closed' || activeTicket.status === 'resolved') ? (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3 text-sm text-ink-soft">
                    <CheckCircle2 size={18} className="text-brand shrink-0" />
                    <span>
                      This ticket is <strong className="text-ink font-medium">{activeTicket.status}</strong>.
                      Need more help?
                    </span>
                  </div>
                  <button
                    onClick={() => setShowTicketModal(true)}
                    className="btn-primary py-2 px-5 text-sm flex items-center gap-1.5 shrink-0"
                  >
                    <Plus size={15} /> Open New Ticket
                  </button>
                </div>
              ) : (
                <form onSubmit={sendReply}>
                  <label className="block text-xs font-semibold text-ink-muted uppercase tracking-wider mb-2">
                    Reply to this ticket
                  </label>
                  <textarea
                    required
                    value={customerReply}
                    onChange={e => setCustomerReply(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    placeholder="Type your message… (Enter to send, Shift+Enter for new line)"
                    rows={4}
                    className="w-full bg-surface border border-hairline focus:border-brand focus:ring-1 focus:ring-brand/20 px-4 py-3 text-sm text-ink placeholder:text-ink-muted resize-none outline-none font-normal transition-colors"
                  />
                  {replyError && (
                    <p className="mt-2 text-xs text-red-600 flex items-center gap-1.5">
                      <AlertCircle size={13} /> {replyError}
                    </p>
                  )}
                  <div className="flex justify-end mt-3">
                    <button
                      type="submit"
                      disabled={sendingReply || !customerReply.trim()}
                      className="btn-primary py-2.5 px-6 text-sm flex items-center gap-2 disabled:opacity-50"
                    >
                      {sendingReply ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                      Send Reply
                    </button>
                  </div>
                </form>
              )}
            </div>

          </div>
        </main>
      )}

      {/* ── LIVE CHAT ─────────────────────────────────────────────────────── */}
      {view === 'chat' && (
        <main className="flex-1 flex flex-col">
          <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 flex flex-col flex-1 pt-8 pb-6">

            {/* Back */}
            <button
              onClick={goBack}
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink mb-4 transition-colors self-start"
            >
              <ArrowLeft size={14} /> Back to support
            </button>

            {/* Chat header */}
            <div className="pb-4 border-b border-hairline mb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-brand/10 text-brand flex items-center justify-center shrink-0">
                  <Bot size={18} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-ink">UniEx Support Chat</h2>
                  {activeLiveId && !isChatClosed ? (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700 mt-0.5">
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                      Agent active
                    </div>
                  ) : activeLiveId && isChatClosed ? (
                    <p className="text-xs text-ink-muted mt-0.5">Conversation closed</p>
                  ) : (
                    <p className="text-xs text-ink-muted mt-0.5">AI assistant &amp; live agent support</p>
                  )}
                </div>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto no-scrollbar space-y-4 min-h-[300px] max-h-[500px]"
            >
              {loadingChat ? (
                <div className="flex items-center justify-center h-32 gap-2 text-ink-muted">
                  <Loader2 size={18} className="animate-spin text-brand" />
                  <span className="text-sm">Connecting…</span>
                </div>
              ) : !activeLiveId ? (
                // No active conversation yet — prompt starters
                <div className="py-8 text-center">
                  <p className="text-sm text-ink-soft mb-6">
                    What do you need help with today?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                    {[
                      { label: 'Track my shipment', msg: 'Can you give me the latest tracking status of my parcel?' },
                      { label: 'Shipping rates to UK/USA', msg: 'What are the current rates and transit times for international destinations?' },
                      { label: 'Customs & permitted items', msg: 'What items can I send, and what are the customs requirements?' },
                      { label: 'Speak with a live agent', msg: 'I would like to speak with a live support representative.' },
                    ].map(({ label, msg }) => (
                      <button
                        key={label}
                        onClick={() => startChat(msg)}
                        disabled={startingChat}
                        className="px-4 py-3 text-sm text-left text-ink bg-canvas border border-hairline rounded-xl hover:border-brand/40 hover:bg-brand/5 hover:shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {startingChat && (
                    <div className="flex items-center justify-center gap-2 mt-4 text-xs text-ink-muted">
                      <Loader2 size={14} className="animate-spin text-brand" /> Starting conversation…
                    </div>
                  )}
                </div>
              ) : liveMessages.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-sm text-ink-muted">
                  No messages yet.
                </div>
              ) : (
                liveMessages.map(m => {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const role = (m as any).sender_type ?? m.sender_role ?? 'customer';
                  const isCustomer = role === 'customer' || (!m.is_staff && role !== 'bot' && role !== 'agent');
                  const isBot = role === 'bot' || role === 'system';

                  return (
                    <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}>
                      {!isCustomer && (
                        <span className="text-[11px] font-medium text-ink-muted mb-1">
                          {isBot ? 'AI Assistant' : 'UniEx Support'}
                        </span>
                      )}
                      <div className={`max-w-[85%] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap font-normal rounded-2xl ${
                        isCustomer
                          ? 'bg-brand text-white rounded-tr-xs shadow-xs'
                          : isBot
                          ? 'bg-slate-50 border border-slate-200 text-slate-900 rounded-tl-xs shadow-2xs'
                          : 'bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-tl-xs shadow-2xs'
                      }`}>
                        {m.body}
                      </div>
                      <span className="text-[11px] text-ink-muted mt-1">{fmtTime(m.created_at)}</span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Errors */}
            {liveError && (
              <div className="flex items-center justify-between gap-3 mt-3 p-3 bg-red-50 border border-red-200 text-xs text-red-700">
                <span>{liveError}</span>
                <button onClick={() => setLiveError('')}><X size={13} /></button>
              </div>
            )}

            {/* Composer */}
            {isChatClosed ? (
              <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-canvas border border-hairline">
                <div className="flex items-center gap-3 text-sm text-ink-soft">
                  <CheckCircle2 size={16} className="text-brand shrink-0" />
                  <span>This conversation is closed. Start a new one if you need more help.</span>
                </div>
                <button
                  onClick={() => {
                    closeSocket();
                    setActiveLiveId(null);
                    setActiveLiveDetail(null);
                    setLiveMessages([]);
                  }}
                  className="btn-primary py-2 px-4 text-sm shrink-0"
                >
                  New Chat
                </button>
              </div>
            ) : (
              <div className="mt-4 flex items-stretch gap-2 border-t border-hairline pt-4">
                <textarea
                  value={liveDraft}
                  onChange={e => setLiveDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendChatMessage();
                    }
                  }}
                  placeholder="Type your message… (Enter to send)"
                  rows={2}
                  className="flex-1 bg-surface border border-hairline rounded-xl focus:border-brand focus:ring-2 focus:ring-brand/20 px-4 py-3 text-sm text-ink placeholder:text-ink-muted resize-none outline-none font-normal transition-colors"
                />
                <button
                  onClick={sendChatMessage}
                  disabled={(liveSending || startingChat) || !liveDraft.trim()}
                  className="btn-primary rounded-xl self-stretch px-5 flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {(liveSending || startingChat) ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              </div>
            )}

          </div>
        </main>
      )}

      <Footer />

      {/* ── NEW TICKET MODAL ──────────────────────────────────────────────── */}
      {showTicketModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) closeTicketModal(); }}
        >
          <div className="bg-surface w-full max-w-lg shadow-elevated border border-hairline rounded-2xl overflow-hidden">

            <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
              <h2 id="modal-title" className="text-base font-semibold text-ink">
                {createdRef ? 'Ticket submitted' : 'New Support Request'}
              </h2>
              <button
                onClick={closeTicketModal}
                className="w-8 h-8 flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {createdRef ? (
              // Success state
              <div className="px-6 py-10 text-center">
                <CheckCircle2 size={40} className="text-brand mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-ink">We&apos;ve received your request</h3>
                <p className="text-sm text-ink-soft mt-2 font-normal">
                  Your ticket reference is&nbsp;
                  <span className="font-mono font-semibold text-brand">{createdRef}</span>.
                  <br />
                  We&apos;ll reply to your email within 2 hours.
                </p>
                <div className="flex gap-2 mt-6 justify-center">
                  <button
                    onClick={() => {
                      const t = tickets.find(x => x.ticket_number === createdRef);
                      if (t) { closeTicketModal(); openTicket(t); }
                    }}
                    className="btn-primary py-2.5 px-5 text-sm"
                  >
                    View Ticket
                  </button>
                  <button
                    onClick={closeTicketModal}
                    className="py-2.5 px-5 text-sm font-medium text-ink-soft hover:text-ink border border-hairline hover:border-hairline-strong bg-surface hover:bg-canvas transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={createTicket}>
                <div className="px-6 py-5 space-y-4">

                  {newTicketError && (
                    <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-xs text-red-700">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      {newTicketError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="t-subject" className="block text-sm font-medium text-ink mb-1.5">
                      Subject <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="t-subject"
                      required
                      type="text"
                      value={newSubject}
                      onChange={e => setNewSubject(e.target.value)}
                      placeholder="e.g. Missing parcel, AWB-260920 delay"
                      className="w-full bg-canvas border border-hairline rounded-xl focus:border-brand focus:ring-2 focus:ring-brand/20 px-3.5 py-2.5 min-h-11 text-sm text-ink placeholder:text-ink-muted outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label htmlFor="t-category" className="block text-sm font-medium text-ink mb-1.5">
                      Category
                    </label>
                    <select
                      id="t-category"
                      value={newCategory}
                      onChange={e => setNewCategory(e.target.value)}
                      className="w-full bg-canvas border border-hairline rounded-xl focus:border-brand focus:ring-2 focus:ring-brand/20 px-3.5 py-2.5 min-h-11 text-sm text-ink outline-none transition-colors"
                    >
                      <option value="general">General Query</option>
                      <option value="tracking">Tracking &amp; Transit</option>
                      <option value="pickup">Pickup Issue</option>
                      <option value="pricing">Rates &amp; Billing</option>
                      <option value="customs">Customs Clearance</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="t-message" className="block text-sm font-medium text-ink mb-1.5">
                      How can we help? <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="t-message"
                      required
                      rows={5}
                      value={newMessage}
                      onChange={e => setNewMessage(e.target.value)}
                      placeholder="Describe your issue. Include any AWB numbers or dates that may help us."
                      className="w-full bg-canvas border border-hairline rounded-xl focus:border-brand focus:ring-2 focus:ring-brand/20 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted outline-none resize-none transition-colors font-normal"
                    />
                  </div>

                </div>

                <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-hairline bg-canvas/60">
                  <button
                    type="button"
                    onClick={closeTicketModal}
                    className="px-4 py-2.5 text-sm font-medium text-ink-soft hover:text-ink border border-hairline hover:border-hairline-strong bg-surface hover:bg-canvas rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingTicket || !newMessage.trim()}
                    className="btn-primary py-2.5 px-6 text-sm flex items-center gap-2 rounded-xl disabled:opacity-50 cursor-pointer font-semibold"
                  >
                    {creatingTicket ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                    Submit Request
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      <WhatsAppButton />
    </div>
  );
}

export default function SupportPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <Loader2 size={24} className="animate-spin text-brand" />
      </div>
    }>
      <SupportContent />
    </Suspense>
  );
}
