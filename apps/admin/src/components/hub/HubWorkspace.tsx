'use client';

/**
 * Hub Workspace — Live throughput metrics, operational stats,
 * capacity & service area configurations, staff roster with bulk operations,
 * and complete shipment assignment management.
 */

import { useEffect, useState, useMemo } from 'react';
import {
  hubsApi,
  HubDetailOut,
  UserOut,
  ShipmentAdminOut,
} from '@/lib/api';
import { validateEmail, validatePassword, validatePhone, validateFullName } from '@/lib/validation';
import {
  UserPlus,
  UserMinus,
  Plus,
  AlertCircle,
  Save,
  Package,
  MapPin,
  Phone,
  Clock,
  Gauge,
  Search,
  CheckCircle2,
  Truck,
  TrendingUp,
  Boxes,
  Banknote,
  Send,
  X,
  Trash2,
} from 'lucide-react';
import PortalModal from '@/app/(portal)/components/PortalModal';

const HUB_STAFF_ROLES = ['pickup_executive', 'driver'];

function MetricCard({
  icon: Icon,
  label,
  value,
  sublabel,
  accent,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: string;
}) {
  return (
    <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 shadow-xs flex items-start gap-3.5">
      <div className={`p-2.5 rounded-xl ${accent || 'bg-emerald-50 text-emerald-600'}`}>
        <Icon size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">{value}</div>
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{label}</div>
        {sublabel && <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
}

function AssignStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [candidates, setCandidates] = useState<UserOut[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hubsApi
      .assignableStaff(hubId)
      .then((list) => {
        setCandidates(list);
        if (list.length) setSelectedIds([list[0].id]);
      })
      .catch((err: any) => setError(err?.message || 'Failed to load staff list.'))
      .finally(() => setLoadingCandidates(false));
  }, [hubId]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const submit = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one staff member to assign.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (selectedIds.length === 1) {
        await hubsApi.assignStaff(hubId, selectedIds[0]);
      } else {
        await hubsApi.bulkAssignStaff(hubId, { user_ids: selectedIds });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Assign Staff to Hub" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-white/5 p-2.5 rounded-lg border border-slate-200 dark:border-white/10">
          <p className="font-semibold text-slate-800 dark:text-white mb-0.5">1 Hub Per Staff Policy</p>
          <p className="text-slate-500 dark:text-slate-400">
            Field staff and drivers can belong to only one hub at a time. Only unassigned eligible staff are listed below.
          </p>
        </div>

        {loadingCandidates ? (
          <div className="p-6 text-center text-slate-400 dark:text-slate-500 text-xs">Loading eligible staff…</div>
        ) : candidates.length === 0 ? (
          <div className="p-6 text-center text-slate-500 dark:text-slate-400 text-xs bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
            No unassigned staff available. All registered field executives are currently assigned to hubs, or none exist in your organization.
          </div>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-2 border border-slate-200 dark:border-white/10 rounded-xl p-2">
            {candidates.map((c) => {
              const checked = selectedIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => toggleSelect(c.id)}
                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 font-medium'
                      : 'bg-white dark:bg-[var(--bg-card)] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 dark:hover:bg-white/5'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{c.full_name || c.email}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{c.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
                      {c.role.replace(/_/g, ' ')}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-slate-300 dark:border-white/15 text-emerald-600 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/10">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {selectedIds.length} staff selected
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving || loadingCandidates || selectedIds.length === 0}
              className="btn-primary"
            >
              <Save size={14} /> {saving ? 'Assigning…' : `Assign (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </PortalModal>
  );
}

function CreateStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'pickup_executive',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');

    const nameCheck = validateFullName(form.full_name, 'Full name', true);
    if (!nameCheck.valid) {
      setError(nameCheck.message || 'Full name is required.');
      return;
    }

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      setError(emailCheck.message || 'Invalid email.');
      return;
    }

    const phoneCheck = validatePhone(form.phone, true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.message || 'Valid phone number is required.');
      return;
    }

    const passwordCheck = validatePassword(form.password, true);
    if (!passwordCheck.valid) {
      setError(passwordCheck.message || 'Invalid password.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.createStaff(hubId, {
        ...form,
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Create New Staff / Rider" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Full Name *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Karthik Raman"
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Email *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="rider@uniex.in"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Phone *</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none font-mono"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Role *</label>
            <select
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {HUB_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Password *</label>
          <input
            type="password"
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Min 8 characters, 1 uppercase, 1 digit"
          />
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            <Save size={14} /> {saving ? 'Creating…' : 'Create & Assign to Hub'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

function AssignShipmentsModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [candidates, setCandidates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hubsApi
      .assignableShipments(hubId)
      .then((res) => setCandidates(res || []))
      .catch((err: any) => setError(err?.message || 'Failed to load eligible shipments.'))
      .finally(() => setLoading(false));
  }, [hubId]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return candidates;
    const q = search.toLowerCase();
    return candidates.filter(
      (c) =>
        c.booking_number?.toLowerCase().includes(q) ||
        c.awb_number?.toLowerCase().includes(q) ||
        c.sender_name?.toLowerCase().includes(q) ||
        c.receiver_name?.toLowerCase().includes(q)
    );
  }, [candidates, search]);

  const submit = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one shipment to assign.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hubsApi.bulkAssignShipments(hubId, { shipment_ids: selectedIds });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign shipments.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Assign Shipments to Hub" maxWidth="max-w-2xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Search by Booking #, AWB, sender or receiver…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <button
            onClick={() => setSelectedIds(filtered.map((c) => c.id))}
            className="btn-ghost !text-xs whitespace-nowrap"
          >
            Select All Filtered
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-xs">Loading available shipments…</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-xs bg-slate-50 dark:bg-white/5 rounded-xl">
            No unassigned shipments available to assign.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-2 border border-slate-200 dark:border-white/10 rounded-xl p-2">
            {filtered.map((s) => {
              const checked = selectedIds.includes(s.id);
              return (
                <div
                  key={s.id}
                  onClick={() => toggleSelect(s.id)}
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-white dark:bg-[var(--bg-card)] border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 dark:hover:bg-white/5'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 font-mono font-bold text-slate-900 dark:text-white">
                      <span>{s.booking_number}</span>
                      {s.awb_number && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">AWB: {s.awb_number}</span>
                      )}
                      <span className="badge badge-gray !text-[9px] uppercase">{s.status}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {s.sender_name} ({s.sender_city || 'Origin'}) → {s.receiver_name} ({s.receiver_country})
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="font-semibold text-slate-800 dark:text-white">
                        ₹{s.total_price?.toLocaleString('en-IN') || 0}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500">{s.actual_weight || 0} kg</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-slate-300 dark:border-white/15 text-emerald-600 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/10">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {selectedIds.length} shipment{selectedIds.length === 1 ? '' : 's'} selected
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving || loading || selectedIds.length === 0}
              className="btn-primary"
            >
              <Save size={14} /> {saving ? 'Assigning…' : `Assign (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </PortalModal>
  );
}

export default function HubWorkspace({
  hub,
  canManageStaff,
  onRefresh,
}: {
  hub: HubDetailOut;
  canManageStaff: boolean;
  onRefresh: () => void;
}) {
  const [error, setError] = useState('');
  const [showAssignStaff, setShowAssignStaff] = useState(false);
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [showAssignShipments, setShowAssignShipments] = useState(false);

  // Staff table state
  const [selectedStaffIds, setSelectedStaffIds] = useState<number[]>([]);
  const [bulkUnassigning, setBulkUnassigning] = useState(false);

  // Shipment table filter state
  const [shipmentSearch, setShipmentSearch] = useState('');
  const [shipmentStatusTab, setShipmentStatusTab] = useState<string>('all');

  const stats = hub.stats;

  const toggleStaffSelect = (id: number) => {
    setSelectedStaffIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllStaff = () => {
    if (selectedStaffIds.length === hub.staff.length) {
      setSelectedStaffIds([]);
    } else {
      setSelectedStaffIds(hub.staff.map((s) => s.id));
    }
  };

  const handleBulkUnassignStaff = async () => {
    if (selectedStaffIds.length === 0) return;
    if (!confirm(`Unassign ${selectedStaffIds.length} staff member(s) from this hub?`)) return;
    setBulkUnassigning(true);
    try {
      await hubsApi.bulkUnassignStaff(hub.id, { user_ids: selectedStaffIds });
      setSelectedStaffIds([]);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to bulk unassign staff.');
    } finally {
      setBulkUnassigning(false);
    }
  };

  const unassignSingleStaff = async (staffUserId: number) => {
    if (!confirm('Remove this person from the hub roster?')) return;
    try {
      await hubsApi.unassignStaff(hub.id, staffUserId);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign staff.');
    }
  };

  const unassignSingleShipment = async (shipmentId: number) => {
    if (!confirm('Remove this shipment from the hub?')) return;
    try {
      await hubsApi.unassignShipment(hub.id, shipmentId);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign shipment.');
    }
  };

  const filteredShipments = useMemo(() => {
    let list = (hub.shipments || []) as ShipmentAdminOut[];
    if (shipmentStatusTab !== 'all') {
      list = list.filter((s) => s.status === shipmentStatusTab);
    }
    if (shipmentSearch.trim()) {
      const q = shipmentSearch.toLowerCase();
      list = list.filter(
        (s) =>
          s.booking_number?.toLowerCase().includes(q) ||
          s.awb_number?.toLowerCase().includes(q) ||
          s.sender_name?.toLowerCase().includes(q) ||
          s.receiver_name?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [hub.shipments, shipmentStatusTab, shipmentSearch]);

  const serviceablePincodesList = useMemo(() => {
    if (!hub.serviceable_pincodes) return [];
    return hub.serviceable_pincodes
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }, [hub.serviceable_pincodes]);

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle size={14} /> {error}
          </div>
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Operational Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard
          icon={Boxes}
          label="In-Hub Inventory"
          value={stats?.in_hub_count ?? 0}
          sublabel="Received & verified"
          accent="bg-indigo-50 text-indigo-600"
        />
        <MetricCard
          icon={Send}
          label="Pickups Today"
          value={stats?.pickups_today ?? 0}
          sublabel="Handled today"
          accent="bg-emerald-50 text-emerald-600"
        />
        <MetricCard
          icon={Package}
          label="Inwarded Today"
          value={stats?.inwarded_today ?? 0}
          sublabel="Counter in-scans"
          accent="bg-blue-50 text-blue-600"
        />
        <MetricCard
          icon={Truck}
          label="Delivered Today"
          value={stats?.delivered_today ?? 0}
          sublabel="Completed deliveries"
          accent="bg-amber-50 text-amber-600"
        />
        <MetricCard
          icon={TrendingUp}
          label="Total Shipments"
          value={stats?.total_shipments ?? hub.shipments.length}
          sublabel="All time at hub"
          accent="bg-teal-50 text-teal-600"
        />
        <MetricCard
          icon={Banknote}
          label="Cash Pending"
          value={`₹${(stats?.cash_pending ?? 0).toLocaleString('en-IN')}`}
          sublabel={`₹${(stats?.cash_collected_today ?? 0).toLocaleString('en-IN')} collected`}
          accent="bg-rose-50 text-rose-600"
        />
      </div>

      {/* Metadata / Specs & Capacity Info */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1 flex items-center gap-1.5">
            <Gauge size={13} className="text-slate-500 dark:text-slate-400" /> Daily Capacity
          </div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-1">
            {hub.daily_capacity ? `${hub.daily_capacity.toLocaleString()} parcels / day` : 'Unlimited / Not set'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Utilization:{' '}
            {hub.daily_capacity
              ? `${Math.round(((stats?.in_hub_count ?? 0) / hub.daily_capacity) * 100)}% active`
              : 'Normal load'}
          </div>
        </div>

        <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1 flex items-center gap-1.5">
            <Clock size={13} className="text-slate-500 dark:text-slate-400" /> Operating Hours
          </div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-1">
            {hub.operating_hours || '08:00 AM - 08:00 PM'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
            <Phone size={11} /> {hub.phone || 'No phone recorded'}
          </div>
        </div>

        <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 shadow-xs">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1 flex items-center gap-1.5">
            <MapPin size={13} className="text-slate-500 dark:text-slate-400" /> Serviceable Pincodes ({serviceablePincodesList.length})
          </div>
          {serviceablePincodesList.length === 0 ? (
            <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Covers default district ({hub.city || 'Regional'})</div>
          ) : (
            <div className="flex flex-wrap gap-1.5 mt-2 max-h-16 overflow-y-auto">
              {serviceablePincodesList.map((pin) => (
                <span
                  key={pin}
                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 text-[11px] font-mono font-semibold"
                >
                  {pin}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Staff Roster Panel */}
      <div className="table-card">
        <div className="table-card__toolbar flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-800 dark:text-white">
              Staff & Rider Roster ({hub.staff.length})
            </h2>
            {selectedStaffIds.length > 0 && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                {selectedStaffIds.length} selected
              </span>
            )}
          </div>
          {canManageStaff && (
            <div className="flex items-center gap-2">
              {selectedStaffIds.length > 0 && (
                <button
                  onClick={handleBulkUnassignStaff}
                  disabled={bulkUnassigning}
                  className="btn-danger !text-xs !py-1.5"
                >
                  <Trash2 size={13} /> Unassign Selected ({selectedStaffIds.length})
                </button>
              )}
              <button
                onClick={() => setShowAssignStaff(true)}
                className="btn-outline !text-xs !py-1.5"
              >
                <UserPlus size={13} /> Assign Staff
              </button>
              <button
                onClick={() => setShowCreateStaff(true)}
                className="btn-primary !text-xs !py-1.5"
              >
                <Plus size={13} /> Create New
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                {canManageStaff && (
                  <th className="w-10">
                    <input
                      type="checkbox"
                      checked={
                        hub.staff.length > 0 && selectedStaffIds.length === hub.staff.length
                      }
                      onChange={selectAllStaff}
                      className="rounded border-slate-300 dark:border-white/15 text-emerald-600 focus:ring-emerald-500"
                    />
                  </th>
                )}
                <th>Staff Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Contact</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {hub.staff.map((s: UserOut) => {
                const isSelected = selectedStaffIds.includes(s.id);
                return (
                  <tr
                    key={s.id}
                    className={isSelected ? 'bg-emerald-50/40' : undefined}
                  >
                    {canManageStaff && (
                      <td>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleStaffSelect(s.id)}
                          className="rounded border-slate-300 dark:border-white/15 text-emerald-600 focus:ring-emerald-500"
                        />
                      </td>
                    )}
                    <td className="font-semibold text-slate-800 dark:text-white">{s.full_name || '—'}</td>
                    <td className="text-slate-500 dark:text-slate-400 font-mono text-xs">{s.email}</td>
                    <td>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                        {s.role.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="text-slate-500 dark:text-slate-400 text-xs">{s.phone || '—'}</td>
                    <td>
                      <span className={`badge ${s.is_active ? 'badge-green' : 'badge-gray'}`}>
                        {s.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-right">
                      {canManageStaff && (
                        <button
                          onClick={() => unassignSingleStaff(s.id)}
                          title="Remove from hub roster"
                          className="btn-icon btn-icon--danger"
                        >
                          <UserMinus size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {hub.staff.length === 0 && (
                <tr>
                  <td colSpan={canManageStaff ? 7 : 6} className="cell-empty">
                    No field executives or drivers assigned to this hub yet. Click &ldquo;Assign Staff&rdquo; or &ldquo;Create New&rdquo; above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Shipments at this Hub Panel */}
      <div className="table-card">
        <div className="table-card__toolbar flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Package size={16} className="text-slate-500 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-white">
              Shipments at this Hub ({hub.shipments.length})
            </h2>
          </div>
          {canManageStaff && (
            <button
              onClick={() => setShowAssignShipments(true)}
              className="btn-primary !text-xs !py-1.5"
            >
              <Plus size={13} /> Assign Shipments
            </button>
          )}
        </div>

        {/* Filter controls */}
        <div className="p-3.5 bg-slate-50 dark:bg-white/5 border-b border-slate-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {[
              { id: 'all', label: 'All' },
              { id: 'received_hub', label: 'In Hub' },
              { id: 'picked_up', label: 'Picked Up' },
              { id: 'in_transit', label: 'In Transit' },
              { id: 'out_for_delivery', label: 'Out for Delivery' },
              { id: 'delivered', label: 'Delivered' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setShipmentStatusTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  shipmentStatusTab === tab.id
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'bg-white dark:bg-[var(--bg-card)] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 font-medium'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[260px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Search booking #, AWB or customer…"
              value={shipmentSearch}
              onChange={(e) => setShipmentSearch(e.target.value)}
              className="w-full pl-9 pr-3.5 py-1.5 text-sm bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800 dark:text-white placeholder:text-slate-400"
            />
          </div>
        </div>

        {filteredShipments.length === 0 ? (
          <div className="py-14 px-4 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 mb-3">
              <Package size={24} />
            </div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-1">
              {hub.shipments.length === 0
                ? 'No shipments at this hub yet'
                : 'No shipments match your search filter'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {hub.shipments.length === 0
                ? 'Shipments routed or inwarded to this operations center will appear here. Click "Assign Shipments" above to attach shipments or use Hub Inward.'
                : 'Try adjusting your search query or selecting a different status filter above.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>AWB / Booking #</th>
                  <th>Route (Sender → Consignee)</th>
                  <th>Status</th>
                  <th>Weight</th>
                  <th>Value</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredShipments.map((s: any) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-bold text-slate-900 dark:text-white text-sm tracking-tight font-sans">
                        {s.awb_number || s.booking_number}
                      </div>
                      {s.awb_number && s.booking_number && s.awb_number !== s.booking_number && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          Ref: {s.booking_number}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="font-semibold text-slate-800 dark:text-white text-sm">{s.sender_name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {s.sender_city || 'Origin'} → {s.receiver_city || s.receiver_country}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-green !text-xs uppercase font-semibold">
                        {s.status?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="text-slate-700 dark:text-slate-300 text-sm font-medium tabular-nums">
                      {s.actual_weight ? `${s.actual_weight} kg` : '—'}
                    </td>
                    <td className="text-slate-900 dark:text-white font-bold text-sm tabular-nums">
                      ₹{s.total_price?.toLocaleString('en-IN') || 0}
                    </td>
                    <td className="text-right">
                      {canManageStaff && (
                        <button
                          onClick={() => unassignSingleShipment(s.id)}
                          title="Unassign from this hub"
                          className="btn-icon btn-icon--danger"
                        >
                          <X size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAssignStaff && (
        <AssignStaffModal
          hubId={hub.id}
          onClose={() => setShowAssignStaff(false)}
          onSaved={onRefresh}
        />
      )}
      {showCreateStaff && (
        <CreateStaffModal
          hubId={hub.id}
          onClose={() => setShowCreateStaff(false)}
          onSaved={onRefresh}
        />
      )}
      {showAssignShipments && (
        <AssignShipmentsModal
          hubId={hub.id}
          onClose={() => setShowAssignShipments(false)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
}
