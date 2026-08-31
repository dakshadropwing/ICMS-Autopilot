'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, ShipmentAdminOut, documentsApi } from '@/lib/api';
import { Search, Loader2, Download, FileText } from 'lucide-react';

export default function InvoicesSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchShipments = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getShipments(0, 100);
      setShipments(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setShipments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await adminApi.getShipments(0, 100);
        if (isMounted) {
          setShipments(data || []);
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
          setShipments([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, []);

  const filtered = shipments.filter(s => 
    s.booking_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (s.user_email && s.user_email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const handleDownload = async (shipmentId: number, bookingNumber: string) => {
    try {
      setDownloadingId(shipmentId);
      await documentsApi.downloadInvoice(shipmentId, bookingNumber);
    } catch (err: any) {
      alert(err.message || 'Failed to download invoice');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Invoices</h2>
          <p className="text-sm text-gray-500 mt-1">Download and manage commercial invoices</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="p-4 border-b border-gray-200">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input 
              type="text" 
              placeholder="Search booking or customer..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {error && (
          <div className="p-4 m-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
            <span className="text-sm">{error}</span>
            <button onClick={fetchShipments} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 flex justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600">
              <thead className="text-xs font-bold text-gray-500 uppercase bg-gray-50">
                <tr>
                  <th className="px-6 py-4">Booking #</th>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Amount</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(s => (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-bold text-blue-600 whitespace-nowrap">{s.booking_number}</td>
                    <td className="px-6 py-4">
                      <div className="font-bold text-gray-900">{s.sender_name}</div>
                      <div className="text-xs text-gray-500">{s.user_email || 'Guest'}</div>
                    </td>
                    <td className="px-6 py-4 font-bold text-gray-900">
                      ₹{(s.total_price || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2.5 py-1 text-xs font-bold rounded-md bg-gray-100 text-gray-700 capitalize">
                        {s.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => handleDownload(s.id, s.booking_number)}
                        disabled={downloadingId === s.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold border border-blue-200 text-blue-600 rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                      >
                        {downloadingId === s.id ? (
                          <>
                            <Loader2 size={14} className="animate-spin" /> Downloading...
                          </>
                        ) : (
                          <>
                            <FileText size={14} /> Download PDF
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">No invoices found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
