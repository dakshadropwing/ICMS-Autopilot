'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  tenantLiveSupportApi as liveSupportApi,
  tenantSupportWsUrl as supportWsUrl,
  type LiveConversation,
  type LiveMessage,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Headphones, RefreshCw, Send, Loader2, User as UserIcon, AlertCircle,
  CheckCircle2, MessageSquare, Clock, Bot, Lock
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { motion, AnimatePresence } from 'framer-motion';

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  open: { bg: 'bg-[var(--brand-light)]/80', text: 'text-[var(--brand-hover)]', dot: 'bg-[var(--brand-primary)]' },
  pending: { bg: 'bg-amber-50 dark:bg-amber-500/10', text: 'text-amber-800 dark:text-amber-300', dot: 'bg-amber-500' },
  resolved: { bg: 'bg-emerald-100/80', text: 'text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  closed: { bg: 'bg-gray-100 dark:bg-white/5', text: 'text-gray-600 dark:text-slate-400', dot: 'bg-gray-400' },
};

export default function LiveSupportPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<LiveConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'inbox' | 'all'>('inbox');

  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [connected, setConnected] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = filter === 'inbox'
        ? await liveSupportApi.inbox()
        : await liveSupportApi.listConversations();
      setConversations(data || []);
      if (data && data.length > 0 && activeId === null) {
        openConversation(data[0].id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load conversations');
    } finally { setLoading(false); }
  }, [filter, activeId]);

  useEffect(() => { loadList(); }, [loadList]);

  // Auto-scroll to newest message.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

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
    setLoadingThread(true); setError('');
    try {
      const detail = await liveSupportApi.getConversation(id);
      setMessages(detail.messages || []);
      // Reflect the read/unread reset in the list.
      setConversations(prev => prev.map(c => c.id === id ? { ...c, unread_count: 0 } : c));

      // Open the realtime socket.
      const ws = new WebSocket(supportWsUrl(id));
      wsRef.current = ws;
      ws.onopen = () => setConnected(true);
      ws.onclose = () => setConnected(false);
      ws.onerror = () => setConnected(false);
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'message' && data.message) {
            setMessages(prev => prev.some(m => m.id === data.message.id) ? prev : [...prev, data.message]);
          } else if (data.type === 'status') {
            setConversations(prev => prev.map(c => c.id === id ? { ...c, status: data.status } : c));
          }
        } catch { /* ignore malformed frames */ }
      };
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to open conversation');
    } finally { setLoadingThread(false); }
  }, [closeSocket, activeId]);

  // Tidy up the socket on unmount.
  useEffect(() => () => closeSocket(), [closeSocket]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || activeId == null) return;
    setSending(true);
    const ws = wsRef.current;
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'message', body: text }));
        setDraft('');
      } else {
        // Fallback to REST; the response is the persisted message.
        const msg = await liveSupportApi.sendMessage(activeId, text);
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        setDraft('');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to send message');
    } finally { setSending(false); }
  }, [draft, activeId]);

  const markResolved = useCallback(async () => {
    if (activeId == null) return;
    setUpdatingStatus(true);
    try {
      const updated = await liveSupportApi.setStatus(activeId, 'resolved');
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, status: updated.status } : c));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to mark as resolved');
    } finally {
      setUpdatingStatus(false);
    }
  }, [activeId]);

  const active = conversations.find(c => c.id === activeId) || null;
  const isResolvedOrClosed = active ? (active.status === 'resolved' || active.status === 'closed') : false;

  const customerDisplayName = active?.customer_name || active?.requester_name || 'Customer';
  const customerEmail = active?.customer_email || active?.requester_email || '';

  return (
    <div className="flex flex-col h-[calc(100vh-90px)]">
      <div className="shrink-0 mb-4">
        <PageIntro
          icon={MessageSquare}
          title="Customer Live Support"
          description="Real-time multi-tenant live support desk synced directly with customer portal."
          actions={
            <div className="flex items-center gap-3">
              <div className="flex bg-gray-100 dark:bg-white/5 p-1 rounded-xl border border-gray-200 dark:border-white/10 backdrop-blur">
                {(['inbox', 'all'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
                      filter === f ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-hover)] shadow-sm ring-1 ring-black/5' : 'text-gray-500 dark:text-slate-400 hover:text-gray-800 hover:bg-gray-50 dark:hover:bg-white/5'
                    }`}
                  >
                    {f === 'inbox' ? 'Inbox' : 'All'}
                  </button>
                ))}
              </div>
              <button 
                onClick={loadList} 
                className="border border-slate-200 dark:border-white/10 rounded-lg shadow-sm bg-white dark:bg-[var(--bg-card)] flex items-center gap-2 px-3 py-2 /60 backdrop-blur text-xs font-bold text-gray-700 dark:text-slate-300 hover: hover: transition-all"
                title="Refresh conversations list"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin text-[var(--brand-hover)]' : ''} />
              </button>
            </div>
          }
        />

        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: -10, height: 0 }} 
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 flex items-center justify-between bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300 px-4 py-3 rounded-2xl shadow-sm"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertCircle size={16} className="text-red-600 dark:text-red-400" />
                <span>{error}</span>
              </div>
              <button onClick={loadList} className="text-xs font-bold text-red-700 dark:text-red-300 hover:text-red-900 px-3 py-1 bg-red-100 rounded-lg transition-colors">
                Retry
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 min-h-0">
        
        {/* Sidebar: Conversation List */}
        <div className="premium-bezel flex flex-col /40 ,0,0,0.02)] overflow-hidden relative">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]/40 backdrop-blur-sm flex justify-between items-center z-10">
            <span className="text-xs font-black text-gray-800 uppercase tracking-widest">
              {filter === 'inbox' ? 'Awaiting Response' : 'Conversations'}
            </span>
            <span className="bg-[var(--brand-light)] text-[var(--brand-hover)] text-[10px] font-black px-2 py-0.5 rounded-full">{conversations.length}</span>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar relative z-0">
            {loading ? (
              <div className="flex justify-center items-center h-full"><Loader2 size={24} className="animate-spin text-gray-400 dark:text-slate-500" /></div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-6 text-gray-400 dark:text-slate-500">
                <div className="w-12 h-12 bg-white dark:bg-[var(--bg-card)] rounded-2xl flex items-center justify-center shadow-sm mb-3">
                  <CheckCircle2 size={20} className="text-emerald-500" />
                </div>
                <div className="text-sm font-bold text-gray-800">Inbox Zero!</div>
                <div className="text-xs mt-1">You have no active conversations.</div>
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {conversations.map((c) => {
                  const sc = STATUS_COLORS[c.status] || STATUS_COLORS.open;
                  const isActive = c.id === activeId;
                  const cName = c.customer_name || c.requester_name || `Customer #${c.id}`;
                  
                  return (
                    <motion.button
                      key={c.id}
                      onClick={() => openConversation(c.id)}
                      whileHover={{ scale: 0.98, x: 2 }}
                      whileTap={{ scale: 0.96 }}
                      className={`w-full text-left flex flex-col p-4 rounded-2xl transition-all duration-200 border ${
                        isActive 
                          ? 'bg-white dark:bg-[var(--bg-card)] border-[var(--brand-hover)] shadow-[0_4px_12px_rgb(0,0,0,0.04)] ring-1 ring-[var(--brand-hover)]' 
                          : 'bg-transparent border-transparent hover:bg-white/60 hover:shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 gap-2">
                        <span className={`text-sm font-extrabold truncate ${isActive ? 'text-[var(--brand-hover)]' : 'text-gray-900 dark:text-white'}`}>
                          {c.subject || `Conversation #${c.id}`}
                        </span>
                        {c.unread_count > 0 && (
                          <motion.span 
                            initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className="shrink-0 bg-[var(--brand-primary)] text-white text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-sm"
                          >
                            {c.unread_count}
                          </motion.span>
                        )}
                      </div>

                      <div className="text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                        <UserIcon size={11} className="text-gray-400 dark:text-slate-500" />
                        <span className="truncate">{cName}</span>
                      </div>
                      
                      <div className="text-xs text-gray-500 dark:text-slate-400 truncate mb-3 font-medium">
                        {c.last_message_preview || 'No messages yet'}
                      </div>
                      
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${sc.bg} ${sc.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {c.status}
                          </span>
                          {c.priority && c.priority !== 'normal' && (
                            <span className="text-[10px] font-bold text-red-500 bg-red-50 dark:bg-red-500/10 px-2 py-0.5 rounded-lg uppercase tracking-wider">
                              {c.priority}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-semibold text-gray-400 dark:text-slate-500 flex items-center gap-1">
                          <Clock size={10} />
                          {new Date(c.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Thread Area */}
        <div className="premium-bezel flex flex-col ,0,0,0.03)] overflow-hidden relative">
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <motion.div 
                initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }}
                className="w-20 h-20 bg-[var(--brand-light)]/50 rounded-[2rem] flex items-center justify-center mb-6 shadow-inner border border-white"
              >
                <MessageSquare size={32} className="text-[var(--brand-hover)]" strokeWidth={1.5} />
              </motion.div>
              <h3 className="text-lg font-black text-gray-900 dark:text-white mb-2">No Conversation Selected</h3>
              <p className="text-sm text-gray-500 dark:text-slate-400 max-w-sm">Choose a conversation from the sidebar to view the thread and respond to the customer.</p>
            </div>
          ) : (
            <>
              {/* Active Thread Header */}
              <div className="px-6 py-4 border-b border-gray-100 dark:border-white/10 flex items-center justify-between bg-white dark:bg-[var(--bg-card)]/95 backdrop-blur-md z-10 shadow-xs relative">
                <div className="flex items-center gap-3.5">
                  {/* Customer Avatar Icon with proper contrast */}
                  <div className="w-10 h-10 bg-emerald-100 text-emerald-800 dark:text-emerald-300 rounded-2xl flex items-center justify-center shadow-xs border border-emerald-200 dark:border-emerald-500/30">
                    <UserIcon size={20} className="text-emerald-700 dark:text-emerald-300" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-gray-900 dark:text-white">
                        {active.subject || `Conversation #${active.id}`}
                      </h3>
                      {isResolvedOrClosed && (
                        <span className="bg-emerald-100 text-emerald-800 dark:text-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                          Closed
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold text-gray-500 dark:text-slate-400 flex items-center gap-2.5 mt-0.5">
                      <span className="text-gray-900 dark:text-white font-bold">{customerDisplayName}</span>
                      {customerEmail && <span className="text-gray-400 dark:text-slate-500">({customerEmail})</span>}
                      {active.tenant_id && <span className="bg-gray-100 dark:bg-white/5 px-1.5 py-0.5 rounded text-gray-600 dark:text-slate-400 font-medium">Tenant #{active.tenant_id}</span>}
                      
                      <div className="flex items-center gap-1.5">
                        <span className="relative flex h-2 w-2">
                          {connected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
                          <span className={`relative inline-flex rounded-full h-2 w-2 ${connected ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-white/10'}`}></span>
                        </span>
                        <span className={connected ? 'text-emerald-600 font-bold' : 'text-gray-400 dark:text-slate-500'}>{connected ? 'Live Sync' : 'REST'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RESOLVED ACTION BUTTON */}
                <div>
                  {isResolvedOrClosed ? (
                    <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-black uppercase tracking-wider shadow-xs select-none">
                      <CheckCircle2 size={15} className="text-emerald-600" />
                      <span>Resolved</span>
                    </div>
                  ) : (
                    <button
                      onClick={markResolved}
                      disabled={updatingStatus}
                      className="flex items-center gap-1.5 px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] active:scale-95 text-white rounded-xl text-xs font-black transition-all shadow-sm hover:shadow disabled:opacity-50 cursor-pointer"
                      title="Mark this conversation as resolved and close the chat thread"
                    >
                      {updatingStatus ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      <span>Resolved</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Chat Thread */}
              <div 
                ref={scrollRef} 
                className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50 dark:bg-white/5 scroll-smooth relative"
                style={{ backgroundImage: 'radial-gradient(circle at 100% 100%, #f1f5f9 0, transparent 40%), radial-gradient(circle at 0% 0%, #f8fafc 0, transparent 40%)' }}
              >
                {loadingThread ? (
                  <div className="flex justify-center items-center h-full"><Loader2 size={24} className="animate-spin text-[var(--brand-hover)]" /></div>
                ) : (
                  messages.map((m, idx) => {
                    const isBot = m.sender_role === 'bot';
                    const mine = user ? m.sender_id === (user as { id?: number }).id && !isBot : m.is_staff && !isBot;
                    return (
                      <motion.div 
                        key={m.id}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.3) }}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-end gap-2.5 max-w-[78%]">
                          {!mine && (
                            <div className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center mb-5 shadow-xs border ${
                              isBot 
                                ? 'bg-indigo-100 text-indigo-700 border-indigo-200' 
                                : 'bg-emerald-100 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                            }`}>
                              {isBot ? <Bot size={14} /> : <UserIcon size={14} />}
                            </div>
                          )}
                          <div 
                            className={`premium-bezel px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${ mine ? 'bg-gradient-to-b from-[var(--brand-primary)] to-[var(--brand-hover)] text-white rounded-br-sm (--brand-tint-border,var(--brand-hover))]/50 ' : isBot ? ' text-indigo-950 rounded-bl-sm ' : ' text-gray-800 rounded-bl-sm ' }`}
                          >
                            {isBot && (
                              <div className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider mb-1 flex items-center gap-1">
                                <Bot size={11} /> UniEx AI Assistant (Automated)
                              </div>
                            )}
                            {m.body}
                          </div>
                        </div>
                        <div className={`text-[10px] font-semibold text-gray-400 dark:text-slate-500 mt-1.5 flex items-center gap-1.5 ${mine ? 'mr-1' : 'ml-10'}`}>
                          {mine ? (
                            <span className="text-[var(--brand-hover)] font-bold">You (Operations Staff)</span>
                          ) : isBot ? (
                            <span className="text-indigo-600 font-bold">AI Bot Assistant</span>
                          ) : (
                            <span className="text-gray-700 dark:text-slate-300 font-bold">{m.sender_name || customerDisplayName}</span>
                          )}
                          <span>·</span>
                          <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </motion.div>
                    );
                  })
                )}
              </div>

              {/* Composer or Resolved Lock Banner */}
              {isResolvedOrClosed ? (
                <div className="p-4 bg-gray-50 dark:bg-white/5 border-t border-gray-100 dark:border-white/10 flex items-center justify-center gap-2 text-xs font-semibold text-gray-500 dark:text-slate-400 select-none">
                  <Lock size={14} className="text-gray-400 dark:text-slate-500" />
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span>This conversation is <strong>Resolved &amp; Closed</strong>. Messaging is disabled for this thread.</span>
                </div>
              ) : (
                <div className="p-4 bg-white dark:bg-[var(--bg-card)] border-t border-gray-100 dark:border-white/10 z-10">
                  <div className="flex items-end gap-3 bg-slate-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 focus-within:border-[var(--brand-hover)] focus-within:ring-4 focus-within:ring-[var(--brand-hover)]/10 rounded-[1.5rem] p-2 transition-all">
                    <textarea
                      value={draft}
                      onChange={e => setDraft(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                      placeholder="Type an operations reply to customer... (Enter to send, Shift+Enter for newline)"
                      rows={1}
                      className="flex-1 max-h-32 min-h-[40px] resize-none bg-transparent border-none focus:outline-none focus:ring-0 text-sm text-gray-800 placeholder:text-gray-400 px-3 py-2.5 font-medium"
                      style={{ overflowY: draft.split('\n').length > 1 ? 'auto' : 'hidden' }}
                    />
                    <motion.button 
                      onClick={send} 
                      disabled={sending || !draft.trim()} 
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      className="w-10 h-10 shrink-0 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-full flex items-center justify-center shadow-md disabled:shadow-none transition-colors cursor-pointer"
                    >
                      {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className="-ml-0.5 mt-0.5" />}
                    </motion.button>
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
