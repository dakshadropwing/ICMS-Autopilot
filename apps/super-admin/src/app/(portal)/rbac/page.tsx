'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  rbacApi,
  type RbacRole,
  type RbacPermission,
} from '@uniex/api-client';
import {
  ShieldCheck, RefreshCw, Plus, Save, Trash2, Lock, X, Loader2, Check,
} from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, ConfirmModal } from '@/components/ui';

export default function RbacPage() {
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [permissions, setPermissions] = useState<RbacPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<RbacRole | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [r, p] = await Promise.all([rbacApi.listRoles(), rbacApi.listPermissions()]);
      setRoles(r || []);
      setPermissions(p || []);
      setSelectedId(prev => prev ?? (r && r.length ? r[0].id : null));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load RBAC data');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selected = useMemo(
    () => roles.find(r => r.id === selectedId) || null,
    [roles, selectedId]
  );

  // Reset the working draft whenever a different role is selected.
  useEffect(() => {
    if (selected) setDraft(new Set(selected.permissions));
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const grouped = useMemo(() => {
    const m: Record<string, RbacPermission[]> = {};
    for (const p of permissions) {
      const cat = p.category || 'Other';
      (m[cat] ||= []).push(p);
    }
    return Object.entries(m).sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  const showNotice = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 5000); };

  const isSuperadmin = selected?.name === 'superadmin';
  const dirty = useMemo(() => {
    if (!selected) return false;
    const cur = new Set(selected.permissions);
    if (cur.size !== draft.size) return true;
    for (const c of draft) if (!cur.has(c)) return true;
    return false;
  }, [selected, draft]);

  const toggle = (code: string) => {
    if (isSuperadmin) return; // superadmin always has all — locked
    setDraft(prev => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  };

  const toggleCategory = (codes: string[], on: boolean) => {
    if (isSuperadmin) return;
    setDraft(prev => {
      const next = new Set(prev);
      for (const c of codes) on ? next.add(c) : next.delete(c);
      return next;
    });
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true); setError('');
    try {
      const updated = await rbacApi.updateRole(selected.id, { permissions: Array.from(draft) });
      setRoles(prev => prev.map(r => r.id === updated.id ? updated : r));
      showNotice(`Role "${updated.name}" updated.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save role');
    } finally { setSaving(false); }
  };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const validateRole = () => {
    const errs: Record<string, string> = {};
    const name = newName.trim().toLowerCase().replace(/\s+/g, '_');
    if (!name) {
      errs.name = 'Role name is required';
    } else if (name.length < 2) {
      errs.name = 'Role name must be at least 2 characters';
    } else if (!/^[a-z0-9_]{2,40}$/.test(name)) {
      errs.name = 'Role name must contain only lowercase letters, numbers, and underscores';
    }

    if (newDesc.trim() && newDesc.trim().length > 200) {
      errs.desc = 'Description must be under 200 characters';
    }

    return errs;
  };

  const create = async () => {
    setFormError('');
    const errs = validateRole();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setCreating(true);
    const roleName = newName.trim().toLowerCase().replace(/\s+/g, '_');
    try {
      const role = await rbacApi.createRole({ name: roleName, description: newDesc.trim() || undefined, permissions: [] });
      setRoles(prev => [...prev, role].sort((a, b) => Number(b.is_system) - Number(a.is_system) || a.name.localeCompare(b.name)));
      setSelectedId(role.id);
      setCreateOpen(false); setNewName(''); setNewDesc(''); setFieldErrors({});
      showNotice(`Role "${role.name}" created.`);
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : 'Failed to create role');
    } finally { setCreating(false); }
  };

  const remove = async (role: RbacRole) => {
    setDeleting(true); setError('');
    try {
      await rbacApi.deleteRole(role.id);
      setRoles(prev => prev.filter(r => r.id !== role.id));
      if (selectedId === role.id) setSelectedId(null);
      showNotice(`Role "${role.name}" deleted.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete role');
    } finally { setDeleting(false); setDeleteTarget(null); }
  };

  return (
    <div className="space-y-5">
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Role"
        description={deleteTarget ? `Delete "${deleteTarget.name}"? This cannot be undone.` : ''}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => deleteTarget && remove(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Create modal */}
      {createOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)' }}>Create Role</h3>
              <button onClick={() => { setCreateOpen(false); setFormError(''); setFieldErrors({}); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <form onSubmit={e => { e.preventDefault(); create(); }} className="space-y-4">
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Role Name *</label>
                <input
                  className="input"
                  value={newName}
                  onChange={e => { setNewName(e.target.value); setFieldErrors(p => ({ ...p, name: '' })); }}
                  placeholder="tier_1_support"
                  style={{ borderColor: fieldErrors.name ? 'var(--error-border, #ef4444)' : undefined }}
                />
                {fieldErrors.name ? (
                  <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.name}</div>
                ) : (
                  <div style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 4 }}>Lowercased; spaces become underscores.</div>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Description</label>
                <input
                  className="input"
                  value={newDesc}
                  onChange={e => { setNewDesc(e.target.value); setFieldErrors(p => ({ ...p, desc: '' })); }}
                  placeholder="First-line support operators"
                  style={{ borderColor: fieldErrors.desc ? 'var(--error-border, #ef4444)' : undefined }}
                />
                {fieldErrors.desc && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.desc}</div>}
              </div>
              {formError && <div style={{ fontSize: 13, color: 'var(--error-text)' }}>{formError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => { setCreateOpen(false); setFormError(''); setFieldErrors({}); }} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={creating} className="btn btn-primary">
                  {creating && <Loader2 size={13} className="animate-spin" />}{creating ? 'Creating…' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PageHeader
        title="Roles & Permissions"
        subtitle={`${roles.length} roles · ${permissions.length} permissions`}
        actions={
          <>
            <button onClick={load} className="btn btn-secondary"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh</button>
            <button onClick={() => { setCreateOpen(true); setFormError(''); }} className="btn btn-primary"><Plus size={14} />New Role</button>
          </>
        }
      />

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-medium" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>
          <Check size={14} />{notice}
        </div>
      )}
      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : roles.length === 0 ? (
        <div className="panel"><EmptyState icon={ShieldCheck} title="No roles" description="Create the first role above." /></div>
      ) : (
        <div className="rg-split" style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16, alignItems: 'start' }}>
          {/* Roles list */}
          <div className="panel overflow-hidden">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)', fontSize: 11, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Roles</div>
            {roles.map(r => (
              <button
                key={r.id}
                onClick={() => setSelectedId(r.id)}
                style={{
                  width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8,
                  padding: '12px 16px', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                  background: r.id === selectedId ? 'var(--nav-item-active, var(--surface-subtle))' : 'transparent',
                  border: 'none', borderLeft: r.id === selectedId ? '2px solid var(--accent)' : '2px solid transparent',
                }}
              >
                <ShieldCheck size={14} style={{ color: r.is_system ? 'var(--accent)' : 'var(--text-3)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{r.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-4)' }}>{r.permissions.length} permissions</div>
                </div>
                {r.is_system && <Lock size={11} style={{ color: 'var(--text-4)', flexShrink: 0 }} />}
              </button>
            ))}
          </div>

          {/* Permission editor */}
          <div className="panel p-5 space-y-4">
            {!selected ? (
              <EmptyState icon={ShieldCheck} title="Select a role" description="Pick a role to edit its permissions." />
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>{selected.name}</span>
                      {selected.is_system && <span className="badge badge-neutral">SYSTEM</span>}
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>{selected.description || 'No description'}</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {!selected.is_system && (
                      <button onClick={() => setDeleteTarget(selected)} className="btn btn-danger btn-sm"><Trash2 size={12} />Delete</button>
                    )}
                    <button onClick={save} disabled={!dirty || saving || isSuperadmin} className="btn btn-primary btn-sm">
                      {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}{saving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>

                {isSuperadmin && (
                  <div className="rounded-md px-3 py-2.5 text-xs" style={{ background: 'var(--info-bg)', border: '1px solid var(--info-border)', color: 'var(--info-text)' }}>
                    The <strong>superadmin</strong> role always holds every permission and cannot be modified.
                  </div>
                )}

                {grouped.map(([cat, perms]) => {
                  const codes = perms.map(p => p.code);
                  const allOn = codes.every(c => draft.has(c) || isSuperadmin);
                  return (
                    <div key={cat} style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--surface-subtle)' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{cat}</span>
                        {!isSuperadmin && (
                          <button onClick={() => toggleCategory(codes, !allOn)} className="btn btn-ghost btn-sm" style={{ fontSize: 11 }}>
                            {allOn ? 'Clear all' : 'Select all'}
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 0 }}>
                        {perms.map(p => {
                          const on = isSuperadmin || draft.has(p.code);
                          return (
                            <label key={p.code} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '10px 12px', borderTop: '1px solid var(--border)', cursor: isSuperadmin ? 'default' : 'pointer' }}>
                              <input type="checkbox" checked={on} disabled={isSuperadmin} onChange={() => toggle(p.code)} style={{ marginTop: 2 }} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)', fontFamily: 'monospace' }}>{p.code}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{p.description}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
