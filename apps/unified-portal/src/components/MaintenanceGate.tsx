'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMaintenanceStatus, onMaintenance, type MaintenanceNotice } from '@uniex/api-client';

const POLL_IDLE_MS = 60_000;
const POLL_ACTIVE_MS = 15_000;

function fmt(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Applies platform maintenance to pages that are already open. The server answers every
 * API call with a 503 during maintenance; this shows the configured message over the page
 * (instead of a half-working screen), announces an upcoming window, and lifts itself as
 * soon as maintenance ends.
 */
export default function MaintenanceGate() {
  const [notice, setNotice] = useState<MaintenanceNotice | null>(null);
  const [checking, setChecking] = useState(false);
  const activeRef = useRef(false);

  const refresh = useCallback(async () => {
    const s = await fetchMaintenanceStatus();
    if (s) { activeRef.current = s.active; setNotice(s); }
  }, []);

  useEffect(() => {
    refresh();
    const off = onMaintenance(n => { activeRef.current = true; setNotice(prev => ({ ...prev, ...n, active: true })); });
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => { timer = setTimeout(async () => { await refresh(); loop(); }, activeRef.current ? POLL_ACTIVE_MS : POLL_IDLE_MS); };
    loop();
    return () => { off(); clearTimeout(timer); };
  }, [refresh]);

  if (!notice) return null;

  if (notice.active) {
    return (
      <div role="alertdialog" aria-modal="true" aria-label="Platform maintenance"
        style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(15,23,42,0.96)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ maxWidth: 520, width: '100%', background: '#fff', borderRadius: 16, padding: '32px 28px', textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.4)' }}>
          <div style={{ fontSize: 40, lineHeight: 1 }} aria-hidden>🛠️</div>
          <h2 style={{ margin: '14px 0 8px', fontSize: 22, fontWeight: 800, color: '#111827' }}>We&apos;ll be right back</h2>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: '#374151' }}>{notice.message}</p>
          {notice.scheduled_end && (
            <p style={{ margin: '14px 0 0', fontSize: 13, color: '#6b7280' }}>Expected back around {fmt(notice.scheduled_end)}</p>
          )}
          <button type="button" disabled={checking}
            onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}
            style={{ marginTop: 22, padding: '10px 20px', borderRadius: 10, border: 'none', background: '#111827', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', opacity: checking ? 0.6 : 1 }}>
            {checking ? 'Checking…' : 'Check again'}
          </button>
          <p style={{ margin: '12px 0 0', fontSize: 12, color: '#9ca3af' }}>This page will reopen automatically when maintenance ends.</p>
        </div>
      </div>
    );
  }

  const start = notice.scheduled_start ? new Date(notice.scheduled_start).getTime() : NaN;
  const soon = !Number.isNaN(start) && start > Date.now() && start - Date.now() < 48 * 3600 * 1000;
  if (!soon) return null;
  return (
    <div role="status" style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 99999, background: '#fef3c7', color: '#92400e', borderBottom: '1px solid #fcd34d', padding: '6px 16px', fontSize: 13, fontWeight: 600, textAlign: 'center' }}>
      Scheduled maintenance: {fmt(notice.scheduled_start)} – {fmt(notice.scheduled_end)}{notice.note ? ` · ${notice.note}` : ''}
    </div>
  );
}
