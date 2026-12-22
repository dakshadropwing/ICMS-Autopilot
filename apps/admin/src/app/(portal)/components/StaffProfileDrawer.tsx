'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { staffAdminApi, type StaffProfileDetail } from '@uniex/api-client';

const formatLabel = (s: string) =>
  (s || '')
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');

export function StaffProfileDrawer({
  userId,
  onClose,
  onUpdated,
  onEditRequested,
}: {
  userId: number;
  onClose: () => void;
  onUpdated: () => void;
  onEditRequested?: (staff: StaffProfileDetail['staff']) => void;
}) {
  const [profile, setProfile] = useState<StaffProfileDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [acting, setActing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadProfile = () => {
    setLoading(true);
    setError('');
    staffAdminApi
      .getProfile(userId)
      .then(setProfile)
      .catch((e) => setError(e?.message || 'Failed to load staff profile'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, [userId]);

  const runLifecycle = async (
    action: 'activate' | 'deactivate' | 'suspend' | 'reinstate' | 'archive' | 'delete'
  ) => {
    setActing(action);
    setError('');
    try {
      const res = await staffAdminApi.applyLifecycle(userId, {
        action,
        reason: reason.trim() || undefined,
      });
      onUpdated();
      if (res.deleted) {
        onClose();
      } else {
        setReason('');
        setConfirmDelete(false);
        loadProfile();
      }
    } catch (e: any) {
      setError(e?.message || `Failed to ${action} staff member`);
    } finally {
      setActing(null);
    }
  };

  const st = profile?.staff;
  const linkedTotal = profile
    ? Object.values(profile.linked_records_summary).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-label="Staff Profile Drawer"
    >
      <div className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[var(--border-soft)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
              {st?.profile_image_url ? (
                <img
                  src={st.profile_image_url}
                  alt={st.full_name || st.email}
                  className="w-full h-full object-cover"
                />
              ) : (
                (st?.full_name || st?.email || 'S').slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[var(--text-primary)] truncate">
                {st ? st.full_name || st.email : 'Staff Profile'}
              </h3>
              <p className="text-xs text-[var(--text-muted)] font-mono truncate">
                {st ? `${st.employee_code} · ${formatLabel(st.role)}` : 'Loading...'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {st && onEditRequested && (
              <button
                type="button"
                onClick={() => onEditRequested(st)}
                className="btn-outline text-xs py-1.5 px-3"
              >
                Edit Profile
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close staff profile"
              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading || !profile || !st ? (
            <div className="py-16 flex flex-col items-center justify-center text-[var(--text-muted)] gap-2">
              <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
              <span className="text-xs">Loading staff record & permissions...</span>
            </div>
          ) : (
            <>
              {/* Overview Status Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--text-subtle)] font-semibold">
                    Status
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] capitalize">
                    {st.employment_status.replace(/_/g, ' ')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--text-subtle)] font-semibold">
                    Open Pickups
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                    {profile.operational_assignments.open_pickups_count}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--text-subtle)] font-semibold">
                    KYC Status
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] capitalize">
                    {profile.kyc_summary.latest_status.replace(/_/g, ' ')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--text-subtle)] font-semibold">
                    Direct Reports
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                    {profile.direct_reports_count}
                  </div>
                </div>
              </div>

              {st.profile_missing_fields.length > 0 && (
                <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Incomplete Profile Fields</div>
                    <div className="mt-0.5">
                      Missing: {st.profile_missing_fields.join(', ')}
                    </div>
                  </div>
                </div>
              )}

              {/* Personal & Organisational Details */}
              <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Employment & Organisational Profile
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Mail size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span className="truncate">{st.email}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Phone size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>{st.phone || 'Not provided'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Building2 size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>
                      {profile.assigned_hub
                        ? `${profile.assigned_hub.name} (${profile.assigned_hub.code})`
                        : 'Organisation-wide'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Calendar size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>
                      Joined:{' '}
                      {st.joining_date
                        ? new Date(st.joining_date).toLocaleDateString()
                        : 'Unset'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <FileCheck2 size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>
                      Dept: {st.department || 'Unassigned'} · {st.designation || 'No designation'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <UserCheck size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>
                      Manager:{' '}
                      {profile.reporting_manager
                        ? profile.reporting_manager.full_name || profile.reporting_manager.email
                        : 'None'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <MapPin size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>{st.address || 'No address recorded'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Clock size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span>
                      Last active:{' '}
                      {st.last_active_at
                        ? new Date(st.last_active_at).toLocaleString()
                        : 'Never'}
                    </span>
                  </div>
                </div>
                {(st.emergency_contact_name || st.identification_ref) && (
                  <div className="pt-2 border-t border-[var(--border-soft)] flex flex-wrap gap-4 text-[11px] text-[var(--text-muted)]">
                    {st.identification_ref && <span>ID Ref: {st.identification_ref}</span>}
                    {st.emergency_contact_name && (
                      <span>
                        Emergency: {st.emergency_contact_name} ({st.emergency_contact_phone || '—'})
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Effective RBAC Permissions */}
              <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[var(--brand-primary)]" />
                    <span>Effective Permissions ({profile.permissions.length})</span>
                  </h4>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    Role: {st.role}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {profile.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[11px] font-mono text-[var(--text-secondary)]"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>

              {/* Lifecycle Governance & Safe Deletion */}
              <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
                    <KeyRound size={14} />
                    <span>Lifecycle Management</span>
                  </h4>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Linked records: {linkedTotal}
                  </span>
                </div>

                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Audit reason (required for suspend/archive/delete recommendations)..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                />

                <div className="flex flex-wrap gap-2">
                  {st.employment_status !== 'active' && (
                    <button
                      type="button"
                      disabled={acting !== null}
                      onClick={() =>
                        runLifecycle(
                          st.employment_status === 'suspended' || st.employment_status === 'archived'
                            ? 'reinstate'
                            : 'activate'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 size={13} />
                      <span>
                        {st.employment_status === 'suspended' || st.employment_status === 'archived'
                          ? 'Reinstate'
                          : 'Activate'}
                      </span>
                    </button>
                  )}

                  {st.is_active && (
                    <button
                      type="button"
                      disabled={acting !== null}
                      onClick={() => runLifecycle('deactivate')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-xs font-semibold disabled:opacity-50"
                    >
                      <UserX size={13} />
                      <span>Deactivate</span>
                    </button>
                  )}

                  {st.employment_status !== 'suspended' && (
                    <button
                      type="button"
                      disabled={acting !== null}
                      onClick={() => runLifecycle('suspend')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold disabled:opacity-50"
                    >
                      <Ban size={13} />
                      <span>Suspend</span>
                    </button>
                  )}

                  {st.employment_status !== 'archived' && (
                    <button
                      type="button"
                      disabled={acting !== null}
                      onClick={() => runLifecycle('archive')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] text-xs font-semibold disabled:opacity-50"
                    >
                      <Archive size={13} />
                      <span>Archive</span>
                    </button>
                  )}

                  {profile.can_hard_delete ? (
                    confirmDelete ? (
                      <button
                        type="button"
                        disabled={acting !== null}
                        onClick={() => runLifecycle('delete')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      >
                        <Trash2 size={13} />
                        <span>Confirm Permanent Delete</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                      >
                        <Trash2 size={13} />
                        <span>Delete (No Linked History)</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)] self-center">
                      Permanent delete blocked ({linkedTotal} linked operational/audit records) — use Archive.
                    </span>
                  )}
                </div>
              </div>

              {/* Activity & Audit Log History */}
              <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Audit & Activity Trail ({profile.activity_history.length})
                </h4>
                {profile.activity_history.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No audit events recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {profile.activity_history.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">{ev.action}</span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                          By {ev.actor_email || 'System'} ({ev.actor_role || 'system'})
                          {ev.reason ? ` — Reason: ${ev.reason}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
