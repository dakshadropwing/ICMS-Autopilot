'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Download,
  LifeBuoy,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  helpdeskAdminApi,
  staffAdminApi,
  type HelpdeskOverviewMetrics,
  type HelpdeskTicketItem,
  type StaffRecord,
} from '@uniex/api-client';
import PageIntro from '../components/PageIntro';
import {
  HelpdeskAnalyticsAndSlaPanel,
  HelpdeskCreateTicketModal,
  HelpdeskOverviewRibbon,
  HelpdeskPriorityBadge,
  HelpdeskSlaBadge,
  HelpdeskStatusBadge,
  HelpdeskTicketDetailDrawer,
  SupportHelpdeskAgentPanel,
} from '../components/SupportHelpdeskPanels';

export default function SupportManagementPage() {
  const [sectionTab, setSectionTab] = useState<'tickets' | 'analytics' | 'agent'>('tickets');

  const [overview, setOverview] = useState<HelpdeskOverviewMetrics | null>(null);
  const [tickets, setTickets] = useState<HelpdeskTicketItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  const [staffOptions, setStaffOptions] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [slaNotice, setSlaNotice] = useState('');

  // Filters
  const [quickFilter, setQuickFilter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [sortBy, setSortBy] = useState('updated_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [showCreate, setShowCreate] = useState(false);
  const [detailTicketId, setDetailTicketId] = useState<number | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const statusParam =
        quickFilter === 'escalated' || quickFilter === 'overdue' || quickFilter === 'awaiting_staff'
          ? 'all'
          : quickFilter;

      const [ov, listRes] = await Promise.all([
        helpdeskAdminApi.getOverview(),
        helpdeskAdminApi.listTickets({
          q: searchQ.trim() || undefined,
          status: statusParam,
          priority: priorityFilter,
          category: categoryFilter,
          assigned_to_id: assigneeFilter ? Number(assigneeFilter) : undefined,
          escalated_only: quickFilter === 'escalated',
          overdue_only: quickFilter === 'overdue',
          awaiting_staff_only: quickFilter === 'awaiting_staff',
          sort_by: sortBy,
          sort_order: sortOrder,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        }),
      ]);
      setOverview(ov);
      setTickets(listRes.items || []);
      setTotal(listRes.total || 0);
    } catch (e: any) {
      setError(e?.message || 'Failed to load support helpdesk tickets.');
    } finally {
      setLoading(false);
    }
  }, [quickFilter, searchQ, priorityFilter, categoryFilter, assigneeFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    staffAdminApi
      .listStaff({ limit: 100 })
      .then((res) => setStaffOptions(res.items || []))
      .catch(() => setStaffOptions([]));
  }, []);

  const handleRunSlaScan = async () => {
    setSlaNotice('');
    try {
      const res = await helpdeskAdminApi.runSlaScan();
      setSlaNotice(
        `SLA Monitor: ${res.scanned_open} open scanned, ${res.breached} breached, ${res.at_risk} at risk, ${res.alerts_sent} alerts dispatched.`
      );
      loadDirectory();
    } catch (e: any) {
      setError(e?.message || 'Failed to run SLA monitoring check.');
    }
  };

  const handleExportCsv = () => {
    const header = ['Ticket ID', 'Subject', 'Customer', 'Category', 'Priority', 'Status', 'Department', 'Assignee', 'SLA Risk', 'Created'];
    const rows = tickets.map((t) => [
      t.ticket_number,
      `"${(t.subject || '').replaceAll('"', '""')}"`,
      `"${(t.customer_name || '').replaceAll('"', '""')}"`,
      t.category,
      t.priority,
      t.status,
      t.assigned_department || '',
      t.assigned_to_name || 'Unassigned',
      t.sla_risk,
      t.created_at || '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `support-helpdesk-tickets.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const QUEUE_PILLS = [
    { id: 'all', label: 'All Tickets' },
    { id: 'new', label: 'New' },
    { id: 'open', label: 'Open' },
    { id: 'assigned', label: 'Assigned' },
    { id: 'in_progress', label: 'In Progress' },
    { id: 'waiting_customer', label: 'Pending Customer' },
    { id: 'waiting_internal', label: 'Pending Internal' },
    { id: 'awaiting_staff', label: 'Awaiting Staff' },
    { id: 'escalated', label: 'Escalated' },
    { id: 'overdue', label: 'Overdue SLA' },
    { id: 'resolved', label: 'Resolved' },
    { id: 'closed', label: 'Closed' },
  ];

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-5 pb-16 animate-in fade-in duration-200">
      <PageIntro
        icon={LifeBuoy}
        title="Support Helpdesk & SLA Console"
        description="Manage customer tickets, internal staff notes, escalations, configurable SLA policies, analytics, and AI triage inside /support."
        stat={`${overview?.open_tickets ?? 0} Open · ${overview?.overdue_tickets ?? 0} Overdue SLA`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              onClick={handleExportCsv}
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              onClick={handleRunSlaScan}
            >
              <ShieldAlert size={13} />
              <span>SLA Alert Check</span>
            </button>
            <button
              type="button"
              className="h-9 px-3 rounded-lg bg-[var(--brand-primary)] text-white hover:opacity-90 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              onClick={() => setShowCreate(true)}
            >
              <PlusCircle size={13} />
              <span>Open Ticket</span>
            </button>
            <button
              type="button"
              className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              onClick={loadDirectory}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-[var(--brand-primary)]' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="underline text-xs cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {slaNotice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-xl flex items-center justify-between">
          <span>{slaNotice}</span>
          <button onClick={() => setSlaNotice('')} className="underline text-xs cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 11-Card Live Helpdesk Overview Ribbon */}
      <HelpdeskOverviewRibbon
        metrics={overview}
        loading={loading}
        activeFilter={quickFilter}
        onSelectFilter={(key) => {
          setQuickFilter(key);
          setSectionTab('tickets');
          setPage(0);
        }}
      />

      {/* In-Page Workspace Switcher (Strict single /support route) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-soft)] pb-2">
        <button
          type="button"
          onClick={() => setSectionTab('tickets')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
            sectionTab === 'tickets'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <LifeBuoy size={14} />
          <span>Support Tickets ({total})</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('analytics')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
            sectionTab === 'analytics'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BarChart3 size={14} />
          <span>Analytics & SLA Policies</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('agent')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
            sectionTab === 'agent'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Bot size={14} />
          <span>Support Helpdesk Agent</span>
        </button>
      </div>

      {sectionTab === 'tickets' && (
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-hidden">
          {/* Status / Queue Filter Pills */}
          <div className="px-4 py-2.5 border-b border-[var(--border-soft)] flex flex-wrap gap-1.5 bg-[var(--bg-surface)]/30">
            {QUEUE_PILLS.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setQuickFilter(pill.id);
                  setPage(0);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                  quickFilter === pill.id
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Search & Structured Filters */}
          <div className="p-4 border-b border-[var(--border-soft)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Search by ticket ID, customer, email, or subject..."
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value);
                  setPage(0);
                }}
                className="w-full pl-8 pr-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(0);
                }}
                className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] rounded-lg font-semibold outline-none"
              >
                <option value="all">All Categories</option>
                <option value="shipment">Shipment Issues</option>
                <option value="pickup">Pickup Problems</option>
                <option value="delivery">Delivery Issues</option>
                <option value="payment">Payment Disputes</option>
                <option value="invoice">Invoice Queries</option>
                <option value="refund">Refund Requests</option>
                <option value="kyc">KYC Issues</option>
                <option value="technical">Technical Problems</option>
                <option value="general">General</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(0);
                }}
                className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] rounded-lg font-semibold outline-none"
              >
                <option value="all">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>

              <select
                value={assigneeFilter}
                onChange={(e) => {
                  setAssigneeFilter(e.target.value);
                  setPage(0);
                }}
                className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] rounded-lg font-semibold outline-none"
              >
                <option value="">All Assignees</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.email} ({s.employee_code})
                  </option>
                ))}
              </select>

              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [sb, so] = e.target.value.split(':');
                  setSortBy(sb);
                  setSortOrder(so as 'asc' | 'desc');
                  setPage(0);
                }}
                className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] rounded-lg font-semibold outline-none"
              >
                <option value="updated_at:desc">Recently Updated</option>
                <option value="created_at:desc">Newest First</option>
                <option value="priority:desc">Highest Priority</option>
                <option value="sla_deadline:asc">Urgent SLA First</option>
              </select>
            </div>
          </div>

          {/* Ticket Table */}
          <div className="overflow-x-auto">
            {loading && tickets.length === 0 ? (
              <div className="flex items-center justify-center h-48">
                <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-10 text-center text-xs text-[var(--text-muted)]">
                No support tickets match the selected filters.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/40 text-[11px] uppercase tracking-wider text-[var(--text-subtle)]">
                    <th className="py-3 px-4">Ticket ID</th>
                    <th className="py-3 px-4">Subject & Category</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Assigned Team & Agent</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">SLA & Escalation</th>
                    <th className="py-3 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {tickets.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setDetailTicketId(t.id)}
                      className="hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[var(--brand-primary)] whitespace-nowrap">
                        {t.ticket_number}
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-semibold text-[var(--text-primary)] truncate">{t.subject}</div>
                        <div className="text-[11px] text-[var(--text-muted)] capitalize">
                          {t.category}{t.subcategory ? ` · ${t.subcategory}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--text-primary)]">{t.customer_name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t.customer_email || t.customer_phone || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <HelpdeskPriorityBadge priority={t.priority} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--text-primary)]">
                          {t.assigned_to_name || 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t.assigned_department || 'Customer Support'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1">
                          <HelpdeskStatusBadge status={t.status} />
                          {t.awaiting_staff_response && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Awaiting Staff Reply
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1">
                          <HelpdeskSlaBadge risk={t.sla_risk} deadline={t.sla_deadline} />
                          {t.is_escalated && (
                            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              Escalated L{t.escalation_level}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {t.updated_at ? new Date(t.updated_at).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              Page {page + 1} of {totalPages} ({total} total tickets)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-2.5 py-1 rounded border border-[var(--border-default)] disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft size={13} /> Prev
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded border border-[var(--border-default)] disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </div>
      )}

      {sectionTab === 'analytics' && (
        <HelpdeskAnalyticsAndSlaPanel onTicketsChanged={loadDirectory} />
      )}

      {sectionTab === 'agent' && (
        <SupportHelpdeskAgentPanel
          selectedTicketId={detailTicketId}
          onSelectTicket={(id) => setDetailTicketId(id)}
          onActionExecuted={loadDirectory}
        />
      )}

      <HelpdeskCreateTicketModal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        staffOptions={staffOptions}
        onCreated={loadDirectory}
      />

      <HelpdeskTicketDetailDrawer
        ticketId={detailTicketId}
        staffOptions={staffOptions}
        onClose={() => setDetailTicketId(null)}
        onUpdated={loadDirectory}
      />
    </div>
  );
}
