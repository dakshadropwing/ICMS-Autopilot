'use client';

import React, { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getApiBaseUrl, isDevelopmentEnvironment } from "@/lib/api";
import PageIntro from "./PageIntro";
import Customer360Modal from "./crm/Customer360Modal";
import PortalModal from "./PortalModal";
import { IconChip, Tone } from "./crm/CrmDashboardPanels";
import {
  AlertCircle, CheckCircle, Clock, Filter, RefreshCw, Search, UserX, Users, X,
  CreditCard, Check, Loader2, Calendar, ShieldCheck
} from "lucide-react";

export interface AdminUser {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  credit_limit?: number;
  credit_used?: number;
  credit_balance?: number;
  credit_expiry?: string | null;
  is_credit_approved?: boolean;
}

const formatLabel = (s: string) => {
  if (!s) return "";
  const special: Record<string, string> = { 
    ndr: "NDR", 
    awb_generated: "AWB Generated",
    return_to_origin: "Return to Origin",
    rto: "RTO"
  };
  const key = s.toLowerCase();
  if (special[key]) return special[key];
  return s.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
};

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || "GET").toUpperCase();
  const isSafeMethod = method === "GET";

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, { ...options, headers });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== "http://localhost:8000") {
      try {
        res = await fetch(`http://localhost:8000${path}`, { ...options, headers });
      } catch {
        throw new Error("Unable to connect to server. Please check your network connection or try again.");
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === "TypeError") {
        throw new Error("Unable to connect to server. Please check your network connection or try again.");
      }
      throw primaryErr;
    }
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === "string") {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(", ");
      } else if (err.detail && typeof err.detail === "object") {
        detail = err.detail.msg || JSON.stringify(err.detail);
      } else {
        detail = err.message || JSON.stringify(err);
      }
    } catch { }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export default function CustomersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [colFilters, setColFilters] = useState({
    email: '',
    name: '',
    phone: '',
    status: '',
  });
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Credit Facility State
  const [creditCustomer, setCreditCustomer] = useState<AdminUser | null>(null);
  const [creditLimitInput, setCreditLimitInput] = useState<string>('50000');
  const [creditExpiryInput, setCreditExpiryInput] = useState<string>('');
  const [isApprovedInput, setIsApprovedInput] = useState<boolean>(true);
  const [savingCredit, setSavingCredit] = useState<boolean>(false);
  const [creditSaveError, setCreditSaveError] = useState<string>('');

  const openCreditModal = (u: AdminUser) => {
    setCreditCustomer(u);
    setCreditLimitInput(String(u.credit_limit ?? 50000));
    setCreditExpiryInput(u.credit_expiry ? u.credit_expiry.slice(0, 10) : '');
    setIsApprovedInput(u.is_credit_approved ?? false);
    setCreditSaveError('');
  };

  const handleSaveCredit = async () => {
    if (!creditCustomer) return;
    setSavingCredit(true);
    setCreditSaveError('');
    try {
      const res = await apiFetch<AdminUser>(`/api/admin/users/${creditCustomer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          credit_limit: parseFloat(creditLimitInput) || 0,
          credit_expiry: creditExpiryInput ? new Date(creditExpiryInput).toISOString() : null,
          is_credit_approved: isApprovedInput,
        }),
      });
      setUsers(prev => prev.map(u => (u.id === res.id ? { ...u, ...res } : u)));
      setCreditCustomer(null);
    } catch (err: any) {
      setCreditSaveError(err.message || 'Failed to update credit account');
    } finally {
      setSavingCredit(false);
    }
  };

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then((all) => setUsers(all.filter((u) => u.role === 'customer')))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const handleToggleActive = async (u: AdminUser) => {
    setTogglingId(u.id);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update customer status');
    } finally {
      setTogglingId(null);
    }
  };

  const totalCustomers = users.length;
  const activeCustomers = users.filter((u) => u.is_active).length;
  const inactiveCustomers = users.filter((u) => !u.is_active).length;
  const newCustomers = users.filter((u) => {
    if (!u.created_at) return false;
    const d = new Date(u.created_at);
    return Date.now() - d.getTime() < 30 * 24 * 60 * 60 * 1000;
  }).length;

  const customerKpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Total Customers', value: totalCustomers, icon: Users, tone: 'indigo' },
    { label: 'Active Accounts', value: activeCustomers, icon: CheckCircle, tone: 'brand' },
    { label: 'Inactive / Suspended', value: inactiveCustomers, icon: UserX, tone: 'red' },
    { label: 'New (Last 30 Days)', value: newCustomers, icon: Clock, tone: 'sky' },
  ];

  const CUSTOMER_TABS: { id: 'all' | 'active' | 'inactive'; label: string; count: number }[] = [
    { id: 'all', label: 'All Customers', count: totalCustomers },
    { id: 'active', label: 'Active Accounts', count: activeCustomers },
    { id: 'inactive', label: 'Inactive / Suspended', count: inactiveCustomers },
  ];

  const filtered = users.filter((u) => {
    if (statusFilter === 'active' && !u.is_active) return false;
    if (statusFilter === 'inactive' && u.is_active) return false;
    if (searchQ && !((u.email ?? '') + (u.full_name ?? '') + (u.phone ?? '')).toLowerCase().includes(searchQ.trim().toLowerCase())) return false;
    if (colFilters.email && !(u.email ?? '').toLowerCase().includes(colFilters.email.trim().toLowerCase())) return false;
    if (colFilters.name && !(u.full_name ?? '').toLowerCase().includes(colFilters.name.trim().toLowerCase())) return false;
    if (colFilters.phone && !(u.phone ?? '').toLowerCase().includes(colFilters.phone.trim().toLowerCase())) return false;
    if (colFilters.status && (colFilters.status === 'active' ? !u.is_active : u.is_active)) return false;
    return true;
  });

  const sortedCustomers = [...filtered].sort((a, b) => {
    let valA: any;
    let valB: any;

    switch (sortField) {
      case 'email': valA = a.email || ''; valB = b.email || ''; break;
      case 'name': valA = a.full_name || ''; valB = b.full_name || ''; break;
      case 'phone': valA = a.phone || ''; valB = b.phone || ''; break;
      case 'status': valA = a.is_active ? 1 : 0; valB = b.is_active ? 1 : 0; return sortOrder === 'asc' ? valA - valB : valB - valA;
      case 'created_at':
      default:
        valA = new Date(a.created_at || 0).getTime();
        valB = new Date(b.created_at || 0).getTime();
        return sortOrder === 'asc' ? valA - valB : valB - valA;
    }

    const strA = String(valA).toLowerCase();
    const strB = String(valB).toLowerCase();
    return sortOrder === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
  });

  const activeFilterCount = Object.values(colFilters).filter(Boolean).length;
  const activeCustomersCount = users.filter((u) => u.is_active).length;
  const inactiveCustomersCount = users.length - activeCustomersCount;

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={Users}
        title="Customers Directory"
        description="Browse registered customer accounts, view 360 customer profiles, and manage system access."
        stat={`${sortedCustomers.length} customers`}
        actions={
          <button onClick={load} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {customerKpis.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card (CRM Design) ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        {/* Status Underline Navigation Tabs & Controls */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Customer Tabs">
            {CUSTOMER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 ${
                  statusFilter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                    : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search customers..."
                className="w-56 pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            {(activeFilterCount > 0 || searchQ) && (
              <button
                onClick={() => {
                  setSearchQ('');
                  setColFilters({ email: '', name: '', phone: '', status: '' });
                }}
                className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer shrink-0"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={26} className="text-[var(--brand-primary)] animate-spin" />
            <span className="text-xs font-medium">Loading customer directory...</span>
          </div>
        ) : sortedCustomers.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <Users size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Customers Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              {searchQ || activeFilterCount > 0
                ? 'No customer accounts match the current filter criteria.'
                : 'No customer accounts registered yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[54rem] text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]">
                <tr>
                  <th className="px-4 py-3 font-medium w-12 text-center">#</th>
                  <th onClick={() => handleSort('email')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Email {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('name')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Name {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('phone')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Phone {sortField === 'phone' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">
                    Credit Facility
                  </th>
                  <th onClick={() => handleSort('status')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('created_at')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Joined {sortField === 'created_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap min-w-[150px]">Actions</th>
                </tr>
                {/* Column Filter row */}
                <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/60">
                  <th className="p-1.5"></th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter email..."
                      value={colFilters.email}
                      onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter name..."
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter phone..."
                      value={colFilters.phone}
                      onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5"></th>
                  <th className="p-1.5">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)] text-[var(--text-primary)]"
                    >
                      <option value="">All</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </th>
                  <th className="p-1.5"></th>
                  <th className="p-1.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sortedCustomers.map((u, idx) => (
                  <tr key={u.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] font-mono text-center">{idx + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{u.email}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{u.full_name ?? '—'}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] font-mono whitespace-nowrap">{u.phone ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span className="tabular-nums text-[var(--text-primary)]">
                            ₹{Number(u.credit_balance !== undefined ? u.credit_balance : Math.max(0, (u.credit_limit || 0) - (u.credit_used || 0))).toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] font-normal">
                            / ₹{Number(u.credit_limit || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            !u.is_credit_approved
                              ? 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                              : u.credit_expiry && new Date(u.credit_expiry).getTime() < Date.now()
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400'
                          }`}>
                            {!u.is_credit_approved
                              ? 'Unapproved'
                              : u.credit_expiry && new Date(u.credit_expiry).getTime() < Date.now()
                              ? 'Expired'
                              : 'Active'}
                          </span>
                          {u.credit_expiry && (
                            <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                              Exp: {new Date(u.credit_expiry).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        u.is_active
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'
                      }`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] font-mono whitespace-nowrap tabular-nums">
                      {new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap min-w-[150px]">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => openCreditModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                          title="Configure Credit Limit & Expiry"
                        >
                          <CreditCard size={13} className="text-[var(--brand-primary)]" />
                          <span>Credit</span>
                        </button>
                        <button
                          onClick={() => setSelectedCustomerId(u.id)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                        >
                          Customer 360
                        </button>
                        <button
                          onClick={() => handleToggleActive(u)}
                          disabled={togglingId === u.id}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 cursor-pointer ${
                            u.is_active
                              ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:bg-rose-500/15 dark:border-rose-900/40 dark:hover:bg-rose-900/20'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:bg-emerald-500/15 dark:border-emerald-900/40 dark:hover:bg-emerald-900/20'
                          }`}
                        >
                          {togglingId === u.id ? '…' : u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && sortedCustomers.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {sortedCustomers.length} of {totalCustomers} customers</span>
          </div>
        )}
      </div>

      {selectedCustomerId && (
        <Customer360Modal
          customerId={selectedCustomerId}
          onClose={() => setSelectedCustomerId(null)}
        />
      )}

      {/* ── Manage B2B Credit Facility Modal ── */}
      {creditCustomer && (
        <PortalModal
          isOpen={true}
          onClose={() => setCreditCustomer(null)}
          title={
            <div className="flex items-center gap-2">
              <CreditCard className="text-[var(--brand-primary)]" size={18} />
              <span>Customer Credit Facility</span>
            </div>
          }
          subtitle={`Account: ${creditCustomer.full_name || creditCustomer.email} (ID #${creditCustomer.id})`}
          maxWidth="max-w-md"
        >
          <div className="space-y-4 text-xs">
            {creditSaveError && (
              <div className="p-3 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                {creditSaveError}
              </div>
            )}

            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Current Credit Used:</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  ₹{Number(creditCustomer.credit_used || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Available Balance:</span>
                <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  ₹{Number(creditCustomer.credit_balance ?? Math.max(0, (creditCustomer.credit_limit || 0) - (creditCustomer.credit_used || 0))).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={isApprovedInput}
                  onChange={e => setIsApprovedInput(e.target.checked)}
                  className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                />
                <span>Approve Monthly Credit Facility</span>
              </label>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5 ml-5">
                Allows this customer to book shipments on account without upfront card/cash payment.
              </p>
            </div>

            <div>
              <label className="block font-medium text-[var(--text-secondary)] mb-1">
                Credit Limit (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={creditLimitInput}
                onChange={e => setCreditLimitInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--text-secondary)] mb-1">
                Credit Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={creditExpiryInput}
                onChange={e => setCreditExpiryInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                After this date, new bookings on credit will be blocked automatically until renewed.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <button
                type="button"
                onClick={() => setCreditCustomer(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCredit}
                disabled={savingCredit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] font-semibold text-white hover:opacity-90 disabled:opacity-60 shadow-xs cursor-pointer"
              >
                {savingCredit ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                <span>Save Facility</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

// ─── Support Helpdesk Section ──────────────────────────────────────────────────
