'use client';

import { use, useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { shipmentsApi, claimsApi, ShipmentOut, ClaimItem, getApiBaseUrl } from '@/lib/api';
import {
  ArrowLeft, Package, MapPin, User, Phone, Mail,
  Scale, Calendar, Clock, AlertCircle, Hash,
  Truck, CheckCircle2, RefreshCw, Printer, MessageSquare,
  ChevronRight, FileText, Download, Tag, ShieldAlert, Wallet, CreditCard,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';
import ClaimModal from '@/app/dashboard/components/ClaimModal';
import { errorMessage } from '@/lib/errorMessage';

// ─── Step config ──────────────────────────────────────────────────────────────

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
  payment_pending:     'Payment Pending',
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

const STATUS_PILL: Record<string, string> = {
  payment_pending:     'bg-amber-50   text-amber-900 border border-amber-300 font-medium',
  pending:             'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  booked:              'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  confirmed:           'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pickup_assigned:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  assigned:            'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  driver_assigned:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  picked_up:           'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  received_hub:        'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  weight_verified:     'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  manifested:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  dispatched:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  in_transit:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  arrived_destination: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_delay:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_issue:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_hold:        'bg-rose-50    text-rose-700 border border-rose-200',
  on_hold:             'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_cleared:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  out_for_delivery:    'bg-[var(--brand-light)]     text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  delivered:           'bg-brand-light  text-brand border border-[#C6E6C9]',
  cancelled:           'bg-red-50     text-red-700 border border-red-200',
  ndr:                 'bg-rose-50    text-rose-700 border border-rose-200',
};

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = JOURNEY_STEPS.length - 1; i >= 0; i--) {
    if (JOURNEY_STEPS[i].statuses.includes(s)) return i;
  }
  return 0;
}

function parseDate(ts: string | Date | null | undefined): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts;
  let str = String(ts).trim();
  if (!str) return null;
  if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
    str = `${str}Z`;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function fmtDate(ts: string, time = false) {
  try {
    const d = parseDate(ts);
    if (!d) return ts;
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
    if (time) { opts.hour = '2-digit'; opts.minute = '2-digit'; opts.hour12 = true; }
    return d.toLocaleString('en-IN', opts);
  } catch { return ts; }
}

function fmtPrice(p: number | null, cur = 'INR') {
  if (!p) return null;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(p);
}

// ─── Shipment progress ────────────────────────────────────────────────────────

function ShipmentProgress({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <div className="flex items-center gap-2 text-red-500 text-sm font-normal">
        <AlertCircle size={15} /> This shipment was cancelled
      </div>
    );
  }
  if (status === 'payment_pending') {
    return (
      <div className="flex items-center gap-2 text-amber-800 bg-amber-50 border border-amber-200 px-4 py-2.5 rounded-2xl text-xs font-medium">
        <Clock size={15} className="text-amber-600 shrink-0 animate-pulse" />
        <span>Payment Pending — Complete payment to confirm booking and schedule doorstep pickup.</span>
      </div>
    );
  }
  const currentIdx = statusToStepIndex(status);
  return (
    <div>
      <div className="flex items-center">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              <div className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                done    ? 'bg-brand' :
                current ? 'bg-brand ring-[3px] ring-brand-light' :
                          'bg-gray-100'
              }`}>
                {done    ? <CheckCircle2 size={13} className="text-white" strokeWidth={3} /> :
                 current ? <div className="w-2.5 h-2.5 bg-white rounded-full" /> :
                           null}
              </div>
              {i < JOURNEY_STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 transition-colors ${done ? 'bg-brand' : 'bg-gray-100'}`} />
              )}
            </div>
          );
        })}
      </div>
      <div className="hidden sm:flex mt-2">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex-1 last:flex-none text-center">
              <span className={`text-[10px] leading-tight font-medium ${
                current ? 'text-brand' : done ? 'text-gray-400' : 'text-gray-300'
              }`}>{step.label}</span>
            </div>
          );
        })}
      </div>
      <p className="sm:hidden text-xs text-brand font-medium mt-2 text-center">
        {JOURNEY_STEPS[currentIdx]?.label ?? ''}
      </p>
    </div>
  );
}

// ─── Section card ─────────────────────────────────────────────────────────────

function SectionCard({ title, icon: Icon, children }: {
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <h3 className="flex items-center gap-2 text-xs font-medium text-ink-muted uppercase tracking-widest mb-4">
        <Icon size={13} className="text-brand" strokeWidth={2.5} />
        {title}
      </h3>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="py-1.5">
      <p className="text-xs text-ink-muted font-normal">{label}</p>
      <p className="text-sm text-ink font-medium mt-0.5">{value}</p>
    </div>
  );
}

// ─── Print receipt ─────────────────────────────────────────────────────────────

function PrintReceipt({ shipment }: { shipment: ShipmentOut }) {
  const { config } = useTenantConfig();
  const price = fmtPrice(shipment.total_price, shipment.currency);
  const portalHost =
    process.env.NEXT_PUBLIC_PORTAL_URL ||
    (typeof window !== 'undefined' ? window.location.host : '');
  const companyLabel = config?.branding?.white_label_portal_name || config?.company_name || 'UniEx International Shipping';
  const supportEmail = config?.email || process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '';
  return (
    <div id="print-receipt" className="hidden print:block p-8 font-sans">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-2xl font-medium text-brand">UniEx</h1>
          <p className="text-sm text-ink-soft mt-1">International Shipping Receipt</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-400 uppercase font-medium tracking-wider">Air Waybill (AWB) Number</p>
          <p className="font-mono text-xl font-medium text-ink">{shipment.awb_number || shipment.booking_number}</p>
          <p className="text-sm text-ink-soft mt-1">{fmtDate(shipment.created_at)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-8 mb-8">
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2">Sender</p>
          <p className="font-medium">{shipment.sender_name}</p>
          {shipment.sender_phone && <p className="text-sm text-gray-600">{shipment.sender_phone}</p>}
          {shipment.sender_address && <p className="text-sm text-gray-600">{shipment.sender_address}</p>}
          {shipment.sender_city && <p className="text-sm text-gray-600">{shipment.sender_city}{shipment.sender_state ? `, ${shipment.sender_state}` : ''}</p>}
          {shipment.sender_pincode && <p className="text-sm text-gray-600">{shipment.sender_pincode}</p>}
        </div>
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2">Receiver</p>
          <p className="font-medium">{shipment.receiver_name}</p>
          {shipment.receiver_phone && <p className="text-sm text-gray-600">{shipment.receiver_phone}</p>}
          {shipment.receiver_address && <p className="text-sm text-gray-600">{shipment.receiver_address}</p>}
          {shipment.receiver_city && <p className="text-sm text-gray-600">{shipment.receiver_city}</p>}
          <p className="text-sm text-gray-600 font-medium">{shipment.receiver_country}</p>
        </div>
      </div>

      <table className="w-full text-sm border-collapse mb-8">
        <thead>
          <tr className="border-b-2 border-gray-200">
            <th className="text-left py-2 text-xs font-medium text-gray-400 uppercase tracking-wider">Description</th>
            <th className="text-right py-2 text-xs font-medium text-gray-400 uppercase tracking-wider">Details</th>
          </tr>
        </thead>
        <tbody>
          {shipment.service_tier && (
            <tr className="border-b border-gray-100">
              <td className="py-2 text-gray-700">Service Type</td>
              <td className="py-2 text-right font-medium text-emerald-800">
                {shipment.service_tier === 'EXPRESS' ? 'Express Priority'
                  : shipment.service_tier === 'STANDARD' ? 'Standard Air'
                  : shipment.service_tier === 'ECONOMY' ? 'Economy Saver'
                  : shipment.service_tier}
              </td>
            </tr>
          )}
          {shipment.courier_name && (
            <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Carrier / Network</td><td className="py-2 text-right font-medium">{shipment.courier_name}{shipment.service_name ? ` – ${shipment.service_name}` : ''}</td></tr>
          )}
          <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Actual Weight</td><td className="py-2 text-right font-medium">{shipment.actual_weight} kg</td></tr>
          {shipment.chargeable_weight && (
            <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Chargeable Weight</td><td className="py-2 text-right font-medium">{shipment.chargeable_weight} kg</td></tr>
          )}
          {shipment.category && (
            <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Category</td><td className="py-2 text-right font-medium">{shipment.category}</td></tr>
          )}
          {shipment.pickup_date && (
            <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Pickup Date</td><td className="py-2 text-right font-medium">{shipment.pickup_date}</td></tr>
          )}
          {shipment.estimated_days && (
            <tr className="border-b border-gray-100"><td className="py-2 text-gray-700">Estimated Delivery</td><td className="py-2 text-right font-medium">{shipment.estimated_days}</td></tr>
          )}
        </tbody>
        {price && (
          <tfoot>
            <tr className="border-t-2 border-gray-200">
              <td className="py-3 font-medium text-ink">Total Amount</td>
              <td className="py-3 text-right font-medium text-xl text-brand">{price}</td>
            </tr>
          </tfoot>
        )}
      </table>

      <div className="text-xs text-gray-400 text-center mt-8 border-t border-gray-100 pt-4">
        {[companyLabel, supportEmail, portalHost].filter(Boolean).join(' · ')}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params);
  const shipmentId = parseInt(rawId, 10);

  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [claim, setClaim] = useState<ClaimItem | null>(null);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError]       = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  const loadShipment = useCallback(() => {
    if (!isLoggedIn || !shipmentId) return;
    setFetching(true);
    setError('');
    Promise.all([
      shipmentsApi.get(shipmentId),
      claimsApi.getMyClaims().catch(() => [] as ClaimItem[]),
    ])
      .then(([shipmentRes, myClaims]) => {
        setShipment(shipmentRes);
        const matched = myClaims.find((c) => c.shipment_id === shipmentId);
        setClaim(matched || null);
      })
      .catch((e: Error) => setError(e.message || 'Could not load this shipment.'))
      .finally(() => setFetching(false));
  }, [isLoggedIn, shipmentId]);

  useEffect(() => { loadShipment(); }, [loadShipment]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-9 h-9 border-[3px] border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!isLoggedIn) return null;

  const sortedEvents = shipment?.tracking_events
    ? [...shipment.tracking_events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const human = shipment ? (STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ')) : '';
  const pill  = shipment ? (STATUS_PILL[shipment.status] ?? 'bg-gray-50 text-gray-600') : '';
  const price = shipment ? fmtPrice(shipment.total_price, shipment.currency) : null;
  const isPaymentPending = Boolean(
    shipment &&
    shipment.status !== 'cancelled' &&
    shipment.status !== 'delivered' &&
    !['paid', 'completed'].includes(shipment.payment_status || '') &&
    (shipment.status === 'payment_pending' || shipment.payment_status === 'pending' || (shipment.balance_due || 0) > 0)
  );

  const handleDownloadDoc = async (type: 'awb' | 'proforma' | 'kyc' | 'all' | 'label' | 'merged') => {
    try {
      let endpoint = `/api/shipments/${shipmentId}/${type}`;
      let filename = `${type.toUpperCase()}_${shipment?.awb_number || shipment?.booking_number || shipmentId}.pdf`;

      if (type === 'proforma') {
        endpoint = `/api/shipments/${shipmentId}/proforma-invoice`;
        filename = `Performa_Invoice_${shipment?.awb_number || shipment?.booking_number || shipmentId}.pdf`;
      } else if (type === 'kyc') {
        endpoint = `/api/shipments/${shipmentId}/kyc`;
        filename = `KYC_Verified_Docs_${shipment?.awb_number || shipment?.booking_number || shipmentId}.pdf`;
      } else if (type === 'all' || type === 'merged') {
        endpoint = `/api/shipments/${shipmentId}/documents/merged`;
        filename = `Complete_Shipment_Pack_${shipment?.awb_number || shipment?.booking_number || shipmentId}.pdf`;
      } else if (type === 'label') {
        endpoint = `/api/shipments/${shipmentId}/label`;
        filename = `Thermal_Label_${shipment?.awb_number || shipment?.booking_number || shipmentId}.pdf`;
      }

      const res = await fetch(`${getApiBaseUrl()}${endpoint}`, {
      });
      if (!res.ok) throw new Error(`Could not generate ${type.toUpperCase()}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      alert(errorMessage(err) || 'Download failed');
    }
  };

  return (
    <div className="min-h-screen print:min-h-0">
      {/* Print area - hidden on screen */}
      {shipment && <PrintReceipt shipment={shipment} />}

      <div className="print:hidden max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">

        {/* Back link */}
        <motion.div
          className="mb-6"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-brand transition-colors"
          >
            <ArrowLeft size={14} strokeWidth={2.5} /> Back to all shipments
          </Link>
        </motion.div>

        {/* Error */}
        {error && (
          <motion.div
            className="bg-white rounded-2xl border border-red-100 p-6 flex flex-col sm:flex-row items-start gap-4 mb-6"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <div className="w-10 h-10 bg-red-50 rounded-2xl flex items-center justify-center shrink-0">
              <AlertCircle size={18} className="text-red-500" />
            </div>
            <div className="flex-1">
              <p className="font-medium text-ink text-sm">Couldn&apos;t load this shipment</p>
              <p className="text-xs text-ink-muted mt-0.5">{error}</p>
            </div>
            <button
              onClick={loadShipment}
              className="shrink-0 flex items-center gap-1.5 text-sm font-medium text-brand"
            >
              <RefreshCw size={14} strokeWidth={2.5} /> Try again
            </button>
          </motion.div>
        )}

        {/* Loading */}
        {fetching && !error && (
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 p-6 animate-pulse">
                <div className="h-4 w-48 bg-gray-100 rounded-lg mb-3" />
                <div className="h-3 w-64 bg-gray-100 rounded-lg" />
              </div>
            ))}
          </div>
        )}

        {/* Content */}
        {!fetching && !error && shipment && (
          <motion.div
            className="space-y-4"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            {isPaymentPending && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <CreditCard size={20} className="animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-amber-900">
                      Payment Pending {shipment.payment_mode === 'cash_on_pickup' ? '· Cash on Pickup' : '· Online Payment'}
                    </h4>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Amount Due: <b className="font-semibold text-amber-950">₹{(shipment.total_price || 0).toLocaleString('en-IN')}</b>.
                      {shipment.payment_mode === 'cash_on_pickup'
                        ? ' You can pay online right now to confirm instant pickup, or hand cash to the executive.'
                        : ' Complete payment online to confirm booking and schedule pickup.'}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/pay/${shipment.id}`}
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-xl shadow-sm text-center shrink-0 transition-all flex items-center justify-center gap-1.5"
                >
                  <CreditCard size={14} /> Pay ₹{(shipment.total_price || 0).toLocaleString('en-IN')} Online Now →
                </Link>
              </div>
            )}

            {/* ── Header ── */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="p-5 sm:p-6 space-y-4">
                {/* Route & Status Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-ink font-medium text-lg sm:text-xl">
                      <span>{shipment.sender_city ?? 'India'}</span>
                      <ChevronRight size={16} className="text-gray-300 shrink-0" strokeWidth={3} />
                      <span>{shipment.receiver_country}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-muted font-normal mt-0.5">
                      {(shipment as any).receiver_address_pending || shipment.receiver_name === 'To Be Filled by Admin/Ops'
                        ? 'Our team will fill in recipient details before pickup'
                        : `to ${shipment.receiver_name}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <span className={`text-xs sm:text-sm font-medium px-3 py-1.5 rounded-full ${pill}`}>
                      {human}
                    </span>
                  </div>
                </div>

                {/* Actions Toolbar */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-gray-50">
                  <Link
                    href={`/dashboard/shipments/${shipment.id}/aero-bill`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-brand hover:bg-brand-dark px-3 py-2 rounded-xl transition-all shadow-xs"
                    title="View and print official Aerobill consignment note"
                  >
                    <Printer size={13} strokeWidth={2.5} /> Print Aerobill
                  </Link>
                  <Link
                    href={`/dashboard/shipments/${shipment.id}/proforma-invoice`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-950 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-3 py-2 rounded-xl transition-all shadow-xs"
                    title="View and print official Performa Invoice matching 91318522 customs format"
                  >
                    <FileText size={13} strokeWidth={2.5} /> Performa Invoice
                  </Link>
                  <button
                    onClick={() => handleDownloadDoc('awb')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-brand border border-gray-200 hover:border-brand-light bg-white hover:bg-brand-light/30 px-3 py-2 rounded-xl transition-all cursor-pointer"
                    title="Download official client AWB PDF"
                  >
                    <FileText size={12} strokeWidth={2} /> AWB PDF
                  </button>
                  <button
                    onClick={() => handleDownloadDoc('label')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-900 border border-amber-200 hover:border-amber-300 bg-amber-50 hover:bg-amber-100/60 px-3 py-2 rounded-xl transition-all cursor-pointer"
                    title="Download 4x6 thermal shipping label / sticker PDF"
                  >
                    <Tag size={12} strokeWidth={2} /> Label (4x6)
                  </button>
                  <Link
                    href={`/receipt?booking=${encodeURIComponent(shipment.booking_number)}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-brand border border-gray-200 hover:border-brand-light bg-white hover:bg-brand-light/30 px-3 py-2 rounded-xl transition-all cursor-pointer"
                    title="View and print official tax invoice receipt"
                  >
                    <Printer size={12} strokeWidth={2} /> Tax Receipt
                  </Link>
                </div>

                {/* Key numbers grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 bg-[#F9FBF9] p-3.5 rounded-2xl border border-gray-100 text-xs">
                  <div className="min-w-0">
                    <p className="text-[11px] text-ink-muted font-normal uppercase tracking-wider">Air Waybill (AWB)</p>
                    <p className="font-mono font-medium text-brand text-xs sm:text-sm truncate mt-0.5" title={shipment.awb_number || shipment.booking_number}>{shipment.awb_number || shipment.booking_number}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-ink-muted font-normal uppercase tracking-wider">Courier</p>
                    <p className="font-medium text-ink text-xs sm:text-sm truncate mt-0.5">{shipment.courier_name || 'Standard'}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-ink-muted font-normal uppercase tracking-wider">Total</p>
                    <p className="font-semibold text-ink text-xs sm:text-sm truncate mt-0.5">{price || '—'}</p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 min-w-0">
                    <p className="text-[11px] text-ink-muted font-normal uppercase tracking-wider">Booked</p>
                    <p className="font-medium text-ink text-xs sm:text-sm truncate mt-0.5">{fmtDate(shipment.created_at)}</p>
                  </div>
                </div>

                {/* Journey progress */}
                <div className="border-t border-gray-50 pt-3">
                  <ShipmentProgress status={shipment.status} />
                </div>

                {/* ETA */}
                {shipment.estimated_days && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <Clock size={12} className="text-brand" strokeWidth={2.5} />
                    <span className="text-xs text-ink-soft font-normal">
                      Estimated delivery: <strong className="text-brand">{shipment.estimated_days}</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* ── Details grid ── */}
            <div className="grid sm:grid-cols-2 gap-4">
              <SectionCard title="Sender" icon={User}>
                {(shipment as any).sender_address_pending || shipment.sender_name === 'To Be Filled by Admin/Ops' ? (
                  <div className="py-2 text-xs text-ink-muted italic">Our operations team will fill in sender details before pickup.</div>
                ) : (
                  <>
                    <InfoRow label="Name"    value={shipment.sender_name} />
                    <InfoRow label="Phone"   value={shipment.sender_phone} />
                    <InfoRow label="Email"   value={shipment.sender_email} />
                    <InfoRow label="Address" value={[shipment.sender_address, shipment.sender_city, shipment.sender_state, shipment.sender_pincode].filter(Boolean).join(', ') || null} />
                  </>
                )}
              </SectionCard>

              <SectionCard title="Receiver" icon={MapPin}>
                {(shipment as any).receiver_address_pending || shipment.receiver_name === 'To Be Filled by Admin/Ops' ? (
                  <div className="py-2 space-y-1.5">
                    <div className="text-xs text-ink-muted italic">Recipient details will be filled by our team before dispatch.</div>
                    <InfoRow label="Destination" value={[shipment.receiver_city, shipment.receiver_country].filter(Boolean).join(', ')} />
                    {shipment.receiver_pincode && <InfoRow label="Postal Code" value={shipment.receiver_pincode} />}
                  </div>
                ) : (
                  <>
                    <InfoRow label="Name"    value={shipment.receiver_name} />
                    <InfoRow label="Phone"   value={shipment.receiver_phone} />
                    <InfoRow label="Address" value={[shipment.receiver_address, shipment.receiver_city, shipment.receiver_country].filter(Boolean).join(', ') || null} />
                  </>
                )}
              </SectionCard>

              <SectionCard title="Package details" icon={Package}>
                <InfoRow label="Actual weight"     value={`${shipment.actual_weight} kg`} />
                <InfoRow label="Chargeable weight" value={shipment.chargeable_weight ? `${shipment.chargeable_weight} kg` : null} />
                <InfoRow label="Category"          value={shipment.category} />
                <InfoRow label="Service"           value={shipment.service_name} />
              </SectionCard>

              <SectionCard title="Pickup & delivery" icon={Truck}>
                <InfoRow label="Pickup date"        value={shipment.pickup_date} />
                <InfoRow label="Pickup slot"        value={shipment.pickup_slot} />
                <InfoRow label="Estimated delivery" value={shipment.estimated_days} />
                <InfoRow label="Payment mode"       value={shipment.payment_mode === 'cash_on_pickup' ? 'Cash on Pickup' : 'Prepaid Online'} />
                <InfoRow label="Payment status"     value={shipment.payment_status ? shipment.payment_status.toUpperCase() : 'PENDING'} />
                {price && (
                  <div className="pt-3 mt-2 border-t border-gray-50 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-ink-muted font-normal">Total amount (incl. GST)</p>
                      <p className="text-xl font-medium text-brand mt-0.5">{price}</p>
                    </div>
                    {isPaymentPending && (
                      <Link
                        href={`/pay/${shipment.id}`}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg shadow-2xs transition-all inline-flex items-center gap-1"
                      >
                        <CreditCard size={12} /> Pay Online
                      </Link>
                    )}
                  </div>
                )}
              </SectionCard>
            </div>

            {/* ── Proof of Pickup (if recorded by field executive) ── */}
            {((shipment as any).pickup_proof_url || (shipment as any).proof_of_pickup || (shipment as any).signature_url) && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={17} className="text-brand" />
                    <h3 className="text-sm font-bold text-ink">Proof of Doorstep Pickup</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Verified Consignment Handover
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {((shipment as any).pickup_proof_url || (shipment as any).proof_of_pickup) && (
                    <div className="relative w-full sm:w-52 h-40 rounded-xl overflow-hidden border border-gray-200 bg-gray-50 shrink-0">
                      <img
                        src={(shipment as any).pickup_proof_url || (shipment as any).proof_of_pickup}
                        alt="Proof of pickup"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="text-xs text-ink-soft space-y-1.5">
                    <p className="font-semibold text-ink text-sm">Package Custody Transferred to UniEx</p>
                    <p className="leading-relaxed">
                      Handed over from sender location, weight and parcel security verified, and dispatched to international airport logistics hub.
                    </p>
                    {(shipment as any).pickup_date && (
                      <p className="text-ink-muted">Pickup Date: <strong className="text-ink">{fmtDate((shipment as any).pickup_date)}</strong></p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── Tracking timeline ── */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
              <h3 className="text-xs font-medium text-ink-muted uppercase tracking-widest mb-5">
                Tracking timeline
              </h3>

              {sortedEvents.length > 0 ? (
                <div className="space-y-0">
                  {sortedEvents.map((event, i) => (
                    <div key={event.id ?? i} className="flex gap-4">
                      <div className="flex flex-col items-center shrink-0">
                        <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 transition-colors ${
                          i === 0 ? 'bg-brand' : 'bg-gray-200'
                        }`} />
                        {i < sortedEvents.length - 1 && (
                          <div className="w-px bg-gray-100 flex-1 my-1 min-h-[24px]" />
                        )}
                      </div>
                      <div className="pb-5">
                        <p className={`text-sm font-medium leading-tight ${
                          i === 0 ? 'text-ink' : 'text-ink-soft'
                        }`}>
                          {event.description ?? event.status.replace(/_/g, ' ')}
                        </p>
                        <p className="text-xs text-ink-muted mt-0.5 font-normal">
                          {event.location && <span>{event.location} · </span>}
                          {fmtDate(event.timestamp, true)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-sm text-ink-muted font-normal">
                    No tracking updates yet — check back after pickup is scheduled.
                  </p>
                </div>
              )}
            </div>

            {/* ── Transit Disputes & Damage Claim ── */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-500 shrink-0">
                    <ShieldAlert size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Package Loss & Damage Guarantee</h3>
                    <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                      All parcels moving through UniEx are backed by carrier transit protection. If your parcel arrived damaged, delayed, or missing, file a claim for rapid investigation and refund.
                    </p>
                  </div>
                </div>

                {!claim && (
                  <button
                    onClick={() => setClaimModalOpen(true)}
                    className="shrink-0 px-3.5 py-2 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5"
                  >
                    File a Claim
                    <ChevronRight size={13} />
                  </button>
                )}
              </div>

              {/* Active Claim Status Box */}
              {claim && (
                <div className="mt-4 p-4 rounded-xl border border-gray-100 bg-gray-50/60 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-ink">
                      Claim {claim.claim_number}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      claim.status === 'SETTLED' ? 'bg-purple-100 text-purple-700' :
                      claim.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                      claim.status === 'REJECTED' ? 'bg-red-100 text-red-700' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {claim.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-ink-soft text-[11px]">
                    <span>Type: <strong>{claim.claim_type.replace('_', ' ')}</strong></span>
                    <span>Claimed: <strong className="font-mono text-ink">₹{claim.amount_claimed.toFixed(2)}</strong></span>
                  </div>

                  {claim.amount_approved !== null && claim.amount_approved !== undefined && (
                    <div className="flex items-center justify-between pt-1 border-t border-gray-200/60 text-emerald-700 font-medium">
                      <span>Approved Settlement:</span>
                      <span className="font-mono font-bold">₹{claim.amount_approved.toFixed(2)}</span>
                    </div>
                  )}

                  {claim.refund_wallet_tx_id && (
                    <Link href="/dashboard/wallet" className="flex items-center gap-1 text-[11px] text-purple-600 font-medium hover:underline">
                      <Wallet size={12} />
                      <span>Credited to your UniEx Wallet — view wallet</span>
                    </Link>
                  )}

                  {claim.resolution_notes && (
                    <p className="text-[11px] text-ink-muted italic pt-1 border-t border-gray-200/60">
                      &quot;{claim.resolution_notes}&quot;
                    </p>
                  )}

                </div>
              )}
            </div>

            {/* Claim Modal */}
            {claimModalOpen && (
              <ClaimModal
                shipmentId={shipmentId}
                bookingNumber={shipment.booking_number}
                onClose={() => setClaimModalOpen(false)}
                onSuccess={(newClaim) => {
                  setClaim(newClaim);
                  setClaimModalOpen(false);
                }}
              />
            )}

            {/* ── WhatsApp CTA ── */}
            <div className="bg-brand-light rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 bg-[#25D366] rounded-xl flex items-center justify-center shrink-0">
                  <MessageSquare size={16} className="text-white" strokeWidth={2} />
                </div>
                <div>
                  <p className="font-medium text-ink text-sm">Get updates on WhatsApp</p>
                  <p className="text-xs text-ink-soft mt-0.5 font-normal">
                    Message us your booking number for instant status updates.
                  </p>
                </div>
              </div>
              <a
                href={`https://wa.me/919600879666?text=${encodeURIComponent(`Hi UniEx! I'd like updates for booking: ${shipment.booking_number}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#20b558] text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-all"
              >
                <MessageSquare size={14} strokeWidth={2} /> Chat on WhatsApp
              </a>
            </div>
          </motion.div>
        )}
      </div>

      {/* Print styles */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #print-receipt, #print-receipt * { visibility: visible; }
          #print-receipt { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
    </div>
  );
}
