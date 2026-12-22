'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { adminApi, DayEndReport, DayPickupItem } from '@/lib/api';
import {
  Calendar,
  RefreshCw,
  Printer,
  Package,
  TrendingUp,
  Banknote,
  Building2,
  UserCheck,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';
import PageIntro from './PageIntro';
import FitSheet from '@/components/FitSheet';
import SectionOpsAIAssistant from '@/components/ops-logistics/SectionOpsAIAssistant';

interface ExpenseItem {
  id: string;
  date: string;
  category: string;
  vendor: string;
  description: string;
  amount: number;
  paid_by: string;
  remarks: string;
}

export default function DayEndReportSection() {
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]); // YYYY-MM-DD
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<DayEndReport | null>(null);

  // Editable header fields for printing
  const [staffName, setStaffName] = useState('');
  const [staffArea, setStaffArea] = useState('Chennai Central');

  // Custom expenses state (up to 10 rows)
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [showExpenseEditor, setShowExpenseEditor] = useState(false);
  const [showAnalyticsCards, setShowAnalyticsCards] = useState(false);

  // EOD Automated Closure state
  const [closingEod, setClosingEod] = useState(false);
  const [closureSuccess, setClosureSuccess] = useState<{ message: string; score: number; flags: string[] } | null>(null);

  // EOD History
  type EodHistoryItem = {
    id: number; date: string; closed_at: string | null; closed_by: string | null;
    health_score: number | null; flags: string[]; total_bookings: number | null;
    total_revenue: number | null; gross_profit: number | null;
  };
  const [eodHistory, setEodHistory] = useState<EodHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const fetchEodHistory = async () => {
    setLoadingHistory(true);
    try {
      const data = await adminApi.getEodHistory(20);
      setEodHistory(data);
    } catch {
      // silently ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleToggleHistory = () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next && eodHistory.length === 0) fetchEodHistory();
  };

  const handleCloseEod = async () => {
    setClosingEod(true);
    setClosureSuccess(null);
    try {
      const res = await adminApi.closeDayEndReport(date);
      setClosureSuccess({
        message: res.message,
        score: res.health_score,
        flags: res.flags,
      });
      fetchReport();
    } catch (err: any) {
      setError(err.message || 'Failed to close EOD report.');
    } finally {
      setClosingEod(false);
    }
  };

  const fetchReport = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminApi.getDayEndReport(date);
      setReport(data);

      // Auto-prepopulate expenses from daily carrier cost and staff incentives if empty
      const initialExp: ExpenseItem[] = [];
      if (data.carrier_costs && data.carrier_costs > 0) {
        initialExp.push({
          id: 'exp-carrier',
          date: date,
          category: 'Linehaul Carrier',
          vendor: 'Air / Surface Cargo',
          description: 'Carrier linehaul costs',
          amount: data.carrier_costs,
          paid_by: 'Bank',
          remarks: 'Auto-reconciled',
        });
      }
      if (data.staff_incentives && data.staff_incentives > 0) {
        initialExp.push({
          id: 'exp-incentives',
          date: date,
          category: 'Staff Commission',
          vendor: 'Fleet Operations',
          description: 'Pickup & delivery incentives',
          amount: data.staff_incentives,
          paid_by: 'Company Ledger',
          remarks: 'Accrued',
        });
      }
      setExpenses(initialExp);
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Failed to load the report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [date]);

  const handlePrint = () => {
    window.print();
  };

  // Format date for display (e.g., "09/09/2026" or "09 Sep 2026")
  const displayDateStr = useMemo(() => {
    if (!date) return '';
    const parts = date.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return date;
  }, [date]);

  // Generate exact 15 pickup rows (matching the 15 pre-printed rows in the sheet)
  const pickupRows = useMemo(() => {
    const list: DayPickupItem[] = report?.pickups || [];
    return Array.from({ length: 15 }, (_, i) => {
      const item = list[i];
      if (item) {
        return {
          s_no: i + 1,
          awb: item.awb || '',
          customer_name: item.customer_name || '',
          phone_number: item.phone_number || '',
          pickup_area: item.pickup_area || '',
          pickup_time: item.pickup_time || '',
          staff_name: item.staff_name || '',
          staff_area: item.staff_area || '',
          payment_cash: item.payment_cash || 0,
          payment_bank: item.payment_bank || 0,
          total_cash: item.total_cash || 0,
          total_bank: item.total_bank || 0,
          pending: item.pending || 0,
          is_empty: false,
        };
      }
      return {
        s_no: i + 1,
        awb: '',
        customer_name: '',
        phone_number: '',
        pickup_area: '',
        pickup_time: '',
        staff_name: '',
        staff_area: '',
        payment_cash: 0,
        payment_bank: 0,
        total_cash: 0,
        total_bank: 0,
        pending: 0,
        is_empty: true,
      };
    });
  }, [report]);

  // Calculate Pickup Totals
  const pickupTotals = useMemo(() => {
    const list = report?.pickups || [];
    if (list.length === 0) {
      return {
        payment_cash: report?.cash_collected || 0,
        payment_bank: report?.bank_collected || 0,
        total_cash: report?.cash_collected || 0,
        total_bank: report?.bank_collected || 0,
        pending: report?.pending_amount || 0,
      };
    }
    return list.reduce(
      (acc, item) => ({
        payment_cash: acc.payment_cash + (item.payment_cash || 0),
        payment_bank: acc.payment_bank + (item.payment_bank || 0),
        total_cash: acc.total_cash + (item.total_cash || 0),
        total_bank: acc.total_bank + (item.total_bank || 0),
        pending: acc.pending + (item.pending || 0),
      }),
      { payment_cash: 0, payment_bank: 0, total_cash: 0, total_bank: 0, pending: 0 }
    );
  }, [report]);

  // Generate exact 10 expense rows (matching the 10 pre-printed rows in the sheet)
  const expenseRows = useMemo(() => {
    return Array.from({ length: 10 }, (_, i) => {
      const item = expenses[i];
      if (item) {
        return {
          s_no: i + 1,
          date: item.date || date,
          category: item.category,
          vendor: item.vendor,
          description: item.description,
          amount: item.amount || 0,
          paid_by: item.paid_by,
          remarks: item.remarks,
          is_empty: false,
        };
      }
      return {
        s_no: i + 1,
        date: '',
        category: '',
        vendor: '',
        description: '',
        amount: 0,
        paid_by: '',
        remarks: '',
        is_empty: true,
      };
    });
  }, [expenses, date]);

  const totalExpenses = useMemo(() => {
    return expenses.reduce((sum, exp) => sum + (exp.amount || 0), 0);
  }, [expenses]);

  // Summary Totals
  const summaryCash = pickupTotals.total_cash || report?.cash_collected || 0;
  const summaryBank = pickupTotals.total_bank || report?.bank_collected || 0;
  const summaryPending = pickupTotals.pending || report?.pending_amount || 0;
  const summaryCollected = summaryCash + summaryBank;
  const totalBusinessAmount =
    report?.total_revenue && report.total_revenue > 0
      ? report.total_revenue
      : summaryCollected + summaryPending;

  // Add a new expense
  const handleAddExpense = () => {
    if (expenses.length >= 10) return;
    setExpenses([
      ...expenses,
      {
        id: `exp-${Date.now()}`,
        date: date,
        category: 'Office / Logistics',
        vendor: '',
        description: '',
        amount: 0,
        paid_by: 'Cash',
        remarks: '',
      },
    ]);
  };

  const handleUpdateExpense = (index: number, field: keyof ExpenseItem, value: any) => {
    const updated = [...expenses];
    if (updated[index]) {
      updated[index] = { ...updated[index], [field]: value };
      setExpenses(updated);
    }
  };

  const handleDeleteExpense = (index: number) => {
    setExpenses(expenses.filter((_, i) => i !== index));
  };

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 print:m-0 print:p-0 print:max-w-none overflow-x-hidden print:overflow-x-visible">
      {/* ── SCREEN ONLY: Toolbar & Configuration Controls ── */}
      <div className="print:hidden flex flex-col gap-4">
        <PageIntro
          icon={Calendar}
          title="Daily Operations & Print Report"
          description="View and print the official UNIEX courier daily ledger sheet (Pickup, Expenses & Daily Summary)."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="premium-bezel flex items-center gap-2 px-3 py-1.5">
                <Calendar size={14} className="text-[var(--text-muted)]" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="text-xs font-bold text-[var(--text-secondary)] outline-none cursor-pointer"
                />
              </div>

              <button
                onClick={fetchReport}
                disabled={loading}
                className="btn-outline flex items-center gap-1.5"
                title="Refresh Report Data"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>

              <button
                onClick={() => setShowExpenseEditor(!showExpenseEditor)}
                className="btn-outline flex items-center gap-1.5 text-xs font-semibold"
              >
                <SlidersHorizontal size={14} />
                {showExpenseEditor ? 'Hide Expense Editor' : 'Edit Expenses (10)'}
              </button>

              <button
                onClick={() => setShowAnalyticsCards(!showAnalyticsCards)}
                className="btn-outline flex items-center gap-1.5 text-xs font-semibold"
              >
                {showAnalyticsCards ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {showAnalyticsCards ? 'Hide Financial P&L' : 'Show Financial P&L'}
              </button>

              <button
                onClick={handleCloseEod}
                disabled={closingEod || Boolean(report?.is_closed)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  report?.is_closed
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border border-emerald-200 cursor-default'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                }`}
                title="Run automated reconciliation audit and persist immutable EOD closure snapshot"
              >
                {report?.is_closed ? (
                  <>
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    <span>EOD Closed & Audited</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={14} className={closingEod ? 'animate-spin' : ''} />
                    <span>{closingEod ? 'Auditing & Closing...' : 'Automate EOD Closure'}</span>
                  </>
                )}
              </button>

              <button
                onClick={handleToggleHistory}
                className="btn-outline flex items-center gap-1.5 text-xs font-semibold"
              >
                {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                EOD History
              </button>

              <button
                onClick={handlePrint}
                className="btn-primary flex items-center gap-2 px-4 py-2 text-sm font-bold shadow-md shadow-emerald-700/20"
              >
                <Printer size={16} /> Print Report
              </button>
            </div>
          }
        />

        <SectionOpsAIAssistant
          section="day_end"
          contextDate={date}
          onActionCompleted={() => {
            void fetchReport();
            void fetchEodHistory();
          }}
        />

        {/* EOD Audit Closure Banner */}
        {closureSuccess && (
          <div className="premium-bezel p-4 bg-emerald-50/70 dark:bg-emerald-500/20 border border-emerald-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600" />
                <span className="text-xs font-bold text-emerald-800">{closureSuccess.message}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-600 text-white">
                  Health Score: {closureSuccess.score}%
                </span>
                <button onClick={() => setClosureSuccess(null)} className="text-emerald-600 hover:text-emerald-800">
                  <X size={14} />
                </button>
              </div>
            </div>
            {closureSuccess.flags.length > 0 && (
              <div className="pt-2 border-t border-emerald-200/60 space-y-1">
                <span className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
                  <AlertTriangle size={12} /> Audit Findings ({closureSuccess.flags.length}):
                </span>
                {closureSuccess.flags.map((f, i) => (
                  <div key={i} className="text-xs text-amber-900 pl-4 font-medium">• {f}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* EOD Closure History */}
        {showHistory && (
          <div className="premium-bezel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-600" /> EOD Closure History
              </span>
              <button onClick={fetchEodHistory} disabled={loadingHistory} className="btn-outline text-xs flex items-center gap-1">
                <RefreshCw size={12} className={loadingHistory ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
            {loadingHistory ? (
              <div className="text-xs text-[var(--text-muted)] py-4 text-center">Loading history…</div>
            ) : eodHistory.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] py-4 text-center">No EOD closures recorded yet.</div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
                <table className="w-full text-xs">
                  <thead className="bg-[var(--bg-alt)]">
                    <tr>
                      {['Date', 'Health', 'Bookings', 'Revenue', 'Gross Profit', 'Closed By', 'Closed At', 'Flags'].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-[var(--text-muted)] whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {eodHistory.map(row => (
                      <tr key={row.id} className="hover:bg-[var(--bg-alt)] transition-colors">
                        <td className="px-3 py-2 font-mono font-semibold text-[var(--text-primary)]">{row.date}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded-full font-black text-[10px] ${
                            (row.health_score ?? 0) >= 90 ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800' :
                            (row.health_score ?? 0) >= 70 ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800' :
                            'bg-red-100 dark:bg-red-500/15 text-red-800'
                          }`}>{row.health_score ?? '—'}%</span>
                        </td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{row.total_bookings ?? '—'}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">₹{(row.total_revenue ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">₹{(row.gross_profit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)] truncate max-w-[140px]">{row.closed_by ?? '—'}</td>
                        <td className="px-3 py-2 text-[var(--text-muted)] whitespace-nowrap">{row.closed_at ? new Date(row.closed_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                        <td className="px-3 py-2">
                          {row.flags.length === 0
                            ? <span className="text-emerald-600 font-semibold">✓ Clean</span>
                            : <span className="text-amber-700 font-semibold">{row.flags.length} flag{row.flags.length > 1 ? 's' : ''}</span>
                          }
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Header fields editor bar */}
        <div className="premium-bezel p-4 flex flex-wrap items-center gap-6">
          <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
            <UserCheck size={15} className="text-blue-600" /> Print Header Settings:
          </span>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Staff Name:</label>
            <input
              type="text"
              placeholder="e.g. John Doe / Admin"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              className="text-xs border border-[var(--border-strong)] bg-[var(--bg-card)] rounded-md px-2.5 py-1.5 w-44 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] shadow-xs transition-shadow"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Area / Branch:</label>
            <input
              type="text"
              placeholder="e.g. Chennai Central / Airport"
              value={staffArea}
              onChange={(e) => setStaffArea(e.target.value)}
              className="text-xs border border-[var(--border-strong)] bg-[var(--bg-card)] rounded-md px-2.5 py-1.5 w-44 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] shadow-xs transition-shadow"
            />
          </div>
          <div className="text-xs text-[var(--text-muted)] italic">
            * These entries will be printed in the top right box of the Daily Report.
          </div>
        </div>

        {/* Expense Quick Editor (when toggled) */}
        {showExpenseEditor && (
          <div className="premium-bezel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Banknote size={16} className="text-green-600" />
                  Expenses Editor (Max 10 Rows)
                </h4>
                <p className="text-xs text-[var(--text-muted)]">
                  Custom entries will populate Table 2 on the printed sheet.
                </p>
              </div>
              <button
                onClick={handleAddExpense}
                disabled={expenses.length >= 10}
                className="btn-outline text-xs text-green-700 border-green-200 hover:bg-green-50 flex items-center gap-1.5"
              >
                <Plus size={14} /> Add Row ({expenses.length}/10)
              </button>
            </div>

            {expenses.length === 0 ? (
              <div className="text-center py-6 text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-soft)] rounded-xl">
                No expenses logged for this day. Click &ldquo;Add Row&rdquo; to add custom expenses.
              </div>
            ) : (
              <div className="space-y-2 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-[var(--bg-surface)] text-[var(--text-secondary)] border-b border-[var(--border-soft)]">
                      <th className="p-2 w-10 text-center">#</th>
                      <th className="p-2 w-32">Category</th>
                      <th className="p-2 w-40">Vendor / Payee</th>
                      <th className="p-2">Description</th>
                      <th className="p-2 w-24">Amount (₹)</th>
                      <th className="p-2 w-28">Paid By</th>
                      <th className="p-2 w-32">Remarks</th>
                      <th className="p-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.map((exp, idx) => (
                      <tr key={exp.id || idx} className="border-b border-gray-100 dark:border-white/10">
                        <td className="p-2 text-center font-bold text-[var(--text-muted)]">{idx + 1}</td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={exp.category}
                            onChange={(e) => handleUpdateExpense(idx, 'category', e.target.value)}
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={exp.vendor}
                            onChange={(e) => handleUpdateExpense(idx, 'vendor', e.target.value)}
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={exp.description}
                            onChange={(e) => handleUpdateExpense(idx, 'description', e.target.value)}
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            value={exp.amount}
                            onChange={(e) =>
                              handleUpdateExpense(idx, 'amount', parseFloat(e.target.value) || 0)
                            }
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs font-semibold text-right"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={exp.paid_by}
                            onChange={(e) => handleUpdateExpense(idx, 'paid_by', e.target.value)}
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={exp.remarks}
                            onChange={(e) => handleUpdateExpense(idx, 'remarks', e.target.value)}
                            className="w-full border border-[var(--border-soft)] rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1 text-center">
                          <button
                            onClick={() => handleDeleteExpense(idx)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 dark:bg-red-500/15 rounded"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Analytics & P&L Cards (Collapsible) */}
        {showAnalyticsCards && report && (
          <div className="premium-bezel p-6 space-y-4">
            <h4 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <TrendingUp size={16} className="text-indigo-600" />
              Executive Financial P&L & Volume Audit
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Total Bookings</span>
                <span className="text-lg font-black text-[var(--text-primary)]">{report.total_bookings}</span>
              </div>
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Gross Booked Revenue</span>
                <span className="text-lg font-black text-emerald-700">
                  ₹{report.total_revenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Net Revenue (-18% GST)</span>
                <span className="text-lg font-black text-[var(--text-primary)]">
                  ₹{(report.net_revenue ?? 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Linehaul Carrier Cost</span>
                <span className="text-lg font-black text-[var(--text-primary)]">
                  ₹{(report.carrier_costs ?? 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Gross Profit</span>
                <span className="text-lg font-black text-emerald-700">
                  ₹{(report.gross_profit ?? 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
                <span className="text-[var(--text-muted)] block font-medium">Cash Unreconciled</span>
                <span
                  className={`text-lg font-black ${
                    report.cash_unreconciled > 0 ? 'text-rose-700' : 'text-[var(--text-primary)]'
                  }`}
                >
                  ₹{report.cash_unreconciled.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="print:hidden bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl p-4 text-red-700 text-xs font-bold">
          {error}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          OFFICIAL UNIEX DAILY REPORT SHEET (EXACT MATCH TO REFERENCE PHOTO)
      ══════════════════════════════════════════════════════════════ */}
      <FitSheet
        designWidth={1180}
        id="uniex-daily-report-sheet"
        className="bg-[var(--bg-card)] border-2 border-[var(--border-strong)] rounded-xl p-4 shadow-md text-[var(--text-primary)] font-sans print:shadow-none print:border-none print:p-0"
        style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
      >
        {/* ── 1. HEADER SECTION (Logo | Daily Report Banner | Meta Box) ── */}
        <div className="overflow-x-auto print:overflow-visible">
        <div className="grid grid-cols-[280px_1fr_240px] items-center gap-3 pb-2.5 min-w-[760px] print:min-w-0">
          {/* Logo */}
          <div className="flex flex-col justify-center">
            <div className="flex items-center">
              <span className="text-4xl font-black italic tracking-tighter text-[#00479e] select-none font-sans">
                UNI
              </span>
              <div className="relative inline-block">
                <span className="text-4xl font-black italic tracking-tighter text-[#00479e] select-none font-sans">
                  EX
                </span>
                {/* Red upward curved diagonal arrow */}
                <svg
                  className="absolute -top-3 -right-3.5 w-8 h-7 text-[#e31b23] pointer-events-none"
                  viewBox="0 0 28 28"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 22 C 8 18, 14 10, 24 5" />
                  <path d="M14 4 L 24 5 L 23 15" />
                </svg>
              </div>
            </div>
            <div className="text-xl font-black tracking-wider text-[#e31b23] -mt-1.5 leading-none uppercase select-none">
              COURIER
            </div>
            <div className="text-[10px] font-bold text-[#00479e] tracking-tight mt-1 select-none flex items-center gap-1.5">
              <span>Fast</span>
              <span>•</span>
              <span>Safe</span>
              <span>•</span>
              <span>Worldwide</span>
            </div>
          </div>

          {/* Central Blue Banner */}
          <div className="bg-[#004c99] text-white rounded-2xl py-2 px-6 text-center shadow-xs flex flex-col justify-center items-center">
            <h1 className="text-2xl font-black tracking-wider uppercase leading-tight">
              DAILY REPORT
            </h1>
            <div className="text-[11px] font-extrabold tracking-widest uppercase mt-0.5 opacity-95">
              PICKUP &nbsp;&nbsp;|&nbsp;&nbsp; EXPENSES &nbsp;&nbsp;|&nbsp;&nbsp; SUMMARY
            </div>
          </div>

          {/* Right Meta Info Card */}
          <div className="border-2 border-[#004c99] rounded-xl p-2 px-3 text-[11px] font-bold text-[#004c99] flex flex-col justify-between h-[82px] bg-[var(--bg-card)]">
            <div className="flex items-center gap-1">
              <span className="w-20 shrink-0">Date</span>
              <span className="font-black">:</span>
              <div className="border-b border-[#004c99] flex-1 pb-0.5 pl-1.5 text-[var(--text-primary)] font-semibold truncate">
                {displayDateStr}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-20 shrink-0">Staff Name</span>
              <span className="font-black">:</span>
              <div className="border-b border-[#004c99] flex-1 pb-0.5 pl-1.5 text-[var(--text-primary)] font-semibold truncate">
                {staffName || '\u00A0'}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-20 shrink-0">Area</span>
              <span className="font-black">:</span>
              <div className="border-b border-[#004c99] flex-1 pb-0.5 pl-1.5 text-[var(--text-primary)] font-semibold truncate">
                {staffArea || '\u00A0'}
              </div>
            </div>
          </div>
        </div>
        </div>

        {/* ── 2. SECTION 1: PICKUP / INCOMING (UP TO 15) ── */}
        <div className="mt-1.5 print:overflow-visible overflow-x-auto">
          {/* Header Bar */}
          <div className="bg-[#004c99] text-white font-extrabold text-xs tracking-wide px-3 py-1 rounded-t-md uppercase flex items-center justify-between min-w-[900px] print:min-w-0">
            <span>1. PICKUP / INCOMING (UP TO 15)</span>
          </div>

          {/* Table */}
          <table className="w-full min-w-[900px] print:min-w-0 border-collapse border border-[#7eb0dc] text-[10px] leading-tight">
            <thead>
              <tr className="bg-[#d9e9f9] text-[#003366] font-bold">
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[30px]"
                >
                  S.No
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1.5 py-1 text-center min-w-[95px]"
                >
                  AWB
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1.5 py-1 text-center min-w-[130px]"
                >
                  Customer Name
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[90px]"
                >
                  Phone Number
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center min-w-[90px]"
                >
                  Pickup Area
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[80px]"
                >
                  Pickup Time
                  <br />
                  <span className="text-[9px] font-semibold">(M / A / E)</span>
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center min-w-[90px]"
                >
                  Staff Name
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center min-w-[85px]"
                >
                  Staff Area
                </th>
                <th
                  colSpan={2}
                  className="border border-[#7eb0dc] px-1 py-0.5 text-center"
                >
                  Payment
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[60px]"
                >
                  Total Cash
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[60px]"
                >
                  Total Bank
                </th>
                <th
                  rowSpan={2}
                  className="border border-[#7eb0dc] px-1 py-1 text-center w-[60px]"
                >
                  Pending
                </th>
              </tr>
              <tr className="bg-[#d9e9f9] text-[#003366] font-bold">
                <th className="border border-[#7eb0dc] px-1 py-0.5 text-center w-[50px]">
                  Cash
                </th>
                <th className="border border-[#7eb0dc] px-1 py-0.5 text-center w-[50px]">
                  Bank
                </th>
              </tr>
            </thead>
            <tbody>
              {pickupRows.map((row) => (
                <tr
                  key={`pickup-${row.s_no}`}
                  className="h-[18px] hover:bg-blue-50/40 dark:bg-blue-500/15 transition-colors"
                >
                  <td className="border border-[#7eb0dc] text-center font-bold text-[var(--text-secondary)] px-0.5 py-0.5">
                    {row.s_no}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 font-mono text-[9px] font-bold text-[#004c99] text-center truncate max-w-[100px]">
                    {row.awb}
                  </td>
                  <td className="border border-[#7eb0dc] px-1.5 py-0.5 font-medium truncate max-w-[140px]">
                    {row.customer_name}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-center truncate">
                    {row.phone_number}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-center truncate">
                    {row.pickup_area}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-center font-bold">
                    {row.pickup_time}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-center truncate">
                    {row.staff_name}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-center truncate">
                    {row.staff_area}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-right font-medium">
                    {row.payment_cash > 0 ? row.payment_cash.toFixed(0) : ''}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-right font-medium">
                    {row.payment_bank > 0 ? row.payment_bank.toFixed(0) : ''}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-right font-bold">
                    {row.total_cash > 0 ? row.total_cash.toFixed(0) : ''}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-right font-bold">
                    {row.total_bank > 0 ? row.total_bank.toFixed(0) : ''}
                  </td>
                  <td className="border border-[#7eb0dc] px-1 py-0.5 text-right font-medium text-rose-600">
                    {row.pending > 0 ? row.pending.toFixed(0) : ''}
                  </td>
                </tr>
              ))}
              {/* Total Footer Row */}
              <tr className="bg-[#d9e9f9] text-[#003366] font-black h-[20px]">
                <td
                  colSpan={8}
                  className="border border-[#7eb0dc] px-2 py-0.5 text-center tracking-wider"
                >
                  TOTAL
                </td>
                <td className="border border-[#7eb0dc] px-1 py-0.5 text-right">
                  {pickupTotals.payment_cash > 0 ? pickupTotals.payment_cash.toFixed(0) : ''}
                </td>
                <td className="border border-[#7eb0dc] px-1 py-0.5 text-right">
                  {pickupTotals.payment_bank > 0 ? pickupTotals.payment_bank.toFixed(0) : ''}
                </td>
                <td className="border border-[#7eb0dc] px-1 py-0.5 text-right">
                  {pickupTotals.total_cash > 0 ? pickupTotals.total_cash.toFixed(0) : ''}
                </td>
                <td className="border border-[#7eb0dc] px-1 py-0.5 text-right">
                  {pickupTotals.total_bank > 0 ? pickupTotals.total_bank.toFixed(0) : ''}
                </td>
                <td className="border border-[#7eb0dc] px-1 py-0.5 text-right">
                  {pickupTotals.pending > 0 ? pickupTotals.pending.toFixed(0) : ''}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ── 3. SECTION 2: EXPENSES (10) ── */}
        <div className="mt-2.5 print:overflow-visible overflow-x-auto">
          {/* Header Bar */}
          <div className="bg-[#0f7b3a] text-white font-extrabold text-xs tracking-wide px-3 py-1 rounded-t-md uppercase flex items-center justify-between min-w-[700px] print:min-w-0">
            <span>2. EXPENSES (10)</span>
          </div>

          {/* Table */}
          <table className="w-full min-w-[700px] print:min-w-0 border-collapse border border-[#7ec794] text-[10px] leading-tight">
            <thead>
              <tr className="bg-[#d4edda] text-[#0f5132] font-bold">
                <th className="border border-[#7ec794] px-1 py-1 text-center w-[35px]">
                  S.No
                </th>
                <th className="border border-[#7ec794] px-1.5 py-1 text-center w-[95px]">
                  Date
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center min-w-[150px]">
                  Expense Category
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center min-w-[150px]">
                  Vendor / Payee
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center min-w-[190px]">
                  Description
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center w-[95px]">
                  Amount
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center w-[95px]">
                  Paid By
                </th>
                <th className="border border-[#7ec794] px-2 py-1 text-center min-w-[110px]">
                  Remarks
                </th>
              </tr>
            </thead>
            <tbody>
              {expenseRows.map((row) => (
                <tr
                  key={`exp-${row.s_no}`}
                  className="h-[18px] hover:bg-green-50/40 transition-colors"
                >
                  <td className="border border-[#7ec794] text-center font-bold text-[var(--text-secondary)] px-0.5 py-0.5">
                    {row.s_no}
                  </td>
                  <td className="border border-[#7ec794] px-1 py-0.5 text-center">
                    {row.date}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 font-medium truncate">
                    {row.category}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 font-medium truncate">
                    {row.vendor}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 truncate">
                    {row.description}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 text-right font-bold">
                    {row.amount > 0 ? row.amount.toFixed(0) : ''}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 text-center">
                    {row.paid_by}
                  </td>
                  <td className="border border-[#7ec794] px-2 py-0.5 truncate">
                    {row.remarks}
                  </td>
                </tr>
              ))}
              {/* Total Footer Row */}
              <tr className="bg-[#d4edda] text-[#0f5132] font-black h-[20px]">
                <td
                  colSpan={5}
                  className="border border-[#7ec794] px-2 py-0.5 text-center tracking-wider"
                >
                  TOTAL
                </td>
                <td className="border border-[#7ec794] px-2 py-0.5 text-right">
                  {totalExpenses > 0 ? totalExpenses.toFixed(0) : ''}
                </td>
                <td className="border border-[#7ec794] px-2 py-0.5"></td>
                <td className="border border-[#7ec794] px-2 py-0.5"></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ── 4. SECTION 3: DAILY SUMMARY ── */}
        <div className="mt-2.5">
          {/* Header Bar */}
          <div className="bg-[#5240bc] text-white font-extrabold text-xs tracking-wide px-3 py-1 rounded-t-md uppercase flex items-center justify-between">
            <span>3. DAILY SUMMARY</span>
          </div>

          {/* Table */}
          <table className="w-full border-collapse border border-[#b8aaf0] text-[10px] leading-tight">
            <thead>
              <tr className="bg-[#ede9fe] text-[#3730a3] font-bold">
                <th className="border border-[#b8aaf0] px-1 py-1 text-center w-[35px]">
                  S.No
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center w-[120px]">
                  Date
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center">
                  Cash
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center">
                  Bank
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center">
                  Pending
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center font-black">
                  Total Collected
                  <br />
                  <span className="text-[9px] font-semibold">(Cash + Bank)</span>
                </th>
                <th className="border border-[#b8aaf0] px-2 py-1 text-center font-black">
                  Total Business Amount
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="h-[22px] font-bold text-center">
                <td className="border border-[#b8aaf0] text-[var(--text-secondary)] px-1 py-1">1</td>
                <td className="border border-[#b8aaf0] px-2 py-1 font-semibold">
                  {displayDateStr}
                </td>
                <td className="border border-[#b8aaf0] px-2 py-1 text-right">
                  {summaryCash > 0 ? summaryCash.toFixed(0) : '0'}
                </td>
                <td className="border border-[#b8aaf0] px-2 py-1 text-right">
                  {summaryBank > 0 ? summaryBank.toFixed(0) : '0'}
                </td>
                <td className="border border-[#b8aaf0] px-2 py-1 text-right text-rose-600">
                  {summaryPending > 0 ? summaryPending.toFixed(0) : '0'}
                </td>
                <td className="border border-[#b8aaf0] px-2 py-1 text-right text-[#0f5132] font-black bg-green-50/50">
                  {summaryCollected > 0 ? summaryCollected.toFixed(0) : '0'}
                </td>
                <td className="border border-[#b8aaf0] px-2 py-1 text-right text-[#00479e] font-black bg-blue-50/50 dark:bg-blue-500/15">
                  {totalBusinessAmount > 0 ? totalBusinessAmount.toFixed(0) : '0'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </FitSheet>

      {/* ══════════════════════════════════════════════════════════════
          PRINT SPECIFIC STYLES (A4 Landscape, pixel-perfect printout)
      ══════════════════════════════════════════════════════════════ */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 4mm 6mm;
          }
          *, *:before, *:after {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            font-size: 10px !important;
          }
          nav, header, aside, footer, .print\\:hidden {
            display: none !important;
          }
          main {
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
          }
          #uniex-daily-report-sheet {
            box-shadow: none !important;
            border: none !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          table {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}

