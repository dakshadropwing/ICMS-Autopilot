'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Loader2, Check, X } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

const COUNTRIES = [
  'United States', 'United Kingdom', 'United Arab Emirates', 'Canada', 'Australia',
  'Singapore', 'Germany', 'France', 'Japan', 'China', 'Malaysia', 'Netherlands',
  'New Zealand', 'Switzerland', 'Sweden', 'Italy', 'Spain', 'South Korea',
  'Hong Kong', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
];

const ITEM_TYPES = [
  'Document & Parcels',
  'University Express',
  'Clothing',
  'Food Products Express',
  'Medicines',
  'Jewellery',
  'Electronics',
  'Cosmetics',
  'Gifts / Personal effects',
  'Sports equipment',
  'Commercial Samples',
];

const TABS = ['International', 'Heavy Cargo', 'E-commerce', 'Student Docs', 'Business'];

const FEATURES = [
  {
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>
      </svg>
    ),
    title: 'Rates shown instantly —',
    sub: 'no calls needed',
  },
  {
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    ),
    title: 'Track on WhatsApp —',
    sub: 'no app needed',
  },
  {
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
      </svg>
    ),
    title: '220+ countries —',
    sub: 'door-to-door pickup',
  },
  {
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>
      </svg>
    ),
    title: 'University Express —',
    sub: 'save 50%+',
  },
];

interface PlanFeature { text: string; included: boolean; }
interface Plan {
  plan_name: string; plan_label: string; courier_name: string; service_name: string;
  estimated_days: string; total: number; gst: number; base_rate: number;
  fuel_surcharge: number; chargeable_weight: number; currency: string;
  features: PlanFeature[]; is_popular: boolean; badge_color: string;
}
interface PricingResult {
  destination_country: string; actual_weight: number; volumetric_weight: number;
  chargeable_weight: number; plans: Plan[];
}

export default function Home() {
  const [activeTab, setActiveTab] = useState('International');
  const [country, setCountry] = useState('');
  const [weight, setWeight] = useState(2.5);
  const [itemType, setItemType] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PricingResult | null>(null);
  const [error, setError] = useState('');

  const handleSearch = async () => {
    if (!country) { setError('Please select a destination country.'); return; }
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch(`${API_URL}/api/pricing/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination_country: country,
          actual_weight: weight,
          category: itemType || 'Document & Parcels',
        }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      setResult(data);
      setTimeout(() => document.getElementById('plan-results')?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (e: unknown) {
      setError(e instanceof Error ? `Could not fetch rates: ${e.message}` : 'Unknown error');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">

      {/* ── TRUST BANNER ── */}
      <div className="bg-white border-b border-gray-100 py-2.5">
        <div className="max-w-5xl mx-auto px-4 flex items-center justify-center gap-8 text-sm font-medium text-gray-600">
          <span className="flex items-center gap-1.5"><Check size={14} className="text-[#125A33]" /><span>18 years</span></span>
          <span className="flex items-center gap-1.5"><Check size={14} className="text-[#125A33]" /><span>50,000+ shipments delivered</span></span>
          <span className="flex items-center gap-1.5"><Check size={14} className="text-[#125A33]" /><span>No calls needed</span></span>
        </div>
      </div>

      {/* ── HERO ── */}
      <section className="bg-white pt-12 pb-10">
        <div className="max-w-5xl mx-auto px-4">

          {/* Headline */}
          <div className="text-center mb-8">
            <h1 className="text-5xl md:text-6xl font-black text-[#1a1a1a] leading-tight mb-3">
              Global Shipping.<br />
              <span className="text-[#125A33]">Instant Prices.</span>
            </h1>
            <p className="text-base text-gray-500 max-w-xl mx-auto mt-4">
              Compare rates from DHL, FedEx, Aramex &amp; UPS in 30 seconds.<br />
              Door-to-door from India to 220+ countries.
            </p>
          </div>

          {/* ── Calculator Card ── */}
          <div id="rate-calculator" className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">

            {/* Tabs */}
            <div className="flex items-center border-b border-gray-200 px-4 overflow-x-auto">
              {TABS.map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex items-center gap-1.5 px-4 py-3.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${activeTab === tab
                    ? 'border-[#125A33] text-[#125A33] bg-green-50'
                    : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  {tab === 'International' && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/></svg>}
                  {tab === 'Heavy Cargo' && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8zM5.5 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM18.5 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg>}
                  {tab === 'E-commerce' && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>}
                  {tab === 'Student Docs' && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>}
                  {tab === 'Business' && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>}
                  {tab}
                </button>
              ))}
            </div>

            {/* Fields row */}
            <div className="flex items-center px-4 py-4 gap-3 flex-wrap md:flex-nowrap">
              {/* Plane decoration */}
              <div className="hidden lg:flex items-center justify-center w-16 shrink-0">
                <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
                  <path d="M6 26 L46 8 L38 26 L46 44 Z" fill="#125A33" opacity="0.15"/>
                  <path d="M8 26 L44 10 L36 26" fill="#125A33" opacity="0.3"/>
                  <path d="M4 28 L20 22 L20 34 Z" fill="#125A33" opacity="0.2"/>
                  <text x="5" y="30" fontSize="32">✈</text>
                </svg>
              </div>

              {/* FROM */}
              <div className="flex-1 min-w-[110px]">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">FROM</div>
                <div className="flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5 bg-gray-50">
                  <span className="text-base">🇮🇳</span>
                  <span className="text-sm font-semibold text-gray-800">India</span>
                  <span className="text-xs text-gray-400">IND</span>
                </div>
              </div>

              {/* Divider arrow */}
              <div className="text-gray-300 text-xl hidden md:block">→</div>

              {/* TO */}
              <div className="flex-1 min-w-[140px]">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">TO</div>
                <div className="relative">
                  <select
                    value={country}
                    onChange={e => setCountry(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 bg-white text-sm text-gray-700 appearance-none pr-7 focus:outline-none focus:ring-2 focus:ring-[#125A33]"
                  >
                    <option value="">Destination</option>
                    {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* WEIGHT */}
              <div className="min-w-[100px]">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">WEIGHT</div>
                <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
                  <button onClick={() => setWeight(w => Math.max(0.5, parseFloat((w - 0.5).toFixed(1))))} className="px-2.5 py-2.5 text-gray-500 hover:bg-gray-100 text-sm">−</button>
                  <span className="flex-1 text-center text-sm font-bold text-gray-800 py-2.5 min-w-[44px]">{weight}</span>
                  <button onClick={() => setWeight(w => parseFloat((w + 0.5).toFixed(1)))} className="px-2.5 py-2.5 text-gray-500 hover:bg-gray-100 text-sm">+</button>
                  <span className="pr-3 text-xs text-gray-400">kg</span>
                </div>
              </div>

              {/* ITEM TYPE */}
              <div className="flex-1 min-w-[140px]">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">ITEM TYPE</div>
                <div className="relative">
                  <select
                    value={itemType}
                    onChange={e => setItemType(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 bg-white text-sm text-gray-700 appearance-none pr-7 focus:outline-none focus:ring-2 focus:ring-[#125A33]"
                  >
                    <option value="">Type ▾</option>
                    {ITEM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* Delivery person decoration */}
              <div className="hidden lg:flex items-center justify-center w-14 shrink-0">
                <span className="text-4xl">🧑‍💼</span>
              </div>

              {/* SEARCH Button */}
              <div className="shrink-0 pt-4">
                <button
                  onClick={handleSearch}
                  disabled={loading}
                  className="bg-[#125A33] hover:bg-[#0F4728] disabled:opacity-60 text-white px-7 py-3 rounded-lg font-bold text-sm flex items-center gap-2 whitespace-nowrap transition-all shadow-sm"
                >
                  {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                  SEARCH →
                </button>
              </div>
            </div>

            {/* Bottom trust strip */}
            <div className="border-t border-gray-100 bg-gray-50 px-6 py-2.5 flex items-center gap-6 flex-wrap text-xs font-medium text-gray-500">
              <span className="flex items-center gap-1.5"><Check size={12} className="text-[#125A33]" />TRANSPARENT PRICING</span>
              <span className="flex items-center gap-1.5"><Check size={12} className="text-[#125A33]" />REAL-TIME TRACKING</span>
              <span className="flex items-center gap-1.5"><Check size={12} className="text-[#125A33]" />WORLDWIDE NETWORK</span>
            </div>
          </div>

          {/* Error */}
          {error && <div className="mt-4 bg-red-50 text-red-600 border border-red-200 rounded-xl p-4 text-sm text-center">{error}</div>}
        </div>
      </section>

      {/* ── FEATURE BOXES ── */}
      <section className="bg-white pb-12">
        <div className="max-w-5xl mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {FEATURES.map(f => (
              <div key={f.title} className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                <div className="mb-3">{f.icon}</div>
                <p className="text-sm font-bold text-gray-800 leading-snug">{f.title}</p>
                <p className="text-sm text-gray-500">{f.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PLAN RESULTS ── */}
      {result && (
        <section id="plan-results" className="bg-gray-50 py-10">
          <div className="max-w-5xl mx-auto px-4">

            {/* Mini search bar — matches target design */}
            <div className="bg-white border border-gray-200 rounded-lg mb-8 flex items-center shadow-sm overflow-hidden flex-wrap">
              <div className="flex items-center gap-2 px-4 py-2.5 border-r border-gray-200 text-sm">
                <span>🇮🇳</span>
                <span className="font-medium text-gray-700">India</span>
                <span className="text-gray-400 text-xs">IND</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2.5 border-r border-gray-200 text-sm">
                <span className="font-medium text-gray-700">{result.destination_country}</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2.5 border-r border-gray-200 text-sm">
                <span className="font-medium text-gray-700">{result.actual_weight} kg</span>
              </div>
              {itemType && (
                <div className="flex items-center gap-2 px-4 py-2.5 border-r border-gray-200 text-sm">
                  <span className="font-medium text-gray-700">{itemType}</span>
                </div>
              )}
              <button
                onClick={() => setResult(null)}
                className="ml-auto bg-[#125A33] hover:bg-[#0F4728] text-white text-sm font-bold px-6 py-2.5 flex items-center gap-1 transition-colors"
              >
                SEARCH →
              </button>
            </div>

            {/* Heading */}
            <div className="text-center mb-8">
              <h2 className="text-3xl font-black text-gray-900 mb-2">Choose Your Shipping Plan</h2>
              <p className="text-sm text-gray-500">All plans include real-time tracking and professional handling.</p>
            </div>

            {/* 3 Plan Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {result.plans.map((plan) => (
                <div
                  key={plan.plan_name}
                  className={`relative bg-white rounded-2xl border-2 p-6 flex flex-col shadow-sm transition-all hover:shadow-lg ${plan.is_popular ? 'border-[#125A33]' : 'border-gray-200'}`}
                >
                  {/* Most Popular badge */}
                  {plan.is_popular && (
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                      <span className="bg-white border border-gray-200 text-gray-700 text-[11px] font-bold px-4 py-1 rounded-full uppercase tracking-wider shadow-sm">
                        MOST POPULAR
                      </span>
                    </div>
                  )}

                  {/* Plan name */}
                  <h3 className="text-2xl font-black text-gray-900 mb-1">{plan.plan_name}</h3>

                  {/* Price */}
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-3xl font-black text-gray-900">₹{Math.round(plan.total).toLocaleString('en-IN')}</span>
                  </div>

                  {/* Delivery */}
                  <p className="text-sm font-bold text-[#125A33] mb-1">
                    Delivery
                  </p>
                  <p className="text-sm text-[#125A33] font-semibold mb-3">{plan.estimated_days}</p>

                  {/* Description */}
                  <p className="text-sm text-gray-500 mb-4 flex-1">
                    {plan.plan_name === 'Basic'
                      ? 'Reliable economy shipping via our trusted carrier network.'
                      : plan.plan_name === 'Standard'
                      ? 'Express delivery with full real-time tracking and priority handling.'
                      : 'Fully-insured — fastest available route for your shipment.'}
                  </p>

                  {/* Features list */}
                  <ul className="space-y-1.5 mb-5">
                    {plan.features.slice(0, 4).map((f, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs text-gray-500">
                        {f.included
                          ? <Check size={13} className="text-[#125A33] shrink-0" />
                          : <X size={13} className="text-gray-300 shrink-0" />}
                        <span className={f.included ? '' : 'text-gray-300'}>{f.text}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Book Now button */}
                  <Link
                    href={`/customise?plan=${plan.plan_name}&courier=${encodeURIComponent(plan.courier_name)}&service=${encodeURIComponent(plan.service_name)}&country=${encodeURIComponent(result.destination_country)}&weight=${result.actual_weight}&total=${Math.round(plan.total)}&days=${encodeURIComponent(plan.estimated_days)}`}
                    className={`w-full py-3 rounded-xl font-bold text-sm text-center flex items-center justify-between px-5 transition-all ${plan.is_popular
                      ? 'bg-[#125A33] hover:bg-[#0F4728] text-white shadow-md'
                      : 'border-2 border-gray-300 text-gray-700 hover:border-[#125A33] hover:text-[#125A33] bg-white'}`}
                  >
                    <span>Book Now</span>
                    <span>→</span>
                  </Link>
                </div>
              ))}
            </div>

            <p className="text-center text-xs text-gray-400 mt-6">
              All prices in INR · Chargeable weight: {result.chargeable_weight}kg · Prices include 18% GST
            </p>
          </div>
        </section>
      )}

      {/* ── FLOATING CHAT BUTTON ── */}
      <a
        href="https://wa.me/919600879666"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full shadow-lg flex items-center justify-center transition-all hover:scale-110"
        title="Chat on WhatsApp"
      >
        <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
          <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.68c-.35-.17-2.06-1.02-2.38-1.13-.32-.12-.55-.17-.78.17-.23.35-.9 1.13-1.1 1.37-.2.23-.4.26-.75.09a9.47 9.47 0 01-2.8-1.73 10.5 10.5 0 01-1.93-2.41c-.2-.35-.02-.53.15-.7.15-.15.35-.4.52-.6.17-.2.23-.35.35-.58.12-.23.06-.44-.03-.61-.09-.17-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59h-.66c-.23 0-.6.09-.91.44-.32.35-1.21 1.19-1.21 2.9s1.24 3.36 1.41 3.59c.17.23 2.44 3.73 5.92 5.23.83.36 1.47.57 1.98.73.83.26 1.59.22 2.19.13.67-.1 2.06-.84 2.35-1.66.29-.81.29-1.51.2-1.66-.09-.14-.32-.23-.67-.4z"/>
        </svg>
      </a>

      {/* ── FOOTER ── */}
      <footer className="bg-gray-900 text-gray-300 mt-auto">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {/* Brand */}
            <div className="md:col-span-1">
              <svg width="140" height="48" viewBox="0 0 160 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                <text x="2" y="28" fontFamily="Georgia, serif" fontSize="22" fontWeight="900" fill="white" letterSpacing="-0.5">UniEx</text>
                <text x="2" y="44" fontFamily="Georgia, serif" fontSize="16" fontWeight="700" fill="white" letterSpacing="1">Courier</text>
                <text x="2" y="52" fontFamily="Arial, sans-serif" fontSize="6" fill="#ff6666" letterSpacing="0.3">USA UK AUSTRALIA CANADA EUROPE</text>
                <line x1="2" y1="54" x2="135" y2="54" stroke="#22c55e" strokeWidth="1.5"/>
              </svg>
              <p className="mt-4 text-sm text-gray-400 leading-relaxed">
                uniex international courier and<br />Freight Services Pvt Ltd
              </p>
            </div>

            {/* Services */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4">SERVICES</h4>
              <ul className="space-y-2 text-sm">
                <li><Link href="/services" className="hover:text-white transition-colors">Shipment Courier</Link></li>
                <li><Link href="/services" className="hover:text-white transition-colors">Home Food Restaurant</Link></li>
              </ul>
            </div>

            {/* Company */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4">COMPANY</h4>
              <ul className="space-y-2 text-sm">
                <li><Link href="/" className="hover:text-white transition-colors">Home</Link></li>
                <li><Link href="/about" className="hover:text-white transition-colors">About Us</Link></li>
              </ul>
            </div>

            {/* Contact */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4">CONTACT</h4>
              <ul className="space-y-2 text-sm">
                <li className="flex items-start gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                  <a href="mailto:uniexam@gmail.com" className="hover:text-white">uniexam@gmail.com</a>
                </li>
                <li className="flex items-start gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 11a19.79 19.79 0 01-3.07-8.67A2 2 0 012 .18h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.08 6.08l1.3-1.3a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>
                  <a href="tel:+919600879666" className="hover:text-white">+91 96008 79666</a>
                </li>
                <li className="flex items-start gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  <span>Store</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="border-t border-gray-800">
          <div className="max-w-7xl mx-auto px-6 py-4 text-center text-xs text-gray-600">
            © {new Date().getFullYear()} UniEx International Courier & Freight Services Pvt Ltd. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
