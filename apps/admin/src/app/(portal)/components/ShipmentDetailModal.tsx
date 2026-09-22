'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { 
  AdminShipment, 
  adminApi, 
  documentsApi 
} from '@/lib/api';
import { formatDateTime } from '@uniex/api-client';
import {
  X,
  Package,
  MapPin,
  User,
  Phone,
  Mail,
  Calendar,
  CreditCard,
  Truck,
  Scale,
  DollarSign,
  Clock,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Plus,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  Globe,
  Tag,
  Printer,
  Navigation,
  Box,
  FileArchive,
  Download,
  Edit,
  Pencil,
  Check,
  Loader2,
  Receipt,
  Plane,
  IdCard,
} from 'lucide-react';

interface ShipmentDetailModalProps {
  shipment: AdminShipment | any;
  onClose: () => void;
  onRefresh: () => void;
}

const ADMIN_TRACKING_STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'awb_generated', 'vendor_allocated', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

const VALID_TRANSITION_MAP: Record<string, string[]> = {
  booked: ['pickup_assigned', 'picked_up', 'cancelled'],
  pending: ['pickup_assigned', 'picked_up', 'booked', 'cancelled'],
  confirmed: ['pickup_assigned', 'picked_up', 'cancelled'],
  pickup_assigned: ['picked_up', 'received_hub', 'weight_verified', 'ndr', 'on_hold', 'cancelled'],
  assigned: ['picked_up', 'received_hub', 'weight_verified', 'ndr', 'on_hold', 'cancelled'],
  picked_up: ['received_hub', 'weight_verified', 'on_hold', 'ndr', 'cancelled'],
  received_hub: ['weight_verified', 'awb_generated', 'manifested', 'dispatched', 'in_transit', 'on_hold', 'cancelled'],
  weight_verified: ['awb_generated', 'manifested', 'dispatched', 'in_transit', 'received_hub', 'on_hold', 'cancelled'],
  awb_generated: ['manifested', 'dispatched', 'in_transit', 'on_hold', 'cancelled'],
  manifested: ['dispatched', 'in_transit', 'on_hold', 'cancelled'],
  dispatched: ['in_transit', 'arrived_destination', 'customs_cleared', 'on_hold', 'cancelled'],
  in_transit: ['arrived_destination', 'customs_cleared', 'out_for_delivery', 'on_hold', 'cancelled'],
  arrived_destination: ['customs_cleared', 'out_for_delivery', 'on_hold', 'cancelled'],
  customs_cleared: ['out_for_delivery', 'delivered', 'ndr', 'on_hold', 'cancelled'],
  out_for_delivery: ['delivered', 'ndr', 'return_to_origin', 'on_hold'],
  ndr: ['out_for_delivery', 'return_to_origin', 'on_hold', 'cancelled'],
  on_hold: ['pickup_assigned', 'picked_up', 'received_hub', 'weight_verified', 'awb_generated', 'manifested', 'dispatched', 'in_transit', 'arrived_destination', 'customs_cleared', 'out_for_delivery', 'delivered', 'cancelled'],
  delivered: [],
  return_to_origin: [],
  cancelled: [],
};

const STATUS_LABELS: Record<string, string> = {
  booked: '1. Booked',
  pickup_assigned: '2. Pickup Assigned',
  picked_up: '3. Picked Up',
  received_hub: '4. Received at Hub',
  weight_verified: '5. Weight Verified',
  awb_generated: '6. AWB Generated',
  manifested: '7. Manifested',
  dispatched: '8. Dispatched',
  in_transit: '9. In Transit (Linehaul)',
  arrived_destination: '10. Arrived Destination',
  customs_cleared: '11. Customs Cleared',
  out_for_delivery: '12. Out For Delivery',
  delivered: '13. Delivered (Terminal)',
  on_hold: '⚠️ On Hold (Intervention)',
  ndr: '⚠️ Non-Delivery Report (NDR)',
  return_to_origin: '⛔ Return to Origin (RTO)',
  cancelled: '❌ Cancelled',
};

function getAdminStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = ADMIN_TRACKING_STEPS.length - 1; i >= 0; i--) {
    if (ADMIN_TRACKING_STEPS[i].statuses.includes(s)) return i;
  }
  return -1;
}

export default function ShipmentDetailModal({ shipment: initialShipment, onClose, onRefresh }: ShipmentDetailModalProps) {
  const [mounted, setMounted] = useState(false);
  const [currentShipment, setCurrentShipment] = useState<any>(initialShipment);
  const shipment = currentShipment;
  const [activeTab, setActiveTab] = useState<'overview' | 'package' | 'financials' | 'tracking'>('overview');

  useEffect(() => {
    setMounted(true);
  }, []);

  // Receiver address edit state
  const [showEditReceiver, setShowEditReceiver] = useState(false);
  const [receiverForm, setReceiverForm] = useState({
    receiver_name: initialShipment.receiver_name || '',
    receiver_phone: initialShipment.receiver_phone || '',
    receiver_email: initialShipment.receiver_email || '',
    receiver_address: initialShipment.receiver_address || '',
    receiver_city: initialShipment.receiver_city || '',
    receiver_state: initialShipment.receiver_state || '',
    receiver_pincode: initialShipment.receiver_pincode || '',
    receiver_country: initialShipment.receiver_country || '',
  });
  const [updatingReceiver, setUpdatingReceiver] = useState(false);
  const [receiverMsg, setReceiverMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setCurrentShipment(initialShipment);
    setStatusVal(initialShipment.status);
    setEventLocation(initialShipment.receiver_city || '');
    setReceiverForm({
      receiver_name: initialShipment.receiver_name || '',
      receiver_phone: initialShipment.receiver_phone || '',
      receiver_email: initialShipment.receiver_email || '',
      receiver_address: initialShipment.receiver_address || '',
      receiver_city: initialShipment.receiver_city || '',
      receiver_state: initialShipment.receiver_state || '',
      receiver_pincode: initialShipment.receiver_pincode || '',
      receiver_country: initialShipment.receiver_country || '',
    });
  }, [initialShipment]);

  const handleUpdateReceiverAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingReceiver(true);
    setReceiverMsg(null);
    try {
      const updated = await adminApi.updateReceiverAddress(shipment.id, {
        receiver_name: receiverForm.receiver_name.trim(),
        receiver_phone: receiverForm.receiver_phone.trim() || undefined,
        receiver_email: receiverForm.receiver_email.trim() || undefined,
        receiver_address: receiverForm.receiver_address.trim(),
        receiver_city: receiverForm.receiver_city.trim(),
        receiver_state: receiverForm.receiver_state.trim() || undefined,
        receiver_pincode: receiverForm.receiver_pincode.trim() || undefined,
        receiver_country: receiverForm.receiver_country.trim() || undefined,
      });
      setCurrentShipment((prev: any) => ({
        ...prev,
        ...updated,
        receiver_address_pending: false,
      }));
      setReceiverMsg({ type: 'success', text: 'Receiver address updated and saved successfully!' });
      setShowEditReceiver(false);
      onRefresh();
    } catch (err: any) {
      setReceiverMsg({ type: 'error', text: err.message || 'Failed to update receiver address.' });
    } finally {
      setUpdatingReceiver(false);
    }
  };
  
  // Tracking milestone creation state
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [eventStatus, setEventStatus] = useState('in_transit');
  const [eventLocation, setEventLocation] = useState(shipment.receiver_city || '');
  const [eventDesc, setEventDesc] = useState('');
  const [addingEvent, setAddingEvent] = useState(false);
  const [eventMsg, setEventMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Status update
  const [statusVal, setStatusVal] = useState(shipment.status);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Documents dropdown & downloads
  const [docsMenuOpen, setDocsMenuOpen] = useState(false);
  const docsDropdownRef = useRef<HTMLDivElement>(null);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [downloadingProforma, setDownloadingProforma] = useState(false);
  const [downloadingLabel, setDownloadingLabel] = useState(false);
  const [downloadingAwb, setDownloadingAwb] = useState(false);
  const [downloadingKyc, setDownloadingKyc] = useState(false);
  const [downloadingMerged, setDownloadingMerged] = useState(false);

  useEffect(() => {
    if (!docsMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (docsDropdownRef.current && !docsDropdownRef.current.contains(e.target as Node)) {
        setDocsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [docsMenuOpen]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingEvent(true);
    setEventMsg(null);
    try {
      const newEv = await adminApi.addTracking(shipment.id, {
        status: eventStatus,
        location: eventLocation.trim() || undefined,
        description: eventDesc.trim() || undefined,
      });
      setEventMsg({ type: 'success', text: 'Tracking milestone recorded successfully!' });
      setShowAddEvent(false);
      setEventDesc('');
      setStatusVal(eventStatus);
      setCurrentShipment((prev: any) => {
        const events = [...(prev.tracking_events || prev.events || [])];
        if (newEv) {
          events.push(newEv);
        } else {
          events.push({
            id: Date.now(),
            status: eventStatus,
            location: eventLocation.trim() || null,
            description: eventDesc.trim() || null,
            timestamp: new Date().toISOString(),
          });
        }
        return {
          ...prev,
          status: eventStatus,
          tracking_events: events,
          events: events,
        };
      });
      onRefresh();
    } catch (err: any) {
      setEventMsg({ type: 'error', text: err.message || 'Failed to add tracking event.' });
    } finally {
      setAddingEvent(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (statusVal === shipment.status) return;
    setUpdatingStatus(true);
    setStatusMsg('');
    try {
      const updated = await adminApi.updateStatus(shipment.id, { status: statusVal });
      setStatusMsg('Status updated successfully!');
      setCurrentShipment((prev: any) => ({
        ...prev,
        status: statusVal,
        tracking_events: updated?.tracking_events || [
          ...(prev?.tracking_events || prev?.events || []),
          {
            id: Date.now(),
            status: statusVal,
            location: prev?.sender_city || prev?.receiver_city || 'Chennai Hub',
            description: `Status updated to ${statusVal.replace(/_/g, ' ')}.`,
            timestamp: new Date().toISOString(),
          }
        ],
      }));
      onRefresh();
    } catch (err: any) {
      setStatusMsg(err.message || 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDownloadInvoice = async () => {
    setDownloadingInvoice(true);
    try {
      await documentsApi.downloadInvoice(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to generate invoice at this time.');
    } finally {
      setDownloadingInvoice(false);
    }
  };

  const handleDownloadProforma = async () => {
    setDownloadingProforma(true);
    try {
      await documentsApi.downloadProformaInvoice(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to generate proforma invoice at this time.');
    } finally {
      setDownloadingProforma(false);
    }
  };

  const handleDownloadLabel = async () => {
    setDownloadingLabel(true);
    try {
      await documentsApi.downloadLabel(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to generate shipping label at this time.');
    } finally {
      setDownloadingLabel(false);
    }
  };

  const handleDownloadAwb = async () => {
    setDownloadingAwb(true);
    try {
      await documentsApi.downloadAwb(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to generate AWB document at this time.');
    } finally {
      setDownloadingAwb(false);
    }
  };

  const handleDownloadKyc = async () => {
    setDownloadingKyc(true);
    try {
      await documentsApi.downloadKyc(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to download KYC document at this time.');
    } finally {
      setDownloadingKyc(false);
    }
  };

  const handleDownloadMerged = async () => {
    setDownloadingMerged(true);
    try {
      await documentsApi.downloadMerged(shipment.id, shipment.booking_number);
    } catch (err: any) {
      alert(err?.message || 'Unable to generate merged document package at this time.');
    } finally {
      setDownloadingMerged(false);
    }
  };

  const getStatusBadgeColor = (st: string) => {
    switch (st?.toLowerCase()) {
      case 'delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'in_transit':
      case 'dispatched':
      case 'manifested':
        return 'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] border-[var(--brand-tint-border,#C6E6C9)]';
      case 'picked_up':
      case 'received_hub':
      case 'weight_verified':
        return 'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] border-[var(--brand-tint-border,#C6E6C9)]';
      case 'pickup_assigned':
      case 'assigned':
        return 'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] border-[var(--brand-tint-border,#C6E6C9)]';
      case 'booked':
      case 'pending':
        return 'bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] border-[var(--brand-tint-border,#C6E6C9)]';
      case 'cancelled':
      case 'return_to_origin':
      case 'ndr':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white rounded-[28px] max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-gray-100 z-10">
        
        {/* Top Header */}
        <div className="bg-[#171A17] text-white p-6 sm:p-7 flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-2xl sm:text-3xl font-black tracking-wide text-emerald-400">
                {shipment.booking_number}
              </span>
              <span className={`px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider border ${getStatusBadgeColor(shipment.status)}`}>
                {shipment.status.replace(/_/g, ' ')}
              </span>
              {shipment.payment_status && (
                <span className={`px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider ${
                  shipment.payment_status === 'paid' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' : 'bg-[var(--brand-primary,var(--brand-primary))] text-emerald-300 border border-[var(--brand-tint-border,#C6E6C9)]'
                }`}>
                  Payment: {shipment.payment_status}
                </span>
              )}
            </div>
            
            <p className="text-sm text-[#dfe2ea] flex items-center gap-2 flex-wrap">
              <span>Booked on <b>{formatDateTime(shipment.created_at, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</b></span>
              <span>•</span>
              <span>Customer: <b>{shipment.user_email || `ID #${shipment.customer_id}`}</b></span>
              {shipment.awb_number && (
                <>
                  <span>•</span>
                  <span>UniEx AWB: <b className="font-mono text-emerald-300">{shipment.awb_number}</b></span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5 ml-auto shrink-0">
            {/* Consolidated Documents Dropdown */}
            <div className="relative" ref={docsDropdownRef}>
              <button
                type="button"
                onClick={() => setDocsMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-900/60 hover:bg-emerald-800 text-emerald-300 hover:text-white text-sm font-bold transition-all border border-emerald-700/60 cursor-pointer shadow-sm"
                title="Available Shipment Documents"
              >
                <Download size={15} />
                <span>Documents</span>
                <ChevronDown size={14} className={`transition-transform duration-150 ${docsMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {docsMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-[#191f2e] border border-[#2a3145] rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    type="button"
                    onClick={() => { setDocsMenuOpen(false); handleDownloadLabel(); }}
                    disabled={downloadingLabel}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Tag size={16} />
                    <span>Shipping Label (4×6)</span>
                    {downloadingLabel && <RefreshCw size={12} className="ml-auto animate-spin" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDocsMenuOpen(false); handleDownloadInvoice(); }}
                    disabled={downloadingInvoice}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Receipt size={16} />
                    <span>Commercial Invoice</span>
                    {downloadingInvoice && <RefreshCw size={12} className="ml-auto animate-spin" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDocsMenuOpen(false); handleDownloadProforma(); }}
                    disabled={downloadingProforma}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FileText size={16} />
                    <span>Performa Invoice</span>
                    {downloadingProforma && <RefreshCw size={12} className="ml-auto animate-spin" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDocsMenuOpen(false); handleDownloadAwb(); }}
                    disabled={downloadingAwb}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plane size={16} />
                    <span>Airway Bill (AWB)</span>
                    {downloadingAwb && <RefreshCw size={12} className="ml-auto animate-spin" />}
                  </button>
                  {shipment.has_kyc ? (
                    <button
                      type="button"
                      onClick={() => { setDocsMenuOpen(false); handleDownloadKyc(); }}
                      disabled={downloadingKyc}
                      className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <IdCard size={16} />
                      <span>KYC Document</span>
                      {downloadingKyc && <RefreshCw size={12} className="ml-auto animate-spin" />}
                    </button>
                  ) : (
                    <div className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#64748b] cursor-not-allowed select-none">
                      <IdCard size={16} />
                      <span>KYC Document — not submitted</span>
                    </div>
                  )}
                  <div className="h-px bg-[#2a3145] my-1 mx-1" />
                  <button
                    type="button"
                    onClick={() => { setDocsMenuOpen(false); handleDownloadMerged(); }}
                    disabled={downloadingMerged}
                    className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold text-[#0a0d16] bg-[#3ddc84] hover:bg-[#2ec773] transition-colors cursor-pointer mt-1 shadow-xs disabled:opacity-50"
                  >
                    <Download size={14} className={downloadingMerged ? 'animate-bounce' : ''} />
                    <span>Download All (merged PDF)</span>
                    {downloadingMerged && <RefreshCw size={12} className="ml-auto animate-spin text-[#0a0d16]" />}
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center border-b border-gray-100 bg-[#F9FBF9] px-6 shrink-0 overflow-x-auto">
          {[
            { id: 'overview', label: 'Route & Parties', icon: MapPin },
            { id: 'package', label: 'Package & Weights', icon: Package },
            { id: 'financials', label: 'Tariffs & Payment', icon: DollarSign },
            { id: 'tracking', label: `Timeline (${(shipment.tracking_events || []).length})`, icon: Clock },
          ].map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                  active ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] bg-white font-extrabold shadow-xs' : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                <Icon size={16} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-8 overflow-y-auto flex-1 space-y-6">
          
          {/* TAB 1: OVERVIEW & ROUTE */}
          {activeTab === 'overview' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* Route Banner */}
              <div className="bg-gradient-to-r from-emerald-50 via-[var(--brand-light,var(--brand-light))] to-emerald-50 border border-emerald-200 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-emerald-900 uppercase tracking-widest block">Air Cargo Lane</span>
                  <div className="flex items-center gap-2.5 mt-1">
                    <span className="text-xl sm:text-2xl font-black text-[#0a0d16]">{shipment.sender_city || 'Chennai'}, India</span>
                    <ChevronRight size={20} className="text-[var(--brand-primary)]" strokeWidth={3} />
                    <span className="text-xl sm:text-2xl font-black text-[var(--brand-hover)]">{shipment.receiver_city ? `${shipment.receiver_city}, ` : ''}{shipment.receiver_country}</span>
                  </div>
                </div>

                <div className="flex items-center gap-5 text-sm font-bold text-slate-800">
                  <div className="text-right">
                    <span className="text-xs text-slate-500 uppercase tracking-widest block font-bold">Carrier Partner</span>
                    <span className="text-emerald-900 font-black text-base">{shipment.courier_name || 'Pending Carrier'}</span>
                  </div>
                  {shipment.estimated_days && (
                    <div className="text-right border-l border-emerald-300 pl-5">
                      <span className="text-xs text-slate-500 uppercase tracking-widest block font-bold">Transit Window</span>
                      <span className="text-[#0a0d16] font-black text-base">{shipment.estimated_days}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Sender and Receiver Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Sender Card */}
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider flex items-center gap-2">
                      <User size={18} className="text-[var(--brand-primary)]" /> Origin / Shipper Details
                    </h4>
                    <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">PICKUP</span>
                  </div>

                  <div className="space-y-3 text-sm">
                    <div>
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Full Name</span>
                      <span className="text-base font-bold text-[#0a0d16]">{shipment.sender_name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Phone</span>
                        <span className="font-bold text-[#0a0d16] text-sm">{shipment.sender_phone || '—'}</span>
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Email</span>
                        <span className="font-bold text-[#0a0d16] text-sm truncate block">{shipment.sender_email || '—'}</span>
                      </div>
                    </div>
                    <div className="pt-1">
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Street Address</span>
                      <span className="font-bold text-[#0a0d16] text-sm leading-relaxed block">{shipment.sender_address || '—'}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">City</span>
                        <span className="font-bold text-[#0a0d16] text-sm">{shipment.sender_city || 'Chennai'}</span>
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">State</span>
                        <span className="font-bold text-[#0a0d16] text-sm">{shipment.sender_state || 'Tamil Nadu'}</span>
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">PIN Code</span>
                        <span className="font-mono font-bold text-[#0a0d16] text-sm">{shipment.sender_pincode || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Pickup Schedule & Rider */}
                  <div className="bg-[#F9FBF9] border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                        <Calendar size={15} className="text-[var(--brand-primary)]" /> Pickup Date & Slot:
                      </span>
                      <span className="font-bold text-[#0a0d16]">{shipment.pickup_date || 'Standard'} ({shipment.pickup_slot || 'Anytime'})</span>
                    </div>
                    {shipment.assigned_rider_id && (
                      <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                        <span className="text-slate-600 font-semibold">Assigned Executive:</span>
                        <span className="font-bold text-[var(--brand-hover)]">Rider #{shipment.assigned_rider_id} {shipment.assigned_rider_name ? `(${shipment.assigned_rider_name})` : ''}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Receiver Card */}
                <div className={`bg-white border-2 rounded-2xl p-6 shadow-xs space-y-4 transition-all ${
                  shipment.receiver_address_pending ? 'border-amber-400 bg-amber-50/10' : 'border-slate-200'
                }`}>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Globe size={18} className="text-[var(--brand-primary)]" />
                      <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider">
                        Consignee / Receiver Details
                      </h4>
                      {shipment.receiver_address_pending && (
                        <span className="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                          Address Pending
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowEditReceiver(prev => !prev);
                          setReceiverMsg(null);
                        }}
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                          showEditReceiver
                            ? 'bg-slate-100 text-slate-700 border-slate-300'
                            : shipment.receiver_address_pending
                            ? 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
                            : 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-primary)]/30 hover:border-[var(--brand-primary)]'
                        }`}
                      >
                        {showEditReceiver ? (
                          <>
                            <X size={13} /> Cancel Edit
                          </>
                        ) : (
                          <>
                            <Pencil size={13} /> {shipment.receiver_address_pending ? 'Complete Address' : 'Edit Address'}
                          </>
                        )}
                      </button>
                      <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">DELIVERY</span>
                    </div>
                  </div>

                  {/* Pending Address Alert Banner */}
                  {shipment.receiver_address_pending && !showEditReceiver && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-extrabold text-amber-900">
                          Customer Quick Booking — Full Address Needed
                        </p>
                        <p className="text-[11px] text-amber-800">
                          The sender provided country (<strong>{shipment.receiver_country}</strong>) and postal code (<strong>{shipment.receiver_pincode || 'N/A'}</strong>). Click <strong>&quot;Complete Address&quot;</strong> above to enter full consignee delivery details.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Feedback Message */}
                  {receiverMsg && (
                    <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      receiverMsg.type === 'success'
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                        : 'bg-red-50 text-red-900 border-red-300'
                    }`}>
                      {receiverMsg.type === 'success' ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={16} className="text-red-600 shrink-0" />}
                      <span>{receiverMsg.text}</span>
                    </div>
                  )}

                  {/* View or Edit Form */}
                  {showEditReceiver ? (
                    <form onSubmit={handleUpdateReceiverAddress} className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Legal Full Name *
                          </label>
                          <input
                            required
                            type="text"
                            value={receiverForm.receiver_name}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_name: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="Recipient full legal name"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Contact Phone
                          </label>
                          <input
                            type="text"
                            value={receiverForm.receiver_phone}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_phone: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="+1 555 123 4567"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Consignee Email
                          </label>
                          <input
                            type="email"
                            value={receiverForm.receiver_email}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_email: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="consignee@example.com"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Destination Country *
                          </label>
                          <input
                            required
                            type="text"
                            value={receiverForm.receiver_country}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_country: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="e.g. United States"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Delivery Street Address *
                        </label>
                        <textarea
                          required
                          rows={2}
                          value={receiverForm.receiver_address}
                          onChange={e => setReceiverForm(prev => ({ ...prev, receiver_address: e.target.value }))}
                          className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                          placeholder="Building / Suite / Apt, Street Name"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            City *
                          </label>
                          <input
                            required
                            type="text"
                            value={receiverForm.receiver_city}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_city: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="City"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            State / Province
                          </label>
                          <input
                            type="text"
                            value={receiverForm.receiver_state}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_state: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="State / Region"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Postal / ZIP Code
                          </label>
                          <input
                            type="text"
                            value={receiverForm.receiver_pincode}
                            onChange={e => setReceiverForm(prev => ({ ...prev, receiver_pincode: e.target.value }))}
                            className="w-full border-2 border-slate-200 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#0a0d16] bg-white outline-none transition-all"
                            placeholder="ZIP / Postal Code"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowEditReceiver(false)}
                          disabled={updatingReceiver}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={updatingReceiver}
                          className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[var(--brand-hover)] hover:bg-[var(--brand-primary)] transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-70"
                        >
                          {updatingReceiver ? (
                            <>
                              <Loader2 size={13} className="animate-spin" /> Saving...
                            </>
                          ) : (
                            <>
                              <Check size={13} strokeWidth={3} /> Save Receiver Address
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-3 text-sm">
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Legal Full Name</span>
                        <span className="text-base font-bold text-[#0a0d16]">{shipment.receiver_name || '—'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Contact Phone</span>
                          <span className="font-bold text-[#0a0d16] text-sm">{shipment.receiver_phone || '—'}</span>
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Consignee Email</span>
                          <span className="font-bold text-[#0a0d16] text-sm truncate block">{shipment.receiver_email || '—'}</span>
                        </div>
                      </div>
                      <div className="pt-1">
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Delivery Street Address</span>
                        <span className="font-bold text-[#0a0d16] text-sm leading-relaxed block">{shipment.receiver_address || '—'}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div>
                          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">City</span>
                          <span className="font-bold text-[#0a0d16] text-sm">{shipment.receiver_city || '—'}</span>
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">State / Province</span>
                          <span className="font-bold text-[#0a0d16] text-sm">{shipment.receiver_state || '—'}</span>
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Postal / ZIP</span>
                          <span className="font-mono font-bold text-[#0a0d16] text-sm">{shipment.receiver_pincode || '—'}</span>
                        </div>
                      </div>
                      <div className="pt-1">
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Destination Country</span>
                        <span className="font-black text-emerald-900 text-base">{shipment.receiver_country}</span>
                      </div>
                    </div>
                  )}

                  {!showEditReceiver && (
                    <div className="bg-[var(--brand-light)] border border-emerald-300 rounded-xl p-3.5 text-sm text-emerald-950 flex items-center gap-2">
                      <ShieldCheck size={18} className="text-[var(--brand-primary)] shrink-0" />
                      <span className="font-bold">Customs Manifest Ready for {shipment.receiver_country} clearance</span>
                    </div>
                  )}
                </div>

              </div>

              {/* Status Action Bar */}
              <div className="bg-[#F9FBF9] border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-slate-700 uppercase tracking-wider">Current Status:</span>
                    <span className={`px-3.5 py-1 rounded-full text-xs font-black uppercase border ${getStatusBadgeColor(currentShipment?.status || shipment.status)}`}>
                      {(currentShipment?.status || shipment.status).replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* If terminal state */}
                  {['delivered', 'return_to_origin', 'cancelled'].includes(currentShipment?.status || shipment.status) ? (
                    <span className="text-xs font-bold text-gray-400 italic">
                      Completed terminal lifecycle state — no further transitions available.
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Next Step:</span>
                      <select
                        value={statusVal}
                        onChange={e => setStatusVal(e.target.value)}
                        className="premium-bezel px-4 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                      >
                        <option value={currentShipment?.status || shipment.status}>
                          -- Select Next Transition --
                        </option>
                        <optgroup label="── Sequential Forward Lifecycle ──">
                          {[
                            'pickup_assigned', 'picked_up', 'received_hub', 'weight_verified', 
                            'awb_generated', 'manifested', 'dispatched', 'in_transit', 'arrived_destination', 
                            'customs_cleared', 'out_for_delivery', 'delivered'
                          ]
                            .filter(st => {
                              const cur = currentShipment?.status || shipment.status;
                              const allowed = (VALID_TRANSITION_MAP[cur] || []);
                              return allowed.includes(st);
                            })
                            .map(st => (
                              <option key={st} value={st}>
                                ➔ {STATUS_LABELS[st] || st.replace(/_/g, ' ').toUpperCase()}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="── Exceptions & Holds ──">
                          {['on_hold', 'ndr', 'return_to_origin', 'cancelled']
                            .filter(st => {
                              const cur = currentShipment?.status || shipment.status;
                              const allowed = (VALID_TRANSITION_MAP[cur] || []);
                              return allowed.includes(st) && st !== cur;
                            })
                            .map(st => (
                              <option key={st} value={st}>
                                {STATUS_LABELS[st] || st.replace(/_/g, ' ').toUpperCase()}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                      {statusVal !== (currentShipment?.status || shipment.status) && (
                        <button
                          onClick={handleUpdateStatus}
                          disabled={updatingStatus}
                          className="px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow-sm"
                        >
                          {updatingStatus ? 'Updating…' : `Confirm Transition ➔ ${(STATUS_LABELS[statusVal] || statusVal).replace(/^\d+\.\s*/, '')}`}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {statusMsg && (
                  <p className={`text-xs font-bold ${statusMsg.includes('Failed') || statusMsg.includes('Invalid') ? 'text-red-600' : 'text-emerald-700'}`}>
                    {statusMsg}
                  </p>
                )}
              </div>

            </div>
          )}

          {/* TAB 2: PACKAGE & WEIGHTS */}
          {activeTab === 'package' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* Weight Comparison Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-widest block">Actual Weight</span>
                  <p className="text-3xl font-black text-[#0a0d16] mt-1">{shipment.actual_weight} <span className="text-sm font-bold text-slate-500">KG</span></p>
                </div>
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-widest block">Volumetric Weight</span>
                  <p className="text-3xl font-black text-[#0a0d16] mt-1">{shipment.volumetric_weight != null ? shipment.volumetric_weight : '—'} <span className="text-sm font-bold text-slate-500">KG</span></p>
                </div>
                <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-emerald-900 uppercase tracking-widest block">Billed Chargeable Weight</span>
                  <p className="text-3xl font-black text-[var(--brand-hover)] mt-1">{shipment.chargeable_weight != null ? shipment.chargeable_weight : shipment.actual_weight} <span className="text-sm font-bold text-emerald-800">KG</span></p>
                </div>
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-widest block">Verified Scale Weight</span>
                  <p className="text-3xl font-black text-[var(--brand-hover)] mt-1">{shipment.verified_scale_weight != null ? `${shipment.verified_scale_weight} KG` : 'Pending Scale'}</p>
                </div>
              </div>

              {/* Package Specifications */}
              <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Box size={18} className="text-[var(--brand-primary)]" /> Cargo Description & Dimensions
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                  <div>
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Category</span>
                    <span className="font-bold text-[#0a0d16] text-sm sm:text-base">{shipment.category || 'General Cargo'}</span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Declared Customs Value</span>
                    <span className="font-bold text-[#0a0d16] text-sm sm:text-base">{shipment.declared_value ? `₹${shipment.declared_value.toLocaleString('en-IN')}` : 'Not Specified'}</span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Dimensions (L × W × H)</span>
                    <span className="font-bold text-[#0a0d16] text-sm sm:text-base">
                      {shipment.length && shipment.width && shipment.height ? `${shipment.length} × ${shipment.width} × ${shipment.height} cm` : 'Standard Box'}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Item Description</span>
                  <p className="text-sm font-semibold text-[#0a0d16] bg-[#F9FBF9] p-4 rounded-xl border border-slate-200 mt-1">
                    {shipment.item_description || 'General commercial/personal parcel goods.'}
                  </p>
                </div>

                {shipment.special_instructions && (
                  <div className="pt-1">
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Special Instructions</span>
                    <p className="text-sm font-semibold text-[var(--brand-hover)] bg-[var(--brand-light,var(--brand-light))] p-3.5 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)] mt-1">
                      {shipment.special_instructions}
                    </p>
                  </div>
                )}
              </div>

              {/* Warehouse Verification Photos if available */}
              {(shipment.scale_photo_url || shipment.package_photo_url) && (
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 shadow-xs space-y-3">
                  <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider">Warehouse Verification Photos</h4>
                  <div className="grid grid-cols-2 gap-4">
                    {shipment.scale_photo_url && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5">Scale Weight Display</span>
                        <img src={shipment.scale_photo_url} alt="Scale Photo" className="w-full h-44 object-cover rounded-xl border border-slate-200" />
                      </div>
                    )}
                    {shipment.package_photo_url && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5">Package Visual</span>
                        <img src={shipment.package_photo_url} alt="Package Photo" className="w-full h-44 object-cover rounded-xl border border-slate-200" />
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>
          )}

          {/* TAB 3: FINANCIALS & TARIFFS */}
          {activeTab === 'financials' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Price Breakdown */}
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                  <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
                    <DollarSign size={18} className="text-[var(--brand-primary)]" /> Tariff & Surcharge Breakdown
                  </h4>

                  <div className="space-y-3.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600 font-medium">Base Freight Tariff</span>
                      <span className="font-bold text-[#0a0d16]">₹{(shipment.base_price || ((shipment.total_price || 0) / 1.18)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>

                    {shipment.fuel_surcharge != null && shipment.fuel_surcharge > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 font-medium">Fuel Surcharge</span>
                        <span className="font-bold text-[#0a0d16]">+₹{shipment.fuel_surcharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.remote_area_surcharge != null && shipment.remote_area_surcharge > 0 && (
                      <div className="flex justify-between text-[var(--brand-hover)] font-semibold">
                        <span>Remote Area Surcharge</span>
                        <span>+₹{shipment.remote_area_surcharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.medicine_surcharge != null && shipment.medicine_surcharge > 0 && (
                      <div className="flex justify-between text-blue-800 font-semibold">
                        <span>Medicine Handling Surcharge</span>
                        <span>+₹{shipment.medicine_surcharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.electronics_surcharge != null && shipment.electronics_surcharge > 0 && (
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span>Electronics / Battery Surcharge</span>
                        <span>+₹{shipment.electronics_surcharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.gst != null && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 font-medium">GST (18% Mandatory)</span>
                        <span className="font-bold text-[#0a0d16]">₹{shipment.gst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.discount_amount != null && shipment.discount_amount > 0 && (
                      <div className="flex justify-between text-[var(--brand-primary)] font-bold">
                        <span>Coupon Discount {shipment.coupon_code ? `(${shipment.coupon_code})` : ''}</span>
                        <span>-₹{shipment.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.wallet_amount_used != null && shipment.wallet_amount_used > 0 && (
                      <div className="flex justify-between text-[var(--brand-hover)] font-bold bg-[var(--brand-light,var(--brand-light))] px-3 py-1.5 rounded-lg">
                        <span>UniEx Wallet Credits</span>
                        <span>-₹{shipment.wallet_amount_used.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    <div className="flex justify-between text-lg font-black border-t-2 border-slate-200 pt-3 text-[#0a0d16]">
                      <span>TOTAL INVOICED</span>
                      <span className="text-[var(--brand-hover)]">₹{(shipment.total_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                {/* Payment & Audit Info */}
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                  <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
                    <CreditCard size={18} className="text-[var(--brand-primary)]" /> Payment Gateway Records
                  </h4>

                  <div className="space-y-3.5 text-sm">
                    <div>
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Payment Method</span>
                      <span className="font-bold text-[#0a0d16] uppercase text-sm sm:text-base">{shipment.payment_mode ? shipment.payment_mode.replace(/_/g, ' ') : 'PREPAID ONLINE'}</span>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Payment Status</span>
                      <span className={`inline-block mt-0.5 px-3 py-1 rounded-full font-black text-xs uppercase tracking-wider ${
                        shipment.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-amber-100 text-amber-900 border border-amber-300'
                      }`}>
                        {shipment.payment_status || 'PENDING'}
                      </span>
                    </div>
                    {shipment.payment_id && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Gateway Payment ID</span>
                        <span className="font-mono font-bold text-[#0a0d16] text-sm">{shipment.payment_id}</span>
                      </div>
                    )}
                    {shipment.payment_reference && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Transaction Reference</span>
                        <span className="font-mono font-bold text-[#0a0d16] text-sm">{shipment.payment_reference}</span>
                      </div>
                    )}
                    {shipment.invoice_number && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">Invoice Number</span>
                        <span className="font-mono font-bold text-emerald-900 text-sm">{shipment.invoice_number}</span>
                      </div>
                    )}
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB 4: TRACKING CHECKPOINTS */}
          {activeTab === 'tracking' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* 7-Step Delivery Milestone Timeline Bar */}
              <div className="bg-[#F9FBF9] border border-emerald-200 rounded-2xl p-5 sm:p-6">
                <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider mb-4 flex items-center justify-between">
                  <span>Delivery Milestone Timeline</span>
                  <span className="text-xs font-bold text-emerald-900 bg-emerald-100 px-3 py-1 rounded-full border border-emerald-300">
                    Current: {shipment.status.replace(/_/g, ' ').toUpperCase()}
                  </span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {ADMIN_TRACKING_STEPS.map((st, i) => {
                    const stepIdx = getAdminStepIndex(shipment.status);
                    const isDone = i < stepIdx;
                    const isCur = i === stepIdx;
                    return (
                      <div
                        key={st.label}
                        className={`p-3 rounded-xl border text-center transition-all ${
                          isCur
                            ? 'border-[var(--brand-primary)] bg-[var(--brand-light)] text-[var(--brand-hover)] font-bold ring-2 ring-[var(--brand-primary)]/40 shadow-xs'
                            : isDone
                            ? 'border-emerald-200 bg-emerald-50/70 text-slate-800 font-semibold'
                            : 'border-slate-200 bg-white text-slate-400 font-normal opacity-60'
                        }`}
                      >
                        <div className="flex justify-center mb-1.5">
                          {isDone ? (
                            <CheckCircle2 size={16} className="text-[var(--brand-primary)]" />
                          ) : (
                            <div className={`w-4 h-4 rounded-full border-2 ${isCur ? 'border-[var(--brand-primary)] bg-white ring-2 ring-[var(--brand-primary)]/30' : 'border-slate-300'}`} />
                          )}
                        </div>
                        <p className="text-xs leading-tight font-medium">{st.label}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              <div className="flex items-center justify-between flex-wrap gap-3 bg-[#F9FBF9] p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <Truck size={20} className="text-[var(--brand-primary)]" />
                  <span className="text-sm font-bold text-[#0a0d16]">Carrier AWB: <b className="font-mono text-emerald-900">{shipment.carrier_awb || shipment.awb_number || 'Pending Ingestion'}</b></span>
                </div>
                <button
                  onClick={() => setShowAddEvent(v => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl text-sm font-bold transition-all shadow-xs cursor-pointer"
                >
                  <Plus size={15} /> {showAddEvent ? 'Close Form' : 'Add Tracking Milestone'}
                </button>
              </div>

              {eventMsg && (
                <div className={`p-3.5 rounded-xl text-xs font-bold ${
                  eventMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
                }`}>
                  {eventMsg.text}
                </div>
              )}

              {/* Add Tracking Form */}
              {showAddEvent && (
                <form onSubmit={handleCreateEvent} className="bg-white border-2 border-[var(--brand-primary)]/30 rounded-2xl p-5 space-y-4 shadow-sm animate-in slide-in-from-top-2">
                  <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">New Milestone Entry</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Checkpoint Status *</label>
                      <select
                        value={eventStatus}
                        onChange={e => setEventStatus(e.target.value)}
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                      >
                        {[
                          'booked', 'picked_up', 'received_hub', 'weight_verified', 'manifested', 
                          'dispatched', 'in_transit', 'arrived_destination', 'customs_cleared', 
                          'out_for_delivery', 'delivered', 'ndr', 'on_hold'
                        ].map(st => (
                          <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Checkpoint Location</label>
                      <input
                        type="text"
                        value={eventLocation}
                        onChange={e => setEventLocation(e.target.value)}
                        placeholder="e.g. Dubai Hub / London Heathrow"
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Milestone Description / Remarks</label>
                    <input
                      type="text"
                      value={eventDesc}
                      onChange={e => setEventDesc(e.target.value)}
                      placeholder="e.g. Customs clearance completed successfully. Package handed to local driver."
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddEvent(false)}
                      className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-xs font-bold hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={addingEvent}
                      className="px-5 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {addingEvent ? 'Saving…' : 'Record Checkpoint'}
                    </button>
                  </div>
                </form>
              )}

              {/* Timeline Items */}
              {(!shipment.tracking_events || shipment.tracking_events.length === 0) ? (
                <div className="p-10 text-center bg-gray-50 rounded-2xl border border-gray-200 text-xs text-gray-500 font-medium">
                  No tracking milestones ingested yet. Click above to record the first event.
                </div>
              ) : (
                <div className="relative pl-6 border-l-2 border-emerald-200 space-y-6 ml-3 py-2">
                  {shipment.tracking_events.map((ev: any, idx: number) => (
                    <div key={ev.id || idx} className="relative group">
                      <div className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-[var(--brand-primary)] ring-4 ring-emerald-100" />
                      <div className="premium-bezel p-4">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                          <span className="font-extrabold text-xs text-gray-900 uppercase">
                            {ev.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-gray-400 font-medium">
                            {formatDateTime(ev.timestamp, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                          </span>
                        </div>
                        {ev.location && (
                          <p className="text-xs font-bold text-[var(--brand-primary)] flex items-center gap-1">
                            <MapPin size={12} /> {ev.location}
                          </p>
                        )}
                        {ev.description && (
                          <p className="text-xs text-gray-600 mt-1 font-medium leading-relaxed">
                            {ev.description}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

        </div>

      </div>
    </div>,
    document.body
  );
}
