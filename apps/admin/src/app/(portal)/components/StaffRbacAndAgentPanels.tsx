'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Lock,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  staffAdminApi,
  type RbacPermission,
  type RbacRole,
  type StaffAgentMessageResponse,
  type StaffRecord,
} from '@uniex/api-client';

const formatLabel = (s: string) =>
  (s || '')
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');

export function StaffRolesPermissionsPanel({
  staffList,
  onAssigned,
}: {
  staffList: StaffRecord[];
  onAssigned: () => void;
}) {
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [perms, setPerms] = useState<RbacPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRole, setSelectedRole] = useState<RbacRole | null>(null);
  const [assignUserId, setAssignUserId] = useState<number | ''>('');
  const [assignRoleName, setAssignRoleName] = useState('');
  const [assignStatus, setAssignStatus] = useState('');

  const loadRbac = async () => {
    setLoading(true);
    setError('');
    try {
      const [r, p] = await Promise.all([staffAdminApi.listRoles(), staffAdminApi.listPermissions()]);
      setRoles(r);
      setPerms(p);
      if (r.length > 0 && !selectedRole) {
        setSelectedRole(r[0]);
      }
    } catch (e: any) {
      setError(e?.message || 'RBAC matrix requires rbac.manage permission');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRbac();
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignUserId || !assignRoleName) return;
    setAssignStatus('');
    setError('');
    try {
      await staffAdminApi.updateStaff(Number(assignUserId), { role: assignRoleName, reason: 'Assigned via Staff Roles & Permissions panel' });
      setAssignStatus(`Assigned role '${assignRoleName}' successfully.`);
      onAssigned();
      loadRbac();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign role');
    }
  };

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
        <RefreshCw size={16} className="animate-spin text-[var(--brand-primary)]" />
        <span>Loading roles and permission matrix...</span>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}
      {assignStatus && (
        <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{assignStatus}</span>
        </div>
      )}

      {/* Quick Authorised Role Assignment */}
      <form
        onSubmit={handleAssign}
        className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] flex flex-col md:flex-row items-stretch md:items-end gap-3"
      >
        <div className="flex-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
            Staff Member
          </label>
          <select
            value={assignUserId}
            onChange={(e) => setAssignUserId(e.target.value ? Number(e.target.value) : '')}
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
          >
            <option value="">Select staff member...</option>
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name || s.email} ({s.employee_code} · current: {s.role})
              </option>
            ))}
          </select>
        </div>
        <div className="w-full md:w-64">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
            Target Role
          </label>
          <select
            value={assignRoleName}
            onChange={(e) => setAssignRoleName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
          >
            <option value="">Select role...</option>
            {roles
              .filter((r) => r.name !== 'customer' && r.name !== 'superadmin')
              .map((r) => (
                <option key={r.id} value={r.name}>
                  {formatLabel(r.name)}
                </option>
              ))}
          </select>
        </div>
        <button type="submit" disabled={!assignUserId || !assignRoleName} className="btn-primary text-xs py-2 px-4">
          <UserCheck size={14} />
          <span>Assign Role</span>
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Role List */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
            System & Tenant Roles ({roles.length})
          </h4>
          {roles.map((r) => {
            const count = staffList.filter((u) => u.role === r.name).length;
            const active = selectedRole?.id === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRole(r)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  active
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10'
                    : 'border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Shield size={13} className="text-[var(--brand-primary)]" />
                    {formatLabel(r.name)}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {r.permissions.length} perms · {count} staff
                  </span>
                </div>
                {r.description && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2">{r.description}</p>
                )}
              </button>
            );
          })}
        </div>

        {/* Permission Breakdown */}
        <div className="lg:col-span-2 rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
              {selectedRole ? `${formatLabel(selectedRole.name)} Permissions` : 'Permissions Catalog'}
            </h4>
            {selectedRole?.is_system && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <Lock size={11} /> System Role
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
            {perms.map((perm) => {
              const granted = selectedRole ? selectedRole.permissions.includes(perm.code) : false;
              return (
                <div
                  key={perm.code}
                  className={`p-2.5 rounded-lg border text-xs flex items-start justify-between gap-2 ${
                    granted
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'border-[var(--border-soft)] bg-[var(--bg-surface)] opacity-60'
                  }`}
                >
                  <div>
                    <div className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                      {perm.code}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{perm.description}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      granted
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-[var(--bg-card)] text-[var(--text-muted)]'
                    }`}
                  >
                    {granted ? 'Granted' : 'Denied'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ChatTurn {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  response?: StaffAgentMessageResponse;
  confirmed?: boolean;
  cancelled?: boolean;
}

export function StaffManagementAgentPanel({ onMutated }: { onMutated: () => void }) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'I am your Staff Management Agent. Ask me to onboard a new employee, assign a hub/role, inspect missing profiles or inactive staff, or explain staff permissions. Mutations always show a confirmation preview first.',
    },
  ]);

  const SAMPLE_PROMPTS = [
    'Add a new operations employee named Rahul Sharma, assign him to the Goa branch, and give him the existing operations staff role.',
    'Summarize active, inactive, and pending onboarding staff',
    'List staff missing profile details',
    'Recommend role for dispatch staff',
  ];

  const sendMessage = async (msgText?: string) => {
    const text = (msgText ?? input).trim();
    if (!text || sending) return;
    setError('');
    if (!msgText) setInput('');
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, sender: 'user', text };
    setTurns((prev) => [...prev, userTurn]);
    setSending(true);
    try {
      const res = await staffAdminApi.sendAgentMessage(text, sessionId);
      setSessionId(res.session_id);
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: res.reply,
          response: res,
        },
      ]);
    } catch (e: any) {
      setError(e?.message || 'Staff agent request failed');
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (turn: ChatTurn) => {
    const token = turn.response?.confirmation_token;
    if (!token) return;
    setConfirmingId(turn.id);
    setError('');
    try {
      const res = await staffAdminApi.confirmAgentAction(token);
      setTurns((prev) => [
        ...prev.map((t) => (t.id === turn.id ? { ...t, confirmed: true } : t)),
        {
          id: `done-${Date.now()}`,
          sender: 'assistant',
          text: res.message,
        },
      ]);
      onMutated();
    } catch (e: any) {
      setError(e?.message || 'Confirmation failed');
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCancelPreview = (turnId: string) => {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, cancelled: true } : t)));
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-soft)]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <Bot size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Staff Management Agent
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Authoritative staff onboarding, role suggestions, duplicate checks & access explanations.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full font-medium">
          <ShieldAlert size={12} />
          <span>No auto-deletions · Preview before save</span>
        </span>
      </div>

      {/* Prompt Pills */}
      <div className="flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => sendMessage(p)}
            className="text-left text-[11px] px-3 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Sparkles size={11} className="text-[var(--brand-primary)] shrink-0" />
            <span className="truncate max-w-[320px]">{p}</span>
          </button>
        ))}
      </div>

      {/* Conversation History */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3 max-h-[420px] overflow-y-auto">
        {turns.map((t) => (
          <div
            key={t.id}
            className={`flex flex-col ${t.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                t.sender === 'user'
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
              }`}
            >
              {t.text}
            </div>

            {t.response?.requires_confirmation && t.response.preview && !t.confirmed && !t.cancelled && (
              <div className="mt-2 max-w-[85%] w-full rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--bg-card)] p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {t.response.preview.title}
                  </span>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                    {t.response.preview.operation}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-secondary)]">
                  {Object.entries(t.response.preview.payload).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-[var(--text-muted)]">{k}: </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {v === null || v === undefined ? '—' : String(v)}
                      </span>
                    </div>
                  ))}
                  {t.response.preview.hub_name && (
                    <div className="col-span-2">
                      <span className="text-[var(--text-muted)]">Hub: </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {t.response.preview.hub_name}
                      </span>
                    </div>
                  )}
                </div>
                {t.response.preview.duplicates && t.response.preview.duplicates.length > 0 && (
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
                    {t.response.preview.duplicates.join(' ')}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={confirmingId === t.id}
                    onClick={() => handleConfirm(t)}
                    className="btn-primary text-xs py-1.5 px-3"
                  >
                    {confirmingId === t.id ? (
                      <RefreshCw size={12} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={12} />
                    )}
                    <span>Confirm & Execute</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCancelPreview(t.id)}
                    className="btn-outline text-xs py-1.5 px-3"
                  >
                    <XCircle size={12} />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            )}

            {t.confirmed && (
              <span className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                ✓ Confirmed & Applied
              </span>
            )}
            {t.cancelled && (
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">Cancelled preview</span>
            )}
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Staff Agent (e.g., Add operations staff Rahul Sharma with rahul@uniex.in to Goa branch)..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
        />
        <button type="submit" disabled={sending || !input.trim()} className="btn-primary py-2.5 px-4 text-xs">
          {sending ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
