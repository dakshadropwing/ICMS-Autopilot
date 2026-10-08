'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubOut, HubCreatePayload } from '@/lib/api';
import { validatePhone, validateHubCode } from '@/lib/validation';
import { lookupIndianPincode } from '@/lib/pincode';
import { OperatingHoursPicker, PincodeChipsInput } from '@/components/hub/HubFormFields';
import {
  Building2,
  Plus,
  RefreshCw,
  AlertCircle,
  Save,
  ChevronRight,
  GitMerge,
  Clock,
  Gauge,
  MapPin,
  Loader2,
  CheckCircle2,
  Users,
  Boxes,
} from 'lucide-react';
import PortalModal from '../components/PortalModal';
import { Button } from '@uniex/shared-ui';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const CAN_MANAGE_HUBS = ['admin', 'superadmin'];

function HubFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<HubCreatePayload>({
    name: '',
    code: '',
    city: '',
    state: '',
    pincode: '',
    address: '',
    phone: '',
    serviceable_pincodes: '',
    daily_capacity: undefined,
    operating_hours: '08:00 AM - 08:00 PM',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeMessage, setPincodeMessage] = useState('');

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
    const current = input.value; // already formatted like "CH", "CHN", "CHN-", "CHN-0", "CHN-01"

    // Always allow: backspace, delete, tab, escape, arrow keys, home, end
    if (['Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      return;
    }

    // Prevent anything that's not a letter or digit (no ctrl shortcuts like Ctrl+A etc.)
    if (e.ctrlKey || e.metaKey) return;

    const key = e.key.toUpperCase();

    // Determine segments from current formatted value
    const dashIdx = current.indexOf('-');
    const letters = dashIdx === -1 ? current : current.slice(0, dashIdx);
    const digits = dashIdx === -1 ? '' : current.slice(dashIdx + 1);

    if (letters.length < 3) {
      // Expecting a letter
      if (/^[A-Z]$/.test(key)) {
        // Allow — the change event will handle the rest
        return;
      }
      // Block everything else while building letters
      e.preventDefault();
      return;
    }

    // letters === 3, we should be at "CHN" or "CHN-" or "CHN-0" or "CHN-01"
    if (digits.length < 2) {
      // Expecting a digit
      if (/^\d$/.test(key)) {
        // Allow — change event handles it
        return;
      }
      e.preventDefault();
      return;
    }

    // Full code already entered (CHN-01), block all further input
    e.preventDefault();
  };

  const handleCodeChange = (raw: string) => {
    // Strip everything except uppercase letters and digits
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
      setError('Hub code is required (e.g. CHN-01, KUM-02).');
      return;
    }
    if (!/^[A-Z]{3}-\d{2}$/.test(codeTrim)) {
      setError('Hub code must follow the 3-letter city code + 2-digit format (e.g. CHN-01, KUM-02).');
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

    setSaving(true);
    try {
      await hubsApi.create({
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
        daily_capacity: form.daily_capacity !== undefined && form.daily_capacity !== null && String(form.daily_capacity).trim() !== ''
          ? Number(form.daily_capacity)
          : undefined,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create hub.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="New Hub" maxWidth="max-w-xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-sm border border-red-200 dark:border-red-500/30 font-medium">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Hub Name *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Chennai Central"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Hub Code *</label>
              {isHubCodeComplete && (
                <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 size={12} /> Valid format
                </span>
              )}
            </div>
            <input
              className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm font-mono uppercase outline-none transition-colors ${
                form.code && !isHubCodeComplete
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10'
                  : isHubCodeComplete
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-white/10 focus:ring-1 focus:ring-emerald-500'
              }`}
              value={form.code ?? ''}
              onKeyDown={handleCodeKeyDown}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="CHN-01"
              autoComplete="off"
              spellCheck={false}
            />
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 flex items-center justify-between">
              <span>Format: 3 letters + 2 digits (e.g. CHN-01, KUM-02)</span>
              <span className={isHubCodeComplete ? 'text-emerald-600 font-semibold' : ''}>
                {form.code?.replace('-', '').length || 0}/5
              </span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Phone *</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none font-mono"
              value={form.phone ?? ''}
              maxLength={15}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
            />
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">10-digit mobile number</div>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Address</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="No. 14, Grand Southern Trunk Road"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Pincode *</label>
              {pincodeLoading ? (
                <Loader2 size={12} className="animate-spin text-emerald-600" />
              ) : isPincodeValid ? (
                <CheckCircle2 size={12} className="text-emerald-600" />
              ) : null}
            </div>
            <input
              className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm font-mono outline-none transition-colors ${
                form.pincode && !isPincodeValid
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10'
                  : isPincodeValid
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-white/10 focus:ring-1 focus:ring-emerald-500'
              }`}
              value={form.pincode ?? ''}
              maxLength={6}
              onChange={(e) => handlePincodeChange(e.target.value)}
              placeholder="600001"
            />
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 flex items-center justify-between">
              <span>6 digits (e.g. 600001)</span>
              <span>{form.pincode?.length || 0}/6</span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">City</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.city ?? ''}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Chennai"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">State</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.state ?? ''}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              placeholder="Tamil Nadu"
            />
          </div>
        </div>

        {pincodeMessage && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30">
            <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
            <span>{pincodeMessage}</span>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide flex items-center gap-1">
              <Gauge size={12} /> Daily Capacity (Parcels)
            </label>
            <input
              type="number"
              min={0}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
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
              placeholder="e.g. 500 (must be 0 or greater)"
            />
          </div>

          {/* Clock-styled Operating Hours */}
          <OperatingHoursPicker
            value={form.operating_hours || '08:00 AM - 08:00 PM'}
            onChange={(val) => setForm({ ...form, operating_hours: val })}
          />

          {/* Interactive Serviceable Pincodes */}
          <PincodeChipsInput
            value={form.serviceable_pincodes || ''}
            onChange={(val) => setForm({ ...form, serviceable_pincodes: val })}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            <Save size={14} /> {saving ? 'Saving…' : 'Create Hub'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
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
    const sourceHub = hubs.find((h) => h.id === sId);
    const targetHub = hubs.find((h) => h.id === tId);
    if (!confirm(`Are you sure you want to merge "${sourceHub?.name}" into "${targetHub?.name}"? All staff and shipments will be transferred, and the source hub will be deactivated.`)) {
      return;
    }

    setSaving(true);
    setError('');
    try {
      await hubsApi.merge(sId, { target_hub_id: tId });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to merge hubs.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Merge Hubs" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Transfer all staff roster members and shipments from the source hub to the target hub. The source hub will be soft-deactivated.
        </p>
        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Source Hub (To Deactivate)</label>
          <select
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm"
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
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
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Target Destination Hub</label>
          <select
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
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
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={submit} disabled={saving || !sourceId || !targetId} className="btn-primary">
            <GitMerge size={14} /> {saving ? 'Merging…' : 'Confirm Merge'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

export default function HubsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [hubs, setHubs] = useState<HubOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showMerge, setShowMerge] = useState(false);

  const canManage = !!user && CAN_MANAGE_HUBS.includes(user.role);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await hubsApi.list();
      setHubs(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load hubs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeHubs = hubs.filter((h) => h.is_active).length;
  const totalStaff = hubs.reduce((sum, h) => sum + (h.staff_count ?? 0), 0);
  const totalCapacity = hubs.reduce((sum, h) => sum + (h.daily_capacity ?? 0), 0);

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Hub Management
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Physical hubs & operations centers — staff rosters, shipments, serviceable pincodes, and throughput capacity. {hubs.length} hub{hubs.length === 1 ? '' : 's'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={load}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
          {canManage && hubs.length > 1 && (
            <Button variant="outline" className="btn-compact" onClick={() => setShowMerge(true)}>
              <GitMerge size={14} aria-hidden="true" />
              Merge Hubs
            </Button>
          )}
          {canManage && (
            <Button variant="primary" className="btn-compact" onClick={() => setShowCreate(true)}>
              <Plus size={14} aria-hidden="true" />
              New Hub
            </Button>
          )}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300"
        >
          <AlertCircle size={14} aria-hidden="true" /> {error}
        </div>
      )}

      {/* KPI strip — featured hub-count tile anchors the row, matching the Finance/Operations dashboard pattern */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-cyan-800 to-cyan-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Hubs</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Building2 size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {hubs.length}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">Operations centers network-wide</span>
            </div>
          </li>

          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-teal-50 dark:bg-teal-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Active Hubs</span>
                <IconChip icon={CheckCircle2} tone="teal" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {activeHubs}
              </span>
              <span className="mt-2 text-xs font-medium text-teal-700 dark:text-teal-300">
                {hubs.length - activeHubs} inactive
              </span>
            </div>
          </li>

          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Field Staff</span>
                <IconChip icon={Users} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {totalStaff}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Assigned across all hubs</span>
            </div>
          </li>

          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-indigo-50 dark:bg-indigo-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Daily Network Capacity</span>
                <IconChip icon={Boxes} tone="indigo" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {totalCapacity > 0 ? totalCapacity.toLocaleString('en-IN') : '—'}
              </span>
              <span className="mt-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">Parcels / day, configured hubs</span>
            </div>
          </li>
        </ul>
      </div>

      <div className="table-card">
        <div className="table-card__toolbar">
          <div className="flex items-center gap-2.5">
            <IconChip icon={Building2} tone="teal" />
            <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">All Hubs</h2>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Hub Name</th>
                <th>Code</th>
                <th>City / State</th>
                <th>Staff</th>
                <th>Daily Capacity</th>
                <th>Operating Hours</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {hubs.map((hub) => (
                <tr key={hub.id} onClick={() => router.push(`/hubs/${hub.id}`)} className="is-clickable">
                  <td className="font-semibold text-slate-800 dark:text-white">
                    <div>{hub.name}</div>
                    {hub.pincode && (
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">PIN: {hub.pincode}</div>
                    )}
                  </td>
                  <td className="cell-mono">{hub.code || '—'}</td>
                  <td className="text-slate-500 dark:text-slate-400">
                    {[hub.city, hub.state].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td className="cell-num text-slate-700 dark:text-slate-300 font-semibold">{hub.staff_count ?? 0}</td>
                  <td className="text-slate-600 dark:text-slate-300">
                    {hub.daily_capacity ? `${hub.daily_capacity.toLocaleString()} parcels/day` : '—'}
                  </td>
                  <td className="text-slate-500 dark:text-slate-400 text-xs">
                    {hub.operating_hours || '—'}
                  </td>
                  <td>
                    <span className={`badge ${hub.is_active ? 'badge-green' : 'badge-gray'}`}>
                      {hub.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="text-right text-slate-400 dark:text-slate-500">
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
              {!loading && hubs.length === 0 && (
                <tr>
                  <td colSpan={8} className="cell-empty">
                    No hubs configured yet. Click &ldquo;New Hub&rdquo; to create your first operations hub.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && <HubFormModal onClose={() => setShowCreate(false)} onSaved={load} />}
      {showMerge && <MergeHubModal hubs={hubs} onClose={() => setShowMerge(false)} onSaved={load} />}
    </div>
  );
}
