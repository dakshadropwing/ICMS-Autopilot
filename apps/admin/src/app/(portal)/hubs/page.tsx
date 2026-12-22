'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  adminApi,
  hubsApi,
  HubOut,
  HubCreatePayload,
  HubUpdatePayload,
  HubMergePreviewOut,
  HubMergeOut,
  HubNetworkReportsOut,
  HubReportMetricsOut,
  UserOut,
} from '@/lib/api';
import { validatePhone } from '@/lib/validation';
import { lookupIndianPincode } from '@/lib/pincode';
import { OperatingHoursPicker, PincodeChipsInput } from '@/components/hub/HubFormFields';
import { cn } from '@uniex/shared-ui';
import {
  Building2,
  Plus,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Save,
  ChevronRight,
  GitMerge,
  Clock,
  Gauge,
  MapPin,
  Loader2,
  CheckCircle2,
  Search,
  Users,
  LayoutGrid,
  List,
  Pencil,
  Power,
  PowerOff,
  Phone,
  ArrowRight,
  X,
  Package,
  Layers,
  CheckSquare,
  ShieldAlert,
  Sparkles,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import SectionHubAIAssistant from '@/components/hub-agent/SectionHubAIAssistant';

const CAN_MANAGE_HUBS = ['admin', 'superadmin'];

// ── CRM Design System Tones ─────────────────────────────────────────────────

const TONES = {
  brand: {
    badge: 'bg-[color-mix(in_srgb,var(--brand-primary)_9%,white)] text-[var(--brand-hover)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--brand-primary)_25%,white)] dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30',
    solid: 'bg-[var(--brand-primary)]',
    text: 'text-[var(--brand-hover)] dark:text-emerald-300',
    icon: 'bg-[var(--brand-primary)] text-white',
    tint: 'bg-[color-mix(in_srgb,var(--brand-primary)_7%,white)] dark:bg-emerald-500/10',
    tintBorder: 'border-[color-mix(in_srgb,var(--brand-primary)_16%,white)] dark:border-emerald-400/15',
  },
  sky: {
    badge: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30',
    solid: 'bg-sky-500',
    text: 'text-sky-700 dark:text-sky-300',
    icon: 'bg-sky-500 text-white',
    tint: 'bg-sky-50 dark:bg-sky-500/10',
    tintBorder: 'border-sky-100 dark:border-sky-400/15',
  },
  indigo: {
    badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 ring-1 ring-inset ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30',
    solid: 'bg-indigo-500',
    text: 'text-indigo-700 dark:text-indigo-300',
    icon: 'bg-indigo-500 text-white',
    tint: 'bg-indigo-50 dark:bg-indigo-500/10',
    tintBorder: 'border-indigo-100 dark:border-indigo-400/15',
  },
  amber: {
    badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30',
    solid: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
    icon: 'bg-amber-500 text-white',
    tint: 'bg-amber-50 dark:bg-amber-500/10',
    tintBorder: 'border-amber-100 dark:border-amber-400/15',
  },
  teal: {
    badge: 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/30',
    solid: 'bg-teal-500',
    text: 'text-teal-700 dark:text-teal-300',
    icon: 'bg-teal-500 text-white',
    tint: 'bg-teal-50 dark:bg-teal-500/10',
    tintBorder: 'border-teal-100 dark:border-teal-400/15',
  },
  rose: {
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30',
    solid: 'bg-rose-500',
    text: 'text-rose-700 dark:text-rose-300',
    icon: 'bg-rose-500 text-white',
    tint: 'bg-rose-50 dark:bg-rose-500/10',
    tintBorder: 'border-rose-100 dark:border-rose-400/15',
  },
  slate: {
    badge: 'bg-slate-50 dark:bg-slate-500/15 text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
    solid: 'bg-slate-400',
    text: 'text-slate-600 dark:text-slate-300',
    icon: 'bg-slate-500 text-white',
    tint: 'bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5',
    tintBorder: 'border-slate-100 dark:border-white/10',
  },
};

type ToneKey = keyof typeof TONES;

function IconChip({ icon: Icon, tone, size = 'md' }: { icon: any; tone: ToneKey; size?: 'sm' | 'md' | 'lg' }) {
  const t = TONES[tone] || TONES.brand;
  const sizeClasses = {
    sm: 'size-6 rounded-md [&>svg]:size-3.5',
    md: 'size-8 rounded-lg [&>svg]:size-4',
    lg: 'size-10 rounded-xl [&>svg]:size-5',
  }[size];
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center shadow-xs', t.icon, sizeClasses)}>
      <Icon />
    </span>
  );
}

function Tag({ tone = 'slate', children }: { tone?: ToneKey; children: React.ReactNode }) {
  const t = TONES[tone] || TONES.slate;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap', t.badge)}>
      {children}
    </span>
  );
}

// ── CRM Panel Component ─────────────────────────────────────────────────────

function Panel({
  title,
  icon: Icon,
  tone,
  action,
  children,
  className,
}: {
  title: string;
  icon: any;
  tone: ToneKey;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const t = TONES[tone] || TONES.brand;
  return (
    <section className={cn('flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] overflow-hidden', className)}>
      <header className={cn('flex min-h-[3.25rem] items-center justify-between gap-3 border-b px-4 py-2', t.tint, t.tintBorder)}>
        <div className="flex items-center gap-2.5 min-w-0">
          <IconChip icon={Icon} tone={tone} size="md" />
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)] tracking-tight truncate">{title}</h2>
        </div>
        {action}
      </header>
      <div className="p-4 flex-1">{children}</div>
    </section>
  );
}

// ── Create Hub Modal ────────────────────────────────────────────────────────

function HubFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<HubCreatePayload>({
    name: '',
    code: '',
    hub_type: 'spoke',
    city: '',
    state: '',
    pincode: '',
    address: '',
    phone: '',
    serviceable_pincodes: '',
    daily_capacity: undefined,
    operating_hours: '08:00 AM - 08:00 PM',
    manager_id: undefined,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeMessage, setPincodeMessage] = useState('');
  const [managers, setManagers] = useState<UserOut[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [createdHub, setCreatedHub] = useState<HubOut | null>(null);

  useEffect(() => {
    adminApi
      .getUsers(0, 100)
      .then((users) => {
        if (Array.isArray(users)) {
          setManagers(
            users.filter(
              (u) => u.is_active && ['hub_manager', 'operations', 'admin', 'superadmin'].includes(u.role)
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  const handlePincodeChange = async (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 6);
    setForm((prev) => ({ ...prev, pincode: clean }));
    setPincodeMessage('');

    if (clean.length === 6) {
      setPincodeLoading(true);
      try {
        const res = await lookupIndianPincode(clean);
        if (res && res.valid) {
          setForm((prev) => ({
            ...prev,
            city: res.city || prev.city,
            state: res.state || prev.state,
          }));
          setPincodeMessage(`Auto-filled: ${res.city ? res.city + ', ' : ''}${res.state || ''}`);
        }
      } catch {
        // ignore
      } finally {
        setPincodeLoading(false);
      }
    }
  };

  const handleCodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const current = input.value;

    if (['Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      return;
    }

    if (e.ctrlKey || e.metaKey) return;

    const key = e.key.toUpperCase();
    const dashIdx = current.indexOf('-');
    const letters = dashIdx === -1 ? current : current.slice(0, dashIdx);
    const digits = dashIdx === -1 ? '' : current.slice(dashIdx + 1);

    if (letters.length < 3) {
      if (/^[A-Z]$/.test(key)) return;
      e.preventDefault();
      return;
    }

    if (digits.length < 2) {
      if (/^\d$/.test(key)) return;
      e.preventDefault();
      return;
    }

    e.preventDefault();
  };

  const handleCodeChange = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    let letters = '';
    let digits = '';

    for (const ch of cleaned) {
      if (letters.length < 3 && /[A-Z]/.test(ch)) {
        letters += ch;
      } else if (letters.length === 3 && /\d/.test(ch) && digits.length < 2) {
        digits += ch;
      }
    }

    let formatted = letters;
    if (letters.length === 3) {
      formatted = `${letters}-${digits}`;
    }
    setForm((prev) => ({ ...prev, code: formatted }));
  };

  const isHubCodeComplete = form.code ? /^[A-Z]{3}-\d{2}$/.test(form.code) : false;
  const isPincodeValid = form.pincode ? /^[1-9][0-9]{5}$/.test(form.pincode) : false;

  const submit = async () => {
    setError('');
    const nameTrim = form.name.trim();
    if (!nameTrim) {
      setError('Hub name is required.');
      return;
    }
    if (nameTrim.length < 2) {
      setError('Hub name must be at least 2 characters.');
      return;
    }

    const codeTrim = (form.code || '').trim().toUpperCase();
    if (!codeTrim) {
      setError('Hub code is required (e.g. CHN-01, BLR-02).');
      return;
    }
    if (!/^[A-Z]{3}-\d{2}$/.test(codeTrim)) {
      setError('Hub code must follow 3 letters + 2 digits (e.g. CHN-01, BLR-02).');
      return;
    }

    const phoneCheck = validatePhone(form.phone || '', true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.message || 'Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!form.pincode || !/^[1-9][0-9]{5}$/.test(form.pincode.trim())) {
      setError('A valid 6-digit Indian pincode is required (e.g. 600001).');
      return;
    }

    if (form.daily_capacity !== undefined && form.daily_capacity !== null && String(form.daily_capacity).trim() !== '') {
      const cap = Number(form.daily_capacity);
      if (isNaN(cap) || cap < 0) {
        setError('Daily capacity cannot be negative.');
        return;
      }
    }

    if (!showPreview) {
      setShowPreview(true);
      return;
    }

    setSaving(true);
    try {
      const created = await hubsApi.create({
        ...form,
        name: nameTrim,
        code: codeTrim,
        city: form.city?.trim() || undefined,
        state: form.state?.trim() || undefined,
        pincode: form.pincode?.trim() || undefined,
        address: form.address?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        serviceable_pincodes: form.serviceable_pincodes?.trim() || undefined,
        operating_hours: form.operating_hours?.trim() || '08:00 AM - 08:00 PM',
        manager_id: form.manager_id ?? undefined,
        daily_capacity: form.daily_capacity !== undefined && form.daily_capacity !== null && String(form.daily_capacity).trim() !== ''
          ? Number(form.daily_capacity)
          : undefined,
      });
      setCreatedHub(created);
      onSaved();
    } catch (err: any) {
      setError(err?.message || 'Failed to create hub.');
    } finally {
      setSaving(false);
    }
  };

  const selectedManager = managers.find((m) => m.id === form.manager_id);

  return (
    <PortalModal onClose={onClose} title="Register New Operations Hub" maxWidth="max-w-xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm border border-rose-200 dark:border-rose-500/30 font-medium">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Name *</label>
          <input
            className="crm-input mt-1 w-full"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Chennai Central Distribution Center"
            required
          />
        </div>

        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Classification</label>
          <select
            className="crm-input mt-1 w-full"
            value={form.hub_type ?? 'spoke'}
            onChange={(e) => setForm({ ...form, hub_type: e.target.value })}
          >
            <option value="spoke">Spoke Hub (Regional Pickup &amp; Delivery)</option>
            <option value="mother_hub">Mother Hub (Primary Sortation &amp; Consolidation)</option>
            <option value="gateway">Gateway Hub (International Linehaul Exit)</option>
            <option value="micro_hub">Micro Hub (Hyperlocal Drop Point)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Code *</label>
              {isHubCodeComplete && (
                <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 size={12} /> Valid format
                </span>
              )}
            </div>
            <input
              className={cn(
                'crm-input mt-1 w-full font-mono uppercase',
                form.code && !isHubCodeComplete && 'border-amber-400 bg-amber-50/20 dark:bg-amber-500/10',
                isHubCodeComplete && 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              )}
              value={form.code ?? ''}
              onKeyDown={handleCodeKeyDown}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="CHN-01"
              autoComplete="off"
              spellCheck={false}
              required
            />
            <div className="text-[10px] text-[var(--text-muted)] mt-1 flex items-center justify-between">
              <span>Format: 3 letters + 2 digits (e.g. CHN-01)</span>
              <span className={isHubCodeComplete ? 'text-emerald-600 font-semibold' : ''}>
                {form.code?.replace('-', '').length || 0}/5
              </span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Official Contact Phone *</label>
            <input
              className="crm-input mt-1 w-full font-mono"
              value={form.phone ?? ''}
              maxLength={13}
              inputMode="numeric"
              onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d+]/g, '') })}
              placeholder="9876543210"
              required
            />
            <div className="text-[10px] text-[var(--text-muted)] mt-1">10-digit Indian mobile number (or +91XXXXXXXXXX)</div>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Physical Address</label>
          <input
            className="crm-input mt-1 w-full"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="No. 14, Grand Southern Trunk Road, Guindy"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Pincode *</label>
              {pincodeLoading ? (
                <Loader2 size={12} className="animate-spin text-emerald-600" />
              ) : isPincodeValid ? (
                <CheckCircle2 size={12} className="text-emerald-600" />
              ) : null}
            </div>
            <input
              className={cn(
                'crm-input mt-1 w-full font-mono',
                form.pincode && !isPincodeValid && 'border-amber-400 bg-amber-50/20 dark:bg-amber-500/10',
                isPincodeValid && 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              )}
              value={form.pincode ?? ''}
              maxLength={6}
              onChange={(e) => handlePincodeChange(e.target.value)}
              placeholder="600032"
              required
            />
            <div className="text-[10px] text-[var(--text-muted)] mt-1 flex items-center justify-between">
              <span>6 digits</span>
              <span>{form.pincode?.length || 0}/6</span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">City</label>
            <input
              className="crm-input mt-1 w-full"
              value={form.city ?? ''}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Chennai"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">State</label>
            <input
              className="crm-input mt-1 w-full"
              value={form.state ?? ''}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              placeholder="Tamil Nadu"
            />
          </div>
        </div>

        {pincodeMessage && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
            <span>{pincodeMessage}</span>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--border-soft)] space-y-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide flex items-center gap-1">
              <Gauge size={13} /> Daily Parcel Processing Capacity
            </label>
            <input
              type="number"
              min={0}
              className="crm-input mt-1 w-full"
              value={form.daily_capacity ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setForm({ ...form, daily_capacity: undefined });
                } else {
                  const num = Number(val);
                  setForm({ ...form, daily_capacity: isNaN(num) ? undefined : Math.max(0, num) });
                }
              }}
              placeholder="e.g. 500 parcels / day"
            />
          </div>

          <OperatingHoursPicker
            value={form.operating_hours || '08:00 AM - 08:00 PM'}
            onChange={(val) => setForm({ ...form, operating_hours: val })}
          />

          <PincodeChipsInput
            value={form.serviceable_pincodes || ''}
            onChange={(val) => setForm({ ...form, serviceable_pincodes: val })}
          />

          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
              Assign Hub Manager (Optional)
            </label>
            <select
              className="crm-input mt-1 w-full"
              value={form.manager_id ?? ''}
              onChange={(e) => setForm({ ...form, manager_id: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Unassigned (assign later)</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name || m.email} ({m.role.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>
        </div>

        {showPreview && !createdHub && (
          <div
            data-testid="hub-create-modal-preview"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5 text-xs space-y-1.5"
          >
            <div className="font-bold text-emerald-800 dark:text-emerald-300">
              Preview Before Creation — Confirm Hub Details
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[var(--text-primary)]">
              <span>Name: <strong>{form.name}</strong></span>
              <span>Code: <strong className="font-mono">{form.code}</strong></span>
              <span>City/State: <strong>{form.city || '—'}, {form.state || '—'}</strong></span>
              <span>Pincode: <strong className="font-mono">{form.pincode}</strong></span>
              <span>Capacity: <strong>{form.daily_capacity ?? 'Flexible'}</strong></span>
              <span>Manager: <strong>{selectedManager?.full_name || selectedManager?.email || 'Unassigned'}</strong></span>
            </div>
          </div>
        )}

        {createdHub && (
          <div
            data-testid="hub-create-modal-receipt"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs space-y-1 text-emerald-900 dark:text-emerald-200"
          >
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600" />
              Hub Registered Successfully (ID #{createdHub.id})
            </div>
            <div>
              <strong>{createdHub.name}</strong> ({createdHub.code}) · {createdHub.city || '—'} ·{' '}
              Capacity: {createdHub.daily_capacity ?? 'Flexible'}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-soft)]">
          {createdHub ? (
            <button type="button" onClick={onClose} className="crm-btn-primary">
              Done
            </button>
          ) : (
            <>
              {showPreview ? (
                <button type="button" onClick={() => setShowPreview(false)} className="crm-btn-secondary">
                  Back to Edit
                </button>
              ) : (
                <button type="button" onClick={onClose} className="crm-btn-secondary">
                  Cancel
                </button>
              )}
              <button type="button" onClick={submit} disabled={saving} className="crm-btn-primary">
                <Save size={14} />{' '}
                {saving
                  ? 'Registering Hub…'
                  : showPreview
                    ? 'Confirm & Register Hub'
                    : 'Preview & Validate Hub'}
              </button>
            </>
          )}
        </div>
      </div>
    </PortalModal>
  );
}

// ── Edit Hub Modal ──────────────────────────────────────────────────────────

function EditHubModal({
  hub,
  onClose,
  onSaved,
}: {
  hub: HubOut;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<HubUpdatePayload>({
    name: hub.name,
    code: hub.code ?? '',
    city: hub.city ?? '',
    state: hub.state ?? '',
    pincode: hub.pincode ?? '',
    address: hub.address ?? '',
    phone: hub.phone ?? '',
    hub_type: hub.hub_type ?? 'spoke',
    serviceable_pincodes: hub.serviceable_pincodes ?? '',
    daily_capacity: hub.daily_capacity ?? undefined,
    operating_hours: hub.operating_hours ?? '08:00 AM - 08:00 PM',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    const nameTrim = (form.name || '').trim();
    if (!nameTrim) {
      setError('Hub name is required.');
      return;
    }
    const phoneCheck = validatePhone(form.phone || '', true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.message || 'Please enter a valid 10-digit mobile number.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.update(hub.id, {
        ...form,
        name: nameTrim,
        code: form.code?.trim() || undefined,
        city: form.city?.trim() || undefined,
        state: form.state?.trim() || undefined,
        pincode: form.pincode?.trim() || undefined,
        address: form.address?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        serviceable_pincodes: form.serviceable_pincodes?.trim() || undefined,
        operating_hours: form.operating_hours?.trim() || '08:00 AM - 08:00 PM',
        daily_capacity: form.daily_capacity !== undefined && form.daily_capacity !== null && String(form.daily_capacity).trim() !== ''
          ? Number(form.daily_capacity)
          : undefined,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update hub.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title={`Edit Hub: ${hub.name}`} maxWidth="max-w-xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm border border-rose-200 dark:border-rose-500/30 font-medium">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Name *</label>
          <input
            className="crm-input mt-1 w-full"
            value={form.name ?? ''}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Code</label>
            <input
              className="crm-input mt-1 w-full font-mono uppercase"
              value={form.code ?? ''}
              maxLength={6}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="CHN-01"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Phone</label>
            <input
              className="crm-input mt-1 w-full font-mono"
              value={form.phone ?? ''}
              maxLength={15}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="9876543210"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Address</label>
          <input
            className="crm-input mt-1 w-full"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Pincode</label>
            <input
              className="crm-input mt-1 w-full font-mono"
              value={form.pincode ?? ''}
              maxLength={6}
              onChange={(e) => setForm({ ...form, pincode: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">City</label>
            <input
              className="crm-input mt-1 w-full"
              value={form.city ?? ''}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">State</label>
            <input
              className="crm-input mt-1 w-full"
              value={form.state ?? ''}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border-soft)] space-y-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Hub Classification</label>
            <select
              className="crm-input mt-1 w-full"
              value={form.hub_type ?? 'spoke'}
              onChange={(e) => setForm({ ...form, hub_type: e.target.value })}
            >
              <option value="spoke">Spoke Hub (Regional Pickup &amp; Delivery)</option>
              <option value="mother_hub">Mother Hub (Primary Sortation &amp; Consolidation)</option>
              <option value="gateway">Gateway Hub (International Linehaul Exit)</option>
              <option value="micro_hub">Micro Hub (Hyperlocal Drop Point)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Daily Capacity</label>
            <input
              type="number"
              min={0}
              className="crm-input mt-1 w-full"
              value={form.daily_capacity ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                setForm({ ...form, daily_capacity: val === '' ? undefined : Number(val) });
              }}
            />
          </div>

          <OperatingHoursPicker
            value={form.operating_hours || '08:00 AM - 08:00 PM'}
            onChange={(val) => setForm({ ...form, operating_hours: val })}
          />

          <PincodeChipsInput
            value={form.serviceable_pincodes || ''}
            onChange={(val) => setForm({ ...form, serviceable_pincodes: val })}
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-soft)]">
          <button type="button" onClick={onClose} className="crm-btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={saving} className="crm-btn-primary">
            <Save size={14} /> {saving ? 'Saving Changes…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ── Merge Hubs Modal ────────────────────────────────────────────────────────

function MergeHubModal({
  hubs,
  onClose,
  onSaved,
}: {
  hubs: HubOut[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [sourceId, setSourceId] = useState<string>('');
  const [targetId, setTargetId] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [preview, setPreview] = useState<HubMergePreviewOut | null>(null);
  const [mergeResult, setMergeResult] = useState<HubMergeOut | null>(null);
  const [confirmedPolicy, setConfirmedPolicy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const wizardStep = mergeResult ? 4 : preview ? (confirmedPolicy ? 3 : 2) : 1;

  const loadPreview = async () => {
    const sId = Number(sourceId);
    const tId = Number(targetId);
    if (!sId || !tId) {
      setError('Select both source and target hubs.');
      return;
    }
    if (sId === tId) {
      setError('Cannot merge a hub into itself.');
      return;
    }
    setPreviewing(true);
    setError('');
    setPreview(null);
    try {
      const p = await hubsApi.previewMerge(sId, {
        target_hub_id: tId,
        transfer_open_shipments: true,
        preserve_closed_history: true,
        transfer_staff: true,
        merge_pincodes: true,
      });
      setPreview(p);
    } catch (err: any) {
      setError(err?.message || 'Failed to inspect merge dependencies.');
    } finally {
      setPreviewing(false);
    }
  };

  const submit = async () => {
    if (!preview || !preview.can_merge) return;
    setSaving(true);
    setError('');
    try {
      const res = await hubsApi.merge(Number(sourceId), {
        target_hub_id: Number(targetId),
        transfer_open_shipments: true,
        preserve_closed_history: true,
        transfer_staff: true,
        merge_pincodes: true,
        reason: reason.trim() || undefined,
        confirmation_token: preview.confirmation_token || undefined,
      });
      setMergeResult(res);
      onSaved();
    } catch (err: any) {
      setError(err?.message || 'Failed to merge hubs.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Merge Operations Hubs" maxWidth="max-w-lg">
      <div className="space-y-4">
        {/* Stepper Indicator */}
        <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold uppercase tracking-wide">
          {[
            ['1. Select', 1],
            ['2. Preview', 2],
            ['3. Confirm', 3],
            ['4. Result', 4],
          ].map(([label, stepNum]) => (
            <div
              key={label}
              className={cn(
                'rounded-lg px-2 py-1 text-center border',
                wizardStep >= Number(stepNum)
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              )}
            >
              {label}
            </div>
          ))}
        </div>
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm border border-rose-200 dark:border-rose-500/30">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 space-y-1">
          <p className="font-bold">Controlled Consolidation Policy:</p>
          <p>
            Active staff rosters and open shipments transfer cleanly to the target hub. Historical delivered shipments remain preserved on the source hub, and active handovers/draft manifests block merge until resolved.
          </p>
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
            Source Hub (To Transfer &amp; Deactivate)
          </label>
          <select
            className="crm-input mt-1 w-full"
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">Select source hub…</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id} disabled={String(h.id) === targetId}>
                {h.name} {h.code ? `(${h.code})` : ''} {h.is_active ? '' : '[Inactive]'}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
            Target Destination Hub (Receiving Hub)
          </label>
          <select
            className="crm-input mt-1 w-full"
            value={targetId}
            onChange={(e) => {
              setTargetId(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">Select destination hub…</option>
            {hubs
              .filter((h) => h.is_active)
              .map((h) => (
                <option key={h.id} value={h.id} disabled={String(h.id) === sourceId}>
                  {h.name} {h.code ? `(${h.code})` : ''}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
            Consolidation Reason (Audit Trail)
          </label>
          <input
            className="crm-input mt-1 w-full text-xs"
            placeholder="e.g. Regional hub consolidation Q4"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {preview && !mergeResult && (
          <div className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-2.5 text-xs">
            <div className="font-bold text-[var(--text-primary)]">
              Impact Preview: {preview.source_hub_name} → {preview.target_hub_name}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <span>Staff to reassign: <strong>{preview.staff_to_transfer}</strong></span>
              <span>Open shipments: <strong>{preview.open_shipments_to_transfer}</strong></span>
              <span>Historical preserved: <strong>{preview.closed_shipments_preserved}</strong></span>
              <span>PIN coverage union: <strong>{preview.merged_pincodes_count}</strong></span>
            </div>
            {preview.blockers.length > 0 && (
              <div className="text-rose-600 font-semibold space-y-0.5">
                {preview.blockers.map((b, i) => <div key={i}>• Blocker: {b}</div>)}
              </div>
            )}
            {preview.warnings.length > 0 && (
              <div className="text-amber-700 dark:text-amber-300 space-y-0.5">
                {preview.warnings.map((w, i) => <div key={i}>• Warning: {w}</div>)}
              </div>
            )}
            {preview.can_merge && (
              <label className="flex items-start gap-2 pt-2 border-t border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedPolicy}
                  onChange={(e) => setConfirmedPolicy(e.target.checked)}
                />
                <span>
                  I confirm consolidating open operations into {preview.target_hub_name} while preserving {preview.source_hub_name} historical custody records.
                </span>
              </label>
            )}
          </div>
        )}

        {mergeResult && (
          <div
            data-testid="hub-merge-result-card"
            className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 space-y-2 text-xs text-emerald-900 dark:text-emerald-200"
          >
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600" />
              Consolidation Completed {mergeResult.merge_log_id ? `(Log #${mergeResult.merge_log_id})` : ''}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <span>Shipments Transferred: <strong>{mergeResult.shipments_transferred}</strong></span>
              <span>History Preserved: <strong>{mergeResult.closed_shipments_preserved}</strong></span>
              <span>Staff Transferred: <strong>{mergeResult.staff_transferred}</strong></span>
              <span>Rider Apps Moved: <strong>{mergeResult.rider_apps_transferred}</strong></span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-soft)]">
          {mergeResult ? (
            <button type="button" onClick={onClose} className="crm-btn-primary">
              Done
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose} className="crm-btn-secondary">
                Cancel
              </button>
              {!preview ? (
                <button
                  type="button"
                  onClick={loadPreview}
                  disabled={previewing || !sourceId || !targetId}
                  className="crm-btn-primary"
                >
                  {previewing ? 'Inspecting…' : 'Preview Merge Impact'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={saving || !preview.can_merge || !confirmedPolicy}
                  className="crm-btn-primary"
                >
                  <GitMerge size={14} /> {saving ? 'Merging…' : 'Confirm Consolidation'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </PortalModal>
  );
}

// ── Main Expanded Hubs Management Page ──────────────────────────────────────

export default function HubsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [hubs, setHubs] = useState<HubOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const HUBS_PAGE_SIZE = 24;
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [utilFilter, setUtilFilter] = useState<'all' | 'high' | 'moderate' | 'low'>('all');
  const [managerFilter, setManagerFilter] = useState<string>('all');
  const [networkSummary, setNetworkSummary] = useState<HubNetworkReportsOut | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [showCreate, setShowCreate] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [editingHub, setEditingHub] = useState<HubOut | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Quick Pincode Checker tool
  const [checkPin, setCheckPin] = useState('');
  const [pinResult, setPinResult] = useState<{ hubName: string; hubCode: string; hubId: number } | null | 'not_found'>(null);

  const canManage = !!user && CAN_MANAGE_HUBS.includes(user.role);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [data, netRep] = await Promise.all([
        hubsApi.list(),
        hubsApi.networkReports(7).catch(() => null),
      ]);
      setHubs(data);
      setNetworkSummary(netRep);
    } catch (err: any) {
      setError(err?.message || 'Failed to load hubs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleStatus = async (hub: HubOut, e: React.MouseEvent) => {
    e.stopPropagation();
    const activating = !hub.is_active;
    if (
      !activating &&
      !confirm(
        `Deactivate "${hub.name}"? Staff and shipments remain assigned, but this hub will be hidden from new dispatch selections.`
      )
    ) {
      return;
    }

    setTogglingId(hub.id);
    try {
      await hubsApi.changeStatus(hub.id, { is_active: activating });
      load();
    } catch (err: any) {
      setError(err?.message || 'Failed to toggle hub status.');
    } finally {
      setTogglingId(null);
    }
  };

  // Instant Pincode Serviceability Lookup
  const handleCheckPincode = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 6);
    setCheckPin(clean);
    if (clean.length === 6) {
      const matched = hubs.find((h) => {
        if (!h.is_active) return false;
        if (h.pincode === clean) return true;
        const pins = (h.serviceable_pincodes || '').split(',').map((p) => p.trim());
        return pins.includes(clean);
      });
      if (matched) {
        setPinResult({ hubName: matched.name, hubCode: matched.code || 'HUB', hubId: matched.id });
      } else {
        setPinResult('not_found');
      }
    } else {
      setPinResult(null);
    }
  };

  const networkMetricsByHubId = useMemo(() => {
    const map: Record<number, HubReportMetricsOut> = {};
    for (const m of networkSummary?.hubs || []) {
      map[m.hub_id] = m;
    }
    return map;
  }, [networkSummary]);

  // ── Metrics Computation ──
  const stats = useMemo(() => {
    const total = hubs.length;
    const active = hubs.filter((h) => h.is_active).length;
    const inactive = total - active;
    const totalStaff = hubs.reduce((acc, h) => {
      return acc + (h.staff_count ?? networkMetricsByHubId[h.id]?.staff_count ?? 0);
    }, 0);
    const totalShipments =
      networkSummary?.total_inventory ??
      hubs.reduce((acc, h) => acc + (networkMetricsByHubId[h.id]?.inventory_count ?? 0), 0);
    const totalCapacity = hubs.reduce((acc, h) => acc + (h.daily_capacity ?? 0), 0);
    const zeroStaffHubs = hubs.filter((h) => {
      const count = h.staff_count ?? networkMetricsByHubId[h.id]?.staff_count ?? 0;
      return h.is_active && count === 0;
    });

    return { total, active, inactive, totalStaff, totalShipments, totalCapacity, zeroStaffHubs };
  }, [hubs, networkMetricsByHubId, networkSummary]);

  const filterOptions = useMemo(() => {
    const cities = Array.from(new Set(hubs.map((h) => h.city).filter(Boolean) as string[])).sort();
    const states = Array.from(new Set(hubs.map((h) => h.state).filter(Boolean) as string[])).sort();
    const managers = Array.from(
      new Set(hubs.map((h) => h.manager_name).filter(Boolean) as string[])
    ).sort();
    return { cities, states, managers };
  }, [hubs]);

  // ── Filtered Hubs ──
  const filteredHubs = useMemo(() => {
    return hubs.filter((h) => {
      if (statusFilter === 'active' && !h.is_active) return false;
      if (statusFilter === 'inactive' && h.is_active) return false;
      if (cityFilter !== 'all' && (h.city || '') !== cityFilter) return false;
      if (stateFilter !== 'all' && (h.state || '') !== stateFilter) return false;
      if (typeFilter !== 'all' && (h.hub_type || 'spoke') !== typeFilter) return false;
      if (managerFilter !== 'all' && (h.manager_name || '') !== managerFilter) return false;

      if (utilFilter !== 'all') {
        const cap = h.daily_capacity || 0;
        const inHub = networkMetricsByHubId[h.id]?.inventory_count ?? 0;
        const util = cap > 0 ? Math.round((inHub / cap) * 100) : 0;
        if (utilFilter === 'high' && util < 80) return false;
        if (utilFilter === 'moderate' && (util < 40 || util >= 80)) return false;
        if (utilFilter === 'low' && util >= 40) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = h.name.toLowerCase().includes(q);
        const matchesCode = (h.code || '').toLowerCase().includes(q);
        const matchesCity = (h.city || '').toLowerCase().includes(q);
        const matchesState = (h.state || '').toLowerCase().includes(q);
        const matchesPin = (h.pincode || '').includes(q);
        const matchesPins = (h.serviceable_pincodes || '').includes(q);
        if (!matchesName && !matchesCode && !matchesCity && !matchesState && !matchesPin && !matchesPins) {
          return false;
        }
      }
      return true;
    });
  }, [hubs, statusFilter, cityFilter, stateFilter, typeFilter, utilFilter, managerFilter, networkMetricsByHubId, search]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, cityFilter, stateFilter, typeFilter, utilFilter, managerFilter, search]);

  const totalHubPages = Math.max(1, Math.ceil(filteredHubs.length / HUBS_PAGE_SIZE));
  const paginatedHubs = useMemo(() => {
    const safePage = Math.min(page, totalHubPages);
    const start = (safePage - 1) * HUBS_PAGE_SIZE;
    return filteredHubs.slice(start, start + HUBS_PAGE_SIZE);
  }, [filteredHubs, page, totalHubPages]);

  return (
    <div className="crm-smooth flex flex-col gap-6">
      {/* ── Page Header ─────────────────────────────────────────────────── */}
      <PageIntro
        icon={Building2}
        title="Hub Management"
        description="Physical logistics hubs & distribution centers — manage staff rosters, parcel inwarding, linehaul dispatches, and capacity throughput."
        stat={`${stats.active} of ${stats.total} Active`}
        actions={
          <>
            <button type="button" onClick={load} className="crm-btn-secondary" title="Reload hub data">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            {canManage && hubs.length > 1 && (
              <button type="button" onClick={() => setShowMerge(true)} className="crm-btn-secondary">
                <GitMerge size={14} />
                <span>Merge Hubs</span>
              </button>
            )}
            {canManage && (
              <button type="button" onClick={() => setShowCreate(true)} className="crm-btn-primary">
                <Plus size={15} />
                <span>New Hub</span>
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm border border-rose-200 dark:border-rose-500/30">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span className="font-semibold">{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="text-rose-500 hover:text-rose-700">
            <X size={15} />
          </button>
        </div>
      )}

      {/* ── CRM Contiguous 5-KPI Strip ────────────────────────────────────── */}
      <div className="@container">
        <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {/* Tile 1: Total Hubs */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch p-4 text-left transition-colors',
                statusFilter === 'all' ? 'bg-[var(--bg-hover)]' : TONES.sky.tint
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Total Hubs
                </span>
                <IconChip icon={Building2} tone="sky" size="sm" />
              </div>
              <div className="mt-2 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.total}
              </div>
              <div className="mt-2 text-xs font-medium text-[var(--text-muted)]">
                {stats.inactive > 0 ? `${stats.inactive} inactive facility` : 'All registered'}
              </div>
            </button>
          </li>

          {/* Tile 2: Active Centers (Featured Gradient) */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch p-4 text-left transition-colors',
                'bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white hover:brightness-110'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">
                  Active Facilities
                </span>
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <CheckCircle2 size={15} />
                </span>
              </div>
              <div className="mt-2 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-white">
                {stats.active}
              </div>
              <div className="mt-2 text-xs font-medium text-white/85">
                100% operational uptime
              </div>
            </button>
          </li>

          {/* Tile 3: Field Staff Roster */}
          <li className="bg-[var(--bg-card)]">
            <div className={cn('flex h-full w-full flex-col items-stretch p-4 text-left', TONES.amber.tint)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Field Staff Roster
                </span>
                <IconChip icon={Users} tone="amber" size="sm" />
              </div>
              <div className="mt-2 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.totalStaff}
              </div>
              <div className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                {stats.zeroStaffHubs.length > 0 ? `${stats.zeroStaffHubs.length} hub needs riders` : 'Active delivery fleet'}
              </div>
            </div>
          </li>

          {/* Tile 4: In-Facility Parcels */}
          <li className="bg-[var(--bg-card)]">
            <div className={cn('flex h-full w-full flex-col items-stretch p-4 text-left', TONES.indigo.tint)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  In-Hub Parcels
                </span>
                <IconChip icon={Package} tone="indigo" size="sm" />
              </div>
              <div className="mt-2 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.totalShipments}
              </div>
              <div className="mt-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                Across facility queues
              </div>
            </div>
          </li>

          {/* Tile 5: Daily Network Capacity */}
          <li className="bg-[var(--bg-card)] col-span-2 md:col-span-1">
            <div className={cn('flex h-full w-full flex-col items-stretch p-4 text-left', TONES.teal.tint)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Daily Capacity
                </span>
                <IconChip icon={Gauge} tone="teal" size="sm" />
              </div>
              <div className="mt-2 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.totalCapacity > 0 ? stats.totalCapacity.toLocaleString() : 'Flexible'}
              </div>
              <div className="mt-2 text-xs font-medium text-teal-700 dark:text-teal-300">
                Parcels / day combined
              </div>
            </div>
          </li>
        </ul>
      </div>

      {/* ── Authoritative Network Operations Telemetry Strip ───────────────── */}
      {networkSummary && (
        <div
          data-testid="hub-network-telemetry-strip"
          className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs"
        >
          <div className="crm-card p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Inactive Hubs</div>
            <div className="mt-1 text-lg font-black text-[var(--text-primary)] tabular-nums">
              {Math.max(0, networkSummary.total_hubs - networkSummary.active_hubs)}
            </div>
          </div>
          <div className="crm-card p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Pending Handovers</div>
            <div className="mt-1 text-lg font-black text-amber-600 tabular-nums">
              {networkSummary.total_pending_handovers}
            </div>
          </div>
          <div className="crm-card p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Verified Inventory</div>
            <div className="mt-1 text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
              {networkSummary.total_inventory}
            </div>
          </div>
          <div className="crm-card p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Aged &gt;48h</div>
            <div className="mt-1 text-lg font-black text-amber-600 tabular-nums">
              {networkSummary.total_over_48h}
            </div>
          </div>
          <div className="crm-card p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Open Exceptions</div>
            <div className="mt-1 text-lg font-black text-rose-600 tabular-nums">
              {networkSummary.total_open_exceptions}
            </div>
          </div>
        </div>
      )}

      {/* ── Network Command Insights Panels ─────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Panel 1: Throughput & Capacity Balance */}
        <Panel
          title="Network Capacity & Load Balance"
          icon={Gauge}
          tone="teal"
          action={
            <button
              type="button"
              onClick={() => router.push('/hub-reports')}
              className="text-xs font-semibold text-[var(--brand-primary)] hover:underline flex items-center gap-1"
            >
              Detailed Report <ChevronRight size={13} />
            </button>
          }
        >
          <div className="space-y-3">
            {hubs.slice(0, 12).map((h) => {
              const inHub = networkMetricsByHubId[h.id]?.inventory_count ?? 0;
              const cap = h.daily_capacity || 0;
              const pct = cap > 0 ? Math.min(100, Math.round((inHub / cap) * 100)) : 0;

              return (
                <div key={h.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-[var(--text-muted)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-soft)]">
                        {h.code || 'HUB'}
                      </span>
                      {h.name}
                    </span>
                    <span className="text-[var(--text-muted)] font-mono text-[11px]">
                      {inHub} / {cap > 0 ? cap.toLocaleString() : '∞'} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden border border-[var(--border-soft)]">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        pct > 85 ? 'bg-rose-500' : pct > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                      )}
                      style={{ width: `${cap > 0 ? Math.max(pct, 4) : 15}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Panel 2: Field Staff Distribution & Readiness */}
        <Panel
          title="Field Staff Distribution & Readiness"
          icon={Users}
          tone="amber"
          action={
            stats.zeroStaffHubs.length > 0 && (
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full">
                Attention needed
              </span>
            )
          }
        >
          <div className="space-y-2.5">
            {hubs.slice(0, 12).map((h) => {
              const staffCount = h.staff_count ?? networkMetricsByHubId[h.id]?.staff_count ?? 0;
              const isZero = staffCount === 0;

              return (
                <div
                  key={h.id}
                  onClick={() => router.push(`/hubs/${h.id}`)}
                  className="p-2.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] cursor-pointer flex items-center justify-between transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">{h.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1">
                      <span>{h.city || 'Regional'}</span>
                      <span>•</span>
                      <span>{h.operating_hours || '08 AM - 08 PM'}</span>
                    </div>
                  </div>
                  {isZero ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                      <AlertTriangle size={11} /> 0 Riders
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Users size={11} /> {staffCount} Staff
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Panel 3: Instant District & Pincode Servicing Lookup */}
        <Panel
          title="Pincode Serviceability Engine"
          icon={MapPin}
          tone="indigo"
          className="md:col-span-2 xl:col-span-1"
        >
          <div className="flex flex-col h-full justify-between gap-3">
            <div>
              <p className="text-xs text-[var(--text-muted)] mb-2">
                Instant network routing check: enter any Indian postal code to check hub assignment.
              </p>
              <div className="relative">
                <input
                  type="text"
                  maxLength={6}
                  value={checkPin}
                  onChange={(e) => handleCheckPincode(e.target.value)}
                  placeholder="Enter 6-digit Pincode (e.g. 600032)..."
                  className="crm-input w-full font-mono text-xs pr-8"
                />
                {checkPin && (
                  <button
                    type="button"
                    onClick={() => handleCheckPincode('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Lookup Result Indicator */}
              {pinResult && pinResult !== 'not_found' && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    Covered by {pinResult.hubName} ({pinResult.hubCode})
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push(`/hubs/${pinResult.hubId}`)}
                    className="mt-1 inline-flex items-center gap-1 font-semibold text-[11px] text-[var(--brand-primary)] hover:underline"
                  >
                    Jump to Workspace <ArrowRight size={12} />
                  </button>
                </div>
              )}

              {pinResult === 'not_found' && (
                <div className="mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>PIN {checkPin} is not explicitly registered to any active hub.</span>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--border-soft)] text-[11px] text-[var(--text-muted)] flex items-center justify-between">
              <span>Coverage active across 4 metropolitan regions</span>
              <span className="font-bold text-[var(--text-primary)]">UniEx Express</span>
            </div>
          </div>
        </Panel>
      </div>

      {/* ── Toolbar: Search, Filters & View Toggle ───────────────────────── */}
      <div className="crm-card border border-[var(--border-default)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs bg-[var(--bg-card)]">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[min(240px,100%)]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Search by facility name, code (e.g. BLR01), city, or pincode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="crm-input pl-9.5 pr-8 w-full text-sm font-medium"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Status Filter Tabs & View Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={cn(
                'px-3 py-1 rounded-lg transition-all',
                statusFilter === 'all'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              All ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={cn(
                'px-3 py-1 rounded-lg transition-all',
                statusFilter === 'active'
                  ? 'bg-[var(--bg-card)] text-emerald-700 dark:text-emerald-300 shadow-2xs font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              Active ({stats.active})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inactive')}
              className={cn(
                'px-3 py-1 rounded-lg transition-all',
                statusFilter === 'inactive'
                  ? 'bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 shadow-2xs font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              Inactive ({stats.inactive})
            </button>
          </div>

          <div className="h-4 w-px bg-[var(--border-soft)] mx-0.5" />

          {/* View Mode Toggle */}
          <div className="flex items-center p-0.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={cn(
                'p-1.5 rounded-lg transition-all',
                viewMode === 'cards'
                  ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
              title="Grid Cards View"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn(
                'p-1.5 rounded-lg transition-all',
                viewMode === 'table'
                  ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
              title="Data Table View"
            >
              <List size={15} />
            </button>
          </div>
        </div>

        {/* Multi-Dimensional Attribute Filters */}
        <div className="w-full flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-soft)] text-xs">
          <select
            aria-label="Filter by city"
            className="crm-input !text-xs !py-1.5 w-36"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
          >
            <option value="all">All Cities</option>
            {filterOptions.cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Filter by state"
            className="crm-input !text-xs !py-1.5 w-36"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
          >
            <option value="all">All States</option>
            {filterOptions.states.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          <select
            aria-label="Filter by hub type"
            className="crm-input !text-xs !py-1.5 w-36"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            <option value="mother_hub">Mother Hub</option>
            <option value="spoke">Spoke</option>
            <option value="micro_hub">Micro Hub</option>
            <option value="gateway">Gateway</option>
          </select>

          <select
            aria-label="Filter by utilization"
            className="crm-input !text-xs !py-1.5 w-40"
            value={utilFilter}
            onChange={(e) => setUtilFilter(e.target.value as 'all' | 'high' | 'moderate' | 'low')}
          >
            <option value="all">All Utilization</option>
            <option value="high">High Load (≥80%)</option>
            <option value="moderate">Moderate (40–79%)</option>
            <option value="low">Low (&lt;40%)</option>
          </select>

          {filterOptions.managers.length > 0 && (
            <select
              aria-label="Filter by hub manager"
              className="crm-input !text-xs !py-1.5 w-40"
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
            >
              <option value="all">All Managers</option>
              {filterOptions.managers.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ── Content View (Cards or Table) ─────────────────────────────────── */}
      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedHubs.map((hub) => {
            const inHubShipments = networkMetricsByHubId[hub.id]?.inventory_count ?? 0;
            const staffCount = hub.staff_count ?? networkMetricsByHubId[hub.id]?.staff_count ?? 0;
            const cap = hub.daily_capacity || 0;
            const utilization = cap > 0 ? Math.min(100, Math.round((inHubShipments / cap) * 100)) : 0;
            const serviceablePins = (hub.serviceable_pincodes || '')
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean);

            return (
              <div
                key={hub.id}
                data-testid={`hub-card-${hub.id}`}
                onClick={() => router.push(`/hubs/${hub.id}`)}
                className="crm-card p-5 flex flex-col justify-between hover:border-[var(--brand-primary)]/40 hover:-translate-y-0.5 transition-all cursor-pointer group relative"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-3">
                      <IconChip icon={Building2} tone="brand" size="lg" />
                      <div>
                        <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors leading-tight">
                          {hub.name}
                        </h3>
                        <div className="flex items-center gap-1.5 mt-1">
                          {hub.code && (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                              {hub.code}
                            </span>
                          )}
                          <Tag tone={hub.is_active ? 'brand' : 'slate'}>
                            {hub.is_active ? 'Active' : 'Inactive'}
                          </Tag>
                          {hub.hub_type && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                              {hub.hub_type.replace(/_/g, ' ')}
                            </span>
                          )}
                          {hub.state && (
                            <span className="text-[10px] text-[var(--text-muted)] font-medium">
                              {hub.state}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Location & Pincode */}
                  <div className="text-xs text-[var(--text-muted)] space-y-1 mb-3">
                    <div className="flex items-start gap-1.5">
                      <MapPin size={13} className="shrink-0 mt-0.5 text-[var(--text-secondary)]" />
                      <span className="line-clamp-2">
                        {[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'No street address provided'}
                      </span>
                    </div>
                    {hub.pincode && (
                      <div className="pl-4 font-mono font-bold text-[var(--text-primary)] text-[11px]">
                        PIN: {hub.pincode}
                      </div>
                    )}
                  </div>

                  {/* 4-Metric Operations Strip */}
                  <div className="grid grid-cols-4 gap-1.5 p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-center mb-3">
                    <div>
                      <div className="text-xs font-black text-[var(--text-primary)] flex items-center justify-center gap-0.5">
                        <Users size={11} className={staffCount === 0 ? 'text-rose-500' : 'text-amber-500'} />
                        {staffCount}
                      </div>
                      <div className="text-[9px] text-[var(--text-muted)] uppercase tracking-wider mt-0.5">Staff</div>
                    </div>
                    <div>
                      <div className="text-xs font-black text-[var(--text-primary)] flex items-center justify-center gap-0.5">
                        <Package size={11} className="text-indigo-500" />
                        {inHubShipments}
                      </div>
                      <div className="text-[9px] text-[var(--text-muted)] uppercase tracking-wider mt-0.5">In Hub</div>
                    </div>
                    <div>
                      <div className="text-xs font-black text-[var(--text-primary)] flex items-center justify-center gap-0.5">
                        <Gauge size={11} className="text-teal-500" />
                        {cap > 0 ? cap.toLocaleString() : '∞'}
                      </div>
                      <div className="text-[9px] text-[var(--text-muted)] uppercase tracking-wider mt-0.5">Capacity</div>
                    </div>
                    <div>
                      <div className="text-xs font-black text-[var(--text-primary)] flex items-center justify-center gap-0.5">
                        <Clock size={11} className="text-emerald-500" />
                        {hub.operating_hours ? hub.operating_hours.split('-')[0].trim() : '08 AM'}
                      </div>
                      <div className="text-[9px] text-[var(--text-muted)] uppercase tracking-wider mt-0.5">Hours</div>
                    </div>
                  </div>

                  {/* Capacity Progress Bar */}
                  {cap > 0 && (
                    <div className="mb-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Facility Load</span>
                        <span className="font-mono font-bold text-[var(--text-secondary)]">{utilization}%</span>
                      </div>
                      <div className="w-full bg-[var(--bg-surface)] h-1.5 rounded-full overflow-hidden border border-[var(--border-soft)]">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            utilization > 85 ? 'bg-rose-500' : utilization > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                          )}
                          style={{ width: `${Math.max(utilization, 5)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Coverage Chips */}
                  {serviceablePins.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)] mb-2 flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-[var(--text-secondary)]">Coverage:</span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] font-mono text-[10px] border border-[var(--border-soft)]">
                        {serviceablePins.slice(0, 3).join(', ')}
                        {serviceablePins.length > 3 ? ` +${serviceablePins.length - 3} more` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Actions Footer */}
                <div className="pt-3 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 mt-2">
                  <div className="flex items-center gap-1.5">
                    {canManage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingHub(hub);
                        }}
                        className="p-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                        title="Edit Hub Details"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={(e) => toggleStatus(hub, e)}
                        disabled={togglingId === hub.id}
                        className={cn(
                          'p-1.5 rounded-lg border transition-colors',
                          hub.is_active
                            ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:bg-rose-500/15 dark:border-rose-900/40 dark:hover:bg-rose-950/30'
                            : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:bg-emerald-500/15 dark:border-emerald-900/40 dark:hover:bg-emerald-950/30'
                        )}
                        title={hub.is_active ? 'Deactivate Hub' : 'Activate Hub'}
                      >
                        {togglingId === hub.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : hub.is_active ? (
                          <PowerOff size={13} />
                        ) : (
                          <Power size={13} />
                        )}
                      </button>
                    )}
                  </div>

                  <span className="text-xs font-bold text-[var(--brand-primary)] group-hover:underline flex items-center gap-1">
                    Open Workspace <ArrowRight size={13} />
                  </span>
                </div>
              </div>
            );
          })}

          {!loading && filteredHubs.length === 0 && (
            <div className="col-span-full py-16 text-center border-2 border-dashed border-[var(--border-soft)] rounded-2xl p-8 bg-[var(--bg-card)]">
              <Building2 size={36} className="mx-auto text-[var(--text-muted)] mb-3 opacity-40" />
              <p className="text-sm font-bold text-[var(--text-primary)]">No operations hubs match your query</p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
                {search ? 'Try clearing or modifying your search filter.' : 'Click "New Hub" above to register an operations facility.'}
              </p>
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-3 text-xs text-[var(--brand-primary)] font-bold hover:underline"
                >
                  Clear Search Filter
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ── Table View ─────────────────────────────────────────────────── */
        <div className="crm-card border border-[var(--border-default)] rounded-2xl overflow-hidden shadow-xs bg-[var(--bg-card)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[58rem] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-900/95 backdrop-blur-xs">
                <tr className="border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold text-xs uppercase tracking-wider">
                  <th className="py-3.5 px-4.5">Hub Facility</th>
                  <th className="py-3.5 px-4.5 whitespace-nowrap">Code</th>
                  <th className="py-3.5 px-4.5 whitespace-nowrap">City / State</th>
                  <th className="py-3.5 px-4.5 text-center whitespace-nowrap">Staff Roster</th>
                  <th className="py-3.5 px-4.5 text-center whitespace-nowrap">In Hub</th>
                  <th className="py-3.5 px-4.5 whitespace-nowrap">Daily Capacity</th>
                  <th className="py-3.5 px-4.5 whitespace-nowrap">Operating Hours</th>
                  <th className="py-3.5 px-4.5 whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-4.5 text-right whitespace-nowrap min-w-[120px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {paginatedHubs.map((hub) => {
                  const inHub = networkMetricsByHubId[hub.id]?.inventory_count ?? 0;
                  const staffCount = hub.staff_count ?? networkMetricsByHubId[hub.id]?.staff_count ?? 0;

                  return (
                    <tr
                      key={hub.id}
                      onClick={() => router.push(`/hubs/${hub.id}`)}
                      className="hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/[0.03] cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-4.5">
                        <div className="font-bold text-[14px] text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                          {hub.name}
                        </div>
                        {hub.pincode && (
                          <div className="text-xs text-[var(--text-muted)] font-mono font-medium mt-0.5">PIN: {hub.pincode}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4.5 whitespace-nowrap">
                        <span className="font-mono text-xs font-bold text-[var(--text-primary)] px-2.5 py-1 rounded-md border border-[var(--border-soft)] bg-slate-100 dark:bg-slate-800">
                          {hub.code || '—'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4.5 text-sm font-medium text-[var(--text-secondary)] whitespace-nowrap">
                        {[hub.city, hub.state].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="py-3.5 px-4.5 text-center whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full text-xs',
                            staffCount === 0
                              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/40'
                              : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40'
                          )}
                        >
                          <Users size={12} /> {staffCount} Staff
                        </span>
                      </td>
                      <td className="py-3.5 px-4.5 text-center font-mono font-bold text-sm tabular-nums whitespace-nowrap text-[var(--text-primary)]">
                        {inHub}
                      </td>
                      <td className="py-3.5 px-4.5 text-sm font-semibold text-[var(--text-secondary)] whitespace-nowrap">
                        {hub.daily_capacity ? `${hub.daily_capacity.toLocaleString()} / day` : 'Flexible'}
                      </td>
                      <td className="py-3.5 px-4.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        {hub.operating_hours || '08:00 AM - 08:00 PM'}
                      </td>
                      <td className="py-3.5 px-4.5 whitespace-nowrap">
                        <Tag tone={hub.is_active ? 'brand' : 'slate'}>
                          {hub.is_active ? 'Active' : 'Inactive'}
                        </Tag>
                      </td>
                      <td className="py-3.5 px-4.5 text-right whitespace-nowrap min-w-[120px]">
                        <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => setEditingHub(hub)}
                              className="p-1.5 rounded-lg border border-transparent hover:border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-all"
                              title="Edit"
                            >
                              <Pencil size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => router.push(`/hubs/${hub.id}`)}
                            className="p-1.5 rounded-lg border border-[var(--brand-primary)]/20 text-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white transition-all"
                            title="Open Workspace"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && filteredHubs.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[var(--text-muted)] font-medium">
                      No operations hubs match your query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {filteredHubs.length > HUBS_PAGE_SIZE && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] text-xs font-semibold">
          <span className="text-[var(--text-muted)]">
            Showing {(page - 1) * HUBS_PAGE_SIZE + 1}–{Math.min(page * HUBS_PAGE_SIZE, filteredHubs.length)} of {filteredHubs.length} hubs
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-[var(--text-primary)] tabular-nums">
              Page {page} / {totalHubPages}
            </span>
            <button
              type="button"
              disabled={page >= totalHubPages}
              onClick={() => setPage((p) => Math.min(totalHubPages, p + 1))}
              className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ── Embedded Hub Management AI Assistant ──────────────────────────── */}
      <SectionHubAIAssistant section="hubs" onActionCompleted={() => { void load(); }} />

      {/* ── Modals ───────────────────────────────────────────────────────── */}
      {showCreate && <HubFormModal onClose={() => setShowCreate(false)} onSaved={load} />}
      {editingHub && <EditHubModal hub={editingHub} onClose={() => setEditingHub(null)} onSaved={load} />}
      {showMerge && <MergeHubModal hubs={hubs} onClose={() => setShowMerge(false)} onSaved={load} />}
    </div>
  );
}
