'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, ShipmentAdminOut } from '@/lib/api';
import { Search, Loader2, DollarSign, CheckCircle, Clock, AlertCircle, RefreshCw, XCircle } from 'lucide-react';
import PageIntro from './PageIntro';

type PayStatus = 'all' | 'paid' | 'pending' | 'failed';

function resolvePaymentStatus(s: ShipmentAdminOut): 'paid' | 'pending' | 'failed' {
  if (s.payment_status === 'paid' || s.payment_status === 'success') return 'paid';
  if (s.payment_status === 'failed') return 'failed';
  if (s.status === 'delivered' || s.status === 'out_for_delivery') return 'paid';
  return 'pending';
}

export default function PaymentsSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [payFilter, setPayFilter] = useState<PayStatus>('all');

  const fetchShipments = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getShipments(0, 200);
      setShipments(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setShipments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  const withStatus = shipments.map(s => ({ ...s, _payStatus: resolvePaymentStatus(s) }));

  const filtered = withStatus.filter(s => {
    const matchesSearch =
      s.booking_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.user_email && s.user_email.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.sender_name && s.sender_name.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesPay = payFilter === 'all' || s._payStatus === payFilter;
    return matchesSearch && matchesPay;
  });

  const totalRevenue = shipments.reduce((acc, s) => acc + (s.total_price || 0), 0);
  const paidCount   = withStatus.filter(s => s._payStatus === 'paid').length;
  const pendingCount = withStatus.filter(s => s._payStatus === 'pending').length;
  const failedCount = withStatus.filter(s => s._payStatus === 'failed').length;

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  return (
    <div className="space-y-6">
      <PageIntro
        icon={DollarSign}
        title="Payments"
        description="Check payment status across shipments and spot which ones are paid, pending, or failed."
        stat={`${failedCount} failed`}
      />
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Payments</h2>
          <p className="text-sm text-gray-500 mt-1">Payment status and transaction overview for all shipments</p>
        </div>
        <button
          onClick={fetchShipments}
          className="flex items-center gap-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Revenue', value: fmtCurr(totalRevenue), icon: <DollarSign size={20} />, color: 'bg-blue-50 text-blue-600' },
          { label: 'Paid',          value: paidCount,             icon: <CheckCircle size={20} />, color: 'bg-green-50 text-green-600' },
          { label: 'Pending',       value: pendingCount,          icon: <Clock size={20} />,       color: 'bg-amber-50 text-amber-600' },
          { label: 'Failed',        value: failedCount,           icon: <XCircle size={20} />,     color: 'bg-red-50 text-red-600' },
        ].map(c => (
          <div key={c.label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex items-center gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${c.color}`}>
              {c.icon}
            </div>
            <div>
              <div className="text-2xl font-extrabold text-gray-900">{loading ? '—' : c.value}</div>
              <div className="text-xs font-semibold text-gray-500 mt-0.5">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
            <input
              type="text"
              placeholder="Search booking, customer, email..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center gap-2">
            {(['all', 'paid', 'pending', 'failed'] as PayStatus[]).map(f => (
              <button
                key={f}
                onClick={() => setPayFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                  payFilter === f
                    ? 'bg-blue-600 text-white'
                    : 'border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="m-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <AlertCircle size={15} className="flex-shrink-0" /> {error}
            </div>
            <button onClick={fetchShipments} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-10 flex justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600">
              <thead className="text-[10px] font-bold text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-3">Booking #</th>
                  <th className="px-6 py-3">Customer</th>
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3">Transaction Ref</th>
                  <th className="px-6 py-3">Mode</th>
                  <th className="px-6 py-3">Amount</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(s => (
                  <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 font-bold text-blue-600 whitespace-nowrap font-mono">{s.booking_number}</td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-900">{s.sender_name}</div>
                      <div className="text-xs text-gray-500">{s.user_email || 'Guest'}</div>
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500 whitespace-nowrap">
                      {new Date(s.created_at).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-gray-600 max-w-[160px] truncate">
                      {s.payment_id || s.razorpay_order_id || s.payment_reference || '—'}
                    </td>
                    <td className="px-6 py-4 text-xs font-semibold uppercase text-gray-500">
                      {s.payment_mode ? s.payment_mode.replace('_', ' ') : 'Online'}
                    </td>
                    <td className="px-6 py-4 font-bold text-gray-900">
                      {fmtCurr(s.total_price || 0)}
                    </td>
                    <td className="px-6 py-4">
                      {s._payStatus === 'paid' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-green-50 text-green-700">
                          <CheckCircle size={13} /> Paid
                        </span>
                      )}
                      {s._payStatus === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-amber-50 text-amber-700">
                          <Clock size={13} /> Pending
                        </span>
                      )}
                      {s._payStatus === 'failed' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-red-50 text-red-700">
                          <XCircle size={13} /> Failed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-gray-500 font-medium">
                      No payments found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {!loading && filtered.length > 0 && (
          <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-400 text-right">
            Showing {filtered.length} of {shipments.length} records
          </div>
        )}
      </div>
    </div>
  );
}
