'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMaintenanceStatus, onMaintenance, type MaintenanceNotice } from '@uniex/api-client';

const POLL_IDLE_MS = 60_000;
const POLL_ACTIVE_MS = 15_000;
const DISMISS_KEY = 'uniex_maint_notice_dismissed';
const URGENT_MIN = 10;

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayLabel = (ms: number) => {
  const d = new Date(ms), t = new Date();
  const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  if (d.toDateString() === t.toDateString()) return 'Today';
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
};
function human(mins: number) {
  if (mins < 1) return 'less than a minute';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const CSS = `
@keyframes mt-float-a { 0%,100% { transform: translate(0,0) scale(1); } 50% { transform: translate(60px,40px) scale(1.12); } }
@keyframes mt-float-b { 0%,100% { transform: translate(0,0) scale(1); } 50% { transform: translate(-70px,-30px) scale(1.08); } }
@keyframes mt-spin { to { transform: rotate(360deg); } }
@keyframes mt-breathe { 0%,100% { transform: scale(1); } 50% { transform: scale(1.045); } }
@keyframes mt-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes mt-slide { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes mt-ellipsis { 0% { content: ''; } 25% { content: '.'; } 50% { content: '..'; } 75%,100% { content: '...'; } }
@keyframes mt-ping { 0% { transform: scale(1); opacity: .5; } 100% { transform: scale(2.6); opacity: 0; } }
.mt-root { position: fixed; inset: 0; z-index: 100000; overflow: hidden auto; color: #0f1f17; font-family: inherit;
  background: linear-gradient(180deg, #f7fbf8 0%, #eef6f1 100%); }
.mt-blob { position: absolute; border-radius: 50%; filter: blur(70px); pointer-events: none; }
.mt-blob.a { width: 520px; height: 520px; left: -140px; top: -160px; background: rgba(52,211,153,.32); animation: mt-float-a 18s ease-in-out infinite; }
.mt-blob.b { width: 460px; height: 460px; right: -120px; bottom: -150px; background: rgba(110,231,183,.38); animation: mt-float-b 22s ease-in-out infinite; }
.mt-wrap { position: relative; min-height: 100%; display: flex; align-items: center; justify-content: center; padding: 32px 20px; box-sizing: border-box; }
.mt-card { width: 100%; max-width: 560px; text-align: center; animation: mt-rise .6s cubic-bezier(.2,.8,.2,1) both; }
.mt-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #15803d; }
.mt-eyebrow i { position: relative; width: 8px; height: 8px; border-radius: 50%; background: #16a34a; }
.mt-eyebrow i::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #16a34a; animation: mt-ping 1.8s ease-out infinite; }
.mt-orbit { position: relative; width: 224px; height: 224px; margin: 26px auto 30px; }
.mt-orbit svg { position: absolute; inset: 0; }
.mt-spinring { animation: mt-spin 40s linear infinite; transform-origin: 112px 112px; }
.mt-orb { position: absolute; inset: 34px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff;
  background: radial-gradient(circle at 30% 25%, #6ee7b7 0%, #10b981 45%, #047857 100%);
  box-shadow: 0 18px 50px rgba(5,150,105,.35), inset 0 -8px 24px rgba(4,120,87,.45), inset 0 6px 16px rgba(255,255,255,.35); animation: mt-breathe 4.5s ease-in-out infinite; }
.mt-orb b { font-size: 46px; line-height: 1; font-weight: 800; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.mt-orb span { margin-top: 4px; font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; opacity: .9; }
.mt-orb em { font-style: normal; font-size: 15px; font-weight: 700; letter-spacing: .02em; }
.mt-orb em::after { content: ''; display: inline-block; width: 1.1em; text-align: left; animation: mt-ellipsis 1.6s steps(1) infinite; }
.mt-h1 { margin: 0; font-size: clamp(34px, 6.4vw, 54px); line-height: 1.04; font-weight: 800; letter-spacing: -.035em; color: #0b1a12; text-wrap: balance; }
.mt-msg { margin: 16px auto 0; max-width: 460px; font-size: clamp(16px, 2.4vw, 18px); line-height: 1.6; color: #3f5548; overflow-wrap: anywhere; }
.mt-eta { display: inline-flex; align-items: center; gap: 10px; margin-top: 24px; padding: 9px 16px; border-radius: 999px; font-size: 14px; font-weight: 600; color: #14532d;
  background: rgba(255,255,255,.75); border: 1px solid rgba(22,163,74,.2); box-shadow: 0 4px 16px rgba(22,101,52,.08); backdrop-filter: blur(8px); }
.mt-note { margin-top: 12px; font-size: 13.5px; color: #5b7165; }
.mt-foot { margin-top: 34px; font-size: 13px; line-height: 1.6; color: #6a7f73; }
.mt-link { margin-left: 4px; padding: 0; border: none; background: none; font: inherit; font-weight: 700; color: #15803d; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.mt-link:disabled { opacity: .6; cursor: default; }
.mt-link:focus-visible { outline: 3px solid #86efac; outline-offset: 3px; border-radius: 4px; }

.mt-toast { box-sizing: border-box; position: fixed; right: 20px; bottom: 20px; z-index: 99999; width: min(392px, calc(100vw - 32px)); overflow: hidden; border-radius: 18px;
  background: rgba(255,255,255,.96); color: #14231b; border: 1px solid rgba(15,31,23,.08); backdrop-filter: blur(14px);
  box-shadow: 0 24px 60px -12px rgba(15,31,23,.28), 0 2px 8px rgba(15,31,23,.06); animation: mt-slide .45s cubic-bezier(.2,.8,.2,1) both; font-size: 13.5px; line-height: 1.5; }
.mt-toast.urgent { border-color: rgba(217,119,6,.35); box-shadow: 0 24px 60px -12px rgba(180,83,9,.35), 0 2px 8px rgba(15,31,23,.06); }
.mt-toast-in { display: flex; gap: 14px; padding: 16px 16px 14px; }
.mt-ico { flex: none; width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; color: #15803d; background: linear-gradient(135deg, #dcfce7, #bbf7d0); }
.mt-toast.urgent .mt-ico { color: #b45309; background: linear-gradient(135deg, #fef3c7, #fde68a); }
.mt-toast h4 { margin: 0; font-size: 14.5px; font-weight: 800; letter-spacing: -.01em; color: #0b1a12; }
.mt-chip { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: .02em; vertical-align: 1px; color: #15803d; background: #dcfce7; }
.mt-toast.urgent .mt-chip { color: #b45309; background: #fef3c7; }
.mt-toast .when { margin-top: 3px; font-weight: 600; color: #26382d; }
.mt-toast .sub { margin-top: 4px; color: #5b7165; overflow-wrap: anywhere; }
.mt-x { flex: none; align-self: flex-start; width: 28px; height: 28px; margin: -4px -4px 0 0; border: none; border-radius: 8px; background: transparent; color: #6a7f73; font-size: 18px; line-height: 1; cursor: pointer; }
.mt-x:hover { background: rgba(15,31,23,.06); color: #0b1a12; }
.mt-x:focus-visible, .mt-got:focus-visible { outline: 3px solid #86efac; outline-offset: 2px; }
.mt-bar { height: 3px; background: rgba(15,31,23,.07); }
.mt-bar i { display: block; height: 100%; background: linear-gradient(90deg, #34d399, #10b981); transition: width .6s ease; }
.mt-toast.urgent .mt-bar i { background: linear-gradient(90deg, #fbbf24, #f59e0b); }
.mt-acts { display: flex; justify-content: flex-end; padding: 0 16px 14px 72px; }
.mt-got { padding: 7px 14px; border: none; border-radius: 10px; font-size: 13px; font-weight: 700; color: #fff; background: #15803d; cursor: pointer; }
.mt-got:hover { background: #166534; }
@media (max-width: 520px) { .mt-toast { right: 16px; left: 16px; bottom: 16px; width: auto; } .mt-orbit { width: 200px; height: 200px; } .mt-orbit svg { width: 200px; height: 200px; } .mt-orb b { font-size: 40px; } }
@media (prefers-reduced-motion: reduce) { .mt-root *, .mt-toast, .mt-card { animation: none !important; } }
`;

const Calendar = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4.5" width="18" height="16.5" rx="3" /><path d="M8 2.5v4M16 2.5v4M3 10h18" /><circle cx="15.5" cy="15.5" r="2.2" /><path d="M15.5 14.4v1.2l.8.5" />
  </svg>
);

/**
 * Applies platform maintenance to every open page: a calm full-screen notice with the configured
 * message and a live countdown (no half-working app behind it) that lifts by itself when maintenance
 * ends, plus a heads-up card before a scheduled window.
 */
export default function MaintenanceGate() {
  const [notice, setNotice] = useState<MaintenanceNotice | null>(null);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const activeRef = useRef(false);

  const refresh = useCallback(async () => {
    const s = await fetchMaintenanceStatus();
    if (s) { activeRef.current = s.active; setNotice(s); }
  }, []);

  useEffect(() => {
    try { setDismissedFor(sessionStorage.getItem(DISMISS_KEY)); } catch { /* storage unavailable */ }
    refresh();
    const off = onMaintenance(n => { activeRef.current = true; setNotice(prev => ({ ...prev, ...n, active: true })); });
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => { timer = setTimeout(async () => { await refresh(); loop(); }, activeRef.current ? POLL_ACTIVE_MS : POLL_IDLE_MS); };
    loop();
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => { off(); clearTimeout(timer); clearInterval(tick); };
  }, [refresh]);

  const active = !!notice?.active;
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [active]);

  if (!notice) return null;

  const startMs = notice.scheduled_start ? new Date(notice.scheduled_start).getTime() : NaN;
  const endMs = notice.scheduled_end ? new Date(notice.scheduled_end).getTime() : NaN;
  const hasEnd = !Number.isNaN(endMs);

  if (notice.active) {
    const overdue = hasEnd && endMs <= now;
    const minsLeft = hasEnd ? Math.max(0, Math.ceil((endMs - now) / 60_000)) : null;
    const pct = hasEnd && !Number.isNaN(startMs) && endMs > startMs ? Math.min(0.97, Math.max(0.03, (now - startMs) / (endMs - startMs))) : null;
    const R = 100, C = 2 * Math.PI * R;
    const showRing = pct !== null && !overdue;

    return (
      <div className="mt-root" role="alertdialog" aria-modal="true" aria-labelledby="mt-title" aria-describedby="mt-msg">
        <style>{CSS}</style>
        <div className="mt-blob a" aria-hidden /><div className="mt-blob b" aria-hidden />
        <div className="mt-wrap">
          <div className="mt-card">
            <span className="mt-eyebrow"><i />Scheduled maintenance</span>

            <div className="mt-orbit" aria-hidden>
              <svg width="224" height="224" viewBox="0 0 224 224">
                <defs>
                  <linearGradient id="mt-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#047857" /></linearGradient>
                </defs>
                <g className="mt-spinring">
                  <circle cx="112" cy="112" r="109" fill="none" stroke="rgba(22,163,74,.28)" strokeWidth="1.5" strokeDasharray="1 9" strokeLinecap="round" />
                </g>
                <circle cx="112" cy="112" r={R} fill="none" stroke="rgba(22,101,52,.12)" strokeWidth="6" />
                {showRing ? (
                  <circle cx="112" cy="112" r={R} fill="none" stroke="url(#mt-g)" strokeWidth="6" strokeLinecap="round"
                    strokeDasharray={`${C * (pct as number)} ${C}`} transform="rotate(-90 112 112)" style={{ transition: 'stroke-dasharray .8s ease' }} />
                ) : (
                  <g className="mt-spinring" style={{ animationDuration: '2.4s' }}>
                    <circle cx="112" cy="112" r={R} fill="none" stroke="url(#mt-g)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${C * 0.22} ${C}`} transform="rotate(-90 112 112)" />
                  </g>
                )}
              </svg>
              <div className="mt-orb">
                {showRing && minsLeft !== null && minsLeft < 100
                  ? (<><b>{minsLeft}</b><span>{minsLeft === 1 ? 'min left' : 'mins left'}</span></>)
                  : overdue ? (<em>Almost there</em>) : (<em>Updating</em>)}
              </div>
            </div>

            <h1 className="mt-h1" id="mt-title">We&apos;ll be back shortly</h1>
            <p className="mt-msg" id="mt-msg">{notice.message}</p>

            {hasEnd && (
              <div className="mt-eta">
                {overdue ? 'Taking a little longer than planned' : <>Back around <b>{time(endMs)}</b> · in {human(minsLeft ?? 0)}</>}
              </div>
            )}
            {notice.note ? <div className="mt-note">{notice.note}</div> : null}

            <p className="mt-foot">
              Your data and shipments are safe. This page reopens automatically.
              <button type="button" className="mt-link" disabled={checking}
                onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>
                {checking ? 'Checking…' : 'Check now'}
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Heads-up card before a scheduled window ──
  const startsIn = startMs - now;
  if (Number.isNaN(startMs) || startsIn <= 0 || startsIn > 48 * 3600 * 1000) return null;
  const minsToStart = Math.ceil(startsIn / 60_000);
  const urgent = minsToStart <= URGENT_MIN;
  const dismissKey = `${notice.scheduled_start}${urgent ? '!' : ''}`;
  if (dismissedFor === dismissKey) return null;
  const total = 48 * 3600 * 1000;
  const bar = Math.min(100, Math.max(4, (1 - startsIn / total) * 100));

  return (
    <div className={`mt-toast${urgent ? ' urgent' : ''}`} role="status" aria-live="polite">
      <style>{CSS}</style>
      <div className="mt-toast-in">
        <div className="mt-ico"><Calendar /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4>{urgent ? 'Maintenance starting soon' : 'Scheduled maintenance'}<span className="mt-chip">{urgent ? `in ${minsToStart} min` : `in ${human(minsToStart)}`}</span></h4>
          <div className="when">{dayLabel(startMs)}, {time(startMs)}{hasEnd ? ` – ${time(endMs)}` : ''}</div>
          <div className="sub">
            {notice.note ? `${notice.note}. ` : ''}{urgent ? 'Please save your work — the app will pause shortly.' : 'The app will be unavailable during this time.'}
          </div>
        </div>
        <button type="button" className="mt-x" aria-label="Dismiss" onClick={() => { setDismissedFor(dismissKey); try { sessionStorage.setItem(DISMISS_KEY, dismissKey); } catch { /* ignore */ } }}>×</button>
      </div>
      <div className="mt-acts">
        <button type="button" className="mt-got" onClick={() => { setDismissedFor(dismissKey); try { sessionStorage.setItem(DISMISS_KEY, dismissKey); } catch { /* ignore */ } }}>Got it</button>
      </div>
      <div className="mt-bar" aria-hidden><i style={{ width: `${bar}%` }} /></div>
    </div>
  );
}
