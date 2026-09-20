'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubOut, HubCreatePayload } from '@/lib/api';
import { Building2, Plus, RefreshCw, AlertCircle, Save, ChevronRight } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';

const CAN_MANAGE_HUBS = ['admin', 'superadmin'];

function HubFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<HubCreatePayload>({ name: '', code: '', city: '', state: '', pincode: '', address: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.name.trim()) {
      setError('Hub name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hubsApi.create(form);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create hub.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="New Hub" maxWidth="max-w-lg">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Hub Name *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Chennai Central"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Code</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.code ?? ''}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="CHN-01"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Phone</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.phone ?? ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Address</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">City</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.city ?? ''}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">State</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.state ?? ''}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Pincode</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.pincode ?? ''}
              onChange={(e) => setForm({ ...form, pincode: e.target.value })}
            />
          </div>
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
            <Save size={14} /> {saving ? 'Saving…' : 'Create Hub'}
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

  return (
    <div>
      <PageIntro
        icon={Building2}
        title="Hubs"
        description="Physical hubs / branches — staff, riders, and shipments assigned to each location."
        stat={`${hubs.length} hub${hubs.length === 1 ? '' : 's'}`}
        actions={
          <>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {canManage && (
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
              >
                <Plus size={14} /> New Hub
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-3 font-bold">Name</th>
                <th className="text-left px-4 py-3 font-bold">Code</th>
                <th className="text-left px-4 py-3 font-bold">City</th>
                <th className="text-left px-4 py-3 font-bold">Staff</th>
                <th className="text-left px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {hubs.map((hub) => (
                <tr
                  key={hub.id}
                  onClick={() => router.push(`/hubs/${hub.id}`)}
                  className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 font-semibold text-slate-800">{hub.name}</td>
                  <td className="px-4 py-3 text-slate-500">{hub.code || '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{hub.city || '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{hub.staff_count ?? 0}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                        hub.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {hub.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-400">
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
              {!loading && hubs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No hubs yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && <HubFormModal onClose={() => setShowCreate(false)} onSaved={load} />}
    </div>
  );
}
