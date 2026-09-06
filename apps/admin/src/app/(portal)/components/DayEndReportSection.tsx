'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, DayEndReport } from '@/lib/api';
import { Calendar, RefreshCw, Printer, Package, Truck, TrendingUp, CheckCircle2, Clock, XCircle, AlertCircle, AlertTriangle, Banknote } from 'lucide-react';
import PageIntro from './PageIntro';

export default function DayEndReportSection() {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]); // YYYY-MM-DD
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<DayEndReport | null>(null);

  // The date picker used to re-fetch the ALL-TIME overview endpoint, so every
  // date rendered identical figures under a "Total Revenue for <date>" label,
  // and `picked_up` was hardcoded to 0. This asks for the selected day.
  const fetchReport = async () => {
    setLoading(true);
    setError('');
    try {
      setReport(await adminApi.getDayEndReport(date));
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

  // Format date for display
  const displayDate = new Date(date).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  
  const formattedTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).toLowerCase();

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 print:m-0 print:p-0">
      <div className="print:hidden">
        <PageIntro
          icon={Calendar}
          title="Day-End Report"
          description="Pull a printable operational summary for any single day — shipments booked, picked up, and revenue collected."
          actions={
            <>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-gray-200 rounded-xl shadow-xs">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="text-xs font-bold text-gray-700 outline-none"
                />
              </div>
              <button onClick={fetchReport} className="btn-outline">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>
              <button onClick={handlePrint} className="btn-primary">
                <Printer size={14} /> Print Report
              </button>
            </>
          }
        />
      </div>

      {error && (
        <div className="print:hidden bg-red-50 border border-red-200 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-red-600 font-bold">
            <AlertCircle size={20} /> {error}
          </div>
          <button
            onClick={fetchReport}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-white border border-red-200 text-red-700 rounded-xl text-sm font-bold hover:bg-red-100 transition-colors"
          >
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Main Report Card */}
      {report && (
      <div className="bg-white rounded-2xl shadow-[0_2px_12px_-4px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden print:shadow-none print:border-none">
        {/* Card Header */}
        <div className="p-8 pb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-[var(--brand-primary,#2C6E35)] rounded-xl flex items-center justify-center text-white shadow-md">
              <Package size={24} />
            </div>
            <div>
              <h3 className="text-xl font-extrabold text-[#171A17]">UniEx Courier</h3>
              <p className="text-sm font-semibold text-gray-500">Day-End Operations Report</p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-base font-bold text-[#171A17]">{displayDate}</div>
            <div className="text-sm font-semibold text-gray-500 mt-0.5">Generated: {formattedTime}</div>
          </div>
        </div>

        {/* Separator */}
        <div className="h-0.5 w-full bg-[var(--brand-primary,#2C6E35)]"></div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-6 bg-gray-50/50">
          <div className="stat-card stat-card--indigo flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-light,#EAF5EB)]/80 text-[var(--brand-dark,#1A4A22)] flex items-center justify-center shrink-0">
              <Package size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.total_bookings}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Total Bookings</div>
            </div>
          </div>

          <div className="stat-card stat-card--sky flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-light,#EAF5EB)]/80 text-[var(--brand-dark,#1A4A22)] flex items-center justify-center shrink-0">
              <Truck size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.picked_up}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Picked Up</div>
            </div>
          </div>

          <div className="stat-card stat-card--sky flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-light,#EAF5EB)]/80 text-[var(--brand-dark,#1A4A22)] flex items-center justify-center shrink-0">
              <TrendingUp size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.in_transit}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">In Transit</div>
            </div>
          </div>

          <div className="stat-card stat-card--emerald flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.delivered}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Delivered</div>
            </div>
          </div>

          <div className="stat-card stat-card--amber flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-light,#EAF5EB)]/80 text-[var(--brand-dark,#1A4A22)] flex items-center justify-center shrink-0">
              <Clock size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.pending}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Pending</div>
            </div>
          </div>

          <div className="stat-card stat-card--rose flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-rose-100/80 text-rose-700 flex items-center justify-center shrink-0">
              <XCircle size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.cancelled}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Cancelled</div>
            </div>
          </div>
        </div>

        {/* Cash reconciliation (spec 7.3: cash must be reconciled daily) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-6 pt-0 bg-gray-50/50 border-b border-gray-100">
          <div className="stat-card stat-card--amber flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-light,#EAF5EB)]/80 text-[var(--brand-dark,#1A4A22)] flex items-center justify-center shrink-0">
              <AlertTriangle size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.ndr}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Failed Attempts</div>
            </div>
          </div>
          <div className="stat-card stat-card--emerald flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
              <Banknote size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">
                ₹{report.cash_collected.toLocaleString('en-IN')}
              </div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Cash Collected</div>
            </div>
          </div>
          <div className="stat-card stat-card--rose flex items-center gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              report.cash_unreconciled > 0 ? 'bg-rose-100/80 text-rose-700' : 'bg-gray-100 text-gray-400'
            }`}>
              <Clock size={22} strokeWidth={2.5} />
            </div>
            <div>
              <div className={`text-3xl font-extrabold ${
                report.cash_unreconciled > 0 ? 'text-rose-700' : 'text-[#171A17]'
              }`}>
                ₹{report.cash_unreconciled.toLocaleString('en-IN')}
              </div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-0.5">Unreconciled</div>
            </div>
          </div>
        </div>

        {/* Financial P&L & Revenue Banner */}
        <div className="bg-gradient-to-r from-[var(--brand-primary,#2C6E35)] via-[var(--brand-primary,#2C6E35)] to-emerald-50 px-8 py-6 border-b border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] uppercase tracking-widest block">Executive Financial P&L</span>
              <span className="text-lg font-black text-gray-900">Day-End Financial Audit for {displayDate}</span>
            </div>
            <div className="text-right">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block">Gross Booked Revenue</span>
              <span className="text-2xl font-black text-[#2C6E35]">
                ₹{report.total_revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-[var(--brand-tint-border,#C6E6C9)]/80 text-xs">
            <div className="bg-white/80 p-3 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)]">
              <span className="text-gray-500 block font-medium">Net Revenue (excl. GST)</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.net_revenue ?? (report.total_revenue / 1.18)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)]">
              <span className="text-gray-500 block font-medium">GST Collected (18%)</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.gst_collected ?? (report.total_revenue - report.total_revenue / 1.18)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)]">
              <span className="text-gray-500 block font-medium">Linehaul Carrier Cost</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.carrier_costs ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)]">
              <span className="text-gray-500 block font-medium">Gross Profit & Margin</span>
              <span className="text-sm font-black text-emerald-700">
                ₹{(report.gross_profit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({report.gross_margin_percentage ?? 0}%)
              </span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)]">
              <span className="text-gray-500 block font-medium">Staff Incentives Accrued</span>
              <span className="text-sm font-black text-[var(--brand-dark,#1A4A22)]">₹{(report.staff_incentives ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 flex items-center justify-between text-xs font-bold text-gray-400 uppercase tracking-wider">
          <div>UniEx Courier Management System · Immutable Audit Ledger</div>
          <div>Confidential — Internal Use Only</div>
        </div>
      </div>
      )}
    </div>
  );
}
