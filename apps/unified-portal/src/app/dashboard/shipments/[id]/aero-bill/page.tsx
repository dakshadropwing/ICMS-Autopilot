'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { shipmentsApi, AeroBillData, getApiBaseUrl } from '@/lib/api';
import {
  Printer, ArrowLeft, Loader2, AlertTriangle, Package,
  MapPin, User, Phone, Mail, Globe, Weight, FileText,
  CheckCircle2, Shield, Clock, Download,
} from 'lucide-react';

// Barcode / QR renderer
function QRPlaceholder({ value }: { value: string }) {
  const cells = 10;
  const hash = (value || 'UNIEX').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const grid: boolean[][] = Array.from({ length: cells }, (_, r) =>
    Array.from({ length: cells }, (_, c) =>
      ((hash * (r + 1) * (c + 1)) % 7 < 3)
    )
  );
  for (let i = 0; i < cells; i++) {
    grid[0][i] = grid[cells - 1][i] = grid[i][0] = grid[i][cells - 1] = true;
  }
  return (
    <div
      className="inline-grid bg-white p-1 rounded border border-slate-200 shrink-0"
      style={{ gridTemplateColumns: `repeat(${cells}, 1fr)`, gap: 1, width: 72, height: 72 }}
      aria-label={`QR code for ${value}`}
    >
      {grid.map((row, r) => row.map((filled, c) => (
        <div
          key={`${r}-${c}`}
          style={{ width: 5, height: 5, background: filled ? '#1e293b' : 'white' }}
        />
      )))}
    </div>
  );
}

function BarcodeStrip({ value }: { value: string }) {
  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-[2px] h-9 px-2 bg-white">
        {(value || 'UNIEX').split('').map((ch, idx) => {
          const w = (ch.charCodeAt(0) % 3) + 1.5;
          return <div key={idx} style={{ width: `${w}px` }} className="h-full bg-slate-900" />;
        })}
      </div>
      <span className="font-mono text-xs font-black tracking-widest text-slate-800 mt-0.5">{value}</span>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value?: string | number | null; mono?: boolean }) {
  if (value == null) return null;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 print:py-0.5">
      <span className="text-xs text-slate-500 shrink-0">{label}</span>
      <span className={`text-xs font-semibold text-slate-900 text-right ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}

function AddressBlock({ label, data }: { label: string; data: AeroBillData['sender'] | AeroBillData['receiver'] }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 print:text-[9px] print:mb-1">{label}</div>
      <div className="text-sm font-bold text-slate-900 leading-tight">{data.name}</div>
      {data.address && <div className="text-xs text-slate-600 mt-0.5 leading-snug">{data.address}</div>}
      <div className="text-xs text-slate-600 leading-snug">
        {[data.city, data.state, data.pincode].filter(Boolean).join(', ')}
      </div>
      <div className="text-xs font-semibold text-slate-800 mt-0.5">{data.country}</div>
      {data.phone && (
        <div className="flex items-center gap-1 mt-1 text-xs text-slate-500">
          <Phone size={10} /> {data.phone}
        </div>
      )}
      {data.email && (
        <div className="flex items-center gap-1 text-xs text-slate-500">
          <Mail size={10} /> {data.email}
        </div>
      )}
    </div>
  );
}

export default function AeroBillPage() {
  const params = useParams();
  const router = useRouter();
  const shipmentId = parseInt(String(params?.id));

  const [bill, setBill] = useState<AeroBillData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await shipmentsApi.generateAeroBill(shipmentId);
      setBill(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to generate Aero Bill.');
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);

  useEffect(() => { load(); }, [load]);

  const handlePrint = () => window.print();

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const res = await fetch(`${getApiBaseUrl()}/api/shipments/${shipmentId}/awb`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download official AWB PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AWB_${bill?.booking_number || shipmentId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || 'Download failed');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center">
          <Loader2 size={24} className="animate-spin text-brand" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-slate-900">Generating Official Aero Bill…</p>
          <p className="text-xs text-slate-500 mt-1">Retrieving consignment note and AWB barcode</p>
        </div>
      </div>
    );
  }

  if (error || !bill) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-6">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 flex items-center justify-center">
          <AlertTriangle size={24} className="text-rose-600" />
        </div>
        <div className="text-center max-w-sm">
          <p className="text-sm font-semibold text-slate-900 mb-1">Aero Bill Unavailable</p>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
        </div>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
        >
          <ArrowLeft size={14} /> Go back
        </button>
      </div>
    );
  }

  const pricing = bill.pricing;
  const pkg = bill.package;
  const fmtInr = (v: number | null | undefined) => v != null ? `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';

  return (
    <div className="min-h-screen bg-slate-100/60 py-8 px-4 print:p-0 print:bg-white">
      {/* ── Screen Toolbar ──────────────────────────────────────── */}
      <div className="print:hidden max-w-4xl mx-auto mb-6 flex items-center justify-between gap-4 flex-wrap bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer transition-colors"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Aero Bill — {bill.booking_number}
            </h1>
            <p className="text-xs text-slate-500">
              AWB: <span className="font-mono font-bold text-brand">{bill.awb_number}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer shadow-sm transition-all disabled:opacity-50"
          >
            {downloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Download Official PDF
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-brand rounded-xl hover:bg-brand-dark cursor-pointer shadow-md shadow-emerald-200 transition-all"
          >
            <Printer size={14} /> Print Aerobill
          </button>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          AERO BILL CONSIGNMENT NOTE (Official Client Format)
      ══════════════════════════════════════════════════════════════ */}
      <div
        id="aero-bill-doc"
        className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-w-4xl mx-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none"
      >
        {/* ── Top Header Band ────────────────────────────────────── */}
        <div className="bg-[#0f172a] text-white px-8 py-5 print:px-6 print:py-3 border-b-4 border-brand">
          <div className="flex items-start justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-8 h-8 rounded-lg bg-brand flex items-center justify-center font-black text-white text-sm shadow">
                  UX
                </div>
                <div>
                  <span className="text-[11px] font-black uppercase tracking-widest text-emerald-300 block leading-tight">UNIEX COURIER</span>
                  <span className="text-[9px] text-slate-300 font-medium">USA • UK • AUSTRALIA • CANADA • EUROPE</span>
                </div>
              </div>
              <h1 className="text-xl font-black text-white tracking-tight print:text-lg">INTERNATIONAL CONSIGNMENT NOTE / AEROBILL</h1>
              <p className="text-[11px] text-slate-400 mt-0.5">Shop & Ship for U Worldwide — Official Air Waybill</p>
            </div>

            <div className="text-right flex flex-col items-end gap-1.5">
              <div className="bg-white p-1.5 rounded-lg border border-slate-200 shadow-sm">
                <BarcodeStrip value={bill.awb_number} />
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                bill.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-300' :
                bill.status === 'in_transit' ? 'bg-brand/20 text-emerald-300' :
                'bg-slate-700 text-slate-300'
              }`}>
                {bill.status?.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        </div>

        {/* ── Quick Meta Strip ──────────────────────────────────── */}
        <div className="grid grid-cols-4 bg-slate-50 border-b border-slate-200 divide-x divide-slate-200 text-center print:text-left print:divide-x-0">
          {[
            { label: 'Booking No.', value: bill.booking_number },
            { label: 'Carrier Network', value: bill.carrier_name || 'Direct Express' },
            { label: 'Service Level', value: bill.service_name || 'Air Express Priority' },
            { label: 'Carrier AWB', value: bill.carrier_awb || bill.awb_number },
          ].map(item => (
            <div key={item.label} className="px-4 py-2.5 print:py-1.5">
              <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">{item.label}</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">{item.value}</div>
            </div>
          ))}
        </div>

        <div className="p-7 print:p-4 space-y-5">
          {/* ── Dual Shipper & Consignee Columns ────────────────── */}
          <div className="grid grid-cols-2 gap-5">
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 print:p-3">
              <AddressBlock label="1. Shipper / Origin (Sender Details)" data={bill.sender} />
            </div>
            <div className="bg-emerald-50/50 rounded-xl p-4 border border-emerald-200 print:p-3">
              <AddressBlock label="2. Consignee / Destination (Receiver Details)" data={bill.receiver} />
            </div>
          </div>

          {/* ── Package Metrics ─────────────────────────────────── */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Package size={13} className="text-brand" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">3. Shipment Specifications & Metrics</h2>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Actual Weight</div>
                <div className="text-base font-black text-slate-900">{pkg.actual_weight_kg ?? '—'} <span className="text-xs font-normal text-slate-500">kg</span></div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Volumetric Weight</div>
                <div className="text-base font-black text-slate-900">{pkg.volumetric_weight_kg ?? '—'} <span className="text-xs font-normal text-slate-500">kg</span></div>
              </div>
              <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-200">
                <div className="text-[10px] text-emerald-800 uppercase tracking-wider font-semibold">Chargeable Weight</div>
                <div className="text-base font-black text-emerald-950">{pkg.chargeable_weight_kg ?? '—'} <span className="text-xs font-normal text-emerald-800">kg</span></div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 bg-slate-50/70 p-3 rounded-xl border border-slate-200 text-xs">
              {pkg.length_cm && pkg.width_cm && pkg.height_cm && (
                <Row label="Dimensions (L×W×H)" value={`${pkg.length_cm} × ${pkg.width_cm} × ${pkg.height_cm} cm`} />
              )}
              <Row label="Contents Category" value={pkg.category?.toUpperCase() || 'GENERAL MERCHANDISE'} />
              <Row label="Item Description" value={pkg.description || 'Commercial Sample / Gift'} />
              <Row label="Declared Customs Value" value={pkg.declared_value_inr != null ? fmtInr(pkg.declared_value_inr) : '—'} mono />
              {pkg.insurance && (
                <Row label="Transit Insurance" value={pkg.insurance_value_inr != null ? `${fmtInr(pkg.insurance_value_inr)} (Covered)` : 'Yes'} />
              )}
            </div>
          </div>

          {/* ── Financial Breakdown & Payment ───────────────────── */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <FileText size={13} className="text-brand" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">4. Freight Charges & Payment Mode</h2>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
              <div className="divide-y divide-slate-100">
                {[
                  { label: 'Freight Base Rate', value: pricing.base_price },
                  { label: 'Fuel Surcharge', value: pricing.fuel_surcharge },
                  { label: 'Remote / ODA Surcharge', value: pricing.remote_area_surcharge },
                  { label: 'Medicine / Specialized Surcharge', value: pricing.medicine_surcharge },
                  { label: 'Electronics / Battery Surcharge', value: pricing.electronics_surcharge },
                ].filter(r => r.value != null && r.value > 0).map(r => (
                  <div key={r.label} className="flex items-center justify-between px-4 py-2 text-xs">
                    <span className="text-slate-600">{r.label}</span>
                    <span className="font-mono font-semibold text-slate-800">{fmtInr(r.value)}</span>
                  </div>
                ))}
                {pricing.gst != null && pricing.gst > 0 && (
                  <div className="flex items-center justify-between px-4 py-2 text-xs">
                    <span className="text-slate-600">GST (18% Statutory)</span>
                    <span className="font-mono font-semibold text-slate-800">{fmtInr(pricing.gst)}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between px-5 py-2.5 bg-brand text-white">
                <span className="text-xs font-bold uppercase tracking-wider">Net Total Payable</span>
                <span className="font-mono text-base font-black">{fmtInr(pricing.total_price)} {pricing.currency}</span>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs px-1">
              <div>Payment Mode: <strong className="text-slate-800 uppercase">{pricing.payment_mode || 'ONLINE'}</strong></div>
              <div>Payment Status: <strong className="text-emerald-700 uppercase">{pricing.payment_status || 'PAID'}</strong></div>
              {pricing.invoice_number && <div>Invoice Ref: <strong className="font-mono">{pricing.invoice_number}</strong></div>}
            </div>
          </div>

          {/* ── Statutory Shipper Agreement & Signatures ────────── */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 print:p-3 space-y-3">
            <div className="text-[10px] text-slate-500 leading-relaxed print:text-[8.5px]">
              <strong className="text-slate-700">SHIPPER DECLARATION:</strong> I/We hereby declare that the contents of this consignment are fully and accurately described above, do not contain any cash, jewellery, hazardous cargo or articles prohibited under national or international postal and aviation regulations. I accept the standard terms & conditions of carriage.
            </div>
            <div className="grid grid-cols-2 gap-6 pt-3 border-t border-slate-200 text-xs">
              <div>
                <div className="h-10 border-b border-dashed border-slate-400"></div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase mt-1">Shipper / Agent Signature</div>
              </div>
              <div>
                <div className="h-10 border-b border-dashed border-slate-400"></div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase mt-1">UniEx Courier Authorized Officer</div>
              </div>
            </div>
          </div>

          {/* ── Document Footer ─────────────────────────────────── */}
          <div className="text-center text-[10px] text-slate-400 pt-2 print:text-[8px]">
            Document Ref: AWB-{bill.awb_number} • Track live at <span className="text-brand font-semibold">https://uniex.in/track/{bill.booking_number}</span> • Support: +91 93808 39266
          </div>
        </div>
      </div>

      {/* ── Print Styles ────────────────────────────────────────── */}
      <style>{`
        @media print {
          nav, header, aside, footer, .print\\:hidden {
            display: none !important;
          }
          body {
            background: white !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          #aero-bill-doc {
            box-shadow: none !important;
            border: none !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            display: block !important;
          }
          @page {
            margin: 8mm;
            size: A4 portrait;
          }
        }
      `}</style>
    </div>
  );
}
