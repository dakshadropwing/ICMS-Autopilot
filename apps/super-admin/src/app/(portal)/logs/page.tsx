'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { logsApi, logStreamWsUrl, LoggableContainer } from '@/lib/api';
import { Terminal, RefreshCw, Circle, Pause, Play, Trash2, AlertCircle, Loader2, Search, Download } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/ui';

const MAX_LINES = 2000;

function statusColor(status: string): string {
  if (status.startsWith('running')) return 'var(--success-text)';
  if (status.startsWith('restarting')) return 'var(--warning-text, #b45309)';
  return 'var(--error-text)';
}

// High contrast log-level coloring for terminal background (--code-bg: #0B0E14)
type Level = 'all' | 'errors' | 'warnings';
function levelOf(line: string): Exclude<Level, 'all'> | 'other' {
  const l = line.toLowerCase();
  if (l.includes(' error') || l.includes('critical') || l.includes('traceback') || l.includes('exception') || l.includes('failed') || / 5\d\d /.test(l)) return 'errors';
  if (l.includes(' warn')) return 'warnings';
  return 'other';
}

function lineColor(line: string): string {
  const l = line.toLowerCase();
  if (l.includes(' error') || l.includes('critical') || l.includes('traceback') || l.includes('exception') || l.includes('failed')) return 'var(--code-error, #F87171)';
  if (l.includes(' warn')) return 'var(--code-warning, #FBBF24)';
  if (l.includes(' info') || l.includes('get ') || l.includes('post ')) return 'var(--code-info, #60A5FA)';
  if (l.includes(' success') || l.includes('200 ok') || l.includes('connected')) return 'var(--code-success, #34D399)';
  return 'var(--code-text, #F1F5F9)';
}

export default function LiveLogsPage() {
  const [containers, setContainers] = useState<LoggableContainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'open' | 'closed' | 'error'>('idle');
  const [paused, setPaused] = useState(false);
  const [autoscroll, setAutoscroll] = useState(true);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<Level>('all');
  const [attempt, setAttempt] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const pausedBuffer = useRef<string[]>([]);
  // The websocket's onmessage closure is set up once per connection (see the
  // effect below) and would otherwise capture a stale `paused` value from
  // that render -- toggling pause afterwards wouldn't be seen. Read/write
  // through this ref inside onmessage instead of the state variable.
  const pausedRef = useRef(false);

  const loadContainers = () => {
    setLoading(true);
    setLoadError(null);
    logsApi.listContainers()
      .then(list => {
        setContainers(list);
        if (list.length > 0 && !selected) setSelected(list[0].name);
      })
      .catch(err => setLoadError(err instanceof Error ? err.message : 'Failed to load containers'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadContainers(); }, []);

  useEffect(() => {
    if (!selected) return;
    setLines([]);
    pausedBuffer.current = [];
    setConnState('connecting');
    const ws = new WebSocket(logStreamWsUrl(selected, 200));
    wsRef.current = ws;

    ws.onopen = () => setConnState('open');
    ws.onerror = () => setConnState('error');
    ws.onclose = () => setConnState(s => (s === 'error' ? s : 'closed'));
    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === 'line') {
          if (pausedRef.current) {
            pausedBuffer.current.push(data.text);
            return;
          }
          setLines(prev => {
            const next = prev.length >= MAX_LINES ? prev.slice(prev.length - MAX_LINES + 1) : prev;
            return [...next, data.text];
          });
        } else if (data.type === 'error') {
          setLoadError(data.message);
          setConnState('error');
        } else if (data.type === 'closed') {
          setConnState('closed');
        }
      } catch { /* ignore malformed frame */ }
    };

    return () => { ws.close(); wsRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, attempt]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lines.filter(l => (level === 'all' || levelOf(l) === level) && (!q || l.toLowerCase().includes(q)));
  }, [lines, query, level]);

  const download = () => {
    const blob = new Blob([visible.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${selected || 'logs'}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  useEffect(() => {
    if (autoscroll && logEndRef.current) {
      logEndRef.current.scrollIntoView({ block: 'end' });
    }
  }, [visible, autoscroll]);

  const togglePause = () => {
    setPaused(p => {
      const next = !p;
      pausedRef.current = next;
      if (p && pausedBuffer.current.length > 0) {
        // Resuming: flush what accumulated while paused.
        setLines(prev => {
          const merged = [...prev, ...pausedBuffer.current];
          pausedBuffer.current = [];
          return merged.length > MAX_LINES ? merged.slice(merged.length - MAX_LINES) : merged;
        });
      }
      return next;
    });
  };

  const selectedContainer = useMemo(() => containers.find(c => c.name === selected) || null, [containers, selected]);

  return (
    <div className="space-y-5" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 110px)' }}>
      <PageHeader
        title="Live Logs"
        subtitle="Tail real backend/container stdout & stderr, straight from the running stack"
        actions={
          <button onClick={loadContainers} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh Containers
          </button>
        }
      />

      {loadError && !containers.length && (
        <div className="panel p-5">
          <EmptyState
            icon={AlertCircle}
            title="Live log streaming unavailable"
            description={loadError}
          />
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Checking available containers…</span>
        </div>
      ) : containers.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon={Terminal} title="No containers found" description="Nothing in the allow-list is currently visible through the log proxy." />
        </div>
      ) : (
        <div className="log-layout-split">
          {/* Container list */}
          <div className="panel log-container-rail">
            {containers.map(c => (
              <button
                key={c.name}
                onClick={() => setSelected(c.name)}
                style={{
                  width: '100%', textAlign: 'left', padding: '10px 14px', border: 'none',
                  borderBottom: '1px solid var(--border)', cursor: 'pointer',
                  background: selected === c.name ? 'var(--surface-subtle)' : 'transparent',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Circle size={7} fill={statusColor(c.status)} color={statusColor(c.status)} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', fontFamily: 'monospace' }}>{c.name}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3, marginLeft: 14 }}>{c.status}</div>
              </button>
            ))}
          </div>

          {/* Log viewer */}
          <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Terminal size={14} style={{ color: 'var(--text-3)' }} />
                <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-1)' }}>{selected || '—'}</span>
                {selectedContainer && <span style={{ fontSize: 12, color: 'var(--text-3)', fontFamily: 'monospace' }}>{selectedContainer.image}</span>}
                <span style={{
                  fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 99,
                  color: connState === 'open' ? 'var(--success-text)' : connState === 'connecting' ? 'var(--text-3)' : 'var(--error-text)',
                  background: connState === 'open' ? 'var(--success-bg)' : connState === 'connecting' ? 'var(--surface-subtle)' : 'var(--error-bg)',
                }}>
                  {connState === 'open' ? 'LIVE' : connState === 'connecting' ? 'Connecting…' : connState === 'closed' ? 'Disconnected' : 'Error'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-2)', marginRight: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={autoscroll} onChange={e => setAutoscroll(e.target.checked)} style={{ width: 13, height: 13 }} />
                  Autoscroll
                </label>
                <button onClick={togglePause} className="btn btn-secondary btn-sm">
                  {paused ? <Play size={12} /> : <Pause size={12} />}{paused ? 'Resume' : 'Pause'}
                </button>
                <button onClick={() => setLines([])} className="btn btn-secondary btn-sm"><Trash2 size={12} />Clear</button>
                <button onClick={download} disabled={visible.length === 0} className="btn btn-secondary btn-sm"><Download size={12} />Download</button>
                {(connState === 'closed' || connState === 'error') && (
                  <button onClick={() => { setLoadError(null); setAttempt(a => a + 1); }} className="btn btn-primary btn-sm"><RefreshCw size={12} />Reconnect</button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 200px' }}>
                <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
                <input className="input" aria-label="Filter log lines" placeholder="Filter lines (e.g. /api/auth, 500, tenant)" value={query} onChange={e => setQuery(e.target.value)} style={{ paddingLeft: 30, fontSize: 12 }} />
              </div>
              {(['all', 'errors', 'warnings'] as Level[]).map(lv => (
                <button key={lv} onClick={() => setLevel(lv)} className={`btn btn-sm ${level === lv ? 'btn-primary' : 'btn-secondary'}`} style={{ textTransform: 'capitalize' }}>{lv}</button>
              ))}
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{visible.length.toLocaleString()} of {lines.length.toLocaleString()} lines</span>
            </div>
            <div style={{
              flex: 1, overflowY: 'auto', overflowX: 'auto', background: 'var(--code-bg)',
              padding: '10px 14px', fontFamily: 'monospace', fontSize: 12, lineHeight: 1.6,
            }}>
              {lines.length === 0 ? (
                <div style={{ color: 'var(--code-muted, #94A3B8)' }}>Waiting for log output…</div>
              ) : visible.length === 0 ? (
                <div style={{ color: 'var(--code-muted, #94A3B8)' }}>No lines match this filter.</div>
              ) : visible.map((l, i) => (
                <div key={i} style={{ color: lineColor(l), whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{l}</div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
