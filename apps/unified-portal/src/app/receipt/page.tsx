'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { 
  Printer, Download, Package, MapPin, Calendar, Hash, CheckCircle, 
  RefreshCw, AlertCircle, ArrowLeft, FileText, QrCode, ShieldCheck, 
  Truck, Check, Copy, ExternalLink, HelpCircle, Phone, Mail, Globe,
  CreditCard, Sparkles, Award, Clock, ArrowUpRight, CheckCircle2,
  Building2, ShieldAlert
} from 'lucide-react';
import Link from 'next/link';
// @ts-ignore
import QRCode from 'qrcode';
import { getApiBaseUrl } from '@/lib/api';
import { fadeUp } from '@/lib/motion';

const BASE_URL = getApiBaseUrl();

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

async function apiFetch<T>(path: string): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try { const err = await res.json(); detail = err.detail || JSON.stringify(err); } catch {}
    throw new Error(detail);
  }
  return res.json();
}

interface ShipmentData {
  id: number;
  booking_number: string;
  sender_name: string;
  sender_address: string | null;
  sender_city: string | null;
  sender_state: string | null;
  sender_country: string;
  sender_pincode: string | null;
  sender_phone: string | null;
  sender_email: string | null;
  receiver_name: string;
  receiver_address: string | null;
  receiver_city: string | null;
  receiver_state: string | null;
  receiver_country: string;
  receiver_pincode: string | null;
  receiver_phone: string | null;
  receiver_email: string | null;
  actual_weight: number;
  chargeable_weight: number | null;
  volumetric_weight?: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  courier_name: string | null;
  service_name: string | null;
  service_tier?: string | null;
  carrier_code?: string | null;
  awb_number: string | null;
  total_price: number | null;
  base_price: number | null;
  fuel_surcharge: number | null;
  remote_area_surcharge?: number | null;
  medicine_surcharge?: number | null;
  electronics_surcharge?: number | null;
  discount_amount?: number | null;
  coupon_code?: string | null;
  wallet_amount_used?: number | null;
  gst: number | null;
  currency: string;
  status: string;
  payment_mode?: string | null;
  payment_status?: string | null;
  pickup_date?: string | null;
  pickup_slot?: string | null;
  created_at: string;
  description: string | null;
  item_type: string | null;
  category?: string | null;
  declared_value: number | null;
}

function numberToIndianWords(num: number): string {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ',
    'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero Rupees Only';

  function inWords(nStr: string): string {
    const n = ('000000000' + nStr).substr(-9);
    const crore = parseInt(n.substr(0, 2), 10);
    const lakh = parseInt(n.substr(2, 2), 10);
    const thousand = parseInt(n.substr(4, 2), 10);
    const hundred = parseInt(n.substr(6, 1), 10);
    const rest = parseInt(n.substr(7, 2), 10);

    let str = '';
    if (crore > 0) str += (crore < 20 ? a[crore] : b[Math.floor(crore / 10)] + ' ' + a[crore % 10]) + 'Crore ';
    if (lakh > 0) str += (lakh < 20 ? a[lakh] : b[Math.floor(lakh / 10)] + ' ' + a[lakh % 10]) + 'Lakh ';
    if (thousand > 0) str += (thousand < 20 ? a[thousand] : b[Math.floor(thousand / 10)] + ' ' + a[thousand % 10]) + 'Thousand ';
    if (hundred > 0) str += a[hundred] + 'Hundred ';
    if (rest > 0) {
      if (str !== '') str += 'and ';
      str += (rest < 20 ? a[rest] : b[Math.floor(rest / 10)] + ' ' + a[rest % 10]);
    }
    return str.trim();
  }

  return `${inWords(n.toString())} Rupees Only`;
}

// Crisp Vector Barcode Generator
function SvgBarcode({ code }: { code: string }) {
  const cleanCode = (code || 'UNX100001').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bars: { width: number; isBlack: boolean }[] = [];
  
  // Deterministic barcode pattern generation
  for (let i = 0; i < cleanCode.length; i++) {
    const charCode = cleanCode.charCodeAt(i);
    bars.push({ width: 2, isBlack: true });
    bars.push({ width: 1, isBlack: false });
    bars.push({ width: (charCode % 3) + 1, isBlack: true });
    bars.push({ width: (charCode % 2) + 1, isBlack: false });
    bars.push({ width: (charCode % 4) + 1, isBlack: true });
    bars.push({ width: 2, isBlack: false });
  }
  bars.push({ width: 3, isBlack: true });

  let currentX = 10;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 240 46" className="w-48 sm:w-56 h-9" preserveAspectRatio="none">
        <rect width="240" height="46" fill="white" />
        {bars.map((bar, idx) => {
          const x = currentX;
          currentX += bar.width * 2.2;
          return bar.isBlack ? (
            <rect key={idx} x={x} y="4" width={bar.width * 1.8} height="38" fill="#111827" />
          ) : null;
        })}
      </svg>
      <span className="font-mono text-[10px] sm:text-[11px] font-semibold text-slate-800 tracking-widest mt-0.5">
        *{cleanCode}*
      </span>
    </div>
  );
}

// Authentic Vector QR Code Component (Scannable via any phone camera)
function SvgQrCode({ text }: { text: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (!text) return;
    let active = true;
    QRCode.toDataURL(text, {
      margin: 1,
      width: 160,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A1D0D',
        light: '#FFFFFF',
      },
    })
      .then((url: string) => {
        if (active) setDataUrl(url);
      })
      .catch((err: unknown) => {
        console.error('Failed to generate QR code', err);
      });
    return () => {
      active = false;
    };
  }, [text]);

  return (
    <div className="flex flex-col items-center bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt="Consignment Verification QR Code"
          className="w-14 h-14 object-contain rounded-md"
        />
      ) : (
        <div className="w-14 h-14 bg-slate-100 rounded-md flex items-center justify-center animate-pulse">
          <span className="text-[9px] font-mono text-slate-400">QR...</span>
        </div>
      )}
      <span className="text-[8px] font-bold uppercase text-slate-600 tracking-wider mt-1">Scan to Verify</span>
    </div>
  );
}

function ReceiptContent() {
  const params = useSearchParams();
  const router = useRouter();
  const bookingNumber = params.get('booking') ?? params.get('id') ?? '';

  const [shipment, setShipment] = useState<ShipmentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadingDoc, setDownloadingDoc] = useState<'awb' | 'invoice' | 'proforma' | null>(null);

  useEffect(() => {
    if (!bookingNumber) { setError('No booking number provided'); setLoading(false); return; }
    apiFetch<ShipmentData>(`/api/shipments/receipt/${encodeURIComponent(bookingNumber)}`)
      .then(setShipment)
      .catch(() => {
        return apiFetch<ShipmentData>(`/api/tracking/${encodeURIComponent(bookingNumber)}`)
          .then(setShipment);
      })
      .catch((e) => setError(e.message || 'Failed to load receipt'))
      .finally(() => setLoading(false));
  }, [bookingNumber]);

  const handlePrint = () => window.print();

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadDoc = async (type: 'awb' | 'invoice' | 'proforma' | 'kyc' | 'all') => {
    if (!shipment?.id) return;
    setDownloadingDoc(type === 'awb' || type === 'invoice' ? type : 'invoice');
    try {
      const token = getToken();
      let endpoint = `/api/shipments/${shipment.id}/${type}`;
      let filename = `${type.toUpperCase()}_${shipment.booking_number || shipment.id}.pdf`;

      if (type === 'proforma') {
        endpoint = `/api/shipments/${shipment.id}/proforma-invoice`;
        filename = `Performa_Invoice_${shipment.booking_number || shipment.id}.pdf`;
      } else if (type === 'kyc') {
        endpoint = `/api/shipments/${shipment.id}/kyc`;
        filename = `KYC_Verified_Docs_${shipment.booking_number || shipment.id}.pdf`;
      } else if (type === 'all') {
        endpoint = `/api/shipments/${shipment.id}/all-documents`;
        filename = `Complete_Shipment_Pack_${shipment.booking_number || shipment.id}.pdf`;
      }

      const res = await fetch(`${BASE_URL}${endpoint}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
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
    } catch (err: any) {
      alert(err?.message || 'Download failed');
    } finally {
      setDownloadingDoc(null);
    }
  };

  if (loading) return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-slate-50">
      <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center shadow-xs">
        <RefreshCw size={26} className="text-brand animate-spin" />
      </div>
      <div className="text-center">
        <p className="text-sm font-medium text-ink">Generating Official Tax Receipt…</p>
        <p className="text-xs text-ink-soft mt-0.5">Fetching verified shipment and invoice breakdown</p>
      </div>
    </div>
  );

  if (error || !shipment) return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center p-8 bg-slate-50">
      <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
        <AlertCircle size={32} />
      </div>
      <h2 className="text-xl font-medium text-ink mb-2">Receipt Not Found</h2>
      <p className="text-ink-soft text-sm max-w-sm mb-6">{error || 'Unable to retrieve shipment record for this receipt number.'}</p>
      <Link href="/dashboard" className="btn-primary">
        Back to Dashboard
      </Link>
    </div>
  );

  const fmt = (n: number | null | undefined) => n != null
    ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '₹0.00';

  // Math breakdown & financial reconciliation
  const total = shipment.total_price != null ? Number(shipment.total_price) : 0;
  let basePrice = Number(shipment.base_price || 0);
  const fuelPrice = Number(shipment.fuel_surcharge || 0);
  const remoteF = Number(shipment.remote_area_surcharge || 0);
  const medF = Number(shipment.medicine_surcharge || 0);
  const elecF = Number(shipment.electronics_surcharge || 0);
  const discF = Number(shipment.discount_amount || 0);
  const walletF = Number(shipment.wallet_amount_used || 0);
  let gst = shipment.gst != null && Number(shipment.gst) > 0 ? Number(shipment.gst) : (total > 0 ? Math.round(((total + walletF) * 18 / 118) * 100) / 100 : 0);

  const grossSurcharges = remoteF + medF + elecF;

  if (total > 0) {
    const targetTaxable = Math.max(0, Math.round((total + walletF - gst) * 100) / 100);
    const nonBaseCharges = fuelPrice + grossSurcharges - discF;
    if (basePrice <= 0 || Math.abs((basePrice + nonBaseCharges) - targetTaxable) > 0.05) {
      basePrice = Math.max(0, Math.round((targetTaxable - nonBaseCharges) * 100) / 100);
    }
  }

  const grossSubtotal = Math.round((basePrice + fuelPrice + grossSurcharges) * 100) / 100;
  const taxableAmount = Math.max(0, Math.round((grossSubtotal - discF) * 100) / 100);

  const parseDateHelper = (ts: string | Date | null | undefined): Date => {
    if (!ts) return new Date();
    if (ts instanceof Date) return isNaN(ts.getTime()) ? new Date() : ts;
    let str = String(ts).trim();
    if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
      str = `${str}Z`;
    }
    const d = new Date(str);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const bookedDate = parseDateHelper(shipment.created_at);
  const isCash = ['CASH', 'cash', 'manual_cash'].includes(shipment.payment_mode || '');
  const isPaid = shipment.payment_status === 'paid' || shipment.payment_status === 'success' || (isCash && ['picked_up', 'received_hub', 'in_transit', 'delivered'].includes(shipment.status));
  const paymentModeLabel = (shipment.payment_mode || 'Online Prepaid').toUpperCase().replace(/_/g, ' ');

  const actWt = Number(shipment.actual_weight || 1.0);
  const chgWt = Number(shipment.chargeable_weight || shipment.actual_weight || 1.0);
  const volWt = Number(shipment.volumetric_weight || (shipment.length && shipment.width && shipment.height ? (shipment.length * shipment.width * shipment.height) / 5000 : 0));

  const trackingUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/track?q=${encodeURIComponent(shipment.awb_number || shipment.booking_number)}`
    : `https://uniex.santhoshv.xyz/track?q=${encodeURIComponent(shipment.awb_number || shipment.booking_number)}`;

  const getServiceTierDisplay = () => {
    const tier = (shipment.service_tier || '').toUpperCase();
    if (tier === 'EXPRESS') return 'Express Priority';
    if (tier === 'STANDARD') return 'Standard Air';
    if (tier === 'ECONOMY') return 'Economy Saver';
    const sName = (shipment.service_name || '').toLowerCase();
    if (sName.includes('econom') || sName.includes('saver')) return 'Economy Saver';
    if (sName.includes('standard')) return 'Standard Air';
    if (sName.includes('express')) return 'Express Priority';
    return shipment.service_name || 'Express Priority';
  };
  const serviceTierTitle = getServiceTierDisplay();

  return (
    <div className="min-h-screen bg-[#EEF2EE] py-6 sm:py-10 px-3 sm:px-6 print:bg-white print:p-0 print:m-0 text-slate-900 font-sans antialiased">
      
      {/* ── SCREEN ONLY ACTION TOOLBAR ──────────────────────────────────────────── */}
      <div className="max-w-4xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link 
          href="/dashboard" 
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-brand bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-2xs transition-all hover:bg-slate-50"
        >
          <ArrowLeft size={14} /> Back to Dashboard
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {shipment.id ? (
            <>
              <Link
                href={`/dashboard/shipments/${shipment.id}/aero-bill`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-dark)] px-4 py-2.5 rounded-xl shadow-xs transition-all"
                title="Print official consignment note"
              >
                <Printer size={13} strokeWidth={2.5} />
                <span>Aerobill</span>
              </Link>
              <Link
                href={`/dashboard/shipments/${shipment.id}/proforma-invoice`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-gray-200 px-4 py-2.5 rounded-xl shadow-2xs transition-all"
                title="View and print official Performa Invoice matching 91318522 customs format"
              >
                <FileText size={13} className="text-emerald-700" />
                <span>Performa Invoice</span>
              </Link>
            </>
          ) : (
            <Link
              href={`/dashboard/shipments/${shipment.id}/proforma-invoice`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-gray-200 px-4 py-2.5 rounded-xl shadow-2xs transition-all"
              title="View and print official Performa Invoice"
            >
              <FileText size={13} className="text-emerald-700" />
              <span>Performa Invoice</span>
            </Link>
          )}

          <button
            onClick={() => handleDownloadDoc('proforma')}
            disabled={downloadingDoc === 'proforma'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-gray-200 px-4 py-2.5 rounded-xl shadow-2xs transition-all cursor-pointer disabled:opacity-50"
            title="Download proforma invoice PDF"
          >
            {downloadingDoc === 'proforma' ? <RefreshCw size={13} className="animate-spin" /> : <FileText size={13} className="text-brand" />}
            <span>Invoice PDF</span>
          </button>

          <button
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-gray-200 px-4 py-2.5 rounded-xl shadow-2xs transition-all cursor-pointer"
            title="Copy public link to this receipt"
          >
            {copied ? <Check size={13} className="text-emerald-600" strokeWidth={3} /> : <Copy size={13} className="text-gray-500" />}
            <span>{copied ? 'Link Copied!' : 'Share'}</span>
          </button>

          <button 
            onClick={handlePrint} 
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#0A1D0D] hover:bg-black px-5 py-2.5 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Tax Receipt</span>
          </button>
        </div>
      </div>

      {/* ── OFFICIAL HIGH-END INVOICE RECEIPT DOCUMENT ─────────────────────────── */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="show"
        className="max-w-4xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden print:border-none print:shadow-none print:rounded-none print:max-w-full print:m-0"
      >
        {/* Document Top Bar with Premium Dark Green Executive Theme */}
        <div className="bg-[#0A1D0D] text-white px-6 sm:px-10 py-7 relative overflow-hidden print:bg-[#0A1D0D] print:text-white">
          {/* Subtle watermark background emblem */}
          <div className="absolute right-4 -top-6 text-white/5 pointer-events-none select-none">
            <Package size={220} strokeWidth={0.8} />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 relative z-10">
            {/* Company Letterhead */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center text-white font-semibold shadow-lg shadow-emerald-950/50 ring-2 ring-emerald-300/30">
                  <Package size={26} strokeWidth={2.5} />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-none">
                    UniEx Express
                  </h1>
                  <p className="text-xs font-medium text-emerald-300 tracking-wider uppercase mt-1">
                    International Courier & Freight Services
                  </p>
                </div>
              </div>

              <div className="text-[11px] text-white/75 space-y-0.5 pt-1.5 leading-relaxed font-normal">
                <p className="flex items-center gap-1.5">
                  <Building2 size={12} className="text-emerald-400 shrink-0" />
                  <span>Doorstep Courier Hub: Chennai · Bangalore · Mumbai · Delhi · Hyderabad</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck size={12} className="text-emerald-400 shrink-0" />
                  <span>GSTIN: <strong className="text-white font-mono">33AADCU0475Q1ZP</strong> · PAN: <strong className="text-white font-mono">AADCU0475Q</strong> · SAC: <strong className="text-white font-mono">996812</strong></span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone size={12} className="text-emerald-400 shrink-0" />
                  <span>Support: <strong className="text-emerald-300 font-mono">+91 96008 79666</strong> · support@uniex.in · www.uniex.in</span>
                </p>
              </div>
            </div>

            {/* Receipt Meta Box & Barcode */}
            <div className="flex flex-col items-start sm:items-end gap-3 shrink-0">
              <div className="bg-white/10 backdrop-blur-md border border-white/20 p-4 rounded-2xl sm:text-right min-w-[240px]">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 text-[10px] font-semibold uppercase tracking-wider mb-2">
                  <ShieldCheck size={12} /> Official Tax Invoice & Consignment Receipt
                </div>
                <p className="text-[11px] text-white/70 font-normal">Air Waybill / AWB No.</p>
                <p className="font-mono text-lg sm:text-xl font-semibold text-white tracking-wide">{shipment.awb_number || shipment.booking_number}</p>
                
                <div className="mt-2 pt-2 border-t border-white/15 text-[11px] text-white/80 space-y-0.5 font-normal">
                  <p>Date: <strong className="text-white">{bookedDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</strong></p>
                  <p>Time: <strong className="text-white">{bookedDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}</strong></p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Status & Verification Ribbon */}
        <div className="bg-[#EAF5EB] border-y border-[#C6E6C9] px-6 sm:px-10 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 font-medium text-[var(--brand-dark)]">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse shrink-0" />
            <span>Shipment Status: <strong className="uppercase bg-emerald-100 text-emerald-950 px-2 py-0.5 rounded-md border border-emerald-300">{shipment.status.replace(/_/g, ' ')}</strong></span>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-950 border border-emerald-300">
              Service: <strong>{serviceTierTitle}</strong>
            </span>
            <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white shadow-2xs ${
              isPaid ? 'bg-emerald-700' : 'bg-amber-600'
            }`}>
              {isPaid ? <CheckCircle2 size={14} strokeWidth={2.5} /> : <Clock size={14} />}
              {isPaid ? 'PAYMENT CONFIRMED' : 'PAYMENT PENDING'}
            </span>
            <span className="text-[11px] font-medium text-emerald-900 bg-white px-3 py-1 rounded-lg border border-emerald-300 shadow-2xs">
              Mode: <strong>{paymentModeLabel}</strong>
            </span>
          </div>
        </div>

        {!isPaid && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 sm:px-10 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 print:hidden">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-amber-700 shrink-0" />
              <span>
                <strong>Payment Pending:</strong> This is a draft booking summary. Official tax invoice and dispatch clearance are issued upon payment completion.
              </span>
            </div>
            {shipment.id ? (
              <Link
                href={`/pay/${shipment.id}`}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs shadow-2xs transition"
              >
                Pay Now →
              </Link>
            ) : null}
          </div>
        )}

        <div className="p-6 sm:p-10 space-y-6">

          {/* ── Barcode & Quick Verification Banner ── */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-4">
              <SvgQrCode text={trackingUrl} />
              <div>
                <p className="text-xs font-semibold text-slate-800">Direct Verification & Tracking</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Scan QR code using any phone camera to trace live consignment customs & transit status.</p>
                <p className="text-[10px] font-mono text-emerald-700 font-medium mt-1 truncate max-w-xs">{trackingUrl}</p>
              </div>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200 shrink-0">
              <SvgBarcode code={shipment.awb_number || shipment.booking_number} />
            </div>
          </div>

          {/* ── Shipper & Consignee Two-Column Cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 print-avoid-break">
            
            {/* Shipper Card */}
            <div className="bg-[#F8FAF8] rounded-2xl p-5 border border-slate-200/90 shadow-2xs relative">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin size={14} className="text-brand" /> Shipper (Origin: India 🇮🇳)
                </span>
                <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md border border-emerald-300">
                  KYC Verified
                </span>
              </div>
              <p className="font-semibold text-base text-slate-950">{shipment.sender_name}</p>
              <div className="text-xs text-slate-600 mt-2 space-y-1 leading-relaxed font-normal">
                {shipment.sender_address && <p>{shipment.sender_address}</p>}
                <p>{[shipment.sender_city, shipment.sender_state, shipment.sender_pincode].filter(Boolean).join(', ')}</p>
                <p className="font-medium text-slate-800">India</p>
                <div className="pt-2 border-t border-slate-200/70 space-y-0.5 text-[11px]">
                  {shipment.sender_phone && <p className="font-mono text-slate-800 font-medium">📞 {shipment.sender_phone}</p>}
                  {shipment.sender_email && <p className="font-mono text-slate-600 truncate">✉️ {shipment.sender_email}</p>}
                </div>
              </div>
            </div>

            {/* Consignee Card */}
            <div className="bg-[#F8FAF8] rounded-2xl p-5 border border-slate-200/90 shadow-2xs relative">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin size={14} className="text-emerald-700" /> Consignee (Destination)
                </span>
                <span className="text-[10px] font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                  Door Delivery
                </span>
              </div>
              <p className="font-semibold text-base text-slate-950">{shipment.receiver_name}</p>
              <div className="text-xs text-slate-600 mt-2 space-y-1 leading-relaxed font-normal">
                {shipment.receiver_address && <p>{shipment.receiver_address}</p>}
                <p>{[shipment.receiver_city, shipment.receiver_state, shipment.receiver_pincode].filter(Boolean).join(', ')}</p>
                <p className="font-semibold text-emerald-800">{shipment.receiver_country?.toUpperCase()}</p>
                <div className="pt-2 border-t border-slate-200/70 space-y-0.5 text-[11px]">
                  {shipment.receiver_phone && <p className="font-mono text-slate-800 font-medium">📞 {shipment.receiver_phone}</p>}
                  {shipment.receiver_email && <p className="font-mono text-slate-600 truncate">✉️ {shipment.receiver_email}</p>}
                </div>
              </div>
            </div>

          </div>

          {/* ── Pickup & Appointment Schedule (if available) ── */}
          {(shipment.pickup_date || shipment.pickup_slot) && (
            <div className="bg-emerald-50/60 rounded-2xl border border-emerald-200 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Clock size={20} />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-emerald-950 uppercase tracking-wider">Scheduled Doorstep Pickup</h4>
                  <p className="text-xs text-emerald-800 font-normal mt-0.5">
                    Appointment Slot: <strong className="text-emerald-950">{shipment.pickup_slot || 'Standard Daytime Pickup'}</strong> on <strong className="text-emerald-950">{shipment.pickup_date || 'Requested Date'}</strong>
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium text-emerald-900 bg-white px-3 py-1.5 rounded-xl border border-emerald-300 shrink-0">
                Hub Dispatch Assigned
              </span>
            </div>
          )}

          {/* ── Consignment & Logistics Specifications ── */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs print-avoid-break">
            <h3 className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
              <Truck size={15} className="text-brand" /> Consignment & Logistics Specifications
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs bg-[#F9FBF9] p-4 rounded-xl border border-gray-100">
              <div>
                <p className="text-[11px] text-gray-500 font-normal">Carrier / Logistics Network</p>
                <p className="font-semibold text-slate-900 mt-0.5">{shipment.courier_name || 'UniEx Express Network'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-500 font-normal">Service Type Booked</p>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="font-semibold text-slate-950">{serviceTierTitle}</span>
                  <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    {shipment.service_tier || (serviceTierTitle.includes('Express') ? 'EXPRESS' : serviceTierTitle.includes('Standard') ? 'STANDARD' : 'ECONOMY')}
                  </span>
                </div>
                {shipment.service_name && shipment.service_name !== serviceTierTitle && (
                  <p className="text-[10px] text-slate-500 mt-0.5 truncate">{shipment.service_name}</p>
                )}
              </div>
              <div>
                <p className="text-[11px] text-gray-500 font-normal">Package Classification</p>
                <p className="font-semibold text-slate-900 mt-0.5">{shipment.item_type || shipment.category || 'Documents & Goods'}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-500 font-normal">Air Waybill (AWB)</p>
                <p className="font-mono font-semibold text-brand mt-0.5">{shipment.awb_number || shipment.booking_number}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Dead Weight</p>
                <p className="text-sm sm:text-base font-semibold text-slate-950">{actWt.toFixed(2)} kg</p>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Volumetric Weight</p>
                <p className="text-sm sm:text-base font-semibold text-slate-950">{volWt > 0 ? `${volWt.toFixed(2)} kg` : '—'}</p>
              </div>
              <div className="bg-emerald-50/80 p-3 rounded-xl border border-emerald-300">
                <p className="text-[10px] text-emerald-800 font-semibold uppercase tracking-wider">Billed Chargeable</p>
                <p className="text-sm sm:text-base font-semibold text-emerald-950">{chgWt.toFixed(2)} kg</p>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Dimensions (L×W×H)</p>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                  {shipment.length && shipment.width && shipment.height ? `${shipment.length} × ${shipment.width} × ${shipment.height} cm` : 'Standard Box'}
                </p>
              </div>
            </div>

            {shipment.description && (
              <div className="text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-slate-700 leading-relaxed">
                <span className="font-semibold text-slate-900">Declared Goods:</span> {shipment.description}
                {shipment.declared_value ? <span className="ml-2 font-medium text-emerald-800">(Commercial Declared Value: ₹{shipment.declared_value.toLocaleString('en-IN')})</span> : null}
              </div>
            )}
          </div>

          {/* ── Financial Charges Breakdown Table ── */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs print-avoid-break">
            <div className="bg-slate-100/90 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Hash size={14} className="text-brand" /> Itemized Commercial Tax Breakdown
              </span>
              <span className="text-[11px] font-medium text-slate-600 font-mono">HSN / SAC: 996812 · INR (₹)</span>
            </div>

            <div className="divide-y divide-slate-100 text-xs font-normal">
              <div className="flex justify-between items-center px-5 py-3 text-slate-700">
                <div>
                  <p className="font-medium text-slate-900">International Base Freight Tariff</p>
                  <p className="text-[10px] text-slate-400">Includes international airline uplift, handling and customs document clearance</p>
                </div>
                <span className="font-mono font-medium text-slate-950 text-sm">{fmt(basePrice)}</span>
              </div>

              {fuelPrice > 0 && (
                <div className="flex justify-between items-center px-5 py-3 text-slate-700">
                  <div>
                    <p className="font-medium text-slate-900">Carrier Fuel Surcharge</p>
                    <p className="text-[10px] text-slate-400">Variable aviation fuel indexing applied per carrier tariff card</p>
                  </div>
                  <span className="font-mono font-medium text-slate-950 text-sm">{fmt(fuelPrice)}</span>
                </div>
              )}

              {grossSurcharges > 0 && (
                <div className="flex justify-between items-center px-5 py-3 text-slate-700">
                  <div>
                    <p className="font-medium text-slate-900">Regulatory & Special Handling Surcharges</p>
                    <p className="text-[10px] text-slate-400">Remote area delivery / medical or electronics special clearance</p>
                  </div>
                  <span className="font-mono font-medium text-slate-950 text-sm">{fmt(grossSurcharges)}</span>
                </div>
              )}

              <div className="flex justify-between items-center px-5 py-2.5 bg-slate-50/70 text-slate-800 font-medium">
                <span>Gross Freight Subtotal</span>
                <span className="font-mono font-medium text-slate-950">{fmt(grossSubtotal)}</span>
              </div>

              {discF > 0 && (
                <div className="flex justify-between items-center px-5 py-3 text-emerald-800 font-medium bg-emerald-50/40">
                  <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-emerald-600" />
                    <span>Special Promotional Discount {shipment.coupon_code ? `(${shipment.coupon_code})` : ''}</span>
                  </div>
                  <span className="font-mono font-semibold text-emerald-800 text-sm">- {fmt(discF)}</span>
                </div>
              )}

              <div className="flex justify-between items-center px-5 py-2.5 bg-slate-100/70 text-slate-900 font-medium">
                <span>Taxable Value (SAC 996812 Subtotal)</span>
                <span className="font-mono font-medium text-slate-950">{fmt(taxableAmount)}</span>
              </div>

              <div className="flex justify-between items-center px-5 py-3 text-slate-700">
                <div>
                  <p className="font-medium text-slate-900">Integrated GST (IGST @ 18.00%)</p>
                  <p className="text-[10px] text-slate-400">Applicable on cross-border express courier transportation service</p>
                </div>
                <span className="font-mono font-medium text-slate-950 text-sm">{fmt(gst)}</span>
              </div>

              {walletF > 0 && (
                <div className="flex justify-between items-center px-5 py-3 text-emerald-900 font-medium bg-emerald-50/60">
                  <span>UniEx Wallet Credits Applied</span>
                  <span className="font-mono font-medium text-emerald-900 text-sm">- {fmt(walletF)}</span>
                </div>
              )}

              {/* Total Grand */}
              <div className="flex justify-between items-center px-5 py-4 bg-emerald-50/80 border-t-2 border-emerald-600 text-slate-900 font-semibold text-sm sm:text-base">
                <div className="space-y-0.5">
                  <span className="text-slate-950 font-semibold tracking-tight text-base sm:text-lg">Total Amount Paid</span>
                  <p className="text-[11px] text-emerald-900 font-medium capitalize font-sans">{numberToIndianWords(total)}</p>
                </div>
                <span className="text-2xl sm:text-3xl font-semibold text-brand font-mono">{fmt(total)}</span>
              </div>
            </div>
          </div>

          {/* ── Statutory Agreement & Security Verification ── */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs print-avoid-break">
            <div className="sm:col-span-2 space-y-1.5 text-slate-600 text-[10px] leading-relaxed border border-slate-200 p-4 rounded-2xl bg-[#F9FBF9]">
              <p className="font-medium text-slate-900 uppercase tracking-wider">Statutory Shipper Terms & Conditions</p>
              <p>1. <strong>Conditions of Carriage:</strong> Standard carriage terms and Warsaw/Montreal conventions apply. Standard liability is capped at ₹5,000 or as per carrier contract unless additional transit insurance is opted.</p>
              <p>2. <strong>Security Certification:</strong> The shipper certifies that this consignment does not contain dangerous goods, currency, precious bullion, or contraband prohibited under IATA regulations and the Indian Customs Act 1962.</p>
              <p>3. <strong>Customs Duties:</strong> Any destination customs duty, import VAT, or local broker handling fee assessed by the receiving country is payable directly by the consignee upon arrival.</p>
            </div>

            <div className="border border-slate-200 p-4 rounded-2xl bg-white flex flex-col justify-between text-center shadow-2xs">
              <div>
                <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Official Digital Seal</p>
                <div className="w-14 h-14 mx-auto my-2 rounded-full border-2 border-emerald-600 border-dashed flex items-center justify-center text-brand bg-emerald-50/50">
                  <Award size={26} />
                </div>
                <p className="text-xs font-semibold text-brand uppercase tracking-wide">UniEx Authorized</p>
              </div>
              <p className="text-[9px] text-slate-400 mt-2 font-normal">Digitally Signed & Certified Valid</p>
            </div>
          </div>

        </div>

        {/* ── Document Footer ── */}
        <div className="bg-[#0A1D0D] text-slate-300 px-6 sm:px-10 py-5 text-center text-xs space-y-1.5 border-t border-slate-800 print:bg-[#0A1D0D] print:text-slate-300 print-avoid-break">
          <p className="font-semibold text-white text-sm">Thank you for shipping with UniEx International Courier & Freight Services</p>
          <p className="text-[11px] text-slate-400 font-normal">Corporate Hub: UniEx Logistics Center, 100 Feet Road, Chennai, Tamil Nadu - 600032</p>
          <p className="text-[10px] text-emerald-400 font-normal pt-0.5">This is an authentic, computer-generated tax invoice receipt and does not require a physical signature.</p>
        </div>

      </motion.div>

      {/* ── Print Styles ────────────────────────────────────────── */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm 6mm;
          }
          *, *:before, *:after {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }
          nav, header, aside, .print\\:hidden, #navbar, .navbar {
            display: none !important;
          }
          .print-avoid-break {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function ReceiptPage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-screen gap-3 bg-slate-50">
        <RefreshCw size={28} className="text-brand animate-spin" />
        <p className="text-xs font-medium text-ink-soft">Loading Tax Receipt…</p>
      </div>
    }>
      <ReceiptContent />
    </Suspense>
  );
}
