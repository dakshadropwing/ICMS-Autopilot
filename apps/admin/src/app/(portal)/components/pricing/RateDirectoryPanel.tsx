'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  pricingConsoleApi,
  DeliveryPartner,
  PricingRateRecordItem,
} from '@/lib/api';
import {
  Plus,
  Search,
  Check,
  X,
  Trash2,
  Loader2,
  AlertTriangle,
  Layers,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PortalModal from '../PortalModal';

const RATE_TYPE_OPTIONS = [
  { value: 'carrier', label: 'Carrier Rate' },
  { value: 'transport', label: 'Transport Rate' },
  { value: 'freight', label: 'Freight Rate' },
  { value: 'pickup', label: 'Pickup Charge' },
  { value: 'delivery', label: 'Delivery Charge' },
  { value: 'handling', label: 'Handling Charge' },
  { value: 'fuel', label: 'Fuel Surcharge' },
  { value: 'distance', label: 'Distance-Based' },
  { value: 'weight', label: 'Weight-Based' },
  { value: 'volume', label: 'Volume-Based' },
  { value: 'additional_service', label: 'Additional Service' },
  { value: 'customer_specific', label: 'Customer-Specific' },
  { value: 'contract', label: 'Contract Rate' },
];

export default function RateDirectoryPanel({
  partners,
  onRatesChanged,
}: {
  partners: DeliveryPartner[];
  onRatesChanged?: () => void;
}) {
  const [rates, setRates] = useState<PricingRateRecordItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filters, setFilters] = useState({
    carrier: 'ALL',
    service_type: '',
    origin: '',
    destination: '',
    rate_type: 'all',
    effective_date: '',
    status: 'all',
    search: '',
  });

  const [showAddModal, setShowAddModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({
    carrier_code: partners[0]?.code || 'DHL',
    rate_type: 'carrier',
    service_type: 'Express',
    transport_mode: 'air',
    origin: 'Mumbai',
    destination: '',
    zone: '',
    charge_basis: 'fixed',
    base_rate: '1500',
    per_unit_rate: '0',
    min_charge: '0',
    fuel_surcharge_pct: '12',
    pickup_charge: '0',
    delivery_charge: '0',
    handling_charge: '0',
    additional_charges: '0',
    currency: 'INR',
    contract_ref: '',
    effective_from: '',
    effective_to: '',
  });

  const loadRates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pricingConsoleApi.listRates(filters);
      setRates(res.rows || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load pricing rate records.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadRates();
  }, [loadRates]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await pricingConsoleApi.createRate({
        carrier_code: draft.carrier_code,
        rate_type: draft.rate_type,
        service_type: draft.service_type,
        transport_mode: draft.transport_mode,
        origin: draft.origin || undefined,
        destination: draft.destination,
        zone: draft.zone || undefined,
        charge_basis: draft.charge_basis,
        base_rate: Number(draft.base_rate) || 0,
        per_unit_rate: Number(draft.per_unit_rate) || 0,
        min_charge: Number(draft.min_charge) || 0,
        fuel_surcharge_pct: Number(draft.fuel_surcharge_pct) || 0,
        pickup_charge: Number(draft.pickup_charge) || 0,
        delivery_charge: Number(draft.delivery_charge) || 0,
        handling_charge: Number(draft.handling_charge) || 0,
        additional_charges: Number(draft.additional_charges) || 0,
        currency: draft.currency,
        contract_ref: draft.contract_ref || undefined,
        effective_from: draft.effective_from ? new Date(draft.effective_from).toISOString() : undefined,
        effective_to: draft.effective_to ? new Date(draft.effective_to).toISOString() : undefined,
      } as any);
      setShowAddModal(false);
      await loadRates();
      onRatesChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Could not create rate record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (id: number, action: 'approve' | 'reject') => {
    try {
      await pricingConsoleApi.decideRate(id, action);
      await loadRates();
      onRatesChanged?.();
    } catch (err: any) {
      setError(err?.message || `Failed to ${action} rate.`);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await pricingConsoleApi.deleteRate(id);
      await loadRates();
      onRatesChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete rate record.');
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Layers size={16} className="text-emerald-600" />
            <span>Multi-Mode & Contract Rate Directory ({total})</span>
          </h3>
          <p className="text-xs text-[var(--text-subtle)]">
            Manage carrier, transport, freight, pickup, delivery, handling, distance, weight, volume, customer-specific, and contract pricing.
          </p>
        </div>
        <Button variant="primary" className="btn-compact" onClick={() => setShowAddModal(true)}>
          <Plus size={14} className="mr-1.5" />
          Add Rate Record
        </Button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {/* 7-Filter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
        <select
          value={filters.carrier}
          onChange={(e) => setFilters({ ...filters, carrier: e.target.value })}
          aria-label="Filter carrier"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        >
          <option value="ALL">All Carriers</option>
          {partners.map((p) => (
            <option key={p.code} value={p.code}>{p.code}</option>
          ))}
        </select>

        <select
          value={filters.rate_type}
          onChange={(e) => setFilters({ ...filters, rate_type: e.target.value })}
          aria-label="Filter rate type"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        >
          <option value="all">All Rate Types</option>
          {RATE_TYPE_OPTIONS.map((rt) => (
            <option key={rt.value} value={rt.value}>{rt.label}</option>
          ))}
        </select>

        <input
          value={filters.service_type}
          onChange={(e) => setFilters({ ...filters, service_type: e.target.value })}
          placeholder="Service type"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        />
        <input
          value={filters.origin}
          onChange={(e) => setFilters({ ...filters, origin: e.target.value })}
          placeholder="Origin"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        />
        <input
          value={filters.destination}
          onChange={(e) => setFilters({ ...filters, destination: e.target.value })}
          placeholder="Destination"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        />
        <input
          type="date"
          value={filters.effective_date}
          onChange={(e) => setFilters({ ...filters, effective_date: e.target.value })}
          aria-label="Filter effective date"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        />
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          aria-label="Filter status"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="expired">Expired</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
          <input
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search..."
            className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
          />
        </div>
      </div>

      <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
            <tr>
              <th className="p-2.5">Carrier</th>
              <th className="p-2.5">Type / Basis</th>
              <th className="p-2.5">Route</th>
              <th className="p-2.5">Service</th>
              <th className="p-2.5">Base / Unit Rate</th>
              <th className="p-2.5">Fuel %</th>
              <th className="p-2.5">Validity</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-[var(--text-muted)]">
                  <Loader2 size={16} className="inline animate-spin mr-1.5" /> Loading rate directory...
                </td>
              </tr>
            ) : rates.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-[var(--text-muted)]">
                  No custom rate records match these filters. Add a rate or import a rate sheet.
                </td>
              </tr>
            ) : (
              rates.map((r) => (
                <tr key={r.id} className="border-t border-[var(--border-soft)] hover:bg-[var(--bg-surface)]">
                  <td className="p-2.5 font-bold text-[var(--text-primary)]">{r.carrier_code}</td>
                  <td className="p-2.5">
                    <span className="font-semibold text-[var(--text-secondary)]">{r.rate_type}</span>
                    <div className="text-[10px] text-[var(--text-muted)]">{r.charge_basis}</div>
                  </td>
                  <td className="p-2.5">
                    <span>{r.origin || 'Any'} → <strong>{r.destination}</strong></span>
                    {r.zone && <div className="text-[10px] text-[var(--text-muted)]">Zone {r.zone}</div>}
                  </td>
                  <td className="p-2.5">{r.service_type} ({r.transport_mode})</td>
                  <td className="p-2.5 font-bold">
                    {r.currency} {r.base_rate.toLocaleString()}
                    {r.per_unit_rate > 0 && <span className="text-[var(--text-muted)] font-normal"> + {r.per_unit_rate}/unit</span>}
                  </td>
                  <td className="p-2.5">{r.fuel_surcharge_pct}%</td>
                  <td className="p-2.5 text-[11px] text-[var(--text-muted)]">
                    {r.effective_to ? new Date(r.effective_to).toLocaleDateString() : 'Open'}
                  </td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : r.status === 'pending_approval'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="p-2.5 text-right space-x-1">
                    {r.status === 'pending_approval' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDecision(r.id, 'approve')}
                          className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                          title="Approve Rate"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(r.id, 'reject')}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Reject Rate"
                        >
                          <X size={14} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(r.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-rose-600 rounded cursor-pointer"
                      title="Delete Rate"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <PortalModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          title="Add Logistics Rate Record"
          subtitle="Create carrier, freight, pickup, delivery, distance, volume, or contract pricing"
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 font-semibold">
                <span>Carrier Code *</span>
                <input
                  required
                  value={draft.carrier_code}
                  onChange={(e) => setDraft({ ...draft, carrier_code: e.target.value })}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Rate Type</span>
                <select
                  value={draft.rate_type}
                  onChange={(e) => setDraft({ ...draft, rate_type: e.target.value })}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                >
                  {RATE_TYPE_OPTIONS.map((rt) => (
                    <option key={rt.value} value={rt.value}>{rt.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Charge Basis</span>
                <select
                  value={draft.charge_basis}
                  onChange={(e) => setDraft({ ...draft, charge_basis: e.target.value })}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                >
                  <option value="fixed">Fixed</option>
                  <option value="per_km">Per Kilometre</option>
                  <option value="per_kg">Per Kilogram</option>
                  <option value="weight_slab">Weight Slab</option>
                  <option value="volume_cbm">Volume (CBM)</option>
                  <option value="percentage">Percentage</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Origin</span>
                <input value={draft.origin} onChange={(e) => setDraft({ ...draft, origin: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Destination *</span>
                <input required value={draft.destination} onChange={(e) => setDraft({ ...draft, destination: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Service Type</span>
                <input value={draft.service_type} onChange={(e) => setDraft({ ...draft, service_type: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Base Rate *</span>
                <input type="number" step="0.01" min="0" value={draft.base_rate} onChange={(e) => setDraft({ ...draft, base_rate: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Per-Unit Rate</span>
                <input type="number" step="0.01" min="0" value={draft.per_unit_rate} onChange={(e) => setDraft({ ...draft, per_unit_rate: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Currency</span>
                <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Effective From</span>
                <input type="date" value={draft.effective_from} onChange={(e) => setDraft({ ...draft, effective_from: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Expiry Date</span>
                <input type="date" value={draft.effective_to} onChange={(e) => setDraft({ ...draft, effective_to: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Contract Ref</span>
                <input value={draft.contract_ref} onChange={(e) => setDraft({ ...draft, contract_ref: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Rate Record'}
              </Button>
            </div>
          </form>
        </PortalModal>
      )}
    </div>
  );
}
