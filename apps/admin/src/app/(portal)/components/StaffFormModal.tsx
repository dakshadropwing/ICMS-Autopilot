'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Save, Send } from 'lucide-react';
import { staffAdminApi, type StaffRecord } from '@uniex/api-client';
import { getApiBaseUrl } from '@/lib/api';
import { validateEmail, validateFullName, validatePassword, validatePhone } from '@/lib/validation';
import PortalModal from './PortalModal';

const EDITABLE_STAFF_ROLES = [
  'operations',
  'hub_manager',
  'pickup_executive',
  'driver',
  'sorting_staff',
  'dispatch_staff',
  'finance',
  'crm',
  'marketing',
  'admin',
];

export function StaffCreateEditModal({
  staff,
  allStaff,
  onClose,
  onDone,
}: {
  staff?: StaffRecord | null;
  allStaff: StaffRecord[];
  onClose: () => void;
  onDone: () => void;
}) {
  const isEdit = Boolean(staff);
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [form, setForm] = useState({
    full_name: staff?.full_name || '',
    email: staff?.email || '',
    phone: staff?.phone || '',
    employee_code: staff?.employee_code || '',
    department: staff?.department || '',
    designation: staff?.designation || '',
    role: staff?.role || 'operations',
    hub_id: staff?.hub_id ? String(staff.hub_id) : '',
    reporting_manager_id: staff?.reporting_manager_id ? String(staff.reporting_manager_id) : '',
    employment_type: staff?.employment_type || 'full_time',
    joining_date: staff?.joining_date ? staff.joining_date.slice(0, 10) : '',
    address: staff?.address || '',
    identification_ref: staff?.identification_ref || '',
    profile_image_url: staff?.profile_image_url || '',
    emergency_contact_name: staff?.emergency_contact_name || '',
    emergency_contact_phone: staff?.emergency_contact_phone || '',
    setManualPassword: false,
    password: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdBanner, setCreatedBanner] = useState<{ code: string; email: string; invite: boolean } | null>(
    null
  );

  useEffect(() => {
    fetch(`${getApiBaseUrl()}/api/hubs`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setHubs(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const nChk = validateFullName(form.full_name, 'Full Name', true);
    if (!nChk.valid) {
      setError(nChk.message || 'Full name is required.');
      return;
    }
    const eChk = validateEmail(form.email, true);
    if (!eChk.valid) {
      setError(eChk.message || 'Valid email is required.');
      return;
    }
    const fieldRole = form.role === 'pickup_executive' || form.role === 'driver';
    if (form.phone || fieldRole) {
      const pChk = validatePhone(form.phone, fieldRole);
      if (!pChk.valid) {
        setError(pChk.message || 'Valid phone number is required for field staff.');
        return;
      }
    }
    if (form.role === 'hub_manager' && !form.hub_id) {
      setError('A hub assignment is required for hub managers.');
      return;
    }
    if (!isEdit && form.setManualPassword) {
      const pwChk = validatePassword(form.password, true);
      if (!pwChk.valid) {
        setError(pwChk.message || 'Password must be min 8 chars with uppercase and digit.');
        return;
      }
    }

    setSaving(true);
    try {
      const basePayload: Record<string, any> = {
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        employee_code: form.employee_code.trim() || null,
        department: form.department.trim() || null,
        designation: form.designation.trim() || null,
        role: form.role,
        hub_id: form.hub_id ? Number(form.hub_id) : null,
        reporting_manager_id: form.reporting_manager_id ? Number(form.reporting_manager_id) : null,
        employment_type: form.employment_type,
        joining_date: form.joining_date ? `${form.joining_date}T00:00:00` : null,
        address: form.address.trim() || null,
        identification_ref: form.identification_ref.trim() || null,
        profile_image_url: form.profile_image_url.trim() || null,
        emergency_contact_name: form.emergency_contact_name.trim() || null,
        emergency_contact_phone: form.emergency_contact_phone.trim() || null,
      };

      if (isEdit && staff) {
        await staffAdminApi.updateStaff(staff.id, basePayload);
        onDone();
        onClose();
      } else {
        if (form.setManualPassword && form.password.trim()) {
          basePayload.password = form.password.trim();
          basePayload.send_invite = false;
        } else {
          basePayload.send_invite = true;
        }
        const res = await staffAdminApi.createStaff(basePayload);
        onDone();
        setCreatedBanner({
          code: res.staff.employee_code,
          email: res.staff.email,
          invite: res.invitation_mode,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save staff member');
    } finally {
      setSaving(false);
    }
  };

  if (createdBanner) {
    return (
      <PortalModal isOpen={true} onClose={onClose} title="Staff Onboarding Recorded" maxWidth="max-w-md">
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5 text-sm">
              <CheckCircle2 size={16} />
              <span>{createdBanner.invite ? 'Onboarding Invite Dispatched' : 'Staff Account Activated'}</span>
            </div>
            <p>
              Staff ID <strong className="font-mono">{createdBanner.code}</strong> ({createdBanner.email}) has been registered securely. Plaintext credentials are never stored or displayed.
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn-primary w-full justify-center py-2.5 text-xs">
            Done
          </button>
        </div>
      </PortalModal>
    );
  }

  return (
    <PortalModal
      isOpen={true}
      onClose={onClose}
      title={isEdit ? `Edit Staff: ${staff?.full_name || staff?.email}` : 'Add Staff & Onboarding'}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {error && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              placeholder="Rahul Sharma"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Email *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="rahul@company.in"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Phone Number
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Employee ID (auto if blank)
            </label>
            <input
              type="text"
              value={form.employee_code}
              onChange={(e) => setForm((f) => ({ ...f, employee_code: e.target.value }))}
              placeholder="EMP-0102"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Role *
            </label>
            <select
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              {EDITABLE_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Assigned Branch / Hub
            </label>
            <select
              value={form.hub_id}
              onChange={(e) => setForm((f) => ({ ...f, hub_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="">Organisation-wide</option>
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.code}) — {h.city}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Department
            </label>
            <input
              type="text"
              value={form.department}
              onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
              placeholder="Operations / Fleet / Finance"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Designation
            </label>
            <input
              type="text"
              value={form.designation}
              onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
              placeholder="Senior Operations Coordinator"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Reporting Manager
            </label>
            <select
              value={form.reporting_manager_id}
              onChange={(e) => setForm((f) => ({ ...f, reporting_manager_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="">None</option>
              {allStaff
                .filter((m) => !staff || m.id !== staff.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.email} ({m.role})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Employment Type
            </label>
            <select
              value={form.employment_type}
              onChange={(e) => setForm((f) => ({ ...f, employment_type: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="full_time">Full Time</option>
              <option value="part_time">Part Time</option>
              <option value="contract">Contract</option>
              <option value="intern">Intern</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Joining Date
            </label>
            <input
              type="date"
              value={form.joining_date}
              onChange={(e) => setForm((f) => ({ ...f, joining_date: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Identification Ref (masked / ID)
            </label>
            <input
              type="text"
              value={form.identification_ref}
              onChange={(e) => setForm((f) => ({ ...f, identification_ref: e.target.value }))}
              placeholder="PAN / DL / Govt ID ref"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Emergency Contact Name
            </label>
            <input
              type="text"
              value={form.emergency_contact_name}
              onChange={(e) => setForm((f) => ({ ...f, emergency_contact_name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Emergency Contact Phone
            </label>
            <input
              type="text"
              value={form.emergency_contact_phone}
              onChange={(e) => setForm((f) => ({ ...f, emergency_contact_phone: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Profile Image URL (optional)
            </label>
            <input
              type="url"
              value={form.profile_image_url}
              onChange={(e) => setForm((f) => ({ ...f, profile_image_url: e.target.value }))}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
        </div>

        {!isEdit && (
          <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.setManualPassword}
                onChange={(e) => setForm((f) => ({ ...f, setManualPassword: e.target.checked }))}
              />
              <span>Set initial password instead of sending passwordless onboarding invite</span>
            </label>
            {form.setManualPassword && (
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Min 8 chars, 1 uppercase, 1 digit"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
              />
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
          <button type="button" onClick={onClose} className="btn-outline text-xs py-2 px-4">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs py-2 px-4">
            {saving ? <RefreshCw size={13} className="animate-spin" /> : isEdit ? <Save size={13} /> : <Send size={13} />}
            <span>{saving ? 'Saving...' : isEdit ? 'Save Staff Updates' : 'Create Staff & Onboard'}</span>
          </button>
        </div>
      </form>
    </PortalModal>
  );
}
