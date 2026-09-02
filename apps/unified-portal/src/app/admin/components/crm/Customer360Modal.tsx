'use client';

import { useEffect, useState } from 'react';
import { crmApi, Customer360Data } from '@/lib/api';
import {
  User, Building, Phone, Mail, Package, ShieldCheck,
  DollarSign, Clock, MessageSquare, FileText, CheckCircle2,
  AlertCircle, X, RefreshCw, ChevronRight, Activity, HelpCircle
} from 'lucide-react';

interface Customer360ModalProps {
  customerId: number;
  onClose: () => void;
}

export default function Customer360Modal({ customerId, onClose }: Customer360ModalProps) {
  const [data, setData] = useState<Customer360Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'shipments' | 'activities' | 'quotes' | 'kyc' | 'tickets' | 'timeline'>('overview');

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await crmApi.getCustomer360(customerId);
        if (isMounted) {
          setData(res);
        }
      } catch (err) {
        if (isMounted) {
          setData(null);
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
  }, [customerId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-8 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-gray-100 pb-5">
          <div className="flex items-center space-x-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#171A17] to-[#2C6E35] text-white flex items-center justify-center font-black text-xl shadow-md">
              {data?.customer.full_name?.charAt(0) || 'C'}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-2xl font-black text-[#171A17]">{data?.customer.full_name || 'Customer 360'}</h3>
                {data?.customer.is_verified && (
                  <span className="p-1 bg-emerald-100 text-emerald-700 rounded-full" title="KYC Verified">
                    <ShieldCheck size={14} />
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-500 mt-1 flex items-center space-x-3">
                <span>{data?.customer.email}</span>
                <span>·</span>
                <span>{data?.customer.phone || 'No phone'}</span>
                <span>·</span>
                <span className="font-semibold text-gray-700 uppercase">Role: {data?.customer.role}</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={24} />
          </button>
        </div>

        {loading ? (
          <div className="py-20 text-center">
            <RefreshCw className="animate-spin mx-auto text-[#2C6E35]" size={28} />
            <p className="text-xs text-gray-500 mt-2 font-semibold">Aggregating Customer 360 records...</p>
          </div>
        ) : data ? (
          <>
            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-gray-50 p-4 rounded-2xl">
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400">Total Bookings</span>
                <div className="text-xl font-black text-[#171A17] mt-0.5">{data.payments_summary.total_shipments}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400">Delivered</span>
                <div className="text-xl font-black text-emerald-600 mt-0.5">{data.payments_summary.delivered_shipments}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400">Lifetime Revenue</span>
                <div className="text-xl font-black text-[#2C6E35] mt-0.5">₹{data.payments_summary.total_spent_inr.toLocaleString()}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400">Open Tickets</span>
                <div className="text-xl font-black text-blue-600 mt-0.5">
                  {data.support_tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length}
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-gray-100 gap-2 overflow-x-auto pb-1">
              {[
                { id: 'overview', label: 'Overview' },
                { id: 'shipments', label: `Shipments (${data.shipments.length})` },
                { id: 'quotes', label: `Quotes (${data.quotes.length})` },
                { id: 'activities', label: `CRM Activities (${data.crm_activities.length})` },
                { id: 'kyc', label: `KYC (${data.kyc_documents.length})` },
                { id: 'tickets', label: `Support (${data.support_tickets.length})` },
                { id: 'timeline', label: 'Unified Timeline' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    activeTab === tab.id
                      ? 'bg-[#2C6E35] text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Contents */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                <h4 className="font-bold text-sm text-[#171A17]">Recent Shipments</h4>
                <div className="space-y-2">
                  {data.shipments.slice(0, 3).map((s) => (
                    <div key={s.id} className="p-3 bg-gray-50 rounded-xl flex justify-between items-center text-xs">
                      <div>
                        <span className="font-bold text-gray-800">#{s.booking_number}</span>
                        <span className="text-gray-500 ml-2">to {s.receiver_country} ({s.actual_weight} kg)</span>
                      </div>
                      <div className="flex items-center space-x-3">
                        <span className="font-bold text-[#171A17]">₹{s.total_price?.toLocaleString()}</span>
                        <span className="px-2 py-0.5 bg-white border border-gray-200 rounded font-semibold">{s.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'shipments' && (
              <div className="space-y-2">
                {data.shipments.length > 0 ? (
                  data.shipments.map((s) => (
                    <div key={s.id} className="p-4 bg-gray-50 rounded-2xl flex justify-between items-center text-xs border border-gray-100">
                      <div>
                        <div className="font-bold text-sm text-[#171A17]">#{s.booking_number}</div>
                        <div className="text-gray-500 mt-0.5">Receiver: {s.receiver_name} · Destination: {s.receiver_country}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-sm text-[#2C6E35]">₹{s.total_price?.toLocaleString()}</div>
                        <span className="px-2 py-0.5 bg-white rounded font-bold text-[10px] uppercase border border-gray-200 mt-1 inline-block">
                          {s.status}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 italic py-6 text-center">No shipments booked yet.</p>
                )}
              </div>
            )}

            {activeTab === 'quotes' && (
              <div className="space-y-2">
                {data.quotes.length > 0 ? (
                  data.quotes.map((q) => (
                    <div key={q.id} className="p-4 bg-gray-50 rounded-2xl flex justify-between items-center text-xs border border-gray-100">
                      <div>
                        <div className="font-bold text-sm text-[#171A17]">#{q.quote_number}</div>
                        <div className="text-gray-500 mt-0.5">Destination: {q.destination_country}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-sm text-[#2C6E35]">₹{q.final_total?.toLocaleString()}</div>
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-bold text-[10px] uppercase mt-1 inline-block">
                          {q.status}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 italic py-6 text-center">No quotations generated.</p>
                )}
              </div>
            )}

            {activeTab === 'timeline' && (
              <div className="space-y-3 relative pl-4 before:absolute before:left-1 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200">
                {data.timeline.map((event, idx) => (
                  <div key={idx} className="relative pl-6">
                    <div className="absolute left-0 top-1 w-2.5 h-2.5 rounded-full bg-[#2C6E35] border-2 border-white shadow-xs" />
                    <div className="bg-gray-50 p-3 rounded-xl border border-gray-100 text-xs">
                      <div className="flex justify-between items-center text-gray-400 mb-0.5">
                        <span className="font-bold text-gray-700">{event.title}</span>
                        <span>{event.timestamp ? new Date(event.timestamp).toLocaleString() : ''}</span>
                      </div>
                      <p className="text-gray-600">{event.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
