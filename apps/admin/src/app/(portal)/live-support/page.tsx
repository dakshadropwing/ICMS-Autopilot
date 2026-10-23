'use client';

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  tenantLiveSupportApi as liveSupportApi,
  tenantSupportWsUrl as supportWsUrl,
  type LiveConversation,
  type LiveMessage,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  MessageCircle, RefreshCw, Send, Loader2, User as UserIcon, AlertCircle,
  CheckCircle2, MessageSquare, Clock, Bot, Lock, Search, Sparkles,
  Check, Phone, Mail, RotateCcw, Zap, Flame, ShieldAlert, ChevronLeft
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';
import PageIntro from '../components/PageIntro';
import { IconChip, Tone } from '../components/crm/CrmDashboardPanels';

const STATUS_STYLES: Record<string, { pill: string; dot: string; label: string }> = {
  open: {
    pill: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40',
    dot: 'bg-emerald-500',
    label: 'Open',
  },
  pending: {
    pill: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40',
    dot: 'bg-amber-500',
    label: 'Pending',
  },
  resolved: {
    pill: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800/40',
    dot: 'bg-sky-500',
    label: 'Resolved',
  },
  closed: {
    pill: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700',
    dot: 'bg-zinc-400',
    label: 'Closed',
  },
};

/** Convert simple markdown to plain text for bot messages. */
function renderBotBody(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    // Strip leading bullet characters
    const stripped = line.replace(/^(\s*[-*•]\s*)/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`(.+?)`/g, '$1');
    return (
      <span key={i} className="block">
        {stripped}
      </span>
    );
  });
}

const QUICK_REPLIES = [
  'Hello! We are currently checking with the operations dispatch hub.',
  'Could you please share your consignment AWB tracking number?',
  'Our delivery partner confirmed the parcel is out for delivery today.',
  'Your request has been resolved. Please let us know if you need anything else.',
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

export default function LiveSupportPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<LiveConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>('');
  const [filter, setFilter] = useState<'inbox' | 'open' | 'resolved' | 'all'>('inbox');
  const [searchQ, setSearchQ] = useState('');

  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [connected, setConnected] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* noop */ }
      wsRef.current = null;
    }
    setConnected(false);
  }, []);

  const openConversation = useCallback(async (id: number) => {
    if (activeId === id) return;
    closeSocket();
    setActiveId(id);
    setLoadingThread(true);
    setError('');
    try {
      const detail = await liveSupportApi.getConversation(id);
      setMessages(detail.messages || []);
      // Reset unread count locally in list
      setConversations(prev => prev.map(c => c.id === id ? { ...c, unread_count: 0 } : c));

      // Open WebSocket room
      const ws = new WebSocket(supportWsUrl(id));
      wsRef.current = ws;
      ws.onopen = () => setConnected(true);
      ws.onclose = () => setConnected(false);
      ws.onerror = () => setConnected(false);
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'message' && data.message) {
            // Remove any optimistic placeholder (negative ids) with same body, then add real message
            setMessages(prev => {
              if (prev.some(m => m.id === data.message.id)) return prev;
              const withoutOptimistic = prev.filter(m => !(m.id < 0 && m.body === data.message.body && m.is_staff));
              return [...withoutOptimistic, data.message];
            });
          } else if (data.type === 'status') {
            setConversations(prev => prev.map(c => c.id === id ? { ...c, status: data.status } : c));
          }
        } catch { /* ignore invalid frames */ }
      };
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to open conversation');
    } finally {
      setLoadingThread(false);
    }
  }, [closeSocket, activeId]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = filter === 'inbox'
        ? await liveSupportApi.inbox()
        : await liveSupportApi.listConversations();
      const list = data || [];
      setConversations(list);
      if (list.length > 0 && activeId === null) {
        openConversation(list[0].id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load conversations');
    } finally {
      setLoading(false);
    }
  }, [filter, activeId, openConversation]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Auto-refresh conversation list every 30s so newly raised tickets appear
  // without a manual page reload.
  useEffect(() => {
    const poll = setInterval(() => {
      loadList();
    }, 30000);
    return () => clearInterval(poll);
  }, [loadList]);

  // Clean up socket on unmount
  useEffect(() => () => closeSocket(), [closeSocket]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || activeId == null) return;
    setSending(true);
    setError(null);
    setDraft('');
    // Auto-reopen resolved/closed conversations when staff replies
    const activeConv = conversations.find(c => c.id === activeId);
    if (activeConv && (activeConv.status === 'resolved' || activeConv.status === 'closed')) {
      try { await liveSupportApi.setStatus(activeId, 'open'); } catch { /* ignore */ }
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, status: 'open' } : c));
    }
    const ws = wsRef.current;
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'message', body: text }));
        // Optimistic: add message immediately; server echo replaces it via id dedup
        const optimistic: LiveMessage = {
          id: -Date.now(),
          conversation_id: activeId,
          body: text,
          sender_id: user?.id ?? 0,
          sender_name: user?.full_name || user?.email || 'You',
          sender_role: 'staff',
          is_staff: true,
          attachment_url: null,
          created_at: new Date().toISOString(),
        };
        setMessages(prev => [...prev, optimistic]);
      } else {
        // Fallback to REST API
        const msg = await liveSupportApi.sendMessage(activeId, text);
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
      }
    } catch (e: unknown) {
      setDraft(text); // restore draft on failure
      setError(e instanceof Error ? e.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }, [draft, activeId, user, conversations]);

  const changeStatus = useCallback(async (newStatus: 'open' | 'pending' | 'resolved' | 'closed') => {
    if (activeId == null) return;
    setUpdatingStatus(true);
    try {
      const updated = await liveSupportApi.setStatus(activeId, newStatus);
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, status: updated.status } : c));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : `Failed to update status to ${newStatus}`);
    } finally {
      setUpdatingStatus(false);
    }
  }, [activeId]);

  // Filtered conversations
  const filteredConversations = useMemo(() => {
    return conversations.filter(c => {
      // Tab filter
      if (filter === 'open' && c.status !== 'open' && c.status !== 'pending') return false;
      if (filter === 'resolved' && c.status !== 'resolved' && c.status !== 'closed') return false;
      // Search
      if (searchQ.trim()) {
        const q = searchQ.trim().toLowerCase();
        const name = (c.customer_name || c.requester_name || '').toLowerCase();
        const email = (c.customer_email || c.requester_email || '').toLowerCase();
        const subj = (c.subject || '').toLowerCase();
        const idStr = String(c.id);
        if (!name.includes(q) && !email.includes(q) && !subj.includes(q) && !idStr.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, filter, searchQ]);

  // KPI Calculations
  const activeChatsCount = useMemo(() => {
    return conversations.filter(c => c.status === 'open' || c.status === 'pending').length;
  }, [conversations]);

  const awaitingReplyCount = useMemo(() => {
    return conversations.filter(c => c.unread_count > 0 || c.status === 'open').length;
  }, [conversations]);

  const resolvedCount = useMemo(() => {
    return conversations.filter(c => c.status === 'resolved' || c.status === 'closed').length;
  }, [conversations]);

  const highPriorityCount = useMemo(() => {
    return conversations.filter(c => c.priority === 'high' || c.priority === 'urgent').length;
  }, [conversations]);

  const kpis: { label: string; value: number | string; sub: string; icon: any; tone: Tone }[] = [
    {
      label: 'Active Chats',
      value: activeChatsCount,
      sub: 'Open Customer Threads',
      icon: MessageSquare,
      tone: 'brand',
    },
    {
      label: 'Awaiting Response',
      value: awaitingReplyCount,
      sub: 'Action Required',
      icon: Clock,
      tone: 'amber',
    },
    {
      label: 'Resolved & Closed',
      value: resolvedCount,
      sub: 'Completed Inquiries',
      icon: CheckCircle2,
      tone: 'sky',
    },
    {
      label: 'Escalated / High',
      value: highPriorityCount,
      sub: 'Urgent Attention',
      icon: ShieldAlert,
      tone: 'red',
    },
  ];

  const active = conversations.find(c => c.id === activeId) || null;
  const isResolvedOrClosed = active ? (active.status === 'resolved' || active.status === 'closed') : false;
  const customerDisplayName = active?.customer_name || active?.requester_name || `Customer #${active?.id || ''}`;
  const customerEmail = active?.customer_email || active?.requester_email || '';

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 pb-16 animate-in fade-in duration-200">
      {/* ── Page Header ── */}
      <PageIntro
        icon={MessageCircle}
        title="Customer Live Support Chat"
        description="Real-time multi-tenant live chat console synced with customer portal and rider mobile apps."
        stat={`${activeChatsCount} Active`}
        actions={
          <div className="flex items-center gap-2">
            <div className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              connected
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
            }`}>
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'}`} />
              <span>{connected ? 'WebSocket Live' : 'REST Polling'}</span>
            </div>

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

      {/* Error Banner */}
      {error && (
        <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setError('')}
            className="text-xs underline hover:no-underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ── Contiguous 4-KPI Strip ── */}
      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <li key={kpi.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {kpi.label}
                    </span>
                    <IconChip icon={Icon} tone={kpi.tone} />
                  </span>
                  <span className="mt-2 text-xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                    {kpi.value}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">
                    {kpi.sub}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Two-Pane Chat Workspace ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] min-h-[520px] h-[calc(100dvh-15rem)] grid-rows-[minmax(0,1fr)]">

        {/* ── LEFT PANE: Conversation Drawer ── */}
        <div className={cn("border-r border-[var(--border-soft)] flex-col h-full min-h-0 min-w-0 bg-[var(--bg-card)]", activeId ? "hidden lg:flex" : "flex")}>
          
          {/* Filter & Search Bar */}
          <div className="p-3.5 border-b border-[var(--border-soft)] space-y-3 bg-[var(--bg-surface)]/30">
            {/* Search Input */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Search by customer, email or ID..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
              />
            </div>

            {/* Filter Pills */}
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {(['inbox', 'open', 'resolved', 'all'] as const).map((f) => (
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
                  {f === 'inbox' ? 'Awaiting Response' : f}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-soft)]">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <Loader2 size={22} className="animate-spin text-[var(--brand-primary)]" />
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-56 text-center px-4 text-[var(--text-muted)]">
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center mb-2">
                  <CheckCircle2 size={20} className="text-emerald-500" />
                </div>
                <p className="text-xs font-bold text-[var(--text-primary)]">No conversations found</p>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">No customer messages match this filter.</p>
              </div>
            ) : (
              filteredConversations.map((c) => {
                const isSelected = c.id === activeId;
                const sc = STATUS_STYLES[c.status] || STATUS_STYLES.open;
                const name = c.customer_name || c.requester_name || `Customer #${c.id}`;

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
                    {/* Customer Initials Avatar */}
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      isSelected
                        ? 'bg-[var(--brand-primary)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]'
                    }`}>
                      {initials(name)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {c.subject || `Conversation #${c.id}`}
                        </span>
                        {c.unread_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-[var(--brand-primary)] text-white shrink-0">
                            {c.unread_count}
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-medium text-[var(--text-secondary)] truncate mt-0.5">
                        {name}
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {c.last_message_preview || 'No messages yet'}
                      </div>

                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-[var(--border-soft)]/50">
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${sc.pill}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {sc.label}
                          </span>
                          {c.priority && c.priority !== 'normal' && (
                            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                              {c.priority}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {c.last_message_at ? new Date(c.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ── RIGHT PANE: Chat Stream & Composer ── */}
        <div className={cn("flex-col h-full min-h-0 min-w-0 bg-[var(--bg-surface)]/20", activeId ? "flex" : "hidden lg:flex")}>
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[var(--text-muted)]">
              <div className="w-16 h-16 rounded-2xl bg-[var(--bg-surface)] flex items-center justify-center mb-3">
                <MessageSquare size={28} className="text-[var(--text-muted)]" />
              </div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Select a Conversation</h3>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                Choose a customer thread from the inbox to review messages and respond directly.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-5 py-3.5 border-b border-[var(--border-soft)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="lg:hidden p-1.5 -ml-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] rounded-lg transition-colors cursor-pointer"
                    title="Back to conversations list"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] border border-[var(--brand-primary)]/20 flex items-center justify-center font-bold text-xs shrink-0">
                    {initials(customerDisplayName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {active.subject || `Conversation #${active.id}`}
                      </h3>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${(STATUS_STYLES[active.status] || STATUS_STYLES.open).pill}`}>
                        {(STATUS_STYLES[active.status] || STATUS_STYLES.open).label}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-2 mt-0.5 truncate">
                      <span className="font-semibold text-[var(--text-secondary)]">{customerDisplayName}</span>
                      {customerEmail && <span>· {customerEmail}</span>}
                      {active.tenant_id && <span>· Tenant #{active.tenant_id}</span>}
                    </div>
                  </div>
                </div>

                {/* Status Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  {isResolvedOrClosed ? (
                    <Button
                      variant="outline"
                      onClick={() => changeStatus('open')}
                      disabled={updatingStatus}
                      className="btn-compact h-8 px-3 text-xs font-semibold gap-1.5 cursor-pointer"
                    >
                      <RotateCcw size={13} />
                      <span>Re-open Chat</span>
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      onClick={() => changeStatus('resolved')}
                      disabled={updatingStatus}
                      className="btn-compact h-8 px-3 text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      {updatingStatus ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                      <span>Mark Resolved</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Message Stream */}
              <div
                ref={scrollRef}
                className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 bg-[var(--bg-surface)]/40 scroll-smooth"
              >
                {loadingThread ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 size={24} className="animate-spin text-[var(--brand-primary)]" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center text-xs text-[var(--text-muted)]">
                    <p>No messages in this conversation yet.</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isBot = m.sender_role === 'bot';
                    const mine = user ? m.sender_id === (user as { id?: number }).id && !isBot : m.is_staff && !isBot;

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-end gap-2 max-w-[80%] sm:max-w-[70%]">
                          {!mine && (
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mb-4 border ${
                              isBot
                                ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/40'
                                : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-soft)]'
                            }`}>
                              {isBot ? <Bot size={13} /> : <UserIcon size={13} />}
                            </div>
                          )}

                          <div
                            className={`p-3 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${
                              mine
                                ? 'bg-[var(--brand-primary)] text-white rounded-br-none'
                                : isBot
                                ? 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-800/40 rounded-bl-none'
                                : 'bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-soft)] rounded-bl-none'
                            }`}
                          >
                            {isBot && (
                              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                                <Bot size={11} /> UniEx AI Assistant (Automated)
                              </div>
                            )}
                            {isBot ? renderBotBody(m.body) : m.body}
                          </div>
                        </div>

                        {/* Message Meta Info */}
                        <div className={`text-[10px] font-medium text-[var(--text-muted)] mt-1 flex items-center gap-1.5 ${mine ? 'mr-1' : 'ml-9'}`}>
                          <span>
                            {mine
                              ? 'You (Support Staff)'
                              : isBot
                              ? 'UniEx Bot'
                              : (m.sender_name || customerDisplayName)}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Composer — always visible for staff; resolved shows a banner above input */}
              {isResolvedOrClosed && (
                <div className="px-3.5 pt-2.5 bg-[var(--bg-card)] border-t border-amber-200 flex items-center justify-between gap-3 text-[11px] text-amber-700">
                  <div className="flex items-center gap-1.5">
                    <Lock size={12} />
                    <span>Conversation is <strong>Resolved</strong> — replying will re-open it automatically.</span>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => changeStatus('open')}
                    disabled={updatingStatus}
                    className="btn-compact h-7 px-2.5 text-[10px] font-semibold gap-1 cursor-pointer shrink-0 border-amber-300 text-amber-700 hover:bg-amber-50 dark:bg-amber-500/15"
                  >
                    <RotateCcw size={11} /> Re-open
                  </Button>
                </div>
              )}
              {(
                <div className="p-3.5 bg-[var(--bg-card)] border-t border-[var(--border-soft)] space-y-2 shrink-0">
                  {error && (
                    <div role="alert" className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold">
                      {error}
                    </div>
                  )}
                  {/* Quick Canned Replies */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
                    <span className="text-[var(--text-muted)] font-semibold flex items-center gap-1 shrink-0">
                      <Sparkles size={11} /> Quick:
                    </span>
                    {QUICK_REPLIES.map((qr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDraft(qr)}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-secondary)] whitespace-nowrap transition-colors cursor-pointer text-[10px]"
                      >
                        {qr.slice(0, 32)}…
                      </button>
                    ))}
                  </div>

                  {/* Input Box */}
                  <div className="flex items-end gap-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] focus-within:border-[var(--brand-primary)] rounded-xl p-2 transition-all">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          send();
                        }
                      }}
                      placeholder="Type a response to the customer... (Enter to send, Shift+Enter for new line)"
                      rows={1}
                      className="flex-1 max-h-32 min-h-[38px] resize-none bg-transparent border-none focus:outline-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] px-2 py-2"
                    />
                    <Button
                      type="button"
                      variant="primary"
                      disabled={sending || !draft.trim()}
                      onClick={send}
                      className="btn-compact h-9 px-3.5 text-xs font-bold gap-1 shrink-0 cursor-pointer"
                    >
                      {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                      <span>Send</span>
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

      </div>
    </div>
  );
}
