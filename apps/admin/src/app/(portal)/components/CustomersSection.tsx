'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  crmApi,
  getApiBaseUrl,
  isDevelopmentEnvironment,
  type CRMCustomerRow,
  type CustomerDashboardSummary,
  type CustomerDuplicateMatch,
  type CrmStaffMember,
} from '@/lib/api';
import PageIntro from './PageIntro';
import Customer360Modal from './crm/Customer360Modal';
import PortalModal from './PortalModal';
import SectionCrmAIAssistant from '@/components/sales-crm/SectionCrmAIAssistant';
import { IconChip, Tone } from './crm/CrmDashboardPanels';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Briefcase,
  Check,
  CheckCircle,
  Clock,
  CreditCard,
  Download,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';

export type AdminUser = CRMCustomerRow;

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET';

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, { ...options, headers });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== 'http://localhost:8000') {
      try {
        res = await fetch(`http://localhost:8000${path}`, { ...options, headers });
      } catch {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
      throw primaryErr;
    }
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(', ');
      } else if (err.detail && typeof err.detail === 'object') {
        detail = err.detail.msg || JSON.stringify(err.detail);
      } else {
        detail = err.message || JSON.stringify(err);
      }
    } catch {}
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export default function CustomersSection() {
  const { user } = useAuth();
  const role = (user?.role || '').toLowerCase();
  const canWrite = ['superadmin', 'admin', 'crm', 'marketing'].includes(role);
  const isAdmin = ['superadmin', 'admin'].includes(role);

  const [users, setUsers] = useState<CRMCustomerRow[]>([]);
  const [summary, setSummary] = useState<CustomerDashboardSummary | null>(null);
  const [staffList, setStaffList] = useState<CrmStaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [searchQ, setSearchQ] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [bizTypeFilter, setBizTypeFilter] = useState('');
  const [managerFilter, setManagerFilter] = useState('');
  const [statusTab, setStatusTab] = useState<
    'all' | 'active' | 'inactive' | 'archived' | 'active_quotes' | 'ongoing' | 'followup'
  >('all');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Create Customer Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    company_name: '',
    full_name: '',
    email: '',
    phone: '',
    business_type: 'exporter',
    industry: '',
    city: '',
    state: '',
    country: 'India',
    address: '',
    billing_info: '',
    business_requirements: '',
    customer_preferences: '',
    commercial_terms: '',
    account_manager_id: '',
    internal_notes: '',
  });
  const [createDupes, setCreateDupes] = useState<CustomerDuplicateMatch[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Credit Facility State
  const [creditCustomer, setCreditCustomer] = useState<CRMCustomerRow | null>(null);
  const [creditLimitInput, setCreditLimitInput] = useState<string>('50000');
  const [creditExpiryInput, setCreditExpiryInput] = useState<string>('');
  const [isApprovedInput, setIsApprovedInput] = useState<boolean>(true);
  const [savingCredit, setSavingCredit] = useState<boolean>(false);
  const [creditSaveError, setCreditSaveError] = useState<string>('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      crmApi.listCustomers({ limit: 500 }),
      crmApi.getCustomersSummary?.().catch(() => null),
      crmApi.listStaff?.().catch(() => []),
    ])
      .then(([rows, sum, staff]) => {
        setUsers((rows || []) as CRMCustomerRow[]);
        if (sum) setSummary(sum);
        setStaffList(staff || []);
      })
      .catch(() =>
        apiFetch<CRMCustomerRow[]>('/api/admin/users?role=customer&limit=500').then((all) =>
          setUsers(all.filter((u) => u.role === 'customer')),
        ),
      )
      .catch((e) => setError(e.message || 'Failed to load customers'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!showCreateModal) return;
    const { email, phone, company_name } = createForm;
    if (!email.trim() && !phone.trim() && !company_name.trim()) {
      setCreateDupes([]);
      return;
    }
    const timer = setTimeout(() => {
      crmApi
        .checkCustomerDuplicates?.({
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          company_name: company_name.trim() || undefined,
        })
        .then((res) => setCreateDupes(res?.matches || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [showCreateModal, createForm]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const handleStatusChange = async (u: CRMCustomerRow, nextStatus: 'active' | 'inactive' | 'archived') => {
    setTogglingId(u.id);
    setError('');
    try {
      await crmApi.updateCustomerStatus(u.id, nextStatus);
      setSuccessMsg(`Customer #${u.id} marked ${nextStatus}.`);
      load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update customer status');
    } finally {
      setTogglingId(null);
    }
  };

  const openCreditModal = (u: CRMCustomerRow) => {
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
      const res = await apiFetch<CRMCustomerRow>(`/api/admin/users/${creditCustomer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          credit_limit: parseFloat(creditLimitInput) || 0,
          credit_expiry: creditExpiryInput ? new Date(creditExpiryInput).toISOString() : null,
          is_credit_approved: isApprovedInput,
        }),
      });
      setUsers((prev) => prev.map((u) => (u.id === res.id ? { ...u, ...res } : u)));
      setCreditCustomer(null);
    } catch (err: any) {
      setCreditSaveError(err.message || 'Failed to update credit account');
    } finally {
      setSavingCredit(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      const created = await crmApi.createCustomer({
        company_name: createForm.company_name.trim() || undefined,
        full_name: createForm.full_name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || undefined,
        business_type: createForm.business_type || undefined,
        industry: createForm.industry.trim() || undefined,
        city: createForm.city.trim() || undefined,
        state: createForm.state.trim() || undefined,
        country: createForm.country.trim() || 'India',
        address: createForm.address.trim() || undefined,
        billing_info: createForm.billing_info.trim() || undefined,
        business_requirements: createForm.business_requirements.trim() || undefined,
        customer_preferences: createForm.customer_preferences.trim() || undefined,
        commercial_terms: createForm.commercial_terms.trim() || undefined,
        account_manager_id: createForm.account_manager_id ? Number(createForm.account_manager_id) : undefined,
        internal_notes: createForm.internal_notes.trim() || undefined,
      });
      setShowCreateModal(false);
      setCreateForm({
        company_name: '', full_name: '', email: '', phone: '', business_type: 'exporter',
        industry: '', city: '', state: '', country: 'India', address: '', billing_info: '',
        business_requirements: '', customer_preferences: '', commercial_terms: '',
        account_manager_id: '', internal_notes: '',
      });
      setSuccessMsg(`Created Customer #${created.id} (${created.company_name || created.full_name}).`);
      load();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create customer');
    } finally {
      setCreating(false);
    }
  };

  const handleExportCsv = () => {
    const url = crmApi.getCustomersExportUrl({
      query: searchQ.trim() || undefined,
      status: statusTab === 'active' || statusTab === 'inactive' || statusTab === 'archived' ? statusTab : undefined,
      city: cityFilter.trim() || undefined,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Fallback KPI calculation if summary API wasn't loaded
  const totalCustomers = summary?.total_customers ?? users.length;
  const activeCustomers = summary?.active_customers ?? users.filter((u) => u.is_active && u.customer_status !== 'archived').length;
  const inactiveCustomers = summary?.inactive_customers ?? users.filter((u) => !u.is_active && u.customer_status !== 'archived').length;
  const archivedCustomers = summary?.archived_customers ?? users.filter((u) => u.customer_status === 'archived').length;
  const newCustomers = summary?.recently_added ?? users.filter((u) => u.created_at && Date.now() - new Date(u.created_at).getTime() < 30 * 86400000).length;
  const activeQuotesCustomers = summary?.with_active_quotations ?? users.filter((u) => (u.active_quotes_count ?? 0) > 0).length;
  const ongoingCustomers = summary?.with_ongoing_business ?? users.filter((u) => Boolean(u.ongoing_business)).length;
  const followupCustomers = summary?.requiring_followup ?? users.filter((u) => Boolean(u.requires_followup)).length;

  const customerKpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Total Customers', value: totalCustomers, icon: Users, tone: 'indigo' },
    { label: 'Active Accounts', value: activeCustomers, icon: CheckCircle, tone: 'brand' },
    { label: 'Inactive / Archived', value: inactiveCustomers + archivedCustomers, icon: UserX, tone: 'red' },
    { label: 'Added (30d)', value: newCustomers, icon: Clock, tone: 'sky' },
    { label: 'Active Quotations', value: activeQuotesCustomers, icon: FileText, tone: 'amber' },
    { label: 'Ongoing Business', value: ongoingCustomers, icon: Briefcase, tone: 'brand' },
    { label: 'Needs Follow-up', value: followupCustomers, icon: AlertCircle, tone: 'red' },
  ];

  const CUSTOMER_TABS: { id: typeof statusTab; label: string; count: number }[] = [
    { id: 'all', label: 'All Customers', count: totalCustomers },
    { id: 'active', label: 'Active', count: activeCustomers },
    { id: 'inactive', label: 'Inactive', count: inactiveCustomers },
    { id: 'archived', label: 'Archived', count: archivedCustomers },
    { id: 'active_quotes', label: 'Active Quotes', count: activeQuotesCustomers },
    { id: 'ongoing', label: 'Ongoing Business', count: ongoingCustomers },
    { id: 'followup', label: 'Needs Follow-up', count: followupCustomers },
  ];

  const filtered = users.filter((u) => {
    if (statusTab === 'active' && (!u.is_active || u.customer_status === 'archived')) return false;
    if (statusTab === 'inactive' && (u.is_active || u.customer_status === 'archived')) return false;
    if (statusTab === 'archived' && u.customer_status !== 'archived') return false;
    if (statusTab === 'active_quotes' && (u.active_quotes_count ?? 0) === 0) return false;
    if (statusTab === 'ongoing' && !u.ongoing_business) return false;
    if (statusTab === 'followup' && !u.requires_followup) return false;
    if (cityFilter && !(u.city || '').toLowerCase().includes(cityFilter.trim().toLowerCase())) return false;
    if (bizTypeFilter && (u.business_type || '').toLowerCase() !== bizTypeFilter.toLowerCase()) return false;
    if (managerFilter && String(u.account_manager_id || '') !== managerFilter) return false;
    if (searchQ) {
      const hay = [u.id, u.company_name, u.full_name, u.email, u.phone, u.industry, u.city, u.address]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchQ.trim().toLowerCase())) return false;
    }
    return true;
  });

  const sortedCustomers = [...filtered].sort((a, b) => {
    switch (sortField) {
      case 'company': {
        const va = (a.company_name || a.full_name || '').toLowerCase();
        const vb = (b.company_name || b.full_name || '').toLowerCase();
        return sortOrder === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      case 'value':
        return sortOrder === 'asc'
          ? (a.total_business_value || 0) - (b.total_business_value || 0)
          : (b.total_business_value || 0) - (a.total_business_value || 0);
      case 'created_at':
      default: {
        const da = new Date(a.created_at || 0).getTime();
        const db = new Date(b.created_at || 0).getTime();
        return sortOrder === 'asc' ? da - db : db - da;
      }
    }
  });

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={Users}
        title="Customers Directory"
        description="Manage B2B & retail customer accounts, commercial profiles, activity timelines, quotations, and retention."
        stat={`${sortedCustomers.length} customers`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setShowCreateModal(true);
                  }}
                  className="btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add Customer</span>
                </button>
                <button type="button" onClick={handleExportCsv} className="btn-outline">
                  <Download size={14} />
                  <span>Export CSV</span>
                </button>
              </>
            )}
            <button type="button" onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <SectionCrmAIAssistant
        section="customers"
        contextId={selectedCustomerId}
        onActionCompleted={load}
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
          <CheckCircle size={15} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* ── Customer Dashboard KPI Ribbon ── */}
      <div className="@container" data-testid="customers-kpi-strip">
        <ul className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {customerKpis.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-3.5 py-3.5 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 text-2xl font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                    {loading ? '—' : c.value}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col gap-3">
          <nav className="-mb-px flex gap-5 overflow-x-auto" aria-label="Customer Tabs">
            {CUSTOMER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`whitespace-nowrap border-b-2 py-2.5 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                  statusTab === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-[var(--bg-surface-hover)] text-[var(--text-muted)]">
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search company, name, email, phone..."
                className="w-60 pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg text-[var(--text-primary)]"
              />
            </div>
            <input
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="Filter city..."
              className="w-36 px-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg text-[var(--text-primary)]"
            />
            <select
              value={bizTypeFilter}
              onChange={(e) => setBizTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg text-[var(--text-primary)]"
            >
              <option value="">All Business Types</option>
              <option value="exporter">Exporter</option>
              <option value="importer">Importer</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="ecommerce">E-Commerce</option>
              <option value="individual">Individual</option>
            </select>
            <select
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg text-[var(--text-primary)]"
            >
              <option value="">All Account Managers</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name}</option>
              ))}
            </select>
            {(searchQ || cityFilter || bizTypeFilter || managerFilter || statusTab !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQ('');
                  setCityFilter('');
                  setBizTypeFilter('');
                  setManagerFilter('');
                  setStatusTab('all');
                }}
                className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer"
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
              No customer accounts match the current filter criteria.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[76rem] text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[var(--border-soft)] text-[11px] uppercase text-[var(--text-subtle)] bg-[var(--bg-surface)]">
                <tr>
                  <th className="px-3 py-3 font-semibold">ID</th>
                  <th onClick={() => handleSort('company')} className="px-3 py-3 font-semibold cursor-pointer">Company / Contact</th>
                  <th className="px-3 py-3 font-semibold">Email &amp; Phone</th>
                  <th className="px-3 py-3 font-semibold">Type &amp; Industry</th>
                  <th className="px-3 py-3 font-semibold">Address</th>
                  <th className="px-3 py-3 font-semibold">Services Used</th>
                  <th className="px-3 py-3 font-semibold">Account Manager</th>
                  <th className="px-3 py-3 font-semibold">Credit</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th onClick={() => handleSort('created_at')} className="px-3 py-3 font-semibold cursor-pointer">Since</th>
                  <th onClick={() => handleSort('value')} className="px-3 py-3 font-semibold text-right cursor-pointer">Business Value</th>
                  <th className="px-3 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sortedCustomers.map((u) => {
                  const st = u.customer_status || (u.is_active ? 'active' : 'inactive');
                  return (
                    <tr key={u.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-3 py-3 font-mono text-[var(--text-muted)]">#{u.id}</td>
                      <td className="px-3 py-3 max-w-[12rem]">
                        <div className="font-bold text-[var(--text-primary)] truncate">{u.company_name || u.full_name || '—'}</div>
                        {u.company_name && u.full_name && <div className="text-[11px] text-[var(--text-muted)] truncate">{u.full_name}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{u.email}</div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)]">{u.phone || '—'}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div>{u.business_type || 'Standard'}</div>
                        {u.industry && <div className="text-[11px] text-[var(--text-muted)]">{u.industry}</div>}
                      </td>
                      <td className="px-3 py-3 max-w-[11rem]">
                        <div className="truncate">{[u.city, u.state, u.country].filter(Boolean).join(', ') || '—'}</div>
                        {u.address && <div className="text-[11px] text-[var(--text-muted)] truncate">{u.address}</div>}
                      </td>
                      <td className="px-3 py-3">
                        {u.services_used && u.services_used.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {u.services_used.slice(0, 2).map((srv: string) => (
                              <span key={srv} className="px-1.5 py-0.5 rounded bg-[var(--bg-hover)] text-[10px] font-semibold">{srv}</span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                          <UserCheck size={12} className="text-[var(--text-muted)]" />
                          <span>{u.account_manager_name || 'Unassigned'}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                        <div className="font-semibold">₹{Number(u.credit_balance ?? Math.max(0, (u.credit_limit || 0) - (u.credit_used || 0))).toLocaleString('en-IN')}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">/ ₹{Number(u.credit_limit || 0).toLocaleString('en-IN')}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          st === 'active'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : st === 'archived'
                            ? 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/40 dark:text-zinc-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                        }`}>
                          {st}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono whitespace-nowrap tabular-nums text-[var(--text-muted)]">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-[var(--text-primary)]">
                        ₹{Number(u.total_business_value || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(u.id)}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                          >
                            Customer 360
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openCreditModal(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                                title="Configure Credit Limit & Expiry"
                              >
                                <CreditCard size={12} className="text-[var(--brand-primary)]" />
                                <span>Credit</span>
                              </button>
                              <button
                                type="button"
                                disabled={togglingId === u.id}
                                onClick={() => void handleStatusChange(u, st === 'active' ? 'inactive' : 'active')}
                                className="px-2 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)] cursor-pointer disabled:opacity-50"
                              >
                                {togglingId === u.id ? '…' : st === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                              {st !== 'archived' && (
                                <button
                                  type="button"
                                  disabled={togglingId === u.id}
                                  onClick={() => void handleStatusChange(u, 'archived')}
                                  className="p-1.5 rounded-lg border border-[var(--border-soft)] text-[var(--text-muted)] hover:text-rose-600 cursor-pointer"
                                  title="Archive customer"
                                >
                                  <Archive size={12} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCustomerId && (
        <Customer360Modal
          customerId={selectedCustomerId}
          onClose={() => setSelectedCustomerId(null)}
          onCustomerUpdated={load}
        />
      )}

      {/* ── Create Customer Modal (with Live Duplicate Check) ── */}
      {showCreateModal && (
        <PortalModal
          isOpen={true}
          onClose={() => setShowCreateModal(false)}
          title="Add New Customer"
          subtitle="Create a B2B or retail customer record with commercial terms and duplicate detection"
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
            {createError && (
              <div className="p-3 rounded-lg border border-rose-300 bg-rose-50 text-rose-800">{createError}</div>
            )}
            {createDupes.length > 0 && (
              <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Potential Duplicate Customer Detected
                </div>
                {createDupes.map((d) => (
                  <div key={d.id}>
                    #{d.id} {d.company_name || d.full_name} ({d.email}) — matched on {d.matched_on.join(', ')}
                  </div>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Company Name</label>
                <input value={createForm.company_name} onChange={(e) => setCreateForm({ ...createForm, company_name: e.target.value })} placeholder="e.g. ABC Exports Pvt Ltd" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Contact Person *</label>
                <input required value={createForm.full_name} onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })} placeholder="e.g. Vikram Mehta" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email *</label>
                <input required type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="contact@company.com" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phone</label>
                <input value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="+91 98XXXXXXXX" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Business Type</label>
                <select value={createForm.business_type} onChange={(e) => setCreateForm({ ...createForm, business_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="exporter">Exporter</option>
                  <option value="importer">Importer</option>
                  <option value="manufacturer">Manufacturer</option>
                  <option value="ecommerce">E-Commerce</option>
                  <option value="individual">Individual</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Industry</label>
                <input value={createForm.industry} onChange={(e) => setCreateForm({ ...createForm, industry: e.target.value })} placeholder="e.g. Textiles, Pharma" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">City</label>
                <input value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} placeholder="Mumbai" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Manager</label>
                <select value={createForm.account_manager_id} onChange={(e) => setCreateForm({ ...createForm, account_manager_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="">Unassigned</option>
                  {staffList.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Address</label>
                <input value={createForm.address} onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })} placeholder="Street, MIDC / Industrial Area" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Billing / GST Info</label>
                <input value={createForm.billing_info} onChange={(e) => setCreateForm({ ...createForm, billing_info: e.target.value })} placeholder="GSTIN / Billing Entity" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Commercial Terms</label>
                <input value={createForm.commercial_terms} onChange={(e) => setCreateForm({ ...createForm, commercial_terms: e.target.value })} placeholder="Net 15 Days · Custom Fuel Cap" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Business Requirements &amp; Preferences</label>
                <input value={createForm.business_requirements} onChange={(e) => setCreateForm({ ...createForm, business_requirements: e.target.value })} placeholder="Air/Sea lanes, monthly volume, pickup preferences" className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={creating} className="px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer disabled:opacity-50">
                {creating ? 'Creating...' : 'Create Customer'}
              </button>
            </div>
          </form>
        </PortalModal>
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
                  onChange={(e) => setIsApprovedInput(e.target.checked)}
                  className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                />
                <span>Approve Monthly Credit Facility</span>
              </label>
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
                onChange={(e) => setCreditLimitInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--text-secondary)] mb-1">
                Credit Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={creditExpiryInput}
                onChange={(e) => setCreditExpiryInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <button
                type="button"
                onClick={() => setCreditCustomer(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] font-semibold text-[var(--text-secondary)] cursor-pointer"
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
