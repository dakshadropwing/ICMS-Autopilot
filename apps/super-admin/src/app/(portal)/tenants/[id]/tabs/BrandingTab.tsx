'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Save, Loader2, CheckCircle2, AlertCircle, AlertTriangle, RotateCcw, Monitor, Smartphone,
  Sun, Moon, Search, LayoutDashboard, Package, Users, Settings, Check,
} from 'lucide-react';
import { superadminApi } from '@/lib/api';
import { ErrorState, SkeletonTable } from '@/components/ui';
import { isValidEmail, isValidPhone, isValidHexColor, isValidUrl } from '@/lib/validation';

// ── helpers ──────────────────────────────────────────────────────────────────
interface FormState {
  company_name: string;
  primary_color: string;
  secondary_color: string;
  theme_css: string;
  logo_url: string;
  favicon_url: string;
  support_email: string;
  support_phone: string;
}
const DEFAULT_PRIMARY = '#111827';
const DEFAULT_SECONDARY = '#64748b';
const DEFAULTS: FormState = {
  company_name: '', primary_color: DEFAULT_PRIMARY, secondary_color: DEFAULT_SECONDARY,
  theme_css: '', logo_url: '', favicon_url: '', support_email: '', support_phone: '',
};

/** '#abc' -> '#aabbcc'; returns fallback when invalid. */
function hex6(c: string, fallback: string): string {
  const v = (c || '').trim();
  if (!isValidHexColor(v)) return fallback;
  const h = v.slice(1).toLowerCase();
  return '#' + (h.length === 3 ? h.split('').map(x => x + x).join('') : h);
}
function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function readableOn(bg: string): string {
  return contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111';
}
function errMsg(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}
function toForm(d: Record<string, unknown> | null | undefined, fb: FormState = DEFAULTS): FormState {
  const s = (k: keyof FormState) => (typeof d?.[k] === 'string' ? (d![k] as string) : '');
  return {
    company_name: s('company_name'),
    primary_color: s('primary_color') || fb.primary_color,
    secondary_color: s('secondary_color') || DEFAULT_SECONDARY,
    theme_css: s('theme_css') || '',
    logo_url: s('logo_url'), favicon_url: s('favicon_url'),
    support_email: s('support_email'), support_phone: s('support_phone'),
  };
}
function validate(f: FormState): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.company_name.trim() && f.company_name.trim().length < 2) e.company_name = 'Company name must be at least 2 characters';
  if (f.primary_color && !isValidHexColor(f.primary_color)) e.primary_color = 'Enter a valid hex color code (e.g. #2C6E35)';
  if (f.secondary_color && !isValidHexColor(f.secondary_color)) e.secondary_color = 'Enter a valid hex color code (e.g. #64748B)';
  if (f.logo_url.trim() && !isValidUrl(f.logo_url.trim())) e.logo_url = 'Enter a valid URL (e.g. https://example.com/logo.png)';
  if (f.favicon_url.trim() && !isValidUrl(f.favicon_url.trim())) e.favicon_url = 'Enter a valid URL (e.g. https://example.com/favicon.ico)';
  if (f.support_email.trim() && !isValidEmail(f.support_email.trim())) e.support_email = 'Enter a valid support email address';
  if (f.support_phone.trim() && !isValidPhone(f.support_phone.trim())) e.support_phone = 'Enter a valid support phone number (7–15 digits)';
  return e;
}

// ── live preview ─────────────────────────────────────────────────────────────
type Device = 'desktop' | 'mobile';
type Screen = 'site' | 'booking' | 'admin';

interface Pal { bg: string; surface: string; subtle: string; text: string; muted: string; border: string }
const LIGHT: Pal = { bg: '#f8fafc', surface: '#ffffff', subtle: '#f1f5f9', text: '#0f172a', muted: '#64748b', border: '#e2e8f0' };
const DARK: Pal = { bg: '#0b1120', surface: '#151c2e', subtle: '#1e293b', text: '#f1f5f9', muted: '#94a3b8', border: '#2a3550' };

interface PV { name: string; logo: string; primary: string; secondary: string; p: Pal; compact: boolean }

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 };

function Brand({ v, size = 28, color }: { v: PV; size?: number; color?: string }) {
  const [failed, setFailed] = useState('');
  const showImg = v.logo && failed !== v.logo;
  const name = v.name || 'Your Company';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={v.logo} alt="" onError={() => setFailed(v.logo)} style={{ height: size, maxWidth: size * 3, objectFit: 'contain', flexShrink: 0 }} />
      ) : (
        <span aria-hidden style={{ width: size, height: size, borderRadius: size / 4, background: v.primary, color: readableOn(v.primary), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: size * 0.5, flexShrink: 0 }}>
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <span style={{ ...ellipsis, fontWeight: 700, fontSize: size * 0.55, color: color ?? v.p.text }}>{name}</span>
    </div>
  );
}

function PBtn({ v, kind = 'primary', children, full }: { v: PV; kind?: 'primary' | 'secondary' | 'outline'; children: React.ReactNode; full?: boolean }) {
  const bg = kind === 'primary' ? v.primary : kind === 'secondary' ? v.secondary : 'transparent';
  const fg = kind === 'outline' ? v.primary : readableOn(bg);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: full ? '100%' : undefined, boxSizing: 'border-box', padding: '10px 18px', borderRadius: 8, background: bg, color: fg, border: `1.5px solid ${kind === 'outline' ? v.primary : bg}`, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>{children}</span>
  );
}

function Field({ v, label, value }: { v: PV; label: string; value: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: v.p.muted, marginBottom: 4 }}>{label}</div>
      <div style={{ ...ellipsis, padding: '8px 10px', borderRadius: 8, border: `1px solid ${v.p.border}`, background: v.p.surface, color: v.p.text, fontSize: 13 }}>{value}</div>
    </div>
  );
}

function SiteScreen({ v }: { v: PV }) {
  return (
    <div style={{ background: v.p.bg, color: v.p.text, minHeight: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 20px', background: v.p.surface, borderBottom: `1px solid ${v.p.border}` }}>
        <Brand v={v} />
        {!v.compact && <div style={{ display: 'flex', gap: 18, fontSize: 14, color: v.p.muted }}><span>Services</span><span>Track</span><span>Support</span></div>}
        <PBtn v={v} kind="outline">Sign in</PBtn>
      </div>
      <div style={{ padding: v.compact ? '28px 20px' : '40px 36px', background: `linear-gradient(135deg, ${v.primary}22, ${v.secondary}22)`, textAlign: v.compact ? 'left' : 'center' }}>
        <div style={{ fontSize: v.compact ? 24 : 32, fontWeight: 800, lineHeight: 1.15, overflowWrap: 'anywhere' }}>Ship anywhere, <span style={{ color: v.primary }}>effortlessly</span></div>
        <div style={{ fontSize: 15, color: v.p.muted, margin: '12px auto 20px', maxWidth: 480 }}>Book pickups, compare rates and follow every parcel in real time.</div>
        <div style={{ display: 'flex', gap: 10, justifyContent: v.compact ? 'flex-start' : 'center', flexWrap: 'wrap' }}>
          <PBtn v={v}>Book a shipment</PBtn><PBtn v={v} kind="secondary">Get a quote</PBtn>
        </div>
      </div>
      <div style={{ padding: v.compact ? '20px' : '24px 36px' }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Track your parcel</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderRadius: 8, border: `1px solid ${v.p.border}`, background: v.p.surface, color: v.p.muted, fontSize: 13 }}>
            <Search size={14} /><span style={ellipsis}>Enter tracking number</span>
          </div>
          <PBtn v={v}>Track</PBtn>
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
          {['Express', 'Economy', 'Freight'].map(t => (
            <div key={t} style={{ flex: '1 1 120px', padding: 14, borderRadius: 10, background: v.p.surface, border: `1px solid ${v.p.border}` }}>
              <div style={{ width: 8, height: 8, borderRadius: 4, background: v.secondary, marginBottom: 8 }} />
              <div style={{ fontWeight: 600, fontSize: 13 }}>{t}</div>
              <div style={{ fontSize: 12, color: v.p.muted }}>From $4.90</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BookingScreen({ v }: { v: PV }) {
  const steps = ['Details', 'Package', 'Review'];
  return (
    <div style={{ background: v.p.bg, color: v.p.text, minHeight: '100%' }}>
      <div style={{ padding: '12px 20px', background: v.p.surface, borderBottom: `1px solid ${v.p.border}` }}><Brand v={v} /></div>
      <div style={{ padding: v.compact ? 20 : '22px 30px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
          {steps.map((s, i) => (
            <React.Fragment key={s}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, background: i <= 1 ? v.primary : v.p.subtle, color: i <= 1 ? readableOn(v.primary) : v.p.muted }}>
                  {i < 1 ? <Check size={13} /> : i + 1}
                </span>
                {(!v.compact || i === 1) && <span style={{ fontSize: 12, fontWeight: i === 1 ? 700 : 500, color: i <= 1 ? v.p.text : v.p.muted }}>{s}</span>}
              </div>
              {i < steps.length - 1 && <div style={{ flex: 1, height: 2, background: i < 1 ? v.primary : v.p.border, minWidth: 10 }} />}
            </React.Fragment>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: v.compact ? '1fr' : '1.3fr 1fr', gap: 16 }}>
          <div style={{ padding: 16, borderRadius: 10, background: v.p.surface, border: `1px solid ${v.p.border}`, display: 'grid', gap: 12 }}>
            <Field v={v} label="Pickup address" value="221B Baker Street, London" />
            <Field v={v} label="Delivery address" value="1600 Amphitheatre Pkwy, Mountain View" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field v={v} label="Weight" value="2.4 kg" /><Field v={v} label="Service" value="Express" />
            </div>
          </div>
          <div style={{ padding: 16, borderRadius: 10, background: v.p.surface, border: `1px solid ${v.p.border}`, borderTop: `3px solid ${v.secondary}`, display: 'grid', gap: 8, alignContent: 'start', fontSize: 13 }}>
            <div style={{ fontWeight: 700 }}>Summary</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: v.p.muted }}><span>Shipping</span><span>$18.40</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: v.p.muted }}><span>Insurance</span><span>$2.00</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: `1px solid ${v.p.border}`, paddingTop: 8 }}><span>Total</span><span style={{ color: v.primary }}>$20.40</span></div>
            <PBtn v={v} full>Confirm booking</PBtn>
            <PBtn v={v} kind="outline" full>Back</PBtn>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminScreen({ v }: { v: PV }) {
  const nav = [{ l: 'Dashboard', I: LayoutDashboard }, { l: 'Shipments', I: Package }, { l: 'Customers', I: Users }, { l: 'Settings', I: Settings }];
  const rows = [['#10231', 'London', 'Delivered'], ['#10232', 'Berlin', 'In transit'], ['#10233', 'Madrid', 'Pending']];
  const navEl = (
    <nav style={{ display: 'flex', flexDirection: v.compact ? 'row' : 'column', gap: 4, overflow: 'hidden' }}>
      {nav.map((n, i) => (
        <div key={n.l} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, fontSize: 14, fontWeight: i === 0 ? 700 : 500, background: i === 0 ? `${v.primary}26` : 'transparent', color: i === 0 ? v.primary : v.p.muted, minWidth: 0 }}>
          <n.I size={15} style={{ flexShrink: 0 }} />{!v.compact && <span style={ellipsis}>{n.l}</span>}
        </div>
      ))}
    </nav>
  );
  return (
    <div style={{ background: v.p.bg, color: v.p.text, minHeight: '100%', display: 'flex', flexDirection: v.compact ? 'column' : 'row' }}>
      <aside style={{ width: v.compact ? 'auto' : 176, flexShrink: 0, padding: 14, background: v.p.surface, borderRight: v.compact ? undefined : `1px solid ${v.p.border}`, borderBottom: v.compact ? `1px solid ${v.p.border}` : undefined, display: 'grid', gap: 18, alignContent: 'start' }}>
        <Brand v={v} size={26} />{navEl}
      </aside>
      <main style={{ flex: 1, minWidth: 0, padding: v.compact ? 14 : 20, display: 'grid', gap: 16, alignContent: 'start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Dashboard</div><PBtn v={v}>New shipment</PBtn>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: v.compact ? '1fr 1fr' : 'repeat(3, 1fr)', gap: 12 }}>
          {[['Shipments', '1,284', v.primary], ['Delivered', '96.4%', v.secondary], ['Revenue', '$24.8k', v.primary]].map(([l, n, c], i) => (
            <div key={l} style={{ padding: 14, borderRadius: 10, background: v.p.surface, border: `1px solid ${v.p.border}`, borderLeft: `4px solid ${c}`, display: v.compact && i === 2 ? 'none' : undefined }}>
              <div style={{ fontSize: 12, color: v.p.muted }}>{l}</div><div style={{ fontSize: 24, fontWeight: 800 }}>{n}</div>
            </div>
          ))}
        </div>
        <div style={{ borderRadius: 10, background: v.p.surface, border: `1px solid ${v.p.border}`, overflow: 'hidden', fontSize: 13 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '9px 14px', background: v.p.subtle, color: v.p.muted, fontWeight: 600, fontSize: 12 }}><span>ID</span><span>Destination</span><span>Status</span></div>
          {rows.map(r => (
            <div key={r[0]} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '9px 14px', borderTop: `1px solid ${v.p.border}`, alignItems: 'center' }}>
              <span style={{ color: v.primary, fontWeight: 600 }}>{r[0]}</span><span>{r[1]}</span>
              <span style={{ justifySelf: 'start', padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, background: r[2] === 'Delivered' ? `${v.primary}26` : v.p.subtle, color: r[2] === 'Delivered' ? v.primary : v.p.muted }}>{r[2]}</span>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

function SegBtn({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} aria-label={label} className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`} style={{ gap: 5 }}>{children}</button>
  );
}

function LivePreview({ form }: { form: FormState }) {
  const [device, setDevice] = useState<Device>('desktop');
  const [screen, setScreen] = useState<Screen>('site');
  const [dark, setDark] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    setW(el.clientWidth || 600);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const desktop = device === 'desktop';
  const DW = 720, DH = 520, MW = 360, MH = 700;
  const fw = desktop ? DW : MW, fh = desktop ? DH : MH;
  const scale = Math.min(1, desktop ? w / DW : Math.min((w - 24) / (MW + 20), 0.9 * 1));
  const v: PV = useMemo(() => ({
    name: form.company_name.trim(),
    logo: isValidUrl(form.logo_url.trim()) ? form.logo_url.trim() : '',
    primary: hex6(form.primary_color, DEFAULT_PRIMARY),
    secondary: hex6(form.secondary_color, DEFAULT_SECONDARY),
    p: dark ? DARK : LIGHT, compact: !desktop,
  }), [form.company_name, form.logo_url, form.primary_color, form.secondary_color, dark, desktop]);

  const host = (v.name || 'your-company').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'your-company';

  return (
    <div className="panel p-4" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>Live preview</h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Preview device">
          <SegBtn active={desktop} onClick={() => setDevice('desktop')}><Monitor size={13} /> Desktop</SegBtn>
          <SegBtn active={!desktop} onClick={() => setDevice('mobile')}><Smartphone size={13} /> Mobile</SegBtn>
          <SegBtn active={dark} onClick={() => setDark(d => !d)} label={dark ? 'Preview in light mode' : 'Preview in dark mode'}>{dark ? <Moon size={13} /> : <Sun size={13} />}{dark ? 'Dark' : 'Light'}</SegBtn>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Preview screen">
        <SegBtn active={screen === 'site'} onClick={() => setScreen('site')}>Customer site</SegBtn>
        <SegBtn active={screen === 'booking'} onClick={() => setScreen('booking')}>Booking</SegBtn>
        <SegBtn active={screen === 'admin'} onClick={() => setScreen('admin')}>Admin panel</SegBtn>
      </div>

      <div ref={boxRef} style={{ width: '100%', minWidth: 0, background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: desktop ? 0 : 12, overflow: 'hidden', boxSizing: 'border-box' }}>
        {(() => {
          const pad = desktop ? 0 : 12;
          const frameW = fw * scale, frameH = (fh + (desktop ? 32 : 0)) * scale;
          return (
            <div style={{ width: frameW, height: frameH, margin: '0 auto', position: 'relative', overflow: 'hidden', borderRadius: desktop ? 0 : 22 * scale, boxShadow: desktop ? undefined : '0 0 0 4px var(--text-4)' }} data-pad={pad}>
              <div style={{ width: fw, transformOrigin: 'top left', transform: `scale(${scale})`, position: 'absolute', top: 0, left: 0, display: 'flex', flexDirection: 'column', height: fh + (desktop ? 32 : 0) }}>
                {desktop && (
                  <div style={{ height: 32, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
                    {[0, 1, 2].map(i => <span key={i} style={{ width: 9, height: 9, borderRadius: 5, background: 'var(--border)' }} />)}
                    <span style={{ marginLeft: 12, flex: 1, maxWidth: 360, ...ellipsis, fontSize: 12, padding: '3px 10px', borderRadius: 6, background: 'var(--surface-subtle)', color: 'var(--text-3)' }}>https://{host}.example.com</span>
                  </div>
                )}
                <div style={{ flex: 1, overflow: 'hidden', minHeight: 0 }}>
                  {screen === 'site' ? <SiteScreen v={v} /> : screen === 'booking' ? <BookingScreen v={v} /> : <AdminScreen v={v} />}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
      <p style={{ fontSize: 11, color: 'var(--text-4)', margin: 0 }}>Reflects the unsaved values in the form. Sample content only.</p>
    </div>
  );
}

// ── form ─────────────────────────────────────────────────────────────────────
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 };
const errStyle: React.CSSProperties = { fontSize: 12, color: 'var(--error-text)', marginTop: 4 };

export default function BrandingTab({ tenantId }: { tenantId: number }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<FormState>(DEFAULTS);
  const [baseline, setBaseline] = useState<FormState>(DEFAULTS);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const d = await superadminApi.getBranding(tenantId);
      const f = toForm(d);
      setForm(f); setBaseline(f);
    } catch (e) { setLoadError(errMsg(e, 'Failed to load branding')); }
    finally { setLoading(false); }
  }, [tenantId]);
  useEffect(() => { void load(); }, [load]);

  const dirty = useMemo(() => (Object.keys(form) as (keyof FormState)[]).some(k => form[k] !== baseline[k]), [form, baseline]);
  const set = (k: keyof FormState) => (val: string) => {
    setForm(p => ({ ...p, [k]: val }));
    setFieldErrors(p => ({ ...p, [k]: '' }));
    setBanner(null);
  };

  const primaryHex = hex6(form.primary_color, '');
  const ratio = primaryHex ? contrast(primaryHex, '#ffffff') : null;
  const lowContrast = ratio !== null && ratio < 4.5;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate(form);
    setFieldErrors(errs);
    if (Object.keys(errs).length) { setBanner({ kind: 'err', text: 'Fix the highlighted fields and try again.' }); return; }
    setSaving(true); setBanner(null);
    try {
      const res = await superadminApi.updateBranding(tenantId, {
        company_name: form.company_name.trim(),
        primary_color: hex6(form.primary_color, DEFAULT_PRIMARY),
        secondary_color: hex6(form.secondary_color, DEFAULT_SECONDARY),
        theme_css: form.theme_css.trim(),
        logo_url: form.logo_url.trim(),
        favicon_url: form.favicon_url.trim(),
        support_email: form.support_email.trim(),
        support_phone: form.support_phone.trim(),
      });
      const f = toForm(res && typeof res === 'object' ? res : null);
      setForm(f); setBaseline(f);
      setBanner({ kind: 'ok', text: 'Branding saved.' });
    } catch (err) {
      setBanner({ kind: 'err', text: `Could not save branding: ${errMsg(err, 'unknown error')}` });
    } finally { setSaving(false); }
  };

  const resetDefaults = () => {
    setForm(p => ({ ...p, primary_color: DEFAULT_PRIMARY, secondary_color: DEFAULT_SECONDARY, theme_css: '', logo_url: '', favicon_url: '' }));
    setFieldErrors({}); setBanner(null);
  };

  if (loading) return <SkeletonTable rows={4} />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => void load()} />;

  const colorField = (k: 'primary_color' | 'secondary_color', label: string) => (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={`br-${k}`} style={lbl}>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="color" aria-label={`${label} picker`} value={hex6(form[k], k === 'primary_color' ? DEFAULT_PRIMARY : DEFAULT_SECONDARY)}
          onChange={e => set(k)(e.target.value)}
          style={{ width: 38, height: 36, borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', padding: 2, flexShrink: 0 }} />
        <input id={`br-${k}`} type="text" value={form[k]} onChange={e => set(k)(e.target.value)} className="input" maxLength={7}
          aria-invalid={!!fieldErrors[k]} style={{ fontFamily: 'monospace', flex: 1, minWidth: 0, borderColor: fieldErrors[k] ? 'var(--error-border)' : undefined }} />
      </div>
      {fieldErrors[k] && <div role="alert" style={errStyle}>{fieldErrors[k]}</div>}
    </div>
  );

  const textField = (k: keyof FormState, label: string, type = 'text', placeholder?: string, wide = false) => (
    <div style={{ minWidth: 0, gridColumn: wide ? '1 / -1' : undefined }}>
      <label htmlFor={`br-${k}`} style={lbl}>{label}</label>
      <input id={`br-${k}`} type={type} value={form[k]} onChange={e => set(k)(e.target.value)} placeholder={placeholder} className="input"
        aria-invalid={!!fieldErrors[k]} style={{ borderColor: fieldErrors[k] ? 'var(--error-border)' : undefined }} />
      {fieldErrors[k] && <div role="alert" style={errStyle}>{fieldErrors[k]}</div>}
    </div>
  );

  return (
    <form onSubmit={save} noValidate style={{ display: 'grid', gap: 16, minWidth: 0 }}>
      <style>{`.br-split{grid-template-columns:minmax(0,1fr)}@media (min-width:1100px){.br-split{grid-template-columns:minmax(0,45fr) minmax(0,55fr)}}`}</style>
      {banner && (
        <div role={banner.kind === 'err' ? 'alert' : 'status'} className="panel p-4" style={{
          display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 600,
          background: banner.kind === 'ok' ? 'var(--success-bg)' : 'var(--error-bg)',
          borderColor: banner.kind === 'ok' ? 'var(--success-border)' : 'var(--error-border)',
          color: banner.kind === 'ok' ? 'var(--success-text)' : 'var(--error-text)',
        }}>
          {banner.kind === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{banner.text}</span>
        </div>
      )}

      <div className="br-split" style={{ display: 'grid', gap: 18, alignItems: 'start' }}>
        <div className="panel p-5" style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>Brand identity &amp; theme</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
            {textField('company_name', 'Display name', 'text', 'Acme Logistics', true)}
            {colorField('primary_color', 'Primary color')}
            {colorField('secondary_color', 'Secondary color')}
            {lowContrast && (
              <div role="status" style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', color: 'var(--warning-text)' }}>
                <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>White text on this primary color has a contrast ratio of {ratio!.toFixed(2)}:1, below the recommended 4.5:1. Buttons may be hard to read; choose a darker shade.</span>
              </div>
            )}
            {textField('logo_url', 'Logo URL', 'url', 'https://example.com/logo.png', true)}
            {textField('favicon_url', 'Favicon URL', 'url', 'https://example.com/favicon.ico', true)}
            {textField('support_email', 'Support email', 'email', 'support@example.com')}
            {textField('support_phone', 'Support phone', 'tel', '+1 555 010 1234')}
            <div style={{ minWidth: 0, gridColumn: '1 / -1' }}>
              <label htmlFor="br-theme_css" style={lbl}>Custom Theme CSS (Variables / Overrides)</label>
              <textarea
                id="br-theme_css"
                rows={3}
                value={form.theme_css}
                onChange={e => set('theme_css')(e.target.value)}
                placeholder=":root { --brand-primary: #2563EB; --brand-accent: #FACC15; }"
                className="input"
                style={{ fontFamily: 'monospace', fontSize: 12 }}
              />
              <span style={{ fontSize: 11, color: 'var(--text-3)', display: 'block', marginTop: 4 }}>
                Auto-derived from Primary &amp; Secondary colors when left empty. Custom CSS variables here immediately override all portal themes.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save changes
            </button>
            <button type="button" className="btn btn-outline" onClick={() => { setForm(baseline); setFieldErrors({}); setBanner(null); }} disabled={!dirty || saving}>Discard</button>
            <button type="button" className="btn btn-ghost" onClick={resetDefaults} disabled={saving} title="Resets colors, logo and favicon to the platform defaults (then Save to apply)">
              <RotateCcw size={14} /> Reset to defaults
            </button>
            {dirty && <span role="status" style={{ fontSize: 12, color: 'var(--warning-text)', display: 'inline-flex', alignItems: 'center', gap: 5 }}><span aria-hidden style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--warning-text)' }} />Unsaved changes</span>}
          </div>
        </div>
        <LivePreview form={form} />
      </div>
    </form>
  );
}
