'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle, Package, ArrowRight, MessageCircle, Home, ClipboardList, Download, FileText, Loader2 } from 'lucide-react';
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
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;

  // If no shipment_id param, try to look it up by booking number
  useEffect(() => {
    if (!shipmentId && booking) {
      // Use the tracking API to find the shipment ID
      fetch(`${API_BASE}/api/shipments/track/${encodeURIComponent(booking)}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      })
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data?.id) setShipmentId(data.id); })
        .catch(() => {});
    }
  }, [booking, shipmentId, token]);

  const downloadDoc = (type: 'awb' | 'invoice') => {
    if (!shipmentId || !token) return;
    setLoadingDocs(true);
    const url = type === 'awb'
      ? documentsApi.awbUrl(shipmentId)
      : documentsApi.invoiceUrl(shipmentId);
    // Fetch with auth header and create a download link
    fetch(url, { headers: { 'Authorization': `Bearer ${token}` } })
      .then(r => r.blob())
      .then(blob => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = type === 'awb' ? `AWB_${booking}.pdf` : `Invoice_${booking}.pdf`;
        link.click();
      })
      .catch(() => alert('Download failed. Please try again.'))
      .finally(() => setLoadingDocs(false));
  };

  const waMsg = booking
    ? `https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I just booked a shipment. AWB Number: ${booking}. Please confirm the pickup details.`)}`
    : 'https://wa.me/919600879666';

  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 to-white">
      {WA_BUTTON}

      {/* Main */}
      <div className="flex items-center justify-center px-4 py-16">
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-lg p-6 sm:p-10 text-center"
        >
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle size={44} className="text-brand" />
          </div>
          <h1 className="text-3xl font-bold text-ink mb-2">Booking Confirmed!</h1>
          <p className="text-ink-soft mb-6">
            Your shipment has been successfully booked. We'll contact you shortly to schedule pickup.
          </p>

          {booking && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-5 mb-6">
              <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Air Waybill (AWB) Number</div>
              <div className="text-2xl font-bold font-mono text-brand break-all">{booking}</div>
              <div className="text-xs text-ink-soft mt-1">Save your AWB number to track live customs & transit progress</div>
            </div>
          )}

          {(courier || country || total) && (
            <div className="bg-gray-50 rounded-xl p-4 mb-6 text-left space-y-2">
              {courier && <div className="flex justify-between text-sm"><span className="text-ink-soft">Courier</span><span className="font-semibold text-ink">{courier}</span></div>}
              {country && <div className="flex justify-between text-sm"><span className="text-ink-soft">Destination</span><span className="font-semibold text-ink">{country}</span></div>}
              {total && <div className="flex justify-between text-sm"><span className="text-ink-soft">Amount Paid</span><span className="font-bold text-brand text-base">₹{total}</span></div>}
            </div>
          )}

          {/* Document downloads */}
          {shipmentId && token && (
            <div className="flex gap-3 mb-6">
              <button
                onClick={() => downloadDoc('awb')}
                disabled={loadingDocs}
                className="flex-1 flex items-center justify-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-60 text-white px-4 py-3 rounded-xl font-semibold text-sm transition"
              >
                {loadingDocs ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download size={16} />}
                Download AWB
              </button>
              <button
                onClick={() => downloadDoc('invoice')}
                disabled={loadingDocs}
                className="flex-1 flex items-center justify-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-60 text-white px-4 py-3 rounded-xl font-semibold text-sm transition"
              >
                {loadingDocs ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText size={16} />}
                Download Invoice
              </button>
            </div>
          )}

          {/* Next steps */}
          <div className="bg-[#F8FAF8] border border-[#E5E8E5] rounded-xl p-4 mb-6 text-left">
            <div className="flex items-center gap-2 font-semibold text-ink text-sm mb-3">
              <ClipboardList size={15} className="text-brand" />
              What happens next?
            </div>
            <ol className="space-y-1.5 text-xs text-gray-600">
              <li>1. Our team will call you within 2 hours to confirm pickup timing</li>
              <li>2. Package will be picked up from your address</li>
              <li>3. AWB number will be sent to you via WhatsApp / SMS</li>
              <li>4. Track your shipment anytime using the booking number above</li>
            </ol>
          </div>

          <div className="flex flex-col gap-3">
            <Link href={`/track?q=${booking}`} className="btn-primary font-bold">
              <Package size={18} />
              <span>Track Shipment</span>
            </Link>
            <a href={waMsg} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20b558] text-white px-5 py-3.5 rounded-xl font-bold transition-colors">
              <WhatsAppIcon size={18} />
              <span>WhatsApp Us</span>
            </a>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard" className="flex-1 flex items-center justify-center gap-2 border border-gray-200 text-gray-700 hover:bg-gray-50 px-5 py-3 rounded-xl font-semibold transition-colors text-sm">
                <span>Dashboard</span>
                <ArrowRight size={16} />
              </Link>
              <Link href="/" className="flex-1 flex items-center justify-center gap-2 border border-gray-200 text-gray-700 hover:bg-gray-50 px-5 py-3 rounded-xl font-semibold transition-colors text-sm">
                <Home size={16} />
                <span>Home</span>
              </Link>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-8 px-6 text-center">
        <div className="text-sm font-bold text-white mb-1">UniEx Courier</div>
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
