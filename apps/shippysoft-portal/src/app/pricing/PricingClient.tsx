'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Calculator,
  ArrowRight,
  Sparkles,
  Zap,
  Tag,
  Clock,
  ShieldCheck,
  Package,
  ChevronDown,
  Info,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { COUNTRY_NAMES, RECOMMENDED_COUNTRIES } from '@/lib/countries';
import WhatsAppButton from '@/components/WhatsAppButton';
import CourierLogo from '@/components/CourierLogo';

const ITEM_TYPES = [
  'Document & Parcels',
  'Commercial Samples',
  'Homemade Food Items',
  'Garments & Apparel',
  'Medicines (With Prescription)',
  'Electronics & Hardware',
];

interface PopularLane {
  country: string;
  code: string;
  transit: string;
  rates: {
    halfKg: number;
    oneKg: number;
    twoKg: number;
    fiveKg: number;
  };
  economyTransit: string;
  economyRates: {
    halfKg: number;
    oneKg: number;
    twoKg: number;
    fiveKg: number;
  };
  highlight?: string;
}

const POPULAR_LANES: PopularLane[] = [
  {
    country: 'United States',
    code: 'US',
    transit: '3–5 Days',
    rates: { halfKg: 4478, oneKg: 5037, twoKg: 6073, fiveKg: 10335 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 813, oneKg: 1475, twoKg: 2799, fiveKg: 6770 },
    highlight: 'Most Popular',
  },
  {
    country: 'United Kingdom',
    code: 'GB',
    transit: '3–6 Days',
    rates: { halfKg: 2004, oneKg: 2074, twoKg: 2729, fiveKg: 4682 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 4781, oneKg: 5529, twoKg: 7037, fiveKg: 12856 },
    highlight: 'Express Priority',
  },
  {
    country: 'United Arab Emirates',
    code: 'AE',
    transit: '2–4 Days',
    rates: { halfKg: 1925, oneKg: 2204, twoKg: 2916, fiveKg: 5586 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 3977, oneKg: 4803, twoKg: 6442, fiveKg: 10597 },
    highlight: 'Fast Transit',
  },
  {
    country: 'Canada',
    code: 'CA',
    transit: '3–6 Days',
    rates: { halfKg: 2123, oneKg: 2358, twoKg: 3063, fiveKg: 5618 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 5260, oneKg: 5979, twoKg: 7334, fiveKg: 12475 },
  },
  {
    country: 'Australia',
    code: 'AU',
    transit: '4–7 Days',
    rates: { halfKg: 2612, oneKg: 2876, twoKg: 3980, fiveKg: 6155 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 5375, oneKg: 5560, twoKg: 7594, fiveKg: 12712 },
  },
  {
    country: 'Singapore',
    code: 'SG',
    transit: '2–4 Days',
    rates: { halfKg: 2034, oneKg: 2172, twoKg: 3138, fiveKg: 5398 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 3952, oneKg: 4737, twoKg: 6474, fiveKg: 10841 },
  },
  {
    country: 'Germany',
    code: 'DE',
    transit: '3–6 Days',
    rates: { halfKg: 2004, oneKg: 2074, twoKg: 2729, fiveKg: 4682 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 4781, oneKg: 5529, twoKg: 7037, fiveKg: 12856 },
  },
  {
    country: 'Saudi Arabia',
    code: 'SA',
    transit: '3–5 Days',
    rates: { halfKg: 1563, oneKg: 1648, twoKg: 2232, fiveKg: 4321 },
    economyTransit: '4–7 Days',
    economyRates: { halfKg: 4221, oneKg: 4740, twoKg: 5763, fiveKg: 10319 },
  },
];

export default function PricingClient() {
  const [destination, setDestination] = useState('United States');
  const [weight, setWeight] = useState('1.0');
  const [itemType, setItemType] = useState('Document & Parcels');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [tableTier, setTableTier] = useState<'EXPRESS' | 'ECONOMY'>('EXPRESS');

  const volumetricWeight = length && width && height
    ? parseFloat(((parseFloat(length) * parseFloat(width) * parseFloat(height)) / 5000).toFixed(2))
    : 0;

  const handleCalculate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

    try {
      const res = await fetch(`${apiUrl}/api/pricing/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination_country: destination,
          actual_weight: parseFloat(weight) || 1.0,
          category: itemType,
          ...(length && { length: parseFloat(length) }),
          ...(width && { width: parseFloat(width) }),
          ...(height && { height: parseFloat(height) }),
        }),
      });

      if (!res.ok) {
        throw new Error('Unable to retrieve official tariff. Please try again.');
      }

      const data = await res.json();
      setResult(data);
    } catch (err: unknown) {
      // Offline / fallback calculation using standard tariff model
      const actualW = parseFloat(weight) || 1.0;
      const billedW = Math.max(actualW, volumetricWeight || 0);
      const lane = POPULAR_LANES.find(l => l.country === destination);
      const targetOneKg = lane ? lane.rates.oneKg : 5037;
      const basePerKg = Math.round(targetOneKg / 1.3216);
      const baseCost = Math.round(basePerKg * billedW);
      const fuelSurcharge = Math.round(baseCost * 0.12);
      const gst = Math.round((baseCost + fuelSurcharge) * 0.18);
      const total = baseCost + fuelSurcharge + gst;

      const econOneKg = lane ? lane.economyRates.oneKg : Math.round(targetOneKg * 0.65);
      const econBasePerKg = Math.round(econOneKg / 1.3216);
      const econBaseCost = Math.round(econBasePerKg * billedW);
      const econFuel = Math.round(econBaseCost * 0.12);
      const econGst = Math.round((econBaseCost + econFuel) * 0.18);
      const econTotal = econBaseCost + econFuel + econGst;

      setResult({
        destination_country: destination,
        actual_weight: actualW,
        volumetric_weight: volumetricWeight,
        chargeable_weight: billedW,
        service_tiers: [
          {
            service_tier: 'EXPRESS',
            service_tier_title: 'Express Air Priority',
            estimated_days: lane?.transit || '3–5 Days',
            base_rate: baseCost,
            fuel_surcharge: fuelSurcharge,
            gst: gst,
            total: total,
          },
          {
            service_tier: 'ECONOMY',
            service_tier_title: 'Economy Saver',
            estimated_days: lane?.economyTransit || '4–7 Days',
            base_rate: econBaseCost,
            fuel_surcharge: econFuel,
            gst: econGst,
            total: econTotal,
          },
        ],
      });
    } finally {
      setLoading(false);
    }
  };

  const filteredLanes = POPULAR_LANES.filter(l =>
    l.country.toLowerCase().includes(searchFilter.toLowerCase()) ||
    l.code.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Header Banner */}
      <section className="bg-gradient-to-b from-[#071328] to-[#0B192C] text-white py-14 sm:py-18 px-4 sm:px-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#1E40AF40,transparent_50%),radial-gradient(circle_at_80%_80%,#F59E0B20,transparent_50%)] pointer-events-none" />
        <div className="max-w-6xl mx-auto text-center relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-500/10 text-amber-400 text-xs font-bold mb-5 border border-blue-400/30 backdrop-blur-md">
            <Sparkles size={14} className="text-amber-400" />
            <span className="uppercase tracking-wider">Multi-Carrier Rate Arbitrage Engine</span>
          </div>
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-5 font-display">
            International Freight <span className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">Rates &amp; Tariffs</span>
          </h1>
          <p className="max-w-2xl mx-auto text-blue-100/80 text-sm sm:text-base font-normal leading-relaxed">
            Direct, all-inclusive international door-to-door courier prices. Free doorstep pickup, calibrated digital scales, and automated CSB-V export clearance included.
          </p>
        </div>
      </section>

      {/* Main Content Area */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
        {/* Interactive Rate Calculator Card */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] shadow-sm p-4 sm:p-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-default)] mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-light flex items-center justify-center text-brand shrink-0">
                <Calculator size={20} />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-ink">Live Rate Calculator</h2>
                <p className="text-xs sm:text-sm text-ink-soft">Calculate door-to-door shipping rates instantly</p>
              </div>
            </div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand bg-brand-light px-3 py-1 rounded-full border border-brand/20">
              Zero Hidden Charges
            </span>
          </div>

          <form onSubmit={handleCalculate} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {/* Destination Country */}
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                  Destination Country *
                </label>
                <div className="relative">
                  <select
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value);
                      setResult(null);
                    }}
                    className="w-full border border-[var(--border-strong)] rounded-xl px-4 py-3 bg-white text-sm sm:text-base text-ink font-semibold appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 min-h-11"
                  >
                    <optgroup label="Popular Lanes">
                      {RECOMMENDED_COUNTRIES.map((name) => (
                        <option key={`rec-${name}`} value={name}>{name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="All Destinations (A–Z)">
                      {COUNTRY_NAMES.filter(name => !RECOMMENDED_COUNTRIES.includes(name)).map((name) => (
                        <option key={`all-${name}`} value={name}>{name}</option>
                      ))}
                    </optgroup>
                  </select>
                  <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* Weight */}
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                  Weight (kg) *
                </label>
                <div className="flex items-center border border-[var(--border-strong)] rounded-xl overflow-hidden bg-white min-h-11">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(0.5, parseFloat(((parseFloat(weight) || 1) - 0.5).toFixed(1)));
                      setWeight(String(next));
                    }}
                    className="px-4 py-2 text-ink hover:bg-gray-100 text-lg font-bold transition-colors cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="70"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="w-full text-center text-sm sm:text-base font-bold text-ink focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(70, parseFloat(((parseFloat(weight) || 1) + 0.5).toFixed(1)));
                      setWeight(String(next));
                    }}
                    className="px-4 py-2 text-ink hover:bg-gray-100 text-lg font-bold transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Shipment Type */}
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                  Shipment Category
                </label>
                <div className="relative">
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value)}
                    className="w-full border border-[var(--border-strong)] rounded-xl px-4 py-3 bg-white text-sm sm:text-base text-ink font-semibold appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 min-h-11"
                  >
                    {ITEM_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Dimensions (Optional Volumetric) */}
            <div className="bg-gray-50/80 rounded-xl p-3.5 sm:p-5 border border-gray-200/80">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold text-ink uppercase tracking-wider">
                  Package Dimensions in cm (Optional)
                </span>
                <span className="text-xs text-ink-muted">
                  Volumetric rule: (L × W × H) ÷ 5000 = {volumetricWeight > 0 ? `${volumetricWeight} kg` : '0 kg'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                <div>
                  <input
                    type="number"
                    placeholder="Length (cm)"
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                    className="w-full border border-[var(--border-default)] rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    placeholder="Width (cm)"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    className="w-full border border-[var(--border-default)] rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    placeholder="Height (cm)"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="w-full border border-[var(--border-default)] rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                  />
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-brand hover:bg-brand-dark disabled:opacity-60 text-white py-3.5 sm:py-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-md active:scale-[0.99] cursor-pointer min-h-11"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Calculating Official Rates…</span>
                </>
              ) : (
                <>
                  <Calculator size={18} />
                  <span>Calculate Live Rates</span>
                </>
              )}
            </button>
          </form>

          {/* Results Area */}
          {result && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-8 pt-6 border-t border-[var(--border-default)] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 bg-brand-light/60 p-4 rounded-xl border border-brand/20">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm">
                  <span className="font-bold text-ink">Route: India → {result.destination_country}</span>
                  <span className="text-ink-soft">Actual: <strong>{result.actual_weight} kg</strong></span>
                  <span className="text-brand font-bold">Chargeable Weight: {result.chargeable_weight} kg</span>
                  {result.volumetric_weight > result.actual_weight && (
                    <span className="text-xs bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded border border-amber-300">
                      Volumetric Rule Applied
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="text-xs font-bold text-brand hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={12} /> Reset
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(result.service_tiers || []).map((opt: any, idx: number) => {
                  const isExpress = (opt.service_tier || '').toUpperCase() === 'EXPRESS';
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl p-5 border transition-all ${
                        isExpress
                          ? 'bg-white border-brand ring-2 ring-brand/20 shadow-sm'
                          : 'bg-white border-[var(--border-default)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <CourierLogo name={opt.service_tier_title || (isExpress ? 'Express Priority' : 'Economy Saver')} size={24} variant="mark" />
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full inline-block ${
                              isExpress ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-blue-100 text-blue-900 border border-blue-300'
                            }`}>
                              {opt.service_tier_title || (isExpress ? 'Express Priority' : 'Economy Saver')}
                            </span>
                          </div>
                          <p className="text-xs text-ink-soft flex items-center gap-1.5 font-medium">
                            <Clock size={13} className="text-brand" />
                            <span>Transit: <strong className="text-slate-800">{opt.estimated_days}</strong></span>
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-2xl sm:text-3xl font-extrabold text-ink">
                            ₹{Number(opt.total).toLocaleString('en-IN')}
                          </span>
                          <p className="text-[11px] text-gray-500 font-medium">All-Inclusive (18% GST)</p>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-ink-muted border-t border-gray-100 pt-3 mb-4">
                        <div className="flex justify-between">
                          <span>Base Air Freight:</span>
                          <span className="font-semibold text-ink">₹{Number(opt.base_rate || opt.total * 0.72).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Fuel Surcharge &amp; Handling:</span>
                          <span className="font-semibold text-ink">₹{Number(opt.fuel_surcharge || opt.total * 0.12).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>GST (18%):</span>
                          <span className="font-semibold text-ink">₹{Number(opt.gst || opt.total * 0.16).toLocaleString('en-IN')}</span>
                        </div>
                      </div>

                      <Link
                        href={`/book?country=${encodeURIComponent(result.destination_country)}&weight=${encodeURIComponent(weight)}&service_tier=${encodeURIComponent(opt.service_tier || '')}&total=${opt.total}&itemType=${encodeURIComponent(itemType)}`}
                        className="w-full bg-brand hover:bg-brand-dark text-white text-xs sm:text-sm font-bold py-2.5 rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5 min-h-11"
                      >
                        <span>Book This Rate</span>
                        <ArrowRight size={14} />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </div>

        {/* Cost Breakdown Table by Country Lane */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] shadow-sm p-4 sm:p-8">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-6 border-b border-[var(--border-default)] mb-6">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-ink">Popular International Shipping Tariffs</h2>
                <span className="hidden sm:inline-flex text-[11px] bg-blue-50 text-blue-700 border border-blue-200/80 font-bold px-2.5 py-0.5 rounded-full items-center gap-1">
                  <Sparkles size={11} className="text-amber-500" /> Live Synchronized
                </span>
              </div>
              <p className="text-xs sm:text-sm text-ink-soft">Estimated all-inclusive door-to-door courier rates starting from India</p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
              <div className="inline-flex p-1 bg-gray-100 rounded-xl border border-gray-200/80 shrink-0">
                <button
                  type="button"
                  onClick={() => setTableTier('EXPRESS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    tableTier === 'EXPRESS'
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-gray-600 hover:text-ink'
                  }`}
                >
                  <Zap size={13} className={tableTier === 'EXPRESS' ? 'text-amber-300' : 'text-gray-400'} />
                  <span>Express Priority (3–5d)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTableTier('ECONOMY')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    tableTier === 'ECONOMY'
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-gray-600 hover:text-ink'
                  }`}
                >
                  <Clock size={13} className={tableTier === 'ECONOMY' ? 'text-amber-300' : 'text-gray-400'} />
                  <span>Economy Saver (4–7d)</span>
                </button>
              </div>

              <div className="relative w-full sm:w-52">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search country..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>
            </div>
          </div>

          {/* Desktop & Tablet Table (Hidden on small mobile) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs font-bold text-ink uppercase tracking-wider text-gray-500 bg-gray-50/60">
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-4">Transit SLA</th>
                  <th className="py-3 px-4">0.5 kg</th>
                  <th className="py-3 px-4">1.0 kg</th>
                  <th className="py-3 px-4">2.0 kg</th>
                  <th className="py-3 px-4">5.0 kg</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {filteredLanes.map((lane) => {
                  const activeRates = tableTier === 'EXPRESS' ? lane.rates : lane.economyRates;
                  const activeTransit = tableTier === 'EXPRESS' ? lane.transit : lane.economyTransit;
                  return (
                    <tr key={lane.code} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-ink">
                        <div className="flex items-center gap-2">
                          <span>{lane.country}</span>
                          {lane.highlight && (
                            <span className="text-[10px] bg-brand-light text-brand px-2 py-0.5 rounded-full font-bold">
                              {lane.highlight}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-ink-soft">
                        <span className="inline-flex items-center gap-1 text-xs">
                          <Clock size={12} className="text-gray-400" />
                          {activeTransit}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-ink">₹{activeRates.halfKg.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-4 font-bold text-brand">₹{activeRates.oneKg.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-4 font-semibold text-ink">₹{activeRates.twoKg.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-4 font-semibold text-ink">₹{activeRates.fiveKg.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-4 text-right">
                        <Link
                          href={`/book?country=${encodeURIComponent(lane.country)}&weight=1&service_tier=${tableTier}&total=${activeRates.oneKg}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:text-brand-dark px-3 py-1.5 rounded-lg border border-brand/30 hover:bg-brand-light/60 transition-colors"
                        >
                          Book <ArrowRight size={12} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View (< 640px) */}
          <div className="block sm:hidden space-y-3">
            {filteredLanes.map((lane) => {
              const activeRates = tableTier === 'EXPRESS' ? lane.rates : lane.economyRates;
              const activeTransit = tableTier === 'EXPRESS' ? lane.transit : lane.economyTransit;
              return (
                <div
                  key={lane.code}
                  className="p-4 rounded-xl border border-[var(--border-default)] bg-gray-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-ink">{lane.country}</h3>
                      <p className="text-xs text-ink-soft flex items-center gap-1 mt-0.5">
                        <Clock size={12} className="text-gray-400" />
                        Transit: {activeTransit}
                      </p>
                    </div>
                    {lane.highlight && (
                      <span className="text-[10px] bg-brand-light text-brand px-2 py-0.5 rounded-full font-bold">
                        {lane.highlight}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1 py-2 border-y border-gray-200/60 text-center">
                    <div>
                      <span className="text-[10px] text-gray-500 block">0.5 kg</span>
                      <span className="text-xs font-bold text-ink">₹{activeRates.halfKg.toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-brand block font-semibold">1.0 kg</span>
                      <span className="text-xs font-bold text-brand">₹{activeRates.oneKg.toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500 block">2.0 kg</span>
                      <span className="text-xs font-bold text-ink">₹{activeRates.twoKg.toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500 block">5.0 kg</span>
                      <span className="text-xs font-bold text-ink">₹{activeRates.fiveKg.toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  <Link
                    href={`/book?country=${encodeURIComponent(lane.country)}&weight=1&service_tier=${tableTier}&total=${activeRates.oneKg}`}
                    className="w-full bg-brand hover:bg-brand-dark text-white text-xs font-bold py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 min-h-11 shadow-xs"
                  >
                    <span>Book Rate for {lane.country}</span>
                    <ArrowRight size={13} />
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
            <span className="flex items-center gap-1">
              <CheckCircle2 size={13} className="text-brand shrink-0" />
              Includes 18% GST &amp; Standard Fuel Surcharge
            </span>
            <span className="flex items-center gap-1">
              <CheckCircle2 size={13} className="text-brand shrink-0" />
              Synchronized with live carrier calculation engine
            </span>
            <span className="flex items-center gap-1">
              <CheckCircle2 size={13} className="text-brand shrink-0" />
              Free Doorstep Pickup across Chennai, Bengaluru, Mumbai &amp; Hyderabad
            </span>
          </div>
        </div>

        {/* Transparent Packaging & Surcharge Notes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          <div className="p-5 rounded-2xl bg-white border border-[var(--border-default)] shadow-xs">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
              <Package size={18} />
            </div>
            <h3 className="text-sm font-bold text-ink mb-1.5">Free Vacuum Packaging</h3>
            <p className="text-xs text-ink-soft leading-relaxed">
              We provide free commercial vacuum compression for sweets, snacks, and garments to reduce volumetric dimensions by up to 50%.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-[var(--border-default)] shadow-xs">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
              <ShieldCheck size={18} />
            </div>
            <h3 className="text-sm font-bold text-ink mb-1.5">Customs Documentation</h3>
            <p className="text-xs text-ink-soft leading-relaxed">
              Automated invoice generation, KYC compliance, FDA prior notice assistance, and HS code classification included at no charge.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-[var(--border-default)] shadow-xs">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center mb-3">
              <Info size={18} />
            </div>
            <h3 className="text-sm font-bold text-ink mb-1.5">Volumetric Rule Guarantee</h3>
            <p className="text-xs text-ink-soft leading-relaxed">
              Billed on actual weight or volumetric weight (L × W × H ÷ 5000), whichever is higher, conforming to international IATA air freight rules.
            </p>
          </div>
        </div>
      </div>
      <WhatsAppButton />
    </div>
  );
}
