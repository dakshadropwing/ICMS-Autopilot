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
  open: { bg: 'bg-[var(--brand-light,#EAF5EB)]/80', text: 'text-[var(--brand-dark,#1A4A22)]', dot: 'bg-[var(--brand-primary,#2C6E35)]' },
  pending: { bg: 'bg-amber-50', text: 'text-amber-800', dot: 'bg-amber-500' },
  resolved: { bg: 'bg-emerald-100/80', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  closed: { bg: 'bg-gray-100/80', text: 'text-gray-600', dot: 'bg-gray-400' },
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
          tag="COMMUNICATIONS"
          title="Customer Live Support"
          description="Real-time multi-tenant live support desk synced directly with customer portal."
          actions={
            <div className="flex items-center gap-3">
              <div className="flex bg-gray-100/80 p-1 rounded-xl border border-gray-200/50 backdrop-blur">
                {(['inbox', 'all'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
                      filter === f ? 'bg-white text-[var(--brand-dark,#1A4A22)] shadow-sm ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
                    }`}
                  >
                    {f === 'inbox' ? 'Inbox' : 'All'}
                  </button>
                ))}
              </div>
              <button 
                onClick={loadList} 
                className="flex items-center gap-2 px-3 py-2 bg-white/60 backdrop-blur border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-white hover:shadow-sm transition-all"
                title="Refresh conversations list"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin text-[var(--brand-dark,#1A4A22)]' : ''} />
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
              className="mt-4 flex items-center justify-between bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-2xl shadow-sm"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertCircle size={16} className="text-red-600" />
                <span>{error}</span>
              </div>
              <button onClick={loadList} className="text-xs font-bold text-red-700 hover:text-red-900 px-3 py-1 bg-red-100 rounded-lg transition-colors">
                Retry
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 min-h-0">
        
        {/* Sidebar: Conversation List */}
        <div className="flex flex-col bg-white/40 backdrop-blur-xl border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.02)] rounded-3xl overflow-hidden relative">
          <div className="px-5 py-4 border-b border-gray-100/50 bg-white/40 backdrop-blur-sm flex justify-between items-center z-10">
            <span className="text-xs font-black text-gray-800 uppercase tracking-widest">
              {filter === 'inbox' ? 'Awaiting Response' : 'Conversations'}
            </span>
            <span className="bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] text-[10px] font-black px-2 py-0.5 rounded-full">{conversations.length}</span>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar relative z-0">
            {loading ? (
              <div className="flex justify-center items-center h-full"><Loader2 size={24} className="animate-spin text-gray-400" /></div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-6 text-gray-400">
                <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm mb-3">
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
                          ? 'bg-white border-[var(--brand-tint-border,#C6E6C9)] shadow-[0_4px_12px_rgb(0,0,0,0.04)] ring-1 ring-[var(--brand-tint-border,#C6E6C9)]' 
                          : 'bg-transparent border-transparent hover:bg-white/60 hover:shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 gap-2">
                        <span className={`text-sm font-extrabold truncate ${isActive ? 'text-[var(--brand-dark,#1A4A22)]' : 'text-gray-900'}`}>
                          {c.subject || `Conversation #${c.id}`}
                        </span>
                        {c.unread_count > 0 && (
                          <motion.span 
                            initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className="shrink-0 bg-[var(--brand-primary,#2C6E35)] text-white text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-sm"
                          >
                            {c.unread_count}
                          </motion.span>
                        )}
                      </div>

                      <div className="text-[11px] font-bold text-gray-600 mb-1 flex items-center gap-1">
                        <UserIcon size={11} className="text-gray-400" />
                        <span className="truncate">{cName}</span>
                      </div>
                      
                      <div className="text-xs text-gray-500 truncate mb-3 font-medium">
                        {c.last_message_preview || 'No messages yet'}
                      </div>
                      
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${sc.bg} ${sc.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {c.status}
                          </span>
                          {c.priority && c.priority !== 'normal' && (
                            <span className="text-[10px] font-bold text-red-500 bg-red-50 px-2 py-0.5 rounded-lg uppercase tracking-wider">
                              {c.priority}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-semibold text-gray-400 flex items-center gap-1">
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
        <div className="flex flex-col bg-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.03)] border border-gray-100 overflow-hidden relative">
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <motion.div 
                initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }}
                className="w-20 h-20 bg-[var(--brand-light,#EAF5EB)]/50 rounded-[2rem] flex items-center justify-center mb-6 shadow-inner border border-white"
              >
                <MessageSquare size={32} className="text-[var(--brand-dark,#1A4A22)]" strokeWidth={1.5} />
              </motion.div>
              <h3 className="text-lg font-black text-gray-900 mb-2">No Conversation Selected</h3>
              <p className="text-sm text-gray-500 max-w-sm">Choose a conversation from the sidebar to view the thread and respond to the customer.</p>
            </div>
          ) : (
            <>
              {/* Active Thread Header */}
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-white/95 backdrop-blur-md z-10 shadow-xs relative">
                <div className="flex items-center gap-3.5">
                  {/* Customer Avatar Icon with proper contrast */}
                  <div className="w-10 h-10 bg-emerald-100 text-emerald-800 rounded-2xl flex items-center justify-center shadow-xs border border-emerald-200">
                    <UserIcon size={20} className="text-emerald-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-gray-900">
                        {active.subject || `Conversation #${active.id}`}
                      </h3>
                      {isResolvedOrClosed && (
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                          Closed
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold text-gray-500 flex items-center gap-2.5 mt-0.5">
                      <span className="text-gray-900 font-bold">{customerDisplayName}</span>
                      {customerEmail && <span className="text-gray-400">({customerEmail})</span>}
                      {active.tenant_id && <span className="bg-gray-100 px-1.5 py-0.5 rounded text-gray-600 font-medium">Tenant #{active.tenant_id}</span>}
                      
                      <div className="flex items-center gap-1.5">
                        <span className="relative flex h-2 w-2">
                          {connected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
                          <span className={`relative inline-flex rounded-full h-2 w-2 ${connected ? 'bg-emerald-500' : 'bg-gray-300'}`}></span>
                        </span>
                        <span className={connected ? 'text-emerald-600 font-bold' : 'text-gray-400'}>{connected ? 'Live Sync' : 'REST'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RESOLVED ACTION BUTTON */}
                <div>
                  {isResolvedOrClosed ? (
                    <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-black uppercase tracking-wider shadow-xs select-none">
                      <CheckCircle2 size={15} className="text-emerald-600" />
                      <span>Resolved</span>
                    </div>
                  ) : (
                    <button
                      onClick={markResolved}
                      disabled={updatingStatus}
                      className="flex items-center gap-1.5 px-4 py-2 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] active:scale-95 text-white rounded-xl text-xs font-black transition-all shadow-sm hover:shadow disabled:opacity-50 cursor-pointer"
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
                className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50 scroll-smooth relative"
                style={{ backgroundImage: 'radial-gradient(circle at 100% 100%, #f1f5f9 0, transparent 40%), radial-gradient(circle at 0% 0%, #f8fafc 0, transparent 40%)' }}
              >
                {loadingThread ? (
                  <div className="flex justify-center items-center h-full"><Loader2 size={24} className="animate-spin text-[var(--brand-dark,#1A4A22)]" /></div>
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
                                : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}>
                              {isBot ? <Bot size={14} /> : <UserIcon size={14} />}
                            </div>
                          )}
                          <div 
                            className={`px-4 py-3 text-[13px] leading-relaxed shadow-sm whitespace-pre-wrap break-words ${
                              mine 
                                ? 'bg-gradient-to-b from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)] text-white rounded-2xl rounded-br-sm border border-[var(--brand-tint-border,#C6E6C9)]/50 shadow-blue-900/10' 
                                : isBot
                                ? 'bg-white text-indigo-950 rounded-2xl rounded-bl-sm border border-indigo-100 shadow-indigo-50/50'
                                : 'bg-white text-gray-800 rounded-2xl rounded-bl-sm border border-gray-100 shadow-black/5'
                            }`}
                          >
                            {isBot && (
                              <div className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider mb-1 flex items-center gap-1">
                                <Bot size={11} /> UniEx AI Assistant (Automated)
                              </div>
                            )}
                            {m.body}
                          </div>
                        </div>
                        <div className={`text-[10px] font-semibold text-gray-400 mt-1.5 flex items-center gap-1.5 ${mine ? 'mr-1' : 'ml-10'}`}>
                          {mine ? (
                            <span className="text-[var(--brand-dark,#1A4A22)] font-bold">You (Operations Staff)</span>
                          ) : isBot ? (
                            <span className="text-indigo-600 font-bold">AI Bot Assistant</span>
                          ) : (
                            <span className="text-gray-700 font-bold">{m.sender_name || customerDisplayName}</span>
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
                <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-center gap-2 text-xs font-semibold text-gray-500 select-none">
                  <Lock size={14} className="text-gray-400" />
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span>This conversation is <strong>Resolved &amp; Closed</strong>. Messaging is disabled for this thread.</span>
                </div>
              ) : (
                <div className="p-4 bg-white border-t border-gray-100 z-10">
                  <div className="flex items-end gap-3 bg-slate-50 border border-gray-200 focus-within:border-[var(--brand-tint-border,#C6E6C9)] focus-within:ring-4 focus-within:ring-[var(--brand-tint-border,#C6E6C9)]/10 rounded-[1.5rem] p-2 transition-all">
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
                      className="w-10 h-10 shrink-0 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-full flex items-center justify-center shadow-md disabled:shadow-none transition-colors cursor-pointer"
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
