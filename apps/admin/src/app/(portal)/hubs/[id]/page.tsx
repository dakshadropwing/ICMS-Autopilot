'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubDetailOut, HubUpdatePayload } from '@/lib/api';
import { validatePhone, validateHubCode } from '@/lib/validation';
import { lookupIndianPincode } from '@/lib/pincode';
import { OperatingHoursPicker, PincodeChipsInput } from '@/components/hub/HubFormFields';
import {
  Building2,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  Pencil,
  Save,
  Power,
  PowerOff,
  Clock,
  Gauge,
  MapPin,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PortalModal from '../../components/PortalModal';
import HubWorkspace from '@/components/hub/HubWorkspace';

const CAN_MANAGE_STAFF_ROLES = ['admin', 'superadmin', 'hub_manager'];
const CAN_MANAGE_HUB_ROLES = ['admin', 'superadmin'];

function EditHubModal({
  hub,
  onClose,
  onSaved,
}: {
  hub: HubDetailOut;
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
    serviceable_pincodes: hub.serviceable_pincodes ?? '',
    daily_capacity: hub.daily_capacity ?? undefined,
    operating_hours: hub.operating_hours ?? '08:00 AM - 08:00 PM',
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

  const handleCodeChange = (raw: string) => {
    const val = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    let letters = '';
    let digits = '';

    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      if (letters.length < 3) {
        if (/[A-Z]/.test(ch)) {
          letters += ch;
        }
      } else {
        if (ch === '-' && digits.length === 0) continue;
        if (/\d/.test(ch) && digits.length < 2) {
          digits += ch;
        }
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
    const nameTrim = (form.name || '').trim();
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
      setError('A valid 6-digit Indian postal code is required (e.g. 600001).');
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
      await hubsApi.update(hub.id, {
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
      setError(err?.message || 'Failed to update hub.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Edit Hub" maxWidth="max-w-xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-sm border border-red-200 dark:border-red-500/30 font-medium">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Hub Name *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.name ?? ''}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Hub Code *</label>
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
                  : 'border-slate-200 focus:ring-1 focus:ring-emerald-500'
              }`}
              value={form.code ?? ''}
              maxLength={6}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="CHN-01"
            />
            <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
              <span>Format: 3 letters + 2 digits (e.g. CHN-01, KUM-02)</span>
              <span>{form.code?.length || 0}/6</span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Phone *</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none font-mono"
              value={form.phone ?? ''}
              maxLength={15}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <div className="text-[10px] text-slate-400 mt-1">10-digit mobile number</div>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Address</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Pincode *</label>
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
                  : 'border-slate-200 focus:ring-1 focus:ring-emerald-500'
              }`}
              value={form.pincode ?? ''}
              maxLength={6}
              onChange={(e) => handlePincodeChange(e.target.value)}
              placeholder="600001"
            />
            <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
              <span>6 digits (e.g. 600001)</span>
              <span>{form.pincode?.length || 0}/6</span>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">City</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.city ?? ''}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">State</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.state ?? ''}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
        </div>

        {pincodeMessage && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30">
            <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
            <span>{pincodeMessage}</span>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide flex items-center gap-1">
              <Gauge size={12} /> Daily Capacity (Parcels)
            </label>
            <input
              type="number"
              min={0}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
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

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            <Save size={14} /> {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

export default function HubDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const hubId = parseInt(params.id as string, 10);

  const [hub, setHub] = useState<HubDetailOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showEdit, setShowEdit] = useState(false);
  const [togglingActive, setTogglingActive] = useState(false);

  const canManageStaff = !!user && CAN_MANAGE_STAFF_ROLES.includes(user.role);
  const canManageHub = !!user && CAN_MANAGE_HUB_ROLES.includes(user.role);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await hubsApi.get(hubId);
      setHub(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load hub.');
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    if (hubId) load();
  }, [hubId, load]);

  const toggleActive = async () => {
    if (!hub) return;
    const activating = !hub.is_active;
    if (
      !activating &&
      !confirm(
        `Deactivate "${hub.name}"? Staff and shipments stay assigned, but the hub is hidden from new assignment flows.`
      )
    ) {
      return;
    }
    setTogglingActive(true);
    setError('');
    try {
      if (activating) {
        await hubsApi.update(hub.id, { is_active: true });
      } else {
        await hubsApi.remove(hub.id);
      }
      load();
    } catch (err: any) {
      setError(err?.message || 'Failed to update hub status.');
    } finally {
      setTogglingActive(false);
    }
  };

  if (loading && !hub) {
    return <div className="p-8 text-center text-slate-400">Loading hub workspace…</div>;
  }

  if (!hub) {
    return (
      <div className="p-8 text-center">
        {error && <div className="text-red-600 dark:text-red-400 text-sm mb-3">{error}</div>}
        <button onClick={() => router.push('/hubs')} className="text-sm text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer">
          ← Back to Hubs
        </button>
      </div>
    );
  }

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <button
        onClick={() => router.push('/hubs')}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer w-fit"
      >
        <ArrowLeft size={14} /> All Hubs
      </button>

      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            {hub.name}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            {[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'No address on file'} · {hub.is_active ? 'Active Hub' : 'Inactive Hub'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={load}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
          {canManageHub && (
            <>
              <Button variant="outline" className="btn-compact" onClick={() => setShowEdit(true)}>
                <Pencil size={14} aria-hidden="true" />
                Edit Hub
              </Button>
              <Button
                variant={hub.is_active ? 'danger' : 'primary'}
                className="btn-compact"
                onClick={toggleActive}
                disabled={togglingActive}
              >
                {hub.is_active ? <PowerOff size={14} aria-hidden="true" /> : <Power size={14} aria-hidden="true" />}
                {hub.is_active ? 'Deactivate' : 'Activate'}
              </Button>
            </>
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

      <HubWorkspace hub={hub} canManageStaff={canManageStaff} onRefresh={load} />

      {showEdit && <EditHubModal hub={hub} onClose={() => setShowEdit(false)} onSaved={load} />}
    </div>
  );
}
