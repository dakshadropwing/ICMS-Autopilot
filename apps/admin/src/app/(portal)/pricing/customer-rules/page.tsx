'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { adminApi, pricingAdminApi } from '@/lib/api';
import { getApiBaseUrl } from '@/lib/api';
import PageIntro from '../../components/PageIntro';
import {
  Users, Plus, Trash2, Search, Loader2, CheckCircle2, AlertTriangle,
  RefreshCw, Edit2, X, Check,
} from 'lucide-react';

interface CustomerRule {
  id: number;
  customer_id: number;
  partner_code: string | null;
  zone: string | null;
  margin_override_percentage: number | null;
  discount_percentage: number | null;
  created_at?: string;
}

interface CustomerOption {
  id: number;
  full_name: string;
  email: string;
}

const EMPTY_FORM = {
  customer_id: '',
  customer_search: '',
  partner_code: '',
  zone: '',
  margin_override_percentage: '',
  discount_percentage: '',
};

export default function CustomerRulesPage() {
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [allRules, setAllRules] = useState<CustomerRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editRule, setEditRule] = useState<CustomerRule | null>(null);
  const [editCustomerId, setEditCustomerId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CustomerRule | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);

  // Load all customers for lookup
  const loadCustomers = useCallback(async () => {
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/admin/users?limit=200&role=customer`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCustomers(data.map((u: any) => ({ id: u.id, full_name: u.full_name || u.email, email: u.email })));
      }
    } catch { /* silent */ }
  }, []);

  // Load rules for all customers (iterate first N)
  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('icms_token');
      // Get first 100 customers and fetch their rules
      const res = await fetch(`${getApiBaseUrl()}/api/admin/users?limit=100&role=customer`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const users: any[] = await res.json();
      const rules: CustomerRule[] = [];
      await Promise.all(
        users.map(async (u) => {
          try {
            const r = await fetch(`${getApiBaseUrl()}/api/admin/users/${u.id}/pricing-rules`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (r.ok) {
              const userRules: CustomerRule[] = await r.json();
              rules.push(...userRules);
            }
          } catch { /* skip */ }
        })
      );
      setAllRules(rules);
    } catch {
      setMsg({ type: 'error', text: 'Failed to load customer pricing rules.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
    loadRules();
  }, [loadCustomers, loadRules]);

  const handleCustomerSearch = async (q: string) => {
    setCustomerSearch(q);
    if (!q || q.length < 2) { setCustomerOptions([]); return; }
    setCustomerLoading(true);
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/admin/users?search=${encodeURIComponent(q)}&limit=10`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCustomerOptions(data.map((u: any) => ({ id: u.id, full_name: u.full_name || u.email, email: u.email })));
      }
    } catch { /* silent */ }
    setCustomerLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = editRule ? editCustomerId! : parseInt(form.customer_id);
    if (!cid) return;

    setSubmitting(true);
    setMsg(null);
    try {
      const payload = {
        partner_code: form.partner_code || null,
        zone: form.zone || null,
        margin_override_percentage: form.margin_override_percentage ? parseFloat(form.margin_override_percentage) : null,
        discount_percentage: form.discount_percentage ? parseFloat(form.discount_percentage) : null,
      };
      if (editRule) {
        await pricingAdminApi.updateCustomerPricingRule(cid, editRule.id, payload);
        setMsg({ type: 'success', text: 'Rule updated.' });
      } else {
        await pricingAdminApi.createCustomerPricingRule(cid, payload);
        setMsg({ type: 'success', text: 'Rule created.' });
      }
      setShowForm(false);
      setEditRule(null);
      await loadRules();
    } catch {
      setMsg({ type: 'error', text: 'Failed to save rule.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !editCustomerId) return;
    setDeleting(true);
    try {
      await pricingAdminApi.deleteCustomerPricingRule(editCustomerId, deleteTarget.id);
      setMsg({ type: 'success', text: 'Rule deleted.' });
      setDeleteTarget(null);
      await loadRules();
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete.' });
    } finally {
      setDeleting(false);
    }
  };

  const openEdit = (rule: CustomerRule) => {
    setEditRule(rule);
    setEditCustomerId(rule.customer_id);
    setForm({
      customer_id: String(rule.customer_id),
      customer_search: '',
      partner_code: rule.partner_code || '',
      zone: rule.zone || '',
      margin_override_percentage: rule.margin_override_percentage != null ? String(rule.margin_override_percentage) : '',
      discount_percentage: rule.discount_percentage != null ? String(rule.discount_percentage) : '',
    });
    setShowForm(true);
  };

  const openAdd = () => {
    setEditRule(null);
    setEditCustomerId(null);
    setForm({ ...EMPTY_FORM });
    setCustomerSearch('');
    setCustomerOptions([]);
    setShowForm(true);
  };

  const getCustomerLabel = (id: number) => {
    const c = customers.find(c => c.id === id);
    return c ? `${c.full_name} (${c.email})` : `Customer #${id}`;
  };

  const filtered = allRules.filter(r => {
    if (!search) return true;
    const label = getCustomerLabel(r.customer_id).toLowerCase();
    return label.includes(search.toLowerCase()) ||
      (r.partner_code?.toLowerCase().includes(search.toLowerCase())) ||
      (r.zone?.toLowerCase().includes(search.toLowerCase()));
  });

  return (
    <div className="space-y-6">
      <PageIntro
        title="Customer Pricing Rules"
        description="Customer-specific discounts and margin overrides. Rules are scoped by customer, optionally narrowed by vendor (partner_code) and zone."
        icon={Users}
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by customer, vendor, zone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
          />
        </div>
        <button onClick={loadRules} disabled={loading} className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
        <button onClick={openAdd} className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] cursor-pointer shadow-sm shadow-indigo-200">
          <Plus size={14} /> Add Rule
        </button>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium border ${msg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {msg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          {msg.text}
          <button onClick={() => setMsg(null)} className="ml-auto cursor-pointer opacity-60 hover:opacity-100"><X size={13} /></button>
        </div>
      )}

      {/* Form */}
      {showForm && (
        <div className="bg-white rounded-2xl border-2 border-[var(--brand-tint-border,#C6E6C9)] shadow-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">{editRule ? 'Edit Pricing Rule' : 'Add Customer Pricing Rule'}</h3>
            <button onClick={() => setShowForm(false)} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"><X size={14} className="text-slate-500" /></button>
          </div>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Customer search */}
            {!editRule && (
              <div className="relative flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">Customer *</span>
                <input
                  type="text"
                  value={customerSearch}
                  onChange={e => handleCustomerSearch(e.target.value)}
                  placeholder="Type name or email to search..."
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
                  required={!form.customer_id}
                />
                {customerLoading && <Loader2 size={12} className="absolute right-3 top-9 animate-spin text-slate-400" />}
                {customerOptions.length > 0 && (
                  <div className="absolute top-full left-0 right-0 z-20 bg-white border border-slate-200 rounded-xl shadow-xl mt-1 max-h-48 overflow-y-auto">
                    {customerOptions.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setForm(p => ({ ...p, customer_id: String(c.id) }));
                          setCustomerSearch(`${c.full_name} (${c.email})`);
                          setCustomerOptions([]);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm border-b border-slate-100 last:border-0 cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900">{c.full_name}</div>
                        <div className="text-xs text-slate-500">{c.email} · ID: {c.id}</div>
                      </button>
                    ))}
                  </div>
                )}
                {form.customer_id && (
                  <span className="text-[11px] text-emerald-700 font-semibold">Selected: Customer ID {form.customer_id}</span>
                )}
              </div>
            )}

            {editRule && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-700">Customer</span>
                <div className="px-3 py-2 bg-slate-100 rounded-xl text-sm text-slate-600 font-medium">
                  {getCustomerLabel(editRule.customer_id)}
                </div>
              </div>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Vendor Code</span>
              <input type="text" placeholder="e.g. DHL (leave blank = all)" value={form.partner_code} onChange={e => setForm(p => ({ ...p, partner_code: e.target.value }))}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all uppercase"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Zone</span>
              <input type="text" placeholder="e.g. A, Zone 2 (leave blank = all)" value={form.zone} onChange={e => setForm(p => ({ ...p, zone: e.target.value }))}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Margin Override %</span>
              <input type="number" step="0.1" placeholder="e.g. 10 (leave blank = use global)" value={form.margin_override_percentage} onChange={e => setForm(p => ({ ...p, margin_override_percentage: e.target.value }))}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Discount %</span>
              <input type="number" step="0.1" min="0" max="100" placeholder="e.g. 5 (leave blank = no discount)" value={form.discount_percentage} onChange={e => setForm(p => ({ ...p, discount_percentage: e.target.value }))}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all"
              />
            </label>
            <div className="flex items-end gap-2">
              <button type="submit" disabled={submitting || (!editRule && !form.customer_id)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-50 cursor-pointer shadow-sm">
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {submitting ? 'Saving…' : 'Save Rule'}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="px-3 py-2 text-sm font-semibold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <span className="text-sm font-bold text-slate-900">{filtered.length} rule{filtered.length !== 1 ? 's' : ''}</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-16"><Loader2 size={22} className="animate-spin text-[var(--brand-dark,#1A4A22)]" /></div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Users size={32} className="mx-auto text-slate-300 mb-3" />
            <p className="text-sm text-slate-500">{search ? 'No matches.' : 'No customer pricing rules yet.'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Customer', 'Vendor', 'Zone', 'Margin Override', 'Discount', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors group">
                    <td className="px-4 py-3 text-slate-900 font-medium text-xs max-w-[180px]">
                      <div className="truncate">{getCustomerLabel(r.customer_id)}</div>
                    </td>
                    <td className="px-4 py-3">
                      {r.partner_code
                        ? <span className="px-2 py-0.5 rounded-md bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] font-mono text-xs font-bold">{r.partner_code}</span>
                        : <span className="text-slate-400 text-xs italic">All</span>
                      }
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{r.zone || <span className="text-slate-400 italic">All</span>}</td>
                    <td className="px-4 py-3">
                      {r.margin_override_percentage != null
                        ? <span className="font-mono font-bold text-[var(--brand-dark,#1A4A22)]">{r.margin_override_percentage}%</span>
                        : <span className="text-slate-400 text-xs">—</span>
                      }
                    </td>
                    <td className="px-4 py-3">
                      {r.discount_percentage != null
                        ? <span className="font-mono font-bold text-emerald-700">{r.discount_percentage}%</span>
                        : <span className="text-slate-400 text-xs">—</span>
                      }
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg text-slate-500 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-[var(--brand-light,#EAF5EB)] cursor-pointer" title="Edit">
                          <Edit2 size={13} />
                        </button>
                        <button onClick={() => { setDeleteTarget(r); setEditCustomerId(r.customer_id); }} className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer" title="Delete">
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

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-slate-900 mb-2">Delete pricing rule?</h3>
            <p className="text-sm text-slate-600 mb-5">The customer will revert to global pricing. This cannot be undone.</p>
            <div className="flex gap-2">
              <button onClick={handleDelete} disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 disabled:opacity-50 cursor-pointer">
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
              <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
