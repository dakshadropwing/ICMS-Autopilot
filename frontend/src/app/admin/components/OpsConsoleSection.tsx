'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, ShipmentAdminOut } from '@/lib/api';
import { Search, Loader2, MapPin, ChevronDown, RefreshCw } from 'lucide-react';

export default function OpsConsoleSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modals state
  const [awbModal, setAwbModal] = useState<number | null>(null);
  const [awbValue, setAwbValue] = useState('');
  const [eventModal, setEventModal] = useState<number | null>(null);
  const [eventStatus, setEventStatus] = useState('in_transit');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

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
    (s.booking_number && s.booking_number.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (s.awb_number && s.awb_number.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleSetAwb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awbModal || !awbValue.trim()) return;
    setSubmitting(true);
    try {
      await adminApi.setAWB(awbModal, { awb_number: awbValue });
      setAwbModal(null);
      setAwbValue('');
      fetchShipments();
    } catch (err) {
      alert('Failed to set AWB');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventModal) return;
    setSubmitting(true);
    try {
      await adminApi.addTracking(eventModal, {
        status: eventStatus,
        location: eventLocation,
        description: eventDesc
      });
      setEventModal(null);
      setEventLocation('');
      setEventDesc('');
      fetchShipments();
    } catch (err) {
      alert('Failed to add tracking event');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'booked': return 'bg-[#F3E8FF] text-[#7E22CE]';
      case 'delivered': return 'bg-[#DCFCE7] text-[#166534]';
      case 'confirmed': return 'bg-[#E0F2FE] text-[#0369A1]';
      case 'pending': return 'bg-orange-100 text-orange-700';
      case 'cancelled': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-[#171A17] tracking-tight">Operations</h2>
          <p className="text-sm font-medium text-[#565C56] mt-1">Manage AWB numbers and tracking events</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-between w-40 px-4 py-2.5 bg-white border border-gray-200 rounded-xl shadow-[0_2px_8px_-4px_rgba(0,0,0,0.05)] cursor-pointer hover:bg-gray-50 transition-colors">
            <span className="text-sm font-bold text-gray-700">All Statuses</span>
            <ChevronDown size={16} className="text-gray-400" />
          </div>
          <button onClick={fetchShipments} className="p-2.5 bg-white border border-gray-200 rounded-xl shadow-[0_2px_8px_-4px_rgba(0,0,0,0.05)] text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors">
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-[0_2px_12px_-4px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input 
              type="text" 
              placeholder="Search booking / AWB..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all placeholder:text-gray-400 placeholder:font-medium"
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

        {loading && shipments.length === 0 ? (
          <div className="p-12 flex justify-center text-gray-400"><Loader2 className="animate-spin w-8 h-8" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-white border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Booking #</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">AWB</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Route</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Handover & Cash</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">WhatsApp</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(s => (
                  <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-5 text-sm font-bold text-[#2563EB]">{s.booking_number || '—'}</td>
                    <td className="px-6 py-5 text-sm font-semibold text-gray-700">{s.awb_number || '—'}</td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#565C56]">
                        <MapPin size={14} className="text-gray-400 shrink-0" />
                        <span className="truncate max-w-[120px]">{s.sender_city}</span>
                        <span className="text-gray-300 mx-1">→</span>
                        <span className="truncate max-w-[120px]">{s.receiver_city || s.receiver_country}</span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <span className={`inline-flex px-3 py-1 text-[11px] font-bold rounded-full capitalize tracking-wide ${getStatusColor(s.status)}`}>
                        {s.status ? s.status.replace('_', ' ') : 'Unknown'}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md w-max border ${
                          s.is_pickup_otp_verified
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-gray-100 text-gray-600 border-gray-200'
                        }`}>
                          {s.is_pickup_otp_verified ? '✓ Handover Verified' : 'OTP Pending'}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md w-max border ${
                          s.payment_status === 'paid' || s.payment_status === 'cash_collected'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {s.payment_status === 'cash_collected' ? 'Cash Collected' : s.payment_status === 'paid' ? 'Paid Online' : 'Payment Pending'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <span className={`inline-flex items-center px-2.5 py-0.5 text-[10px] font-bold rounded-full border ${
                        s.whatsapp_pickup_status === 'SENT'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : s.whatsapp_pickup_status === 'FAILED'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-gray-100 text-gray-500 border-gray-200'
                      }`}>
                        {s.whatsapp_pickup_status === 'SENT' ? 'Sent' : s.whatsapp_pickup_status === 'FAILED' ? 'Failed' : 'Not Configured'}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                        <button onClick={() => setAwbModal(s.id)} className="px-3 py-1.5 text-xs font-bold border border-[#BFDBFE] text-[#2563EB] rounded-lg hover:bg-blue-50 transition-colors shadow-sm">
                          AWB
                        </button>
                        <button onClick={() => setEventModal(s.id)} className="px-3 py-1.5 text-xs font-bold border border-[#BBF7D0] text-[#16A34A] rounded-lg hover:bg-green-50 transition-colors shadow-sm">
                          Event
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-gray-500 font-medium">No bookings found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Set AWB Modal */}
      {awbModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 transform transition-all">
            <h3 className="text-xl font-bold text-gray-900 mb-6">Update AWB</h3>
            <form onSubmit={handleSetAwb}>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">AWB Number</label>
                  <input 
                    type="text" 
                    required 
                    value={awbValue} 
                    onChange={e => setAwbValue(e.target.value)} 
                    placeholder="e.g. 1234567890" 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-semibold" 
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-8">
                <button type="button" onClick={() => setAwbModal(null)} className="px-5 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl font-bold transition-colors">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl font-bold disabled:opacity-50 transition-colors shadow-sm">
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : 'Save AWB'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Event Modal */}
      {eventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 transform transition-all">
            <h3 className="text-xl font-bold text-gray-900 mb-6">Add Tracking Event</h3>
            <form onSubmit={handleAddEvent}>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Status</label>
                  <select 
                    value={eventStatus} 
                    onChange={e => setEventStatus(e.target.value)} 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-semibold bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="booked">Booked</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="picked_up">Picked Up</option>
                    <option value="in_transit">In Transit</option>
                    <option value="out_for_delivery">Out For Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Location</label>
                  <input 
                    type="text" 
                    value={eventLocation} 
                    onChange={e => setEventLocation(e.target.value)} 
                    placeholder="e.g. Dubai Hub" 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-semibold" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Description</label>
                  <textarea 
                    value={eventDesc} 
                    onChange={e => setEventDesc(e.target.value)} 
                    placeholder="Add details about this event..." 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-medium resize-none" 
                    rows={3}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-8">
                <button type="button" onClick={() => setEventModal(null)} className="px-5 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl font-bold transition-colors">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 bg-[#16A34A] hover:bg-green-700 text-white rounded-xl font-bold disabled:opacity-50 transition-colors shadow-sm">
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
