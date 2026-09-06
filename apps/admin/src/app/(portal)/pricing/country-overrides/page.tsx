'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { pricingAdminApi } from '@/lib/api';
import { getApiBaseUrl } from '@/lib/api';
import PageIntro from '../../components/PageIntro';
import {
  Globe, Plus, Trash2, Search, Loader2, CheckCircle2, AlertTriangle,
  RefreshCw, Edit2, X, Check, ToggleLeft, ToggleRight,
} from 'lucide-react';

interface Override {
  id: number;
  country_name: string;
  per_kg_rate: number;
  documents_base_rate: number;
  estimated_days: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

const EMPTY_FORM = {
  country_name: '',
  per_kg_rate: '',
  documents_base_rate: '850',
  estimated_days: '3-5 Business Days',
  is_active: true,
};

export default function CountryOverridesPage() {
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit form
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState<Override | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/pricing/config`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      // Get all overrides (active + inactive)
      const token2 = localStorage.getItem('icms_token');
      // Fetch all by toggling; backend /config returns only active ones, so we use it for now
      setOverrides(data.country_overrides || []);
    } catch {
      setMsg({ type: 'error', text: 'Failed to load country overrides.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setEditItem(null);
    setForm({ ...EMPTY_FORM });
    setShowForm(true);
  };

  const openEdit = (o: Override) => {
    setEditItem(o);
    setForm({
      country_name: o.country_name,
      per_kg_rate: String(o.per_kg_rate),
      documents_base_rate: String(o.documents_base_rate),
      estimated_days: o.estimated_days,
      is_active: o.is_active,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.country_name.trim() || !form.per_kg_rate) return;
    setSubmitting(true);
    setMsg(null);
    try {
      await pricingAdminApi.createOverride({
        country_name: form.country_name.trim(),
        per_kg_rate: parseFloat(form.per_kg_rate),
        documents_base_rate: parseFloat(form.documents_base_rate) || 850,
        estimated_days: form.estimated_days || '3-5 Business Days',
        is_active: form.is_active,
      });
      setMsg({ type: 'success', text: `Country override for "${form.country_name}" saved.` });
      setShowForm(false);
      await load();
    } catch {
      setMsg({ type: 'error', text: 'Failed to save override.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeleting(true);
    try {
      await pricingAdminApi.deleteOverride(id);
      setMsg({ type: 'success', text: 'Override deleted.' });
      setDeleteId(null);
      await load();
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete override.' });
    } finally {
      setDeleting(false);
    }
  };

  const filtered = overrides.filter(o =>
    !search || o.country_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageIntro
        title="Country Rate Overrides"
        description="Per-country base rates used as fallback when no vendor-specific zone is matched. These override the legacy lane rate table."
        icon={Globe}
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search country..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
          />
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-all cursor-pointer"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
        <button
          onClick={openAdd}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] transition-all cursor-pointer shadow-sm shadow-indigo-200"
        >
          <Plus size={14} />
          Add Country Override
        </button>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium border ${
          msg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          {msg.text}
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100 cursor-pointer"><X size={13} /></button>
        </div>
      )}

      {/* Add/Edit Form */}
      {showForm && (
        <div className="bg-white rounded-2xl border-2 border-[var(--brand-tint-border,#C6E6C9)] shadow-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              {editItem ? `Edit: ${editItem.country_name}` : 'Add Country Override'}
            </h3>
            <button onClick={() => setShowForm(false)} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
              <X size={14} className="text-slate-500" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Country Name *</span>
              <input
                type="text"
                required
                value={form.country_name}
                onChange={e => setForm(p => ({ ...p, country_name: e.target.value }))}
                disabled={!!editItem}
                placeholder="e.g. United Kingdom"
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all disabled:opacity-60"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Per kg Rate (₹) *</span>
              <input
                type="number"
                step="0.01"
                required
                value={form.per_kg_rate}
                onChange={e => setForm(p => ({ ...p, per_kg_rate: e.target.value }))}
                placeholder="e.g. 850"
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Documents Base Rate (₹)</span>
              <input
                type="number"
                step="0.01"
                value={form.documents_base_rate}
                onChange={e => setForm(p => ({ ...p, documents_base_rate: e.target.value }))}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Estimated Transit Days</span>
              <input
                type="text"
                value={form.estimated_days}
                onChange={e => setForm(p => ({ ...p, estimated_days: e.target.value }))}
                placeholder="3-5 Business Days"
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <label className="flex items-center gap-3 pt-4 cursor-pointer select-none">
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, is_active: !p.is_active }))}
                className="cursor-pointer"
              >
                {form.is_active
                  ? <ToggleRight size={24} className="text-[var(--brand-dark,#1A4A22)]" />
                  : <ToggleLeft size={24} className="text-slate-400" />
                }
              </button>
              <span className="text-sm font-semibold text-slate-700">Active</span>
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-50 cursor-pointer shadow-sm"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {submitting ? 'Saving…' : 'Save Override'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3 py-2 text-sm font-semibold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">
            {filtered.length} countr{filtered.length !== 1 ? 'ies' : 'y'}
          </span>
          {search && (
            <button onClick={() => setSearch('')} className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer flex items-center gap-1">
              <X size={11} /> Clear filter
            </button>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={22} className="animate-spin text-[var(--brand-dark,#1A4A22)]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Globe size={32} className="mx-auto text-slate-300 mb-3" />
            <p className="text-sm text-slate-500">{search ? 'No matches found.' : 'No country overrides yet. Add one above.'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Country', 'Per kg Rate', 'Docs Base Rate', 'Transit', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(o => (
                  <tr key={o.id} className="hover:bg-slate-50/70 transition-colors group">
                    <td className="px-4 py-3 font-semibold text-slate-900 capitalize">{o.country_name}</td>
                    <td className="px-4 py-3 font-mono text-slate-800 font-semibold">₹{o.per_kg_rate.toFixed(2)}<span className="text-slate-400 font-normal">/kg</span></td>
                    <td className="px-4 py-3 font-mono text-slate-700">₹{o.documents_base_rate.toFixed(0)}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{o.estimated_days}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        o.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {o.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => openEdit(o)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-[var(--brand-light,#EAF5EB)] transition-colors cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() => setDeleteId(o.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete confirm modal */}
      {deleteId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-slate-900 mb-2">Delete override?</h3>
            <p className="text-sm text-slate-600 mb-5">This country will revert to the global lane rate. This cannot be undone.</p>
            <div className="flex gap-2">
              <button
                onClick={() => handleDelete(deleteId)}
                disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {deleting ? 'Deleting…' : 'Yes, delete'}
              </button>
              <button
                onClick={() => setDeleteId(null)}
                className="flex-1 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
