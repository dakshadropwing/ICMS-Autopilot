'use client';

import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  supportApi,
  type SupportTicket,
  tenantLiveSupportApi as liveSupportApi,
  tenantSupportWsUrl as supportWsUrl,
  type LiveConversation,
  type LiveMessage,
  type LiveConversationDetail,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Headphones, RefreshCw, Send, Loader2, CheckCircle2,
  User as UserIcon, Bot, MessageSquare, ShieldCheck,
  Package, Plane, FileText, Plus, X, Sparkles, Clock,
  Search, Ticket, CheckCircle, AlertCircle, ArrowLeft
} from 'lucide-react';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';
import Footer from '@/components/Footer';

const TICKET_STATUS_STYLES: Record<string, { bg: string; border: string; text: string; label: string }> = {
  open: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-800', label: 'Open' },
  in_progress: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-800', label: 'In Progress' },
  resolved: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-800', label: 'Resolved' },
  closed: { bg: 'bg-slate-100', border: 'border-slate-200', text: 'text-slate-600', label: 'Closed' },
};

const LIVE_STATUS_STYLES: Record<string, { bg: string; border: string; text: string; label: string }> = {
  open: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-800', label: 'Active' },
  pending: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-800', label: 'In Progress' },
  resolved: { bg: 'bg-slate-100', border: 'border-slate-200', text: 'text-slate-700', label: 'Resolved' },
  closed: { bg: 'bg-slate-100', border: 'border-slate-200', text: 'text-slate-600', label: 'Closed' },
};

const QUICK_STARTERS = [
  {
    icon: Package,
    title: 'Track My Shipment',
    desc: 'Check live transit status and AWB timeline',
    prompt: 'Can you give me the latest tracking status of my parcel?',
  },
  {
    icon: Plane,
    title: 'Check Shipping Tariffs',
    desc: 'Get rates & transit times for top destinations',
    prompt: 'What are the current courier rates and transit times for international destinations?',
  },
  {
    icon: FileText,
    title: 'Customs & Permitted Items',
    desc: 'Guidelines for sweets, apparel, medicines & electronics',
    prompt: 'What items are permitted to send, and what are the customs requirements?',
  },
  {
    icon: Headphones,
    title: 'Speak with Live Agent',
    desc: 'Route query directly to operations desk in Admin Portal',
    prompt: 'I would like to speak with a live support representative.',
  },
];

function SupportContent() {
  const router = useRouter();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const initialTicketParam = searchParams.get('ticket');

  const [mainTab, setMainTab] = useState<'tickets' | 'live'>(initialTicketParam ? 'tickets' : 'tickets');

  // ── Support Tickets State ──────────────────────────────────────────────────
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState('');
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketSearch, setTicketSearch] = useState(initialTicketParam || '');
  const [ticketFilter, setTicketFilter] = useState<string>('all');
  const [customerReply, setCustomerReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState('');

  // New Ticket Modal State
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [newTicketSubject, setNewTicketSubject] = useState('');
  const [newTicketMessage, setNewTicketMessage] = useState('');
  const [newTicketCategory, setNewTicketCategory] = useState('general');
  const [newTicketError, setNewTicketError] = useState('');
  const [creatingTicket, setCreatingTicket] = useState(false);

  // ── Live Chat State ────────────────────────────────────────────────────────
  const [conversations, setConversations] = useState<LiveConversation[]>([]);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState('');
  const [liveFilter, setLiveFilter] = useState<'all' | 'inbox'>('all');
  const [activeLiveId, setActiveLiveId] = useState<number | null>(null);
  const [activeLiveDetail, setActiveLiveDetail] = useState<LiveConversationDetail | null>(null);
  const [liveMessages, setLiveMessages] = useState<LiveMessage[]>([]);
  const [loadingLiveThread, setLoadingLiveThread] = useState(false);
  const [, setLiveConnected] = useState(false);
  const [liveDraft, setLiveDraft] = useState('');
  const [liveSending, setLiveSending] = useState(false);

  // New Conversation Modal State
  const [showNewLiveModal, setShowNewLiveModal] = useState(false);
  const [newLiveSubject, setNewLiveSubject] = useState('');
  const [newLiveInitialMsg, setNewLiveInitialMsg] = useState('');
  const [newLiveModalError, setNewLiveModalError] = useState('');
  const [creatingLiveConv, setCreatingLiveConv] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ticketThreadRef = useRef<HTMLDivElement | null>(null);

  // ── Load Support Tickets ───────────────────────────────────────────────────
  const fetchTickets = useCallback(async () => {
    setTicketsLoading(true);
    setTicketsError('');
    try {
      const data = await supportApi.listTickets();
      setTickets(data || []);
      if (data && data.length > 0 && !activeTicketId && !initialTicketParam) {
        setActiveTicketId(data[0].id);
        setActiveTicket(data[0]);
      }
    } catch (err: unknown) {
      console.warn('Error loading support tickets:', err);
      // Non-blocking for unauthenticated guests
    } finally {
      setTicketsLoading(false);
    }
  }, [activeTicketId, initialTicketParam]);

  // Lookup single ticket by reference
  const lookupTicketByNumber = useCallback(async (refNum: string) => {
    if (!refNum.trim()) return;
    setTicketsLoading(true);
    setTicketsError('');
    try {
      const t = await supportApi.trackTicketByNumber(refNum.trim());
      setActiveTicket(t);
      setActiveTicketId(t.id);
      // Prepend or replace in list
      setTickets(prev => [t, ...prev.filter(x => x.id !== t.id)]);
      setMainTab('tickets');
    } catch {
      setTicketsError(`Ticket '${refNum}' could not be found. Please check your reference.`);
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    if (initialTicketParam) {
      lookupTicketByNumber(initialTicketParam);
    }
  }, [initialTicketParam, lookupTicketByNumber]);

  const selectTicket = async (t: SupportTicket) => {
    setActiveTicketId(t.id);
    setActiveTicket(t);
    setReplyError('');
    try {
      const updated = await supportApi.getTicket(t.id);
      setActiveTicket(updated);
      setTickets(prev => prev.map(x => x.id === t.id ? updated : x));
    } catch {
      /* ignore */
    }
  };

  const handleSendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !customerReply.trim()) return;
    setSendingReply(true);
    setReplyError('');
    try {
      await supportApi.reply(activeTicket.id, customerReply.trim());
      setCustomerReply('');
      const updated = await supportApi.getTicket(activeTicket.id);
      setActiveTicket(updated);
      setTickets(prev => prev.map(x => x.id === updated.id ? updated : x));
      setTimeout(() => {
        ticketThreadRef.current?.scrollTo({ top: ticketThreadRef.current.scrollHeight, behavior: 'smooth' });
      }, 100);
    } catch (err: unknown) {
      setReplyError(err instanceof Error ? err.message : 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketMessage.trim()) return;
    setCreatingTicket(true);
    setNewTicketError('');
    try {
      const created = await supportApi.createTicket({
        subject: newTicketSubject.trim() || 'Customer Helpdesk Inquiry',
        message: newTicketMessage.trim(),
        category: newTicketCategory,
      });
      setTickets(prev => [created, ...prev.filter(x => x.id !== created.id)]);
      setActiveTicket(created);
      setActiveTicketId(created.id);
      setShowNewTicketModal(false);
      setNewTicketSubject('');
      setNewTicketMessage('');
      setNewTicketCategory('general');
      setMainTab('tickets');
    } catch (err: unknown) {
      setNewTicketError(err instanceof Error ? err.message : 'Failed to create ticket');
    } finally {
      setCreatingTicket(false);
    }
  };

  // ── Live Chat Logic ────────────────────────────────────────────────────────
  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        /* noop */
      }
      wsRef.current = null;
    }
    setLiveConnected(false);
  }, []);

  const openConversation = useCallback(async (id: number) => {
    closeSocket();
    setActiveLiveId(id);
    setLoadingLiveThread(true);
    setLiveError('');
    try {
      const detail = await liveSupportApi.getConversation(id);
      setActiveLiveDetail(detail);
      setLiveMessages(detail.messages || []);
      setConversations(prev => prev.map(c => c.id === id ? { ...c, status: detail.status, unread_count: 0 } : c));

      const ws = new WebSocket(supportWsUrl(id));
      wsRef.current = ws;
      ws.onopen = () => setLiveConnected(true);
      ws.onclose = () => setLiveConnected(false);
      ws.onerror = () => setLiveConnected(false);
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'message' && data.message) {
            setLiveMessages(prev => prev.some(m => m.id === data.message.id) ? prev : [...prev, data.message]);
          } else if (data.type === 'status') {
            setConversations(prev => prev.map(c => c.id === id ? { ...c, status: data.status } : c));
            setActiveLiveDetail(prev => prev && prev.id === id ? { ...prev, status: data.status } : prev);
          }
        } catch {
          /* ignore */
        }
      };
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : 'Failed to open conversation');
    } finally {
      setLoadingLiveThread(false);
    }
  }, [closeSocket]);

  const loadLiveList = useCallback(async () => {
    setLiveLoading(true);
    setLiveError('');
    try {
      const data = liveFilter === 'inbox'
        ? await liveSupportApi.inbox()
        : await liveSupportApi.listConversations();
      setConversations(data || []);
      if (data && data.length > 0 && activeLiveId === null) {
        openConversation(data[0].id);
      }
    } catch (e: unknown) {
      console.warn('Live chat load notice:', e);
    } finally {
      setLiveLoading(false);
    }
  }, [liveFilter, activeLiveId, openConversation]);

  useEffect(() => {
    if (mainTab === 'live') {
      loadLiveList();
    }
  }, [mainTab, loadLiveList]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [liveMessages]);

  const sendLiveMessage = async (overrideText?: string) => {
    const text = (overrideText ?? liveDraft).trim();
    if (!text || liveSending) return;

    if (!activeLiveId) {
      setCreatingLiveConv(true);
      try {
        const conv = await liveSupportApi.createConversation({
          message: text,
          subject: text.slice(0, 40) + '...',
        });
        setConversations(prev => [conv, ...prev]);
        setLiveDraft('');
        await openConversation(conv.id);
      } catch (e: unknown) {
        setLiveError(e instanceof Error ? e.message : 'Failed to start conversation');
      } finally {
        setCreatingLiveConv(false);
      }
      return;
    }

    setLiveSending(true);
    try {
      const msg = await liveSupportApi.sendMessage(activeLiveId, text);
      setLiveMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
      setLiveDraft('');
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : 'Failed to send message');
    } finally {
      setLiveSending(false);
    }
  };

  const handleCreateNewConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLiveInitialMsg.trim()) return;
    setCreatingLiveConv(true);
    setNewLiveModalError('');
    try {
      const conv = await liveSupportApi.createConversation({
        subject: newLiveSubject.trim() || undefined,
        message: newLiveInitialMsg.trim(),
      });
      setConversations(prev => [conv, ...prev.filter(c => c.id !== conv.id)]);
      setShowNewLiveModal(false);
      setNewLiveSubject('');
      setNewLiveInitialMsg('');
      setMainTab('live');
      await openConversation(conv.id);
    } catch (e: unknown) {
      setNewLiveModalError(e instanceof Error ? e.message : 'Failed to create conversation');
    } finally {
      setCreatingLiveConv(false);
    }
  };

  const filteredTickets = tickets.filter(t => {
    if (ticketFilter !== 'all') {
      if (ticketFilter === 'closed') {
        if (t.status !== 'closed' && t.status !== 'resolved') return false;
      } else if (t.status !== ticketFilter) {
        return false;
      }
    }
    if (ticketSearch.trim()) {
      const q = ticketSearch.toLowerCase().trim();
      return (
        t.ticket_number.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.source && t.source.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <div className="max-w-7xl mx-auto space-y-6 pb-12 pt-6 px-4 sm:px-6 lg:px-8 w-full flex-1">
        {/* Top Banner & Tab Navigation */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (typeof window !== 'undefined' && window.history.length > 1) {
                  router.back();
                } else {
                  router.push('/dashboard');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium transition-all cursor-pointer shadow-xs shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={15} />
              <span>Back</span>
            </button>
            <div className="w-10 h-10 rounded-2xl bg-brand/10 text-brand flex items-center justify-center font-medium shrink-0">
              <Headphones size={22} className="text-brand" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
                Customer Support &amp; Help Desk
              </h1>
              <p className="text-xs text-slate-500 font-normal">
                View your support tickets, read staff replies in real time, or chat directly with our 24/7 AI desk.
              </p>
            </div>
          </div>
        </div>

        {/* Tab Selector */}
        <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
          <button
            onClick={() => setMainTab('tickets')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              mainTab === 'tickets'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Ticket size={15} />
            <span>Support Tickets &amp; Replies</span>
            {tickets.length > 0 && (
              <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full text-[10px]">
                {tickets.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setMainTab('live')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              mainTab === 'live'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bot size={15} />
            <span>Live Chat &amp; AI Bot</span>
          </button>
        </div>
      </div>

      {/* ─── TAB 1: SUPPORT TICKETS & REPLIES ───────────────────────────────── */}
      {mainTab === 'tickets' && (
        <div className="space-y-6">
          {/* Quick Lookup Bar */}
          <div className="bg-gradient-to-r from-emerald-50/80 via-white to-emerald-50/50 p-4 sm:p-5 rounded-3xl border border-emerald-200/80 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Search size={16} />
              </div>
              <div>
                <h3 className="text-xs font-medium text-emerald-950 uppercase tracking-wider">
                  Track Any Support Ticket
                </h3>
                <p className="text-xs text-emerald-800/80 font-normal">
                  Enter your Ticket Reference (e.g., TKT-M9EFZ7) to view live status and staff responses.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                value={ticketSearch}
                onChange={e => setTicketSearch(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') lookupTicketByNumber(ticketSearch);
                }}
                placeholder="e.g. TKT-M9EFZ7..."
                className="bg-white border border-emerald-300 focus:border-emerald-600 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 outline-none w-full sm:w-56 shadow-xs"
              />
              <button
                onClick={() => lookupTicketByNumber(ticketSearch)}
                className="btn-primary py-2 px-4 text-xs font-medium shrink-0 rounded-xl cursor-pointer"
              >
                Lookup
              </button>
              <button
                onClick={() => setShowNewTicketModal(true)}
                className="btn-secondary py-2 px-3.5 text-xs font-medium shrink-0 rounded-xl flex items-center gap-1.5 cursor-pointer bg-white"
              >
                <Plus size={14} /> New Ticket
              </button>
            </div>
          </div>

          {ticketsError && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 font-medium flex items-center justify-between">
              <span>{ticketsError}</span>
              <button onClick={() => setTicketsError('')} className="text-amber-500 hover:text-amber-800">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Main Grid: Ticket List + Conversation Thread */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* Left Column: Tickets List */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[650px]">
              {/* Header with status filter */}
              <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                    Your Inquiries ({filteredTickets.length})
                  </span>
                </div>

                <div className="flex items-center gap-1 bg-slate-200/60 p-0.5 rounded-xl text-[10px] font-medium">
                  {['all', 'open', 'in_progress', 'closed'].map(st => (
                    <button
                      key={st}
                      onClick={() => setTicketFilter(st)}
                      className={`px-2 py-1 rounded-lg transition-all ${
                        ticketFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {st === 'in_progress' ? 'Active' : st === 'closed' ? 'Closed' : st.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tickets Scroll List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 no-scrollbar">
                {ticketsLoading ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <Loader2 size={20} className="animate-spin text-emerald-600" />
                    <span className="text-xs">Loading tickets...</span>
                  </div>
                ) : filteredTickets.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                      <Ticket size={22} />
                    </div>
                    <p className="text-xs font-medium text-slate-600">No tickets found</p>
                    <p className="text-[11px] text-slate-400">
                      Submit a new ticket or search by ticket reference above.
                    </p>
                    <button
                      onClick={() => setShowNewTicketModal(true)}
                      className="btn-primary py-2 px-4 text-xs font-medium rounded-xl mt-2 cursor-pointer"
                    >
                      + Raise Ticket
                    </button>
                  </div>
                ) : (
                  filteredTickets.map(t => {
                    const isSelected = activeTicket?.id === t.id;
                    const stStyle = TICKET_STATUS_STYLES[t.status] || TICKET_STATUS_STYLES.open;
                    const replyCount = t.replies?.length || 0;

                    return (
                      <button
                        key={t.id}
                        onClick={() => selectTicket(t)}
                        className={`w-full p-4 text-left transition-all flex flex-col gap-1.5 cursor-pointer border-l-4 ${
                          isSelected
                            ? 'bg-emerald-50/50 border-l-emerald-600'
                            : 'hover:bg-slate-50/80 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium text-emerald-800">
                            {t.ticket_number}
                          </span>
                          <span className={`text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full border ${stStyle.bg} ${stStyle.border} ${stStyle.text}`}>
                            {stStyle.label}
                          </span>
                        </div>

                        <h4 className="text-xs font-medium text-slate-900 truncate">
                          {t.subject}
                        </h4>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                          <span className="bg-slate-100 text-slate-600 font-medium px-2 py-0.5 rounded">
                            {t.source ? t.source.replace(/_/g, ' ') : 'Contact'}
                          </span>
                          <span className="flex items-center gap-1 font-medium text-emerald-700">
                            <MessageSquare size={11} /> {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Ticket Conversation & Replies Thread */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[650px]">
              {!activeTicket ? (
                <div className="flex flex-col items-center justify-center h-full p-8 text-center text-slate-400 space-y-3">
                  <div className="w-14 h-14 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <MessageSquare size={26} />
                  </div>
                  <h3 className="text-sm font-medium text-slate-700">Select a Ticket to View Responses</h3>
                  <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                    Click on any ticket from the list or lookup a reference code to view staff replies and send follow-ups.
                  </p>
                </div>
              ) : (
                <>
                  {/* Ticket Header */}
                  <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-emerald-800">
                          {activeTicket.ticket_number}
                        </span>
                        {activeTicket.source && (
                          <span className="text-[10px] font-medium uppercase px-2 py-0.5 rounded-full bg-emerald-100/70 text-emerald-800">
                            {activeTicket.source.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                      <h2 className="text-sm font-medium text-slate-900 mt-0.5">
                        {activeTicket.subject}
                      </h2>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Submitted on {new Date(activeTicket.created_at).toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div>
                      {(() => {
                        const style = TICKET_STATUS_STYLES[activeTicket.status] || TICKET_STATUS_STYLES.open;
                        return (
                          <span className={`text-xs font-medium uppercase tracking-wider px-3 py-1 rounded-xl border ${style.bg} ${style.border} ${style.text}`}>
                            {style.label}
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Conversation Body & Thread */}
                  <div ref={ticketThreadRef} className="flex-1 p-5 overflow-y-auto space-y-4 no-scrollbar">
                    
                    {/* Initial Customer Inquiry Box */}
                    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                        <span>Original Inquiry</span>
                        <span className="text-[10px] text-slate-400 font-normal">
                          {new Date(activeTicket.created_at).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed font-normal whitespace-pre-wrap">
                        {activeTicket.message}
                      </p>
                    </div>

                    {/* Thread Section Divider */}
                    <div className="flex items-center gap-3 pt-2">
                      <div className="h-px bg-slate-200 flex-1" />
                      <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 bg-white px-2">
                        Responses &amp; Staff Updates ({activeTicket.replies?.length || 0})
                      </span>
                      <div className="h-px bg-slate-200 flex-1" />
                    </div>

                    {/* Replies List */}
                    {(!activeTicket.replies || activeTicket.replies.length === 0) ? (
                      <div className="p-6 bg-emerald-50/40 border border-emerald-100 rounded-2xl text-center space-y-2">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                          <Clock size={18} />
                        </div>
                        <h4 className="text-xs font-medium text-emerald-900">Waiting for Operations Desk Review</h4>
                        <p className="text-[11px] text-emerald-700 max-w-md mx-auto">
                          Our support staff has logged your ticket and is preparing a response. Standard response time is under 2 hours.
                        </p>
                      </div>
                    ) : (
                      activeTicket.replies.map((reply) => {
                        const isStaff = Boolean(reply.is_staff_reply);

                        return (
                          <div
                            key={reply.id}
                            className={`p-4 rounded-2xl text-xs space-y-1.5 shadow-xs ${
                              isStaff
                                ? 'bg-gradient-to-br from-[#F2FAF3] to-[#E5F5E7] border border-[#BCE4C2] text-slate-900 ml-4 sm:ml-8'
                                : 'bg-white border border-slate-200/80 text-slate-900 mr-4 sm:mr-8'
                            }`}
                          >
                            <div className="flex items-center justify-between pb-1 border-b border-black/5">
                              <div className="flex items-center gap-2">
                                <span className={`text-xs font-semibold ${isStaff ? 'text-emerald-900' : 'text-slate-800'}`}>
                                  {isStaff ? '👤 UniEx Staff Desk' : 'You (Customer)'}
                                </span>
                                {isStaff && (
                                  <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                    Official Response
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-slate-500 font-normal">
                                {new Date(reply.created_at).toLocaleString('en-IN')}
                              </span>
                            </div>

                            <p className="text-xs leading-relaxed whitespace-pre-wrap font-normal pt-1">
                              {reply.message}
                            </p>
                          </div>
                        );
                      })
                    )}

                  </div>

                  {/* Customer Reply Composer or Closed Notice */}
                  {(activeTicket.status === 'closed' || activeTicket.status === 'resolved') ? (
                    <div className="p-4 bg-slate-50 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                      <div className="flex items-center gap-3 text-xs text-slate-600 font-normal">
                        <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                          <CheckCircle2 size={16} />
                        </div>
                        <div>
                          <p className="font-medium text-slate-800">This support ticket is closed &amp; resolved.</p>
                          <p className="text-[11px] text-slate-500">
                            The inquiry has been finalized. If you need further assistance, please open a new ticket.
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => setShowNewTicketModal(true)}
                        className="btn-primary px-4 py-2 text-xs font-medium shrink-0 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Plus size={14} /> New Ticket
                      </button>
                    </div>
                  ) : (
                    <>
                      <form onSubmit={handleSendTicketReply} className="p-3.5 bg-slate-50 border-t border-slate-200/80 flex items-end gap-2">
                        <textarea
                          required
                          value={customerReply}
                          onChange={e => setCustomerReply(e.target.value)}
                          placeholder="Type your reply or additional details for the support team..."
                          rows={2}
                          className="flex-1 bg-white border border-slate-200 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 rounded-2xl p-3 text-xs text-slate-800 placeholder:text-slate-400 resize-none outline-none font-normal"
                        />
                        <button
                          type="submit"
                          disabled={sendingReply || !customerReply.trim()}
                          className="btn-primary h-11 px-5 rounded-2xl flex items-center justify-center gap-1.5 shadow-xs shrink-0 disabled:opacity-50 cursor-pointer"
                        >
                          {sendingReply ? <Loader2 size={16} className="animate-spin" /> : <Send size={14} />}
                          <span className="text-xs font-medium">Reply</span>
                        </button>
                      </form>
                      {replyError && (
                        <div className="px-4 py-1.5 bg-red-50 text-[11px] text-red-600 border-t border-red-100">
                          {replyError}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ─── TAB 2: LIVE CHAT & AI BOT ─────────────────────────────────────── */}
      {mainTab === 'live' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column: Live Conversation List */}
          <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[650px]">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-800 uppercase tracking-wider">
                  Live Conversations
                </span>
                <span className="text-[10px] font-medium bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded-full">
                  {conversations.length}
                </span>
              </div>
              <button
                onClick={() => setShowNewLiveModal(true)}
                className="btn-primary px-3 py-1.5 text-xs rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> New Chat
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100/80 no-scrollbar">
              {liveLoading ? (
                <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                  <Loader2 size={20} className="animate-spin text-emerald-600" />
                  <span className="text-xs">Loading conversations...</span>
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-8 text-center text-slate-400 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                    <Headphones size={22} />
                  </div>
                  <p className="text-xs font-medium text-slate-600">No active chats yet</p>
                  <p className="text-[11px] text-slate-400">
                    Click &ldquo;New Chat&rdquo; or pick a quick starter prompt on the right.
                  </p>
                </div>
              ) : (
                conversations.map((conv) => {
                  const isActive = conv.id === activeLiveId;
                  const style = LIVE_STATUS_STYLES[conv.status] || LIVE_STATUS_STYLES.open;

                  return (
                    <button
                      key={conv.id}
                      onClick={() => openConversation(conv.id)}
                      className={`w-full p-4 text-left transition-all flex flex-col gap-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50/50 border-l-4 border-l-emerald-600'
                          : 'hover:bg-slate-50/80 border-l-4 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-medium truncate ${isActive ? 'text-emerald-900' : 'text-slate-900'}`}>
                          {conv.subject || `Conversation #${conv.id}`}
                        </span>
                        {conv.unread_count > 0 && (
                          <span className="bg-emerald-600 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full">
                            {conv.unread_count}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium uppercase tracking-wider ${style.bg} ${style.border} ${style.text}`}>
                          {style.label}
                        </span>
                        <span>{new Date(conv.last_message_at || conv.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Live Chat Messenger */}
          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col h-[650px]">
            {!activeLiveId ? (
              <div className="p-8 h-full flex flex-col items-center justify-center text-center space-y-6">
                <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Bot size={32} />
                </div>
                <div>
                  <h3 className="text-lg font-medium text-slate-900">How can we assist you today?</h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    Select a quick prompt below to start an instant live chat with our AI agent and operations desk.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl w-full text-left">
                  {QUICK_STARTERS.map(({ icon: Icon, title, desc, prompt }) => (
                    <button
                      key={title}
                      onClick={() => sendLiveMessage(prompt)}
                      className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/50 hover:bg-emerald-50/60 hover:border-emerald-300 transition-all text-left flex items-start gap-3 cursor-pointer group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white text-emerald-700 border border-slate-200 group-hover:border-emerald-300 flex items-center justify-center shrink-0">
                        <Icon size={16} />
                      </div>
                      <div>
                        <h4 className="text-xs font-medium text-slate-900 group-hover:text-emerald-900">{title}</h4>
                        <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (() => {
                const currentConv = conversations.find(c => c.id === activeLiveId);
                const currentStatus = activeLiveDetail?.status || currentConv?.status || 'open';
                const isLiveResolvedOrClosed = currentStatus === 'resolved' || currentStatus === 'closed';

                return (
                  <>
                    {/* Live Header */}
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                      <div>
                        <h3 className="text-xs font-medium text-slate-900">
                          {activeLiveDetail?.subject || currentConv?.subject || `Conversation #${activeLiveId}`}
                        </h3>
                        {isLiveResolvedOrClosed ? (
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-medium">
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                            Conversation Resolved &amp; Closed
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[10px] text-emerald-600 font-medium">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            Live Agent Active
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={loadLiveList} className="btn-secondary py-1.5 px-3 text-xs rounded-xl">
                          <RefreshCw size={12} /> Refresh
                        </button>
                        {isLiveResolvedOrClosed && (
                          <button
                            onClick={() => setShowNewLiveModal(true)}
                            className="btn-primary py-1.5 px-3 text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={12} /> New Chat
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Messages Body */}
                    <div ref={scrollRef} className="flex-1 p-4 overflow-y-auto space-y-3 no-scrollbar">
                      {liveMessages.map(m => {
                        const senderRole = (m as any).sender_type || m.sender_role || 'customer';
                        const isCustomer = senderRole === 'customer' || (!m.is_staff && senderRole !== 'bot' && senderRole !== 'agent');
                        const isBot = senderRole === 'bot' || senderRole === 'system';

                        return (
                          <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}>
                            <div className={`p-3.5 rounded-2xl text-xs max-w-md ${
                              isCustomer
                                ? 'bg-emerald-700 text-white'
                                : isBot
                                ? 'bg-indigo-50 border border-indigo-100 text-indigo-950'
                                : 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                            }`}>
                              {!isCustomer && (
                                <div className="text-[10px] font-medium uppercase pb-1 mb-1 border-b border-black/5 opacity-75">
                                  {isBot ? '🤖 AI Assistant' : '👤 Support Staff'}
                                </div>
                              )}
                              <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                            </div>
                            <span className="text-[9px] text-slate-400 mt-1">
                              {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Live Composer or Closed Notice */}
                    {isLiveResolvedOrClosed ? (
                      <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                        <div className="flex items-center gap-3 text-xs text-slate-600 font-normal">
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                            <CheckCircle2 size={16} />
                          </div>
                          <div>
                            <p className="font-medium text-slate-800">This live chat is resolved &amp; closed.</p>
                            <p className="text-[11px] text-slate-500">
                              Messaging is disabled for this conversation. Please start a new chat if you have further inquiries.
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => setShowNewLiveModal(true)}
                          className="btn-primary px-4 py-2 text-xs font-medium shrink-0 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Plus size={14} /> Start New Chat
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-end gap-2">
                        <textarea
                          value={liveDraft}
                          onChange={e => setLiveDraft(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              sendLiveMessage();
                            }
                          }}
                          placeholder="Type your message... (Enter to send)"
                          rows={2}
                          className="flex-1 bg-white border border-slate-200 focus:border-emerald-600 rounded-2xl p-3 text-xs text-slate-800 resize-none outline-none font-normal"
                        />
                        <button
                          onClick={() => sendLiveMessage()}
                          disabled={liveSending || !liveDraft.trim()}
                          className="btn-primary h-11 px-4 rounded-2xl flex items-center justify-center shadow-xs shrink-0 disabled:opacity-50 cursor-pointer"
                        >
                          {liveSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
          </div>

        </div>
      )}

      {/* ─── MODAL: NEW TICKET ──────────────────────────────────────────────── */}
      {showNewTicketModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Ticket size={16} />
                </div>
                <h3 className="text-base font-medium text-slate-900">Submit New Support Ticket</h3>
              </div>
              <button
                onClick={() => setShowNewTicketModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {newTicketError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs font-medium text-red-700">
                <AlertCircle size={14} className="shrink-0 text-red-500" />
                <span>{newTicketError}</span>
              </div>
            )}

            <form onSubmit={handleCreateTicket} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject / AWB Number *</label>
                <input
                  required
                  type="text"
                  value={newTicketSubject}
                  onChange={e => setNewTicketSubject(e.target.value)}
                  placeholder="e.g. Query on parcel AWB-260920-..."
                  className="w-full bg-slate-50 border border-slate-200 focus:border-emerald-600 rounded-xl p-2.5 text-xs text-slate-800 outline-none font-normal"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={newTicketCategory}
                  onChange={e => setNewTicketCategory(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-emerald-600 rounded-xl p-2.5 text-xs text-slate-800 outline-none font-normal"
                >
                  <option value="general">General Query</option>
                  <option value="tracking">Tracking &amp; Transit</option>
                  <option value="pickup">Pickup Issue</option>
                  <option value="pricing">Rates &amp; Billing</option>
                  <option value="customs">Customs Clearance</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
                <textarea
                  required
                  rows={4}
                  value={newTicketMessage}
                  onChange={e => setNewTicketMessage(e.target.value)}
                  placeholder="Describe your inquiry or issue in detail..."
                  className="w-full bg-slate-50 border border-slate-200 focus:border-emerald-600 rounded-xl p-2.5 text-xs text-slate-800 outline-none resize-none font-normal"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewTicketModal(false)}
                  className="btn-secondary px-4 py-2 text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingTicket || !newTicketMessage.trim()}
                  className="btn-primary px-5 py-2 text-xs rounded-xl flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {creatingTicket ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Submit Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: NEW LIVE CHAT ────────────────────────────────────────────── */}
      {showNewLiveModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-brand/10 text-brand flex items-center justify-center">
                  <MessageSquare size={16} />
                </div>
                <h3 className="text-base font-medium text-slate-900">Start New Live Conversation</h3>
              </div>
              <button
                onClick={() => setShowNewLiveModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {newLiveModalError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs font-medium text-red-700">
                <AlertCircle size={14} className="shrink-0 text-red-500" />
                <span>{newLiveModalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateNewConversation} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Topic / Subject (Optional)
                </label>
                <input
                  type="text"
                  value={newLiveSubject}
                  onChange={e => setNewLiveSubject(e.target.value)}
                  placeholder="e.g. Shipment status, UK delivery inquiry"
                  className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-2.5 text-xs text-slate-800 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Message / Question *
                </label>
                <textarea
                  required
                  value={newLiveInitialMsg}
                  onChange={e => setNewLiveInitialMsg(e.target.value)}
                  placeholder="Type your question or enter your AWB number..."
                  rows={4}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-2.5 text-xs text-slate-800 outline-none resize-none font-normal"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewLiveModal(false)}
                  className="btn-secondary px-4 py-2 text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLiveConv || !newLiveInitialMsg.trim()}
                  className="btn-primary px-5 py-2 text-xs rounded-xl flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {creatingLiveConv ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Start Chat</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
      <Footer />
    </div>
  );
}

export default function SupportPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 size={24} className="animate-spin text-emerald-600" />
      </div>
    }>
      <SupportContent />
    </Suspense>
  );
}
