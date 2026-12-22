'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { incentivesApi } from '@/lib/api';
import {
  Calculator,
  Sliders,
  Bot,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';

export function IncentivesCalculationPanel({
  onAccrued,
}: {
  onAccrued?: () => void;
}) {
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runCalc = async (dryRun: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await incentivesApi.calculatePeriod(periodMonth, dryRun);
      setResult(res);
      if (!dryRun) onAccrued?.();
    } catch (err: any) {
      setError(err?.message || 'Calculation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Calculator size={16} className="text-emerald-600" />
            <span>Field Performance & Incentive Calculation Engine</span>
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Computes bonuses strictly from verified pickup, POD delivery, and NDR records using active versioned policies. Duplicate accrual is blocked automatically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(e.target.value)}
            aria-label="Calculation month"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
          />
          <Button type="button" variant="outline" className="btn-compact" disabled={busy} onClick={() => runCalc(true)}>
            {busy ? <Loader2 size={13} className="animate-spin mr-1" /> : null}
            Preview Calculation
          </Button>
          <Button type="button" variant="primary" className="btn-compact" disabled={busy} onClick={() => runCalc(false)}>
            Accrue Eligible Bonuses
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
              {result.dry_run ? 'Dry-Run Preview' : `Accrued (${result.records_created} new records)`}
            </span>
            <span className="text-[var(--text-muted)]">
              Policy: <strong>{result.policy?.name} (v{result.policy?.version})</strong> · Attendance data not integrated (verified operational shipments & PODs used)
            </span>
          </div>

          <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Staff ID</th>
                  <th className="p-2.5">Employee</th>
                  <th className="p-2.5">Pickups (Succ/Tot)</th>
                  <th className="p-2.5">Deliveries (Succ/Tot)</th>
                  <th className="p-2.5">Failed / RTO</th>
                  <th className="p-2.5 text-right">Pickup Bonus</th>
                  <th className="p-2.5 text-right">Delivery Bonus</th>
                  <th className="p-2.5 text-right">Addl Bonus</th>
                  <th className="p-2.5 text-right">Calculated</th>
                  <th className="p-2.5 text-right">Paid / Outst.</th>
                </tr>
              </thead>
              <tbody>
                {(result.employees || []).length === 0 ? (
                  <tr><td colSpan={10} className="p-5 text-center text-[var(--text-muted)]">No eligible field staff found in this tenant.</td></tr>
                ) : (
                  result.employees.map((e: any) => (
                    <tr key={e.user_id} className="border-t border-[var(--border-soft)]">
                      <td className="p-2.5 font-mono font-bold">{e.staff_code}</td>
                      <td className="p-2.5">
                        <div className="font-semibold text-[var(--text-primary)]">{e.employee_name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{e.role}</div>
                      </td>
                      <td className="p-2.5">{e.successful_pickups} / {e.total_pickups}</td>
                      <td className="p-2.5">{e.successful_deliveries} / {e.total_deliveries}</td>
                      <td className="p-2.5">{e.failed_pickups + e.failed_deliveries} / {e.rto_cases} RTO</td>
                      <td className="p-2.5 text-right">₹{e.pickup_bonus.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right">₹{e.delivery_bonus.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right">₹{e.additional_performance_bonus.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-black text-emerald-700 dark:text-emerald-300">₹{e.calculated_total.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right text-[11px]">₹{e.paid_incentive.toLocaleString('en-IN')} / ₹{e.outstanding_incentive.toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function IncentivesPolicyPanel() {
  const [policies, setPolicies] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: 'Field Staff Performance Policy',
    pickup_bonus_amount: '50',
    delivery_bonus_amount: '75',
    ontime_bonus_amount: '25',
    monthly_pickup_target: '50',
    monthly_delivery_target: '50',
    target_bonus_amount: '1000',
    max_monthly_cap: '',
  });

  const loadPolicies = useCallback(async () => {
    try {
      const list = await incentivesApi.listPolicies();
      setPolicies(list || []);
      const active = (list || []).find((p: any) => p.is_active) || (list || [])[0];
      if (active) {
        setForm({
          name: active.name || 'Field Staff Performance Policy',
          pickup_bonus_amount: String(active.pickup_bonus_amount ?? 50),
          delivery_bonus_amount: String(active.delivery_bonus_amount ?? 75),
          ontime_bonus_amount: String(active.ontime_bonus_amount ?? 25),
          monthly_pickup_target: String(active.monthly_pickup_target ?? 50),
          monthly_delivery_target: String(active.monthly_delivery_target ?? 50),
          target_bonus_amount: String(active.target_bonus_amount ?? 1000),
          max_monthly_cap: active.max_monthly_cap != null ? String(active.max_monthly_cap) : '',
        });
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      const created = await incentivesApi.createPolicy({
        name: form.name,
        pickup_bonus_amount: Number(form.pickup_bonus_amount) || 0,
        delivery_bonus_amount: Number(form.delivery_bonus_amount) || 0,
        ontime_bonus_amount: Number(form.ontime_bonus_amount) || 0,
        monthly_pickup_target: Number(form.monthly_pickup_target) || 0,
        monthly_delivery_target: Number(form.monthly_delivery_target) || 0,
        target_bonus_amount: Number(form.target_bonus_amount) || 0,
        max_monthly_cap: form.max_monthly_cap ? Number(form.max_monthly_cap) : null,
        is_active: true,
      });
      setMsg(`Saved active policy version v${created.version}. Historical snapshots remain preserved.`);
      await loadPolicies();
    } catch (err: any) {
      setError(err?.message || 'Failed to save incentive policy.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} /><span>{msg}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} /><span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4">
        <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Sliders size={16} className="text-emerald-600" />
          <span>Configure Bonus Policy Version</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="flex flex-col gap-1 font-semibold">
            <span>Policy Name</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Pickup Bonus (₹)</span>
            <input type="number" step="1" min="0" value={form.pickup_bonus_amount} onChange={(e) => setForm({ ...form, pickup_bonus_amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Delivery Bonus (₹)</span>
            <input type="number" step="1" min="0" value={form.delivery_bonus_amount} onChange={(e) => setForm({ ...form, delivery_bonus_amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>On-Time SLA Bonus (₹)</span>
            <input type="number" step="1" min="0" value={form.ontime_bonus_amount} onChange={(e) => setForm({ ...form, ontime_bonus_amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Monthly Pickup Target</span>
            <input type="number" min="0" value={form.monthly_pickup_target} onChange={(e) => setForm({ ...form, monthly_pickup_target: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Monthly Delivery Target</span>
            <input type="number" min="0" value={form.monthly_delivery_target} onChange={(e) => setForm({ ...form, monthly_delivery_target: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Target Achievement Bonus (₹)</span>
            <input type="number" step="1" min="0" value={form.target_bonus_amount} onChange={(e) => setForm({ ...form, target_bonus_amount: e.target.value })} className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Max Monthly Cap (₹, optional)</span>
            <input type="number" step="1" min="0" value={form.max_monthly_cap} onChange={(e) => setForm({ ...form, max_monthly_cap: e.target.value })} placeholder="No cap" className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" className="btn-compact" disabled={saving}>
            {saving ? 'Saving...' : 'Save & Activate New Policy Version'}
          </Button>
        </div>
      </form>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 overflow-x-auto">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">Policy Version History</h4>
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
            <tr>
              <th className="p-2">Ver</th>
              <th className="p-2">Policy Name</th>
              <th className="p-2">Pickup / Delivery</th>
              <th className="p-2">Targets (P/D)</th>
              <th className="p-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => (
              <tr key={p.id} className="border-t border-[var(--border-soft)]">
                <td className="p-2 font-mono font-bold">v{p.version}</td>
                <td className="p-2 font-semibold">{p.name}</td>
                <td className="p-2">₹{p.pickup_bonus_amount} / ₹{p.delivery_bonus_amount}</td>
                <td className="p-2">{p.monthly_pickup_target} / {p.monthly_delivery_target} (₹{p.target_bonus_amount})</td>
                <td className="p-2">{p.is_active ? 'Active' : 'Archived'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SAMPLE_PROMPTS = [
  "Calculate this month's pickup bonuses.",
  'Show delivery bonuses accrued by each employee.',
  'Which delivery executives achieved their monthly targets?',
  'Show employees with pending incentive approvals.',
  'Detect missing or inconsistent performance records.',
];

export function IncentivesAgentPanel() {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string; intent?: string }>>([
    {
      role: 'assistant',
      text: 'Ask me to summarize field staff pickup/delivery bonuses, check target achievers, detect missing POD/pickup attributions, or explain any employee bonus (read-only).',
    },
  ]);

  const ask = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    setBusy(true);
    try {
      const res = await incentivesApi.queryAgent(clean);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply, intent: res.intent }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: 'assistant', text: err?.message || 'Incentives Agent query failed.' }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Bot size={16} className="text-emerald-600" />
            <span>Field Staff Bonus & Incentives Agent</span>
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Deterministic performance explanations & target diagnostics — cannot modify policies or approve payouts.
          </p>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          Read-Only AI Advisor
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => ask(p)}
            className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer flex items-center gap-1"
          >
            <Sparkles size={11} className="text-emerald-600" />
            <span>{p}</span>
          </button>
        ))}
      </div>

      <div className="max-h-72 overflow-y-auto space-y-2.5 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`p-3 rounded-xl text-xs max-w-[90%] ${
              m.role === 'user'
                ? 'ml-auto bg-[var(--brand-primary)] text-white font-medium'
                : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
            }`}
          >
            <div>{m.text}</div>
            {m.intent && <div className="text-[10px] opacity-70 mt-1 font-mono">intent: {m.intent}</div>}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about pickup bonuses, target achievers, E-102 breakdown..."
          className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
        />
        <Button type="submit" variant="primary" className="btn-compact" disabled={busy || !input.trim()}>
          {busy ? <Loader2 size={13} className="animate-spin mr-1" /> : <Send size={13} className="mr-1" />}
          Ask Agent
        </Button>
      </form>
    </div>
  );
}
