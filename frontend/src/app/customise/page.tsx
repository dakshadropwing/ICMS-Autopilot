'use client';

import React, { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, Check } from 'lucide-react';

const PACKAGING_OPTIONS = [
  { label: 'No packaging', extra: 0 },
  { label: 'Standard box', extra: 150 },
  { label: 'Premium box', extra: 350 },
];

const INSURANCE_OPTIONS = [
  { label: 'Not required', extra: 0 },
  { label: 'Add insurance', extra: 199 },
];

const DELIVERY_WINDOW_OPTIONS = [
  { label: 'Standard', extra: 0 },
  { label: 'By 12:00', extra: 1000 },
  { label: 'By 9:00', extra: 3000 },
];

const COURIER_OPTIONS = [
  { badge: 'BEST SAVE', badgeColor: '#125A33', name: 'UPS Worldwide', provider: 'UPS', days: '5-7 days', multiplier: 0.85 },
  { badge: '4-STARS', badgeColor: '#f59e0b', name: 'DHL Express', provider: 'DHL', days: '2-3 days', multiplier: 1.15, recommended: true },
  { badge: '4.5 DAYS', badgeColor: '#6366f1', name: 'FedEx International', provider: 'FEDEX', days: '3-5 days', multiplier: 1.1 },
  { badge: 'PREMIUM', badgeColor: '#6b7280', name: 'On-Board Courier', provider: 'OBC', days: '1-2 days', contact: true },
];

function CustomiseContent() {
  const params = useSearchParams();
  const router = useRouter();

  const planParam = params.get('plan') ?? 'Standard';
  const countryParam = params.get('country') ?? 'United States';
  const weightParam = parseFloat(params.get('weight') ?? '2.5');
  const totalParam = parseFloat(params.get('total') ?? '4260');
  const courierParam = params.get('courier') ?? 'DHL Express';
  const daysParam = params.get('days') ?? '3-5 Business Days';

  const [weight, setWeight] = useState(weightParam);
  const [packaging, setPackaging] = useState(0);
  const [insurance, setInsurance] = useState(0);
  const [deliveryWindow, setDeliveryWindow] = useState(0);
  const [pincode, setPincode] = useState('');
  const [selectedCourier, setSelectedCourier] = useState(1); // DHL by default

  const baseTotal = totalParam;
  const packagingExtra = PACKAGING_OPTIONS[packaging].extra;
  const insuranceExtra = INSURANCE_OPTIONS[insurance].extra;
  const windowExtra = DELIVERY_WINDOW_OPTIONS[deliveryWindow].extra;
  const adjustedTotal = baseTotal * (weight / weightParam) + packagingExtra + insuranceExtra + windowExtra;

  const chargeableWeight = (weight * 0.95).toFixed(1);

  const selectedC = COURIER_OPTIONS[selectedCourier];
  const courierTotal = adjustedTotal * (selectedC.multiplier ?? 1);

  return (
    <div className="min-h-screen bg-white pb-20">

      {/* Page header */}
      <div className="max-w-5xl mx-auto px-4 pt-8 pb-4">
        <h1 className="text-2xl font-black text-gray-900 mb-1">Customise your shipment</h1>
        <p className="text-sm text-gray-500">Fine-tune the details — your rate updates as you go.</p>
      </div>

      <div className="max-w-5xl mx-auto px-4">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">

          {/* LEFT: Options */}
          <div className="lg:col-span-3 space-y-8">

            {/* Weight */}
            <div>
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-bold text-gray-900">Weight</h3>
                <span className="text-sm font-bold text-gray-600">{weight} kg</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="30"
                step="0.5"
                value={weight}
                onChange={e => setWeight(parseFloat(e.target.value))}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#125A33]"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>0.5 kg</span>
                <span>30 kg</span>
              </div>
              <div className="mt-2 text-sm text-gray-500">
                Chargeable weight <span className="font-semibold text-gray-700">{chargeableWeight} kg</span>
              </div>
            </div>

            {/* Packaging */}
            <div>
              <h3 className="font-bold text-gray-900 mb-3">Packaging</h3>
              <div className="flex gap-3 flex-wrap">
                {PACKAGING_OPTIONS.map((opt, i) => (
                  <button
                    key={opt.label}
                    onClick={() => setPackaging(i)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${packaging === i
                      ? 'border-[#125A33] bg-green-50 text-[#125A33]'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                  >
                    {opt.label}{opt.extra > 0 && <span className="text-xs ml-1 opacity-70">+₹{opt.extra}</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Insurance */}
            <div>
              <h3 className="font-bold text-gray-900 mb-3">Insurance</h3>
              <div className="flex gap-3 flex-wrap">
                {INSURANCE_OPTIONS.map((opt, i) => (
                  <button
                    key={opt.label}
                    onClick={() => setInsurance(i)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${insurance === i
                      ? 'border-[#125A33] bg-green-50 text-[#125A33]'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                  >
                    {opt.label}{opt.extra > 0 && <span className="text-xs ml-1 opacity-70">+₹{opt.extra}</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* DHL Delivery window */}
            <div>
              <h3 className="font-bold text-gray-900 mb-3">DHL delivery window</h3>
              <div className="flex gap-3 flex-wrap">
                {DELIVERY_WINDOW_OPTIONS.map((opt, i) => (
                  <button
                    key={opt.label}
                    onClick={() => setDeliveryWindow(i)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${deliveryWindow === i
                      ? 'border-[#125A33] bg-green-50 text-[#125A33]'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                  >
                    {opt.label}{opt.extra > 0 && <span className="text-xs ml-1 opacity-70">+₹{(opt.extra/1000).toFixed(0)}k</span>}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2">
                Pick-up cut-off times for delivery by DHL are indicative only.
              </p>
            </div>

            {/* Pickup pincode */}
            <div>
              <h3 className="font-bold text-gray-900 mb-3">Your pickup pincode</h3>
              <input
                type="text"
                value={pincode}
                onChange={e => setPincode(e.target.value)}
                placeholder="Enter pickup pincode"
                className="w-full max-w-xs border border-gray-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-gray-50"
              />
              {pincode.length === 6 && (
                <p className="text-xs text-[#125A33] mt-1 flex items-center gap-1">
                  <Check size={12} /> Chennai, Tamil Nadu
                </p>
              )}
            </div>
          </div>

          {/* RIGHT: Courier options panel */}
          <div className="lg:col-span-2">
            <div className="sticky top-24">
              {/* Selected total */}
              <div className="mb-4">
                <p className="text-xs text-gray-400 uppercase font-bold tracking-widest mb-1">Worldwide</p>
                <p className="text-3xl font-black text-gray-900">
                  ₹{Math.round(selectedC.contact ? 0 : courierTotal).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  {selectedC.contact && <span className="text-base font-normal text-gray-500">Contact for price</span>}
                </p>
                <p className="text-xs text-gray-500 mt-1">{selectedC.name} · {selectedC.days}</p>
              </div>

              <p className="text-sm font-bold text-gray-700 mb-3">
                All options — {countryParam} {weight}kg
              </p>

              {/* Courier cards */}
              <div className="space-y-2">
                {COURIER_OPTIONS.map((c, i) => (
                  <button
                    key={c.name}
                    onClick={() => !c.contact && setSelectedCourier(i)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-all ${selectedCourier === i
                      ? 'border-[#125A33] bg-green-50'
                      : 'border-gray-200 hover:border-gray-300 bg-white'}`}
                  >
                    {/* Badge */}
                    <span
                      className="text-[10px] font-black px-2 py-1 rounded text-white shrink-0"
                      style={{ backgroundColor: c.badgeColor }}
                    >
                      {c.badge}
                    </span>

                    {/* Name */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-gray-900 truncate">{c.name}</p>
                      <p className="text-xs text-gray-500">{c.provider} · {c.days}</p>
                    </div>

                    {/* Price */}
                    <div className="text-right shrink-0">
                      {c.contact
                        ? <span className="text-sm text-gray-500 font-medium">Contact</span>
                        : <span className="text-sm font-bold text-gray-900">
                            ₹{Math.round(adjustedTotal * (c.multiplier ?? 1)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </span>
                      }
                    </div>
                  </button>
                ))}
              </div>

              {/* Next button */}
              <div className="mt-6">
                <button
                  onClick={() => {
                    const c = COURIER_OPTIONS[selectedCourier];
                    const total = Math.round(adjustedTotal * (c.multiplier ?? 1));
                    router.push(`/book?plan=${planParam}&courier=${encodeURIComponent(c.name)}&service=${encodeURIComponent(c.name)}&country=${encodeURIComponent(countryParam)}&weight=${weight}&total=${total}&days=${encodeURIComponent(c.days)}`);
                  }}
                  className="w-full bg-[#125A33] hover:bg-[#0F4728] text-white py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-md"
                >
                  Next →
                </button>
                <p className="text-center text-xs text-gray-400 mt-2">
                  Step 1 of 2 — Customisation complete. Next: sender details.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* WhatsApp chat button */}
      <a
        href="https://wa.me/919600879666"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full shadow-lg flex items-center justify-center transition-all hover:scale-110"
      >
        <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
          <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.68c-.35-.17-2.06-1.02-2.38-1.13-.32-.12-.55-.17-.78.17-.23.35-.9 1.13-1.1 1.37-.2.23-.4.26-.75.09a9.47 9.47 0 01-2.8-1.73 10.5 10.5 0 01-1.93-2.41c-.2-.35-.02-.53.15-.7.15-.15.35-.4.52-.6.17-.2.23-.35.35-.58.12-.23.06-.44-.03-.61-.09-.17-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59h-.66c-.23 0-.6.09-.91.44-.32.35-1.21 1.19-1.21 2.9s1.24 3.36 1.41 3.59c.17.23 2.44 3.73 5.92 5.23.83.36 1.47.57 1.98.73.83.26 1.59.22 2.19.13.67-.1 2.06-.84 2.35-1.66.29-.81.29-1.51.2-1.66-.09-.14-.32-.23-.67-.4z"/>
        </svg>
      </a>
    </div>
  );
}

export default function CustomisePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-gray-400" /></div>}>
      <CustomiseContent />
    </Suspense>
  );
}
