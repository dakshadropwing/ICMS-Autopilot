'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMaintenanceStatus, onMaintenance, type MaintenanceNotice } from '@uniex/api-client';

const POLL_IDLE_MS = 60_000;
const POLL_ACTIVE_MS = 15_000;
const DISMISS_KEY = 'uniex_maint_notice_dismissed';

function fmt(iso?: string | null, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], opts);
}

function untilText(endMs: number, nowMs: number) {
  const mins = Math.ceil((endMs - nowMs) / 60_000);
  if (mins <= 1) return 'in about a minute';
  if (mins < 60) return `in about ${mins} minutes`;
  const h = Math.round(mins / 60);
  return h < 24 ? `in about ${h} hour${h === 1 ? '' : 's'}` : `on ${fmt(new Date(endMs).toISOString())}`;
}

const CSS = `
@keyframes mt-dash { to { stroke-dashoffset: -28; } }
@keyframes mt-pulse { 0% { transform: scale(.9); opacity: .65; } 70% { transform: scale(2.1); opacity: 0; } 100% { opacity: 0; } }
@keyframes mt-blink { 50% { opacity: .35; } }
@keyframes mt-parcel { 0% { left: 12%; opacity: 0; } 12% { opacity: 1; } 85% { opacity: 1; } 100% { left: 50%; opacity: 0; } }
@keyframes mt-sweep { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }
@keyframes mt-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.mt-root { position: fixed; inset: 0; z-index: 100000; overflow-y: auto; color: #e8f1ec; font-family: inherit;
  background: radial-gradient(1200px 600px at 78% -10%, rgba(52,211,153,.16), transparent 60%),
              radial-gradient(900px 500px at 5% 105%, rgba(16,185,129,.12), transparent 55%), #08110d; }
.mt-grid { position: absolute; inset: 0; opacity: .5; pointer-events: none;
  background-image: radial-gradient(rgba(167,243,208,.14) 1px, transparent 1px); background-size: 26px 26px;
  -webkit-mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%); mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%); }
.mt-wrap { position: relative; min-height: 100%; display: flex; align-items: center; justify-content: center; padding: 28px 18px; box-sizing: border-box; }
.mt-card { width: 100%; max-width: 680px; animation: mt-rise .5s ease both; }
.mt-pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; font-size: 11.5px; font-weight: 700; letter-spacing: .12em;
  text-transform: uppercase; color: #6ee7b7; background: rgba(16,185,129,.12); border: 1px solid rgba(110,231,183,.28); }
.mt-dot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; animation: mt-blink 1.6s ease-in-out infinite; }
.mt-h1 { margin: 16px 0 10px; font-size: clamp(28px, 5vw, 42px); line-height: 1.12; font-weight: 800; letter-spacing: -.02em; color: #f4fbf7; }
.mt-lead { margin: 0; font-size: clamp(15px, 2.2vw, 17px); line-height: 1.65; color: #b7cbc1; max-width: 560px; }
.mt-route { position: relative; margin: 34px 0 6px; height: 92px; }
.mt-line { position: absolute; left: 12%; right: 12%; top: 30px; height: 2px; }
.mt-line svg { position: absolute; inset: 0; width: 100%; height: 2px; overflow: visible; }
.mt-node { position: absolute; top: 14px; transform: translateX(-50%); width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.mt-node span.lbl { position: absolute; top: 46px; left: 50%; transform: translateX(-50%); width: 130px; text-align: center; font-size: 12.5px; font-weight: 600; color: #b7cbc1; line-height: 1.35; }
.mt-done { background: #10b981; color: #052e1d; box-shadow: 0 0 0 5px rgba(16,185,129,.18); }
.mt-now { background: #0f2a20; border: 2px solid #34d399; color: #6ee7b7; }
.mt-now::after { content: ''; position: absolute; inset: -2px; border-radius: 50%; border: 2px solid #34d399; animation: mt-pulse 2s ease-out infinite; }
.mt-next { background: #0c1a14; border: 2px dashed rgba(167,243,208,.3); color: rgba(167,243,208,.45); }
.mt-parcel { position: absolute; top: 20px; width: 22px; height: 22px; transform: translateX(-50%); animation: mt-parcel 3.2s cubic-bezier(.45,0,.35,1) infinite; color: #a7f3d0; }
.mt-quote { margin-top: 30px; padding: 18px 20px; border-radius: 16px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.09); backdrop-filter: blur(6px); }
.mt-quote small { display: block; margin-bottom: 6px; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #6ee7b7; }
.mt-quote p { margin: 0; font-size: 16px; line-height: 1.6; color: #f1f7f4; overflow-wrap: anywhere; }
.mt-eta { margin-top: 14px; padding: 16px 20px; border-radius: 16px; background: rgba(16,185,129,.09); border: 1px solid rgba(110,231,183,.2); }
.mt-eta-top { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: 14px; color: #d4e6dc; }
.mt-eta-top b { color: #fff; }
.mt-bar { position: relative; height: 6px; border-radius: 6px; margin-top: 12px; background: rgba(255,255,255,.1); overflow: hidden; }
.mt-bar i { display: block; height: 100%; border-radius: 6px; background: linear-gradient(90deg, #10b981, #6ee7b7); transition: width .6s ease; }
.mt-bar.ind i { position: absolute; width: 38%; animation: mt-sweep 1.8s ease-in-out infinite; }
.mt-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin-top: 14px; }
.mt-fact { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 14px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.07); font-size: 13.5px; line-height: 1.45; color: #c6d8ce; }
.mt-fact svg { flex: none; margin-top: 2px; color: #34d399; }
.mt-actions { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 22px; }
.mt-btn { padding: 11px 20px; border-radius: 12px; border: none; background: #34d399; color: #04261a; font-weight: 800; font-size: 14px; cursor: pointer; }
.mt-btn:disabled { opacity: .6; cursor: default; }
.mt-btn:focus-visible { outline: 3px solid #a7f3d0; outline-offset: 2px; }
.mt-muted { font-size: 12.5px; color: #86a396; }
.mt-toast { box-sizing: border-box; position: fixed; right: 16px; bottom: 16px; z-index: 99999; width: min(360px, calc(100vw - 32px)); display: flex; gap: 12px; padding: 14px 14px 14px 16px;
  border-radius: 14px; background: #fffbeb; color: #78350f; border: 1px solid #fcd34d; box-shadow: 0 12px 34px rgba(0,0,0,.18); animation: mt-rise .35s ease both; font-size: 13px; line-height: 1.45; }
.mt-toast b { display: block; font-size: 13.5px; color: #78350f; margin-bottom: 2px; }
.mt-toast button { flex: none; align-self: flex-start; border: none; background: transparent; color: #92400e; font-size: 18px; line-height: 1; cursor: pointer; padding: 0 2px; }
@media (max-width: 520px) { .mt-node span.lbl { width: 84px; font-size: 11.5px; } .mt-route { height: 104px; } }
@media (prefers-reduced-motion: reduce) { .mt-root *, .mt-toast { animation: none !important; } .mt-parcel { opacity: 1; left: 28%; } }
`;

const Check = (p: { size?: number }) => (
  <svg width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
const Box = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 8l-9-5-9 5 9 5 9-5z" fill="rgba(52,211,153,.25)" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" />
  </svg>
);
const Gear = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3h0a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5h0a1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9v0a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
  </svg>
);

/**
 * Applies platform maintenance to every open page. The server answers API calls with a 503
 * during maintenance; this takes over the screen with the configured message (no half-working
 * app behind it), shows progress when a window is scheduled, and lifts by itself when
 * maintenance ends. A heads-up card appears shortly before a scheduled window.
 */
export default function MaintenanceGate() {
  const [notice, setNotice] = useState<MaintenanceNotice | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(false);
  const activeRef = useRef(false);

  const refresh = useCallback(async () => {
    const s = await fetchMaintenanceStatus();
    if (s) { activeRef.current = s.active; setNotice(s); setCheckedAt(Date.now()); }
  }, []);

  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1'); } catch { /* storage unavailable */ }
    refresh();
    const off = onMaintenance(n => { activeRef.current = true; setNotice(prev => ({ ...prev, ...n, active: true })); });
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => { timer = setTimeout(async () => { await refresh(); loop(); }, activeRef.current ? POLL_ACTIVE_MS : POLL_IDLE_MS); };
    loop();
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => { off(); clearTimeout(timer); clearInterval(tick); };
  }, [refresh]);

  // Freeze page scroll behind the full-screen notice.
  const active = !!notice?.active;
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [active]);

  if (!notice) return null;

  if (notice.active) {
    const startMs = notice.scheduled_start ? new Date(notice.scheduled_start).getTime() : NaN;
    const endMs = notice.scheduled_end ? new Date(notice.scheduled_end).getTime() : NaN;
    const hasWindow = !Number.isNaN(endMs);
    const overdue = hasWindow && endMs <= now;
    const pct = hasWindow && !Number.isNaN(startMs) && endMs > startMs ? Math.min(96, Math.max(4, ((now - startMs) / (endMs - startMs)) * 100)) : null;

    return (
      <div className="mt-root" role="alertdialog" aria-modal="true" aria-labelledby="mt-title" aria-describedby="mt-lead">
        <style>{CSS}</style>
        <div className="mt-grid" aria-hidden />
        <div className="mt-wrap">
          <div className="mt-card">
            <span className="mt-pill"><span className="mt-dot" />System upgrade in progress</span>
            <h1 className="mt-h1" id="mt-title">We&apos;re making things better behind the scenes</h1>
            <p className="mt-lead" id="mt-lead">
              Our engineering team is rolling out improvements to keep your shipping faster and more reliable.
              Nothing you&apos;ve booked is affected — we&apos;ll have you back in action shortly.
            </p>

            <div className="mt-route" aria-hidden>
              <div className="mt-line">
                <svg preserveAspectRatio="none" viewBox="0 0 100 2">
                  <line x1="0" y1="1" x2="50" y2="1" stroke="#10b981" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  <line x1="50" y1="1" x2="100" y2="1" stroke="rgba(167,243,208,.35)" strokeWidth="2" strokeDasharray="6 8" vectorEffect="non-scaling-stroke" style={{ animation: 'mt-dash 1.2s linear infinite' }} />
                </svg>
              </div>
              <div className="mt-parcel"><Box /></div>
              <div className="mt-node mt-done" style={{ left: '12%' }}><Check /><span className="lbl">Your data &amp; orders secured</span></div>
              <div className="mt-node mt-now" style={{ left: '50%' }}><Gear /><span className="lbl" style={{ color: '#e8f1ec' }}>Upgrading the platform</span></div>
              <div className="mt-node mt-next" style={{ left: '88%' }}><Check /><span className="lbl">Back online</span></div>
            </div>

            <div className="mt-quote">
              <small>A note from the team</small>
              <p>{notice.message}</p>
            </div>

            <div className="mt-eta">
              <div className="mt-eta-top">
                {hasWindow ? (
                  overdue
                    ? <span><b>Taking a little longer than planned.</b> We&apos;re putting the finishing touches on it.</span>
                    : <span>Expected back <b>{untilText(endMs, now)}</b> · around {fmt(notice.scheduled_end, { timeStyle: 'short' })}</span>
                ) : (
                  <span>We&apos;ll be back as soon as the upgrade is finished.</span>
                )}
                {notice.note && <span style={{ color: '#9fb8aa' }}>{notice.note}</span>}
              </div>
              <div className={`mt-bar${pct === null || overdue ? ' ind' : ''}`} role="progressbar" aria-label="Upgrade progress" {...(pct !== null && !overdue ? { 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}>
                <i style={pct !== null && !overdue ? { width: `${pct}%` } : undefined} />
              </div>
            </div>

            <div className="mt-facts">
              <div className="mt-fact"><Check size={16} />Your shipments, tracking and account data are safe.</div>
              <div className="mt-fact"><Check size={16} />No action needed — keep this tab open.</div>
              <div className="mt-fact"><Check size={16} />This page reopens on its own the moment we&apos;re done.</div>
            </div>

            <div className="mt-actions">
              <button type="button" className="mt-btn" disabled={checking}
                onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>
                {checking ? 'Checking…' : 'Check again'}
              </button>
              <span className="mt-muted">{checkedAt ? `Last checked ${new Date(checkedAt).toLocaleTimeString([], { timeStyle: 'short' })}` : ''}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const start = notice.scheduled_start ? new Date(notice.scheduled_start).getTime() : NaN;
  const soon = !Number.isNaN(start) && start > now && start - now < 48 * 3600 * 1000;
  if (!soon || dismissed) return null;
  return (
    <div className="mt-toast" role="status">
      <style>{CSS}</style>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>Scheduled maintenance</b>
        {fmt(notice.scheduled_start)} – {fmt(notice.scheduled_end, { timeStyle: 'short' })}
        {notice.note ? <div style={{ marginTop: 2, overflowWrap: 'anywhere' }}>{notice.note}</div> : null}
        <div style={{ marginTop: 2, opacity: 0.8 }}>The app will be unavailable during this time.</div>
      </div>
      <button type="button" aria-label="Dismiss" onClick={() => { setDismissed(true); try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ } }}>×</button>
    </div>
  );
}
