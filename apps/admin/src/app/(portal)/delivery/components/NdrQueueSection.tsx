'use client';

import React, { useState, useEffect } from 'react';
import {
  AlertTriangle, RefreshCw, Calendar, Phone, MapPin, Truck,
  ArrowRight, CheckCircle2, RotateCcw, Edit, X, Loader2, User,
  HelpCircle, ChevronRight, ShieldAlert
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { ndrApi, type NdrQueueItem, type NdrResolvePayload } from '@uniex/api-client';

interface NdrQueueSectionProps {
  onNotify?: (message: string, tone: 'ok' | 'error') => void;
}

export default function NdrQueueSection({ onNotify }: NdrQueueSectionProps) {
  const [items, setItems] = useState<NdrQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterReason, setFilterReason] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Resolve modal state
  const [selectedItem, setSelectedItem] = useState<NdrQueueItem | null>(null);
  const [actionType, setActionType] = useState<'reschedule' | 'update_address' | 'return_to_origin'>('reschedule');
  const [rescheduleDate, setRescheduleDate] = useState<string>('');
  const [alternatePhone, setAlternatePhone] = useState<string>('');
  const [alternateAddress, setAlternateAddress] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [resolving, setResolving] = useState<boolean>(false);

  const fetchQueue = async () => {
    setLoading(true);
    try {
      const data = await ndrApi.getQueue();
      setItems(data);
    } catch (err: unknown) {
      console.error('Failed to load NDR queue:', err);
      onNotify?.(err instanceof Error ? err.message : 'Failed to fetch NDR exceptions', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();
  }, []);

  const openResolveModal = (item: NdrQueueItem, defaultAction: 'reschedule' | 'update_address' | 'return_to_origin') => {
    setSelectedItem(item);
    setActionType(defaultAction);
    setRescheduleDate(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    setAlternatePhone(item.receiver_phone || '');
    setAlternateAddress(item.receiver_address || '');
    setRemarks('');
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    setResolving(true);
    try {
      const payload: NdrResolvePayload = {
        action: actionType,
        remarks: remarks.trim() || undefined,
      };
      if (actionType === 'reschedule') {
        payload.rescheduled_date = rescheduleDate;
      } else if (actionType === 'update_address') {
        payload.alternate_address = alternateAddress.trim();
        payload.alternate_phone = alternatePhone.trim();
      }
      
      const res = await ndrApi.resolve(selectedItem.shipment_id, payload);
      onNotify?.(res.message || 'NDR resolution recorded.', 'ok');
      setSelectedItem(null);
      await fetchQueue();
    } catch (err: unknown) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to resolve NDR incident.', 'error');
    } finally {
      setResolving(false);
    }
  };

  const filteredItems = items.filter((item) => {
    if (filterReason !== 'all' && item.latest_reason !== filterReason) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchBooking = item.booking_number.toLowerCase().includes(q);
      const matchAwb = item.awb_number?.toLowerCase().includes(q);
      const matchReceiver = item.receiver_name.toLowerCase().includes(q);
      const matchPhone = item.receiver_phone?.toLowerCase().includes(q);
      return matchBooking || matchAwb || matchReceiver || matchPhone;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Search & Filter Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
        <div className="flex items-center gap-2 flex-1">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by AWB, Consignee name, or phone…"
            className="w-full max-w-sm px-3 py-1.5 text-xs bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-lg outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-[var(--text-primary)]"
          />
          <select
            value={filterReason}
            onChange={(e) => setFilterReason(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-lg outline-none text-[var(--text-primary)] font-medium"
          >
            <option value="all">All NDR Reasons</option>
            <option value="customer_unavailable">Customer Unavailable</option>
            <option value="wrong_address">Wrong Address / Incomplete</option>
            <option value="phone_unreachable">Phone Unreachable</option>
            <option value="customer_refused">Customer Refused Delivery</option>
            <option value="payment_issue">COD / Payment Issue</option>
            <option value="customs_issue">Customs Clearance Hold</option>
            <option value="other">Other Exceptions</option>
          </select>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={fetchQueue}
          disabled={loading}
          className="btn-compact h-8 px-3 text-xs font-semibold gap-1.5 self-end sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Queue ({items.length})</span>
        </Button>
      </div>

      {/* NDR Queue Table */}
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 size={20} className="animate-spin text-[var(--brand-primary)]" />
          <span>Querying active NDR exceptions…</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-8 text-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
          <CheckCircle2 size={32} className="mx-auto text-emerald-500 mb-2 opacity-80" />
          <div className="text-xs font-bold text-[var(--text-primary)]">No Active NDR Exceptions</div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            All parcel delivery attempts are either completed or currently in dispatch.
          </div>
        </div>
      ) : (
        <div className="border border-[var(--border-soft)] rounded-xl overflow-hidden bg-[var(--bg-card)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)] text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-4">Shipment / AWB</th>
                  <th className="py-2.5 px-4">Consignee & Contact</th>
                  <th className="py-2.5 px-4">NDR Reason</th>
                  <th className="py-2.5 px-4">Attempts</th>
                  <th className="py-2.5 px-4">Rider Remarks</th>
                  <th className="py-2.5 px-4 text-right">Resolution Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {filteredItems.map((item) => (
                  <tr key={item.shipment_id} className="hover:bg-[var(--bg-surface)]/50 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-[var(--text-primary)]">
                      <div>{item.booking_number}</div>
                      {item.awb_number && (
                        <div className="text-[10px] text-[var(--text-muted)] font-normal">{item.awb_number}</div>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-bold text-[var(--text-primary)]">{item.receiver_name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                        <Phone size={10} />
                        <span>{item.receiver_phone || 'No phone'}</span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate max-w-xs mt-0.5">
                        {item.receiver_city}, {item.receiver_country}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 capitalize">
                        {item.latest_reason.replace(/_/g, ' ')}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.total_attempts >= 3
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 font-extrabold'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      }`}>
                        Attempt {item.total_attempts} of 3
                      </span>
                    </td>

                    <td className="py-3 px-4 text-[11px] text-[var(--text-secondary)] max-w-xs">
                      {item.rider_remarks || 'No remarks provided by rider'}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openResolveModal(item, 'reschedule')}
                          className="btn-compact h-7 px-2.5 text-[11px] font-semibold gap-1"
                        >
                          <Calendar size={11} />
                          <span>Reschedule</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openResolveModal(item, 'update_address')}
                          className="btn-compact h-7 px-2.5 text-[11px] font-semibold gap-1"
                        >
                          <Edit size={11} />
                          <span>Re-address</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openResolveModal(item, 'return_to_origin')}
                          className="btn-compact h-7 px-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <RotateCcw size={11} />
                          <span>RTO</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NDR Resolution Action Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-lg bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-soft)]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <ShieldAlert size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">NDR Resolution Action</h3>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">Consignment #{selectedItem.booking_number}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleResolveSubmit} className="p-6 space-y-4">
              {/* Action Selector */}
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Resolution Pathway</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setActionType('reschedule')}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border text-center transition-all ${
                      actionType === 'reschedule'
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                        : 'border-[var(--border-soft)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionType('update_address')}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border text-center transition-all ${
                      actionType === 'update_address'
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                        : 'border-[var(--border-soft)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Update Address
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionType('return_to_origin')}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border text-center transition-all ${
                      actionType === 'return_to_origin'
                        ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : 'border-[var(--border-soft)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Authorize RTO
                  </button>
                </div>
              </div>

              {actionType === 'reschedule' && (
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Next Delivery Attempt Date</label>
                  <input
                    type="date"
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl outline-none text-[var(--text-primary)] font-medium"
                  />
                </div>
              )}

              {actionType === 'update_address' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Alternate Contact Number</label>
                    <input
                      type="tel"
                      value={alternatePhone}
                      onChange={(e) => setAlternatePhone(e.target.value)}
                      placeholder="+91..."
                      className="w-full px-3 py-2 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl outline-none text-[var(--text-primary)] font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Updated Delivery Address</label>
                    <textarea
                      rows={2}
                      value={alternateAddress}
                      onChange={(e) => setAlternateAddress(e.target.value)}
                      required
                      placeholder="Enter new street address, apartment, or landmark..."
                      className="w-full px-3 py-2 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl outline-none text-[var(--text-primary)] font-medium"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Resolution Notes & Escalation Log</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Customer spoken to on phone; requested delivery between 2-4 PM tomorrow..."
                  className="w-full px-3 py-2 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl outline-none text-[var(--text-primary)] font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-soft)]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedItem(null)}
                  disabled={resolving}
                  className="btn-compact h-9 px-4 text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={actionType === 'return_to_origin' ? 'danger' : 'primary'}
                  disabled={resolving}
                  className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                >
                  {resolving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>{resolving ? 'Applying Resolution…' : 'Confirm Resolution'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
