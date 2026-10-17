'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ProformaInvoiceView, { ProformaData } from '@/components/ProformaInvoiceView';
import { getApiBaseUrl } from '@/lib/api';
import { Loader2, AlertTriangle, ArrowLeft } from 'lucide-react';

function getHsnForCategory(category: string): string {
  const c = (category || '').toLowerCase();
  if (c.includes('book') || c.includes('novel') || c.includes('print') || c.includes('publish') || c.includes('journal')) return '49019900';
  if (c.includes('doc') || c.includes('paper') || c.includes('cert') || c.includes('passport') || c.includes('legal')) return '49070000';
  if (c.includes('cloth') || c.includes('garment') || c.includes('apparel') || c.includes('textile') || c.includes('shirt') || c.includes('dress') || c.includes('pant') || c.includes('cotton')) return '62040000';
  if (c.includes('elec') || c.includes('gadget') || c.includes('phone') || c.includes('laptop') || c.includes('circuit') || c.includes('cable') || c.includes('battery') || c.includes('spare')) return '85171300';
  if (c.includes('food') || c.includes('spice') || c.includes('sweet') || c.includes('grocery') || c.includes('snack') || c.includes('tea') || c.includes('coffee')) return '09109900';
  if (c.includes('med') || c.includes('pharma') || c.includes('tablet') || c.includes('capsule') || c.includes('sample') || c.includes('drug') || c.includes('health') || c.includes('ayur')) return '30049099';
  if (c.includes('handicraft') || c.includes('gift') || c.includes('wooden') || c.includes('art') || c.includes('decor')) return '97011000';
  if (c.includes('cosmetic') || c.includes('beauty') || c.includes('skin') || c.includes('cream') || c.includes('soap')) return '33049990';
  return '98049000';
}

export default function ShipmentProformaInvoicePage() {
  const params = useParams();
  const router = useRouter();
  const shipmentId = parseInt(String(params?.id));

  const [invoiceData, setInvoiceData] = useState<ProformaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!shipmentId || isNaN(shipmentId)) {
      setError('Invalid shipment ID');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const baseUrl = getApiBaseUrl();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${baseUrl}/api/shipments/${shipmentId}/proforma-data`, { headers });
      if (!res.ok) throw new Error('Could not fetch invoice details');
      const inv = await res.json();

      const mapped: ProformaData = {
        invoiceNumber: (inv.invoice_number || inv.booking_number || '8522').replace('INV-', '').replace('PI-', ''),
        pageInfo: 'PAGE : 1 / 1',
        shipperName: (inv.shipper_name || 'SHIPPER').toUpperCase(),
        shipperAddress: (inv.shipper_address || '').toUpperCase(),
        shipperCity: '',
        shipperPincode: '',
        shipperState: '',
        shipperCountry: 'INDIA',
        shipperPhone: inv.shipper_phone || '',
        shipperAadhar: inv.shipper_aadhar || inv.shipper_aadhaar || 'ON FILE',

        consigneeName: (inv.consignee_name || 'CONSIGNEE').toUpperCase(),
        consigneeAddress: (inv.consignee_address || '').toUpperCase(),
        consigneeCity: '',
        consigneeState: '',
        consigneeZip: '',
        consigneeCountry: (inv.destination_country || inv.final_destination || 'INTERNATIONAL').toUpperCase(),
        consigneePhone: inv.consignee_phone || '',

        invoiceDate: inv.date_of_invoice || inv.invoice_date || '',
        airwayBill: inv.awb_number || inv.airwaybill_no || inv.booking_number || '',
        countryOfOrigin: (inv.country_of_origin || 'INDIA').toUpperCase(),
        finalDestination: (inv.destination_country || inv.final_destination || 'INTERNATIONAL').toUpperCase(),
        sampleNotice: (() => {
          const cat = (inv.shipment_category || '').toLowerCase();
          const isSample = cat.includes('pharma') || cat.includes('sample') || cat.includes('med') ||
            cat.includes('drug') || cat.includes('ayur') || cat.includes('health');
          return isSample ? 'FREE SAMPLE FOR ORDER APPROVAL PURPOSE ONLY NOT\nFOR SALE' : '';
        })(),
        noOfBoxes: `${inv.no_of_boxes || inv.total_packages || 1} BOX`,
        totalWeightKg: String(inv.total_weight || inv.actual_weight_kg || 1),
        boxDimensions: inv.box_dimensions || (inv.length && inv.width && inv.height ? `${Math.round(inv.length)}x${Math.round(inv.width)}x${Math.round(inv.height)} CM` : '20x20x20 CM'),

        items: inv.goods_rows.map((row: any) => ({
          id: row.id || String(Math.random()),
          description: row.description || '',
          hsnCode: row.hsn_code || '98049000',
          qty: row.qty || row.quantity || 1,
          unitValue: row.unit_value || 0,
        })),
        declarationText: inv.declaration_statement || inv.declaration_text || 'WE HERE BY CONFIRM THAT THE PARCEL DOES NOT INVOLVE ANY COMMERCIAL TRANSACTION. THE VALUE IS DECLARED FOR CUSTOMS PURPOSE ONLY.',
        paymentType: 'PREPAID BY',
      };

      setInvoiceData(mapped);
    } catch (e: any) {
      setError(e?.message || 'Failed to generate Performa Invoice.');
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center">
          <Loader2 size={24} className="animate-spin text-brand" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-slate-900">Generating Official Performa Invoice…</p>
          <p className="text-xs text-slate-500 mt-1">Preparing customs clearance format with live shipment details</p>
        </div>
      </div>
    );
  }

  if (error || !invoiceData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-6">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 flex items-center justify-center">
          <AlertTriangle size={24} className="text-rose-600" />
        </div>
        <div className="text-center max-w-sm">
          <p className="text-sm font-medium text-slate-900 mb-1">Performa Invoice Unavailable</p>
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

  return (
    <ProformaInvoiceView
      initialData={invoiceData}
      shipmentId={shipmentId}
      bookingNumber={invoiceData.airwayBill}
      backUrl={`/dashboard/shipments/${shipmentId}`}
      allowEdit={true}
    />
  );
}
