'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubDetailOut, UserOut } from '@/lib/api';
import { validateEmail, validatePassword } from '@/lib/validation';
import {
  Building2, ArrowLeft, UserPlus, UserMinus, Plus, RefreshCw, AlertCircle,
  Save, Package, MapPin, Phone,
} from 'lucide-react';
import PageIntro from '../../components/PageIntro';
import PortalModal from '../../components/PortalModal';

const CAN_MANAGE_ROLES = ['admin', 'superadmin', 'hub_manager'];
const HUB_STAFF_ROLES = ['pickup_executive', 'driver'];

function AssignStaffModal({ hubId, onClose, onSaved }: { hubId: number; onClose: () => void; onSaved: () => void }) {
  const [candidates, setCandidates] = useState<UserOut[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [userId, setUserId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hubsApi.assignableStaff(hubId)
      .then((list) => {
        setCandidates(list);
        if (list.length) setUserId(String(list[0].id));
      })
      .catch((err: any) => setError(err?.message || 'Failed to load staff list.'))
      .finally(() => setLoadingCandidates(false));
  }, [hubId]);

  const submit = async () => {
    const id = parseInt(userId, 10);
    if (!id) {
      setError('Select a staff member to assign.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hubsApi.assignStaff(hubId, id);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Assign Existing Staff" maxWidth="max-w-sm">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Staff Member</label>
          <select
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm disabled:opacity-50 disabled:bg-slate-50"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            disabled={loadingCandidates || candidates.length === 0}
          >
            {loadingCandidates && <option>Loading…</option>}
            {!loadingCandidates && candidates.length === 0 && <option>No eligible staff to assign</option>}
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {(c.full_name || c.email)} — {c.email} ({c.role.replace(/_/g, ' ')})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving || loadingCandidates || candidates.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Save size={14} /> {saving ? 'Assigning…' : 'Assign'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

function CreateStaffModal({ hubId, onClose, onSaved }: { hubId: number; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ email: '', password: '', full_name: '', phone: '', role: 'pickup_executive' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      setError(emailCheck.message || 'Invalid email.');
      return;
    }
    const passwordCheck = validatePassword(form.password, true);
    if (!passwordCheck.valid) {
      setError(passwordCheck.message || 'Invalid password.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hubsApi.createStaff(hubId, form);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Create New Staff / Rider" maxWidth="max-w-sm">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Full Name</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Email *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Phone</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Password *</label>
          <input
            type="password"
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Role</label>
          <select
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            {HUB_STAFF_ROLES.map((r) => (
              <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Save size={14} /> {saving ? 'Creating…' : 'Create'}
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
  const [showAssign, setShowAssign] = useState(false);
  const [showCreateStaff, setShowCreateStaff] = useState(false);

  const canManageStaff = !!user && CAN_MANAGE_ROLES.includes(user.role);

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

  const unassign = async (staffUserId: number) => {
    if (!hub) return;
    if (!confirm('Remove this person from the hub roster?')) return;
    try {
      await hubsApi.unassignStaff(hub.id, staffUserId);
      load();
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign staff.');
    }
  };

  if (loading && !hub) {
    return <div className="p-8 text-center text-slate-400">Loading hub…</div>;
  }

  if (!hub) {
    return (
      <div className="p-8 text-center">
        {error && <div className="text-red-600 text-sm mb-3">{error}</div>}
        <button onClick={() => router.push('/hubs')} className="text-sm text-emerald-700 font-semibold cursor-pointer">
          ← Back to Hubs
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={() => router.push('/hubs')}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
      >
        <ArrowLeft size={14} /> All Hubs
      </button>

      <PageIntro
        icon={Building2}
        title={hub.name}
        description={[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'No address on file'}
        stat={hub.is_active ? 'Active' : 'Inactive'}
        actions={
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {error && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">Code</div>
          <div className="text-sm font-semibold text-slate-800">{hub.code || '—'}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1"><Phone size={12} /> Phone</div>
          <div className="text-sm font-semibold text-slate-800">{hub.phone || '—'}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1"><MapPin size={12} /> Pincode</div>
          <div className="text-sm font-semibold text-slate-800">{hub.pincode || '—'}</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden mb-4">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-800">Staff Roster ({hub.staff.length})</h2>
          {canManageStaff && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAssign(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                <UserPlus size={13} /> Assign Existing
              </button>
              <button
                onClick={() => setShowCreateStaff(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
              >
                <Plus size={13} /> Create New
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-2.5 font-bold">Name</th>
                <th className="text-left px-4 py-2.5 font-bold">Email</th>
                <th className="text-left px-4 py-2.5 font-bold">Role</th>
                <th className="text-left px-4 py-2.5 font-bold">Status</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {hub.staff.map((s: UserOut) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{s.full_name || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{s.email}</td>
                  <td className="px-4 py-2.5 text-slate-500">{s.role.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${s.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {s.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {canManageStaff && (
                      <button
                        onClick={() => unassign(s.id)}
                        title="Remove from hub"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <UserMinus size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {hub.staff.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No staff assigned to this hub yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
          <Package size={15} className="text-slate-400" />
          <h2 className="text-sm font-bold text-slate-800">Shipments at this Hub ({hub.shipments.length})</h2>
        </div>
        <div className="p-4">
          {hub.shipments.length === 0 ? (
            <div className="py-6 text-center text-slate-400 text-sm">
              No shipments have been assigned to this hub yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-slate-500 text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left py-2 font-bold">AWB</th>
                    <th className="text-left py-2 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(hub.shipments as any[]).map((s) => (
                    <tr key={s.id} className="border-t border-slate-100">
                      <td className="py-2 font-mono text-xs">{s.booking_number}</td>
                      <td className="py-2 text-slate-500">{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showAssign && <AssignStaffModal hubId={hub.id} onClose={() => setShowAssign(false)} onSaved={load} />}
      {showCreateStaff && <CreateStaffModal hubId={hub.id} onClose={() => setShowCreateStaff(false)} onSaved={load} />}
    </div>
  );
}
