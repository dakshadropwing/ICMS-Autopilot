'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { superadminApi, OperatorOut } from '@/lib/api';
import { Lock, RefreshCw, Plus, UserCheck, UserX, X, Loader2, Trash2 } from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, ConfirmModal } from '@/components/ui';

export default function AccessControlPage() {
  const [operators, setOperators] = useState<OperatorOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ temp_password?: string; email: string } | null>(null);
  const [toggleTarget, setToggleTarget] = useState<OperatorOut | null>(null);
  const [toggling, setToggling] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OperatorOut | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [inviteFormError, setInviteFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listOperators();
      setOperators(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load operators');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const showNotice = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 6000); };

  const handleInvite = async () => {
    setInviteFormError('');
    if (!inviteEmail || !inviteName) { setInviteFormError('Email and full name are required'); return; }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(inviteEmail)) { setInviteFormError('Please enter a valid email address'); return; }
    setInviting(true); setError('');
    try {
      const res = await superadminApi.inviteOperator({ email: inviteEmail, full_name: inviteName });
      setInviteResult({ temp_password: res.temp_password, email: res.email });
      setInviteEmail(''); setInviteName('');
      showNotice(`Operator ${res.email} created successfully.`);
      load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to invite operator');
    } finally { setInviting(false); }
  };

  const handleToggle = async (op: OperatorOut) => {
    setToggling(true); setError('');
    try {
      await superadminApi.updateOperator(op.id, { is_active: !op.is_active });
      setOperators(prev => prev.map(o => o.id === op.id ? { ...o, is_active: !op.is_active } : o));
      showNotice(`Operator ${op.email} ${op.is_active ? 'deactivated' : 'activated'}.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update operator');
    } finally {
      setToggling(false);
      setToggleTarget(null);
    }
  };

  const handleDeleteOperator = async (op: OperatorOut) => {
    setDeleting(true);
    setError('');
    try {
      await superadminApi.deleteOperator(op.id);
      setOperators(prev => prev.filter(o => o.id !== op.id));
      showNotice(`Operator ${op.email} deleted successfully.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete operator');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const activeCount = operators.filter(o => o.is_active).length;

  return (
    <div className="space-y-5">
      {/* Invite Modal */}
      {inviteModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)' }}>Invite Super Admin Operator</h3>
              <button onClick={() => { setInviteModal(false); setInviteResult(null); setError(''); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>

            {inviteResult ? (
              <div className="space-y-4">
                <div className="rounded-md px-4 py-3" style={{ background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success-text)', fontSize: 13 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Operator created: {inviteResult.email}</div>
                  {inviteResult.temp_password && (
                    <div>
                      Temporary password: <code style={{ background: 'var(--surface)', padding: '1px 6px', borderRadius: 4, fontFamily: 'monospace', color: 'var(--text-1)' }}>{inviteResult.temp_password}</code>
                      <div style={{ marginTop: 4, fontSize: 12, opacity: 0.9 }}>Share this securely. It will not be shown again.</div>
                    </div>
                  )}
                </div>
                <button onClick={() => { setInviteModal(false); setInviteResult(null); }} className="btn btn-primary w-full justify-center">Done</button>
              </div>
            ) : (
              <form onSubmit={e => { e.preventDefault(); handleInvite(); }} className="space-y-4">
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Full Name</label>
                  <input className="input" type="text" required value={inviteName} onChange={e => setInviteName(e.target.value)} placeholder="Jane Smith" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Email Address</label>
                  <input className="input" type="email" required value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="jane@company.com" />
                </div>
                <div className="rounded-md px-3 py-2.5 text-xs" style={{ background: 'var(--info-bg)', border: '1px solid var(--info-border)', color: 'var(--info-text)' }}>
                  A temporary password will be generated. Share it through a secure channel.
                </div>
                {inviteFormError && <div style={{ fontSize: 13, color: 'var(--error-text)' }}>{inviteFormError}</div>}
                {error && <div style={{ fontSize: 13, color: 'var(--error-text)' }}>{error}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" onClick={() => { setInviteModal(false); setError(''); setInviteFormError(''); }} className="btn btn-secondary">Cancel</button>
                  <button type="submit" disabled={inviting} className="btn btn-primary">
                    {inviting && <Loader2 size={13} className="animate-spin" />}
                    {inviting ? 'Creating…' : 'Create Operator'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Toggle Confirm */}
      <ConfirmModal
        open={!!toggleTarget}
        title={`${toggleTarget?.is_active ? 'Deactivate' : 'Activate'} Operator`}
        description={toggleTarget
          ? toggleTarget.is_active
            ? `Deactivating ${toggleTarget.email} will prevent them from logging in.`
            : `Activating ${toggleTarget.email} will restore their platform access.`
          : ''}
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
        confirmVariant={toggleTarget?.is_active ? 'danger' : 'primary'}
        loading={toggling}
        onConfirm={() => toggleTarget && handleToggle(toggleTarget)}
        onCancel={() => setToggleTarget(null)}
      />

      {/* Delete Operator Confirm */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Operator"
        description={deleteTarget ? `Are you sure you want to permanently delete operator ${deleteTarget.email}? They will immediately lose all access to the super admin portal.` : ''}
        confirmLabel="Delete Operator"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => deleteTarget && handleDeleteOperator(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
      />

      <PageHeader
        title="Access Control"
        subtitle={`Super admin operators — ${activeCount} active of ${operators.length} total`}
        actions={
          <>
            <button onClick={load} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
            </button>
            <button onClick={() => { setInviteModal(true); setInviteResult(null); setError(''); }} className="btn btn-primary">
              <Plus size={14} />Invite Operator
            </button>
          </>
        }
      />

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-medium"
          style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>
          {notice}
        </div>
      )}
      {error && !inviteModal && !toggleTarget && <ErrorState compact message={error} onRetry={load} />}

      {/* Role definitions */}
      <div className="panel p-4" style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--error-bg)', border: '1px solid var(--error-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Lock size={16} style={{ color: 'var(--error-text)' }} />
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--error-text)' }}>Platform Owner / Super Admin</div>
          <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>Full access to all platform controls including tenant management, subscriptions, billing, integrations, impersonation, and operator management.</p>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : operators.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Lock} title="No operators" description="Invite the first super admin operator above." />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-subtle)' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Operators</span>
            <span style={{ fontSize: 12, color: 'var(--text-4)' }}>{operators.length} total</span>
          </div>
          {operators.map(op => (
            <div key={op.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Lock size={15} style={{ color: 'var(--text-3)' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>{op.full_name || op.email}</span>
                  <span className="badge badge-error">Super Admin</span>
                  {!op.is_active && <span className="badge badge-neutral">INACTIVE</span>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{op.email}</div>
                <div style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 1 }}>Added {new Date(op.created_at).toLocaleDateString()}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  onClick={() => setToggleTarget(op)}
                  className={op.is_active ? 'btn btn-danger btn-sm' : 'btn btn-sm'}
                  style={!op.is_active ? { background: 'var(--success-bg)', color: 'var(--success-text)', border: '1px solid var(--success-border)', display: 'flex', alignItems: 'center', gap: 5 } : { display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  {op.is_active ? <><UserX size={12} />Deactivate</> : <><UserCheck size={12} />Activate</>}
                </button>
                <button
                  onClick={() => setDeleteTarget(op)}
                  className="btn btn-ghost btn-sm p-1.5"
                  style={{ color: 'var(--error-text)', border: '1px solid var(--border)' }}
                  title="Delete Operator"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
