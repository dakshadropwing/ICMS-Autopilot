'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  trackingApi,
  adminApi,
  carrierApi,
  ShipmentOut,
  AfterShipTrackingResponse,
  AfterShipRegisterResponse,
  AfterShipCheckpointEvent,
} from '@/lib/api';
import {
  Search,
  Loader2,
  MapPin,
  Package,
  CheckCircle,
  AlertTriangle,
  Radar,
  Plus,
  CheckCircle2,
  RefreshCw,
  X,
  ExternalLink,
  Radio,
  Globe,
  Zap,
  ArrowUpRight,
} from 'lucide-react';
import PageIntro from './PageIntro';

const TRACK_STEPS_ADMIN = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'awb_generated', 'vendor_allocated', 'manifested'] },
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

const getNextDefaultStatus = (currentStatus?: string): string => {
  if (!currentStatus) return 'received_hub';
  const nextMap: Record<string, string> = {
    booked: 'pickup_assigned',
    pending: 'pickup_assigned',
    confirmed: 'pickup_assigned',
    pickup_assigned: 'picked_up',
    picked_up: 'received_hub',
    received_hub: 'weight_verified',
    weight_verified: 'dispatched',
    awb_generated: 'dispatched',
    vendor_allocated: 'dispatched',
    manifested: 'dispatched',
    dispatched: 'in_transit',
    in_transit: 'customs_cleared',
    arrived_destination: 'customs_cleared',
    customs_cleared: 'out_for_delivery',
    out_for_delivery: 'delivered',
  };
  return nextMap[currentStatus] || currentStatus;
};

export default function TrackingSection({ initialQuery = '' }: { initialQuery?: string }) {
  const [awb, setAwb] = useState(initialQuery);
  const [shipment, setShipment] = useState<ShipmentOut | any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Manual Milestone Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [eventStatus, setEventStatus] = useState('received_hub');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // AfterShip Live Integration State
  const [aftershipLoading, setAftershipLoading] = useState(false);
  const [aftershipRegistering, setAftershipRegistering] = useState(false);
  const [aftershipData, setAftershipData] = useState<AfterShipTrackingResponse | null>(null);
  const [aftershipRegResult, setAftershipRegResult] = useState<AfterShipRegisterResponse | null>(null);
  const [showAfterShipPanel, setShowAfterShipPanel] = useState(false);

  const fetchAfterShipTracking = async (trackingNum?: string) => {
    const targetAwb = trackingNum || shipment?.carrier_awb || shipment?.awb_number || shipment?.booking_number;
    if (!targetAwb) return;
    setAftershipLoading(true);
    setMsg(null);
    try {
      const res = await carrierApi.getAfterShipTracking(targetAwb);
      setAftershipData(res);
      setShowAfterShipPanel(true);
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to fetch AfterShip checkpoints.' });
    } finally {
      setAftershipLoading(false);
    }
  };

  const registerWithAfterShip = async () => {
    if (!shipment?.id) return;
    setAftershipRegistering(true);
    setMsg(null);
    try {
      const res = await carrierApi.registerAfterShip(shipment.id);
      setAftershipRegResult(res);
      setMsg({ type: 'success', text: `Consignment registered with AfterShip (${res.tracking_number})!` });
      setShowAfterShipPanel(true);
      fetchAfterShipTracking(res.tracking_number);
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to register consignment with AfterShip.' });
    } finally {
      setAftershipRegistering(false);
    }
  };

  const runSearch = useCallback(async (query: string) => {
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    setMsg(null);
    try {
      const data = await trackingApi.get(query.trim());
      setShipment(data);
      if (data) {
        setEventLocation((data as any).receiver_city || (data as any).destination_city || (data as any).receiver_country || '');
        setEventStatus(getNextDefaultStatus((data as any).status));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tracking information not found.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialQuery) return;
    setAwb(initialQuery);
    runSearch(initialQuery);
  }, [initialQuery, runSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(awb);
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipment?.id && !shipment?.booking_number) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const shipmentId = shipment.id || shipment.booking_number;
      await adminApi.addTracking(shipmentId, {
        status: eventStatus,
        location: eventLocation.trim() || undefined,
        description: eventDesc.trim() || undefined,
      });
      setMsg({ type: 'success', text: 'Tracking milestone added successfully!' });
      setShowAddModal(false);
      setEventDesc('');
      // Reload fresh tracking data
      runSearch(shipment.booking_number || awb);
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to record tracking milestone.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="crm-smooth max-w-4xl mx-auto flex flex-col gap-5">
      <PageIntro
        icon={Radar}
        title="Track Shipment"
        description="Look up a shipment by AWB or booking number and update checkpoints"
      />

      {/* ── Search bar ────────────────────────────────────────── */}
      <form onSubmit={handleSearch} className="relative max-w-2xl mx-auto animate-in">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
        <input 
          type="text"
          value={awb}
          onChange={e => setAwb(e.target.value)}
          placeholder="Enter AWB Number (e.g. AWB-260920-123456)…"
          className="premium-bezel w-full pl-12 pr-28 py-3.5 text-base focus:border-[var(--brand-hover)] focus:ring-4 focus:ring-[var(--brand-hover)] outline-none transition-all"
        />
        <button 
          type="submit"
          disabled={loading || !awb.trim()}
          className="absolute right-2 top-1/2 -translate-y-1/2 btn-primary px-5 py-2 rounded-xl cursor-pointer"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : 'Track'}
        </button>
      </form>

      {error && (
        <div className="alert alert-error text-center animate-in">{error}</div>
      )}

      {msg && (
        <div className={`p-4 rounded-xl text-xs font-bold ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-200' : 'bg-red-50 dark:bg-red-500/15 text-red-800 border border-red-200'
        }`}>
          {msg.text}
        </div>
      )}

      {shipment && (
        <div className="premium-bezel mt-4 animate-in overflow-hidden">
          {/* Header */}
          <div className="p-5 border-b border-gray-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-gray-50 to-white">
            <div>
              <div className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1">Booking</div>
              <div className="text-lg font-bold cell-mono" style={{ color: 'var(--brand-primary)' }}>{shipment.booking_number}</div>
            </div>
            <div className="flex items-center gap-3">
              {shipment.awb_number && (
                <div className="text-right">
                  <div className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1">AWB</div>
                  <div className="text-base font-bold text-gray-900 dark:text-white">{shipment.awb_number}</div>
                </div>
              )}
              {shipment.carrier_awb && (
                <div className="text-right">
                  <div className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-1">Carrier AWB</div>
                  <div className="text-base font-bold text-blue-600 cell-mono">{shipment.carrier_awb}</div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowAfterShipPanel((prev: boolean) => !prev);
                  if (!aftershipData) fetchAfterShipTracking();
                }}
                disabled={aftershipLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FF5A00] hover:bg-[#e04f00] text-white text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer disabled:opacity-50"
                title="View live multi-carrier tracking via AfterShip"
              >
                {aftershipLoading ? <RefreshCw size={13} className="animate-spin" /> : <Globe size={13} />}
                <span>AfterShip</span>
              </button>
              <button
                onClick={() => {
                  if (shipment?.status) {
                    setEventStatus(getNextDefaultStatus(shipment.status));
                  }
                  setShowAddModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer"
              >
                <Plus size={14} /> Add Milestone
              </button>
            </div>
          </div>

          <div className="p-6">
            {/* Milestone bar */}
            <div className="bg-[var(--brand-light)]/50 border border-[var(--brand-hover)] rounded-xl p-4 mb-6">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider">Delivery Milestones</h4>
                <span className="badge badge-blue">
                  {shipment.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {TRACK_STEPS_ADMIN.map((st, i) => {
                  const stepIdx = getAdminTrackStepIdx(shipment.status);
                  const isDone = i < stepIdx;
                  const isCur = i === stepIdx;
                  return (
                    <div
                      key={st.label}
                      className={`p-2 rounded-lg border text-center transition-all ${
                        isCur
                          ? 'border-[var(--brand-hover)] bg-[var(--brand-light)] text-[var(--brand-hover)] font-bold ring-1 ring-[var(--brand-hover)]'
                          : isDone
                          ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                          : 'border-gray-200 dark:border-white/10 bg-[var(--bg-card)] text-gray-400 dark:text-slate-500 opacity-50'
                      }`}
                    >
                      <div className="flex justify-center mb-1">
                        {isDone ? (
                          <CheckCircle size={14} className="text-emerald-600" />
                        ) : (
                          <div className={`w-3 h-3 rounded-full border-2 ${isCur ? 'border-[var(--brand-hover)] bg-[var(--bg-card)] ring-2 ring-[var(--brand-hover)]' : 'border-gray-300 dark:border-white/15'}`} />
                        )}
                      </div>
                      <p className="text-[10px] leading-tight">{st.label}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── AfterShip Multi-Carrier Live Telemetry Card ── */}
            {(showAfterShipPanel || aftershipData || shipment.carrier_awb) && (
              <div className="border border-orange-200/90 bg-gradient-to-r from-orange-50/70 via-amber-50/40 to-white rounded-xl p-4 mb-6 shadow-2xs animate-in">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3 pb-3 border-b border-orange-200/60">
                  <div className="flex items-center gap-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-[#FF5A00] text-white text-[11px] font-black uppercase tracking-wider shadow-2xs">
                      AfterShip
                    </span>
                    <div>
                      <span className="text-xs font-bold text-gray-900 dark:text-white">
                        Universal Carrier Telemetry
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-slate-400 ml-2 font-medium">
                        Carrier: {shipment.courier_name || 'Global Courier'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {aftershipData?.events && aftershipData.events.length > 0 && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100/70 dark:bg-emerald-500/20 px-2 py-0.5 rounded-md">
                        {aftershipData.events_count} Checkpoints
                      </span>
                    )}
                    {shipment.id && (
                      <button
                        type="button"
                        onClick={registerWithAfterShip}
                        disabled={aftershipRegistering}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] hover:bg-orange-50 dark:bg-orange-500/15 border border-orange-200 text-[#FF5A00] text-xs font-bold rounded-lg transition-all cursor-pointer disabled:opacity-50"
                        title="Register consignment with AfterShip global tracker"
                      >
                        {aftershipRegistering ? <RefreshCw size={12} className="animate-spin" /> : <Zap size={12} />}
                        Register AWB
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => fetchAfterShipTracking()}
                      disabled={aftershipLoading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FF5A00] hover:bg-[#e04f00] text-white text-xs font-bold rounded-lg transition-all cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={aftershipLoading ? 'animate-spin' : ''} />
                      Refresh Checkpoints
                    </button>
                    <a
                      href={`https://track.aftership.com/auto/${shipment.carrier_awb || shipment.awb_number || shipment.booking_number}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 text-xs font-bold rounded-lg transition-all"
                    >
                      <ExternalLink size={12} />
                      Public Track Page
                    </a>
                  </div>
                </div>

                {aftershipData && aftershipData.events && aftershipData.events.length > 0 ? (
                  <div className="space-y-2 mt-2">
                    <div className="text-[11px] font-bold text-gray-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                      <span>Live Checkpoints via Carrier Network</span>
                      <span className="text-gray-400 dark:text-slate-500 font-mono text-[10px]">AWB: {aftershipData.tracking_number}</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {aftershipData.events.map((evt: AfterShipCheckpointEvent, idx: number) => (
                        <div
                          key={evt.event_hash || idx}
                          className="p-2.5 bg-white dark:bg-[var(--bg-card)] rounded-lg border border-orange-100 shadow-2xs flex flex-col justify-between"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-gray-900 dark:text-white">
                              {evt.title || evt.raw_status}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black uppercase bg-orange-100 dark:bg-orange-500/15 text-orange-800">
                              {evt.canonical_status}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-600 dark:text-slate-400 mt-1 line-clamp-2">
                            {evt.description}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-gray-400 dark:text-slate-500 mt-2 pt-1 border-t border-gray-100 dark:border-white/10">
                            <span>{evt.location || 'Hub Gateway'}</span>
                            <span>{evt.timestamp ? new Date(evt.timestamp).toLocaleString('en-GB') : ''}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="py-2.5 text-center text-xs text-gray-500 dark:text-slate-400 flex items-center justify-center gap-2">
                    <Globe size={14} className="text-[#FF5A00]" />
                    <span>
                      Track this shipment on 1,000+ carriers via AfterShip. Click <strong className="text-gray-700 dark:text-slate-300">"Refresh Checkpoints"</strong> to pull live milestones.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Timeline */}
            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Package size={16} className="text-gray-400 dark:text-slate-500" /> Tracking Timeline
            </h3>

            {(() => {
              const events = (shipment as any).events || shipment.tracking_events || [];
              if (events.length === 0) {
                return <p className="text-gray-400 dark:text-slate-500 italic text-sm">No tracking events recorded yet.</p>;
              }
              return (
                <div className="space-y-6 relative before:absolute before:inset-0 before:ml-[1.4rem] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-gray-200 before:to-transparent">
                  {events.map((event: any, index: number) => {
                    const isLatest = index === events.length - 1;
                    return (
                      <div key={event.id || index} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                        <div className={`flex items-center justify-center w-10 h-10 rounded-full border-4 border-white dark:border-white/10 shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 shadow-sm ${isLatest ? 'bg-[var(--brand-primary)] text-white' : 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-slate-400'}`}>
                          {event.status === 'delivered' ? <CheckCircle size={16} /> :
                           event.status === 'exception' ? <AlertTriangle size={16} /> :
                           <MapPin size={16} />}
                        </div>
                        
                        <div className="premium-bezel w-[calc(100%-3.5rem)] md:w-[calc(50%-3rem)] p-3.5">
                          <div className="flex items-center justify-between mb-1">
                            <div className={`text-sm font-bold capitalize ${isLatest ? 'text-[var(--brand-hover)]' : 'text-gray-700 dark:text-slate-300'}`}>
                              {(event.title || event.status || '').replace(/_/g, ' ')}
                            </div>
                            {event.timestamp && (
                              <time className="text-xs font-medium text-gray-400 dark:text-slate-500">
                                {new Date(event.timestamp).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </time>
                            )}
                          </div>
                          {event.location && (
                            <div className="text-xs font-medium text-gray-500 dark:text-slate-400 flex items-center gap-1">
                              <MapPin size={12} className="text-gray-400 dark:text-slate-500" /> {event.location}
                            </div>
                          )}
                          {event.description && (
                            <div className="text-xs text-gray-500 dark:text-slate-400 mt-1.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 p-2 rounded-lg">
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

      {/* ── Modal for Adding Milestone ────────────────────────── */}
      {showAddModal && shipment && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="premium-bezel max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">Record Tracking Milestone</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 font-mono mt-0.5">{shipment.booking_number}</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600 dark:text-slate-400 p-1">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddMilestone} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Status Checkpoint *</label>
                <select
                  value={eventStatus}
                  onChange={e => setEventStatus(e.target.value)}
                  className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[var(--brand-primary)] outline-none"
                >
                  <optgroup label="Current Stage Note">
                    <option value={shipment.status}>
                      {shipment.status.replace(/_/g, ' ').toUpperCase()} (CURRENT STAGE NOTE)
                    </option>
                  </optgroup>
                  <optgroup label="Lifecycle Milestones">
                    {[
                      'pickup_assigned', 'picked_up', 'received_hub', 'weight_verified',
                      'awb_generated', 'vendor_allocated', 'manifested', 'dispatched', 'in_transit',
                      'arrived_destination', 'customs_cleared', 'out_for_delivery', 'delivered'
                    ].filter(st => st !== shipment.status).map(st => (
                      <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Exceptions / Special States">
                    {['on_hold', 'ndr', 'return_to_origin', 'cancelled'].filter(st => st !== shipment.status).map(st => (
                      <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Checkpoint Location</label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={e => setEventLocation(e.target.value)}
                  placeholder="e.g. London Heathrow Gateway / Mumbai Hub"
                  className="w-full border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-semibold focus:ring-2 focus:ring-[var(--brand-primary)] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Description / Remarks</label>
                <textarea
                  rows={3}
                  value={eventDesc}
                  onChange={e => setEventDesc(e.target.value)}
                  placeholder="e.g. Package arrived at distribution facility. Dispatched to local delivery vehicle."
                  className="w-full border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-[var(--brand-primary)] outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-400 rounded-xl text-xs font-bold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                >
                  {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>{submitting ? 'Recording…' : 'Record Checkpoint'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

