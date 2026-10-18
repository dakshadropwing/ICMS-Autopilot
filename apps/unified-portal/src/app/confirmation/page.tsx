'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle, Package, ArrowRight, MessageCircle, Home, ClipboardList, Download, Loader2, AlertCircle, CreditCard, FileText, Printer } from 'lucide-react';
import { getApiBaseUrl, shipmentsApi, documentsApi } from '@/lib/api';
import { fadeUp } from '@/lib/motion';
import { WhatsAppIcon } from '@/components/WhatsAppButton';

const API_BASE = getApiBaseUrl();

const WA_BUTTON = (
  <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
    className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full flex items-center justify-center shadow-xl transition-transform hover:scale-110">
    <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
      <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.6c-.35-.18-2.07-1.02-2.39-1.14-.32-.12-.55-.18-.78.18-.23.35-.9 1.14-1.1 1.37-.2.23-.41.26-.76.09-.35-.18-1.48-.55-2.82-1.74-1.04-.93-1.74-2.08-1.95-2.43-.2-.35-.02-.54.15-.71.16-.16.35-.41.53-.62.18-.2.23-.35.35-.59.12-.23.06-.44-.03-.62-.09-.18-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59-.2-.01-.44-.01-.67-.01s-.62.09-.94.44c-.32.35-1.22 1.19-1.22 2.9s1.25 3.36 1.42 3.59c.18.23 2.46 3.76 5.96 5.27.83.36 1.48.57 1.99.73.84.27 1.6.23 2.2.14.67-.1 2.07-.85 2.36-1.67.29-.82.29-1.52.2-1.67-.09-.15-.32-.23-.67-.41z"/>
    </svg>
  </a>
);

function ConfirmationContent() {
  const params = useSearchParams();
  const booking = params.get('booking') ?? '';
  const courier = params.get('courier') ?? '';
  const country = params.get('country') ?? '';
  const total = params.get('total') ?? '';
  const shipmentIdParam = params.get('shipment_id');

  const [shipmentId, setShipmentId] = useState<number | null>(shipmentIdParam ? Number(shipmentIdParam) : null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [estimatedDays, setEstimatedDays] = useState<string | null>(null);
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<string | null>(null);
  const [serviceName, setServiceName] = useState<string | null>(null);
  const [serviceTier, setServiceTier] = useState<string | null>(null);
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;

  // If no shipment_id param, try to look it up by booking number
  useEffect(() => {
    if (!shipmentId && booking) {
      fetch(`${API_BASE}/api/shipments/track/${encodeURIComponent(booking)}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      })
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data?.id) setShipmentId(data.id); })
        .catch(() => {});
    }
  }, [booking, shipmentId, token]);

  // Fetch estimated delivery info from the shipment record
  useEffect(() => {
    if (!shipmentId || !token) return;
    fetch(`${API_BASE}/api/shipments/${shipmentId}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.estimated_days) setEstimatedDays(data.estimated_days);
        if (data?.estimated_delivery_date) setEstimatedDeliveryDate(data.estimated_delivery_date);
        if (data?.payment_status) setPaymentStatus(data.payment_status);
        if (data?.payment_mode) setPaymentMode(data.payment_mode);
        if (data?.service_name) setServiceName(data.service_name);
        if (data?.service_tier) setServiceTier(data.service_tier);
      })
      .catch(() => {});
  }, [shipmentId, token]);

  const downloadAwb = () => {
    if (!shipmentId || !token) return;
    setLoadingDocs(true);
    fetch(documentsApi.awbUrl(shipmentId), { headers: { 'Authorization': `Bearer ${token}` } })
      .then(r => r.blob())
      .then(blob => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `AWB_${booking}.pdf`;
        link.click();
      })
      .catch(() => alert('Download failed. Please try again.'))
      .finally(() => setLoadingDocs(false));
  };

  const waMsg = booking
    ? `https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I just booked a shipment. AWB Number: ${booking}. Please confirm the pickup details.`)}`
    : 'https://wa.me/919600879666';

  // Payment pending guard: online/prepaid shipments that haven't been paid
  // should not show "Booking Confirmed!". We wait until the shipment data has
  // loaded (paymentStatus !== null) before deciding which state to show.
  const isPaymentPending =
    paymentStatus !== null &&
    paymentStatus.toLowerCase() === 'payment_pending' &&
    paymentMode !== null &&
    !['cash_on_pickup', 'cash', 'pay_on_pickup'].includes((paymentMode || '').toLowerCase());

  return (
    <div className="min-h-screen bg-[var(--bg-page)]">
      {WA_BUTTON}

      {/* Main */}
      <div className="flex items-center justify-center px-4 py-16">
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="bg-[var(--bg-card)] shadow-[var(--shadow-elevated)] border border-[var(--border-default)] w-full max-w-lg p-6 sm:p-10 text-center"
        >
          {isPaymentPending ? (
            <>
              <div className="w-20 h-20 bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-6">
                <AlertCircle size={44} className="text-amber-500" />
              </div>
              <h1 className="text-2xl font-medium text-ink mb-2">Payment Not Completed</h1>
              <p className="text-ink-soft mb-6">
                Your booking has been created but payment has not been received. Complete payment to confirm your shipment.
              </p>
              {booking && (
                <div className="bg-amber-50 border border-amber-200 p-4 mb-6">
                  <div className="text-xs font-semibold text-amber-800 uppercase tracking-wider mb-1">Booking Reference</div>
                  <div className="text-xl font-semibold font-mono text-amber-900 break-all">{booking}</div>
                  <div className="text-xs text-amber-700 mt-1">Payment is required before this shipment is processed</div>
                </div>
              )}
              {shipmentId && token && (
                <div className="mb-6">
                  <a href={`/pay/${shipmentId}`} className="w-full btn-primary flex items-center justify-center gap-2 py-3">
                    <CreditCard size={18} />
                    Complete Payment Now
                  </a>
                </div>
              )}
              <div className="flex flex-col gap-3">
                <Link href="/dashboard" className="btn-secondary flex items-center justify-center gap-2 py-3 text-sm">
                  <Home size={16} /> Go to Dashboard
                </Link>
              </div>
            </>
          ) : (
          <>
          <div className="w-20 h-20 bg-[var(--brand-light)] border border-[var(--brand-tint-border)] flex items-center justify-center mx-auto mb-6">
            <CheckCircle size={44} className="text-brand" />
          </div>
          <h1 className="text-3xl font-medium text-ink mb-2">Booking Confirmed!</h1>
          <p className="text-ink-soft mb-6">
            Your shipment has been successfully booked. We'll contact you shortly to schedule pickup.
          </p>

          {booking && (
            <div className="bg-[var(--brand-primary)] p-5 mb-6">
              <div className="text-xs font-semibold text-white/75 uppercase tracking-wider mb-1">Air Waybill (AWB) Number</div>
              <div className="text-2xl font-semibold font-mono text-white break-all">{booking}</div>
              <div className="text-xs text-white/80 mt-1.5">Save this number to track live customs &amp; transit progress</div>
            </div>
          )}

          {(courier || country || total || estimatedDays || estimatedDeliveryDate || serviceTier || serviceName) && (
            <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 mb-6 text-left space-y-2">
              {(serviceTier || serviceName || courier) && (
                <div className="flex justify-between text-sm">
                  <span className="text-ink-soft">Service Selected</span>
                  <span className="font-semibold text-emerald-800">
                    {serviceTier === 'EXPRESS' ? 'Express Priority'
                      : serviceTier === 'STANDARD' ? 'Standard Air'
                      : serviceTier === 'ECONOMY' ? 'Economy Saver'
                      : (serviceName || courier)}
                  </span>
                </div>
              )}
              {courier && (serviceTier || serviceName) && (
                <div className="flex justify-between text-sm"><span className="text-ink-soft">Carrier / Network</span><span className="font-medium text-ink">{courier}</span></div>
              )}
              {country && <div className="flex justify-between text-sm"><span className="text-ink-soft">Destination</span><span className="font-medium text-ink">{country}</span></div>}
              {total && <div className="flex justify-between text-sm"><span className="text-ink-soft">Amount Paid</span><span className="font-medium text-brand text-base">₹{total}</span></div>}
              {paymentMode && (
                <div className="flex justify-between text-sm">
                  <span className="text-ink-soft">Payment Method</span>
                  <span className="font-semibold text-ink">
                    {paymentMode === 'wallet' ? 'UniEx Wallet' : paymentMode === 'cash_on_pickup' ? 'Cash on Pickup' : 'Online / Gateway'}
                  </span>
                </div>
              )}
              {estimatedDays && <div className="flex justify-between text-sm"><span className="text-ink-soft">Est. Transit</span><span className="font-medium text-ink">{estimatedDays}</span></div>}
              {estimatedDeliveryDate && <div className="flex justify-between text-sm"><span className="text-ink-soft">Est. Delivery</span><span className="font-medium text-emerald-700">{new Date(estimatedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>}
            </div>
          )}

          {/* Document & Bill Actions */}
          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <Link
              href={`/receipt?booking=${encodeURIComponent(booking)}`}
              className="flex-1 btn-primary flex items-center justify-center gap-2 py-3"
            >
              <FileText size={16} />
              <span>Print Shipment Bill</span>
            </Link>
            {shipmentId && (
              <Link
                href={`/dashboard/shipments/${shipmentId}/aero-bill`}
                className="flex-1 btn-secondary flex items-center justify-center gap-2 py-3"
              >
                <span>Aero Bill</span>
              </Link>
            )}
            {shipmentId && token && (
              <button
                onClick={downloadAwb}
                disabled={loadingDocs}
                className="px-4 btn-secondary flex items-center justify-center gap-2 py-3 disabled:opacity-60"
                title="Download AWB PDF"
              >
                {loadingDocs ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download size={16} />}
                <span>PDF</span>
              </button>
            )}
          </div>

          {/* Next steps */}
          <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 mb-6 text-left">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)] text-sm mb-3">
              <ClipboardList size={15} className="text-brand" />
              What happens next?
            </div>
            <ol className="space-y-2 text-xs text-[var(--text-secondary)]">
              <li className="flex items-start gap-2"><span className="shrink-0 font-semibold text-[var(--brand-primary)]">1.</span> Our team will call you within 2 hours to confirm pickup timing</li>
              <li className="flex items-start gap-2"><span className="shrink-0 font-semibold text-[var(--brand-primary)]">2.</span> Package will be picked up from your address</li>
              <li className="flex items-start gap-2"><span className="shrink-0 font-semibold text-[var(--brand-primary)]">3.</span> AWB number will be sent to you via WhatsApp / SMS</li>
              <li className="flex items-start gap-2"><span className="shrink-0 font-semibold text-[var(--brand-primary)]">4.</span> Track your shipment anytime using the booking number above</li>
            </ol>
          </div>

          <div className="flex flex-col gap-3">
            <Link href={`/track?q=${booking}`} className="btn-primary font-medium">
              <Package size={18} />
              <span>Track Shipment</span>
            </Link>
            <a href={waMsg} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20b558] text-white px-5 py-3.5 rounded-xl font-medium transition-colors">
              <WhatsAppIcon size={18} />
              <span>WhatsApp Us</span>
            </a>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard" className="flex-1 flex items-center justify-center gap-2 btn-secondary px-5 py-3 text-sm">
                <span>Dashboard</span>
                <ArrowRight size={16} />
              </Link>
              <Link href="/" className="flex-1 flex items-center justify-center gap-2 btn-secondary px-5 py-3 text-sm">
                <Home size={16} />
                <span>Home</span>
              </Link>
            </div>
          </div>
          </>
          )}
        </motion.div>
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-8 px-6 text-center">
        <div className="text-sm font-medium text-white mb-1">UniEx Courier</div>
        <p className="text-xs text-gray-400">uniex international courier and Freight Services Pvt Ltd · uniexam@gmail.com · +91 96008 79666</p>
      </footer>
    </div>
  );
}

export default function ConfirmationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-gray-400">Loading...</div>}>
      <ConfirmationContent />
    </Suspense>
  );
}
