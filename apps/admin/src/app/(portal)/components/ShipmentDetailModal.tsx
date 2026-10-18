'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useAppTheme } from '@/contexts/AppThemeContext';
import { 
  AdminShipment, 
  adminApi, 
  documentsApi,
  adminInvoiceApi,
  carrierApi,
  shipmentsApi,
  deliveryPartnersApi,
  AdminInvoice,
  AdminInvoiceUpdatePayload,
  InvoiceItem,
  getApiBaseUrl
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
  AlertCircle,
  FileText,
  Plus,
  RefreshCw,
  ExternalLink, Edit3, Edit2, Trash,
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
  Plane,
  IdCard,
  FileSpreadsheet,
  Lock,
  Unlock,
  Building2,
  Coins,
  Save,
  Trash2,
  Copy,
} from 'lucide-react';

// Single source of truth for "this shipment is in a closed, no-further-action
// lifecycle state" — used to decide whether to show status-advancement
// controls. Deliberately excludes ndr/on_hold, which are still actionable.
const TERMINAL_SHIPMENT_STATUSES = ['delivered', 'cancelled', 'return_to_origin', 'returned'];
const isTerminalShipmentStatus = (status: string | undefined) =>
  TERMINAL_SHIPMENT_STATUSES.includes(status || '');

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
  picked_up: ['received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit', 'on_hold', 'ndr', 'cancelled'],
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
  const appTheme = useAppTheme();
  const [currentShipment, setCurrentShipment] = useState<any>(initialShipment);
  const shipment = currentShipment || initialShipment || {};
  const [activeTab, setActiveTab] = useState<'overview' | 'package' | 'financials' | 'tracking' | 'proforma'>('overview');
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;

  const fetchData = async () => {
    if (!token || !shipment?.id) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCurrentShipment(data);
      }
      onRefresh?.();
    } catch {}
  };

  // Sender address edit state
  const [showEditSender, setShowEditSender] = useState(false);
  const [senderForm, setSenderForm] = useState({
    sender_name: initialShipment?.sender_name || '',
    sender_phone: initialShipment?.sender_phone || '',
    sender_email: initialShipment?.sender_email || '',
    sender_address: initialShipment?.sender_address || '',
    sender_city: initialShipment?.sender_city || '',
    sender_state: initialShipment?.sender_state || '',
    sender_pincode: initialShipment?.sender_pincode || '',
  });
  const [updatingSender, setUpdatingSender] = useState(false);
  const [senderMsg, setSenderMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Receiver address edit state
  const [showEditReceiver, setShowEditReceiver] = useState(false);
  const [receiverForm, setReceiverForm] = useState({
    receiver_name: initialShipment?.receiver_name || '',
    receiver_phone: initialShipment?.receiver_phone || '',
    receiver_email: initialShipment?.receiver_email || '',
    receiver_address: initialShipment?.receiver_address || '',
    receiver_city: initialShipment?.receiver_city || '',
    receiver_state: initialShipment?.receiver_state || '',
    receiver_pincode: initialShipment?.receiver_pincode || '',
    receiver_country: initialShipment?.receiver_country || '',
  });
  const [updatingReceiver, setUpdatingReceiver] = useState(false);
  const [receiverMsg, setReceiverMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Address locking state
  const [togglingLock, setTogglingLock] = useState<'sender' | 'receiver' | null>(null);

  // Measurement / Weight Verification State
  const [showEditMeasurements, setShowEditMeasurements] = useState(false);
  const [updatingMeasurements, setUpdatingMeasurements] = useState(false);
  const [measurementMsg, setMeasurementMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [scaleWeightInput, setScaleWeightInput] = useState<number | ''>(
    initialShipment?.verified_scale_weight ?? initialShipment?.actual_weight ?? ''
  );
  const [measurementNotes, setMeasurementNotes] = useState(initialShipment?.pickup_notes || '');
  const [scalePhotoUrl, setScalePhotoUrl] = useState(initialShipment?.scale_photo_url || '');

  // Parsed boxes for multi-box parcels
  const parsedBoxes = useMemo(() => {
    const raw = (currentShipment || initialShipment)?.boxes_detail;
    if (!raw) return null;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return null;
  }, [currentShipment?.boxes_detail, initialShipment?.boxes_detail]);

  const [editBoxes, setEditBoxes] = useState<Array<{ length: number; width: number; height: number; actual_weight: number }>>([]);

  useEffect(() => {
    const actShip = currentShipment || initialShipment;
    if (parsedBoxes && parsedBoxes.length > 0) {
      setEditBoxes(parsedBoxes.map((b: any) => ({
        length: b.length || 0,
        width: b.width || 0,
        height: b.height || 0,
        actual_weight: b.actual_weight || 0,
      })));
    } else {
      setEditBoxes([{
        length: actShip?.length || 0,
        width: actShip?.width || 0,
        height: actShip?.height || 0,
        actual_weight: actShip?.actual_weight || 0,
      }]);
    }
  }, [parsedBoxes, currentShipment, initialShipment]);

  // Tracking milestone creation state
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [eventStatus, setEventStatus] = useState(() => getNextDefaultStatus(initialShipment?.status));
  const [eventLocation, setEventLocation] = useState(initialShipment?.receiver_city || '');
  const [eventDesc, setEventDesc] = useState('');
  const [addingEvent, setAddingEvent] = useState(false);

  // -- Tracking Edit State --
  const [editingTrackingId, setEditingTrackingId] = useState<number | null>(null);
  const [editTrackForm, setEditTrackForm] = useState({ status: '', location: '', description: '', timestamp: '' });
  const [isDeletingTracking, setIsDeletingTracking] = useState<number | null>(null);

  const startEditTracking = (ev: any) => {
    setEditingTrackingId(ev.id);
    setEditTrackForm({
      status: ev.status || '',
      location: ev.location || '',
      description: ev.description || '',
      timestamp: ev.timestamp ? ev.timestamp.slice(0, 16) : '' // format to YYYY-MM-DDThh:mm
    });
  };

  const handleUpdateTracking = async (e: React.FormEvent, eventId: number) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}/tracking/${eventId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: editTrackForm.status || undefined,
          location: editTrackForm.location || undefined,
          description: editTrackForm.description || undefined,
          timestamp: editTrackForm.timestamp ? new Date(editTrackForm.timestamp).toISOString() : undefined,
        })
      });
      if (!res.ok) throw new Error('Failed to update tracking event');
      setEditingTrackingId(null);
      fetchData(); // reload shipment
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDeleteTracking = async (eventId: number) => {
    if (!token) return;
    if (!confirm('Are you sure you want to delete this milestone?')) return;
    setIsDeletingTracking(eventId);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}/tracking/${eventId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to delete tracking event');
      fetchData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsDeletingTracking(null);
    }
  };

  const [eventMsg, setEventMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Global toast (works in both light and dark themes via CSS variables)
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const showToast = (type: 'success' | 'error' | 'info', text: string, duration = 4000) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), duration);
  };

  // Status update
  const [statusVal, setStatusVal] = useState(initialShipment?.status || 'booked');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingCancelConfirm, setPendingCancelConfirm] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [cloneMsg, setCloneMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Payment reminder
  const [sendingEmailReminder, setSendingEmailReminder] = useState(false);

  // Documents dropdown & downloads
  const [docsMenuOpen, setDocsMenuOpen] = useState(false);
  const docsDropdownRef = useRef<HTMLDivElement>(null);
  const [downloadingProforma, setDownloadingProforma] = useState(false);
  const [downloadingLabel, setDownloadingLabel] = useState(false);
  const [downloadingAwb, setDownloadingAwb] = useState(false);
  const [downloadingKyc, setDownloadingKyc] = useState(false);
  const [downloadingMerged, setDownloadingMerged] = useState(false);

  // Performa Invoice State inside Modal
  const [invoice, setInvoice] = useState<AdminInvoice | null>(null);
  const [loadingInvoice, setLoadingInvoice] = useState(false);
  const [invoiceSaveStatus, setInvoiceSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
  const [invoiceSaveError, setInvoiceSaveError] = useState<string | null>(null);
  const [confirmingInvoice, setConfirmingInvoice] = useState(false);
  const [reopeningInvoice, setReopeningInvoice] = useState(false);
  const [invoiceValidationErrors, setInvoiceValidationErrors] = useState<string[]>([]);
  const [invoiceToast, setInvoiceToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const invoiceDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // 3PL Carrier Booking & Label State
  const [selectedCarrier, setSelectedCarrier] = useState(() => {
    const courier = (initialShipment?.courier_name || '').toLowerCase();
    if (courier.includes('atlantic')) return 'atlantic';
    if (courier.includes('dhl')) return 'dhl';
    if (courier.includes('fedex')) return 'fedex';
    if (courier.includes('ups')) return 'ups';
    if (courier.includes('aramex')) return 'aramex';
    return 'atlantic';
  });
  const [bookingCarrier, setBookingCarrier] = useState(false);
  const [syncingTracking, setSyncingTracking] = useState(false);
  const [downloadingCarrierLabel, setDownloadingCarrierLabel] = useState(false);
  const [carrierActionMsg, setCarrierActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 3PL Routing & Assignment Policy State
  const [assigningCarrier, setAssigningCarrier] = useState(false);
  const [carrierOverrideCode, setCarrierOverrideCode] = useState(shipment?.carrier_code || shipment?.recommended_carrier_code || 'DHL');
  const [carrierPartners, setCarrierPartners] = useState<any[]>([]);
  const [carrierAssignMsg, setCarrierAssignMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    deliveryPartnersApi.list().then(setCarrierPartners).catch(() => {});
  }, []);

  const handleAssignCarrier = async (carrierCodeToAssign: string) => {
    if (!carrierCodeToAssign || !shipment?.id) return;
    setAssigningCarrier(true);
    setCarrierAssignMsg(null);
    try {
      const updated = await shipmentsApi.assignCarrier(shipment.id, {
        carrier_code: carrierCodeToAssign,
      });
      setCarrierAssignMsg({
        type: 'success',
        text: `Successfully assigned carrier to ${updated.courier_name || carrierCodeToAssign}.`,
      });
      onRefresh();
    } catch (err: any) {
      setCarrierAssignMsg({
        type: 'error',
        text: err?.message || 'Failed to assign carrier.',
      });
    } finally {
      setAssigningCarrier(false);
    }
  };

  // ── Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
  const activeShipment = currentShipment || shipment || {};
  const isCashMode = ['cash_on_pickup', 'pay_on_pickup', 'cash'].includes((activeShipment?.payment_mode || '').toLowerCase());

  const isAddressPending = Boolean(
    activeShipment?.sender_address_pending ||
    activeShipment?.receiver_address_pending ||
    activeShipment?.is_address_pending ||
    (activeShipment?.sender_address || '').toLowerCase().includes('address details pending') ||
    (activeShipment?.receiver_address || '').toLowerCase().includes('address details pending') ||
    (activeShipment?.receiver_name || '').toLowerCase().includes('to be filled')
  );

  const isKycPending = !activeShipment?.is_kyc_completed && !activeShipment?.has_kyc;

  const isPaymentPending = (() => {
    const ps = (activeShipment?.payment_status || '').toLowerCase();
    if (isCashMode) {
      return !['paid', 'cash_collected'].includes(ps);
    }
    return ps !== 'paid';
  })();

  const getAdvancementError = (targetStatus?: string): string | null => {
    if (targetStatus && ['cancelled', 'on_hold', 'ndr', 'return_to_origin'].includes(targetStatus)) {
      return null;
    }
    const blockers: string[] = [];
    if (isAddressPending) {
      blockers.push('Address details pending completion (sender/receiver)');
    }
    if (isKycPending) {
      blockers.push('Customer KYC verification pending');
    }
    const ps = (activeShipment?.payment_status || '').toLowerCase();
    if (isCashMode) {
      if (targetStatus && targetStatus !== 'pickup_assigned' && !['paid', 'cash_collected'].includes(ps)) {
        blockers.push('Cash collection pending');
      }
    } else if (ps !== 'paid') {
      blockers.push('Payment pending');
    }
    if (blockers.length > 0) {
      return `Prerequisites incomplete: ${blockers.join('; ')}`;
    }
    return null;
  };

  const paymentGateError = (): string | null => {
    return getAdvancementError();
  };

  const handleBook3plCarrier = async () => {
    if (!shipment?.id) return;
    const pgErr = paymentGateError();
    if (pgErr) {
      const msg = `Cannot book with carrier: ${pgErr}`;
      setCarrierActionMsg({ type: 'error', text: msg });
      showToast('error', msg);
      return;
    }
    setBookingCarrier(true);
    setCarrierActionMsg(null);
    try {
      const res = await carrierApi.createShipment(shipment.id, {
        carrier_code: selectedCarrier,
      });
      if (res.success) {
        setCarrierActionMsg({
          type: 'success',
          text: `Consignment successfully booked with ${res.carrier_code?.toUpperCase()}! Carrier AWB: ${res.carrier_awb || 'Allocated'}`,
        });
        await fetchData();
        if (onRefresh) onRefresh();
      } else {
        setCarrierActionMsg({
          type: 'error',
          text: res.message || 'Failed to book consignment with carrier.',
        });
      }
    } catch (err: any) {
      setCarrierActionMsg({
        type: 'error',
        text: err?.message || 'Carrier API booking error. Check carrier connection and credentials.',
      });
    } finally {
      setBookingCarrier(false);
    }
  };

  const handleDownload3plLabel = async () => {
    if (!shipment?.id) return;
    setDownloadingCarrierLabel(true);
    try {
      const res = await carrierApi.getLabel(shipment.id);
      if (res.content && res.content.startsWith('data:application/pdf;base64,')) {
        const link = document.createElement('a');
        link.href = res.content;
        link.download = `Label_${res.carrier_code || 'Carrier'}_${res.carrier_awb || shipment.id}.pdf`;
        link.click();
      } else if (res.content && res.content.length > 50 && !res.content.startsWith('http')) {
        const link = document.createElement('a');
        link.href = `data:application/pdf;base64,${res.content}`;
        link.download = `Label_${res.carrier_code || 'Carrier'}_${res.carrier_awb || shipment.id}.pdf`;
        link.click();
      } else if (res.url) {
        window.open(res.url, '_blank');
      } else {
        alert('Label generated, but direct download is not available from carrier gateway.');
      }
    } catch (err: any) {
      alert(`Label retrieval failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setDownloadingCarrierLabel(false);
    }
  };

  const handleSyncCarrierTracking = async () => {
    if (!shipment?.id) return;
    const pgErr = paymentGateError();
    if (pgErr) {
      showToast('error', `Cannot sync carrier tracking: ${pgErr}`);
      return;
    }
    setSyncingTracking(true);
    try {
      const res = await carrierApi.syncTracking(shipment.id);
      alert(res.message || 'Tracking synchronized with carrier gateway.');
      await fetchData();
    } catch (err: any) {
      alert(`Sync failed: ${err?.message || 'Could not reach carrier API'}`);
    } finally {
      setSyncingTracking(false);
    }
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setCurrentShipment(initialShipment);
    if (initialShipment) {
      setStatusVal(initialShipment.status || 'booked');
      setEventStatus(getNextDefaultStatus(initialShipment.status));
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
      setSenderForm({
        sender_name: initialShipment.sender_name || '',
        sender_phone: initialShipment.sender_phone || '',
        sender_email: initialShipment.sender_email || '',
        sender_address: initialShipment.sender_address || '',
        sender_city: initialShipment.sender_city || '',
        sender_state: initialShipment.sender_state || '',
        sender_pincode: initialShipment.sender_pincode || '',
      });
    }
  }, [initialShipment]);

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

  const fetchInvoiceData = React.useCallback(async () => {
    if (!initialShipment?.id) return;
    setLoadingInvoice(true);
    try {
      const data: any = await adminInvoiceApi.get(initialShipment.id);
      const rawRows = data?.goods_rows || data?.items_json || [];
      const normalizedItems: InvoiceItem[] = Array.isArray(rawRows) && rawRows.length > 0
        ? rawRows.map((r: any, idx: number) => ({
            box_no: r.box_no || idx + 1,
            description: r.description || 'Personal Goods',
            hsn_code: r.hsn_code || '98049000',
            quantity: Number(r.quantity ?? r.qty ?? 1),
            unit: r.unit || 'NOS',
            unit_value: Number(r.unit_value ?? 0),
            total_value: Number(r.total_value ?? r.total ?? 0),
            igst_rate: Number(r.igst_rate ?? 0),
            igst_amount: Number(r.igst_amount ?? 0),
          }))
        : [{
            box_no: 1,
            description: 'Personal Goods',
            hsn_code: '98049000',
            quantity: 1,
            unit: 'NOS',
            unit_value: Number(data?.grand_total || 1000),
            total_value: Number(data?.grand_total || 1000),
            igst_rate: 0,
            igst_amount: 0,
          }];

      const normalized: AdminInvoice = {
        ...data,
        items_json: normalizedItems,
        subtotal: data?.subtotal || data?.grand_total || 0,
        tax_total: data?.tax_total || 0,
        grand_total: data?.grand_total || 0,
        declaration_text: data?.declaration_text || data?.declaration_statement || "I/We hereby declare that the information provided in this invoice is true and correct.",
      };

      setInvoice(normalized);
      setInvoiceSaveStatus('saved');
    } catch (err: any) {
      console.error('Failed to load invoice for shipment:', err);
    } finally {
      setLoadingInvoice(false);
    }
  }, [initialShipment?.id]);

  useEffect(() => {
    fetchInvoiceData();
  }, [fetchInvoiceData]);

  const calculateInvoiceTotals = (items: InvoiceItem[]) => {
    let subtotal = 0;
    let taxTotal = 0;
    items.forEach(item => {
      const lineTotal = Number(item.quantity || 0) * Number(item.unit_value || 0);
      const lineTax = (lineTotal * Number(item.igst_rate || 0)) / 100;
      subtotal += lineTotal;
      taxTotal += lineTax;
    });
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      tax_total: Math.round(taxTotal * 100) / 100,
      grand_total: Math.round((subtotal + taxTotal) * 100) / 100,
    };
  };

  const triggerInvoiceAutoSave = (updatedData: AdminInvoice) => {
    if (updatedData.status === 'confirmed') return;

    setInvoiceSaveStatus('unsaved');
    if (invoiceDebounceRef.current) {
      clearTimeout(invoiceDebounceRef.current);
    }

    invoiceDebounceRef.current = setTimeout(async () => {
      setInvoiceSaveStatus('saving');
      setInvoiceSaveError(null);
      try {
        const payload: AdminInvoiceUpdatePayload = {
          shipper_name: updatedData.shipper_name,
          shipper_company: updatedData.shipper_company,
          shipper_address: updatedData.shipper_address,
          shipper_city: updatedData.shipper_city,
          shipper_state: updatedData.shipper_state,
          shipper_pincode: updatedData.shipper_pincode,
          shipper_country: updatedData.shipper_country,
          shipper_phone: updatedData.shipper_phone,
          shipper_email: updatedData.shipper_email,
          shipper_pan: updatedData.shipper_pan,
          shipper_gstin: updatedData.shipper_gstin,
          shipper_aadhaar: updatedData.shipper_aadhaar,
          shipper_iec: updatedData.shipper_iec,

          consignee_name: updatedData.consignee_name,
          consignee_company: updatedData.consignee_company,
          consignee_address: updatedData.consignee_address,
          consignee_city: updatedData.consignee_city,
          consignee_state: updatedData.consignee_state,
          consignee_pincode: updatedData.consignee_pincode,
          consignee_country: updatedData.consignee_country,
          consignee_phone: updatedData.consignee_phone,
          consignee_email: updatedData.consignee_email,
          consignee_tax_id: updatedData.consignee_tax_id,

          awb_number: updatedData.awb_number,
          invoice_date: updatedData.invoice_date,
          terms_of_invoice: updatedData.terms_of_invoice,
          destination_country: updatedData.destination_country,
          total_packages: updatedData.total_packages,
          actual_weight_kg: updatedData.actual_weight_kg,
          chargeable_weight_kg: updatedData.chargeable_weight_kg,
          currency: updatedData.currency,

          items_json: updatedData.items_json,
          subtotal: updatedData.subtotal,
          tax_total: updatedData.tax_total,
          grand_total: updatedData.grand_total,
          declaration_text: updatedData.declaration_text,
        };

        const res = await adminInvoiceApi.update(updatedData.id, payload);
        setInvoice(res);
        setInvoiceSaveStatus('saved');
        setCurrentShipment((prev: any) => ({
          ...prev,
          declared_value: res.grand_total ?? prev?.declared_value,
          customer_product_value: res.grand_total ?? prev?.customer_product_value,
          sender_name: res.shipper_name || prev?.sender_name,
          receiver_name: res.consignee_name || prev?.receiver_name,
          actual_weight: res.actual_weight_kg || prev?.actual_weight,
          chargeable_weight: res.chargeable_weight_kg || prev?.chargeable_weight,
        }));
        if (onRefresh) onRefresh();
      } catch (err: any) {
        setInvoiceSaveStatus('error');
        setInvoiceSaveError(err?.message || 'Failed to auto-save invoice');
      }
    }, 500);
  };

  const handleInvoiceFieldChange = (field: keyof AdminInvoice, value: any) => {
    if (!invoice || invoice.status === 'confirmed') return;
    const next = { ...invoice, [field]: value };
    setInvoice(next);
    triggerInvoiceAutoSave(next);
  };

  const handleInvoiceItemChange = (index: number, key: keyof InvoiceItem, value: any) => {
    if (!invoice || invoice.status === 'confirmed') return;
    const items = [...invoice.items_json];
    const item = { ...items[index], [key]: value };

    if (key === 'quantity' || key === 'unit_value' || key === 'igst_rate') {
      const q = Number(key === 'quantity' ? value : item.quantity || 0);
      const u = Number(key === 'unit_value' ? value : item.unit_value || 0);
      const r = Number(key === 'igst_rate' ? value : item.igst_rate || 0);
      const lineTotal = Math.round(q * u * 100) / 100;
      item.total_value = lineTotal;
      item.igst_amount = Math.round(((lineTotal * r) / 100) * 100) / 100;
    }
    items[index] = item;
    const totals = calculateInvoiceTotals(items);
    const next: AdminInvoice = { ...invoice, items_json: items, ...totals };
    setInvoice(next);
    triggerInvoiceAutoSave(next);
  };

  const handleInvoiceAddItem = () => {
    if (!invoice || invoice.status === 'confirmed') return;
    const currentItems = invoice.items_json || [];
    const newItem: InvoiceItem = {
      box_no: currentItems.length + 1,
      description: '',
      hsn_code: '',
      quantity: 1,
      unit: 'NOS',
      unit_value: 0,
      total_value: 0,
      igst_rate: 0,
      igst_amount: 0,
    };
    const items = [...currentItems, newItem];
    const totals = calculateInvoiceTotals(items);
    const next: AdminInvoice = { ...invoice, items_json: items, ...totals };
    setInvoice(next);
    triggerInvoiceAutoSave(next);
  };

  const handleInvoiceRemoveItem = (index: number) => {
    if (!invoice || invoice.status === 'confirmed' || (invoice.items_json || []).length <= 1) return;
    const items = (invoice.items_json || []).filter((_, i) => i !== index);
    const totals = calculateInvoiceTotals(items);
    const next: AdminInvoice = { ...invoice, items_json: items, ...totals };
    setInvoice(next);
    triggerInvoiceAutoSave(next);
  };

  const handleConfirmInvoice = async () => {
    if (!invoice) return;
    const errs: string[] = [];
    if (!invoice.shipper_name?.trim()) errs.push('Shipper Name is required');
    if (!invoice.shipper_address?.trim()) errs.push('Shipper Address is required');
    if (!invoice.consignee_name?.trim()) errs.push('Consignee Name is required');
    if (!invoice.consignee_address?.trim()) errs.push('Consignee Address is required');
    
    const items = invoice.items_json || [];
    if (items.length === 0) {
      errs.push('At least one item row is required');
    } else {
      items.forEach((it, idx) => {
        if (!it.description?.trim()) errs.push(`Row ${idx + 1}: Description is required`);
        if (Number(it.quantity) <= 0) errs.push(`Row ${idx + 1}: Quantity must be greater than 0`);
        if (Number(it.unit_value) <= 0) errs.push(`Row ${idx + 1}: Unit value must be greater than 0`);
      });
    }

    if (Number(invoice.grand_total) <= 0) errs.push('Grand Total must be greater than 0');

    if (errs.length > 0) {
      setInvoiceValidationErrors(errs);
      return;
    }
    setInvoiceValidationErrors([]);
    setConfirmingInvoice(true);
    try {
      if (invoiceDebounceRef.current) {
        clearTimeout(invoiceDebounceRef.current);
      }
      // Save current latest state to database first
      await adminInvoiceApi.update(invoice.id, {
        shipper_name: invoice.shipper_name,
        shipper_company: invoice.shipper_company,
        shipper_address: invoice.shipper_address,
        shipper_city: invoice.shipper_city,
        shipper_state: invoice.shipper_state,
        shipper_pincode: invoice.shipper_pincode,
        shipper_country: invoice.shipper_country,
        shipper_phone: invoice.shipper_phone,
        shipper_email: invoice.shipper_email,
        shipper_pan: invoice.shipper_pan,
        shipper_gstin: invoice.shipper_gstin,
        shipper_aadhaar: invoice.shipper_aadhaar,
        shipper_iec: invoice.shipper_iec,

        consignee_name: invoice.consignee_name,
        consignee_company: invoice.consignee_company,
        consignee_address: invoice.consignee_address,
        consignee_city: invoice.consignee_city,
        consignee_state: invoice.consignee_state,
        consignee_pincode: invoice.consignee_pincode,
        consignee_country: invoice.consignee_country,
        consignee_phone: invoice.consignee_phone,
        consignee_email: invoice.consignee_email,
        consignee_tax_id: invoice.consignee_tax_id,

        awb_number: invoice.awb_number,
        invoice_date: invoice.invoice_date,
        terms_of_invoice: invoice.terms_of_invoice,
        destination_country: invoice.destination_country,
        total_packages: invoice.total_packages,
        actual_weight_kg: invoice.actual_weight_kg,
        chargeable_weight_kg: invoice.chargeable_weight_kg,
        currency: invoice.currency,

        items_json: invoice.items_json,
        subtotal: invoice.subtotal,
        tax_total: invoice.tax_total,
        grand_total: invoice.grand_total,
        declaration_text: invoice.declaration_text,
      });

      const res: any = await adminInvoiceApi.confirm(invoice.id);
      const updated = res?.invoice || res;
      setInvoice(updated);
      setInvoiceToast({ type: 'success', text: 'Performa Invoice confirmed and locked! PDF download is now unlocked.' });
      setTimeout(() => setInvoiceToast(null), 4000);
      setCurrentShipment((prev: any) => ({
        ...prev,
        declared_value: updated.grand_total ?? prev?.declared_value,
        customer_product_value: updated.grand_total ?? prev?.customer_product_value,
        sender_name: updated.shipper_name || prev?.sender_name,
        receiver_name: updated.consignee_name || prev?.receiver_name,
        actual_weight: updated.actual_weight_kg || prev?.actual_weight,
        chargeable_weight: updated.chargeable_weight_kg || prev?.chargeable_weight,
      }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setInvoiceToast({ type: 'error', text: err?.message || 'Failed to confirm invoice' });
      setTimeout(() => setInvoiceToast(null), 4000);
    } finally {
      setConfirmingInvoice(false);
    }
  };

  const handleReopenInvoice = async () => {
    if (!invoice) return;
    if (!confirm('Reopen this invoice for editing? PDF download will be gated until re-confirmed.')) return;
    setReopeningInvoice(true);
    try {
      const res: any = await adminInvoiceApi.reopen(invoice.id);
      const updated = res?.invoice || res;
      setInvoice(updated);
      setInvoiceToast({ type: 'info', text: 'Invoice reopened as draft.' });
      setTimeout(() => setInvoiceToast(null), 4000);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setInvoiceToast({ type: 'error', text: err?.message || 'Failed to reopen invoice' });
      setTimeout(() => setInvoiceToast(null), 4000);
    } finally {
      setReopeningInvoice(false);
    }
  };

  const handleUpdateSenderAddress = async (e: React.FormEvent, lockAfterSave = false) => {
    e.preventDefault();
    setUpdatingSender(true);
    setSenderMsg(null);
    try {
      const updated = await adminApi.updateSenderAddress(shipment.id, {
        sender_name: senderForm.sender_name.trim(),
        sender_phone: senderForm.sender_phone.trim() || undefined,
        sender_email: senderForm.sender_email.trim() || undefined,
        sender_address: senderForm.sender_address.trim(),
        sender_city: senderForm.sender_city.trim(),
        sender_state: senderForm.sender_state.trim() || undefined,
        sender_pincode: senderForm.sender_pincode.trim() || undefined,
        sender_address_locked: lockAfterSave ? true : undefined,
      });
      setCurrentShipment((prev: any) => ({
        ...prev,
        ...updated,
        sender_address_pending: false,
        sender_address_locked: lockAfterSave ? true : (prev?.sender_address_locked ?? false),
      }));
      setSenderMsg({
        type: 'success',
        text: lockAfterSave ? 'Origin / Shipper address updated & locked successfully!' : 'Origin / Shipper address updated & saved successfully!'
      });
      setShowEditSender(false);
      onRefresh();
    } catch (err: any) {
      setSenderMsg({ type: 'error', text: err.message || 'Failed to update sender address.' });
    } finally {
      setUpdatingSender(false);
    }
  };

  const handleUpdateReceiverAddress = async (e: React.FormEvent, lockAfterSave = false) => {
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
        receiver_address_locked: lockAfterSave ? true : undefined,
      });
      setCurrentShipment((prev: any) => ({
        ...prev,
        ...updated,
        receiver_address_pending: false,
        receiver_address_locked: lockAfterSave ? true : (prev?.receiver_address_locked ?? false),
      }));
      setReceiverMsg({
        type: 'success',
        text: lockAfterSave ? 'Consignee / Receiver address updated & locked successfully!' : 'Consignee / Receiver address updated & saved successfully!'
      });
      setShowEditReceiver(false);
      onRefresh();
    } catch (err: any) {
      setReceiverMsg({ type: 'error', text: err.message || 'Failed to update receiver address.' });
    } finally {
      setUpdatingReceiver(false);
    }
  };

  const handleToggleLock = async (target: 'sender' | 'receiver', lockState: boolean) => {
    setTogglingLock(target);
    const label = target === 'sender' ? 'Origin / Shipper' : 'Consignee / Receiver';
    try {
      const updated = await adminApi.lockAddress(shipment.id, {
        address_type: target,
        locked: lockState,
      });
      setCurrentShipment((prev: any) => ({
        ...prev,
        ...updated,
        [target === 'sender' ? 'sender_address_locked' : 'receiver_address_locked']: lockState,
      }));
      const msg = {
        type: 'success' as const,
        text: `${label} address ${lockState ? 'locked' : 'unlocked'} successfully!`,
      };
      if (target === 'sender') {
        setSenderMsg(msg);
        if (lockState) setShowEditSender(false);
      } else {
        setReceiverMsg(msg);
        if (lockState) setShowEditReceiver(false);
      }
      onRefresh();
    } catch (err: any) {
      const errMsg = {
        type: 'error' as const,
        text: err.message || `Failed to ${lockState ? 'lock' : 'unlock'} ${label} address.`,
      };
      if (target === 'sender') setSenderMsg(errMsg);
      else setReceiverMsg(errMsg);
    } finally {
      setTogglingLock(null);
    }
  };

  const handleSaveMeasurements = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipment?.id) return;
    const sWeight = typeof scaleWeightInput === 'number' ? scaleWeightInput : parseFloat(String(scaleWeightInput)) || 0;
    if (sWeight <= 0) {
      setMeasurementMsg({ type: 'error', text: 'Please enter a valid scale weight greater than 0 KG.' });
      return;
    }
    setUpdatingMeasurements(true);
    setMeasurementMsg(null);
    try {
      const payload: any = {
        actual_weight: sWeight,
        notes: measurementNotes.trim() || undefined,
      };
      if (editBoxes.length > 0 && editBoxes.some(b => b.length > 0 && b.width > 0 && b.height > 0)) {
        payload.boxes = editBoxes.map(b => ({
          length: Number(b.length) || 1,
          width: Number(b.width) || 1,
          height: Number(b.height) || 1,
          actual_weight: Number(b.actual_weight) || (sWeight / editBoxes.length),
        }));
      }
      const updated = await shipmentsApi.updateMeasurements(shipment.id, payload);
      setCurrentShipment((prev: any) => ({ ...prev, ...updated }));
      setMeasurementMsg({ type: 'success', text: 'Verified scale weight & dimensions saved successfully!' });
      showToast('success', 'Measurements updated and status advanced to weight verified!');
      setTimeout(() => setShowEditMeasurements(false), 1200);
      onRefresh();
    } catch (err: any) {
      setMeasurementMsg({ type: 'error', text: err?.message || 'Failed to update measurements.' });
      showToast('error', err?.message || 'Failed to update measurements.');
    } finally {
      setUpdatingMeasurements(false);
    }
  };

  // Statuses that require payment to be collected before they can be applied.
  const PAYMENT_GATED_STATUSES = new Set([
    'pickup_assigned', 'picked_up', 'hub_received', 'weight_verified', 'docs_verified',
    'awb_assigned', 'carrier_handed_over', 'in_transit',
    'customs_cleared', 'out_for_delivery', 'delivered',
  ]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingEvent(true);
    setEventMsg(null);
    const advErr = getAdvancementError(eventStatus);
    if (advErr) {
      const msg = `Cannot add milestone "${eventStatus}": ${advErr}`;
      setEventMsg({ type: 'error', text: msg });
      showToast('error', msg);
      setAddingEvent(false);
      return;
    }
    try {
      const newEv = await adminApi.addTracking(shipment.id, {
        status: eventStatus,
        location: eventLocation.trim() || undefined,
        description: eventDesc.trim() || undefined,
      });
      setEventMsg({ type: 'success', text: 'Tracking milestone recorded successfully!' });
      setShowAddEvent(false);
      setEventDesc('');
      const finalStatus = newEv?.status || eventStatus;
      setStatusVal(finalStatus);
      setCurrentShipment((prev: any) => {
        const events = [...(prev.tracking_events || prev.events || [])];
        if (newEv) {
          events.push(newEv);
        } else {
          events.push({
            id: Date.now(),
            status: finalStatus,
            location: eventLocation.trim() || null,
            description: eventDesc.trim() || null,
            timestamp: new Date().toISOString(),
          });
        }
        return {
          ...prev,
          status: finalStatus,
          tracking_events: events,
          events: events,
        };
      });
      onRefresh();
    } catch (err: any) {
      const errText = err.message || 'Failed to add tracking event.';
      setEventMsg({ type: 'error', text: errText });
      showToast('error', errText);
    } finally {
      setAddingEvent(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (!newStatus || newStatus === shipment.status || newStatus === currentShipment?.status) return;
    setUpdatingStatus(true);
    setStatusMsg(null);
    const advErr = getAdvancementError(newStatus);
    if (advErr) {
      const msg = `Cannot advance to "${newStatus}": ${advErr}`;
      setStatusMsg({ type: 'error', text: msg });
      showToast('error', msg);
      setUpdatingStatus(false);
      return;
    }
    try {
      const updated = await adminApi.updateStatus(shipment.id, { status: newStatus });
      setStatusVal(newStatus);
      setStatusMsg({ type: 'success', text: 'Status updated successfully!' });
      setCurrentShipment((prev: any) => ({
        ...prev,
        status: newStatus,
        tracking_events: updated?.tracking_events || [
          ...(prev?.tracking_events || prev?.events || []),
          {
            id: Date.now(),
            status: newStatus,
            location: prev?.sender_city || prev?.receiver_city || 'Chennai Hub',
            description: `Status updated to ${newStatus.replace(/_/g, ' ')}.`,
            timestamp: new Date().toISOString(),
          }
        ],
      }));
      onRefresh();
    } catch (err: any) {
      const errText = err.message || 'Failed to update status.';
      setStatusMsg({ type: 'error', text: errText });
      showToast('error', errText);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCloneShipment = async () => {
    if (!token || !shipment?.id) return;
    setCloning(true);
    setCloneMsg(null);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/shipments/${shipment.id}/clone`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      let data: any = {};
      try { data = await res.json(); } catch {}
      if (!res.ok) throw new Error(data.detail || 'Failed to clone shipment');
      setCloneMsg({ type: 'success', text: `Cloned → ${data.booking_number}. Opening...` });
      setTimeout(() => {
        window.open(`/shipments?search=${data.booking_number}`, '_blank');
      }, 800);
    } catch (err: any) {
      setCloneMsg({ type: 'error', text: err.message || 'Failed to clone shipment.' });
    } finally {
      setCloning(false);
    }
  };

  const handleSendEmailReminder = async () => {
    if (!token || !shipment?.id) return;
    setSendingEmailReminder(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipment.id}/payment-reminder`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      let data: any = {};
      try { data = await res.json(); } catch {}
      if (!res.ok) throw new Error(data.detail || 'Failed to send reminder');
      showToast('success', 'Payment reminder email sent to customer.');
    } catch (err: any) {
      showToast('error', err.message || 'Failed to send payment reminder.');
    } finally {
      setSendingEmailReminder(false);
    }
  };

  const handleDownloadProforma = async () => {
    setDownloadingProforma(true);
    try {
      await documentsApi.downloadProformaInvoice(shipment.id, shipment.booking_number);
    } catch (err: any) {
      const msg = err?.message || 'Unable to generate proforma invoice at this time.';
      if (msg.toLowerCase().includes('confirm') || msg.toLowerCase().includes('draft') || msg.includes('403')) {
        if (confirm(`${msg}\n\nWould you like to open the Performa Invoice Editor to review & confirm it now?`)) {
          window.location.href = `/invoices/${shipment.id}`;
          return;
        }
      } else {
        alert(msg);
      }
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
        return 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 border-emerald-300';
      case 'in_transit':
      case 'dispatched':
      case 'manifested':
        return 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-hover)]';
      case 'picked_up':
      case 'received_hub':
      case 'weight_verified':
        return 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-hover)]';
      case 'pickup_assigned':
      case 'assigned':
        return 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-hover)]';
      case 'booked':
      case 'pending':
        return 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-hover)]';
      case 'cancelled':
      case 'return_to_origin':
      case 'ndr':
        return 'bg-red-100 dark:bg-red-500/15 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-800 dark:text-slate-200 border-gray-300 dark:border-white/15';
    }
  };

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div data-app-theme={appTheme} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      {/* Global toast — works with both light and dark themes */}
      {toast && (
        <div className={`fixed top-5 right-5 z-[200] flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-2xl text-sm font-bold max-w-sm animate-in slide-in-from-top-3 duration-200 ${
          toast.type === 'success'
            ? 'bg-emerald-600 text-white'
            : toast.type === 'error'
            ? 'bg-red-600 text-white'
            : 'bg-indigo-600 text-white'
        }`}>
          {toast.type === 'success' && <CheckCircle2 size={16} className="shrink-0" />}
          {toast.type === 'error' && <AlertTriangle size={16} className="shrink-0" />}
          <span className="flex-1">{toast.text}</span>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-[var(--bg-card)] rounded-[28px] max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-[var(--border-default)] z-10">
        
        {/* Top Header */}
        <div className="bg-[var(--brand-primary)] text-white p-6 sm:p-7 flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-2xl sm:text-3xl font-black tracking-wide text-white">
                {shipment.booking_number}
              </span>
              <span className={`px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider border ${getStatusBadgeColor(shipment.status)}`}>
                {shipment.status.replace(/_/g, ' ')}
              </span>
              {isCashMode ? (
                <span className="px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider bg-blue-950/60 text-blue-300 border border-blue-700">
                  Cash on Pickup
                </span>
              ) : shipment.payment_status ? (
                <span className={`px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider ${
                  shipment.payment_status === 'paid' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' : 'bg-[var(--bg-card)]/10 text-amber-300 border border-white/20'
                }`}>
                  Payment: {shipment.payment_status}
                </span>
              ) : null}
            </div>

            <p className="text-sm text-[#dfe2ea] flex items-center gap-2 flex-wrap">
              <span>Booked on <b>{formatDateTime(shipment.created_at, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</b></span>
              <span>•</span>
              <span>Customer: <b>{shipment.user_email || `ID #${shipment.customer_id}`}</b></span>
              {shipment.awb_number && (
                <>
                  <span>•</span>
                  <span>UniEx AWB: <b className="font-mono text-white">{shipment.awb_number}</b></span>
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
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-card)]/10 hover:bg-[var(--bg-card)]/20 text-white text-sm font-bold transition-all border border-white/20 cursor-pointer shadow-sm"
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
                    onClick={() => { setDocsMenuOpen(false); handleDownloadProforma(); }}
                    disabled={downloadingProforma}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FileText size={16} />
                    <span>Performa Invoice</span>
                    {downloadingProforma && <RefreshCw size={12} className="ml-auto animate-spin" />}
                  </button>
                  <a
                    href={`/invoices/${shipment.id}`}
                    onClick={() => setDocsMenuOpen(false)}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-amber-400 hover:text-amber-300 hover:bg-[#141926] font-medium transition-colors cursor-pointer"
                  >
                    <Edit size={16} />
                    <span>Edit / Confirm Performa</span>
                  </a>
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
                    className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] transition-colors cursor-pointer mt-1 shadow-xs disabled:opacity-50"
                  >
                    <Download size={14} className={downloadingMerged ? 'animate-bounce' : ''} />
                    <span>Download All (merged PDF)</span>
                    {downloadingMerged && <RefreshCw size={12} className="ml-auto animate-spin text-[var(--text-primary)]" />}
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-[var(--bg-card)]/10 hover:bg-[var(--bg-card)]/20 text-gray-300 dark:text-slate-600 hover:text-white transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center border-b border-[var(--border-default)] bg-[var(--brand-light)] px-6 shrink-0 overflow-x-auto">
          {[
            { id: 'overview', label: 'Route & Parties', icon: MapPin },
            { id: 'package', label: 'Package & Weights', icon: Package },
            { id: 'financials', label: 'Tariffs & Payment', icon: DollarSign },
            { id: 'tracking', label: `Timeline (${(shipment.tracking_events || []).length})`, icon: Clock },
            { 
              id: 'proforma', 
              label: 'Performa Invoice', 
              icon: FileSpreadsheet,
              badge: invoice ? (invoice.status === 'confirmed' ? 'Confirmed' : 'Draft') : undefined,
              badgeClass: invoice?.status === 'confirmed' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800' : 'bg-amber-100 dark:bg-amber-500/15 text-amber-800'
            },
          ].map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                  active ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] bg-[var(--bg-card)] font-extrabold shadow-xs' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-900'
                }`}
              >
                <Icon size={16} />
                <span>{t.label}</span>
                {t.badge && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ml-0.5 ${t.badgeClass}`}>
                    {t.badge}
                  </span>
                )}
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
              <div className="bg-[var(--brand-light)] border border-[var(--brand-muted)] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-[var(--brand-hover)] uppercase tracking-widest block">Air Cargo Lane</span>
                  <div className="flex items-center gap-2.5 mt-1">
                    <span className="text-xl sm:text-2xl font-black text-[var(--text-primary)]">{shipment.sender_city || 'Chennai'}, India</span>
                    <ChevronRight size={20} className="text-[var(--brand-primary)]" strokeWidth={3} />
                    <span className="text-xl sm:text-2xl font-black text-[var(--brand-hover)]">{shipment.receiver_city ? `${shipment.receiver_city}, ` : ''}{shipment.receiver_country}</span>
                  </div>
                </div>

                <div className="flex items-center gap-5 text-sm font-bold text-[var(--text-primary)]">
                  <div className="text-right">
                    <span className="text-xs text-[var(--text-muted)] uppercase tracking-widest block font-bold">Carrier Partner</span>
                    <span className="text-[var(--brand-hover)] font-black text-base">{shipment.courier_name || 'Pending Carrier'}</span>
                  </div>
                  {shipment.estimated_days && (
                    <div className="text-right border-l border-[var(--brand-muted)] pl-5">
                      <span className="text-xs text-[var(--text-muted)] uppercase tracking-widest block font-bold">Transit Window</span>
                      <span className="text-[var(--text-primary)] font-black text-base">{shipment.estimated_days}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 3PL Carrier Routing & Least-Cost Assignment Banner */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
                  <div className="flex items-center gap-3">
                    <span className="p-2 rounded-xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]">
                      <Truck size={18} />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Service Tier &amp; Carrier Assignment</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          shipment.carrier_assignment_status === 'pending_admin_approval'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-300 dark:border-amber-700'
                            : shipment.carrier_assignment_status === 'auto_assigned'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-300 dark:border-blue-700'
                        }`}>
                          {shipment.carrier_assignment_status === 'pending_admin_approval'
                            ? 'Pending Admin Approval'
                            : shipment.carrier_assignment_status === 'auto_assigned'
                            ? 'Auto-Assigned'
                            : 'Admin-Assigned'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-sm font-black text-[var(--text-primary)]">
                          {shipment.service_tier ? `${shipment.service_tier} Tier` : (shipment.service_name || 'Standard Tier')}
                        </span>
                        {shipment.carrier_code && (
                          <span className="text-xs font-bold text-[var(--brand-primary)] bg-[var(--brand-primary)]/10 px-2 py-0.5 rounded-md">
                            Active 3PL: {shipment.courier_name} ({shipment.carrier_code})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Recommended Vendor Chip */}
                  {shipment.recommended_carrier_code && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-3 py-2 text-xs flex items-center gap-2.5">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <div>
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block">Recommended Least-Cost 3PL</span>
                        <span className="font-extrabold text-emerald-900 dark:text-emerald-100">
                          {shipment.recommended_courier_name || shipment.recommended_carrier_code} ({shipment.recommended_carrier_code})
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {carrierAssignMsg && (
                  <div className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                    carrierAssignMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}>
                    {carrierAssignMsg.type === 'success' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                    <span>{carrierAssignMsg.text}</span>
                    <button onClick={() => setCarrierAssignMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
                  </div>
                )}

                {/* Actions Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-[var(--text-secondary)]">
                    {shipment.carrier_assignment_status === 'pending_admin_approval'
                      ? 'System calculated this vendor as the lowest cost for the customer SLA. Approve recommendation or override below:'
                      : 'You can re-assign or override the 3PL linehaul vendor at any time before handover:'}
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    {/* 1-Click Approve Recommended Button */}
                    {shipment.recommended_carrier_code && shipment.carrier_code !== shipment.recommended_carrier_code && (
                      <button
                        onClick={() => handleAssignCarrier(shipment.recommended_carrier_code)}
                        disabled={assigningCarrier}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        {assigningCarrier ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} strokeWidth={3} />}
                        <span>Approve {shipment.recommended_carrier_code}</span>
                      </button>
                    )}

                    {/* Manual Override Select */}
                    <div className="flex items-center gap-1.5">
                      <select
                        value={carrierOverrideCode}
                        onChange={(e) => setCarrierOverrideCode(e.target.value)}
                        className="px-2.5 py-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-primary)] outline-none cursor-pointer"
                      >
                        {carrierPartners.length > 0 ? (
                          carrierPartners.map((p) => (
                            <option key={p.code} value={p.code}>
                              {p.name} ({p.code})
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="DHL">DHL Express (DHL)</option>
                            <option value="FEDEX">FedEx (FEDEX)</option>
                            <option value="ATLANTIC">Atlantic (ATLANTIC)</option>
                            <option value="UPS">UPS (UPS)</option>
                            <option value="ARAMEX">Aramex (ARAMEX)</option>
                          </>
                        )}
                      </select>
                      <button
                        onClick={() => handleAssignCarrier(carrierOverrideCode)}
                        disabled={assigningCarrier || carrierOverrideCode === shipment.carrier_code}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-surface-hover)] hover:bg-[var(--border-soft)] border border-[var(--border-soft)] disabled:opacity-40 cursor-pointer transition-all flex items-center gap-1"
                      >
                        {assigningCarrier ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                        <span>Assign</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sender and Receiver Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Sender Card */}
                {(() => {
                  const s = currentShipment || shipment || {};
                  const isSenderLocked = Boolean(s.sender_address_locked);

                  return (
                    <div className={`premium-bezel p-6 shadow-xs space-y-4 transition-all ${
                      s.sender_address_pending
                        ? 'border-amber-400 bg-amber-50/10 dark:bg-amber-500/10'
                        : isSenderLocked
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-[var(--border-soft)]'
                    }`}>
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3 flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <User size={18} className="text-[var(--brand-primary)]" />
                          <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider">
                            Origin / Shipper Details
                          </h4>
                          {isSenderLocked ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/50 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                              <Lock size={11} /> Locked
                            </span>
                          ) : s.sender_address_pending ? (
                            <span className="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                              Address Pending
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/10 px-2 py-0.5 rounded-md uppercase tracking-wider">
                              Unlocked
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {isSenderLocked ? (
                            <button
                              type="button"
                              onClick={() => handleToggleLock('sender', false)}
                              disabled={togglingLock === 'sender'}
                              className="text-xs font-bold px-3 py-1.5 rounded-lg border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              {togglingLock === 'sender' ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Unlock size={13} />
                              )}
                              Unlock Address
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowEditSender(prev => !prev);
                                  setSenderMsg(null);
                                }}
                                className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                                  showEditSender
                                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] border-[var(--border-strong)]'
                                    : s.sender_address_pending
                                    ? 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
                                    : 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-primary)]/30 hover:border-[var(--brand-primary)]'
                                }`}
                              >
                                {showEditSender ? (
                                  <>
                                    <X size={13} /> Cancel Edit
                                  </>
                                ) : (
                                  <>
                                    <Pencil size={13} /> {s.sender_address_pending ? 'Complete Address' : 'Edit Address'}
                                  </>
                                )}
                              </button>
                              {!showEditSender && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleLock('sender', true)}
                                  disabled={togglingLock === 'sender'}
                                  title="Lock shipper address to prevent changes"
                                  className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/20 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                                >
                                  {togglingLock === 'sender' ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Lock size={12} />
                                  )}
                                  Lock
                                </button>
                              )}
                            </>
                          )}
                          <span className="text-xs font-bold text-[var(--text-secondary)] bg-[var(--bg-surface-hover)] px-3 py-1 rounded-full">PICKUP</span>
                        </div>
                      </div>

                      {/* Pending Address Alert Banner */}
                      {s.sender_address_pending && !showEditSender && (
                        <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950">
                          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-extrabold text-amber-900">
                              Customer Quick Booking — Pickup Address Needed
                            </p>
                            <p className="text-[11px] text-amber-800">
                              The sender provided PIN code (<strong>{s.sender_pincode || 'N/A'}</strong>) and city (<strong>{s.sender_city || 'N/A'}</strong>). Click <strong>&quot;Complete Address&quot;</strong> above to enter full pickup shipper details.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Feedback Message */}
                      {senderMsg && (
                        <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                          senderMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 border-emerald-300'
                            : 'bg-red-50 dark:bg-red-500/15 text-red-900 border-red-300'
                        }`}>
                          {senderMsg.type === 'success' ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={16} className="text-red-600 shrink-0" />}
                          <span>{senderMsg.text}</span>
                        </div>
                      )}

                      {/* View or Edit Form */}
                      {showEditSender ? (
                        <form onSubmit={(e) => handleUpdateSenderAddress(e, false)} className="space-y-3 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Legal Full Name / Business Name *
                              </label>
                              <input
                                required
                                type="text"
                                value={senderForm.sender_name}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_name: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="Sender full legal name"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Contact Phone
                              </label>
                              <input
                                type="text"
                                value={senderForm.sender_phone}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_phone: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="+91 98765 43210"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Shipper Email
                              </label>
                              <input
                                type="email"
                                value={senderForm.sender_email}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_email: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="shipper@example.com"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                City *
                              </label>
                              <input
                                required
                                type="text"
                                value={senderForm.sender_city}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_city: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="e.g. Chennai"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                              Pickup Street Address *
                            </label>
                            <textarea
                              required
                              rows={2}
                              value={senderForm.sender_address}
                              onChange={e => setSenderForm(prev => ({ ...prev, sender_address: e.target.value }))}
                              className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                              placeholder="Door No, Building, Street, Area"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                State
                              </label>
                              <input
                                type="text"
                                value={senderForm.sender_state}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_state: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="Tamil Nadu"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                PIN Code *
                              </label>
                              <input
                                required
                                type="text"
                                value={senderForm.sender_pincode}
                                onChange={e => setSenderForm(prev => ({ ...prev, sender_pincode: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="600001"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2.5 pt-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setShowEditSender(false)}
                              disabled={updatingSender}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-[var(--text-secondary)] bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:hover:bg-white/10 transition-all cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={updatingSender}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--brand-hover)] hover:bg-[var(--brand-primary)] transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-70"
                            >
                              {updatingSender ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" /> Saving...
                                </>
                              ) : (
                                <>
                                  <Check size={13} strokeWidth={3} /> Save Address
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleUpdateSenderAddress(e, true)}
                              disabled={updatingSender}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-70"
                            >
                              {updatingSender ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" /> Locking...
                                </>
                              ) : (
                                <>
                                  <Lock size={13} /> Save & Lock Address
                                </>
                              )}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="space-y-3 text-sm">
                          <div>
                            <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Full Name</span>
                            <span className="text-base font-bold text-[var(--text-primary)]">{s.sender_name}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Phone</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.sender_phone || '—'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Email</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm truncate block">{s.sender_email || '—'}</span>
                            </div>
                          </div>
                          <div className="pt-1">
                            <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Street Address</span>
                            <span className="font-bold text-[var(--text-primary)] text-sm leading-relaxed block">{s.sender_address || '—'}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">City</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.sender_city || 'Chennai'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">State</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.sender_state || 'Tamil Nadu'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">PIN Code</span>
                              <span className="font-mono font-bold text-[var(--text-primary)] text-sm">{s.sender_pincode || '—'}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Pickup Schedule & Rider */}
                      <div className="bg-[var(--brand-light)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-[var(--text-secondary)] font-semibold flex items-center gap-1.5">
                            <Calendar size={15} className="text-[var(--brand-primary)]" /> Pickup Date & Slot:
                          </span>
                          <span className="font-bold text-[var(--text-primary)]">{s.pickup_date || 'Standard'} ({s.pickup_slot || 'Anytime'})</span>
                        </div>
                        {s.assigned_rider_id && (
                          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)]">
                            <span className="text-[var(--text-secondary)] font-semibold">Assigned Executive:</span>
                            <span className="font-bold text-[var(--brand-hover)]">Rider #{s.assigned_rider_id} {s.assigned_rider_name ? `(${s.assigned_rider_name})` : ''}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Receiver Card */}
                {(() => {
                  const s = currentShipment || shipment || {};
                  const isReceiverLocked = Boolean(s.receiver_address_locked);

                  return (
                    <div className={`premium-bezel p-6 shadow-xs space-y-4 transition-all ${
                      s.receiver_address_pending
                        ? 'border-amber-400 bg-amber-50/10 dark:bg-amber-500/10'
                        : isReceiverLocked
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-[var(--border-soft)]'
                    }`}>
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3 flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Globe size={18} className="text-[var(--brand-primary)]" />
                          <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider">
                            Consignee / Receiver Details
                          </h4>
                          {isReceiverLocked ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/50 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                              <Lock size={11} /> Locked
                            </span>
                          ) : s.receiver_address_pending ? (
                            <span className="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                              Address Pending
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/10 px-2 py-0.5 rounded-md uppercase tracking-wider">
                              Unlocked
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {isReceiverLocked ? (
                            <button
                              type="button"
                              onClick={() => handleToggleLock('receiver', false)}
                              disabled={togglingLock === 'receiver'}
                              className="text-xs font-bold px-3 py-1.5 rounded-lg border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              {togglingLock === 'receiver' ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Unlock size={13} />
                              )}
                              Unlock Address
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowEditReceiver(prev => !prev);
                                  setReceiverMsg(null);
                                }}
                                className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                                  showEditReceiver
                                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] border-[var(--border-strong)]'
                                    : s.receiver_address_pending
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
                                    <Pencil size={13} /> {s.receiver_address_pending ? 'Complete Address' : 'Edit Address'}
                                  </>
                                )}
                              </button>
                              {!showEditReceiver && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleLock('receiver', true)}
                                  disabled={togglingLock === 'receiver'}
                                  title="Lock consignee address to prevent changes"
                                  className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/20 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                                >
                                  {togglingLock === 'receiver' ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Lock size={12} />
                                  )}
                                  Lock
                                </button>
                              )}
                            </>
                          )}
                          <span className="text-xs font-bold text-[var(--text-secondary)] bg-[var(--bg-surface-hover)] px-3 py-1 rounded-full">DELIVERY</span>
                        </div>
                      </div>

                      {/* Pending Address Alert Banner */}
                      {s.receiver_address_pending && !showEditReceiver && (
                        <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950">
                          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-extrabold text-amber-900">
                              Customer Quick Booking — Full Address Needed
                            </p>
                            <p className="text-[11px] text-amber-800">
                              The sender provided country (<strong>{s.receiver_country}</strong>) and postal code (<strong>{s.receiver_pincode || 'N/A'}</strong>). Click <strong>&quot;Complete Address&quot;</strong> above to enter full consignee delivery details.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Feedback Message */}
                      {receiverMsg && (
                        <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                          receiverMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 border-emerald-300'
                            : 'bg-red-50 dark:bg-red-500/15 text-red-900 border-red-300'
                        }`}>
                          {receiverMsg.type === 'success' ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={16} className="text-red-600 shrink-0" />}
                          <span>{receiverMsg.text}</span>
                        </div>
                      )}

                      {/* View or Edit Form */}
                      {showEditReceiver ? (
                        <form onSubmit={(e) => handleUpdateReceiverAddress(e, false)} className="space-y-3 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Legal Full Name *
                              </label>
                              <input
                                required
                                type="text"
                                value={receiverForm.receiver_name}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_name: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="Recipient full legal name"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Contact Phone
                              </label>
                              <input
                                type="text"
                                value={receiverForm.receiver_phone}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_phone: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="+1 555 123 4567"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Consignee Email
                              </label>
                              <input
                                type="email"
                                value={receiverForm.receiver_email}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_email: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="consignee@example.com"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Destination Country *
                              </label>
                              <input
                                required
                                type="text"
                                value={receiverForm.receiver_country}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_country: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="e.g. United States"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                              Delivery Street Address *
                            </label>
                            <textarea
                              required
                              rows={2}
                              value={receiverForm.receiver_address}
                              onChange={e => setReceiverForm(prev => ({ ...prev, receiver_address: e.target.value }))}
                              className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                              placeholder="Building / Suite / Apt, Street Name"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                City *
                              </label>
                              <input
                                required
                                type="text"
                                value={receiverForm.receiver_city}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_city: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="City"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                State / Province
                              </label>
                              <input
                                type="text"
                                value={receiverForm.receiver_state}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_state: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="State / Region"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                                Postal / ZIP Code
                              </label>
                              <input
                                type="text"
                                value={receiverForm.receiver_pincode}
                                onChange={e => setReceiverForm(prev => ({ ...prev, receiver_pincode: e.target.value }))}
                                className="w-full border-2 border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-light)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--text-primary)] bg-[var(--bg-card)] outline-none transition-all"
                                placeholder="ZIP / Postal Code"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2.5 pt-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setShowEditReceiver(false)}
                              disabled={updatingReceiver}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-[var(--text-secondary)] bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:hover:bg-white/10 transition-all cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={updatingReceiver}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--brand-hover)] hover:bg-[var(--brand-primary)] transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-70"
                            >
                              {updatingReceiver ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" /> Saving...
                                </>
                              ) : (
                                <>
                                  <Check size={13} strokeWidth={3} /> Save Address
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleUpdateReceiverAddress(e, true)}
                              disabled={updatingReceiver}
                              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-70"
                            >
                              {updatingReceiver ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" /> Locking...
                                </>
                              ) : (
                                <>
                                  <Lock size={13} /> Save & Lock Address
                                </>
                              )}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="space-y-3 text-sm">
                          <div>
                            <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Legal Full Name</span>
                            <span className="text-base font-bold text-[var(--text-primary)]">{s.receiver_name || '—'}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Contact Phone</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.receiver_phone || '—'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Consignee Email</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm truncate block">{s.receiver_email || '—'}</span>
                            </div>
                          </div>
                          <div className="pt-1">
                            <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Delivery Street Address</span>
                            <span className="font-bold text-[var(--text-primary)] text-sm leading-relaxed block">{s.receiver_address || '—'}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">City</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.receiver_city || '—'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">State / Province</span>
                              <span className="font-bold text-[var(--text-primary)] text-sm">{s.receiver_state || '—'}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Postal / ZIP</span>
                              <span className="font-mono font-bold text-[var(--text-primary)] text-sm">{s.receiver_pincode || '—'}</span>
                            </div>
                          </div>
                          <div className="pt-1">
                            <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Destination Country</span>
                            <span className="font-black text-[var(--brand-hover)] text-base">{s.receiver_country}</span>
                          </div>
                        </div>
                      )}

                      {!showEditReceiver && (
                        <div className="bg-[var(--brand-light)] border border-emerald-300 rounded-xl p-3.5 text-sm text-emerald-950 flex items-center gap-2">
                          <ShieldCheck size={18} className="text-[var(--brand-primary)] shrink-0" />
                          <span className="font-bold">Customs Manifest Ready for {s.receiver_country} clearance</span>
                        </div>
                      )}
                    </div>
                  );
                })()}

              </div>

              {/* Status Action Bar */}
              <div className="bg-[var(--brand-light)] border border-[var(--border-soft)] rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-[var(--text-secondary)] uppercase tracking-wider">Current Status:</span>
                    <span className={`px-3.5 py-1 rounded-full text-xs font-black uppercase border ${getStatusBadgeColor(currentShipment?.status || shipment.status)}`}>
                      {(currentShipment?.status || shipment.status).replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Clone / Rebook button — always visible */}
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      type="button"
                      onClick={handleCloneShipment}
                      disabled={cloning}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Copy size={13} />
                      {cloning ? 'Cloning…' : 'Clone / Rebook'}
                    </button>
                    {cloneMsg && (
                      <span className={`text-xs font-semibold ${cloneMsg.type === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>
                        {cloneMsg.text}
                      </span>
                    )}
                  </div>

                  {/* If terminal state */}
                  {isTerminalShipmentStatus(currentShipment?.status || shipment.status) ? (
                    <span className="text-xs font-bold text-gray-400 dark:text-slate-500 italic">
                      Completed terminal lifecycle state — no further transitions available.
                    </span>
                  ) : (
                    <div className="w-full space-y-3">
                      {/* Advancement Prerequisites Lock Banner */}
                      {(isAddressPending || isKycPending || isPaymentPending) && (
                        <div className="w-full rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-2 animate-in fade-in">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                              <span className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                                Stage Advancement Gated
                              </span>
                            </div>
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Prerequisites must be resolved before advancing to next step:
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {isAddressPending && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                                <MapPin size={12} /> Address Pending
                              </span>
                            )}
                            {isKycPending && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                <ShieldCheck size={12} /> KYC Verification Pending
                              </span>
                            )}
                            {isPaymentPending && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                <CreditCard size={12} /> Payment Pending (₹{((currentShipment || shipment)?.total_price || 0).toLocaleString('en-IN')})
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider">Next Step:</span>
                        <select
                          value={statusVal}
                          onChange={e => {
                            if (e.target.value === 'cancelled') {
                              setPendingCancelConfirm(true);
                              return;
                            }
                            handleUpdateStatus(e.target.value);
                          }}
                          disabled={updatingStatus}
                          className="premium-bezel px-4 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)] disabled:opacity-50"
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
                              .map(st => {
                                const blocker = getAdvancementError(st);
                                return (
                                  <option key={st} value={st} disabled={Boolean(blocker)} className={Boolean(blocker) ? 'text-gray-400 dark:text-slate-500' : ''}>
                                    {Boolean(blocker) ? '🔒 ' : '➔ '}
                                    {STATUS_LABELS[st] || st.replace(/_/g, ' ').toUpperCase()}
                                    {Boolean(blocker) ? ' (Gated)' : ''}
                                  </option>
                                );
                              })}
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
                        {updatingStatus && <span className="text-xs font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1.5"><RefreshCw size={13} className="animate-spin" /> Updating…</span>}
                      </div>
                    </div>
                  )}
                </div>

                {statusMsg && (
                  <p className={`text-xs font-bold ${statusMsg.type === 'error' ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {statusMsg.text}
                  </p>
                )}

                {/* Cancel confirmation panel */}
                {pendingCancelConfirm && (
                  <div className="border border-red-300 bg-red-50 dark:bg-red-500/15 rounded-xl p-4 space-y-3 animate-in slide-in-from-top-2 duration-150">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-black text-red-800">Cancel this shipment?</p>
                        <p className="text-xs text-red-600 mt-0.5">This action is irreversible. The customer will receive a cancellation email with a link to contact support.</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => { setPendingCancelConfirm(false); handleUpdateStatus('cancelled'); }}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black rounded-xl transition-all cursor-pointer shadow-sm"
                      >
                        Yes, Cancel Shipment
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingCancelConfirm(false)}
                        className="px-4 py-2 border border-gray-300 dark:border-white/15 bg-white hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-700 dark:text-slate-300 text-xs font-bold rounded-xl transition-all cursor-pointer"
                      >
                        Go Back
                      </button>
                    </div>
                  </div>
                )}

                {/* Payment reminder buttons (shown when payment is not yet collected) */}
                {!isTerminalShipmentStatus(currentShipment?.status || shipment.status) &&
                  shipment.payment_status && shipment.payment_status !== 'paid' && (
                  <div className="border-t border-amber-200 pt-3 flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold text-amber-700 flex items-center gap-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      Payment pending — remind customer:
                    </span>
                    <button
                      type="button"
                      onClick={handleSendEmailReminder}
                      disabled={sendingEmailReminder}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Mail size={13} className={sendingEmailReminder ? 'animate-pulse' : ''} />
                      {sendingEmailReminder ? 'Sending…' : 'Remind via Email'}
                    </button>
                    <a
                      href={`tel:${shipment.sender_phone || shipment.customer_phone || ''}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-amber-400 text-amber-700 hover:bg-amber-50 dark:bg-amber-500/15 text-xs font-bold transition-all cursor-pointer"
                    >
                      <Phone size={13} />
                      Remind via Phone
                    </a>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* TAB 2: PACKAGE & WEIGHTS */}
          {activeTab === 'package' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* Header with Verify Measurements Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--brand-light)] p-4 rounded-2xl border border-[var(--border-soft)]">
                <div>
                  <h3 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
                    <Scale size={16} className="text-[var(--brand-primary)]" /> Cargo Weights & Warehouse Verification
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">Compare customer booked weights vs calibrated warehouse scale measurements</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditMeasurements(true)}
                  className="px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-xs cursor-pointer self-start sm:self-auto shrink-0"
                >
                  <Scale size={14} /> Verify Scale Weight & Dimensions
                </button>
              </div>

              {/* Weight Comparison Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="premium-bezel p-5">
                  <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-widest block">Actual Weight</span>
                  <p className="text-3xl font-black text-[var(--text-primary)] mt-1">{shipment.actual_weight} <span className="text-sm font-bold text-[var(--text-muted)]">KG</span></p>
                </div>
                <div className="premium-bezel p-5">
                  <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-widest block">Volumetric Weight</span>
                  <p className="text-3xl font-black text-[var(--text-primary)] mt-1">{shipment.volumetric_weight != null ? shipment.volumetric_weight : '—'} <span className="text-sm font-bold text-[var(--text-muted)]">KG</span></p>
                </div>
                <div className="bg-[var(--brand-light)] border-2 border-[var(--brand-muted)] rounded-2xl p-5 shadow-xs">
                  <span className="text-xs font-bold text-[var(--brand-hover)] uppercase tracking-widest block">Billed Chargeable Weight</span>
                  <p className="text-3xl font-black text-[var(--brand-hover)] mt-1">{shipment.chargeable_weight != null ? shipment.chargeable_weight : shipment.actual_weight} <span className="text-sm font-bold text-[var(--brand-hover)]">KG</span></p>
                </div>
                <div className="premium-bezel p-5">
                  <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-widest block">Verified Scale Weight</span>
                  <p className="text-3xl font-black text-[var(--brand-hover)] mt-1">{shipment.verified_scale_weight != null ? `${shipment.verified_scale_weight} KG` : 'Pending Scale'}</p>
                  {shipment.weight_mismatch_pct != null && shipment.weight_mismatch_pct > 0 && (
                    <span className="inline-block mt-1 text-[10px] font-bold text-amber-700 bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 rounded-md">
                      +{shipment.weight_mismatch_pct}% Divergence
                    </span>
                  )}
                </div>
              </div>

              {/* Multi-Box Parcel Breakdown if multi-box consignment */}
              {parsedBoxes && parsedBoxes.length > 0 && (
                <div className="premium-bezel p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
                    <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
                      <Box size={18} className="text-[var(--brand-primary)]" /> Multi-Box Parcel Breakdown ({parsedBoxes.length} {parsedBoxes.length === 1 ? 'Box' : 'Boxes'})
                    </h4>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-[var(--brand-light)] text-[var(--brand-hover)]">
                      Multi-Piece Consignment
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-soft)] text-[var(--text-secondary)] font-bold uppercase tracking-wider">
                          <th className="py-2.5 px-3">Box #</th>
                          <th className="py-2.5 px-3">Dimensions (L × W × H)</th>
                          <th className="py-2.5 px-3">Volumetric Weight (÷5000)</th>
                          <th className="py-2.5 px-3">Actual Weight</th>
                          <th className="py-2.5 px-3">Chargeable Weight</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-soft)]">
                        {parsedBoxes.map((box: any, idx: number) => {
                          const bVol = box.volumetric_weight != null ? box.volumetric_weight : (box.length && box.width && box.height ? Math.round((box.length * box.width * box.height / 5000) * 100) / 100 : 0);
                          const bAct = Number(box.actual_weight || 0);
                          const bChg = Math.max(bVol, bAct);
                          return (
                            <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-white/5 font-medium">
                              <td className="py-2.5 px-3 font-bold text-[var(--text-primary)]">Box {idx + 1}</td>
                              <td className="py-2.5 px-3 font-mono">{box.length} × {box.width} × {box.height} cm</td>
                              <td className="py-2.5 px-3">{bVol.toFixed(2)} KG</td>
                              <td className="py-2.5 px-3 font-bold text-[var(--text-primary)]">{bAct > 0 ? `${bAct.toFixed(2)} KG` : '—'}</td>
                              <td className="py-2.5 px-3 font-black text-[var(--brand-hover)]">{bChg > 0 ? `${bChg.toFixed(2)} KG` : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Package Specifications */}
              <div className="premium-bezel p-6 shadow-xs space-y-4">
                <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 dark:border-white/10 pb-3">
                  <Box size={18} className="text-[var(--brand-primary)]" /> Cargo Description & Dimensions
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                  <div>
                    <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Category</span>
                    <span className="font-bold text-[var(--text-primary)] text-sm sm:text-base">{shipment.category || 'General Cargo'}</span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Declared Customs Value</span>
                    <span className="font-bold text-[var(--text-primary)] text-sm sm:text-base">{shipment.declared_value ? `₹${shipment.declared_value.toLocaleString('en-IN')}` : 'Not Specified'}</span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Dimensions (L × W × H)</span>
                    <span className="font-bold text-[var(--text-primary)] text-sm sm:text-base">
                      {shipment.length && shipment.width && shipment.height ? `${shipment.length} × ${shipment.width} × ${shipment.height} cm` : 'Standard Box'}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Item Description</span>
                  <p className="text-sm font-semibold text-[var(--text-primary)] bg-[var(--brand-light)] p-4 rounded-xl border border-[var(--border-soft)] mt-1">
                    {shipment.item_description || 'General commercial/personal parcel goods.'}
                  </p>
                </div>

                {shipment.special_instructions && (
                  <div className="pt-1">
                    <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Special Instructions</span>
                    <p className="text-sm font-semibold text-[var(--brand-hover)] bg-[var(--brand-light)] p-3.5 rounded-xl border border-[var(--brand-hover)] mt-1">
                      {shipment.special_instructions}
                    </p>
                  </div>
                )}
              </div>

              {/* Warehouse Verification Photos if available */}
              {(shipment.scale_photo_url || shipment.package_photo_url) && (
                <div className="premium-bezel p-6 shadow-xs space-y-3">
                  <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider">Warehouse Verification Photos</h4>
                  <div className="grid grid-cols-2 gap-4">
                    {shipment.scale_photo_url && (
                      <div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1.5">Scale Weight Display</span>
                        <img src={shipment.scale_photo_url} alt="Scale Photo" className="w-full h-44 object-cover rounded-xl border border-[var(--border-soft)]" />
                      </div>
                    )}
                    {shipment.package_photo_url && (
                      <div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1.5">Package Visual</span>
                        <img src={shipment.package_photo_url} alt="Package Photo" className="w-full h-44 object-cover rounded-xl border border-[var(--border-soft)]" />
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
                <div className="premium-bezel p-6 shadow-xs space-y-4">
                  <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 dark:border-white/10 pb-3">
                    <DollarSign size={18} className="text-[var(--brand-primary)]" /> Tariff & Surcharge Breakdown
                  </h4>

                  <div className="space-y-3.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)] font-medium">Base Freight Tariff</span>
                      <span className="font-bold text-[var(--text-primary)]">₹{(shipment.base_price || ((shipment.total_price || 0) / 1.18)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>

                    {shipment.fuel_surcharge != null && shipment.fuel_surcharge > 0 && (
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)] font-medium">Fuel Surcharge</span>
                        <span className="font-bold text-[var(--text-primary)]">+₹{shipment.fuel_surcharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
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
                        <span className="text-[var(--text-secondary)] font-medium">GST (18% Mandatory)</span>
                        <span className="font-bold text-[var(--text-primary)]">₹{shipment.gst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.discount_amount != null && shipment.discount_amount > 0 && (
                      <div className="flex justify-between text-[var(--brand-primary)] font-bold">
                        <span>Coupon Discount {shipment.coupon_code ? `(${shipment.coupon_code})` : ''}</span>
                        <span>-₹{shipment.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.wallet_amount_used != null && shipment.wallet_amount_used > 0 && (
                      <div className="flex justify-between text-[var(--brand-hover)] font-bold bg-[var(--brand-light)] px-3 py-1.5 rounded-lg">
                        <span>UniEx Wallet Credits</span>
                        <span>-₹{shipment.wallet_amount_used.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.advance_amount != null && (
                      <div className="flex justify-between text-slate-700 dark:text-slate-300 font-semibold border-t border-dashed border-[var(--border-soft)] pt-2 mt-2">
                        <span>Advance Collected at Booking</span>
                        <span>₹{Number(shipment.advance_amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    {shipment.balance_due != null && shipment.balance_due > 0 && (
                      <div className="flex justify-between text-amber-800 dark:text-amber-300 font-black bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700">
                        <span className="flex items-center gap-1.5"><AlertCircle size={14} /> Revised Balance Due</span>
                        <span>₹{Number(shipment.balance_due).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}

                    <div className="flex justify-between text-lg font-black border-t-2 border-[var(--border-soft)] pt-3 text-[var(--text-primary)]">
                      <span>TOTAL INVOICED</span>
                      <span className="text-[var(--brand-hover)]">₹{(shipment.total_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                {/* Payment & Audit Info */}
                <div className="premium-bezel p-6 shadow-xs space-y-4">
                  <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 dark:border-white/10 pb-3">
                    <CreditCard size={18} className="text-[var(--brand-primary)]" /> Payment Gateway Records
                  </h4>

                  <div className="space-y-3.5 text-sm">
                    <div>
                      <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Payment Method</span>
                      <span className="font-bold text-[var(--text-primary)] uppercase text-sm sm:text-base">{shipment.payment_mode ? shipment.payment_mode.replace(/_/g, ' ') : 'PREPAID ONLINE'}</span>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Payment Status</span>
                      <span className={`inline-block mt-0.5 px-3 py-1 rounded-full font-black text-xs uppercase tracking-wider ${
                        shipment.payment_status === 'paid' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-900 border border-emerald-300' : 'bg-amber-100 dark:bg-amber-500/15 text-amber-900 border border-amber-300'
                      }`}>
                        {shipment.payment_status || 'PENDING'}
                      </span>
                    </div>
                    {shipment.payment_id && (
                      <div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Gateway Payment ID</span>
                        <span className="font-mono font-bold text-[var(--text-primary)] text-sm">{shipment.payment_id}</span>
                      </div>
                    )}
                    {shipment.payment_reference && (
                      <div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Transaction Reference</span>
                        <span className="font-mono font-bold text-[var(--text-primary)] text-sm">{shipment.payment_reference}</span>
                      </div>
                    )}
                    {shipment.invoice_number && (
                      <div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block mb-1">Invoice Number</span>
                        <span className="font-mono font-bold text-[var(--brand-hover)] text-sm">{shipment.invoice_number}</span>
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
              <div className="bg-[var(--brand-light)] border border-[var(--brand-muted)] rounded-2xl p-5 sm:p-6">
                <h4 className="text-sm font-black text-[var(--text-primary)] uppercase tracking-wider mb-4 flex items-center justify-between">
                  <span>Delivery Milestone Timeline</span>
                  <span className="text-xs font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] px-3 py-1 rounded-full border border-[var(--brand-muted)]">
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
                            ? 'border-emerald-200 bg-emerald-50/70 dark:bg-emerald-500/20 text-[var(--text-primary)] font-semibold'
                            : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--text-muted)] font-normal opacity-60'
                        }`}
                      >
                        <div className="flex justify-center mb-1.5">
                          {isDone ? (
                            <CheckCircle2 size={16} className="text-[var(--brand-primary)]" />
                          ) : (
                            <div className={`w-4 h-4 rounded-full border-2 ${isCur ? 'border-[var(--brand-primary)] bg-[var(--bg-card)] ring-2 ring-[var(--brand-primary)]/30' : 'border-[var(--border-strong)]'}`} />
                          )}
                        </div>
                        <p className="text-xs leading-tight font-medium">{st.label}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              {/* 3PL Carrier Operations Card — hidden for terminal states */}
              {!isTerminalShipmentStatus(currentShipment?.status || shipment.status) && <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                      <Truck size={17} />
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        3PL Vendor Carrier & Gateway Tracking
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {shipment.courier_name || 'Linehaul Partner'}:
                        </span>
                        {shipment.carrier_awb ? (
                          <div className="flex items-center gap-1.5 font-mono font-black text-indigo-700 dark:text-indigo-300 text-sm">
                            <span>{shipment.carrier_awb}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(shipment.carrier_awb);
                                alert('Carrier AWB copied to clipboard');
                              }}
                              className="text-[var(--text-muted)] hover:text-indigo-600 p-0.5 rounded cursor-pointer"
                              title="Copy carrier tracking AWB"
                            >
                              <Tag size={13} />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                            Pending 3PL Booking
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {shipment.carrier_awb ? (
                      <>
                        <button
                          type="button"
                          onClick={handleDownload3plLabel}
                          disabled={downloadingCarrierLabel}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <Download size={13} className={downloadingCarrierLabel ? 'animate-bounce' : ''} />
                          <span>{downloadingCarrierLabel ? 'Fetching Label…' : '3PL Label'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSyncCarrierTracking}
                          disabled={syncingTracking}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-default)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw size={13} className={syncingTracking ? 'animate-spin' : ''} />
                          <span>Sync Gateways</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          value={selectedCarrier}
                          onChange={(e) => setSelectedCarrier(e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] text-xs font-bold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option value="atlantic">Atlantic Courier (Economy Express API)</option>
                          <option value="dhl">DHL Express (Worldwide Air)</option>
                          <option value="fedex">FedEx International Priority</option>
                          <option value="ups">UPS Worldwide Express</option>
                          <option value="aramex">Aramex Middle East Direct</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleBook3plCarrier}
                          disabled={bookingCarrier}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <Plane size={13} className={bookingCarrier ? 'animate-pulse' : ''} />
                          <span>{bookingCarrier ? 'Booking Consignment…' : 'Book with Carrier'}</span>
                        </button>
                      </div>
                    )}

                    <button
                      onClick={() => {
                        if (!showAddEvent) {
                          const curSt = currentShipment?.status || shipment.status;
                          setEventStatus(getNextDefaultStatus(curSt));
                        }
                        setShowAddEvent(v => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <Plus size={14} /> {showAddEvent ? 'Close Form' : 'Add Milestone'}
                    </button>
                  </div>
                </div>

                {carrierActionMsg && (
                  <div className={`p-3 rounded-xl text-xs font-bold flex items-center justify-between gap-2 ${
                    carrierActionMsg.type === 'success' ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20' : 'bg-red-500/10 text-red-800 dark:text-red-300 border border-red-500/20'
                  }`}>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0" />
                      <span>{carrierActionMsg.text}</span>
                    </div>
                    <button onClick={() => setCarrierActionMsg(null)} className="p-0.5 hover:opacity-70 cursor-pointer">
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>}

              {!isTerminalShipmentStatus(currentShipment?.status || shipment.status) && eventMsg && (
                <div className={`p-3.5 rounded-xl text-xs font-bold ${
                  eventMsg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-200' : 'bg-red-50 dark:bg-red-500/15 text-red-800 border border-red-200'
                }`}>
                  {eventMsg.text}
                </div>
              )}

              {/* Add Tracking Form */}
              {!isTerminalShipmentStatus(currentShipment?.status || shipment.status) && showAddEvent && (
                <form onSubmit={handleCreateEvent} className="bg-[var(--bg-card)] border-2 border-[var(--brand-primary)]/30 rounded-2xl p-5 space-y-4 shadow-sm animate-in slide-in-from-top-2">
                  <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">New Milestone Entry</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase mb-1">Checkpoint Status *</label>
                      <select
                        value={eventStatus}
                        onChange={e => setEventStatus(e.target.value)}
                        className="w-full border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                      >
                        <optgroup label="Current Stage Note">
                          <option value={currentShipment?.status || shipment.status}>
                            {(currentShipment?.status || shipment.status).replace(/_/g, ' ').toUpperCase()} (CURRENT STAGE NOTE)
                          </option>
                        </optgroup>
                        <optgroup label="Lifecycle Milestones">
                          {[
                            'pickup_assigned', 'picked_up', 'received_hub', 'weight_verified', 'manifested', 
                            'dispatched', 'in_transit', 'arrived_destination', 'customs_cleared', 
                            'out_for_delivery', 'delivered'
                          ].filter(st => st !== (currentShipment?.status || shipment.status)).map(st => (
                            <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Exceptions / Special States">
                          {['on_hold', 'ndr', 'cancelled'].filter(st => st !== (currentShipment?.status || shipment.status)).map(st => (
                            <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase mb-1">Checkpoint Location</label>
                      <input
                        type="text"
                        value={eventLocation}
                        onChange={e => setEventLocation(e.target.value)}
                        placeholder="e.g. Dubai Hub / London Heathrow"
                        className="w-full border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase mb-1">Milestone Description / Remarks</label>
                    <input
                      type="text"
                      value={eventDesc}
                      onChange={e => setEventDesc(e.target.value)}
                      placeholder="e.g. Customs clearance completed successfully. Package handed to local driver."
                      className="w-full border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddEvent(false)}
                      className="px-4 py-2 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-400 rounded-xl text-xs font-bold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 cursor-pointer"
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
                <div className="p-10 text-center bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-white/10 text-xs text-gray-500 dark:text-slate-400 font-medium">
                  No tracking milestones ingested yet. Click above to record the first event.
                </div>
              ) : (
                <div className="relative pl-6 border-l-2 border-[var(--brand-muted)] space-y-6 ml-3 py-2">
                  {shipment.tracking_events.map((ev: any, idx: number) => (
                    <div key={ev.id || idx} className="relative group">
                      <div className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-[var(--brand-primary)] ring-4 ring-[var(--brand-light)]" />
                      <div className="premium-bezel p-4 relative group transition-all">
                        {editingTrackingId === ev.id ? (
                          <form onSubmit={(e) => handleUpdateTracking(e, ev.id)} className="space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                              <select 
                                value={editTrackForm.status} 
                                onChange={e => setEditTrackForm({...editTrackForm, status: e.target.value})}
                                className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs"
                              >
                                {['booked', 'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit', 'arrived_destination', 'customs_cleared', 'out_for_delivery', 'delivered', 'ndr', 'on_hold'].map(st => (
                                  <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
                                ))}
                              </select>
                              <input 
                                type="datetime-local" 
                                value={editTrackForm.timestamp} 
                                onChange={e => setEditTrackForm({...editTrackForm, timestamp: e.target.value})}
                                className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs"
                              />
                            </div>
                            <input 
                              type="text" 
                              placeholder="Location" 
                              value={editTrackForm.location} 
                              onChange={e => setEditTrackForm({...editTrackForm, location: e.target.value})}
                              className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs"
                            />
                            <textarea 
                              placeholder="Description" 
                              value={editTrackForm.description} 
                              onChange={e => setEditTrackForm({...editTrackForm, description: e.target.value})}
                              className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs resize-none"
                              rows={2}
                            />
                            <div className="flex gap-2 justify-end">
                              <button type="button" onClick={() => setEditingTrackingId(null)} className="px-2 py-1 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 rounded text-xs">Cancel</button>
                              <button type="submit" className="px-2 py-1 bg-[var(--brand-primary)] text-white rounded text-xs font-bold">Save</button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                              <button onClick={() => startEditTracking(ev)} className="p-1.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 rounded-md text-gray-600 dark:text-slate-400" title="Edit">
                                <Edit2 size={13} />
                              </button>
                              <button onClick={() => handleDeleteTracking(ev.id)} disabled={isDeletingTracking === ev.id} className="p-1.5 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:bg-red-500/15 rounded-md text-red-600 disabled:opacity-50" title="Delete">
                                <Trash2 size={13} />
                              </button>
                            </div>
                            <div className="flex items-center justify-between flex-wrap gap-2 mb-1 pr-16">
                              <span className="font-extrabold text-xs text-gray-900 dark:text-white uppercase">
                                {ev.status.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[11px] text-gray-400 dark:text-slate-500 font-medium">
                                {formatDateTime(ev.timestamp, 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                              </span>
                            </div>
                            {ev.location && (
                              <p className="text-xs font-bold text-[var(--brand-primary)] flex items-center gap-1">
                                <MapPin size={12} /> {ev.location}
                              </p>
                            )}
                            {ev.description && (
                              <p className="text-xs text-gray-600 dark:text-slate-400 mt-1 font-medium leading-relaxed">
                                {ev.description}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

          {/* TAB 5: PERFORMA INVOICE */}
          {activeTab === 'proforma' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Toast */}
              {invoiceToast && (
                <div className={`p-3.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-sm ${
                  invoiceToast.type === 'success' 
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-200' 
                    : invoiceToast.type === 'error'
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 border border-rose-200'
                    : 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 border border-blue-200'
                }`}>
                  <div className="flex items-center gap-2">
                    {invoiceToast.type === 'success' && <CheckCircle2 size={16} className="text-emerald-600" />}
                    {invoiceToast.type === 'error' && <AlertTriangle size={16} className="text-rose-600" />}
                    {invoiceToast.type === 'info' && <Clock size={16} className="text-blue-600" />}
                    <span>{invoiceToast.text}</span>
                  </div>
                  <button onClick={() => setInvoiceToast(null)} className="text-gray-400 hover:text-gray-700 dark:text-slate-300"><X size={14} /></button>
                </div>
              )}

              {loadingInvoice && !invoice ? (
                <div className="p-12 text-center text-gray-400 dark:text-slate-500 flex flex-col items-center gap-3">
                  <RefreshCw className="animate-spin text-[var(--brand-primary)]" size={28} />
                  <span className="text-xs font-semibold">Loading performa invoice details...</span>
                </div>
              ) : !invoice ? (
                <div className="p-8 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl text-center space-y-3">
                  <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">Unable to load performa invoice record.</p>
                  <button onClick={fetchInvoiceData} className="btn-primary text-xs">
                    <RefreshCw size={14} /> Retry
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Performa Control Banner */}
                  <div className="premium-bezel p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="text-base font-black text-gray-900 dark:text-white">Performa Invoice</span>
                        <span className="font-mono text-xs font-bold text-[var(--brand-primary)]">#{invoice.invoice_number}</span>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          invoice.status === 'confirmed' 
                            ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-300' 
                            : 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 border border-amber-300'
                        }`}>
                          {invoice.status === 'confirmed' ? <Lock size={12} /> : <Clock size={12} />}
                          {invoice.status === 'confirmed' ? 'Confirmed & Locked' : 'Draft — Needs Review'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        Customs Declaration & Itemized Valuation for Air Express Export
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      {/* Autosave Pill */}
                      {invoice.status === 'draft' && (
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-medium text-gray-600 dark:text-slate-400">
                          {invoiceSaveStatus === 'saved' && <><Check size={13} className="text-emerald-600" /> <span>Saved</span></>}
                          {invoiceSaveStatus === 'saving' && <><RefreshCw size={13} className="text-amber-600 animate-spin" /> <span className="text-amber-700">Saving...</span></>}
                          {invoiceSaveStatus === 'unsaved' && <><span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> <span className="text-gray-600 dark:text-slate-400">Unsaved</span></>}
                          {invoiceSaveStatus === 'error' && <><AlertTriangle size={13} className="text-rose-600" /> <span className="text-rose-700">Save Error</span></>}
                        </div>
                      )}

                      {/* Reopen Button */}
                      {invoice.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={handleReopenInvoice}
                          disabled={reopeningInvoice}
                          className="px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:bg-amber-500/15 text-amber-900 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {reopeningInvoice ? <RefreshCw size={13} className="animate-spin" /> : <Unlock size={13} />}
                          Reopen for Edit
                        </button>
                      )}

                      {/* Confirm & Lock Button */}
                      {invoice.status === 'draft' && (
                        <button
                          type="button"
                          onClick={handleConfirmInvoice}
                          disabled={confirmingInvoice}
                          className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          {confirmingInvoice ? <RefreshCw size={13} className="animate-spin" /> : <Lock size={13} />}
                          Confirm & Lock Invoice
                        </button>
                      )}

                      {/* Download Performa PDF */}
                      <button
                        type="button"
                        onClick={handleDownloadProforma}
                        disabled={downloadingProforma}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                          invoice.status === 'confirmed'
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                            : 'bg-[var(--bg-card)] text-gray-700 dark:text-slate-300 border border-gray-300 dark:border-white/15 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 shadow-xs'
                        }`}
                        title={invoice.status === 'draft' ? 'Download Draft PDF' : 'Download official Proforma Invoice PDF'}
                      >
                        {downloadingProforma ? <RefreshCw size={13} className="animate-spin" /> : <Printer size={13} />}
                        Download PDF
                      </button>

                      {/* Fullpage Editor Link */}
                      <a
                        href={`/invoices/${shipment.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-xl border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-400 hover:text-gray-900 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-xs flex items-center gap-1"
                        title="Open in dedicated fullpage editor"
                      >
                        <ExternalLink size={14} />
                      </a>
                    </div>
                  </div>

                  {/* Validation errors banner */}
                  {invoiceValidationErrors.length > 0 && (
                    <div className="p-4 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 rounded-2xl text-xs text-rose-800 space-y-1">
                      <div className="font-bold flex items-center gap-1.5 text-rose-900">
                        <AlertTriangle size={15} /> Validation Required Before Confirmation:
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 pl-1">
                        {invoiceValidationErrors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Shipper & Consignee Box */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Shipper Box */}
                    <div className="premium-bezel p-5 space-y-3 shadow-xs">
                      <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-2">
                        <span className="text-xs font-extrabold text-[var(--brand-hover)] uppercase tracking-wider flex items-center gap-1.5">
                          <User size={14} /> Shipper / Exporter
                        </span>
                        <span className="text-[10px] text-gray-400 dark:text-slate-500 font-bold">Origin (India)</span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-0.5">Shipper Name *</label>
                          {invoice.status === 'confirmed' ? (
                            <div className="font-bold text-gray-900 dark:text-white">{invoice.shipper_name || '—'}</div>
                          ) : (
                            <input
                              type="text"
                              value={invoice.shipper_name || ''}
                              onChange={e => handleInvoiceFieldChange('shipper_name', e.target.value)}
                              className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-[var(--brand-primary)] outline-none"
                            />
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-0.5">Street Address *</label>
                          {invoice.status === 'confirmed' ? (
                            <div className="text-gray-700 dark:text-slate-300 whitespace-pre-wrap">{invoice.shipper_address || '—'}</div>
                          ) : (
                            <textarea
                              rows={2}
                              value={invoice.shipper_address || ''}
                              onChange={e => handleInvoiceFieldChange('shipper_address', e.target.value)}
                              className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-[var(--brand-primary)] outline-none resize-none"
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">City</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-700 dark:text-slate-300">{invoice.shipper_city || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.shipper_city || ''}
                                onChange={e => handleInvoiceFieldChange('shipper_city', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs outline-none"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">State</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-700 dark:text-slate-300">{invoice.shipper_state || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.shipper_state || ''}
                                onChange={e => handleInvoiceFieldChange('shipper_state', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs outline-none"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">Pincode</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-700 dark:text-slate-300 font-mono">{invoice.shipper_pincode || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.shipper_pincode || ''}
                                onChange={e => handleInvoiceFieldChange('shipper_pincode', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                              />
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-gray-100 dark:border-white/10">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">PAN / Aadhaar</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="font-mono text-gray-800 dark:text-slate-200">{invoice.shipper_pan || invoice.shipper_aadhaar || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.shipper_pan || invoice.shipper_aadhaar || ''}
                                onChange={e => handleInvoiceFieldChange('shipper_pan', e.target.value)}
                                placeholder="PAN/Aadhaar"
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-mono uppercase outline-none"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">GSTIN / IEC</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="font-mono text-gray-800 dark:text-slate-200">{invoice.shipper_gstin || invoice.shipper_iec || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.shipper_gstin || invoice.shipper_iec || ''}
                                onChange={e => handleInvoiceFieldChange('shipper_gstin', e.target.value)}
                                placeholder="GSTIN/IEC"
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-mono uppercase outline-none"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Consignee Box */}
                    <div className="premium-bezel p-5 space-y-3 shadow-xs">
                      <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-2">
                        <span className="text-xs font-extrabold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                          <Building2 size={14} /> Consignee / Receiver
                        </span>
                        <span className="text-[10px] text-gray-400 dark:text-slate-500 font-bold">Dest: {invoice.destination_country || 'International'}</span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-0.5">Consignee Name *</label>
                          {invoice.status === 'confirmed' ? (
                            <div className="font-bold text-gray-900 dark:text-white">{invoice.consignee_name || '—'}</div>
                          ) : (
                            <input
                              type="text"
                              value={invoice.consignee_name || ''}
                              onChange={e => handleInvoiceFieldChange('consignee_name', e.target.value)}
                              className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-0.5">Delivery Address *</label>
                          {invoice.status === 'confirmed' ? (
                            <div className="text-gray-700 dark:text-slate-300 whitespace-pre-wrap">{invoice.consignee_address || '—'}</div>
                          ) : (
                            <textarea
                              rows={2}
                              value={invoice.consignee_address || ''}
                              onChange={e => handleInvoiceFieldChange('consignee_address', e.target.value)}
                              className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">City</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-700 dark:text-slate-300">{invoice.consignee_city || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.consignee_city || ''}
                                onChange={e => handleInvoiceFieldChange('consignee_city', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs outline-none"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">Country</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-900 dark:text-white font-bold">{invoice.consignee_country || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.consignee_country || ''}
                                onChange={e => handleInvoiceFieldChange('consignee_country', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-bold outline-none"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">Postal Code</label>
                            {invoice.status === 'confirmed' ? (
                              <div className="text-gray-700 dark:text-slate-300 font-mono">{invoice.consignee_pincode || '—'}</div>
                            ) : (
                              <input
                                type="text"
                                value={invoice.consignee_pincode || ''}
                                onChange={e => handleInvoiceFieldChange('consignee_pincode', e.target.value)}
                                className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                              />
                            )}
                          </div>
                        </div>

                        <div className="pt-1 border-t border-gray-100 dark:border-white/10">
                          <label className="block text-[10px] font-bold text-gray-500 dark:text-slate-400 mb-0.5">Consignee Tax ID / VAT / Passport</label>
                          {invoice.status === 'confirmed' ? (
                            <div className="font-mono text-gray-800 dark:text-slate-200">{invoice.consignee_tax_id || '—'}</div>
                          ) : (
                            <input
                              type="text"
                              value={invoice.consignee_tax_id || ''}
                              onChange={e => handleInvoiceFieldChange('consignee_tax_id', e.target.value)}
                              placeholder="VAT/Tax ID"
                              className="w-full border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Goods Items Table */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                        <Coins size={14} className="text-amber-600" /> Itemized Goods & Valuation
                      </h4>
                      {invoice.status === 'draft' && (
                        <button
                          type="button"
                          onClick={handleInvoiceAddItem}
                          className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Plus size={13} /> Add Item Row
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto border border-gray-200 dark:border-white/10 rounded-xl bg-[var(--bg-card)] shadow-xs">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-600 dark:text-slate-400 font-bold border-b border-gray-200 dark:border-white/10">
                          <tr>
                            <th className="p-2.5 w-10 text-center">#</th>
                            <th className="p-2.5 min-w-[200px]">Description</th>
                            <th className="p-2.5 w-28">HSN Code</th>
                            <th className="p-2.5 w-16 text-center">Qty</th>
                            <th className="p-2.5 w-20">Unit</th>
                            <th className="p-2.5 w-24 text-right">Unit Val (₹)</th>
                            <th className="p-2.5 w-24 text-right">Total (₹)</th>
                            {invoice.status === 'draft' && <th className="p-2.5 w-10 text-center"></th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                          {(invoice?.items_json || []).map((it, idx) => {
                            const itemQty = Number(it.quantity ?? (it as any).qty ?? 1);
                            const itemUnitVal = Number(it.unit_value ?? 0);
                            const lineTotal = itemQty * itemUnitVal;
                            return (
                              <tr key={idx} className="hover:bg-gray-50/60 dark:bg-gray-500/15 dark:bg-white/5">
                                <td className="p-2.5 text-center text-gray-400 dark:text-slate-500 font-mono">{idx + 1}</td>
                                <td className="p-2.5">
                                  {invoice.status === 'confirmed' ? (
                                    <span className="font-semibold text-gray-800 dark:text-slate-200">{it.description}</span>
                                  ) : (
                                    <input
                                      type="text"
                                      value={it.description || ''}
                                      onChange={e => handleInvoiceItemChange(idx, 'description', e.target.value)}
                                      className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs outline-none"
                                    />
                                  )}
                                </td>
                                <td className="p-2.5">
                                  {invoice.status === 'confirmed' ? (
                                    <span className="font-mono text-gray-700 dark:text-slate-300">{it.hsn_code || '—'}</span>
                                  ) : (
                                    <input
                                      type="text"
                                      value={it.hsn_code || ''}
                                      onChange={e => handleInvoiceItemChange(idx, 'hsn_code', e.target.value)}
                                      className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 font-mono text-xs outline-none"
                                    />
                                  )}
                                </td>
                                <td className="p-2.5 text-center">
                                  {invoice.status === 'confirmed' ? (
                                    <span className="font-mono font-bold text-gray-800 dark:text-slate-200">{itemQty}</span>
                                  ) : (
                                    <input
                                      type="number"
                                      min="1"
                                      value={it.quantity ?? (it as any).qty ?? ''}
                                      onChange={e => handleInvoiceItemChange(idx, 'quantity', Number(e.target.value))}
                                      className="w-full text-center border border-gray-200 dark:border-white/10 rounded px-1 py-1 font-mono text-xs outline-none"
                                    />
                                  )}
                                </td>
                                <td className="p-2.5">
                                  {invoice.status === 'confirmed' ? (
                                    <span className="text-gray-700 dark:text-slate-300 uppercase">{it.unit || 'NOS'}</span>
                                  ) : (
                                    <input
                                      type="text"
                                      value={it.unit || 'NOS'}
                                      onChange={e => handleInvoiceItemChange(idx, 'unit', e.target.value)}
                                      className="w-full border border-gray-200 dark:border-white/10 rounded px-2 py-1 text-xs uppercase outline-none"
                                    />
                                  )}
                                </td>
                                <td className="p-2.5 text-right">
                                  {invoice.status === 'confirmed' ? (
                                    <span className="font-mono text-gray-800 dark:text-slate-200">₹{itemUnitVal.toLocaleString()}</span>
                                  ) : (
                                    <input
                                      type="number"
                                      min="0"
                                      step="10"
                                      value={it.unit_value || ''}
                                      onChange={e => handleInvoiceItemChange(idx, 'unit_value', Number(e.target.value))}
                                      className="w-full text-right border border-gray-200 dark:border-white/10 rounded px-2 py-1 font-mono text-xs outline-none"
                                    />
                                  )}
                                </td>
                                <td className="p-2.5 text-right font-mono font-bold text-emerald-700">
                                  ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                </td>
                                {invoice.status === 'draft' && (
                                  <td className="p-2.5 text-center">
                                    {invoice.items_json.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleInvoiceRemoveItem(idx)}
                                        className="text-gray-400 dark:text-slate-500 hover:text-rose-600 p-1"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Summary Bar */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 p-4 rounded-xl">
                      <div className="text-xs text-gray-600 dark:text-slate-400">
                        <span className="font-bold text-gray-700 dark:text-slate-300 block">Amount in Words:</span>
                        <span className="italic text-amber-800 font-medium">{invoice.amount_in_words || 'Calculated upon confirmation'}</span>
                      </div>
                      <div className="text-xs text-right space-y-1 w-full sm:w-auto">
                        <div className="text-gray-500 dark:text-slate-400">Subtotal: <b className="font-mono text-gray-900">₹{Number(invoice.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></div>
                        <div className="text-sm font-extrabold text-gray-900 dark:text-white pt-1 border-t border-gray-200 dark:border-white/10">
                          Grand Total: <span className="font-mono text-emerald-700 text-base">₹{Number(invoice.grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Declaration block */}
                  <div className="bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl p-4 space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider block">Customs Declaration Statement</label>
                    {invoice.status === 'confirmed' ? (
                      <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed italic">{invoice.declaration_text}</p>
                    ) : (
                      <textarea
                        rows={2}
                        value={invoice.declaration_text || ''}
                        onChange={e => handleInvoiceFieldChange('declaration_text', e.target.value)}
                        className="w-full border border-gray-200 dark:border-white/10 rounded-lg p-2 text-xs text-gray-800 dark:text-slate-200 outline-none leading-relaxed resize-none"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Modal: Warehouse Scale Weight & Box Measurement Verification */}
        {showEditMeasurements && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
            <div className="bg-[var(--bg-card)] border border-[var(--border-soft)] w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[var(--brand-light)] text-[var(--brand-primary)] flex items-center justify-center font-bold">
                    <Scale size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-[var(--text-primary)]">Warehouse Weight & Measurement Verification</h3>
                    <p className="text-xs text-[var(--text-secondary)]">Consignment: <b className="font-mono text-[var(--brand-primary)]">{shipment.booking_number}</b></p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditMeasurements(false)}
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <form onSubmit={handleSaveMeasurements} className="p-6 overflow-y-auto space-y-5 flex-1">
                {measurementMsg && (
                  <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                    measurementMsg.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                      : 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                  }`}>
                    {measurementMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                    <span>{measurementMsg.text}</span>
                  </div>
                )}

                {/* Calibrated Scale Weight Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                      <Scale size={13} className="text-[var(--brand-primary)]" /> Calibrated Scale Actual Weight (KG) *
                    </label>
                    <span className="text-xs text-[var(--text-secondary)]">Booked: <b>{shipment.actual_weight || '—'} KG</b></span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="1000"
                    required
                    value={scaleWeightInput}
                    onChange={e => setScaleWeightInput(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    placeholder="e.g. 2.75"
                    className="w-full px-4 py-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-input)] text-[var(--text-primary)] text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                  {typeof scaleWeightInput === 'number' && shipment.actual_weight && (
                    <div className="flex items-center gap-2 text-xs pt-1">
                      {scaleWeightInput > shipment.actual_weight ? (
                        <span className="text-amber-700 dark:text-amber-400 font-bold flex items-center gap-1">
                          <AlertTriangle size={13} />
                          +{((scaleWeightInput - shipment.actual_weight) / shipment.actual_weight * 100).toFixed(1)}% heavier than booked. Additional balance will be calculated automatically.
                        </span>
                      ) : scaleWeightInput < shipment.actual_weight ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 size={13} />
                          -{(Math.abs(scaleWeightInput - shipment.actual_weight) / shipment.actual_weight * 100).toFixed(1)}% lighter than booked.
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-bold flex items-center gap-1">
                          <CheckCircle2 size={13} /> Exact match with customer booked weight.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Boxes Dimensions List */}
                <div className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                      <Box size={13} className="text-[var(--brand-primary)]" /> Box Dimensions (Length × Width × Height in cm)
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditBoxes(prev => [...prev, { length: 0, width: 0, height: 0, actual_weight: 0 }])}
                      className="px-2.5 py-1 text-xs font-bold bg-[var(--brand-light)] hover:bg-[var(--brand-muted)] text-[var(--brand-hover)] rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} /> Add Box
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                    {editBoxes.map((b, idx) => (
                      <div key={idx} className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)]">
                          <span>Box #{idx + 1}</span>
                          {editBoxes.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setEditBoxes(prev => prev.filter((_, i) => i !== idx))}
                              className="text-rose-600 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          <div>
                            <span className="text-[10px] text-gray-500 font-bold block mb-0.5">L (cm)</span>
                            <input
                              type="number"
                              min="0"
                              value={b.length || ''}
                              onChange={e => {
                                const val = parseFloat(e.target.value) || 0;
                                setEditBoxes(prev => prev.map((box, i) => i === idx ? { ...box, length: val } : box));
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] text-xs font-bold bg-[var(--bg-input)] text-[var(--text-primary)]"
                              placeholder="L"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-500 font-bold block mb-0.5">W (cm)</span>
                            <input
                              type="number"
                              min="0"
                              value={b.width || ''}
                              onChange={e => {
                                const val = parseFloat(e.target.value) || 0;
                                setEditBoxes(prev => prev.map((box, i) => i === idx ? { ...box, width: val } : box));
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] text-xs font-bold bg-[var(--bg-input)] text-[var(--text-primary)]"
                              placeholder="W"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-500 font-bold block mb-0.5">H (cm)</span>
                            <input
                              type="number"
                              min="0"
                              value={b.height || ''}
                              onChange={e => {
                                const val = parseFloat(e.target.value) || 0;
                                setEditBoxes(prev => prev.map((box, i) => i === idx ? { ...box, height: val } : box));
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] text-xs font-bold bg-[var(--bg-input)] text-[var(--text-primary)]"
                              placeholder="H"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-500 font-bold block mb-0.5">Weight (kg)</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={b.actual_weight || ''}
                              onChange={e => {
                                const val = parseFloat(e.target.value) || 0;
                                setEditBoxes(prev => prev.map((box, i) => i === idx ? { ...box, actual_weight: val } : box));
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] text-xs font-bold bg-[var(--bg-input)] text-[var(--text-primary)]"
                              placeholder="kg"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Warehouse Notes */}
                <div className="space-y-1.5 pt-2 border-t border-[var(--border-soft)]">
                  <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider block">
                    Warehouse Inspection Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={measurementNotes}
                    onChange={e => setMeasurementNotes(e.target.value)}
                    placeholder="e.g. Repackaged into sturdy carton; weighed at Hub scale #2"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-input)] text-[var(--text-primary)] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                </div>

                {/* Footer Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-soft)]">
                  <button
                    type="button"
                    onClick={() => setShowEditMeasurements(false)}
                    disabled={updatingMeasurements}
                    className="px-4 py-2 border border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingMeasurements}
                    className="px-5 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-black rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {updatingMeasurements ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {updatingMeasurements ? 'Saving…' : 'Save & Verify Measurements'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        </div>

      </div>
    </div>,
    document.body
  );
}
