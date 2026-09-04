'use client';

import React, { useEffect, useState, useCallback, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  shipmentsApi, ShipmentOut,
  kycApi, KYCDoc,
  addressesApi, SavedAddress, SavedAddressCreate,
} from '@/lib/api';
import {
  Package, ArrowRight, Search, ChevronRight,
  Phone, HelpCircle, AlertCircle, CheckCircle2,
  Truck, PackageSearch, RefreshCw, Send, MessageSquare,
  X, Clock, Sparkles, ShieldCheck, MapPin, Plus,
  Trash2, Upload, FileText, CheckCircle, AlertTriangle,
  Building, Home, Briefcase, FileUp, Loader2,
} from 'lucide-react';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fadeUp, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

// ─── Constants ─────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = [
  'pending', 'booked', 'confirmed', 'pickup_assigned', 'assigned', 'driver_assigned',
  'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit',
  'customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared',
  'out_for_delivery', 'ndr',
];

const JOURNEY_STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

const STATUS_HUMAN: Record<string, string> = {
  pending:             'Booking Confirmed (Pending)',
  booked:              'Booking Confirmed',
  confirmed:           'Booking Confirmed',
  pickup_assigned:     'Pickup Scheduled',
  assigned:            'Pickup Scheduled',
  driver_assigned:     'Pickup Scheduled',
  picked_up:           'Picked Up',
  received_hub:        'Picked Up (Hub Ingestion)',
  weight_verified:     'Picked Up (Weight Verified)',
  manifested:          'Picked Up (Manifested)',
  dispatched:          'In Transit (Dispatched)',
  in_transit:          'In Transit',
  arrived_destination: 'In Transit (Arrived Dest Hub)',
  customs_delay:       'Customs Delay',
  customs_issue:       'Customs Delay',
  customs_hold:        'Customs Delay',
  on_hold:             'Customs Delay (On Hold)',
  customs_cleared:     'Customs Cleared',
  out_for_delivery:    'Out for Delivery',
  delivered:           'Delivered ✓',
  cancelled:           'Shipment Cancelled',
  ndr:                 'Non-Delivery Report (NDR)',
};

const STATUS_SHORT: Record<string, string> = {
  pending:          'Pending',
  booked:           'Booked',
  confirmed:        'Scheduled',
  assigned:         'Pickup Assigned',
  pickup_assigned:  'Pickup Assigned',
  picked_up:        'Picked Up',
  received_hub:     'Hub Inward',
  weight_verified:  'Weight Verified',
  awb_generated:    'AWB Ready',
  vendor_allocated: 'Linehaul Allocated',
  dispatched:       'Dispatched',
  in_transit:       'In Transit',
  customs_cleared:  'Customs Cleared',
  out_for_delivery: 'Out for Delivery',
  delivered:        'Delivered',
  cancelled:        'Cancelled',
  on_hold:          'On Hold',
  ndr:              'NDR Issue',
  returned:         'Returned',
  return_to_origin: 'RTO',
};

const STATUS_PILL: Record<string, string> = {
  pending:             'bg-amber-50   text-amber-700 border border-amber-200',
  booked:              'bg-blue-50    text-blue-700 border border-blue-200',
  confirmed:           'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pickup_assigned:     'bg-blue-50    text-blue-700 border border-blue-200',
  assigned:            'bg-blue-50    text-blue-700 border border-blue-200',
  driver_assigned:     'bg-blue-50    text-blue-700 border border-blue-200',
  picked_up:           'bg-purple-50  text-purple-700 border border-purple-200',
  received_hub:        'bg-purple-50  text-purple-700 border border-purple-200',
  weight_verified:     'bg-purple-50  text-purple-700 border border-purple-200',
  manifested:          'bg-purple-50  text-purple-700 border border-purple-200',
  dispatched:          'bg-orange-50  text-orange-700 border border-orange-200',
  in_transit:          'bg-orange-50  text-orange-700 border border-orange-200',
  arrived_destination: 'bg-orange-50  text-orange-700 border border-orange-200',
  customs_delay:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_issue:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_hold:        'bg-rose-50    text-rose-700 border border-rose-200',
  on_hold:             'bg-amber-50   text-amber-700 border border-amber-200',
  customs_cleared:     'bg-teal-50    text-teal-700 border border-teal-200',
  out_for_delivery:    'bg-sky-50     text-sky-700 border border-sky-200',
  delivered:           'bg-[#EAF5EB]  text-[#2C6E35] border border-[#C6E6C9]',
  cancelled:           'bg-red-50     text-red-700 border border-red-200',
  ndr:                 'bg-rose-50    text-rose-700 border border-rose-200',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = JOURNEY_STEPS.length - 1; i >= 0; i--) {
    if (JOURNEY_STEPS[i].statuses.includes(s)) return i;
  }
  return 0;
}

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return ''; }
}

// ─── Shipment progress bar ─────────────────────────────────────────────────────

function ShipmentProgress({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <div className="flex items-center gap-2 text-red-500 text-sm font-medium">
        <AlertCircle size={15} /> This shipment was cancelled
      </div>
    );
  }

  const currentIdx = statusToStepIndex(status);

  return (
    <div>
      {/* Progress rail */}
      <div className="flex items-center">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              {/* Dot */}
              <div
                className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                  done    ? 'bg-[#2C6E35]' :
                  current ? 'bg-[#2C6E35] ring-[3px] ring-[#EAF5EB]' :
                            'bg-gray-100'
                }`}
              >
                {done ? (
                  <CheckCircle2 size={12} className="text-white" strokeWidth={3} />
                ) : current ? (
                  <div className="w-2 h-2 bg-white rounded-full" />
                ) : null}
              </div>
              {/* Connector */}
              {i < JOURNEY_STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 transition-colors ${done ? 'bg-[#2C6E35]' : 'bg-gray-100'}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Labels — desktop */}
      <div className="hidden sm:flex mt-2">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex-1 last:flex-none text-center">
              <span className={`text-[10px] leading-tight font-medium ${
                current ? 'text-[#2C6E35] font-semibold' :
                done    ? 'text-gray-400' :
                          'text-gray-300'
              }`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Current label — mobile only */}
      <p className="sm:hidden text-xs text-[#2C6E35] font-semibold mt-2 text-center">
        {JOURNEY_STEPS[currentIdx]?.label ?? ''}
      </p>
    </div>
  );
}

// ─── Active shipment card ──────────────────────────────────────────────────────

function ActiveShipmentCard({ shipment }: { shipment: ShipmentOut }) {
  const from = shipment.sender_city ?? 'India';
  const to   = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600';

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] overflow-hidden">
      {/* Top row */}
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0">
            <Truck size={17} className="text-[#2C6E35]" strokeWidth={2} />
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-bold text-[#171A17] text-base leading-tight">
              <span>{from}</span>
              <ChevronRight size={13} className="text-gray-300 shrink-0" strokeWidth={3} />
              <span>{to}</span>
            </div>
            <p className="text-xs text-[#9CA39C] font-medium mt-0.5">
              {[shipment.courier_name, `#${shipment.booking_number}`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <span className={`text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${pill}`}>
          {human}
        </span>
      </div>

      {/* Progress */}
      <div className="px-5 pb-4">
        <ShipmentProgress status={shipment.status} />
      </div>

      {/* ETA badge */}
      {shipment.estimated_days && (
        <div className="px-5 pb-3 flex items-center gap-1.5">
          <Clock size={12} className="text-[#2C6E35]" strokeWidth={2.5} />
          <span className="text-xs text-[#565C56] font-medium">
            Estimated delivery: <strong className="text-[#2C6E35]">{shipment.estimated_days}</strong>
          </span>
        </div>
      )}

      {/* Footer */}
      <div className="border-t border-gray-50 px-5 py-3.5 flex items-center justify-between gap-4">
        <p className="text-xs text-[#9CA39C] font-medium truncate">
          {shipment.awb_number
            ? <>AWB: <span className="font-mono text-[#565C56]">{shipment.awb_number}</span></>
            : <span className="italic">Tracking number not yet assigned</span>}
        </p>
        <Link
          href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
          className="shrink-0 inline-flex items-center gap-1.5 text-sm font-bold text-[#2C6E35] hover:text-[#1A4A22] transition-colors"
        >
          Track shipment <ArrowRight size={13} strokeWidth={2.5} />
        </Link>
      </div>
    </div>
  );
}

// ─── Recent shipment row ────────────────────────────────────────────────────────

function RecentShipmentRow({ shipment }: { shipment: ShipmentOut }) {
  const from  = shipment.sender_city ?? 'India';
  const to    = shipment.receiver_country;
  const statusLabel = STATUS_SHORT[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600 border-gray-200';
  const isCompleted = shipment.status === 'delivered' || shipment.status === 'cancelled';

  const sendAgainParams = new URLSearchParams({
    receiver_country: shipment.receiver_country,
    receiver_name: shipment.receiver_name,
    receiver_city: shipment.receiver_city ?? '',
  });

  return (
    <div className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl hover:bg-white hover:shadow-[var(--shadow-card)] transition-all">
      <Link
        href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
        className="flex items-center gap-3.5 flex-1 min-w-0"
      >
        <div className="w-9 h-9 bg-[#F9FBF9] rounded-xl flex items-center justify-center shrink-0 border border-gray-100 group-hover:border-[#EAF5EB] transition-colors">
          <Package size={15} className="text-[#2C6E35]" strokeWidth={2} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[#171A17] font-semibold text-sm leading-snug">
            <span className="truncate max-w-[120px] sm:max-w-none">{from}</span>
            <ChevronRight size={11} className="text-gray-300 shrink-0" strokeWidth={3} />
            <span className="truncate max-w-[120px] sm:max-w-none text-[#171A17] font-bold">{to}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#8A928A]">
            {shipment.courier_name && (
              <span className="font-medium text-[#565C56]">{shipment.courier_name}</span>
            )}
            {shipment.courier_name && <span>·</span>}
            <span>{fmtDate(shipment.created_at)}</span>
          </div>
        </div>

        <div className="shrink-0 flex items-center">
          <span className={`inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap capitalize ${pill}`}>
            {statusLabel}
          </span>
        </div>
      </Link>

      <div className="shrink-0 pl-1">
        {isCompleted ? (
          <Link
            href={`/book?${sendAgainParams.toString()}`}
            className="flex items-center gap-1 text-xs font-bold text-[#2C6E35] border border-[#2C6E35]/20 bg-[#EAF5EB] hover:bg-[#2C6E35] hover:text-white px-2.5 py-1 rounded-xl transition-all"
            title="Send again to same destination"
          >
            <RefreshCw size={11} strokeWidth={2.5} /> Again
          </Link>
        ) : (
          <Link
            href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-[#2C6E35] hover:bg-[#EAF5EB] transition-colors"
          >
            <ArrowRight size={14} strokeWidth={2.5} />
          </Link>
        )}
      </div>
    </div>
  );
}

// ─── First-time onboarding modal ───────────────────────────────────────────────

function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 sm:p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div
          className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          onClick={onClose}
        />

        <motion.div
          className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
        >
          <div className="bg-gradient-to-br from-[#2C6E35] to-[#1A4A22] px-6 pt-8 pb-6 text-white">
            <div className="w-12 h-12 bg-white/15 rounded-2xl flex items-center justify-center mb-4">
              <Sparkles size={22} strokeWidth={2} />
            </div>
            <h2 className="text-2xl font-bold leading-tight">Welcome to UniEx!</h2>
            <p className="text-white/80 text-sm mt-1 font-medium">
              International shipping, made simple.
            </p>
          </div>

          <div className="px-6 py-5 space-y-4">
            {[
              { icon: '📦', title: 'Book a shipment', desc: 'Get an instant quote and arrange pickup in minutes.' },
              { icon: '📍', title: 'Track in real time', desc: 'Follow your package from pickup to delivery.' },
              { icon: '💬', title: 'We\'re here to help', desc: 'WhatsApp or call us — always a real person.' },
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="text-xl shrink-0">{step.icon}</span>
                <div>
                  <p className="text-sm font-bold text-[#171A17]">{step.title}</p>
                  <p className="text-xs text-[#9CA39C] mt-0.5 font-medium">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="px-6 pb-6 flex gap-3">
            <Link
              href="/book"
              className="flex-1 flex items-center justify-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold py-3 rounded-2xl transition-all"
              onClick={onClose}
            >
              Send your first package <ArrowRight size={14} strokeWidth={2.5} />
            </Link>
            <button
              onClick={onClose}
              className="shrink-0 px-4 py-3 bg-gray-50 hover:bg-gray-100 text-[#565C56] text-sm font-semibold rounded-2xl transition-all"
            >
              Later
            </button>
          </div>

          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center text-white transition-colors"
            aria-label="Close"
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Inline track form ─────────────────────────────────────────────────────────

function TrackForm() {
  const router = useRouter();
  const [val, setVal] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = val.trim();
    if (q) router.push(`/track?q=${encodeURIComponent(q)}`);
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 mt-4">
      <div className="relative flex-1">
        <Search
          size={15}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
        <input
          type="text"
          value={val}
          onChange={e => setVal(e.target.value)}
          placeholder="Tracking number or AWB"
          aria-label="Enter your tracking number or AWB"
          className="w-full pl-10 pr-3 py-3 border-2 border-gray-100 rounded-xl bg-[#F9FBF9] focus:bg-white text-sm font-medium text-[#171A17] placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] transition-all"
        />
      </div>
      <button
        type="submit"
        disabled={!val.trim()}
        className="shrink-0 px-5 py-3 bg-[#171A17] hover:bg-[#2C6E35] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all"
      >
        Track
      </button>
    </form>
  );
}

function openDocInNewTab(fileUrl: string, fileName: string) {
  if (!fileUrl) return;
  if (fileUrl.startsWith('data:')) {
    try {
      const parts = fileUrl.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = window.atob(parts[1]);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);
      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }
      const blob = new Blob([uInt8Array], { type: contentType });
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, '_blank');
      if (win) win.focus();
    } catch (e) {
      console.warn('Failed to parse base64 data URL', e);
      const win = window.open();
      if (win) {
        win.document.write(`<img src="${fileUrl}" style="max-width:100%;" alt="${fileName}"/>`);
      }
    }
  } else {
    window.open(fileUrl, '_blank');
  }
}

// ─── KYC Verification Hub Section ──────────────────────────────────────────────

function KYCSection() {
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [statusInfo, setStatusInfo] = useState<{ all_approved: boolean; documents: KYCDoc[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedType, setSelectedType] = useState<string>('aadhaar');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileData, setFileData] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadKYCData = useCallback(() => {
    setLoading(true);
    Promise.all([kycApi.list(), kycApi.status()])
      .then(([listData, statusData]) => {
        setDocs(listData);
        setStatusInfo(statusData);
      })
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadKYCData();
  }, [loadKYCData]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setFileData(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile && !fileData) {
      setMsg({ type: 'error', text: 'Please select a document file to upload.' });
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const docType = selectedType === 'gst_iec' ? 'gst_certificate' : selectedType;
      await kycApi.upload({
        doc_type: docType,
        file: selectedFile,
        file_url: fileData,
        file_name: fileName || `${docType}_doc`,
      });
      setMsg({ type: 'success', text: 'KYC Document submitted successfully for verification!' });
      setShowUploadModal(false);
      setSelectedFile(null);
      setFileData('');
      setFileName('');
      loadKYCData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to upload KYC document.' });
    } finally {
      setUploading(false);
    }
  };

  const DOC_TYPES = [
    { id: 'aadhaar', label: 'Aadhaar Card', desc: 'Government issued 12-digit UIDAI card (Front & Back)' },
    { id: 'pan', label: 'PAN Card', desc: 'Permanent Account Number card for tax & custom clearance' },
    { id: 'passport', label: 'Passport', desc: 'First and last page of valid Indian Passport' },
    { id: 'driving_license', label: 'Driving License', desc: 'State transport issued driving license' },
    { id: 'gst_iec', label: 'GST / IEC Certificate', desc: 'Import Export Code or Business Tax Certificate' },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EAF5EB] flex items-center justify-center shrink-0">
              <ShieldCheck size={24} className="text-[#2C6E35]" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#171A17]">KYC Verification Hub</h2>
              <p className="text-sm text-[#565C56] mt-0.5">
                Mandatory identity & address proof verification for international shipping compliance.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center justify-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold px-5 py-3 rounded-2xl transition-all shadow-sm shrink-0"
          >
            <Upload size={16} /> Upload Document
          </button>
        </div>

        <div className="mt-5">
          {statusInfo?.all_approved ? (
            <div className="bg-[#EAF5EB] border border-[#2C6E35]/20 rounded-2xl p-4 flex items-center gap-3 text-[#2C6E35]">
              <CheckCircle size={20} className="shrink-0" />
              <div>
                <p className="font-bold text-sm">Account Verified ✅</p>
                <p className="text-xs text-[#2C6E35]/80 font-medium">All submitted KYC documents have been verified and approved.</p>
              </div>
            </div>
          ) : docs.some(d => d.status === 'rejected') ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center gap-3 text-red-700">
              <AlertTriangle size={20} className="shrink-0" />
              <div>
                <p className="font-bold text-sm">Action Required ⚠️</p>
                <p className="text-xs text-red-600 font-medium">One or more submitted documents were rejected. Please review rejection notes below and re-upload.</p>
              </div>
            </div>
          ) : docs.length > 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-amber-800">
              <Clock size={20} className="shrink-0" />
              <div>
                <p className="font-bold text-sm">Under Verification ⏳</p>
                <p className="text-xs text-amber-700 font-medium">Your submitted documents are currently being reviewed by our compliance team.</p>
              </div>
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center gap-3 text-blue-800">
              <FileText size={20} className="shrink-0" />
              <div>
                <p className="font-bold text-sm">Verification Pending</p>
                <p className="text-xs text-blue-700 font-medium">Upload at least one government ID proof (Aadhaar, Passport, PAN) to enable quick customs clearance.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {msg && (
        <div className={`p-4 rounded-2xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {DOC_TYPES.map(dt => {
          const submitted = docs.find(d => d.doc_type === dt.id);
          return (
            <div key={dt.id} className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center">
                    <FileText size={18} className="text-[#2C6E35]" />
                  </div>
                  {submitted ? (
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                      submitted.status === 'approved' ? 'bg-[#EAF5EB] text-[#2C6E35]' :
                      submitted.status === 'rejected' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {submitted.status.toUpperCase()}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-gray-400">Not Uploaded</span>
                  )}
                </div>
                <h3 className="font-bold text-[#171A17] text-base">{dt.label}</h3>
                <p className="text-xs text-[#9CA39C] mt-1 leading-relaxed">{dt.desc}</p>
                {submitted?.rejection_reason && (
                  <p className="mt-3 text-xs text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-100">
                    <strong>Reason:</strong> {submitted.rejection_reason}
                  </p>
                )}
              </div>
              <button
                onClick={() => {
                  setSelectedType(dt.id);
                  setShowUploadModal(true);
                }}
                className="mt-4 w-full py-2.5 bg-[#F9FBF9] hover:bg-[#EAF5EB] text-[#2C6E35] font-bold text-xs rounded-xl border border-gray-200 transition-colors"
              >
                {submitted ? 'Re-upload / Update' : 'Upload Document'}
              </button>
            </div>
          );
        })}
      </div>

      {docs.length > 0 && (
        <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-bold text-[#171A17] text-base mb-4">Uploaded Documents History</h3>
          <div className="divide-y divide-gray-100">
            {docs.map(d => (
              <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <FileUp size={18} className="text-[#2C6E35]" />
                  <div>
                    <p className="text-sm font-bold text-[#171A17] capitalize">{d.doc_type.replace('_', ' ')}</p>
                    <p className="text-xs text-[#9CA39C] flex items-center gap-2">
                      <span>{d.file_name || 'Document'} · {new Date(d.created_at).toLocaleDateString('en-IN')}</span>
                      {d.file_url && (
                        <button
                          type="button"
                          onClick={() => openDocInNewTab(d.file_url, d.file_name || 'KYC_Doc')}
                          className="text-[#2C6E35] font-bold hover:underline"
                        >
                          View File ↗
                        </button>
                      )}
                    </p>
                  </div>
                </div>
                <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                  d.status === 'approved' ? 'bg-[#EAF5EB] text-[#2C6E35]' :
                  d.status === 'rejected' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                }`}>
                  {d.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button
              onClick={() => setShowUploadModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-[#171A17] mb-1">Upload KYC Document</h3>
            <p className="text-xs text-[#565C56] mb-5">Select document type and upload a clear photo/PDF copy.</p>

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2">
                  Document Type
                </label>
                <select
                  value={selectedType}
                  onChange={e => setSelectedType(e.target.value)}
                  className="w-full border-2 border-[#CBD2CB] rounded-2xl px-4 py-3 text-sm font-bold text-[#171A17] bg-[#F9FBF9] focus:outline-none focus:border-[#2C6E35]"
                >
                  {DOC_TYPES.map(dt => (
                    <option key={dt.id} value={dt.id}>{dt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2">
                  Select File (Image / PDF)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileChange}
                  className="w-full border-2 border-dashed border-[#CBD2CB] rounded-2xl p-4 text-xs font-medium text-[#565C56] bg-[#F9FBF9] hover:border-[#2C6E35] transition-colors"
                />
                {fileName && <p className="text-xs text-[#2C6E35] font-semibold mt-1">Selected: {fileName}</p>}
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="submit"
                  disabled={uploading || !fileData}
                  className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-50 text-white font-bold py-3 rounded-2xl text-sm transition-all flex items-center justify-center gap-2"
                >
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : 'Submit for Verification'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-3 bg-gray-100 text-[#565C56] font-semibold text-sm rounded-2xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Saved Address Book Section ───────────────────────────────────────────────

function AddressesSection() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState<SavedAddressCreate>({
    label: 'Home',
    full_name: '',
    phone: '',
    address_line1: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
    is_default: false,
  });

  const loadAddresses = useCallback(() => {
    setLoading(true);
    addressesApi.list()
      .then(data => setAddresses(data))
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.full_name?.trim() || !form.address_line1?.trim() || !form.city?.trim() || !form.state?.trim() || !form.pincode?.trim()) {
      setMsg({ type: 'error', text: 'Please fill in all required fields: Name, Address, City, State, and Pincode.' });
      return;
    }
    if (form.country?.toLowerCase() === 'india' && !/^[1-9]\d{5}$/.test(form.pincode.trim())) {
      setMsg({ type: 'error', text: 'Please enter a valid 6-digit Indian PIN code.' });
      return;
    }
    if (form.phone && form.phone.trim()) {
      const cleanPhone = form.phone.replace(/[\s-]/g, '');
      if (form.country?.toLowerCase() === 'india' && !/^[6-9]\d{9}$/.test(cleanPhone) && !/^\+?91[6-9]\d{9}$/.test(cleanPhone)) {
        setMsg({ type: 'error', text: 'Please enter a valid 10-digit mobile number.' });
        return;
      }
    }
    setSubmitting(true);
    setMsg(null);
    try {
      await addressesApi.create(form);
      setMsg({ type: 'success', text: 'Address saved successfully!' });
      setShowAddModal(false);
      setForm({
        label: 'Home',
        full_name: '',
        phone: '',
        address_line1: '',
        city: '',
        state: '',
        pincode: '',
        country: 'India',
        is_default: false,
      });
      loadAddresses();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to save address.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to remove this address?')) return;
    try {
      await addressesApi.delete(id);
      setMsg({ type: 'success', text: 'Address removed.' });
      loadAddresses();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete address.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF5EB] flex items-center justify-center shrink-0">
            <MapPin size={24} className="text-[#2C6E35]" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#171A17]">Saved Addresses</h2>
            <p className="text-sm text-[#565C56] mt-0.5">
              Manage your frequent sender and receiver pickup/delivery addresses for 1-click booking autofill.
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold px-5 py-3 rounded-2xl transition-all shadow-sm shrink-0"
        >
          <Plus size={16} /> Add Address
        </button>
      </div>

      {msg && (
        <div className={`p-4 rounded-2xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-[#9CA39C]">Loading saved addresses...</div>
      ) : addresses.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center">
          <MapPin size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="font-bold text-[#171A17] text-base">No saved addresses yet</h3>
          <p className="text-xs text-[#9CA39C] mt-1 max-w-sm mx-auto">
            Save your home or office address to automatically autofill booking forms when creating shipments.
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="mt-4 px-5 py-2.5 bg-[#2C6E35] text-white font-bold text-xs rounded-xl"
          >
            Add your first address
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {addresses.map(addr => (
            <div key={addr.id} className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#EAF5EB] text-[#2C6E35] flex items-center gap-1">
                    {addr.label?.toLowerCase() === 'home' ? <Home size={12} /> : addr.label?.toLowerCase() === 'office' ? <Briefcase size={12} /> : <Building size={12} />}
                    {addr.label || 'Address'}
                  </span>
                  {addr.is_default && (
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md">
                      Default
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-[#171A17] text-base">{addr.full_name}</h4>
                {addr.phone && <p className="text-xs text-[#565C56] mt-0.5">📞 {addr.phone}</p>}
                <p className="text-xs text-[#565C56] mt-2 leading-relaxed">
                  {addr.address_line1}, {addr.city}{addr.state ? `, ${addr.state}` : ''} {addr.pincode ? `- ${addr.pincode}` : ''}, {addr.country}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => handleDelete(addr.id)}
                  className="text-xs text-red-600 hover:text-red-800 font-semibold flex items-center gap-1 px-2 py-1 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowAddModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-[#171A17] mb-1">Add New Address</h3>
            <p className="text-xs text-[#565C56] mb-5">Save address details for 1-click booking autofill.</p>

            <form onSubmit={handleAddSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Label</label>
                <input
                  type="text"
                  placeholder="e.g. Home, Office, Chennai Warehouse"
                  value={form.label}
                  onChange={e => setForm({ ...form, label: e.target.value })}
                  className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={e => setForm({ ...form, full_name: e.target.value })}
                    className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone || ''}
                    onChange={e => setForm({ ...form, phone: e.target.value })}
                    className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Address Line 1 *</label>
                <input
                  type="text"
                  required
                  placeholder="Street address, apartment, suite"
                  value={form.address_line1}
                  onChange={e => setForm({ ...form, address_line1: e.target.value })}
                  className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">City *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Chennai"
                    value={form.city}
                    onChange={e => setForm({ ...form, city: e.target.value })}
                    className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">State *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Tamil Nadu"
                    value={form.state || ''}
                    onChange={e => setForm({ ...form, state: e.target.value })}
                    className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Pincode *</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="e.g. 600032"
                    value={form.pincode || ''}
                    onChange={e => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                    className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-1">Country</label>
                <input
                  type="text"
                  value={form.country}
                  onChange={e => setForm({ ...form, country: e.target.value })}
                  className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171A17]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="is_default"
                  checked={form.is_default || false}
                  onChange={e => setForm({ ...form, is_default: e.target.checked })}
                  className="w-4 h-4 text-[#2C6E35] rounded accent-[#2C6E35]"
                />
                <label htmlFor="is_default" className="text-xs font-semibold text-[#171A17]">Set as default address</label>
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold py-3 rounded-2xl text-sm transition-all flex items-center justify-center gap-2"
                >
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : 'Save Address'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-3 bg-gray-100 text-[#565C56] font-semibold text-sm rounded-2xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'shipments' | 'kyc' | 'addresses'>('shipments');
  const [shipments, setShipments] = useState<ShipmentOut[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    if (!loading && !isLoggedIn) {
      router.replace('/login');
      return;
    }
    if (!loading && isLoggedIn && user?.role && ['superadmin', 'admin', 'operations', 'finance', 'crm'].includes(user.role)) {
      router.replace('/admin');
    }
  }, [loading, isLoggedIn, user, router]);

  const loadShipments = useCallback(() => {
    setFetching(true);
    setFetchError('');
    shipmentsApi.list()
      .then(data => {
        const sorted = [...data].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setShipments(sorted);
        if (sorted.length === 0 && typeof window !== 'undefined') {
          const dismissed = localStorage.getItem('uniex_onboarding_dismissed');
          if (!dismissed) setShowOnboarding(true);
        }
      })
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (isLoggedIn) loadShipments();
  }, [isLoggedIn, loadShipments]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-[3px] border-[#2C6E35] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-[#9CA39C] font-medium">Just a moment…</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) return null;

  const firstName = user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0] ?? 'there';
  const activeShipments = shipments.filter(s => ACTIVE_STATUSES.includes(s.status));
  const recentShipments = shipments.slice(0, 5);
  const hasShipments = shipments.length > 0;

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('uniex_onboarding_dismissed', '1');
    }
  };

  return (
    <div className="min-h-screen">
      {showOnboarding && <OnboardingModal onClose={dismissOnboarding} />}
      <WhatsAppButton />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">

        {/* WELCOME HEADER */}
        <motion.section
          className="mb-8"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#2C6E35] mb-1">
                {getGreeting()} 👋
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-[#171A17] tracking-tight leading-tight">
                {firstName !== 'there' ? (
                  <>Welcome back, <span className="text-[#2C6E35]">{firstName}</span>.</>
                ) : (
                  'Welcome back.'
                )}
              </h1>
              <p className="text-[#565C56] mt-1 text-sm sm:text-base font-medium">
                Manage your shipments, KYC compliance, and saved address book.
              </p>
            </div>
          </div>
        </motion.section>

        {/* DASHBOARD TABS */}
        <div className="flex items-center gap-2 border-b border-gray-200 mb-8 pb-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab('shipments')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm transition-all whitespace-nowrap ${
              activeTab === 'shipments'
                ? 'bg-[#2C6E35] text-white shadow-sm'
                : 'text-[#565C56] hover:bg-gray-100 hover:text-[#171A17]'
            }`}
          >
            <Package size={16} /> My Shipments
            {shipments.length > 0 && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                activeTab === 'shipments' ? 'bg-white/20 text-white' : 'bg-gray-100 text-[#565C56]'
              }`}>
                {shipments.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('kyc')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm transition-all whitespace-nowrap ${
              activeTab === 'kyc'
                ? 'bg-[#2C6E35] text-white shadow-sm'
                : 'text-[#565C56] hover:bg-gray-100 hover:text-[#171A17]'
            }`}
          >
            <ShieldCheck size={16} /> KYC Verification
          </button>

          <button
            onClick={() => setActiveTab('addresses')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm transition-all whitespace-nowrap ${
              activeTab === 'addresses'
                ? 'bg-[#2C6E35] text-white shadow-sm'
                : 'text-[#565C56] hover:bg-gray-100 hover:text-[#171A17]'
            }`}
          >
            <MapPin size={16} /> Saved Addresses
          </button>
        </div>

        {/* TAB CONTENTS */}
        {activeTab === 'kyc' && <KYCSection />}
        {activeTab === 'addresses' && <AddressesSection />}

        {activeTab === 'shipments' && (
          <div className="space-y-10">
            {/* PRIMARY ACTIONS */}
            <motion.section
              variants={fastStagger}
              initial="hidden"
              animate="show"
            >
              <div className="grid sm:grid-cols-2 gap-4 lg:gap-6">
                <motion.div variants={staggerItem}>
                  <Link
                    href="/book"
                    className="group flex flex-col h-full bg-[#171A17] hover:bg-[#2C6E35] text-white rounded-3xl p-6 shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="w-11 h-11 bg-white/10 rounded-2xl flex items-center justify-center mb-4 group-hover:bg-white/15 transition-colors">
                      <Send size={20} strokeWidth={2} />
                    </div>
                    <p className="font-bold text-xl mb-1 leading-tight">Send a package</p>
                    <p className="text-white/70 text-sm font-medium leading-snug">
                      Get a quote and arrange pickup — takes just a few minutes.
                    </p>
                    <div className="mt-4 flex items-center gap-1.5 text-sm font-bold text-white/80 group-hover:text-white transition-colors">
                      Get started <ArrowRight size={14} strokeWidth={2.5} />
                    </div>
                  </Link>
                </motion.div>

                <motion.div variants={staggerItem}>
                  <div className="flex flex-col h-full bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
                    <div className="w-11 h-11 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mb-4">
                      <PackageSearch size={20} className="text-[#2C6E35]" strokeWidth={2} />
                    </div>
                    <p className="font-bold text-xl text-[#171A17] mb-1 leading-tight">Track a shipment</p>
                    <p className="text-[#565C56] text-sm font-medium leading-snug">
                      Enter your tracking number to see live updates.
                    </p>
                    <TrackForm />
                  </div>
                </motion.div>
              </div>
            </motion.section>

            {/* SHIPMENTS LAYOUT */}
            <div className={`grid grid-cols-1 gap-8 items-start ${activeShipments.length > 0 ? 'lg:grid-cols-12' : 'lg:grid-cols-1'}`}>
              {activeShipments.length > 0 ? (
                <div className="lg:col-span-7 min-w-0">
                  {fetching ? (
                    <motion.section
                      className="mb-10"
                      variants={fadeUp}
                      initial="hidden"
                      animate="show"
                    >
                      <div className="h-5 w-44 bg-gray-100 rounded-lg animate-pulse mb-4" />
                      <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] p-5 space-y-4 animate-pulse">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 bg-gray-100 rounded-xl" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-40 bg-gray-100 rounded-lg" />
                            <div className="h-3 w-28 bg-gray-100 rounded-lg" />
                          </div>
                          <div className="h-6 w-24 bg-gray-100 rounded-full" />
                        </div>
                      </div>
                    </motion.section>
                  ) : fetchError ? (
                    <section className="mb-10">
                      <div className="bg-red-50 border border-red-100 rounded-3xl p-6 text-center">
                        <p className="text-sm text-red-600 font-semibold mb-3">
                          Failed to load shipments: {fetchError}
                        </p>
                        <button
                          onClick={loadShipments}
                          className="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-xl"
                        >
                          Try again
                        </button>
                      </div>
                    </section>
                  ) : (
                    <motion.section
                      className="mb-10"
                      variants={fadeUp}
                      initial="hidden"
                      animate="show"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest">
                          Active Shipments ({activeShipments.length})
                        </h2>
                      </div>

                      <div className="space-y-4">
                        {activeShipments.map(s => (
                          <ActiveShipmentCard key={s.id} shipment={s} />
                        ))}
                      </div>
                    </motion.section>
                  )}
                </div>
              ) : null}

              <div className={activeShipments.length > 0 ? "lg:col-span-5 min-w-0" : "w-full min-w-0"}>
                {!fetching && !fetchError && (
                  <motion.section
                    className="mb-10"
                    variants={fadeUp}
                    initial="hidden"
                    animate="show"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest">
                        Recent History
                      </h2>
                    </div>

                    {hasShipments ? (
                      <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] p-2">
                        <div className="divide-y divide-gray-50">
                          {recentShipments.map(s => (
                            <RecentShipmentRow key={s.id} shipment={s} />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] p-10 flex flex-col items-center text-center">
                        <div className="w-16 h-16 bg-[#EAF5EB] rounded-3xl flex items-center justify-center mb-5">
                          <Package size={28} className="text-[#2C6E35]" strokeWidth={1.5} />
                        </div>
                        <p className="font-bold text-[#171A17] text-lg mb-1">
                          No shipments yet
                        </p>
                        <p className="text-[#9CA39C] text-sm font-medium max-w-xs leading-relaxed mb-6">
                          Ready to send your first package? Get a quote and book a pickup.
                        </p>
                        <Link
                          href="/book"
                          className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold px-6 py-3 rounded-2xl transition-all shadow-md hover:shadow-lg"
                        >
                          Send your first package <ArrowRight size={14} strokeWidth={2.5} />
                        </Link>
                      </div>
                    )}
                  </motion.section>
                )}
              </div>
            </div>
          </div>
        )}

        {/* HELP & SUPPORT */}
        <motion.section
          className="mt-12"
          variants={fadeUp}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest mb-4">
            Need help?
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <a
              href="https://wa.me/919600879666?text=Hi%20UniEx!%20I%20need%20help%20with%20a%20shipment."
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Chat on WhatsApp"
            >
              <div className="w-10 h-10 bg-[#E9FEF0] rounded-xl flex items-center justify-center group-hover:bg-[#25D366] transition-colors">
                <MessageSquare size={18} className="text-[#25D366] group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">WhatsApp</span>
            </a>

            <a
              href="tel:+919600879666"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Call us"
            >
              <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center group-hover:bg-blue-500 transition-colors">
                <Phone size={18} className="text-blue-500 group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">Call us</span>
            </a>

            <Link
              href="/faq"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Help centre"
            >
              <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center group-hover:bg-amber-400 transition-colors">
                <HelpCircle size={18} className="text-amber-500 group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">Help centre</span>
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#9CA39C] font-medium">
            <Link href="/contact" className="hover:text-[#2C6E35] transition-colors">
              Contact support
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/track" className="hover:text-[#2C6E35] transition-colors">
              Track a shipment
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/profile" className="hover:text-[#2C6E35] transition-colors">
              My profile
            </Link>
            <span className="hidden sm:inline text-gray-200">·</span>
            <span className="hidden sm:inline text-[#9CA39C]">
              Signed in as <span className="font-semibold text-[#565C56]">{user?.email}</span>
            </span>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
