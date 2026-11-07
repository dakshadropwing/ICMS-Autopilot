'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Shippy, { type ShippyMood } from './Shippy';
import { authApi, clearSession, fetchMaintenanceStatus, hasSession, onMaintenance, onTenantLocked, type MaintenanceNotice, type TenantLock } from '@uniex/api-client';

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
@keyframes mt-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes mt-slide { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes mt-ping { 0% { transform: scale(1); opacity: .6; } 100% { transform: scale(2.6); opacity: 0; } }
@keyframes mt-spin { to { transform: rotate(360deg); } }
@keyframes mt-bubble { 0% { opacity: 0; transform: translateY(6px) scale(.97); } 12%,88% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-4px); } }
@keyframes mt-sweep { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }
@keyframes mt-drift { 0%,100% { transform: translate(0,0); } 50% { transform: translate(24px,-16px); } }
.mt-root { position: fixed; inset: 0; z-index: 100000; overflow: hidden auto; color: #DCE6F4; font-family: inherit;
  background: radial-gradient(1100px 620px at 22% 38%, rgba(30,94,255,.34), transparent 62%), radial-gradient(700px 420px at 92% 8%, rgba(57,224,242,.14), transparent 60%), #071127; }
.mt-grid { position: absolute; inset: 0; pointer-events: none; opacity: .55;
  background-image: linear-gradient(rgba(120,160,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(120,160,255,.07) 1px, transparent 1px); background-size: 44px 44px;
  -webkit-mask-image: radial-gradient(ellipse at 40% 45%, #000 20%, transparent 75%); mask-image: radial-gradient(ellipse at 40% 45%, #000 20%, transparent 75%); }
.mt-wrap { position: relative; min-height: 100%; display: flex; align-items: center; justify-content: center; padding: 36px 28px; box-sizing: border-box; }
.mt-grid2 { width: 100%; max-width: 1080px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: clamp(24px, 5vw, 72px); align-items: center; animation: mt-rise .6s cubic-bezier(.2,.8,.2,1) both; }
.mt-stage { position: relative; display: flex; justify-content: center; }
.mt-stage .bot { width: min(100%, 400px); filter: drop-shadow(0 30px 40px rgba(2,8,28,.55)); }
.mt-bubble { position: absolute; top: 11%; left: 63%; max-width: 190px; padding: 10px 14px; border-radius: 16px 16px 16px 4px; font-size: 13.5px; font-weight: 600; line-height: 1.35; color: #0A1630;
  background: #F5F7FB; box-shadow: 0 10px 28px rgba(2,8,28,.4); animation: mt-bubble 4.4s ease-in-out infinite; }
.mt-spark { position: absolute; border-radius: 50%; background: #39E0F2; opacity: .7; filter: blur(.5px); animation: mt-drift 7s ease-in-out infinite; }
.mt-eyebrow { display: inline-flex; align-items: center; gap: 9px; font-size: 12px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: #39E0F2; }
.mt-eyebrow i { position: relative; width: 8px; height: 8px; border-radius: 50%; background: #39E0F2; }
.mt-eyebrow i::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #39E0F2; animation: mt-ping 1.8s ease-out infinite; }
.mt-h1 { margin: 14px 0 0; font-size: clamp(34px, 5.4vw, 56px); line-height: 1.04; font-weight: 800; letter-spacing: -.035em; color: #fff; text-wrap: balance; }
.mt-msg { margin: 16px 0 0; max-width: 480px; font-size: clamp(16px, 2vw, 18px); line-height: 1.6; color: #b9c8e2; overflow-wrap: anywhere; }
.mt-eta { margin-top: 26px; padding: 18px 20px; border-radius: 18px; background: rgba(255,255,255,.06); border: 1px solid rgba(160,190,255,.16); backdrop-filter: blur(8px); max-width: 480px; }
.mt-eta-row { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.mt-big { font-size: 38px; font-weight: 800; letter-spacing: -.03em; color: #fff; font-variant-numeric: tabular-nums; line-height: 1; }
.mt-big small { margin-left: 6px; font-size: 14px; font-weight: 700; letter-spacing: 0; color: #8fb1ff; }
.mt-when { font-size: 13.5px; color: #9db2d6; }
.mt-bar { position: relative; height: 7px; border-radius: 7px; margin-top: 14px; background: rgba(255,255,255,.1); overflow: hidden; }
.mt-bar i { display: block; height: 100%; border-radius: 7px; background: linear-gradient(90deg, #1E5EFF, #39E0F2); transition: width .8s ease; }
.mt-bar.ind i { position: absolute; width: 36%; animation: mt-sweep 1.8s ease-in-out infinite; }
.mt-steps { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.mt-step { display: inline-flex; align-items: center; gap: 7px; padding: 6px 11px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: #7f95bd; background: rgba(255,255,255,.04); border: 1px solid rgba(160,190,255,.1); }
.mt-step.done { color: #8ff0c8; border-color: rgba(143,240,200,.25); }
.mt-step.now { color: #fff; background: rgba(30,94,255,.28); border-color: rgba(120,160,255,.45); }
.mt-step svg { flex: none; }
.mt-step .sp { width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); border-top-color: #39E0F2; animation: mt-spin .9s linear infinite; }
.mt-note { margin-top: 12px; font-size: 13.5px; color: #8ea4cb; }
.mt-foot { margin-top: 26px; font-size: 13px; line-height: 1.6; color: #7f95bd; max-width: 480px; }
.mt-link { margin-left: 4px; padding: 0; border: none; background: none; font: inherit; font-weight: 700; color: #39E0F2; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.mt-link:disabled { opacity: .6; cursor: default; }
.mt-link:focus-visible { outline: 3px solid #39E0F2; outline-offset: 3px; border-radius: 4px; }
.mt-brand { margin-top: 18px; font-size: 11.5px; letter-spacing: .06em; color: #5f77a3; }
.mt-brand b { color: #8fb1ff; font-weight: 700; }
@media (max-width: 860px) {
  .mt-grid2 { grid-template-columns: 1fr; gap: 6px; text-align: center; }
  .mt-stage .bot { width: min(62vw, 270px); }
  .mt-bubble { top: 6%; left: calc(50% + 40px); max-width: 130px; font-size: 12px; padding: 8px 11px; }
  .mt-msg, .mt-eta, .mt-foot { margin-left: auto; margin-right: auto; }
  .mt-eta-row, .mt-steps { justify-content: center; }
}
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
@media (max-width: 520px) { .mt-toast { right: 16px; left: 16px; bottom: 16px; width: auto; } }
@media (prefers-reduced-motion: reduce) { .mt-root *, .mt-toast, .mt-grid2 { animation: none !important; } }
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
  const [beat, setBeat] = useState(0);
  const [lock, setLock] = useState<TenantLock | null>(null);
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
    const offLock = onTenantLocked(l => setLock(l));
    // An open page learns about a suspension without waiting for the user to click something.
    const watch = setInterval(() => { if (hasSession()) authApi.me().catch(() => undefined); }, 45_000);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const talk = setInterval(() => setBeat(b => b + 1), 4400);
    return () => { off(); offLock(); clearTimeout(timer); clearInterval(tick); clearInterval(talk); clearInterval(watch); };
  }, [refresh]);

  const active = !!notice?.active || !!lock;
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [active]);

  if (lock) {
    const copy: Record<string, { title: string; lead: string }> = {
      suspended: { title: 'Your account is paused', lead: 'Access for your organisation has been suspended by the platform administrator.' },
      expired: { title: 'Your subscription has expired', lead: 'Your organisation\'s subscription has ended, so access is paused until it is renewed.' },
      cancelled: { title: 'This subscription was cancelled', lead: 'Your organisation\'s subscription has been cancelled.' },
    };
    const c = copy[lock.status] || copy.suspended;
    const signOut = () => {
      clearSession(); authApi.logout().catch(() => undefined);
      try { sessionStorage.clear(); } catch { /* ignore */ }
      window.location.href = '/login';
    };
    return (
      <div className="mt-root" role="alertdialog" aria-modal="true" aria-labelledby="mt-title" aria-describedby="mt-msg">
        <style>{CSS}</style>
        <div className="mt-grid" aria-hidden />
        <div className="mt-wrap">
          <div className="mt-grid2">
            <div className="mt-stage" aria-hidden>
              <Shippy className="bot" mood="alert" prop="none" follow />
            </div>
            <div>
              <span className="mt-eyebrow"><i />Access paused</span>
              <h1 className="mt-h1" id="mt-title">{c.title}</h1>
              <p className="mt-msg" id="mt-msg">{c.lead}</p>
              <div className="mt-eta"><div className="mt-eta-row"><span className="mt-when" style={{ fontSize: 14, color: '#c9d6ee' }}>{lock.message}</span></div></div>
              <p className="mt-foot">Please contact your platform administrator to restore access. Your data is safe and nothing has been deleted.</p>
              <div style={{ marginTop: 18 }}>
                <button type="button" onClick={signOut}
                  style={{ padding: '11px 22px', borderRadius: 12, border: 'none', background: '#39E0F2', color: '#04202a', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>
                  Sign out
                </button>
              </div>
              <div className="mt-brand">Powered by <b>ICMS</b> · ShippySoft Technologies Pvt Ltd</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!notice) return null;

  const startMs = notice.scheduled_start ? new Date(notice.scheduled_start).getTime() : NaN;
  const endMs = notice.scheduled_end ? new Date(notice.scheduled_end).getTime() : NaN;
  const hasEnd = !Number.isNaN(endMs);

  if (notice.active) {
    const overdue = hasEnd && endMs <= now;
    const minsLeft = hasEnd ? Math.max(0, Math.ceil((endMs - now) / 60_000)) : null;
    const pct = hasEnd && !Number.isNaN(startMs) && endMs > startMs ? Math.min(0.97, Math.max(0.03, (now - startMs) / (endMs - startMs))) : null;
    const known = pct !== null && !overdue;
    const stage = known ? (pct < 0.25 ? 0 : pct < 0.8 ? 1 : 2) : -1;
    const steps = ['Getting ready', 'Applying upgrades', 'Final checks'];
    const lines = ['Tightening a few bolts…', 'Polishing everything up ✨', 'Your parcels are safe with me', overdue ? 'Almost there — thanks for waiting!' : 'Back before you know it!'];
    const moods: ShippyMood[] = ['focused', 'thinking', 'happy', 'focused'];
    const mood = moods[beat % moods.length];

    return (
      <div className="mt-root" role="alertdialog" aria-modal="true" aria-labelledby="mt-title" aria-describedby="mt-msg">
        <style>{CSS}</style>
        <div className="mt-grid" aria-hidden />
        <div className="mt-wrap">
          <div className="mt-grid2">
            <div className="mt-stage" aria-hidden>
              <span className="mt-spark" style={{ width: 6, height: 6, left: '12%', top: '30%' }} />
              <span className="mt-spark" style={{ width: 4, height: 4, left: '82%', top: '58%', animationDelay: '-3s' }} />
              <span className="mt-spark" style={{ width: 5, height: 5, left: '20%', top: '78%', animationDelay: '-5s' }} />
              <div className="mt-bubble" key={beat}>{lines[beat % lines.length]}</div>
              <Shippy className="bot" mood={mood} prop="tablet" progress={known ? (pct as number) : null} follow />
            </div>

            <div>
              <span className="mt-eyebrow"><i />Scheduled maintenance</span>
              <h1 className="mt-h1" id="mt-title">We&apos;re tuning things up</h1>
              <p className="mt-msg" id="mt-msg">{notice.message}</p>

              <div className="mt-eta">
                <div className="mt-eta-row">
                  {hasEnd ? (
                    overdue
                      ? <span className="mt-big" style={{ fontSize: 24 }}>Almost there</span>
                      : <span className="mt-big">{human(minsLeft ?? 0).replace(' min', '')}<small>{(minsLeft ?? 0) < 60 ? (minsLeft === 1 ? 'min left' : 'mins left') : 'left'}</small></span>
                  ) : (
                    <span className="mt-big" style={{ fontSize: 24 }}>Working on it</span>
                  )}
                  <span className="mt-when">{hasEnd && !overdue ? `Back around ${time(endMs)}` : overdue ? 'Taking a little longer than planned' : 'We\u2019ll reopen as soon as we\u2019re done'}</span>
                </div>
                <div className={`mt-bar${known ? '' : ' ind'}`} role="progressbar" aria-label="Upgrade progress" {...(known ? { 'aria-valuenow': Math.round((pct as number) * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}>
                  <i style={known ? { width: `${(pct as number) * 100}%` } : undefined} />
                </div>
                {known && (
                  <div className="mt-steps">
                    {steps.map((label, i) => (
                      <span key={label} className={`mt-step${i < stage ? ' done' : i === stage ? ' now' : ''}`}>
                        {i < stage ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : i === stage ? <i className="sp" /> : null}
                        {label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {notice.note ? <div className="mt-note">{notice.note}</div> : null}

              <p className="mt-foot">
                Your data and shipments are safe. This page reopens automatically.
                <button type="button" className="mt-link" disabled={checking}
                  onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>
                  {checking ? 'Checking…' : 'Check now'}
                </button>
              </p>
              <div className="mt-brand">Powered by <b>ICMS</b> · ShippySoft Technologies Pvt Ltd</div>
            </div>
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
