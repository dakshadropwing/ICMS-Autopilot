'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supportApi, type SupportTicket } from '@/lib/api';
import {
  LifeBuoy, MessageSquare, RefreshCw, Search, Clock, CheckCircle2,
  AlertCircle, ChevronRight, User as UserIcon, Send, Loader2,
  Mail, Phone, Tag, ShieldAlert, Sparkles, Filter, X, PlusCircle
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import { IconChip, Tone } from '../components/crm/CrmDashboardPanels';

const STATUS_CONFIG: Record<string, { label: string; pill: string }> = {
  open: {
    label: 'Open',
    pill: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40',
  },
  in_progress: {
    label: 'In Progress',
    pill: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800/40',
  },
  resolved: {
    label: 'Resolved',
    pill: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40',
  },
  closed: {
    label: 'Closed',
    pill: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700',
  },
};

const PRIORITY_CONFIG: Record<string, { label: string; pill: string }> = {
  urgent: {
    label: 'Urgent',
    pill: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/40 font-black',
  },
  critical: {
    label: 'Critical',
    pill: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/40 font-black',
  },
  high: {
    label: 'High',
    pill: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40 font-bold',
  },
  normal: {
    label: 'Normal',
    pill: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800/40',
  },
  low: {
    label: 'Low',
    pill: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700',
  },
};

const CANNED_REPLIES = [
  'We are investigating this with the regional delivery hub and will update you shortly.',
  'Could you please share your booking AWB number and any packaging images?',
  'Your issue has been resolved. Please confirm once you receive the delivery.',
  'Your refund/credit request has been submitted to accounting for clearance.',
];

export default function SupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQ, setSearchQ] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create Ticket Modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ subject: '', message: '', category: 'general', priority: 'normal' });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Active Ticket Response Modal
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [staffReply, setStaffReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [ticketActionError, setTicketActionError] = useState('');

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await supportApi.adminAll();
      setTickets(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load support tickets');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      await supportApi.createTicket(createForm);
      await fetchTickets();
      setShowCreate(false);
    } catch (e: unknown) {
      setCreateError(e instanceof Error ? e.message : 'Failed to create ticket');
    } finally {
      setCreating(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !staffReply.trim()) return;
    setSendingReply(true);
    setTicketActionError('');
    try {
      await supportApi.reply(activeTicket.id, staffReply.trim());
      setStaffReply('');
      const updated = await supportApi.getTicket(activeTicket.id);
      setActiveTicket(updated);
      fetchTickets();
    } catch (e: unknown) {
      setTicketActionError(e instanceof Error ? e.message : 'Failed to submit response');
    } finally {
      setSendingReply(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!activeTicket) return;
    setUpdatingStatus(true);
    setTicketActionError('');
    try {
      const updated = await supportApi.adminUpdateStatus(activeTicket.id, newStatus);
      setActiveTicket(updated);
      fetchTickets();
    } catch (e: unknown) {
      setTicketActionError(e instanceof Error ? e.message : 'Failed to update ticket status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      // Tab status filter
      if (activeTab !== 'all' && t.status !== activeTab) return false;
      // Priority filter
      if (priorityFilter !== 'all' && (t.priority || 'normal').toLowerCase() !== priorityFilter.toLowerCase()) return false;
      // Category filter
      if (categoryFilter !== 'all' && (t.category || '').toLowerCase() !== categoryFilter.toLowerCase()) return false;
      // Search
      if (searchQ.trim()) {
        const q = searchQ.trim().toLowerCase();
        const numMatch = (t.ticket_number || '').toLowerCase().includes(q);
        const nameMatch = (t.user_name || '').toLowerCase().includes(q);
        const emailMatch = (t.user_email || '').toLowerCase().includes(q);
        const phoneMatch = (t.user_phone || '').toLowerCase().includes(q);
        const subjMatch = (t.subject || '').toLowerCase().includes(q);
        if (!numMatch && !nameMatch && !emailMatch && !phoneMatch && !subjMatch) return false;
      }
      return true;
    });
  }, [tickets, activeTab, priorityFilter, categoryFilter, searchQ]);

  // KPI Calculations
  const totalCount = tickets.length;
  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length;

  const kpis: { label: string; value: number; sub: string; icon: any; tone: Tone; tab: string }[] = [
    {
      label: 'Total Inquiries',
      value: totalCount,
      sub: 'All Registered Tickets',
      icon: MessageSquare,
      tone: 'indigo',
      tab: 'all',
    },
    {
      label: 'Open Queue',
      value: openCount,
      sub: 'Awaiting First Response',
      icon: Clock,
      tone: 'amber',
      tab: 'open',
    },
    {
      label: 'Under Investigation',
      value: inProgressCount,
      sub: 'Active Operations Work',
      icon: RefreshCw,
      tone: 'sky',
      tab: 'in_progress',
    },
    {
      label: 'Resolved & Closed',
      value: resolvedCount,
      sub: 'Completed Successfully',
      icon: CheckCircle2,
      tone: 'brand',
      tab: 'resolved',
    },
  ];

  const TABS = [
    { id: 'all', label: 'All Tickets', count: totalCount },
    { id: 'open', label: 'Open', count: openCount },
    { id: 'in_progress', label: 'In Progress', count: inProgressCount },
    { id: 'resolved', label: 'Resolved', count: tickets.filter((t) => t.status === 'resolved').length },
    { id: 'closed', label: 'Closed', count: tickets.filter((t) => t.status === 'closed').length },
  ];

  return (
    <div className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 animate-in fade-in duration-200">
      {/* ── Page Header ── */}
      <PageIntro
        icon={LifeBuoy}
        title="Support Helpdesk & Inquiries"
        description="Review customer complaints, shipment exception claims, pickup issues, and dispatch responses."
        stat={`${openCount} Open Tickets`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
              onClick={() => { setShowCreate(true); setCreateError(''); setCreateForm({ subject: '', message: '', category: 'general', priority: 'normal' }); }}
            >
              <PlusCircle size={13} />
              <span>Open Ticket</span>
            </Button>
            <Button
              variant="outline"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)] cursor-pointer"
              onClick={fetchTickets}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-[var(--brand-primary)]' : ''} />
              <span>Refresh</span>
            </Button>
          </div>
        }
      />

      {/* Error Alert */}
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

      {/* ── Contiguous 4-KPI Strip ── */}
      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            const isSelected = activeTab === kpi.tab;
            return (
              <li key={kpi.label} className="bg-[var(--bg-card)]">
                <button
                  type="button"
                  onClick={() => setActiveTab(kpi.tab)}
                  className={`flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors ${
                    isSelected ? 'bg-[var(--bg-surface)]' : 'hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {kpi.label}
                    </span>
                    <IconChip icon={Icon} tone={kpi.tone} />
                  </span>
                  <span className="mt-2 text-xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                    {kpi.value}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">
                    {kpi.sub}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container overflow-hidden">
        
        {/* Navigation Underline Tabs */}
        <div className="px-4 pt-2 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/20">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Ticket Status Categories">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap border-b-2 py-3.5 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                      : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                      : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Filters & Search Row */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[var(--bg-surface)]/30">
          <div className="relative flex-1 max-w-md">
            <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search by ticket #, customer, phone or subject..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs font-semibold outline-none"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs font-semibold outline-none"
            >
              <option value="all">All Categories</option>
              <option value="delivery">Delivery Issues</option>
              <option value="pickup">Pickup Delays</option>
              <option value="billing">Billing / Payments</option>
              <option value="kyc">KYC Documentation</option>
              <option value="general">General Support</option>
            </select>
          </div>
        </div>

        {/* Tickets Data Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-56">
              <RefreshCw size={24} className="text-[var(--brand-primary)] animate-spin" />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-56 text-center px-4 text-[var(--text-muted)]">
              <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center mb-2">
                <LifeBuoy size={20} className="text-[var(--text-muted)]" />
              </div>
              <p className="text-xs font-bold text-[var(--text-primary)]">No support tickets found</p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">No tickets match the selected status or search filter.</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]/40">
                <tr>
                  <th className="px-4 py-3 font-medium">Ticket #</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Subject & Message</th>
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Responses</th>
                  <th className="px-4 py-3 font-medium">Last Updated</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {filteredTickets.map((t) => {
                  const sc = STATUS_CONFIG[t.status] || STATUS_CONFIG.open;
                  const pc = PRIORITY_CONFIG[(t.priority || 'normal').toLowerCase()] || PRIORITY_CONFIG.normal;

                  return (
                    <tr key={t.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-[var(--brand-primary)]">
                        {t.ticket_number}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{t.user_name || 'Guest User'}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{t.user_email || t.user_phone || '—'}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-bold text-[var(--text-primary)] truncate">{t.subject}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{t.message}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] uppercase border ${pc.pill}`}>
                          {pc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${sc.pill}`}>
                          {sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-[var(--text-secondary)]">
                        {t.replies?.length || 0}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)] tabular-nums">
                        {new Date(t.updated_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setActiveTicket(t);
                            setTicketActionError('');
                          }}
                          className="btn-compact h-8 px-3 text-xs font-semibold cursor-pointer"
                        >
                          Respond
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

      </div>

      {/* ── Create Ticket Modal ── */}
      {showCreate && (
        <PortalModal
          isOpen={true}
          onClose={() => setShowCreate(false)}
          title="Open Support Ticket"
          subtitle="Create a new ticket on behalf of a customer"
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                Subject *
              </label>
              <input
                required
                type="text"
                value={createForm.subject}
                onChange={(e) => setCreateForm((f) => ({ ...f, subject: e.target.value }))}
                placeholder="Brief description of the issue..."
                className="w-full px-3.5 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-xl text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                  Category
                </label>
                <select
                  value={createForm.category}
                  onChange={(e) => setCreateForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-xl text-xs font-semibold outline-none"
                >
                  <option value="general">General</option>
                  <option value="shipping">Shipping</option>
                  <option value="billing">Billing</option>
                  <option value="technical">Technical</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                  Priority
                </label>
                <select
                  value={createForm.priority}
                  onChange={(e) => setCreateForm((f) => ({ ...f, priority: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-xl text-xs font-semibold outline-none"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                Message *
              </label>
              <textarea
                required
                rows={4}
                value={createForm.message}
                onChange={(e) => setCreateForm((f) => ({ ...f, message: e.target.value }))}
                placeholder="Describe the customer's issue in detail..."
                className="w-full px-3.5 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-xl text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 resize-none"
              />
            </div>

            {createError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs rounded-xl flex items-center gap-2 font-semibold">
                <AlertCircle size={14} />
                <span>{createError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[var(--border-soft)]">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreate(false)}
                disabled={creating}
                className="btn-compact h-9 px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={creating}
                className="btn-compact h-9 px-4 text-xs font-bold gap-1.5 cursor-pointer"
              >
                {creating ? <Loader2 size={14} className="animate-spin" /> : <PlusCircle size={14} />}
                <span>{creating ? 'Creating…' : 'Create Ticket'}</span>
              </Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* ── Ticket Detail & Response Modal ── */}
      {activeTicket && (
        <PortalModal
          isOpen={true}
          onClose={() => setActiveTicket(null)}
          title={`Support Ticket: ${activeTicket.ticket_number}`}
          subtitle={`Submitted by ${activeTicket.user_name || 'Customer'}`}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-5">
            {/* Ticket Info Header Strip */}
            <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">{activeTicket.subject}</h4>
                <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                  {activeTicket.user_email && (
                    <a href={`mailto:${activeTicket.user_email}`} className="flex items-center gap-1 hover:underline text-[var(--brand-primary)]">
                      <Mail size={12} /> {activeTicket.user_email}
                    </a>
                  )}
                  {activeTicket.user_phone && (
                    <a href={`tel:${activeTicket.user_phone}`} className="flex items-center gap-1 hover:underline text-[var(--brand-primary)]">
                      <Phone size={12} /> {activeTicket.user_phone}
                    </a>
                  )}
                  <span>·</span>
                  <span className="tabular-nums">{new Date(activeTicket.created_at).toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Status Switcher */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--text-secondary)]">Status:</span>
                <select
                  disabled={updatingStatus}
                  value={activeTicket.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="px-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs font-semibold outline-none cursor-pointer"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            {/* Customer Original Query */}
            <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Customer Message & Inquiry:
              </div>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                {activeTicket.message}
              </p>
            </div>

            {/* Conversation Responses Timeline */}
            <div className="space-y-3">
              <div className="text-xs font-bold text-[var(--text-primary)] flex items-center justify-between border-b border-[var(--border-soft)] pb-2">
                <span>Response History ({activeTicket.replies?.length || 0})</span>
              </div>

              {(!activeTicket.replies || activeTicket.replies.length === 0) ? (
                <p className="text-xs text-[var(--text-muted)] italic py-2">No responses have been submitted yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {activeTicket.replies.map((r) => (
                    <div
                      key={r.id}
                      className={`p-3 rounded-xl text-xs leading-relaxed ${
                        r.is_staff_reply
                          ? 'bg-[var(--brand-primary)]/10 text-[var(--text-primary)] border border-[var(--brand-primary)]/20 ml-6'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-soft)] mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold mb-1">
                        <span className={r.is_staff_reply ? 'text-[var(--brand-primary)]' : 'text-[var(--text-primary)]'}>
                          {r.is_staff_reply ? 'UniEx Operations Desk' : (activeTicket.user_name || 'Customer')}
                        </span>
                        <span className="text-[10px] font-normal text-[var(--text-muted)] tabular-nums">
                          {new Date(r.created_at).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{r.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {ticketActionError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs rounded-xl flex items-center gap-2 font-semibold">
                <AlertCircle size={14} />
                <span>{ticketActionError}</span>
              </div>
            )}

            {/* Staff Reply Composer */}
            <form onSubmit={handleSendReply} className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
              {/* Quick Canned Replies */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
                <span className="text-[var(--text-muted)] font-semibold flex items-center gap-1 shrink-0">
                  <Sparkles size={11} /> Quick:
                </span>
                {CANNED_REPLIES.map((cr, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setStaffReply(cr)}
                    className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-secondary)] whitespace-nowrap transition-colors cursor-pointer text-[10px]"
                  >
                    {cr.slice(0, 30)}…
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                  Write Official Support Response *
                </label>
                <textarea
                  required
                  rows={3}
                  value={staffReply}
                  onChange={(e) => setStaffReply(e.target.value)}
                  placeholder="Enter your response to the customer regarding their ticket..."
                  className="w-full px-3.5 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-xl text-xs outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTicket(null)}
                  className="btn-compact h-9 px-4 text-xs font-semibold cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={sendingReply || !staffReply.trim()}
                  className="btn-compact h-9 px-4 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  {sendingReply ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{sendingReply ? 'Sending Response…' : 'Submit Response'}</span>
                </Button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

    </div>
  );
}