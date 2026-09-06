'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { trackingApi, ShipmentOut } from '@/lib/api';
import { Search, Loader2, MapPin, Package, CheckCircle, AlertTriangle } from 'lucide-react';
import PageIntro from './PageIntro';

const TRACK_STEPS_ADMIN = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

function getAdminTrackStepIdx(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = TRACK_STEPS_ADMIN.length - 1; i >= 0; i--) {
    if (TRACK_STEPS_ADMIN[i].statuses.includes(s)) return i;
  }
  return 0;
}

export default function TrackingSection({ initialQuery = '' }: { initialQuery?: string }) {
  const [awb, setAwb] = useState(initialQuery);
  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = useCallback(async (query: string) => {
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    setShipment(null);
    try {
      setShipment(await trackingApi.get(query.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tracking information not found.');
    } finally {
      setLoading(false);
    }
  }, []);

  // The admin header has a search box that routes here; run its query on
  // arrival so the user does not have to retype what they just entered.
  useEffect(() => {
    if (!initialQuery) return;
    setAwb(initialQuery);
    runSearch(initialQuery);
  }, [initialQuery, runSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(awb);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <PageIntro
        icon={Search}
        title="Track Shipment"
        description="Look up a single shipment by AWB or booking number and see exactly which milestone it has reached."
      />
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold text-gray-900">Track Shipment</h2>
        <p className="text-gray-500 mt-2">Enter AWB or Booking Number</p>
      </div>

      <form onSubmit={handleSearch} className="relative max-w-2xl mx-auto">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
        <input 
          type="text"
          value={awb}
          onChange={e => setAwb(e.target.value)}
          placeholder="e.g. ICMS-2026..."
          className="w-full pl-12 pr-32 py-4 text-lg border-2 border-gray-200 rounded-2xl focus:border-blue-500 focus:ring-4 focus:ring-blue-50 outline-none transition-all shadow-sm"
        />
        <button 
          type="submit"
          disabled={loading || !awb.trim()}
          className="absolute right-2 top-1/2 -translate-y-1/2 bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : 'Track'}
        </button>
      </form>

      {error && (
        <div className="p-4 bg-red-50 text-red-600 rounded-xl font-medium text-center border border-red-100">
          {error}
        </div>
      )}

      {shipment && (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden mt-8">
          <div className="bg-gray-50 p-6 border-b border-gray-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-1">Booking Number</div>
              <div className="text-2xl font-bold text-blue-600">{shipment.booking_number}</div>
            </div>
            {shipment.awb_number && (
              <div className="text-right">
                <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-1">AWB Number</div>
                <div className="text-xl font-bold text-gray-900">{shipment.awb_number}</div>
              </div>
            )}
          </div>

          <div className="p-8">
            {/* 7-Step Delivery Milestone Timeline Bar */}
            <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-2xl p-5 mb-8">
              <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider mb-4 flex items-center justify-between">
                <span>Delivery Milestone Timeline</span>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                  Status: {shipment.status.replace(/_/g, ' ').toUpperCase()}
                </span>
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {TRACK_STEPS_ADMIN.map((st, i) => {
                  const stepIdx = getAdminTrackStepIdx(shipment.status);
                  const isDone = i < stepIdx;
                  const isCur = i === stepIdx;
                  return (
                    <div
                      key={st.label}
                      className={`p-2.5 rounded-xl border text-center transition-all ${
                        isCur
                          ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35] font-bold ring-1 ring-[#2C6E35] shadow-xs'
                          : isDone
                          ? 'border-emerald-200 bg-emerald-50 text-gray-800 font-semibold'
                          : 'border-gray-200 bg-white text-gray-400 font-normal opacity-60'
                      }`}
                    >
                      <div className="flex justify-center mb-1">
                        {isDone ? (
                          <CheckCircle size={15} className="text-[#2C6E35]" />
                        ) : (
                          <div className={`w-3.5 h-3.5 rounded-full border-2 ${isCur ? 'border-[#2C6E35] bg-white ring-2 ring-[#2C6E35]/30' : 'border-gray-300'}`} />
                        )}
                      </div>
                      <p className="text-[10px] leading-tight">{st.label}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
              <Package className="text-gray-400" /> Tracking Timeline
            </h3>

            {(() => {
              const events = (shipment as any).events || shipment.tracking_events || [];
              if (events.length === 0) {
                return <p className="text-gray-500 italic">No tracking events recorded yet.</p>;
              }
              return (
                <div className="space-y-8 relative before:absolute before:inset-0 before:ml-[1.4rem] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-gray-200 before:to-transparent">
                  {events.map((event: any, index: number) => {
                    const isLatest = index === events.length - 1;
                    return (
                      <div key={event.id || index} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                        <div className={`flex items-center justify-center w-12 h-12 rounded-full border-4 border-white shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 shadow-md ${isLatest ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
                          {event.status === 'delivered' ? <CheckCircle size={20} /> :
                           event.status === 'exception' ? <AlertTriangle size={20} /> :
                           <MapPin size={20} />}
                        </div>
                        
                        <div className="w-[calc(100%-4rem)] md:w-[calc(50%-3rem)] p-4 rounded-xl border border-gray-100 shadow-sm bg-white">
                          <div className="flex items-center justify-between mb-1">
                            <div className={`font-bold capitalize ${isLatest ? 'text-blue-600' : 'text-gray-700'}`}>
                              {(event.title || event.status || '').replace(/_/g, ' ')}
                            </div>
                            {event.timestamp && (
                              <time className="text-xs font-semibold text-gray-400">
                                {new Date(event.timestamp).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </time>
                            )}
                          </div>
                          {event.location && (
                            <div className="text-sm font-semibold text-gray-600 mb-1 flex items-center gap-1.5">
                              <MapPin size={14} className="text-gray-400" /> {event.location}
                            </div>
                          )}
                          {event.description && (
                            <div className="text-sm text-gray-500 mt-2 bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                              {event.description}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
