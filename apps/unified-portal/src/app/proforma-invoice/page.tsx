'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ProformaInvoiceView, { ProformaData, REFERENCE_PROFORMA_DATA } from '@/components/ProformaInvoiceView';
import { getApiBaseUrl } from '@/lib/api';
import { Loader2 } from 'lucide-react';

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

function ProformaInvoiceContent() {
  const searchParams = useSearchParams();
  const bookingParam = searchParams.get('booking') || searchParams.get('id');

  const [invoiceData, setInvoiceData] = useState<ProformaData>(REFERENCE_PROFORMA_DATA);
  const [loading, setLoading] = useState(Boolean(bookingParam));
  const [shipmentId, setShipmentId] = useState<number | string | undefined>(undefined);

  useEffect(() => {
    if (!bookingParam) {
      setInvoiceData(REFERENCE_PROFORMA_DATA);
      setLoading(false);
      return;
    }

    async function loadShipment() {
      setLoading(true);
      try {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const baseUrl = getApiBaseUrl();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        let res = await fetch(`${baseUrl}/api/shipments/receipt/${encodeURIComponent(bookingParam!)}`, { headers });
        if (!res.ok) {
          res = await fetch(`${baseUrl}/api/tracking/${encodeURIComponent(bookingParam!)}`, { headers });
        }

        if (res.ok) {
          const s = await res.json();
          setShipmentId(s.id);

          const declaredVal = Number(
            (s.total_price && Number(s.total_price) > 0)
              ? s.total_price
              : (s.final_total && Number(s.final_total) > 0)
                ? s.final_total
                : (s.base_price && Number(s.base_price) > 0)
                  ? s.base_price
                  : (s.declared_value && Number(s.declared_value) > 0)
                    ? s.declared_value
                    : Math.round(Number(s.chargeable_weight || s.actual_weight || 1) * 750)
          );

          // Clean up helper
          const cleanDescText = (txt: string) => {
            return (txt || '')
              .replace(/package for international delivery/gi, '')
              .replace(/for international delivery/gi, '')
              .replace(/international delivery/gi, '')
              .replace(/\s+/g, ' ')
              .trim();
          };

          // Dynamic line items
          let parsedItems: any[] = [];
          if (s.item_description) {
            try {
              const j = JSON.parse(s.item_description);
              if (Array.isArray(j) && j.length > 0) {
                parsedItems = j.map((it: any, idx: number) => ({
                  id: String(idx + 1),
                  description: (cleanDescText(it.description || it.name || s.category || 'GOODS FOR PERSONAL USE')).toUpperCase(),
                  hsnCode: String(it.hsn || it.hsn_code || getHsnForCategory(it.description || it.name || s.category || '')),
                  qty: Number(it.qty || it.quantity || 1),
                  unitValue: Number(it.unit_value || it.value || (declaredVal / j.length)),
                }));
              }
            } catch {}
          }

          if (!parsedItems.length) {
            const rawCat = cleanDescText(s.category || '');
            const rawItem = cleanDescText(s.item_description || s.description || '');
            const primaryDesc = rawItem || rawCat || 'SAMPLE GOODS FOR PERSONAL USE';

            const lines = primaryDesc.split(/[\n,;]+/).map(l => l.trim()).filter(Boolean);
            if (lines.length >= 2) {
              const v1 = Math.round(declaredVal * 0.60 * 100) / 100;
              const v2 = Math.round((declaredVal - v1) * 100) / 100;
              parsedItems = [
                {
                  id: '1',
                  description: `GIFT / SAMPLE - ${lines[0].toUpperCase()}`,
                  hsnCode: getHsnForCategory(lines[0] || rawCat),
                  qty: 1,
                  unitValue: v1,
                },
                {
                  id: '2',
                  description: `GIFT / SAMPLE - ${lines[1].toUpperCase()}`,
                  hsnCode: getHsnForCategory(lines[1] || rawCat),
                  qty: 1,
                  unitValue: v2,
                }
              ];
            } else {
              const displayDesc = rawCat && !primaryDesc.toUpperCase().includes(rawCat.toUpperCase())
                ? `SAMPLE - ${rawCat.toUpperCase()} (${primaryDesc.toUpperCase()})`
                : `SAMPLE - ${primaryDesc.toUpperCase()}`;

              parsedItems = [
                {
                  id: '1',
                  description: displayDesc,
                  hsnCode: getHsnForCategory(primaryDesc || rawCat),
                  qty: 1,
                  unitValue: declaredVal,
                }
              ];
            }
          }

          const createdDate = s.created_at ? new Date(s.created_at) : new Date();
          const dStr = `${String(createdDate.getDate()).padStart(2, '0')}-${String(createdDate.getMonth() + 1).padStart(2, '0')}-${createdDate.getFullYear()}`;

          const senderAadhar = s.sender_id_number || s.aadhaar_number || s.kyc_number || 'ON FILE';

          const mapped: ProformaData = {
            invoiceNumber: (s.invoice_number || s.booking_number || '8522').replace('INV-', '').replace('PI-', ''),
            pageInfo: 'PAGE : 1 / 1',
            shipperName: (s.sender_name || 'SHIPPER').toUpperCase(),
            shipperAddress: (s.sender_address || '').toUpperCase(),
            shipperCity: (s.sender_city || '').toUpperCase(),
            shipperPincode: s.sender_pincode || '',
            shipperState: (s.sender_state || '').toUpperCase(),
            shipperCountry: (s.sender_country || 'INDIA').toUpperCase(),
            shipperPhone: s.sender_phone || '',
            shipperAadhar: senderAadhar,

            consigneeName: (s.receiver_name || 'CONSIGNEE').toUpperCase(),
            consigneeAddress: (s.receiver_address || '').toUpperCase(),
            consigneeCity: (s.receiver_city || '').toUpperCase(),
            consigneeState: (s.receiver_state || '').toUpperCase(),
            consigneeZip: s.receiver_pincode || '',
            consigneeCountry: (s.receiver_country || 'INTERNATIONAL').toUpperCase(),
            consigneePhone: s.receiver_phone || '',

            invoiceDate: dStr,
            airwayBill: s.awb_number || s.carrier_awb || s.booking_number || '',
            countryOfOrigin: (s.sender_country || 'INDIA').toUpperCase(),
            finalDestination: (s.receiver_country || 'INTERNATIONAL').toUpperCase(),
            sampleNotice: 'FREE SAMPLE FOR ORDER APPROVAL PURPOSE ONLY NOT\nFOR SALE',
            noOfBoxes: `${s.package_count || 1} BOX`,
            totalWeightKg: String(s.chargeable_weight || s.actual_weight || 1),
            boxDimensions: s.length && s.width && s.height ? `${s.length}x${s.width}x${s.height} CM` : '10x10x10 CM',

            items: parsedItems,
            declarationText: 'WE HERE BY CONFIRM THAT THE PARCEL DOES NOT INVOLVE ANY COMMERCIAL TRANSACTION. THE VALUE IS DECLARED FOR CUSTOMS PURPOSE ONLY.',
            paymentType: (s.payment_mode || 'PREPAID BY').toUpperCase().replace(/_/g, ' '),
          };

          setInvoiceData(mapped);
        }
      } catch (e) {
        console.error('Error loading shipment proforma data:', e);
      } finally {
        setLoading(false);
      }
    }

    loadShipment();
  }, [bookingParam]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] gap-4 bg-[#F0F2F0]">
        <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center shadow-xs">
          <Loader2 size={26} className="text-emerald-700 animate-spin" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-slate-800">Generating Official Performa Invoice…</p>
          <p className="text-xs text-slate-500 mt-0.5">Structuring customs declaration and goods classification</p>
        </div>
      </div>
    );
  }

  return (
    <ProformaInvoiceView
      initialData={invoiceData}
      shipmentId={shipmentId}
      bookingNumber={bookingParam || invoiceData.airwayBill}
      backUrl={bookingParam ? `/receipt?booking=${bookingParam}` : '/dashboard'}
      allowEdit={true}
    />
  );
}

export default function ProformaInvoicePage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-[70vh] gap-3 bg-[#F0F2F0]">
        <Loader2 size={24} className="text-emerald-700 animate-spin" />
        <p className="text-xs text-slate-600 font-medium">Loading Performa Invoice...</p>
      </div>
    }>
      <ProformaInvoiceContent />
    </Suspense>
  );
}
