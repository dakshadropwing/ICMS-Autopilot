'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubDetailOut, HubUpdatePayload } from '@/lib/api';
import {
  Building2, ArrowLeft, RefreshCw, AlertCircle, Pencil, Save, Power, PowerOff,
} from 'lucide-react';
import PageIntro from '../../components/PageIntro';
import PortalModal from '../../components/PortalModal';
import HubWorkspace from '@/components/hub/HubWorkspace';

const CAN_MANAGE_STAFF_ROLES = ['admin', 'superadmin', 'hub_manager'];
// Editing the hub itself (name/address/active state) is a level above staff
// management — only admin/superadmin hold the hubs.manage permission for it.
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
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.name?.trim()) {
      setError('Hub name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hubsApi.update(hub.id, form);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update hub.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Edit Hub" maxWidth="max-w-lg">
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
            value={form.name ?? ''}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Code</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              value={form.code ?? ''}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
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
    if (!activating && !confirm(`Deactivate "${hub.name}"? Staff and shipments stay assigned, but the hub is hidden from new assignment flows.`)) {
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
          <>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {canManageHub && (
              <>
                <button
                  onClick={() => setShowEdit(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  <Pencil size={14} /> Edit Hub
                </button>
                <button
                  onClick={toggleActive}
                  disabled={togglingActive}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold cursor-pointer disabled:opacity-50 ${
                    hub.is_active
                      ? 'text-red-600 bg-red-50 hover:bg-red-100'
                      : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                  }`}
                >
                  {hub.is_active ? <PowerOff size={14} /> : <Power size={14} />}
                  {hub.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <HubWorkspace hub={hub} canManageStaff={canManageStaff} onRefresh={load} />

      {showEdit && <EditHubModal hub={hub} onClose={() => setShowEdit(false)} onSaved={load} />}
    </div>
  );
}
