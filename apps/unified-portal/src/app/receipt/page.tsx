'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Printer, Download, Package, MapPin, Calendar, Hash, CheckCircle, RefreshCw, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';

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
  length: number | null;
  width: number | null;
  height: number | null;
  courier_name: string | null;
  service_name: string | null;
  awb_number: string | null;
  total_price: number | null;
  base_price: number | null;
  fuel_surcharge: number | null;
  gst: number | null;
  currency: string;
  status: string;
  created_at: string;
  description: string | null;
  item_type: string | null;
  declared_value: number | null;
}

function ReceiptContent() {
  const params = useSearchParams();
  const bookingNumber = params.get('booking') ?? params.get('id') ?? '';

  const [shipment, setShipment] = useState<ShipmentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!bookingNumber) { setError('No booking number provided'); setLoading(false); return; }
    apiFetch<ShipmentData>(`/api/tracking/${bookingNumber}`)
      .then(setShipment)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [bookingNumber]);

  const handlePrint = () => window.print();

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <RefreshCw size={28} className="text-[#2C6E35] animate-spin" />
    </div>
  );

  if (error || !shipment) return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center p-8">
      <AlertCircle size={40} className="text-red-400 mb-4" />
      <h2 className="text-xl font-bold text-gray-800 mb-2">Receipt Not Found</h2>
      <p className="text-gray-500 text-sm mb-6">{error || 'Shipment not found'}</p>
      <Link href="/dashboard" className="bg-[#2C6E35] text-white px-6 py-2.5 rounded-lg font-semibold text-sm hover:bg-[#1A4A22] transition-colors">
        Back to Dashboard
      </Link>
    </div>
  );

  const fmt = (n: number | null | undefined) => n != null
    ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—';

  const base = shipment.base_price ?? (shipment.total_price != null ? shipment.total_price / 1.18 / 1.18 : null);
  const fuel = shipment.fuel_surcharge ?? (base != null ? base * 0.18 : null);
  const subtotal = base != null && fuel != null ? base + fuel : null;
  const gst = shipment.gst ?? (subtotal != null ? subtotal * 0.18 : null);
  const total = shipment.total_price;

  const bookedDate = new Date(shipment.created_at);

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 print:bg-white print:p-0">
      {/* Print controls (hidden on print) */}
      <div className="max-w-2xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-700">← Back to Dashboard</Link>
        <div className="flex items-center space-x-3">
          <button onClick={handlePrint}
            className="flex items-center space-x-2 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Printer size={15} />
            <span>Print</span>
          </button>
          <button onClick={handlePrint}
            className="flex items-center space-x-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors">
            <Download size={15} />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* Receipt card */}
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-lg overflow-hidden print:shadow-none print:rounded-none print:max-w-full">
        {/* Header */}
        <div className="bg-[#2C6E35] text-white px-8 py-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center space-x-2 mb-1">
                <Package size={20} />
                <span className="font-bold text-lg">UniEx Courier</span>
              </div>
              <div className="text-white/60 text-xs">UniEx International Courier & Freight Services</div>
              <div className="text-white/60 text-xs mt-0.5">GSTIN: 33AADCU0475Q1ZP | uniexam@gmail.com</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-white/60 uppercase tracking-wider mb-1">Tax Invoice</div>
              <div className="font-mono text-sm font-bold">{shipment.booking_number}</div>
              <div className="text-white/60 text-xs mt-1">
                {bookedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
              </div>
            </div>
          </div>
        </div>

        {/* Status banner */}
        <div className={`px-8 py-3 text-sm font-semibold flex items-center space-x-2 ${
          shipment.status === 'delivered' ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700'}`}>
          <CheckCircle size={15} />
          <span>Shipment {shipment.status.replace(/_/g, ' ')}</span>
          {shipment.awb_number && (
            <span className="ml-auto font-mono text-xs">AWB: {shipment.awb_number}</span>
          )}
        </div>

        <div className="px-8 py-6 space-y-6">
          {/* Sender / Receiver */}
          <div className="grid grid-cols-2 gap-6">
            <div>
              <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center space-x-1">
                <MapPin size={12} /><span>Sender</span>
              </div>
              <div className="text-sm font-semibold text-gray-900">{shipment.sender_name}</div>
              {shipment.sender_address && <div className="text-xs text-gray-500 mt-0.5">{shipment.sender_address}</div>}
              <div className="text-xs text-gray-500">
                {[shipment.sender_city, shipment.sender_state, shipment.sender_pincode].filter(Boolean).join(', ')}
              </div>
              <div className="text-xs text-gray-500">{shipment.sender_country}</div>
              {shipment.sender_phone && <div className="text-xs text-gray-400 mt-0.5">{shipment.sender_phone}</div>}
            </div>
            <div>
              <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center space-x-1">
                <MapPin size={12} /><span>Receiver</span>
              </div>
              <div className="text-sm font-semibold text-gray-900">{shipment.receiver_name}</div>
              {shipment.receiver_address && <div className="text-xs text-gray-500 mt-0.5">{shipment.receiver_address}</div>}
              <div className="text-xs text-gray-500">
                {[shipment.receiver_city, shipment.receiver_state, shipment.receiver_pincode].filter(Boolean).join(', ')}
              </div>
              <div className="text-xs text-gray-500">{shipment.receiver_country}</div>
              {shipment.receiver_phone && <div className="text-xs text-gray-400 mt-0.5">{shipment.receiver_phone}</div>}
            </div>
          </div>

          {/* Shipment details */}
          <div className="border-t border-gray-50 pt-5">
            <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center space-x-1">
              <Package size={12} /><span>Shipment Details</span>
            </div>
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <div className="text-xs text-gray-400 mb-0.5">Courier</div>
                <div className="font-medium text-gray-800">{shipment.courier_name ?? '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-400 mb-0.5">Service</div>
                <div className="font-medium text-gray-800">{shipment.service_name ?? '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-400 mb-0.5">Item type</div>
                <div className="font-medium text-gray-800 capitalize">{shipment.item_type ?? 'General'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-400 mb-0.5">Actual weight</div>
                <div className="font-medium text-gray-800">{shipment.actual_weight} kg</div>
              </div>
              <div>
                <div className="text-xs text-gray-400 mb-0.5">Chargeable weight</div>
                <div className="font-medium text-gray-800">{shipment.chargeable_weight ?? shipment.actual_weight} kg</div>
              </div>
              {shipment.declared_value && (
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">Declared value</div>
                  <div className="font-medium text-gray-800">₹{shipment.declared_value.toLocaleString('en-IN')}</div>
                </div>
              )}
              {(shipment.length || shipment.width || shipment.height) && (
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">Dimensions (cm)</div>
                  <div className="font-medium text-gray-800">{shipment.length}×{shipment.width}×{shipment.height}</div>
                </div>
              )}
            </div>
            {shipment.description && (
              <div className="mt-3">
                <div className="text-xs text-gray-400 mb-0.5">Description</div>
                <div className="text-sm text-gray-600">{shipment.description}</div>
              </div>
            )}
          </div>

          {/* Charges breakdown */}
          <div className="border-t border-gray-50 pt-5">
            <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center space-x-1">
              <Hash size={12} /><span>Charges</span>
            </div>
            <div className="space-y-2">
              {base != null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Base freight charge</span>
                  <span className="font-medium text-gray-900">{fmt(base)}</span>
                </div>
              )}
              {fuel != null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Fuel surcharge (18%)</span>
                  <span className="font-medium text-gray-900">{fmt(fuel)}</span>
                </div>
              )}
              {subtotal != null && (
                <div className="flex justify-between text-sm border-t border-gray-50 pt-2 mt-2">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-medium text-gray-900">{fmt(subtotal)}</span>
                </div>
              )}
              {gst != null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">GST @ 18%</span>
                  <span className="font-medium text-gray-900">{fmt(gst)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold border-t border-gray-100 pt-3 mt-2">
                <span className="text-gray-900">Total Amount</span>
                <span className="text-[#2C6E35]">{fmt(total)}</span>
              </div>
            </div>
          </div>

          {/* Booking info */}
          <div className="border-t border-gray-50 pt-5">
            <div className="grid grid-cols-2 gap-3 text-xs text-gray-500">
              <div className="flex items-center space-x-1.5">
                <Calendar size={12} />
                <span>Booked: {bookedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <Hash size={12} />
                <span>Booking: {shipment.booking_number}</span>
              </div>
              {shipment.awb_number && (
                <div className="flex items-center space-x-1.5">
                  <Package size={12} />
                  <span>AWB: {shipment.awb_number}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-8 py-4 text-center text-xs text-gray-400 border-t border-gray-100">
          <p>Thank you for shipping with UniEx International Courier & Freight Services</p>
          <p className="mt-0.5">+91 96008 79666 · uniexam@gmail.com · www.uniex.in</p>
          <p className="mt-1 text-gray-300">This is a computer-generated invoice and does not require a signature.</p>
        </div>
      </div>
    </div>
  );
}

export default function ReceiptPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw size={28} className="text-[#2C6E35] animate-spin" />
      </div>
    }>
      <ReceiptContent />
    </Suspense>
  );
}
