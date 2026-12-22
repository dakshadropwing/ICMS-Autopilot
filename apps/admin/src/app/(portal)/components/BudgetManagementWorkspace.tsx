'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi } from '@/lib/api';
import {
  PiggyBank,
  Plus,
  Bell,
  Check,
  X,
  RefreshCw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ArrowRightLeft,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PortalModal from './PortalModal';

export default function BudgetManagementWorkspace() {
  const [budgets, setBudgets] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    budget_name: '',
    category: 'incentives',
    department: 'Field Ops',
    fiscal_period: new Date().toISOString().slice(0, 7),
    currency: 'INR',
    allocated_amount: '50000',
    warning_threshold_pct: '80',
  });

  const [showChangeModal, setShowChangeModal] = useState(false);
  const [changeForm, setChangeForm] = useState({
    budget_id: '',
    request_type: 'increase' as 'increase' | 'transfer',
    amount: '10000',
    reason: '',
    target_budget_id: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, r, a] = await Promise.all([
        walletApi.listBudgets(),
        walletApi.listBudgetRequests(),
        walletApi.listBudgetAlerts(false),
      ]);
      setBudgets(b || []);
      setRequests(r || []);
      setAlerts(a || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load budgets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const totalAllocated = budgets.reduce((s, b) => s + (b.allocated_amount || 0), 0);
  const totalUtilised = budgets.reduce((s, b) => s + (b.utilised_amount || 0), 0);
  const totalRemaining = totalAllocated - totalUtilised;
  const overallPct = totalAllocated > 0 ? Math.round((totalUtilised / totalAllocated) * 10000) / 100 : 0;

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      await walletApi.upsertBudget({
        budget_name: createForm.budget_name || undefined,
        category: createForm.category,
        department: createForm.department || undefined,
        fiscal_period: createForm.fiscal_period,
        currency: createForm.currency,
        allocated_amount: Number(createForm.allocated_amount) || 0,
        warning_threshold_pct: Number(createForm.warning_threshold_pct) || 80,
      });
      setShowCreateModal(false);
      setMsg('Budget saved cleanly.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not save budget.');
    }
  };

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      await walletApi.requestBudgetChange({
        budget_id: Number(changeForm.budget_id),
        request_type: changeForm.request_type,
        amount: Number(changeForm.amount) || 0,
        reason: changeForm.reason,
        target_budget_id: changeForm.request_type === 'transfer' && changeForm.target_budget_id ? Number(changeForm.target_budget_id) : undefined,
      });
      setShowChangeModal(false);
      setMsg('Budget change request submitted for Finance approval.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not submit budget change request.');
    }
  };

  const handleDecideRequest = async (reqId: number, action: 'approve' | 'reject') => {
    setError(null);
    try {
      await walletApi.decideBudgetRequest(reqId, action);
      setMsg(`Budget request ${action}d.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || `Could not ${action} request.`);
    }
  };

  const handleScanControls = async () => {
    setScanning(true);
    setError(null);
    try {
      const res = await walletApi.scanBudgetControls();
      setMsg(`Budget controls scan complete: ${res.alerts_created} new alert(s).`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Control scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleResolveAlert = async (alertId: number) => {
    try {
      await walletApi.resolveBudgetAlert(alertId);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve alert.');
    }
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} /><span>{msg}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} /><span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[var(--text-muted)] font-semibold">Total Allocated</div>
          <div className="text-xl font-black text-[var(--text-primary)] mt-1">₹{totalAllocated.toLocaleString('en-IN')}</div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[var(--text-muted)] font-semibold">Total Utilised</div>
          <div className="text-xl font-black text-indigo-700 dark:text-indigo-300 mt-1">₹{totalUtilised.toLocaleString('en-IN')} ({overallPct}%)</div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[var(--text-muted)] font-semibold">Remaining Budget</div>
          <div className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1">₹{totalRemaining.toLocaleString('en-IN')}</div>
        </div>
        <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <div className="text-[var(--text-muted)] font-semibold">Pending Approvals & Alerts</div>
          <div className="text-xl font-black text-amber-700 dark:text-amber-300 mt-1">
            {requests.filter((r) => r.status === 'pending').length} req · {alerts.length} alerts
          </div>
        </div>
      </div>

      {/* Budgets Table & Actions */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <PiggyBank size={16} className="text-emerald-600" />
              <span>Operational & Department Budgets ({budgets.length})</span>
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="btn-compact" disabled={scanning} onClick={handleScanControls}>
              {scanning ? <Loader2 size={13} className="animate-spin mr-1" /> : <RefreshCw size={13} className="mr-1" />}
              Scan Controls
            </Button>
            <Button
              type="button"
              variant="outline"
              className="btn-compact"
              onClick={() => {
                setChangeForm((prev) => ({ ...prev, budget_id: budgets[0]?.id ? String(budgets[0].id) : '' }));
                setShowChangeModal(true);
              }}
              disabled={budgets.length === 0}
            >
              <ArrowRightLeft size={13} className="mr-1" />
              Request Increase / Transfer
            </Button>
            <Button type="button" variant="primary" className="btn-compact" onClick={() => setShowCreateModal(true)}>
              <Plus size={13} className="mr-1" />
              Create / Allocate Budget
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
              <tr>
                <th className="p-2.5">ID</th>
                <th className="p-2.5">Budget Name / Dept</th>
                <th className="p-2.5">Category</th>
                <th className="p-2.5">Period</th>
                <th className="p-2.5 text-right">Allocated</th>
                <th className="p-2.5 text-right">Utilised</th>
                <th className="p-2.5 text-right">Remaining</th>
                <th className="p-2.5 text-right">Util %</th>
                <th className="p-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="p-5 text-center text-[var(--text-muted)]">Loading budgets...</td></tr>
              ) : budgets.length === 0 ? (
                <tr><td colSpan={9} className="p-5 text-center text-[var(--text-muted)]">No budgets configured yet.</td></tr>
              ) : (
                budgets.map((b) => (
                  <tr key={b.id} className="border-t border-[var(--border-soft)] hover:bg-[var(--bg-surface)]">
                    <td className="p-2.5 font-mono font-bold">B-{b.id}</td>
                    <td className="p-2.5">
                      <div className="font-semibold text-[var(--text-primary)]">{b.budget_name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{b.department || b.employee_name || b.vendor_code || 'Tenant-wide'}</div>
                    </td>
                    <td className="p-2.5 capitalize">{(b.category || '').replace(/_/g, ' ')}</td>
                    <td className="p-2.5 font-mono">{b.fiscal_period}</td>
                    <td className="p-2.5 text-right font-semibold">{b.currency} {b.allocated_amount.toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right">{b.currency} {b.utilised_amount.toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300">{b.currency} {b.remaining_amount.toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono">{b.utilisation_pct}%</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Change Requests & Controls Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Budget Increase & Transfer Requests ({requests.length})
          </h4>
          {requests.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">No budget change requests.</div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {requests.map((r) => (
                <div key={r.id} className="p-3 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">#{r.id} {r.request_type.toUpperCase()} · ₹{r.amount.toLocaleString('en-IN')}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{r.reason} · Status: <strong>{r.status}</strong></div>
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex gap-1">
                      <button type="button" onClick={() => handleDecideRequest(r.id, 'approve')} className="p-1.5 rounded bg-emerald-100 text-emerald-700 hover:bg-emerald-200 cursor-pointer" title="Approve">
                        <Check size={13} />
                      </button>
                      <button type="button" onClick={() => handleDecideRequest(r.id, 'reject')} className="p-1.5 rounded bg-rose-100 text-rose-700 hover:bg-rose-200 cursor-pointer" title="Reject">
                        <X size={13} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Bell size={13} className="text-amber-600" />
            <span>Budget Controls & Alerts ({alerts.length})</span>
          </h4>
          {alerts.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">No active budget control alerts.</div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {alerts.map((a) => (
                <div key={a.id} className="p-3 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{a.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{a.message}</div>
                  </div>
                  <button type="button" onClick={() => handleResolveAlert(a.id)} className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px] cursor-pointer">
                    Resolve
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <PortalModal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} title="Create / Allocate Budget" maxWidth="max-w-lg">
          <form onSubmit={handleSaveBudget} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold">
                <span>Budget Name</span>
                <input value={createForm.budget_name} onChange={(e) => setCreateForm({ ...createForm, budget_name: e.target.value })} placeholder="Field Bonuses Q4" className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Category</span>
                <select value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  {['general', 'incentives', 'carrier_payouts', 'operations', 'marketing'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Department</span>
                <input value={createForm.department} onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Fiscal Period (YYYY-MM)</span>
                <input required value={createForm.fiscal_period} onChange={(e) => setCreateForm({ ...createForm, fiscal_period: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Allocated Amount *</span>
                <input type="number" step="0.01" min="0" required value={createForm.allocated_amount} onChange={(e) => setCreateForm({ ...createForm, allocated_amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                <span>Warning Threshold (%)</span>
                <input type="number" min="1" max="100" value={createForm.warning_threshold_pct} onChange={(e) => setCreateForm({ ...createForm, warning_threshold_pct: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Allocation</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {showChangeModal && (
        <PortalModal isOpen={showChangeModal} onClose={() => setShowChangeModal(false)} title="Request Budget Increase / Transfer" maxWidth="max-w-lg">
          <form onSubmit={handleSubmitChangeRequest} className="space-y-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold">
              <span>Request Type</span>
              <select value={changeForm.request_type} onChange={(e) => setChangeForm({ ...changeForm, request_type: e.target.value as 'increase' | 'transfer' })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                <option value="increase">Budget Increase</option>
                <option value="transfer">Transfer to Another Budget</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              <span>Source Budget</span>
              <select required value={changeForm.budget_id} onChange={(e) => setChangeForm({ ...changeForm, budget_id: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                {budgets.map((b) => <option key={b.id} value={b.id}>{b.budget_name} (Avail ₹{b.remaining_amount})</option>)}
              </select>
            </label>
            {changeForm.request_type === 'transfer' && (
              <label className="flex flex-col gap-1 font-semibold">
                <span>Target Budget</span>
                <select required value={changeForm.target_budget_id} onChange={(e) => setChangeForm({ ...changeForm, target_budget_id: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  <option value="">Select destination budget...</option>
                  {budgets.filter((b) => String(b.id) !== changeForm.budget_id).map((b) => <option key={b.id} value={b.id}>{b.budget_name}</option>)}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 font-semibold">
              <span>Amount (₹) *</span>
              <input type="number" step="0.01" min="1" required value={changeForm.amount} onChange={(e) => setChangeForm({ ...changeForm, amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              <span>Justification *</span>
              <input required value={changeForm.reason} onChange={(e) => setChangeForm({ ...changeForm, reason: e.target.value })} placeholder="Reason for Finance approval..." className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <Button type="button" variant="outline" onClick={() => setShowChangeModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Submit for Approval</Button>
            </div>
          </form>
        </PortalModal>
      )}
    </div>
  );
}
