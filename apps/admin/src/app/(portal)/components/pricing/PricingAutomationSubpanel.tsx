'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  pricingConsoleApi,
  PricingAutomationPolicy,
  PricingAutomationAlertItem,
} from '@/lib/api';
import {
  Bell,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  History,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';

export default function PricingAutomationSubpanel() {
  const [policy, setPolicy] = useState<PricingAutomationPolicy>({
    expiry_reminder_days: 14,
    renewal_alert_days: 30,
    unusual_change_threshold_pct: 15,
    require_approval_for_new_rates: false,
    require_approval_for_rate_overwrite: true,
    auto_expire_elapsed_rates: true,
    block_duplicate_imports: true,
    default_chargeable_weight_rule: 'max_actual_volumetric',
  });
  const [alerts, setAlerts] = useState<PricingAutomationAlertItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [p, a, audit] = await Promise.all([
        pricingConsoleApi.getAutomationPolicy(),
        pricingConsoleApi.listAlerts(false),
        pricingConsoleApi.getAuditTrail(25),
      ]);
      if (p) setPolicy(p);
      setAlerts(a || []);
      setAuditLogs(audit || []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await pricingConsoleApi.updateAutomationPolicy(policy);
      setPolicy(updated);
      setMessage('Pricing automation policy updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update policy.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunScan = async () => {
    setScanning(true);
    setError(null);
    setMessage(null);
    try {
      const res = await pricingConsoleApi.runAutomationScan();
      setMessage(`Automation scan finished: ${res.expired_rates_marked} expired, ${res.alerts_created} new alerts.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Automation scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleResolve = async (alertId: number) => {
    try {
      await pricingConsoleApi.resolveAlert(alertId);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve alert.');
    }
  };

  return (
    <div className="space-y-5">
      {message && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleSavePolicy} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-600" />
                <span>Pricing Governance & Approval Thresholds</span>
              </h3>
            </div>
            <Button type="button" variant="outline" className="btn-compact" disabled={scanning} onClick={handleRunScan}>
              {scanning ? <Loader2 size={13} className="animate-spin mr-1.5" /> : <RefreshCw size={13} className="mr-1.5" />}
              Run Automation Scan
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold">
              <span>Expiry Reminder (days)</span>
              <input
                type="number"
                min="1"
                value={policy.expiry_reminder_days}
                onChange={(e) => setPolicy({ ...policy, expiry_reminder_days: Number(e.target.value) || 14 })}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              <span>Renewal Alert (days)</span>
              <input
                type="number"
                min="1"
                value={policy.renewal_alert_days}
                onChange={(e) => setPolicy({ ...policy, renewal_alert_days: Number(e.target.value) || 30 })}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              <span>Unusual Change Threshold (%)</span>
              <input
                type="number"
                step="0.5"
                min="1"
                value={policy.unusual_change_threshold_pct}
                onChange={(e) => setPolicy({ ...policy, unusual_change_threshold_pct: Number(e.target.value) || 15 })}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
              />
            </label>
          </div>

          <div className="space-y-2 text-xs font-semibold text-[var(--text-secondary)]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.require_approval_for_rate_overwrite}
                onChange={(e) => setPolicy({ ...policy, require_approval_for_rate_overwrite: e.target.checked })}
              />
              <span>Require Finance/Admin approval before overwriting active rate sheets</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.require_approval_for_new_rates}
                onChange={(e) => setPolicy({ ...policy, require_approval_for_new_rates: e.target.checked })}
              />
              <span>Require approval for all new rates</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.auto_expire_elapsed_rates}
                onChange={(e) => setPolicy({ ...policy, auto_expire_elapsed_rates: e.target.checked })}
              />
              <span>Automatically expire elapsed tariffs past expiry date</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.block_duplicate_imports}
                onChange={(e) => setPolicy({ ...policy, block_duplicate_imports: e.target.checked })}
              />
              <span>Block duplicate rows during rate sheet import</span>
            </label>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" className="btn-compact" disabled={saving}>
              {saving ? 'Saving...' : 'Save Automation Policy'}
            </Button>
          </div>
        </form>

        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Bell size={16} className="text-amber-600" />
            <span>Active Pricing Alerts & Reminders ({alerts.length})</span>
          </h3>
          <div className="max-h-72 overflow-y-auto space-y-2">
            {alerts.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-soft)] rounded-xl">
                No active pricing alerts. Run an automation scan to check upcoming expiries and renewals.
              </div>
            ) : (
              alerts.map((a) => (
                <div key={a.id} className="p-3 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{a.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{a.message}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResolve(a.id)}
                    className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] cursor-pointer shrink-0"
                  >
                    Resolve
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-3">
        <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
          <History size={16} className="text-indigo-600" />
          <span>Pricing Console Audit Trail ({auditLogs.length})</span>
        </h3>
        <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl max-h-56">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
              <tr>
                <th className="p-2">Action</th>
                <th className="p-2">Entity</th>
                <th className="p-2">Actor</th>
                <th className="p-2">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr><td colSpan={4} className="p-4 text-center text-[var(--text-muted)]">No audit events recorded yet.</td></tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={l.id} className="border-t border-[var(--border-soft)]">
                    <td className="p-2 font-mono font-bold">{l.action}</td>
                    <td className="p-2">{l.entity_type} #{l.entity_id}</td>
                    <td className="p-2 text-[var(--text-muted)]">{l.actor_email || 'System'}</td>
                    <td className="p-2 text-[var(--text-muted)]">{l.created_at ? new Date(l.created_at).toLocaleString() : ''}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
