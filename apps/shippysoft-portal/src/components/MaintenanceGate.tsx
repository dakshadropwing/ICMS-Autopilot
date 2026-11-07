'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi, clearSession, fetchMaintenanceStatus, hasSession, onMaintenance, onTenantLocked, type MaintenanceNotice, type TenantLock } from '@uniex/api-client';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

/**
 * Customer-facing maintenance / paused-service screen.
 *
 * Customers belong to the courier agency, not to the platform, so this screen carries the AGENCY's
 * name, logo and colour — never the platform's branding. (The agency's own admin panel shows the
 * platform-branded version.)
 */

const POLL_IDLE_MS = 60_000;
const POLL_ACTIVE_MS = 15_000;
const DISMISS_KEY = 'uniex_maint_notice_dismissed';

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
@keyframes cm-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes cm-spin { to { transform: rotate(360deg); } }
@keyframes cm-breathe { 0%,100% { transform: scale(1); opacity: .9; } 50% { transform: scale(1.06); opacity: 1; } }
@keyframes cm-sweep { 0% { transform: translateX(-100%); } 100% { transform: translateX(280%); } }
@keyframes cm-slide { from { opacity: 0; transform: translateY(16px) scale(.98); } to { opacity: 1; transform: none; } }
.cm-root { position: fixed; inset: 0; z-index: 100000; overflow-y: auto; font-family: inherit; color: #0f1410;
  background: radial-gradient(900px 480px at 85% -10%, color-mix(in srgb, var(--cm-accent) 16%, transparent), transparent 60%),
              radial-gradient(700px 420px at -5% 105%, color-mix(in srgb, var(--cm-accent) 12%, transparent), transparent 60%), #f7f8f7; }
.cm-wrap { min-height: 100%; display: flex; align-items: center; justify-content: center; padding: 28px 18px; box-sizing: border-box; }
.cm-card { width: 100%; max-width: 520px; background: #fff; border: 1px solid rgba(15,20,16,.08); border-radius: 24px; padding: 40px 32px 30px;
  text-align: center; box-shadow: 0 24px 60px -24px rgba(15,20,16,.25); animation: cm-rise .5s cubic-bezier(.2,.8,.2,1) both; }
.cm-logo { height: 44px; max-width: 160px; object-fit: contain; margin: 0 auto 6px; display: block; }
.cm-initial { width: 52px; height: 52px; border-radius: 14px; margin: 0 auto; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; color: #fff; background: var(--cm-accent); }
.cm-name { margin-top: 10px; font-size: 14px; font-weight: 700; color: #5b665e; letter-spacing: .02em; }
.cm-ring { position: relative; width: 92px; height: 92px; margin: 26px auto 22px; }
.cm-ring i { position: absolute; inset: 0; border-radius: 50%; border: 3px solid color-mix(in srgb, var(--cm-accent) 18%, transparent); }
.cm-ring b { position: absolute; inset: 0; border-radius: 50%; border: 3px solid transparent; border-top-color: var(--cm-accent); animation: cm-spin 1.3s linear infinite; }
.cm-ring span { position: absolute; inset: 22px; border-radius: 50%; background: color-mix(in srgb, var(--cm-accent) 14%, #fff); display: flex; align-items: center; justify-content: center; animation: cm-breathe 3s ease-in-out infinite; color: var(--cm-accent); }
.cm-h1 { margin: 0; font-size: clamp(26px, 5vw, 34px); line-height: 1.12; font-weight: 800; letter-spacing: -.025em; text-wrap: balance; }
.cm-msg { margin: 12px auto 0; max-width: 400px; font-size: 16px; line-height: 1.6; color: #4a554d; overflow-wrap: anywhere; }
.cm-eta { margin-top: 22px; padding: 14px 16px; border-radius: 16px; background: #f4f6f4; border: 1px solid rgba(15,20,16,.06); text-align: left; }
.cm-eta-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; flex-wrap: wrap; font-size: 13.5px; color: #4a554d; }
.cm-eta-top b { font-size: 22px; letter-spacing: -.02em; color: #0f1410; }
.cm-bar { position: relative; height: 6px; border-radius: 6px; margin-top: 10px; background: rgba(15,20,16,.08); overflow: hidden; }
.cm-bar i { display: block; height: 100%; border-radius: 6px; background: var(--cm-accent); transition: width .8s ease; }
.cm-bar.ind i { position: absolute; width: 36%; animation: cm-sweep 1.8s ease-in-out infinite; }
.cm-contact { margin-top: 18px; font-size: 13.5px; color: #5b665e; line-height: 1.6; }
.cm-contact a { color: var(--cm-accent); font-weight: 700; text-decoration: none; }
.cm-foot { margin-top: 18px; font-size: 12.5px; color: #7b857e; }
.cm-link { margin-left: 4px; padding: 0; border: none; background: none; font: inherit; font-weight: 700; color: var(--cm-accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.cm-link:disabled { opacity: .6; cursor: default; }
.cm-btn { margin-top: 16px; padding: 11px 22px; border-radius: 12px; border: none; background: var(--cm-accent); color: #fff; font-weight: 800; font-size: 14px; cursor: pointer; }
.cm-link:focus-visible, .cm-btn:focus-visible { outline: 3px solid color-mix(in srgb, var(--cm-accent) 45%, transparent); outline-offset: 2px; }
.cm-toast { box-sizing: border-box; position: fixed; right: 20px; bottom: 20px; z-index: 99999; width: min(380px, calc(100vw - 32px)); background: #fff; border: 1px solid rgba(15,20,16,.1);
  border-radius: 16px; box-shadow: 0 22px 54px -14px rgba(15,20,16,.3); animation: cm-slide .4s cubic-bezier(.2,.8,.2,1) both; font-size: 13.5px; line-height: 1.5; color: #1d2620; overflow: hidden; }
.cm-toast.urgent { border-color: rgba(217,119,6,.4); }
.cm-toast-in { display: flex; gap: 12px; padding: 14px 14px 14px 16px; }
.cm-toast h4 { margin: 0; font-size: 14.5px; font-weight: 800; }
.cm-chip { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: var(--cm-accent); background: color-mix(in srgb, var(--cm-accent) 14%, #fff); vertical-align: 1px; }
.cm-toast.urgent .cm-chip { color: #b45309; background: #fef3c7; }
.cm-x { flex: none; align-self: flex-start; width: 28px; height: 28px; margin: -4px -4px 0 0; border: none; border-radius: 8px; background: transparent; color: #6b756e; font-size: 18px; cursor: pointer; }
.cm-x:hover { background: rgba(15,20,16,.06); }
@media (max-width: 520px) { .cm-card { padding: 32px 20px 24px; } .cm-toast { left: 16px; right: 16px; bottom: 16px; width: auto; } }
@media (prefers-reduced-motion: reduce) { .cm-root *, .cm-toast, .cm-card { animation: none !important; } }
`;

export default function MaintenanceGate() {
  const { config } = useTenantConfig();
  const brand = config?.branding;
  const name = (brand?.white_label_portal_name || config?.company_name || '').trim();
  const accent = /^#[0-9a-f]{3,8}$/i.test(brand?.primary_color || '') ? (brand?.primary_color as string) : 'var(--brand-primary, #2C6E35)';

  const [notice, setNotice] = useState<MaintenanceNotice | null>(null);
  const [lock, setLock] = useState<TenantLock | null>(null);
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
    const offLock = onTenantLocked(l => setLock(l));
    const watch = setInterval(() => { if (hasSession()) authApi.me().catch(() => undefined); }, 45_000);
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => { timer = setTimeout(async () => { await refresh(); loop(); }, activeRef.current ? POLL_ACTIVE_MS : POLL_IDLE_MS); };
    loop();
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => { off(); offLock(); clearTimeout(timer); clearInterval(tick); clearInterval(watch); };
  }, [refresh]);

  const blocking = !!lock || !!notice?.active;
  useEffect(() => {
    if (!blocking) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [blocking]);

  const brandBlock = (
    <>
      {brand?.logo_url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="cm-logo" src={brand.logo_url} alt={name || 'Logo'} onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />
        : name ? <div className="cm-initial" aria-hidden>{name.charAt(0).toUpperCase()}</div> : null}
      {name && <div className="cm-name">{name}</div>}
    </>
  );
  const contact = (config?.email || config?.phone) ? (
    <p className="cm-contact">
      Need help? Contact {name || 'us'}
      {config?.phone ? <> on <a href={`tel:${config.phone}`}>{config.phone}</a></> : null}
      {config?.phone && config?.email ? ' or ' : null}
      {config?.email ? <><a href={`mailto:${config.email}`}>{config.email}</a></> : null}.
    </p>
  ) : null;

  // ── The agency's service is paused (suspended / expired / cancelled) ──
  if (lock) {
    const signOut = () => {
      clearSession(); authApi.logout().catch(() => undefined);
      try { sessionStorage.clear(); } catch { /* ignore */ }
      window.location.href = '/login';
    };
    return (
      <div className="cm-root" style={{ ['--cm-accent' as string]: accent }} role="alertdialog" aria-modal="true" aria-labelledby="cm-title">
        <style>{CSS}</style>
        <div className="cm-wrap"><div className="cm-card">
          {brandBlock}
          <h1 className="cm-h1" id="cm-title" style={{ marginTop: 26 }}>Service is temporarily unavailable</h1>
          <p className="cm-msg">{name || 'This service'} is not able to take requests right now. Your account and shipment history are safe.</p>
          {contact}
          <button type="button" className="cm-btn" onClick={signOut}>Sign out</button>
        </div></div>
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
    return (
      <div className="cm-root" style={{ ['--cm-accent' as string]: accent }} role="alertdialog" aria-modal="true" aria-labelledby="cm-title" aria-describedby="cm-msg">
        <style>{CSS}</style>
        <div className="cm-wrap"><div className="cm-card">
          {brandBlock}
          <div className="cm-ring" aria-hidden>
            <i /><b />
            <span><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
          </div>
          <h1 className="cm-h1" id="cm-title">We&apos;ll be back shortly</h1>
          <p className="cm-msg" id="cm-msg">{notice.message}</p>
          <div className="cm-eta">
            <div className="cm-eta-top">
              {hasEnd && !overdue ? <><span><b>{human(minsLeft ?? 0)}</b> to go</span><span>Back around {time(endMs)}</span></>
                : overdue ? <span>Taking a little longer than planned — thank you for waiting.</span>
                : <span>We&apos;ll reopen as soon as we&apos;re done.</span>}
            </div>
            <div className={`cm-bar${known ? '' : ' ind'}`} role="progressbar" aria-label="Progress" {...(known ? { 'aria-valuenow': Math.round((pct as number) * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}>
              <i style={known ? { width: `${(pct as number) * 100}%` } : undefined} />
            </div>
          </div>
          {notice.note ? <p className="cm-contact" style={{ marginTop: 12 }}>{notice.note}</p> : null}
          {contact}
          <p className="cm-foot">
            This page reopens automatically.
            <button type="button" className="cm-link" disabled={checking} onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>
              {checking ? 'Checking…' : 'Check now'}
            </button>
          </p>
        </div></div>
      </div>
    );
  }

  // ── Heads-up before a scheduled window ──
  const startsIn = startMs - now;
  if (Number.isNaN(startMs) || startsIn <= 0 || startsIn > 48 * 3600 * 1000) return null;
  const minsToStart = Math.ceil(startsIn / 60_000);
  const urgent = minsToStart <= 10;
  const dismissKey = `${notice.scheduled_start}${urgent ? '!' : ''}`;
  if (dismissedFor === dismissKey) return null;
  const close = () => { setDismissedFor(dismissKey); try { sessionStorage.setItem(DISMISS_KEY, dismissKey); } catch { /* ignore */ } };
  return (
    <div className={`cm-toast${urgent ? ' urgent' : ''}`} style={{ ['--cm-accent' as string]: accent }} role="status" aria-live="polite">
      <style>{CSS}</style>
      <div className="cm-toast-in">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4>{urgent ? 'Service pausing soon' : 'Scheduled maintenance'}<span className="cm-chip">{urgent ? `in ${minsToStart} min` : `in ${human(minsToStart)}`}</span></h4>
          <div style={{ marginTop: 3, fontWeight: 600 }}>{dayLabel(startMs)}, {time(startMs)}{hasEnd ? ` – ${time(endMs)}` : ''}</div>
          <div style={{ marginTop: 3, color: '#5b665e' }}>
            {notice.note ? `${notice.note}. ` : ''}{urgent ? 'Please finish what you are doing — the service will pause shortly.' : 'The service will be unavailable during this time.'}
          </div>
        </div>
        <button type="button" className="cm-x" aria-label="Dismiss" onClick={close}>×</button>
      </div>
    </div>
  );
}
