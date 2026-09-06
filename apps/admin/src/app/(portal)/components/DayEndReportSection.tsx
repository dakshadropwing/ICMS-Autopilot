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
        />
      </div>
      {/* Header - Hidden on Print */}
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h2 className="text-2xl font-extrabold text-[#171A17] tracking-tight">Day-End Report</h2>
          <p className="text-sm font-medium text-[#565C56] mt-1">Operational summary for a selected date</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-xl shadow-sm">
            <input 
              type="date" 
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="text-sm font-bold text-gray-700 outline-none"
            />
          </div>
          <button onClick={fetchReport} className="p-2.5 bg-white border border-gray-200 rounded-xl shadow-sm text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors">
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={handlePrint} className="flex items-center gap-2 px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl font-bold transition-colors shadow-sm">
            <Printer size={18} /> Print Report
          </button>
        </div>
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
            <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-md">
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
        <div className="h-0.5 w-full bg-blue-600"></div>

        {/* Stats Grid */}
        <div className="grid grid-cols-3">
          <div className="p-8 border-b border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
              <Package size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.total_bookings}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Total Bookings</div>
            </div>
          </div>

          <div className="p-8 border-b border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-purple-50 flex items-center justify-center text-purple-600">
              <Truck size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.picked_up}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Picked Up</div>
            </div>
          </div>

          <div className="p-8 border-b border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-500">
              <TrendingUp size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.in_transit}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">In Transit</div>
            </div>
          </div>

          <div className="p-8 border-b border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center text-green-600">
              <CheckCircle2 size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.delivered}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Delivered</div>
            </div>
          </div>

          <div className="p-8 border-b border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-500">
              <Clock size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.pending}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Pending</div>
            </div>
          </div>

          <div className="p-8 border-b border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center text-red-500">
              <XCircle size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.cancelled}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Cancelled</div>
            </div>
          </div>
        </div>

        {/* Cash reconciliation (spec 7.3: cash must be reconciled daily) */}
        <div className="grid grid-cols-3 border-b border-gray-100">
          <div className="p-8 border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-500">
              <AlertTriangle size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">{report.ndr}</div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Failed Attempts</div>
            </div>
          </div>
          <div className="p-8 border-r border-gray-100 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center text-green-600">
              <Banknote size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-extrabold text-[#171A17]">
                ₹{report.cash_collected.toLocaleString('en-IN')}
              </div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Cash Collected</div>
            </div>
          </div>
          <div className="p-8 flex items-center gap-4">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              report.cash_unreconciled > 0 ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-400'
            }`}>
              <Clock size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div className={`text-3xl font-extrabold ${
                report.cash_unreconciled > 0 ? 'text-red-600' : 'text-[#171A17]'
              }`}>
                ₹{report.cash_unreconciled.toLocaleString('en-IN')}
              </div>
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mt-1">Unreconciled</div>
            </div>
          </div>
        </div>

        {/* Financial P&L & Revenue Banner */}
        <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-emerald-50 px-8 py-6 border-b border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="text-xs font-bold text-blue-600 uppercase tracking-widest block">Executive Financial P&L</span>
              <span className="text-lg font-black text-gray-900">Day-End Financial Audit for {displayDate}</span>
            </div>
            <div className="text-right">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block">Gross Booked Revenue</span>
              <span className="text-2xl font-black text-[#2563EB]">
                ₹{report.total_revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-blue-100/80 text-xs">
            <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
              <span className="text-gray-500 block font-medium">Net Revenue (excl. GST)</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.net_revenue ?? (report.total_revenue / 1.18)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
              <span className="text-gray-500 block font-medium">GST Collected (18%)</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.gst_collected ?? (report.total_revenue - report.total_revenue / 1.18)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
              <span className="text-gray-500 block font-medium">Linehaul Carrier Cost</span>
              <span className="text-sm font-extrabold text-gray-900">₹{(report.carrier_costs ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
              <span className="text-gray-500 block font-medium">Gross Profit & Margin</span>
              <span className="text-sm font-black text-emerald-700">
                ₹{(report.gross_profit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({report.gross_margin_percentage ?? 0}%)
              </span>
            </div>
            <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
              <span className="text-gray-500 block font-medium">Staff Incentives Accrued</span>
              <span className="text-sm font-black text-indigo-700">₹{(report.staff_incentives ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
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
