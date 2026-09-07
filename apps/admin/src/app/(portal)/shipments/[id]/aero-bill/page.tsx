'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { shipmentsApi, AeroBillData } from '@/lib/api';
import {
  Printer, ArrowLeft, Loader2, AlertTriangle, Package,
  MapPin, User, Phone, Mail, Globe, Weight, FileText,
  CheckCircle2, Shield, Clock,
} from 'lucide-react';

// Minimal QR-code SVG renderer (encodes text as Data Matrix-style grid for display)
function QRPlaceholder({ value }: { value: string }) {
  // Simple visual representation using the hash of the AWB number
  const cells = 10;
  const hash = value.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const grid: boolean[][] = Array.from({ length: cells }, (_, r) =>
    Array.from({ length: cells }, (_, c) =>
      ((hash * (r + 1) * (c + 1)) % 7 < 3)
    )
  );
  // Always make borders solid
  for (let i = 0; i < cells; i++) {
    grid[0][i] = grid[cells - 1][i] = grid[i][0] = grid[i][cells - 1] = true;
  }
  return (
    <div
      className="inline-grid bg-white p-1 rounded border border-slate-200"
      style={{ gridTemplateColumns: `repeat(${cells}, 1fr)`, gap: 1, width: 80, height: 80 }}
      aria-label={`QR code for ${value}`}
    >
      {grid.map((row, r) => row.map((filled, c) => (
        <div
          key={`${r}-${c}`}
          style={{ width: 6, height: 6, background: filled ? '#1e293b' : 'white' }}
        />
      )))}
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value?: string | number | null; mono?: boolean }) {
  if (value == null) return null;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 print:py-1">
      <span className="text-xs text-slate-500 shrink-0">{label}</span>
      <span className={`text-xs font-semibold text-slate-900 text-right ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}

function AddressBlock({ label, data }: { label: string; data: AeroBillData['sender'] | AeroBillData['receiver'] }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 print:text-[9px]">{label}</div>
      <div className="text-sm font-bold text-slate-900 leading-tight">{data.name}</div>
      {data.address && <div className="text-xs text-slate-600 mt-0.5 leading-snug">{data.address}</div>}
      <div className="text-xs text-slate-600 leading-snug">
        {[data.city, data.state, data.pincode].filter(Boolean).join(', ')}
      </div>
      <div className="text-xs font-semibold text-slate-800 mt-0.5">{data.country}</div>
      {data.phone && (
        <div className="flex items-center gap-1 mt-1.5 text-xs text-slate-500">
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await shipmentsApi.generateAeroBill(shipmentId);
      setBill(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to generate Aero Bill. Ensure you have the required permissions.');
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);

  useEffect(() => { load(); }, [load]);

  const handlePrint = () => window.print();

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[var(--brand-light,#EAF5EB)] flex items-center justify-center">
          <Loader2 size={24} className="animate-spin text-[var(--brand-dark,#1A4A22)]" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-slate-900">Generating Aero Bill…</p>
          <p className="text-xs text-slate-500 mt-1">Allocating AWB number if not yet assigned</p>
        </div>
      </div>
    );
  }

  if (error || !bill) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 flex items-center justify-center">
          <AlertTriangle size={24} className="text-rose-600" />
        </div>
        <div className="text-center max-w-sm">
          <p className="text-sm font-semibold text-slate-900 mb-1">Failed to generate Aero Bill</p>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
        </div>
        <button onClick={() => router.back()} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer">
          <ArrowLeft size={14} /> Go back
        </button>
      </div>
    );
  }

  const pricing = bill.pricing;
  const pkg = bill.package;
  const subtotal = (pricing.base_price || 0) + (pricing.fuel_surcharge || 0) +
    (pricing.remote_area_surcharge || 0) + (pricing.medicine_surcharge || 0) +
    (pricing.electronics_surcharge || 0);
  const fmtInr = (v: number | null | undefined) => v != null ? `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';

  const handleDownloadPdf = async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const res = await fetch(`${shipmentsApi ? '' : ''}/api/shipments/${shipmentId}/awb`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download official AWB PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AWB_${bill.booking_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || 'Download failed');
    }
  };

  return (
    <>
      {/* Screen-only toolbar (hidden in print) */}
      <div className="print:hidden mb-6 flex items-center gap-3 flex-wrap">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft size={14} /> Back
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-slate-900 truncate">
            Aero Bill — {bill.booking_number}
          </h1>
          <p className="text-xs text-slate-500">AWB: <span className="font-mono font-bold text-[var(--brand-dark,#1A4A22)]">{bill.awb_number}</span></p>
        </div>
        <button
          onClick={handleDownloadPdf}
          className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer transition-all shadow-sm"
        >
          <FileText size={15} /> Official PDF
        </button>
        <button
          onClick={handlePrint}
          className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] cursor-pointer shadow-md shadow-emerald-200 transition-all"
        >
          <Printer size={15} /> Print Aerobill
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          AERO BILL DOCUMENT
          This entire div prints when the user clicks Print.
      ══════════════════════════════════════════════════════════════ */}
      <div
        id="aero-bill-doc"
        className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-w-3xl mx-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none"
      >
        {/* ── Header Band ────────────────────────────────────────── */}
        <div className="bg-[#0f172a] text-white px-7 py-5 print:px-6 print:py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)] flex items-center justify-center shadow-md">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="square">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  </svg>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">UniEx International Courier</span>
              </div>
              <h1 className="text-2xl font-black text-white tracking-tight print:text-xl">AIR WAYBILL</h1>
              <p className="text-xs text-slate-400 mt-0.5">International Express Courier Document</p>
            </div>
            <div className="text-right flex flex-col items-end gap-2">
              <QRPlaceholder value={bill.awb_number} />
              <div className="font-mono text-lg font-black text-white tracking-widest print:text-base">{bill.awb_number}</div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                bill.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-400' :
                bill.status === 'in_transit' ? 'bg-[var(--brand-primary,#2C6E35)]/20 text-emerald-300' :
                'bg-slate-700 text-slate-300'
              }`}>
                {bill.status?.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        </div>

        {/* ── Reference Strip ────────────────────────────────────── */}
        <div className="grid grid-cols-3 bg-slate-50 border-b border-slate-200 divide-x divide-slate-200 text-center print:grid-cols-3">
          {[
            { label: 'Booking No.', value: bill.booking_number },
            { label: 'Carrier', value: bill.carrier_name || '—' },
            { label: 'Service', value: bill.service_name || '—' },
          ].map(item => (
            <div key={item.label} className="px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{item.label}</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">{item.value}</div>
            </div>
          ))}
        </div>

        <div className="p-7 print:p-5 space-y-6">
          {/* ── Sender / Receiver ──────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-6">
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
              <AddressBlock label="Shipper / Origin" data={bill.sender} />
            </div>
            <div className="bg-[var(--brand-light,#EAF5EB)] rounded-xl p-4 border border-[var(--brand-tint-border,#C6E6C9)]">
              <AddressBlock label="Consignee / Destination" data={bill.receiver} />
            </div>
          </div>

          {/* ── Package Details ──────────────────────────────────── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Package size={14} className="text-slate-500" />
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Package Details</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-[10px] text-slate-400 mb-1 uppercase tracking-wider">Actual Weight</div>
                <div className="text-lg font-black text-slate-900">{pkg.actual_weight_kg ?? '—'} <span className="text-sm font-normal text-slate-500">kg</span></div>
              </div>
              {pkg.volumetric_weight_kg != null && (
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <div className="text-[10px] text-slate-400 mb-1 uppercase tracking-wider">Volumetric Weight</div>
                  <div className="text-lg font-black text-slate-900">{pkg.volumetric_weight_kg} <span className="text-sm font-normal text-slate-500">kg</span></div>
                </div>
              )}
              <div className="bg-[var(--brand-light,#EAF5EB)] rounded-xl p-3 border border-[var(--brand-tint-border,#C6E6C9)]">
                <div className="text-[10px] text-[var(--brand-dark,#1A4A22)] mb-1 uppercase tracking-wider">Chargeable Weight</div>
                <div className="text-lg font-black text-[var(--brand-dark,#1A4A22)]">{pkg.chargeable_weight_kg ?? '—'} <span className="text-sm font-normal text-[var(--brand-dark,#1A4A22)]">kg</span></div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {pkg.length_cm && pkg.width_cm && pkg.height_cm && (
                <Row label="Dimensions (L×W×H)" value={`${pkg.length_cm} × ${pkg.width_cm} × ${pkg.height_cm} cm`} />
              )}
              <Row label="Category" value={pkg.category?.toUpperCase()} />
              <Row label="Contents Description" value={pkg.description} />
              <Row label="Declared Value" value={pkg.declared_value_inr != null ? fmtInr(pkg.declared_value_inr) : undefined} mono />
              {pkg.insurance && (
                <Row label="Insurance" value={pkg.insurance_value_inr != null ? `${fmtInr(pkg.insurance_value_inr)} insured` : 'Yes'} />
              )}
            </div>
          </div>

          {/* ── Pricing Breakdown ────────────────────────────────── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <FileText size={14} className="text-slate-500" />
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Pricing Breakdown</h2>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
              <div className="divide-y divide-slate-100">
                {[
                  { label: 'Base Rate', value: pricing.base_price },
                  { label: 'Fuel Surcharge', value: pricing.fuel_surcharge },
                  { label: 'Remote Area Surcharge', value: pricing.remote_area_surcharge },
                  { label: 'Medicine Surcharge', value: pricing.medicine_surcharge },
                  { label: 'Electronics Surcharge', value: pricing.electronics_surcharge },
                ].filter(r => r.value != null && r.value > 0).map(r => (
                  <div key={r.label} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <span className="text-slate-600">{r.label}</span>
                    <span className="font-mono font-semibold text-slate-800">{fmtInr(r.value)}</span>
                  </div>
                ))}
                {pricing.gst != null && pricing.gst > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <span className="text-slate-600">GST (18%)</span>
                    <span className="font-mono font-semibold text-slate-800">{fmtInr(pricing.gst)}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between px-4 py-3 bg-[var(--brand-primary,#2C6E35)] text-white">
                <span className="text-sm font-bold">Total Amount</span>
                <span className="font-mono text-xl font-black">{fmtInr(pricing.total_price)} {pricing.currency}</span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Row label="Payment Mode" value={pricing.payment_mode?.toUpperCase()} />
              <Row label="Payment Status" value={pricing.payment_status?.toUpperCase()} />
              {pricing.invoice_number && <Row label="Invoice Number" value={pricing.invoice_number} mono />}
            </div>
          </div>

          {/* ── Date & Transit ────────────────────────────────────── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            {[
              { icon: Clock, label: 'Booking Date', value: bill.created_at ? new Date(bill.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null },
              { icon: Globe, label: 'Estimated Transit', value: bill.estimated_days },
              { icon: CheckCircle2, label: 'Est. Delivery', value: bill.estimated_delivery_date ? new Date(bill.estimated_delivery_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null },
            ].filter(i => i.value).map(item => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-start gap-2">
                  <Icon size={13} className="text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">{item.label}</div>
                    <div className="font-semibold text-slate-800">{item.value}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Legal Footer ─────────────────────────────────────── */}
          <div className="border-t border-slate-200 pt-4 text-[10px] text-slate-400 leading-relaxed print:text-[9px]">
            <div className="flex items-start gap-2 mb-1">
              <Shield size={11} className="text-slate-400 mt-0.5 shrink-0" />
              <p>
                This Air Waybill constitutes acceptance of the conditions of contract on the reverse hereof.
                By tendering this shipment, the shipper agrees to all conditions of carriage including limitation of liability.
                UniEx International Courier — GSTIN: 33AAACI1234Z1Z5. For queries: support@uniex.in
              </p>
            </div>
            <p className="mt-1">
              Generated: {new Date().toLocaleString('en-IN')} | Document ref: AWB-{bill.awb_number}
            </p>
          </div>
        </div>
      </div>

      {/* Print styles — inlined for reliability */}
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
    </>
  );
}
