'use client';

import React, { useState, useMemo } from 'react';
import { 
  Printer, Download, Edit3, Check, RotateCcw, Plus, Trash2, 
  ArrowLeft, Share2, CheckCircle2, ShieldCheck, Info
} from 'lucide-react';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';

export interface ProformaItem {
  id: string;
  description: string;
  hsnCode: string;
  qty: number;
  unitValue: number;
}

export interface ProformaData {
  invoiceNumber: string;
  pageInfo: string;
  // Shipper
  shipperName: string;
  shipperAddress: string;
  shipperCity: string;
  shipperPincode: string;
  shipperState: string;
  shipperCountry: string;
  shipperPhone: string;
  shipperAadhar: string;
  // Consignee
  consigneeName: string;
  consigneeAddress: string;
  consigneeCity: string;
  consigneeState: string;
  consigneeZip: string;
  consigneeCountry: string;
  consigneePhone: string;
  // Metadata
  invoiceDate: string;
  airwayBill: string;
  countryOfOrigin: string;
  finalDestination: string;
  sampleNotice: string;
  noOfBoxes: string;
  totalWeightKg: number | string;
  boxDimensions: string;
  // Items
  items: ProformaItem[];
  // Declaration
  declarationText: string;
  paymentType: string;
}

// Exact reference dataset from 91318522_org_invoice.pdf
export const REFERENCE_PROFORMA_DATA: ProformaData = {
  invoiceNumber: '8522',
  pageInfo: 'PAGE : 1 / 1',
  shipperName: 'ASHWIN KUMARAN',
  shipperAddress: '129H6,GANAPATHI NAGAR\nTHIRUVANNAMALAI BYPASS',
  shipperCity: 'KRISHNAGIRI',
  shipperPincode: '635001',
  shipperState: 'TAMIL NADU',
  shipperCountry: 'INDIA',
  shipperPhone: '+918 (05) 63-14-297',
  shipperAadhar: '8350 0536 3770',

  consigneeName: 'SANTHOSH',
  consigneeAddress: '2390 W FRYE RD, CHANDLER, AZ 85224',
  consigneeCity: 'CHANDLER',
  consigneeState: 'ARIZONA',
  consigneeZip: '85224',
  consigneeCountry: 'USA',
  consigneePhone: '12055551234',

  invoiceDate: '18-09-2026',
  airwayBill: '91318522',
  countryOfOrigin: 'INDIA',
  finalDestination: 'USA',
  sampleNotice: 'FREE SAMPLE FOR ORDER APPROVAL PURPOSE ONLY NOT\nFOR SALE',
  noOfBoxes: '1 BOX',
  totalWeightKg: '20',
  boxDimensions: '10x10x10 CM',

  items: [
    {
      id: '1',
      description: 'GIFT FOR PERSONAL USE -READING BOOKS',
      hsnCode: '4820104000',
      qty: 1,
      unitValue: 500.00,
    },
    {
      id: '2',
      description: 'GIFT FOR PERSONAL USES-BOOK',
      hsnCode: '49019900',
      qty: 1,
      unitValue: 20.00,
    },
  ],

  declarationText: 'WE HERE BY CONFIRM THAT THE PARCEL DOES NOT INVOLVE ANY COMMERCIAL TRANSACTION. THE VALUE IS DECLARED FOR CUSTOMS PURPOSE ONLY.',
  paymentType: 'PREPAID BY',
};

// Convert number to Indian currency uppercase words
export function numberToWordsINR(amount: number): string {
  const ones = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
    'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

  function convertBelowThousand(val: number): string {
    const res: string[] = [];
    if (val >= 100) {
      res.push(ones[Math.floor(val / 100)] + ' HUNDRED');
      val %= 100;
    }
    if (val >= 20) {
      res.push(tens[Math.floor(val / 10)]);
      val %= 10;
    }
    if (val > 0) {
      res.push(ones[val]);
    }
    return res.join(' ');
  }

  const intPart = Math.floor(Math.abs(amount));
  if (intPart === 0) return 'ZERO';

  let n = intPart;
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const remainder = n;

  const parts: string[] = [];
  if (crore > 0) parts.push(convertBelowThousand(crore) + ' CRORE');
  if (lakh > 0) parts.push(convertBelowThousand(lakh) + ' LAKH');
  if (thousand > 0) parts.push(convertBelowThousand(thousand) + ' THOUSAND');
  if (remainder > 0) parts.push(convertBelowThousand(remainder));

  return parts.join(' ').trim();
}

interface ProformaInvoiceViewProps {
  initialData?: ProformaData;
  shipmentId?: number | string;
  bookingNumber?: string;
  backUrl?: string;
  allowEdit?: boolean;
}

export default function ProformaInvoiceView({
  initialData = REFERENCE_PROFORMA_DATA,
  shipmentId,
  bookingNumber,
  backUrl = '/dashboard',
  allowEdit = true,
}: ProformaInvoiceViewProps) {
  const [data, setData] = useState<ProformaData>(initialData);
  const [isEditing, setIsEditing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const totalINR = useMemo(() => {
    return data.items.reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.unitValue || 0)), 0);
  }, [data.items]);

  const totalWords = useMemo(() => {
    return numberToWordsINR(totalINR);
  }, [totalINR]);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    try {
      const targetId = shipmentId || bookingNumber || 'reference';
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const baseUrl = getApiBaseUrl();

      let url = `${baseUrl}/api/shipments/${targetId}/proforma-invoice`;
      if (bookingNumber) {
        url += `?booking_number=${encodeURIComponent(bookingNumber)}`;
      }

      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        window.print();
        return;
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `Performa_Invoice_${data.airwayBill || data.invoiceNumber || '91318522'}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(downloadUrl);
      document.body.removeChild(a);
    } catch {
      window.print();
    } finally {
      setIsDownloading(false);
    }
  };

  const handleResetToReference = () => {
    setData(REFERENCE_PROFORMA_DATA);
  };

  const handleAddItem = () => {
    setData(prev => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: String(Date.now()),
          description: 'GIFT FOR PERSONAL USE',
          hsnCode: '4820104000',
          qty: 1,
          unitValue: 100.00,
        }
      ]
    }));
  };

  const handleRemoveItem = (id: string) => {
    setData(prev => ({
      ...prev,
      items: prev.items.filter(item => item.id !== id)
    }));
  };

  const handleItemChange = (id: string, field: keyof ProformaItem, value: any) => {
    setData(prev => ({
      ...prev,
      items: prev.items.map(item => {
        if (item.id === id) {
          return { ...item, [field]: value };
        }
        return item;
      })
    }));
  };

  // Fixed visual rows to give authentic full sheet height
  const emptyRowsCount = Math.max(0, 10 - data.items.length);

  // Common border styles for pure solid rendering
  const solidBlackBorder = { border: '1.5px solid #000000' };
  const cellStyle: React.CSSProperties = {
    border: '1.5px solid #000000',
    padding: '4px 6px',
    verticalAlign: 'top',
  };

  return (
    <div className="min-h-screen bg-[#EEF2EE] py-6 sm:py-10 px-2 sm:px-4 print:bg-white print:p-0 print:m-0 text-black font-sans antialiased">
      
      {/* ── ACTION TOOLBAR (SCREEN ONLY) ────────────────────────────────────────── */}
      <div className="max-w-[800px] mx-auto mb-5 print:hidden">
        <div className="bg-white border border-slate-300 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link
              href={backUrl}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-emerald-700 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-xl transition-all"
            >
              <ArrowLeft size={14} /> Back
            </Link>
            <div className="hidden sm:block h-5 w-[1px] bg-slate-200" />
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
              <ShieldCheck size={16} className="text-emerald-600" />
              <span>Customs Performa Invoice</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allowEdit && (
              <button
                onClick={() => setIsEditing(!isEditing)}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
                  isEditing
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                }`}
              >
                {isEditing ? (
                  <>
                    <Check size={14} /> Done Editing
                  </>
                ) : (
                  <>
                    <Edit3 size={14} /> Edit Invoice
                  </>
                )}
              </button>
            )}

            <button
              onClick={handleResetToReference}
              title="Reset to 91318522 Reference Data"
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl transition-all cursor-pointer"
            >
              <RotateCcw size={13} /> Sample 91318522
            </button>

            <button
              onClick={handleCopyLink}
              title="Copy link to invoice"
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl transition-all cursor-pointer"
            >
              {copied ? <CheckCircle2 size={13} className="text-emerald-600" /> : <Share2 size={13} />}
              {copied ? 'Copied' : 'Share'}
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-black hover:bg-slate-800 px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Printer size={14} /> Print A4
            </button>

            <button
              onClick={handleDownloadPdf}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              <Download size={14} /> {isDownloading ? 'Generating...' : 'Download PDF'}
            </button>
          </div>
        </div>

        {isEditing && (
          <div className="mt-2.5 bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 flex items-start gap-2">
            <Info size={16} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Interactive Edit Mode Active</p>
              <p className="text-[11px] text-amber-900 mt-0.5">
                You can modify Shipper, Consignee, KYC ID, Airwaybill, Box Weight, and Line Items. Totals and amount in words recalculate in real-time.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── MASTER PRINTABLE INVOICE SHEET (ROCK SOLID TABLE LAYOUT) ─────────────── */}
      <div 
        id="proforma-invoice-print-area"
        className="max-w-[800px] mx-auto bg-white p-6 sm:p-8 rounded-xl shadow-md border border-slate-300 print:border-none print:shadow-none print:p-0 print:max-w-full print:w-full print:rounded-none"
        style={{
          boxSizing: 'border-box',
          fontFamily: 'Arial, Helvetica, sans-serif',
          color: '#000000',
        }}
      >
        <table 
          style={{ 
            width: '100%', 
            borderCollapse: 'collapse', 
            border: '2px solid #000000',
            fontSize: '11px',
            color: '#000000',
            backgroundColor: '#ffffff',
          }}
        >
          <tbody>
            {/* 1. HEADER ROW */}
            <tr>
              <td 
                colSpan={4} 
                style={{ 
                  ...cellStyle, 
                  textAlign: 'center', 
                  padding: '8px 4px',
                  borderBottom: '1.5px solid #000000',
                  borderRight: '1.5px solid #000000',
                  width: '75%',
                }}
              >
                <div style={{ fontSize: '18px', fontWeight: 900, letterSpacing: '1px', textTransform: 'uppercase' }}>
                  PERFORMA INVOICE
                </div>
              </td>
              <td 
                style={{ 
                  ...cellStyle, 
                  textAlign: 'right', 
                  padding: '8px 8px',
                  borderBottom: '1.5px solid #000000',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  lineHeight: '1.3',
                  width: '25%',
                }}
              >
                <div>{data.pageInfo}</div>
                <div style={{ marginTop: '3px' }}>
                  INVOICE NO : {isEditing ? (
                    <input
                      type="text"
                      value={data.invoiceNumber}
                      onChange={e => setData({ ...data, invoiceNumber: e.target.value })}
                      style={{ border: '1px solid #666', padding: '1px 3px', fontSize: '11px', width: '70px', textAlign: 'right' }}
                    />
                  ) : (
                    data.invoiceNumber
                  )}
                </div>
              </td>
            </tr>

            {/* 2. SHIPPER & CONSIGNEE (2 COLUMNS) */}
            <tr>
              {/* Shipper */}
              <td 
                colSpan={3} 
                style={{ 
                  ...cellStyle, 
                  width: '50%', 
                  borderRight: '1.5px solid #000000',
                  lineHeight: '1.4',
                }}
              >
                <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>SHIPPER:</div>
                {isEditing ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <input
                      type="text"
                      value={data.shipperName}
                      onChange={e => setData({ ...data, shipperName: e.target.value.toUpperCase() })}
                      placeholder="SHIPPER NAME"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '11px', fontWeight: 'bold' }}
                    />
                    <textarea
                      value={data.shipperAddress}
                      onChange={e => setData({ ...data, shipperAddress: e.target.value.toUpperCase() })}
                      placeholder="ADDRESS"
                      rows={2}
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                    <div style={{ display: 'flex', gap: '3px' }}>
                      <input
                        type="text"
                        value={data.shipperCity}
                        onChange={e => setData({ ...data, shipperCity: e.target.value.toUpperCase() })}
                        placeholder="CITY"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', flex: 1 }}
                      />
                      <input
                        type="text"
                        value={data.shipperPincode}
                        onChange={e => setData({ ...data, shipperPincode: e.target.value })}
                        placeholder="PINCODE"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', width: '60px' }}
                      />
                    </div>
                    <input
                      type="text"
                      value={data.shipperState}
                      onChange={e => setData({ ...data, shipperState: e.target.value.toUpperCase() })}
                      placeholder="STATE"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                    <input
                      type="text"
                      value={data.shipperPhone}
                      onChange={e => setData({ ...data, shipperPhone: e.target.value })}
                      placeholder="PHONE"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                    <input
                      type="text"
                      value={data.shipperAadhar}
                      onChange={e => setData({ ...data, shipperAadhar: e.target.value })}
                      placeholder="KYC ID / AADHAR"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>{data.shipperName}</div>
                    <div style={{ whiteSpace: 'pre-line', textTransform: 'uppercase' }}>{data.shipperAddress}</div>
                    <div style={{ textTransform: 'uppercase' }}>{data.shipperCity} ({data.shipperPincode}) {data.shipperState}</div>
                    <div style={{ textTransform: 'uppercase', fontWeight: 600 }}>{data.shipperCountry}</div>
                    <div style={{ textTransform: 'uppercase' }}>PH : {data.shipperPhone}</div>
                    <div style={{ textTransform: 'uppercase', fontWeight: 'bold' }}>KYC ID : {data.shipperAadhar}</div>
                  </>
                )}
              </td>

              {/* Consignee */}
              <td 
                colSpan={2} 
                style={{ 
                  ...cellStyle, 
                  width: '50%',
                  lineHeight: '1.4',
                }}
              >
                <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>CONSIGNEE:</div>
                {isEditing ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <input
                      type="text"
                      value={data.consigneeName}
                      onChange={e => setData({ ...data, consigneeName: e.target.value.toUpperCase() })}
                      placeholder="CONSIGNEE NAME"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '11px', fontWeight: 'bold' }}
                    />
                    <textarea
                      value={data.consigneeAddress}
                      onChange={e => setData({ ...data, consigneeAddress: e.target.value.toUpperCase() })}
                      placeholder="ADDRESS"
                      rows={2}
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                    <div style={{ display: 'flex', gap: '3px' }}>
                      <input
                        type="text"
                        value={data.consigneeCity}
                        onChange={e => setData({ ...data, consigneeCity: e.target.value.toUpperCase() })}
                        placeholder="CITY"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', flex: 1 }}
                      />
                      <input
                        type="text"
                        value={data.consigneeState}
                        onChange={e => setData({ ...data, consigneeState: e.target.value.toUpperCase() })}
                        placeholder="STATE"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', flex: 1 }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '3px' }}>
                      <input
                        type="text"
                        value={data.consigneeZip}
                        onChange={e => setData({ ...data, consigneeZip: e.target.value })}
                        placeholder="ZIP CODE"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', width: '70px' }}
                      />
                      <input
                        type="text"
                        value={data.consigneeCountry}
                        onChange={e => setData({ ...data, consigneeCountry: e.target.value.toUpperCase() })}
                        placeholder="COUNTRY"
                        style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', flex: 1 }}
                      />
                    </div>
                    <input
                      type="text"
                      value={data.consigneePhone}
                      onChange={e => setData({ ...data, consigneePhone: e.target.value })}
                      placeholder="PHONE"
                      style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px' }}
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>{data.consigneeName}</div>
                    <div style={{ whiteSpace: 'pre-line', textTransform: 'uppercase' }}>{data.consigneeAddress}</div>
                    <div style={{ textTransform: 'uppercase' }}>{data.consigneeCity}</div>
                    <div style={{ textTransform: 'uppercase' }}>{data.consigneeState} - {data.consigneeZip}</div>
                    <div style={{ textTransform: 'uppercase', fontWeight: 600 }}>{data.consigneeCountry}</div>
                    <div style={{ textTransform: 'uppercase' }}>PH : {data.consigneePhone}</div>
                  </>
                )}
              </td>
            </tr>

            {/* 3. METADATA & NOTICE ROW */}
            <tr>
              {/* Left Meta */}
              <td 
                colSpan={3} 
                style={{ 
                  ...cellStyle, 
                  borderRight: '1.5px solid #000000',
                  lineHeight: '1.5',
                  fontWeight: 'bold',
                  textTransform: 'uppercase',
                }}
              >
                <div>
                  DATE OF INVOICE : {isEditing ? (
                    <input
                      type="text"
                      value={data.invoiceDate}
                      onChange={e => setData({ ...data, invoiceDate: e.target.value })}
                      style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '10px', width: '90px' }}
                    />
                  ) : (
                    data.invoiceDate
                  )}
                </div>
                <div style={{ fontSize: '12px', fontWeight: 900 }}>
                  AIRWAYBILL : {isEditing ? (
                    <input
                      type="text"
                      value={data.airwayBill}
                      onChange={e => setData({ ...data, airwayBill: e.target.value })}
                      style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '11px', width: '100px' }}
                    />
                  ) : (
                    <span>{data.airwayBill}</span>
                  )}
                </div>
                <div>COUNTRY OF ORIGIN : {data.countryOfOrigin}</div>
                <div>
                  FINAL DESTINATION : {isEditing ? (
                    <input
                      type="text"
                      value={data.finalDestination}
                      onChange={e => setData({ ...data, finalDestination: e.target.value.toUpperCase() })}
                      style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '10px', width: '80px' }}
                    />
                  ) : (
                    data.finalDestination
                  )}
                </div>
              </td>

              {/* Right Notice & Total Weight */}
              <td 
                colSpan={2} 
                style={{ 
                  ...cellStyle, 
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: '80px',
                }}
              >
                <div style={{ fontWeight: 900, fontSize: '10.5px', textTransform: 'uppercase', lineHeight: '1.25' }}>
                  FREE SAMPLE FOR ORDER APPROVAL PURPOSE ONLY NOT<br />FOR SALE
                </div>
                <div style={{ textAlign: 'left', marginTop: '8px', fontWeight: 'bold', textTransform: 'uppercase', lineHeight: '1.4' }}>
                  <div>
                    NO OF BOX : {isEditing ? (
                      <input
                        type="text"
                        value={data.noOfBoxes}
                        onChange={e => setData({ ...data, noOfBoxes: e.target.value.toUpperCase() })}
                        style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '10px', width: '70px' }}
                      />
                    ) : (
                      data.noOfBoxes
                    )}
                  </div>
                  <div>
                    TOTAL WEIGHT : {isEditing ? (
                      <input
                        type="text"
                        value={String(data.totalWeightKg)}
                        onChange={e => setData({ ...data, totalWeightKg: e.target.value })}
                        style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '10px', width: '50px' }}
                      />
                    ) : (
                      data.totalWeightKg
                    )} KG
                  </div>
                </div>
              </td>
            </tr>

            {/* 4. GOODS TABLE HEADER */}
            <tr style={{ backgroundColor: '#ffffff', fontWeight: 900, textAlign: 'center', textTransform: 'uppercase' }}>
              <td style={{ ...cellStyle, width: '44%', textAlign: 'center', padding: '6px 4px' }}>
                DESCRIPTION OF GOODS
              </td>
              <td style={{ ...cellStyle, width: '16%', textAlign: 'center', padding: '4px 2px', fontSize: '10px', lineHeight: '1.2' }}>
                HSN<br />CODE/HTS<br />CODE
              </td>
              <td style={{ ...cellStyle, width: '12%', textAlign: 'center', padding: '4px 2px', fontSize: '10px', lineHeight: '1.2' }}>
                QTY<br />(PCS/PKT)
              </td>
              <td style={{ ...cellStyle, width: '14%', textAlign: 'center', padding: '4px 2px', fontSize: '10px', lineHeight: '1.2' }}>
                UNIT VALUE<br />INR
              </td>
              <td style={{ ...cellStyle, width: '14%', textAlign: 'center', padding: '4px 2px', fontSize: '10px', lineHeight: '1.2' }}>
                TOTAL<br />INR
              </td>
            </tr>

            {/* BOX SUBHEADER ROW */}
            <tr>
              <td 
                colSpan={5} 
                style={{ 
                  ...cellStyle, 
                  fontWeight: 900, 
                  textTransform: 'uppercase', 
                  padding: '4px 6px',
                  backgroundColor: '#fafafa',
                  fontSize: '11px',
                }}
              >
                BOX NO : 1 [ A.Wt. {Number(data.totalWeightKg || 20).toFixed(3)} KG ] [ {isEditing ? (
                  <input
                    type="text"
                    value={data.boxDimensions}
                    onChange={e => setData({ ...data, boxDimensions: e.target.value.toUpperCase() })}
                    style={{ border: '1px solid #888', padding: '1px 3px', fontSize: '10px', width: '100px' }}
                  />
                ) : (
                  data.boxDimensions
                )} ]
              </td>
            </tr>

            {/* ITEM ROWS */}
            {data.items.map((item, index) => {
              const itemTotal = Number(item.qty || 0) * Number(item.unitValue || 0);
              return (
                <tr key={item.id || index} style={{ minHeight: '26px' }}>
                  <td style={{ ...cellStyle, textTransform: 'uppercase', padding: '4px 6px' }}>
                    {isEditing ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                          type="text"
                          value={item.description}
                          onChange={e => handleItemChange(item.id, 'description', e.target.value.toUpperCase())}
                          style={{ border: '1px solid #888', padding: '2px 4px', fontSize: '10px', flex: 1 }}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          style={{ color: '#dc2626', cursor: 'pointer' }}
                          title="Remove item"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ) : (
                      item.description
                    )}
                  </td>
                  <td style={{ ...cellStyle, textAlign: 'center', fontFamily: 'monospace', padding: '4px 4px' }}>
                    {isEditing ? (
                      <input
                        type="text"
                        value={item.hsnCode}
                        onChange={e => handleItemChange(item.id, 'hsnCode', e.target.value)}
                        style={{ border: '1px solid #888', padding: '2px 2px', fontSize: '10px', width: '100%', textAlign: 'center' }}
                      />
                    ) : (
                      item.hsnCode
                    )}
                  </td>
                  <td style={{ ...cellStyle, textAlign: 'center', padding: '4px 4px' }}>
                    {isEditing ? (
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={e => handleItemChange(item.id, 'qty', parseInt(e.target.value) || 1)}
                        style={{ border: '1px solid #888', padding: '2px 2px', fontSize: '10px', width: '100%', textAlign: 'center' }}
                      />
                    ) : (
                      item.qty
                    )}
                  </td>
                  <td style={{ ...cellStyle, textAlign: 'right', fontFamily: 'monospace', padding: '4px 6px' }}>
                    {isEditing ? (
                      <input
                        type="number"
                        step="0.01"
                        value={item.unitValue}
                        onChange={e => handleItemChange(item.id, 'unitValue', parseFloat(e.target.value) || 0)}
                        style={{ border: '1px solid #888', padding: '2px 2px', fontSize: '10px', width: '100%', textAlign: 'right' }}
                      />
                    ) : (
                      Number(item.unitValue || 0).toFixed(2)
                    )}
                  </td>
                  <td style={{ ...cellStyle, textAlign: 'right', fontFamily: 'monospace', padding: '4px 6px', fontWeight: 600 }}>
                    {itemTotal.toFixed(2)}
                  </td>
                </tr>
              );
            })}

            {/* In-Editor Add Button */}
            {isEditing && (
              <tr>
                <td colSpan={5} style={{ ...cellStyle, backgroundColor: '#fef3c7', textAlign: 'right', padding: '4px 8px' }}>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      color: '#065f46',
                      backgroundColor: '#d1fae5',
                      padding: '3px 8px',
                      borderRadius: '0px',
                      cursor: 'pointer',
                      border: '1px solid #a7f3d0',
                    }}
                  >
                    <Plus size={12} /> Add Goods Line Item
                  </button>
                </td>
              </tr>
            )}

            {/* EMPTY FILLER ROWS FOR AUTHENTIC FULL A4 SHEET PROPORTIONS */}
            {Array.from({ length: emptyRowsCount }).map((_, idx) => (
              <tr key={`empty-${idx}`} style={{ height: '24px' }}>
                <td style={{ ...cellStyle, borderTop: 'none', borderBottom: 'none' }}>&nbsp;</td>
                <td style={{ ...cellStyle, borderTop: 'none', borderBottom: 'none' }}>&nbsp;</td>
                <td style={{ ...cellStyle, borderTop: 'none', borderBottom: 'none' }}>&nbsp;</td>
                <td style={{ ...cellStyle, borderTop: 'none', borderBottom: 'none' }}>&nbsp;</td>
                <td style={{ ...cellStyle, borderTop: 'none', borderBottom: 'none' }}>&nbsp;</td>
              </tr>
            ))}

            {/* 5. TOTAL ROW */}
            <tr style={{ fontWeight: 900, textTransform: 'uppercase' }}>
              <td 
                colSpan={3} 
                style={{ 
                  ...cellStyle, 
                  borderTop: '1.5px solid #000000',
                  padding: '6px 6px',
                  fontSize: '10.5px',
                  letterSpacing: '0.2px',
                }}
              >
                INR {totalWords} ONLY
              </td>
              <td 
                style={{ 
                  ...cellStyle, 
                  borderTop: '1.5px solid #000000',
                  textAlign: 'right',
                  padding: '6px 6px',
                  fontSize: '11px',
                  fontWeight: 900,
                }}
              >
                TOTAL(INR)
              </td>
              <td 
                style={{ 
                  ...cellStyle, 
                  borderTop: '1.5px solid #000000',
                  textAlign: 'right',
                  fontFamily: 'monospace',
                  padding: '6px 6px',
                  fontSize: '12px',
                  fontWeight: 900,
                }}
              >
                {totalINR.toFixed(2)}
              </td>
            </tr>

            {/* 6. DECLARATION & SIGNATURE BLOCK */}
            <tr>
              {/* Left Declaration */}
              <td 
                colSpan={3} 
                style={{ 
                  ...cellStyle, 
                  fontWeight: 'bold',
                  fontSize: '9.5px',
                  lineHeight: '1.35',
                  padding: '8px 6px',
                  verticalAlign: 'middle',
                  textTransform: 'uppercase',
                }}
              >
                {data.declarationText}
              </td>

              {/* Right Signature & Prepaid */}
              <td 
                colSpan={2} 
                style={{ 
                  ...cellStyle, 
                  padding: '8px 8px',
                  height: '80px',
                  verticalAlign: 'top',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', minHeight: '75px' }}>
                  <div style={{ fontWeight: 900, textTransform: 'uppercase', fontSize: '10.5px' }}>
                    For , {data.shipperName}
                  </div>
                  <div style={{ textAlign: 'right', fontWeight: 900, textTransform: 'uppercase', fontSize: '10px', letterSpacing: '0.5px' }}>
                    {data.paymentType}
                  </div>
                </div>
              </td>
            </tr>

          </tbody>
        </table>

        {/* 7. COMPUTER GENERATED FOOTER */}
        <div style={{ textAlign: 'center', fontSize: '9.5px', textTransform: 'uppercase', marginTop: '6px', color: '#000000' }}>
          THIS IS A COMPUTER GENERATED INVOICE
        </div>

      </div>

      {/* ── PRINT MEDIA CSS RULES ──────────────────────────────────────────────── */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          body {
            background: #ffffff !important;
            color: #000000 !important;
            font-family: Arial, Helvetica, sans-serif !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #proforma-invoice-print-area {
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 auto !important;
            max-width: 100% !important;
            width: 100% !important;
          }
          nav, header, footer, .print\\:hidden, #nprogress {
            display: none !important;
          }
          table {
            border-collapse: collapse !important;
          }
          table, th, td {
            border-color: #000000 !important;
          }
        }
      `}</style>

    </div>
  );
}
