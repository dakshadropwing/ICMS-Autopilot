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
  Headphones, RefreshCw, Send, Loader2, CheckCircle2, Circle, Wifi, WifiOff, User as UserIcon, AlertCircle,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';

const STATUS_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  open: { bg: 'var(--warning-bg)', border: 'var(--warning-border)', text: 'var(--warning-text)' },
  pending: { bg: 'var(--info-bg)', border: 'var(--info-border)', text: 'var(--info-text)' },
  resolved: { bg: 'var(--success-bg)', border: 'var(--success-border)', text: 'var(--success-text)' },
  closed: { bg: 'var(--surface-subtle)', border: 'var(--border)', text: 'var(--text-3)' },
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

  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = filter === 'inbox'
        ? await liveSupportApi.inbox()
        : await liveSupportApi.listConversations();
      setConversations(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load conversations');
    } finally { setLoading(false); }
  }, [filter]);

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
  }, [closeSocket]);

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

  const changeStatus = useCallback(async (status: 'open' | 'pending' | 'resolved' | 'closed') => {
    if (activeId == null) return;
    try {
      const updated = await liveSupportApi.setStatus(activeId, status);
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, status: updated.status } : c));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update status');
    }
  }, [activeId]);

  const active = conversations.find(c => c.id === activeId) || null;

  return (
    <div className="space-y-5">
      <PageIntro
        icon={Headphones}
        title="Live Support"
        description="Chat with customers in real time over WebSocket, review conversation history, and update ticket status as issues are resolved."
        stat={`${conversations.length} conversations`}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-1)' }}>Live Support</h1>
          <p style={{ fontSize: 14, color: 'var(--text-3)', marginTop: 4 }}>Real-time platform support conversations</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <>
            <div style={{ display: 'flex', borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border)' }}>
              {(['inbox', 'all'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className="btn btn-sm"
                  style={{
                    borderRadius: 0, border: 'none',
                    background: filter === f ? 'var(--accent)' : 'transparent',
                    color: filter === f ? '#fff' : 'var(--text-2)',
                    textTransform: 'capitalize',
                  }}
                >{f}</button>
              ))}
            </div>
            <button onClick={loadList} className="btn btn-secondary"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh</button>
          </>
        </div>
      </div>

      {error && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'var(--danger-bg, #fef2f2)', border: '1px solid var(--danger-border, #fecaca)',
          color: 'var(--danger-text, #991b1b)', padding: '10px 14px', borderRadius: 8,
          marginBottom: 16, fontSize: 13, fontWeight: 500
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <button onClick={loadList} className="btn btn-sm btn-secondary" style={{ marginLeft: 12 }}>
            <RefreshCw size={12} style={{ marginRight: 4 }} /> Retry
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'stretch', minHeight: 560 }}>
        {/* Conversation list */}
        <div className="panel overflow-hidden" style={{ display: 'flex', flexDirection: 'column', maxHeight: 640 }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)', fontSize: 11, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {filter === 'inbox' ? 'Awaiting response' : 'All conversations'} · {conversations.length}
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {loading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}><Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-4)' }} /></div>
            ) : conversations.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center', color: 'var(--text-4)' }}>
                <Headphones size={32} style={{ marginBottom: 16, opacity: 0.5 }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)' }}>No conversations</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>{filter === 'inbox' ? 'The inbox is clear.' : 'No conversations yet.'}</div>
              </div>
            ) : conversations.map(c => {
              const sc = STATUS_COLORS[c.status] || STATUS_COLORS.open;
              return (
                <button
                  key={c.id}
                  onClick={() => openConversation(c.id)}
                  style={{
                    width: '100%', textAlign: 'left', display: 'block', padding: '12px 16px',
                    borderBottom: '1px solid var(--border)', cursor: 'pointer', border: 'none',
                    borderLeft: c.id === activeId ? '2px solid var(--accent)' : '2px solid transparent',
                    background: c.id === activeId ? 'var(--surface-subtle)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.subject || `Conversation #${c.id}`}
                    </span>
                    {c.unread_count > 0 && (
                      <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--accent)', color: '#fff', padding: '1px 6px', borderRadius: 10 }}>{c.unread_count}</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 5 }}>
                    {c.requester_email || `User #${c.requester_id}`} · {c.last_message_preview || '—'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 10, background: sc.bg, border: `1px solid ${sc.border}`, color: sc.text, textTransform: 'uppercase' }}>{c.status}</span>
                    {c.priority !== 'normal' && <span style={{ fontSize: 10, color: 'var(--text-4)', textTransform: 'uppercase' }}>{c.priority}</span>}
                    <span style={{ fontSize: 10, color: 'var(--text-4)', marginLeft: 'auto' }}>{new Date(c.last_message_at).toLocaleString()}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Thread */}
        <div className="panel overflow-hidden" style={{ display: 'flex', flexDirection: 'column', maxHeight: 640 }}>
          {!active ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center', color: 'var(--text-4)' }}>
                <Headphones size={32} style={{ marginBottom: 16, opacity: 0.5 }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)' }}>Select a conversation</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>Choose a conversation to view and respond.</div>
              </div>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {active.subject || `Conversation #${active.id}`}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{active.requester_email || `User #${active.requester_id}`}{active.tenant_id ? ` · Tenant #${active.tenant_id}` : ''}</div>
                </div>
                <span title={connected ? 'Live connection active' : 'Offline — messages sent via REST'} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: connected ? 'var(--success-text)' : 'var(--text-4)' }}>
                  {connected ? <Wifi size={13} /> : <WifiOff size={13} />}{connected ? 'Live' : 'Offline'}
                </span>
                <select
                  value={active.status}
                  onChange={e => changeStatus(e.target.value as 'open' | 'pending' | 'resolved' | 'closed')}
                  className="input"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                >
                  <option value="open">Open</option>
                  <option value="pending">Pending</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>

              {/* Messages */}
              <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg)' }}>
                {loadingThread ? (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}><Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-4)' }} /></div>
                ) : messages.map(m => {
                  const mine = user ? m.sender_id === (user as { id?: number }).id : m.is_staff;
                  return (
                    <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                      <div style={{
                        maxWidth: '72%', padding: '8px 12px', borderRadius: 12,
                        background: mine ? 'var(--accent)' : 'var(--surface)',
                        color: mine ? '#fff' : 'var(--text-1)',
                        border: mine ? 'none' : '1px solid var(--border)',
                        fontSize: 13, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                      }}>
                        {m.body}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-4)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                        {m.is_staff ? <Headphones size={9} /> : <UserIcon size={9} />}
                        {m.sender_name || m.sender_email || m.sender_role} · {new Date(m.created_at).toLocaleTimeString()}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Composer */}
              <div style={{ borderTop: '1px solid var(--border)', padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <textarea
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  placeholder="Type a reply…  (Enter to send, Shift+Enter for newline)"
                  rows={2}
                  className="input"
                  style={{ flex: 1, resize: 'none', fontFamily: 'inherit' }}
                />
                <button onClick={send} disabled={sending || !draft.trim()} className="btn btn-primary" style={{ height: 38 }}>
                  {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
