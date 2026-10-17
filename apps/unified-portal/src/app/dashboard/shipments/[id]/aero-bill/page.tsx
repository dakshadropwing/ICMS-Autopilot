'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { shipmentsApi, AeroBillData, getApiBaseUrl } from '@/lib/api';
import {
  Printer, ArrowLeft, Loader2, AlertTriangle, Download,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════════
   SVG Barcode — Code-128 aesthetic, pure vector for print
   ═══════════════════════════════════════════════════════════════════ */
function SVGBarcode({ value, height = 28 }: { value: string; height?: number }) {
  const code = (value || 'UNIEX').replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  const bars: number[] = [2, 1, 1, 2];
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    bars.push((ch % 3) + 1, 1, ((ch >> 1) % 2) + 1, 1);
  }
  bars.push(2, 1, 2);
  const totalWidth = bars.reduce((a, b) => a + b, 0);
  let currentX = 0;
  return (
    <svg
      width={Math.min(totalWidth * 1.6, 220)}
      height={height}
      viewBox={`0 0 ${totalWidth} ${height}`}
      className="mx-auto"
    >
      <rect width={totalWidth} height={height} fill="#ffffff" />
      {bars.map((w, idx) => {
        const x = currentX;
        currentX += w;
        if (idx % 2 === 0) return <rect key={idx} x={x} y={0} width={w} height={height} fill="#000" />;
        return null;
      })}
    </svg>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   Checkbox helper — [X] or [ ]
   ═══════════════════════════════════════════════════════════════════ */
function Chk({ checked }: { checked: boolean }) {
  return <span className="font-mono font-medium">[{checked ? 'X' : <span>&nbsp;</span>}]</span>;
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

  /* ── Loading / Error states ────────────────────────────────────── */
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center">
          <Loader2 size={24} className="animate-spin text-brand" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-slate-900">Generating Official Aero Bill…</p>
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
          <p className="text-sm font-medium text-slate-900 mb-1">Aero Bill Unavailable</p>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
        </div>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
        >
          <ArrowLeft size={14} /> Go back
        </button>
      </div>
    );
  }

  /* ── Derived data ─────────────────────────────────────────────── */
  const pricing = bill.pricing;
  const pkg = bill.package;
  const fmtRs = (v: number | null | undefined) => v != null ? `Rs. ${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Rs. 0.00';

  const awb = bill.awb_number || bill.booking_number || 'PENDING';

  // Service checkbox & display title logic
  const tierRaw = ((bill as any).service_tier || '').toUpperCase();
  const svcRaw = (bill.service_name || '').toLowerCase();
  const isExpress = tierRaw === 'EXPRESS' || (!tierRaw && (svcRaw.includes('express') || (!svcRaw.includes('econom') && !svcRaw.includes('standard') && !svcRaw.includes('freight'))));
  const isEconomic = tierRaw === 'ECONOMY' || (!tierRaw && (svcRaw.includes('econom') || svcRaw.includes('saver')));
  const isStandard = tierRaw === 'STANDARD' || (!tierRaw && svcRaw.includes('standard'));
  const isFreight = svcRaw.includes('freight') || svcRaw.includes('cargo');

  const serviceDisplayName = (bill as any).service_tier_title || (
    tierRaw === 'EXPRESS' ? 'Express Priority'
    : tierRaw === 'STANDARD' ? 'Standard Air'
    : tierRaw === 'ECONOMY' ? 'Economy Saver'
    : (svcRaw.includes('econom') ? 'Economy Saver' : svcRaw.includes('standard') ? 'Standard Air' : bill.service_name || 'Express Priority')
  );

  // Payment checkbox logic
  const pmRaw = (pricing.payment_mode || '').toLowerCase();
  const isCash = pmRaw.includes('cash') || pmRaw.includes('cod');
  const isBank = pmRaw.includes('bank') || pmRaw.includes('transfer');
  const isOnline = !isCash && !isBank;

  // Financial reconciliation
  let totalVal = Number(pricing.total_price || 0);
  let basePrice = Number(pricing.base_price || 0);
  let fuelPrice = Number(pricing.fuel_surcharge || 0);
  const remoteF = Number(pricing.remote_area_surcharge || 0);
  const medF = Number(pricing.medicine_surcharge || 0);
  const elecF = Number(pricing.electronics_surcharge || 0);
  const discF = Number((pricing as any).discount_amount || 0);
  let gstVal = Number(pricing.gst || 0);

  let courierCharges = basePrice + fuelPrice;
  let otherCharge = Math.max(0, (remoteF + medF + elecF) - discF);

  if (totalVal > 0) {
    if (gstVal <= 0) {
      gstVal = Math.round((totalVal * 18 / 118) * 100) / 100;
    }
    if (courierCharges <= 0) {
      courierCharges = Math.max(0, Math.round((totalVal - gstVal - otherCharge) * 100) / 100);
    } else {
      otherCharge = Math.max(0, Math.round((totalVal - gstVal - courierCharges) * 100) / 100);
    }
  } else {
    totalVal = Math.round((courierCharges + otherCharge + gstVal) * 100) / 100;
  }

  // Weights
  const actWt = pkg.actual_weight_kg ?? 0;
  const chgWt = pkg.chargeable_weight_kg ?? actWt;
  const volWt = pkg.volumetric_weight_kg ?? 0;
  const dimStr = (pkg.length_cm && pkg.width_cm && pkg.height_cm)
    ? `${pkg.length_cm} x ${pkg.width_cm} x ${pkg.height_cm} cm = ${volWt} kg`
    : '';

  // Origin / Destination
  const origin = (bill.sender.city || 'CHENNAI').toUpperCase() + ', INDIA';
  const destination = (bill.receiver.country || 'INTERNATIONAL').toUpperCase();

  // Pickup
  const pickupDate = (bill as any).pickup_date || bill.created_at?.split('T')[0] || new Date().toISOString().split('T')[0];
  const rawPickupSlot = (bill as any).pickup_slot || '10:00 AM - 01:00 PM';
  const pickupSlot = String(rawPickupSlot).replace(/\ufffd/g, '-').replace(/[–—]/g, '-');

  // Invoice row
  const goodsDesc = pkg.description || pkg.category || 'Commercial Goods / Parcels';
  const declaredVal = Number(pkg.declared_value_inr) > 0 ? Number(pkg.declared_value_inr) : (totalVal > 0 ? totalVal : 1000);
  const rsPart = Math.floor(declaredVal).toLocaleString('en-IN');
  const psPart = String(Math.round((declaredVal - Math.floor(declaredVal)) * 100)).padStart(2, '0');

  /* ── Table cell styles ─────────────────────────────────────────── */
  const cellBorder = 'border border-black';
  const headerCell = `${cellBorder} bg-black text-white text-[10px] font-medium text-center px-1 py-0.5 uppercase`;
  const dataCell = `${cellBorder} text-[11px] px-2 py-1`;
  const dataCellCenter = `${dataCell} text-center`;
  const dataCellRight = `${dataCell} text-right`;
  const labelCell = 'text-[10px] font-medium';

  return (
    <div className="min-h-screen bg-slate-100/60 py-8 px-4 print:p-0 print:bg-white">
      {/* ── Screen Toolbar ──────────────────────────────────────── */}
      <div className="print:hidden max-w-[210mm] mx-auto mb-6 flex items-center justify-between gap-4 flex-wrap bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer transition-colors"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <h1 className="text-base font-medium text-slate-900">
              Aero Bill — {bill.booking_number}
            </h1>
            <p className="text-xs text-slate-500">
              AWB: <span className="font-mono font-medium text-brand">{awb}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer shadow-sm transition-all disabled:opacity-50"
          >
            {downloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Download Official PDF
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-brand rounded-xl hover:bg-brand-dark cursor-pointer shadow-md shadow-emerald-200 transition-all"
          >
            <Printer size={14} /> Print Aerobill
          </button>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          AERO BILL — EXACT REPLICA OF OFFICIAL UNIEX FORMAT
          Matches sample_aerobill.pdf layout precisely
      ══════════════════════════════════════════════════════════════ */}
      <div
        id="aero-bill-doc"
        className="bg-white max-w-[210mm] mx-auto border-2 border-black font-sans print:shadow-none print:border-2 print:border-black print:max-w-none print:mx-0"
        style={{ fontFamily: 'Helvetica, Arial, sans-serif' }}
      >

        {/* ═══ ROW 1: HEADER — Logo | Branch Office | AWB No. ═══ */}
        <div className="grid grid-cols-[1fr_1fr_1.1fr] border-b-2 border-black">
          {/* Logo */}
          <div className={`${cellBorder} p-2 flex items-center justify-center`}>
            <div className="text-center">
              <div className="text-lg font-semibold tracking-tight text-brand leading-none">Uniex Courier</div>
              <div className="text-[8px] text-slate-600 tracking-wider uppercase mt-0.5">USA · UK · AUSTRALIA · CANADA · EUROPE</div>
              <div className="text-[9px] font-medium text-brand mt-0.5">Shop & Ship for U <span className="text-[8px]">WORLDWIDE</span></div>
            </div>
          </div>
          {/* Branch */}
          <div className={`${cellBorder} p-2`}>
            <div className="text-[10px] font-medium">BRANCH OFFICE / AGENT / BOOKING OFFICE</div>
            <div className="text-[10px] font-medium mt-2">Mob.: 9380839266 / 9600879666</div>
          </div>
          {/* AWB */}
          <div className={`${cellBorder} p-2 text-center`}>
            <div className="text-[11px]">
              <span className="font-medium">AWB NO.</span>&nbsp;&nbsp;
              <span className="text-sm font-semibold">{awb}</span>
            </div>
            <div className="mt-1">
              <SVGBarcode value={awb} height={26} />
            </div>
          </div>
        </div>

        {/* ═══ ROW 2: SHIPPER | CONSIGNEE | ROUTING PANEL ═══ */}
        <div className="grid grid-cols-[1fr_1fr_auto]">
          {/* Shipper */}
          <div className={cellBorder}>
            <div className={headerCell}>SHIPPER</div>
            <div className="p-2 space-y-0.5 text-[11px] min-h-[100px]">
              <div><strong>Name :</strong> {bill.sender.name}</div>
              <div><strong>Add :</strong> {bill.sender.address}, {bill.sender.city}, {bill.sender.state}</div>
              <div><strong>Pincode :</strong> {bill.sender.pincode}</div>
              <div><strong>Mobile :</strong> {bill.sender.phone}</div>
              {(bill as any).kyc && (
                <div className="pt-1 mt-1 border-t border-dashed border-gray-300">
                  <strong>KYC :</strong> {(bill as any).kyc.doc_type.toUpperCase()} <span className="text-[9px] uppercase tracking-wider">(Verified)</span>
                </div>
              )}
            </div>
          </div>
          {/* Consignee */}
          <div className={cellBorder}>
            <div className={headerCell}>CONSIGNEE</div>
            <div className="p-2 space-y-0.5 text-[11px] min-h-[100px]">
              <div><strong>Name :</strong> {bill.receiver.name}</div>
              <div><strong>Add :</strong> {bill.receiver.address}, {bill.receiver.city}, {bill.receiver.state}</div>
              <div><strong>Pincode :</strong> {bill.receiver.pincode}</div>
              <div><strong>Mobile :</strong> {bill.receiver.phone}</div>
            </div>
          </div>
          {/* Right routing column */}
          <div className={`${cellBorder} w-[170px]`}>
            <div className={headerCell}>ORIGIN</div>
            <div className="text-center text-[10px] font-medium py-0.5 border-b border-black">{origin}</div>
            <div className={headerCell}>DESTINATION</div>
            <div className="text-center text-[10px] font-medium py-0.5 border-b border-black">{destination}</div>
            <div className={headerCell}>SERVICE</div>
            <div className="px-2 py-0.5 text-[9px] border-b border-black space-y-0.5">
              <div className="flex items-center justify-between">
                <span>Express</span> <Chk checked={isExpress} />
              </div>
              <div className="flex items-center justify-between">
                <span>Standard</span> <Chk checked={isStandard} />
              </div>
              <div className="flex items-center justify-between">
                <span>Economic</span> <Chk checked={isEconomic} />
              </div>
              {isFreight && (
                <div className="flex items-center justify-between">
                  <span>Freight</span> <Chk checked={isFreight} />
                </div>
              )}
              <div className="pt-0.5 border-t border-dashed border-gray-400 font-semibold text-[8px] text-center text-slate-900 truncate" title={serviceDisplayName}>
                {serviceDisplayName}
              </div>
            </div>
            <div className={headerCell}>PAYMENT</div>
            <div className="px-2 py-0.5 text-[10px] border-b border-black space-y-0">
              <div>Cash &nbsp;&nbsp; <Chk checked={isCash} /></div>
              <div>Bank &nbsp;&nbsp; <Chk checked={isBank} /></div>
              <div>Online <Chk checked={isOnline} /></div>
            </div>
            <div className="px-2 py-0.5 text-[10px] font-medium">KYC : Verified</div>
          </div>
        </div>

        {/* ═══ ROW 3: OPERATIONAL + FINANCIAL ═══ */}
        <div className="grid grid-cols-[1fr_auto]">
          {/* Left: Operational */}
          <div className={cellBorder}>
            {/* Pickup Date / Time / KYC */}
            <div className="grid grid-cols-[80px_110px_1fr]">
              <div className={headerCell}>PICK-UP DATE</div>
              <div className={headerCell}>PICK-UP TIME</div>
              <div className={`${cellBorder} text-[9px] px-2 py-0.5`} style={{ gridRow: 'span 2' }}>
                <strong>KYC:</strong><br />
                In (C) : &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Out (C) :<br />
                In (O) : &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Out (O) :
              </div>
            </div>
            <div className="grid grid-cols-[80px_110px_1fr] border-b border-black">
              <div className={`${dataCellCenter} font-medium`}>{pickupDate}</div>
              <div className={`${dataCellCenter} font-medium text-[10px]`}>{pickupSlot}</div>
            </div>

            {/* PCS / Weight / Chargeable */}
            <div className="grid grid-cols-[80px_110px_130px_1fr]">
              <div className={headerCell}>PCS</div>
              <div className={headerCell}>ACTUAL WEIGHT</div>
              <div className={headerCell}>CHARGEABLE WT.</div>
              <div className={`${cellBorder} flex items-center justify-center font-medium text-[13px]`} style={{ gridRow: 'span 2' }}>
                Track on www.uniex.in
              </div>
            </div>
            <div className="grid grid-cols-[80px_110px_130px_1fr] border-b border-black">
              <div className={`${dataCellCenter} font-medium text-base`}>1</div>
              <div className={`${dataCellCenter} font-medium`}>{actWt.toFixed(2)} kg</div>
              <div className={`${dataCellCenter} font-medium`}>{chgWt.toFixed(2)} kg</div>
            </div>

            {/* Volumetric / Signatures */}
            <div className="grid grid-cols-[190px_1fr_1fr]">
              <div className={`${cellBorder} p-1 text-[9px]`}>
                <strong>VOLUMETRIC WEIGHT</strong><br />
                <span className="text-[8px]">CMS/INCH : L X B X H</span><br />
                {dimStr || '—'}
              </div>
              <div className={`${cellBorder} p-1 text-[9px] text-center`}>
                CONSIGNEE&apos;S SIGN. WITH SEAL
                <div className="h-6" />
              </div>
              <div className={`${cellBorder} p-1 text-[9px] text-center`}>
                AUTHORISED SIGN
                <div className="h-6" />
              </div>
            </div>
          </div>

          {/* Right: Financial summary */}
          <div className={`${cellBorder} w-[170px]`}>
            <table className="w-full text-[10px] border-collapse">
              <tbody>
                <tr className="border-b border-black">
                  <td className="border-r border-black px-1 py-1 font-medium leading-tight">COURIER<br />CHARGES</td>
                  <td className="px-1 py-1 text-right font-medium">{fmtRs(courierCharges)}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="border-r border-black px-1 py-1 font-medium leading-tight">OTHER<br />CHARGE</td>
                  <td className="px-1 py-1 text-right font-medium">{fmtRs(otherCharge)}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="border-r border-black px-1 py-1 font-medium">GST</td>
                  <td className="px-1 py-1 text-right font-medium">{fmtRs(gstVal)}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="border-r border-black px-1 py-1 font-medium text-[11px]">TOTAL</td>
                  <td className="px-1 py-1 text-right font-medium text-[11px]">{fmtRs(totalVal)}</td>
                </tr>
              </tbody>
            </table>
            <div className="px-1 py-0.5 text-[7px] text-slate-600 leading-tight">
              Charge do not include taxes & duties which may paid at destination
            </div>
          </div>
        </div>

        {/* ═══ ROW 4: INVOICE BANNER ═══ */}
        <div className="bg-black text-white text-center text-[11px] font-medium py-1 border border-black uppercase">
          INVOICE
        </div>

        {/* ═══ ROW 5: INVOICE TABLE (12 rows) ═══ */}
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="bg-black text-white">
              <th className="border border-black px-1 py-1 w-[40px]">SL NO.</th>
              <th className="border border-black px-1 py-1">DESCRIPTION OF GOODS</th>
              <th className="border border-black px-1 py-1 w-[70px]">QTY PKT</th>
              <th className="border border-black px-1 py-1 w-[80px]">Amount Rs.</th>
              <th className="border border-black px-1 py-1 w-[35px]">Ps.</th>
            </tr>
          </thead>
          <tbody>
            {/* Row 1 — actual goods */}
            <tr>
              <td className="border border-black px-1 py-1.5 text-center">1.</td>
              <td className="border border-black px-2 py-1.5">{goodsDesc}</td>
              <td className="border border-black px-1 py-1.5 text-center">1 PKT</td>
              <td className="border border-black px-1 py-1.5 text-right">{rsPart}</td>
              <td className="border border-black px-1 py-1.5 text-center">{psPart}</td>
            </tr>
            {/* Rows 2-12 — empty */}
            {Array.from({ length: 11 }, (_, i) => (
              <tr key={i + 2}>
                <td className="border border-black px-1 py-1.5 text-center">{i + 2}.</td>
                <td className="border border-black px-2 py-1.5">&nbsp;</td>
                <td className="border border-black px-1 py-1.5">&nbsp;</td>
                <td className="border border-black px-1 py-1.5">&nbsp;</td>
                <td className="border border-black px-1 py-1.5">&nbsp;</td>
              </tr>
            ))}
            {/* Total Value row */}
            <tr>
              <td colSpan={2} className="border border-black px-2 py-1.5 text-[8px] leading-tight">
                <strong>Declaration :</strong> I/We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
              </td>
              <td className="border border-black px-1 py-1.5 text-center font-medium text-[10px]">TOTAL VALUE</td>
              <td className="border border-black px-1 py-1.5 text-right font-medium">{rsPart}</td>
              <td className="border border-black px-1 py-1.5 text-center font-medium">{psPart}</td>
            </tr>
          </tbody>
        </table>

        {/* ═══ ROW 6: SHIPPER AGREEMENT + SIGNATURE ═══ */}
        <div className="grid grid-cols-[1fr_200px] border-t-2 border-black">
          <div className={`${cellBorder} p-2 text-[8px] leading-tight`}>
            <strong>SHIPPER AGREEMENT</strong><br />
            I/We agree that the Conditions of Carriage apply to this shipment. Maximum compensation is limited to Rs. 5,000 or as per vendor&apos;s discretion final. I confirm that shipment contains no Cash, Jewellery, or Banned items. I/We consent to inspection by authorities and agree to pay Duties/Taxes/Return or any charges if the receiver refuses to pay. Original documents and this agreement may be retained until delivery. All disputes subject to Chennai Jurisdiction.
          </div>
          <div className={`${cellBorder} p-2 text-[9px] text-center font-medium`}>
            SHIPPER / SENDER SIGNATURE & DATE
            <div className="h-12" />
          </div>
        </div>
      </div>

      {/* ── Print Styles ────────────────────────────────────────── */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          *, *:before, *:after {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          nav, header, aside, footer, .print\\:hidden {
            display: none !important;
          }
          #aero-bill-doc {
            box-shadow: none !important;
            max-width: 100% !important;
            margin: 0 !important;
            width: 100% !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}
