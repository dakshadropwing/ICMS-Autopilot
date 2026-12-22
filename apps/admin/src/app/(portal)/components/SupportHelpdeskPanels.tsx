'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  FileUp,
  History,
  Lock,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import {
  getApiBaseUrl,
  helpdeskAdminApi,
  type HelpdeskAgentResponse,
  type HelpdeskAnalyticsData,
  type HelpdeskOverviewMetrics,
  type HelpdeskSlaPolicy,
  type HelpdeskSlaScanResult,
  type HelpdeskTicketDetail,
  type HelpdeskTicketItem,
  type StaffRecord,
} from '@uniex/api-client';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20' },
  open: { label: 'Open', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20' },
  assigned: { label: 'Assigned', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20' },
  in_progress: { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/20' },
  waiting_customer: { label: 'Pending Customer', cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/20' },
  waiting_internal: { label: 'Pending Internal', cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  waiting_vendor: { label: 'Pending Vendor', cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  escalated: { label: 'Escalated', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20' },
  resolved: { label: 'Resolved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20' },
  closed: { label: 'Closed', cls: 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700' },
};

const PRIORITY_BADGES: Record<string, string> = {
  critical: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  high: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  normal: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
  low: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20',
};

export function HelpdeskStatusBadge({ status }: { status: string }) {
  const cfg = STATUS_BADGES[(status || 'open').toLowerCase()] || {
    label: status,
    cls: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function HelpdeskPriorityBadge({ priority }: { priority: string }) {
  const key = (priority || 'normal').toLowerCase();
  const cls = PRIORITY_BADGES[key] || PRIORITY_BADGES.normal;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap ${cls}`}>
      {key}
    </span>
  );
}

export function HelpdeskSlaBadge({ risk, deadline }: { risk: string; deadline?: string | null }) {
  const cls =
    risk === 'breached'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25'
      : risk === 'at_risk'
        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
        : risk === 'met'
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
          : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20';
  const label =
    risk === 'breached'
      ? 'SLA Breached'
      : risk === 'at_risk'
        ? 'SLA At Risk'
        : risk === 'met'
          ? 'SLA Met'
          : 'On SLA';
  return (
    <div className="flex flex-col gap-0.5">
      <span className={`inline-flex w-fit items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cls}`}>
        <Timer size={10} />
        {label}
      </span>
      {deadline && (
        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
          Due {new Date(deadline).toLocaleDateString()}
        </span>
      )}
    </div>
  );
}

export function HelpdeskOverviewRibbon({
  metrics,
  loading,
  activeFilter,
  onSelectFilter,
}: {
  metrics: HelpdeskOverviewMetrics | null;
  loading: boolean;
  activeFilter: string;
  onSelectFilter: (filterKey: string) => void;
}) {
  const cards: Array<{ key: string; label: string; value: string | number; icon: any; tone: Tone }> = [
    { key: 'all', label: 'Total Tickets', value: metrics?.total_tickets ?? 0, icon: MessageSquare, tone: 'indigo' },
    { key: 'new', label: 'New', value: metrics?.new_tickets ?? 0, icon: Sparkles, tone: 'sky' },
    { key: 'open', label: 'Open', value: metrics?.open_tickets ?? 0, icon: Clock, tone: 'amber' },
    { key: 'in_progress', label: 'In Progress', value: metrics?.in_progress_tickets ?? 0, icon: RefreshCw, tone: 'indigo' },
    { key: 'waiting_customer', label: 'Pending Customer', value: metrics?.pending_customer_responses ?? 0, icon: UserCheck, tone: 'violet' },
    { key: 'awaiting_staff', label: 'Awaiting Staff', value: metrics?.awaiting_staff_responses ?? 0, icon: AlertCircle, tone: 'amber' },
    { key: 'resolved', label: 'Resolved', value: metrics?.resolved_tickets ?? 0, icon: CheckCircle2, tone: 'brand' },
    { key: 'closed', label: 'Closed', value: metrics?.closed_tickets ?? 0, icon: Lock, tone: 'sky' },
    { key: 'escalated', label: 'Escalated', value: metrics?.escalated_tickets ?? 0, icon: ShieldAlert, tone: 'rose' },
    { key: 'overdue', label: 'Overdue SLA', value: metrics?.overdue_tickets ?? 0, icon: AlertTriangle, tone: 'rose' },
    {
      key: 'avg_res',
      label: 'Avg Resolution',
      value: metrics?.avg_resolution_hours != null ? `${metrics.avg_resolution_hours}h` : '—',
      icon: Timer,
      tone: 'brand',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 xl:grid-cols-11 gap-2.5">
      {cards.map((c) => {
        const Icon = c.icon;
        const interactive = c.key !== 'avg_res';
        const isActive = interactive && activeFilter === c.key;
        return (
          <button
            key={c.key}
            type="button"
            disabled={!interactive}
            onClick={() => interactive && onSelectFilter(c.key)}
            className={`text-left rounded-xl border px-3 py-2.5 transition-colors flex flex-col justify-between ${
              isActive
                ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/5 ring-1 ring-[var(--brand-primary)]/30'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] hover:bg-[var(--bg-surface)]'
            } ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] truncate">
                {c.label}
              </span>
              <IconChip icon={Icon} tone={c.tone} />
            </div>
            <div className="mt-1.5 text-lg font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
              {loading && !metrics ? '...' : c.value}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function HelpdeskCreateTicketModal({
  isOpen,
  onClose,
  staffOptions,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  staffOptions: StaffRecord[];
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    customer_id: '',
    guest_name: '',
    guest_email: '',
    guest_phone: '',
    subject: '',
    message: '',
    category: 'shipment',
    subcategory: '',
    priority: 'normal' as 'low' | 'normal' | 'high' | 'critical',
    shipment_id: '',
    invoice_id: '',
    payment_id: '',
    preferred_contact_method: 'email' as 'email' | 'phone' | 'in_app' | 'whatsapp',
    assigned_department: '',
    assigned_to_id: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await helpdeskAdminApi.createTicket({
        customer_id: form.customer_id ? Number(form.customer_id) : undefined,
        guest_name: form.guest_name.trim() || undefined,
        guest_email: form.guest_email.trim() || undefined,
        guest_phone: form.guest_phone.trim() || undefined,
        subject: form.subject.trim(),
        message: form.message.trim(),
        category: form.category,
        subcategory: form.subcategory.trim() || undefined,
        priority: form.priority,
        shipment_id: form.shipment_id ? Number(form.shipment_id) : undefined,
        invoice_id: form.invoice_id ? Number(form.invoice_id) : undefined,
        payment_id: form.payment_id ? Number(form.payment_id) : undefined,
        preferred_contact_method: form.preferred_contact_method,
        assigned_department: form.assigned_department.trim() || undefined,
        assigned_to_id: form.assigned_to_id ? Number(form.assigned_to_id) : undefined,
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PortalModal
      isOpen={isOpen}
      onClose={onClose}
      title="Open Support Helpdesk Ticket"
      subtitle="Create a tracked ticket with linked customer, order/invoice refs, SLA target, and team routing"
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Customer ID (optional)</label>
            <input
              type="number"
              value={form.customer_id}
              onChange={(e) => setForm((f) => ({ ...f, customer_id: e.target.value }))}
              placeholder="Existing tenant user ID"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Contact Name *</label>
            <input
              type="text"
              required={!form.customer_id}
              value={form.guest_name}
              onChange={(e) => setForm((f) => ({ ...f, guest_name: e.target.value }))}
              placeholder="e.g. Rohan Mehta"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Contact Email</label>
            <input
              type="email"
              value={form.guest_email}
              onChange={(e) => setForm((f) => ({ ...f, guest_email: e.target.value }))}
              placeholder="customer@company.com"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Contact Phone</label>
            <input
              type="text"
              value={form.guest_phone}
              onChange={(e) => setForm((f) => ({ ...f, guest_phone: e.target.value }))}
              placeholder="+91-98..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Preferred Channel</label>
            <select
              value={form.preferred_contact_method}
              onChange={(e) => setForm((f) => ({ ...f, preferred_contact_method: e.target.value as any }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            >
              <option value="email">Email</option>
              <option value="phone">Phone</option>
              <option value="in_app">In-App Portal</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-semibold text-[var(--text-secondary)] mb-1">Ticket Subject *</label>
          <input
            type="text"
            required
            value={form.subject}
            onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            placeholder="Concise summary of the customer or operational issue..."
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            >
              <option value="shipment">Shipment Issues</option>
              <option value="pickup">Pickup Problems</option>
              <option value="delivery">Delivery Issues</option>
              <option value="payment">Payment Disputes</option>
              <option value="invoice">Invoice Queries</option>
              <option value="refund">Refund Requests</option>
              <option value="kyc">KYC Issues</option>
              <option value="account">Account Access</option>
              <option value="technical">Technical Problems</option>
              <option value="general">General Enquiries</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Subcategory</label>
            <input
              type="text"
              value={form.subcategory}
              onChange={(e) => setForm((f) => ({ ...f, subcategory: e.target.value }))}
              placeholder="e.g. Customs Hold"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Priority</label>
            <select
              value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as any }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Shipment ID</label>
            <input
              type="number"
              value={form.shipment_id}
              onChange={(e) => setForm((f) => ({ ...f, shipment_id: e.target.value }))}
              placeholder="Optional Shipment ID"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Invoice ID</label>
            <input
              type="number"
              value={form.invoice_id}
              onChange={(e) => setForm((f) => ({ ...f, invoice_id: e.target.value }))}
              placeholder="Optional Invoice ID"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Payment ID</label>
            <input
              type="number"
              value={form.payment_id}
              onChange={(e) => setForm((f) => ({ ...f, payment_id: e.target.value }))}
              placeholder="Optional Payment ID"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Department</label>
            <input
              type="text"
              value={form.assigned_department}
              onChange={(e) => setForm((f) => ({ ...f, assigned_department: e.target.value }))}
              placeholder="Auto-routed if left blank"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Assign Staff Employee</label>
            <select
              value={form.assigned_to_id}
              onChange={(e) => setForm((f) => ({ ...f, assigned_to_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
            >
              <option value="">Unassigned Queue</option>
              {staffOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name || s.email} ({s.employee_code} · {s.role})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block font-semibold text-[var(--text-secondary)] mb-1">Issue Description *</label>
          <textarea
            required
            rows={3}
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            placeholder="Full details of complaint, shipment discrepancy, or billing query..."
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none resize-none"
          />
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 font-semibold flex items-center gap-2">
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-[var(--border-default)] text-[var(--text-primary)] font-semibold hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Creating...' : 'Create Ticket'}
          </button>
        </div>
      </form>
    </PortalModal>
  );
}

export function HelpdeskTicketDetailDrawer({
  ticketId,
  staffOptions,
  onClose,
  onUpdated,
}: {
  ticketId: number | null;
  staffOptions: StaffRecord[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [detail, setDetail] = useState<HelpdeskTicketDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [replyMode, setReplyMode] = useState<'public' | 'internal'>('public');
  const [replyMessage, setReplyMessage] = useState('');
  const [replyStatus, setReplyStatus] = useState<string>('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  const [assignAgentId, setAssignAgentId] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [showEscalateBox, setShowEscalateBox] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);

  const loadDetail = useCallback(() => {
    if (!ticketId) return;
    setLoading(true);
    setError('');
    helpdeskAdminApi
      .getTicketDetail(ticketId)
      .then((res) => {
        setDetail(res);
        setAssignAgentId(res.ticket.assigned_to_id ? String(res.ticket.assigned_to_id) : '');
      })
      .catch((err) => setError(err?.message || 'Failed to load ticket detail'))
      .finally(() => setLoading(false));
  }, [ticketId]);

  useEffect(() => {
    setDetail(null);
    setNotice('');
    setShowEscalateBox(false);
    setReplyMessage('');
    setAttachmentFile(null);
    if (ticketId) loadDetail();
  }, [ticketId, loadDetail]);

  if (!ticketId) return null;

  const ticket = detail?.ticket;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || (!replyMessage.trim() && !attachmentFile)) return;
    setSendingReply(true);
    setError('');
    setNotice('');
    try {
      let updated: HelpdeskTicketDetail;
      if (attachmentFile) {
        updated = await helpdeskAdminApi.uploadAttachment(ticket.id, {
          file: attachmentFile,
          message: replyMessage.trim() || `Attached ${attachmentFile.name}`,
          is_internal_note: replyMode === 'internal',
        });
      } else {
        updated = await helpdeskAdminApi.addReplyOrNote(ticket.id, {
          message: replyMessage.trim(),
          is_internal_note: replyMode === 'internal',
          set_status: (replyStatus || undefined) as any,
        });
      }
      setDetail(updated);
      setReplyMessage('');
      setAttachmentFile(null);
      setNotice(replyMode === 'internal' ? 'Internal staff note saved (hidden from customer).' : 'Customer reply sent.');
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to save message');
    } finally {
      setSendingReply(false);
    }
  };

  const handleAssign = async () => {
    if (!ticket || !assignAgentId) return;
    setError('');
    setNotice('');
    try {
      const updated = await helpdeskAdminApi.assignTicket(ticket.id, {
        agent_id: Number(assignAgentId),
        reason: 'Assigned via Support Helpdesk console',
      });
      setDetail(updated);
      setNotice('Ticket assignee updated.');
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign ticket');
    }
  };

  const handlePriorityChange = async (prio: string) => {
    if (!ticket) return;
    try {
      const updated = await helpdeskAdminApi.updateTicket(ticket.id, { priority: prio as any });
      setDetail(updated);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to update priority');
    }
  };

  const handleTransition = async (newStatus: string) => {
    if (!ticket) return;
    setError('');
    setNotice('');
    try {
      const updated = await helpdeskAdminApi.transitionStatus(ticket.id, { status: newStatus });
      setDetail(updated);
      setNotice(`Ticket status moved to ${newStatus}.`);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to transition ticket');
    }
  };

  const handleEscalate = async () => {
    if (!ticket || escalateReason.trim().length < 3) {
      setError('Provide at least 3 characters describing the escalation reason.');
      return;
    }
    setError('');
    setNotice('');
    try {
      const updated = await helpdeskAdminApi.escalateTicket(ticket.id, {
        reason: escalateReason.trim(),
      });
      setDetail(updated);
      setEscalateReason('');
      setShowEscalateBox(false);
      setNotice('Ticket escalated to supervisor queue.');
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Failed to escalate ticket');
    }
  };

  const handleDraftWithAi = async () => {
    if (!ticket) return;
    setDraftingAi(true);
    setError('');
    try {
      const res = await helpdeskAdminApi.agentMessage({
        message: `Draft a fact-checked reply for ${ticket.ticket_number}`,
        ticket_id: ticket.id,
      });
      const draft = (res.data?.draft_reply as string) || res.reply;
      setReplyMode('public');
      setReplyMessage(draft);
      setNotice('AI draft inserted — review before sending.');
    } catch (err: any) {
      setError(err?.message || 'AI draft failed');
    } finally {
      setDraftingAi(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-soft)] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-soft)] flex items-start justify-between gap-3 bg-[var(--bg-surface)]/40">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-[var(--brand-primary)]">
                {ticket?.ticket_number || `#${ticketId}`}
              </span>
              {ticket && <HelpdeskStatusBadge status={ticket.status} />}
              {ticket && <HelpdeskPriorityBadge priority={ticket.priority} />}
              {ticket?.is_escalated && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                  Escalation L{ticket.escalation_level}
                </span>
              )}
            </div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] mt-1">
              {ticket?.subject || 'Loading ticket...'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket detail drawer"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 font-semibold flex items-center gap-2">
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-2">
              <CheckCircle2 size={14} />
              <span>{notice}</span>
            </div>
          )}

          {loading && !ticket ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
            </div>
          ) : ticket ? (
            <>
              {/* Customer & SLA Context */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/40">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">Customer</div>
                  <div className="font-semibold text-[var(--text-primary)]">{ticket.customer_name}</div>
                  <div className="text-[var(--text-muted)]">
                    {ticket.customer_email || 'No email'} · {ticket.customer_phone || 'No phone'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Channel: <span className="font-semibold uppercase">{ticket.preferred_contact_method || 'email'}</span>
                    {ticket.shipment_id ? ` · Shipment #${ticket.shipment_id}` : ''}
                    {ticket.invoice_id ? ` · Invoice #${ticket.invoice_id}` : ''}
                    {ticket.payment_id ? ` · Payment #${ticket.payment_id}` : ''}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">SLA & Custody</div>
                  <HelpdeskSlaBadge risk={ticket.sla_risk} deadline={ticket.sla_deadline} />
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Department: <span className="font-semibold">{ticket.assigned_department}</span>
                    {ticket.reopened_count > 0 ? ` · Reopened ${ticket.reopened_count}x` : ''}
                  </div>
                  {ticket.escalation_reason && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      Escalation Note: {ticket.escalation_reason}
                    </div>
                  )}
                </div>
              </div>

              {/* Controls: Assignee, Priority, Lifecycle, Escalate */}
              <div className="p-3.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/20 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-1">
                      Assigned Support Agent
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={assignAgentId}
                        onChange={(e) => setAssignAgentId(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
                      >
                        <option value="">Unassigned</option>
                        {staffOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.full_name || s.email} ({s.employee_code})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAssign}
                        disabled={!assignAgentId}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        Assign
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-1">
                      Priority
                    </label>
                    <select
                      value={ticket.priority}
                      onChange={(e) => handlePriorityChange(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-1">
                      Lifecycle Status
                    </label>
                    <select
                      value={ticket.status}
                      onChange={(e) => handleTransition(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
                    >
                      <option value="new">New</option>
                      <option value="open">Open</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="waiting_customer">Waiting Customer</option>
                      <option value="waiting_internal">Waiting Internal</option>
                      <option value="waiting_vendor">Waiting Vendor</option>
                      <option value="escalated">Escalated</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEscalateBox((s) => !s)}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-500/20 cursor-pointer flex items-center gap-1"
                    >
                      <ShieldAlert size={12} />
                      Escalate Ticket
                    </button>
                    {ticket.status === 'closed' || ticket.status === 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => handleTransition('open')}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold cursor-pointer"
                      >
                        Reopen Ticket
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleTransition('resolved')}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleDraftWithAi}
                    disabled={draftingAi}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] font-semibold hover:bg-[var(--brand-primary)]/20 cursor-pointer flex items-center gap-1"
                  >
                    <Bot size={12} />
                    {draftingAi ? 'Drafting...' : 'AI Draft Reply'}
                  </button>
                </div>

                {showEscalateBox && (
                  <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/5 space-y-2">
                    <input
                      type="text"
                      value={escalateReason}
                      onChange={(e) => setEscalateReason(e.target.value)}
                      placeholder="Mandatory escalation reason (e.g. SLA breach risk on customs hold)..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowEscalateBox(false)}
                        className="px-2.5 py-1 rounded border border-[var(--border-default)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleEscalate}
                        className="px-3 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                      >
                        Confirm Escalation
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Conversation Thread */}
              <div className="space-y-2.5">
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <MessageSquare size={13} />
                  Conversation Thread & Internal Notes
                </div>

                <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mb-1">
                    <span className="font-semibold text-[var(--text-primary)]">{ticket.customer_name} (Initial Issue)</span>
                    <span>{ticket.created_at ? new Date(ticket.created_at).toLocaleString() : ''}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] whitespace-pre-wrap">{ticket.message}</p>
                </div>

                {detail?.replies.map((r) => (
                  <div
                    key={r.id}
                    className={`p-3 rounded-xl border ${
                      r.is_internal_note
                        ? 'border-amber-500/30 bg-amber-500/5'
                        : r.is_staff_reply
                          ? 'border-[var(--brand-primary)]/25 bg-[var(--brand-primary)]/5'
                          : 'border-[var(--border-soft)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <span>{r.author_name}</span>
                        {r.is_internal_note ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <Lock size={9} />
                            Internal Note
                          </span>
                        ) : r.is_staff_reply ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] text-[10px] font-bold">
                            Staff Reply
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-500/15 text-[var(--text-secondary)] text-[10px] font-bold">
                            Customer
                          </span>
                        )}
                      </div>
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {r.created_at ? new Date(r.created_at).toLocaleString() : ''}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)] whitespace-pre-wrap">{r.message}</p>
                    {r.attachment_url && (
                      <a
                        href={
                          r.attachment_url.startsWith('http')
                            ? r.attachment_url
                            : `${getApiBaseUrl()}${r.attachment_url}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline"
                      >
                        <Paperclip size={11} />
                        <span>{r.attachment_name || 'Attachment'}</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {/* Composer */}
              <form onSubmit={handleSend} className="p-3.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex rounded-lg border border-[var(--border-default)] p-0.5 bg-[var(--bg-surface)]">
                    <button
                      type="button"
                      onClick={() => setReplyMode('public')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        replyMode === 'public'
                          ? 'bg-[var(--brand-primary)] text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Public Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyMode('internal')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer flex items-center gap-1 ${
                        replyMode === 'internal'
                          ? 'bg-amber-600 text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Lock size={10} />
                      Internal Note
                    </button>
                  </div>

                  {replyMode === 'public' && (
                    <select
                      value={replyStatus}
                      onChange={(e) => setReplyStatus(e.target.value)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] font-semibold outline-none"
                    >
                      <option value="">Keep Current Status</option>
                      <option value="waiting_customer">Move to Pending Customer</option>
                      <option value="in_progress">Move to In Progress</option>
                      <option value="resolved">Resolve Ticket</option>
                    </select>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder={
                    replyMode === 'internal'
                      ? 'Add internal investigation note (strictly hidden from customer portal)...'
                      : 'Write factual customer response...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none resize-none"
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]">
                    <FileUp size={13} />
                    <span>{attachmentFile ? attachmentFile.name : 'Attach Evidence'}</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={sendingReply || (!replyMessage.trim() && !attachmentFile)}
                    className={`px-3.5 py-1.5 rounded-lg text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      replyMode === 'internal' ? 'bg-amber-600' : 'bg-[var(--brand-primary)]'
                    }`}
                  >
                    <Send size={12} />
                    <span>{sendingReply ? 'Saving...' : replyMode === 'internal' ? 'Save Internal Note' : 'Send Reply'}</span>
                  </button>
                </div>
              </form>

              {/* Audit Timeline */}
              <div className="space-y-2">
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <History size={13} />
                  Activity & Audit Timeline
                </div>
                {detail?.audit_history.length ? (
                  <div className="space-y-1.5">
                    {detail.audit_history.map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]/30 text-[11px]">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">{a.action}</span>
                          {a.actor_email && <span className="text-[var(--text-muted)]"> by {a.actor_email}</span>}
                          {a.reason && <span className="text-[var(--text-secondary)]"> — {a.reason}</span>}
                        </div>
                        <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                          {a.created_at ? new Date(a.created_at).toLocaleString() : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[var(--text-muted)] italic">No audit records yet.</div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function HelpdeskAnalyticsAndSlaPanel({
  onTicketsChanged,
}: {
  onTicketsChanged: () => void;
}) {
  const [analytics, setAnalytics] = useState<HelpdeskAnalyticsData | null>(null);
  const [policies, setPolicies] = useState<HelpdeskSlaPolicy[]>([]);
  const [scanResult, setScanResult] = useState<HelpdeskSlaScanResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [policyForm, setPolicyForm] = useState({
    category: 'shipment',
    priority: 'high' as 'low' | 'normal' | 'high' | 'critical',
    first_response_hours: '2',
    resolution_hours: '12',
    default_department: 'Operations',
  });

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([helpdeskAdminApi.getAnalytics(), helpdeskAdminApi.listSlaPolicies()])
      .then(([an, pol]) => {
        setAnalytics(an);
        setPolicies(pol);
      })
      .catch((e) => setError(e?.message || 'Failed to load helpdesk analytics'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunScan = async () => {
    setError('');
    try {
      const res = await helpdeskAdminApi.runSlaScan();
      setScanResult(res);
      onTicketsChanged();
    } catch (e: any) {
      setError(e?.message || 'SLA scan failed');
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setError('');
    try {
      await helpdeskAdminApi.upsertSlaPolicy({
        category: policyForm.category,
        priority: policyForm.priority,
        first_response_hours: Number(policyForm.first_response_hours),
        resolution_hours: Number(policyForm.resolution_hours),
        default_department: policyForm.default_department,
        is_active: true,
      });
      load();
    } catch (e: any) {
      setError(e?.message || 'Failed to save SLA policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 font-semibold">
          {error}
        </div>
      )}

      {/* Top Performance KPIs + Automation Trigger */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-subtle)]">Avg First Response</div>
          <div className="mt-1.5 text-xl font-bold text-[var(--text-primary)] tabular-nums">
            {analytics?.avg_first_response_hours != null ? `${analytics.avg_first_response_hours}h` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-subtle)]">Avg Resolution Time</div>
          <div className="mt-1.5 text-xl font-bold text-[var(--text-primary)] tabular-nums">
            {analytics?.avg_resolution_hours != null ? `${analytics.avg_resolution_hours}h` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-subtle)]">SLA Compliance Rate</div>
          <div className="mt-1.5 text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {analytics ? `${analytics.sla_compliance_pct}%` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-subtle)]">Reopened Rate</div>
          <div className="mt-1.5 text-xl font-bold text-[var(--text-primary)] tabular-nums">
            {analytics ? `${analytics.reopened_pct}%` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] flex flex-col justify-between">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-subtle)]">SLA Alert Automation</div>
          <button
            type="button"
            onClick={handleRunScan}
            className="mt-2 px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer hover:opacity-90"
          >
            Run SLA Alert Scan
          </button>
        </div>
      </div>

      {scanResult && (
        <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold">
          SLA Scan Complete: {scanResult.scanned_open} open checked · {scanResult.breached} breached · {scanResult.at_risk} at risk · {scanResult.alerts_sent} staff alerts sent.
        </div>
      )}

      {/* Category & Priority Breakdowns */}
      {loading && !analytics ? (
        <div className="p-8 text-center text-[var(--text-muted)]">Loading analytics...</div>
      ) : analytics ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] space-y-2.5">
            <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <BarChart3 size={14} /> Tickets by Category
            </div>
            {Object.entries(analytics.by_category).map(([cat, count]) => (
              <div key={cat} className="flex items-center justify-between">
                <span className="capitalize text-[var(--text-secondary)]">{cat}</span>
                <span className="font-bold tabular-nums text-[var(--text-primary)]">{count}</span>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] space-y-2.5">
            <div className="font-bold text-[var(--text-primary)]">Tickets by Priority</div>
            {Object.entries(analytics.by_priority).map(([prio, count]) => (
              <div key={prio} className="flex items-center justify-between">
                <HelpdeskPriorityBadge priority={prio} />
                <span className="font-bold tabular-nums text-[var(--text-primary)]">{count}</span>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] space-y-2.5">
            <div className="font-bold text-[var(--text-primary)]">Employee Workload</div>
            {analytics.employee_workload.length ? (
              analytics.employee_workload.map((row) => (
                <div key={row.employee_name} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--text-secondary)]">{row.employee_name}</span>
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                    {row.open} open / {row.resolved} resolved
                  </span>
                </div>
              ))
            ) : (
              <div className="text-[var(--text-muted)]">No assigned employee tickets yet.</div>
            )}
          </div>
        </div>
      ) : null}

      {/* Configurable SLA Policies */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-4">
        <div>
          <h4 className="font-bold text-sm text-[var(--text-primary)]">Configurable SLA Policies</h4>
          <p className="text-[var(--text-muted)]">Override response/resolution SLA windows and default department routing per category & priority.</p>
        </div>

        <form onSubmit={handleSavePolicy} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Category</label>
            <select
              value={policyForm.category}
              onChange={(e) => setPolicyForm((p) => ({ ...p, category: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
            >
              <option value="shipment">shipment</option>
              <option value="pickup">pickup</option>
              <option value="delivery">delivery</option>
              <option value="payment">payment</option>
              <option value="invoice">invoice</option>
              <option value="refund">refund</option>
              <option value="kyc">kyc</option>
              <option value="technical">technical</option>
              <option value="general">general</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Priority</label>
            <select
              value={policyForm.priority}
              onChange={(e) => setPolicyForm((p) => ({ ...p, priority: e.target.value as any }))}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
            >
              <option value="low">low</option>
              <option value="normal">normal</option>
              <option value="high">high</option>
              <option value="critical">critical</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">First Resp (h)</label>
            <input
              type="number"
              step="0.5"
              required
              value={policyForm.first_response_hours}
              onChange={(e) => setPolicyForm((p) => ({ ...p, first_response_hours: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Resolution (h)</label>
            <input
              type="number"
              step="0.5"
              required
              value={policyForm.resolution_hours}
              onChange={(e) => setPolicyForm((p) => ({ ...p, resolution_hours: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--text-secondary)] mb-1">Default Team</label>
            <input
              type="text"
              required
              value={policyForm.default_department}
              onChange={(e) => setPolicyForm((p) => ({ ...p, default_department: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
            />
          </div>
          <button
            type="submit"
            disabled={savingPolicy}
            className="px-3 py-2 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer"
          >
            {savingPolicy ? 'Saving...' : 'Save Policy'}
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-soft)] text-[11px] uppercase text-[var(--text-subtle)]">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">First Response</th>
                <th className="py-2 pr-3">Resolution SLA</th>
                <th className="py-2 pr-3">Department</th>
                <th className="py-2">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {policies.map((pol) => (
                <tr key={pol.id}>
                  <td className="py-2 pr-3 capitalize font-semibold">{pol.category}</td>
                  <td className="py-2 pr-3"><HelpdeskPriorityBadge priority={pol.priority} /></td>
                  <td className="py-2 pr-3 tabular-nums">{pol.first_response_hours}h</td>
                  <td className="py-2 pr-3 tabular-nums">{pol.resolution_hours}h</td>
                  <td className="py-2 pr-3">{pol.default_department}</td>
                  <td className="py-2">{pol.is_active ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SupportHelpdeskAgentPanel({
  selectedTicketId,
  onSelectTicket,
  onActionExecuted,
}: {
  selectedTicketId: number | null;
  onSelectTicket: (id: number) => void;
  onActionExecuted: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; response?: HelpdeskAgentResponse }>
  >([]);

  const runPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setPrompt('');
    try {
      const res = await helpdeskAdminApi.agentMessage({
        message: clean,
        ticket_id: selectedTicketId ?? undefined,
        session_id: sessionId,
      });
      setSessionId(res.session_id);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply, response: res }]);
    } catch (err: any) {
      setError(err?.message || 'Support Helpdesk Agent error');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (token: string) => {
    setConfirming(true);
    setError('');
    try {
      const res = await helpdeskAdminApi.agentConfirm(token);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `${res.message} (${res.operation})`,
        },
      ]);
      onActionExecuted();
    } catch (err: any) {
      setError(err?.message || 'Failed to execute confirmed action');
    } finally {
      setConfirming(false);
    }
  };

  const quickQueries = [
    'Show me all high-priority unresolved tickets.',
    'Find tickets about delayed shipments.',
    'Which tickets are close to breaching SLA?',
    'List tickets that may require escalation.',
    ...(selectedTicketId ? [`Summarise ticket`, `Draft a factual response`, `Escalate ticket`] : []),
  ];

  return (
    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4 text-xs">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] flex items-center justify-center">
            <Bot size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Support Helpdesk Management Agent</h3>
            <p className="text-[var(--text-muted)]">
              Retrieve tickets, triage priority & workload assignment, summarise conversations, draft fact-checked replies, and escalate with confirmation gates.
            </p>
          </div>
        </div>
        {selectedTicketId && (
          <span className="px-2.5 py-1 rounded-full bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] font-semibold">
            Focused Ticket #{selectedTicketId}
          </span>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickQueries.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => runPrompt(q)}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--brand-primary)]/40 font-medium cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Conversation Log */}
      <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-[var(--border-default)] text-[var(--text-muted)]">
            Ask the Support Helpdesk Agent to search tickets, inspect SLA risk, draft a verified response, or prepare an assignment/escalation preview.
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border ${
                m.role === 'user'
                  ? 'border-[var(--brand-primary)]/25 bg-[var(--brand-primary)]/5 ml-8'
                  : 'border-[var(--border-soft)] bg-[var(--bg-surface)]/50 mr-4'
              }`}
            >
              <div className="font-bold text-[10px] uppercase tracking-wider text-[var(--text-subtle)] mb-1">
                {m.role === 'user' ? 'Support Staff' : `Agent (${m.response?.intent || 'result'})`}
              </div>
              <p className="text-[var(--text-primary)] whitespace-pre-wrap">{m.text}</p>

              {/* Matched Ticket Cards */}
              {Array.isArray(m.response?.data?.items) && (m.response?.data?.items as HelpdeskTicketItem[]).length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(m.response?.data?.items as HelpdeskTicketItem[]).slice(0, 6).map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => onSelectTicket(tk.id)}
                      className="text-left p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] hover:border-[var(--brand-primary)] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-bold text-[var(--brand-primary)]">{tk.ticket_number}</span>
                        <HelpdeskPriorityBadge priority={tk.priority} />
                      </div>
                      <div className="font-semibold text-[var(--text-primary)] truncate mt-1">{tk.subject}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {tk.customer_name} · {tk.sla_risk}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Confirmation Card */}
              {m.response?.requires_confirmation && m.response.confirmation_token && (
                <div className="mt-3 p-3 rounded-lg border border-amber-500/35 bg-amber-500/10 space-y-2">
                  <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <ShieldCheck size={14} />
                    Confirmation Required Before Execution
                  </div>
                  <pre className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-card)] p-2 rounded border border-[var(--border-soft)] overflow-x-auto">
                    {JSON.stringify(m.response.preview, null, 2)}
                  </pre>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleConfirm(m.response!.confirmation_token!)}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {confirming ? 'Executing...' : 'Confirm & Execute Action'}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 font-semibold">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runPrompt(prompt);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask Helpdesk Agent (e.g. 'Which tickets are close to breaching SLA?' or 'Draft reply for TKT-...')..."
          className="flex-1 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          <Send size={13} />
          <span>{loading ? 'Thinking...' : 'Ask Agent'}</span>
        </button>
      </form>
    </div>
  );
}
