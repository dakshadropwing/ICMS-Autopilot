'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, DayEndReport } from '@/lib/api';
import { Calendar, RefreshCw, Printer, Package, Truck, TrendingUp, CheckCircle2, Clock, XCircle, AlertCircle, AlertTriangle, Banknote } from 'lucide-react';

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

        {/* Revenue Banner */}
        <div className="bg-[#EEF2FF] px-8 py-5 flex items-center justify-between border-b border-gray-100">
          <div className="text-sm font-bold text-[#2563EB]">
            Booked Revenue for {date}
          </div>
          <div className="text-2xl font-extrabold text-[#2563EB]">
            ₹{report.total_revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>

        {/* Shipment Data Area */}
        <div className="p-16 text-center text-gray-500 font-semibold border-b border-gray-100">
          {report.total_bookings === 0 ? (
            <p>No shipments found for {date}.</p>
          ) : (
            <p>Shipment data is omitted in this summary view.</p>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 flex items-center justify-between text-xs font-bold text-gray-400 uppercase tracking-wider">
          <div>UniEx Courier Management System</div>
          <div>Confidential — Internal Use Only</div>
        </div>
      </div>
      )}
    </div>
  );
}
