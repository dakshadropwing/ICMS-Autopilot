'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { ChevronDown, Loader2, Check, X, ArrowRight, Globe, Zap, Shield, Clock, Package, TrendingUp, BarChart3, HeadphonesIcon } from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fadeUp, fadeIn, slideLeft, slideRight, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

const COUNTRIES = [
  'United States', 'United Kingdom', 'United Arab Emirates', 'Canada', 'Australia',
  'Singapore', 'Germany', 'France', 'Japan', 'China', 'Malaysia', 'Netherlands',
  'New Zealand', 'Switzerland', 'Sweden', 'Italy', 'Spain', 'South Korea',
  'Hong Kong', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
];

const ITEM_TYPES = [
  'Document & Parcels', 'University Express', 'Clothing', 'Food Products Express',
  'Medicines', 'Jewellery', 'Electronics', 'Cosmetics',
  'Gifts / Personal effects', 'Sports equipment', 'Commercial Samples',
];

const TABS = ['International', 'Heavy Cargo', 'E-commerce', 'Student Docs', 'Business'];

const TRUST_STATS = [
  { value: '18+', label: 'Years of experience' },
  { value: '50K+', label: 'Shipments delivered' },
  { value: '220+', label: 'Countries served' },
  { value: '99.2%', label: 'On-time delivery' },
];

const FEATURES = [
  { icon: Clock, title: 'Instant Rates', desc: 'Live prices from DHL, FedEx, Aramex & UPS — no calls, no waiting.' },
  { icon: Globe, title: 'Door-to-Door', desc: 'We pick up from anywhere in India and deliver to 220+ countries.' },
  { icon: Zap, title: 'WhatsApp Tracking', desc: 'Get live shipment updates directly on WhatsApp. No app needed.' },
  { icon: Shield, title: 'University Express', desc: 'Special student rates — save 50%+ on document shipments abroad.' },
  { icon: Package, title: 'Shipment Management', desc: 'Manage every booking, track every parcel, view every invoice — in one portal.' },
  { icon: HeadphonesIcon, title: 'Dedicated Support', desc: 'Real people available Mon–Sat 9AM–7PM via WhatsApp, phone, and email.' },
  { icon: TrendingUp, title: 'Bulk & B2B', desc: 'Volume discounts for e-commerce sellers and business exporters.' },
  { icon: BarChart3, title: 'Analytics', desc: 'See your shipping history, spending trends, and delivery performance at a glance.' },
];

const HOW_IT_WORKS = [
  { n: '01', title: 'Get Rates in Seconds', desc: 'Enter destination country, weight, and item type. Compare live rates from 4 premium couriers instantly.' },
  { n: '02', title: 'Book Online', desc: 'Fill in sender and receiver details, choose a pickup slot — everything done in under 3 minutes.' },
  { n: '03', title: 'Doorstep Pickup', desc: 'Our trained executive arrives at your address at the scheduled time. Zero pickup charges.' },
  { n: '04', title: 'Track Every Step', desc: 'Receive live updates via WhatsApp and track your shipment in the portal until it reaches its destination.' },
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

const PLAN_DESCRIPTIONS: Record<string, string> = {
  Basic:    'Reliable economy shipping via our trusted carrier network. Best for non-urgent parcels.',
  Standard: 'Express delivery with full real-time tracking and priority handling. Most chosen plan.',
  Premium:  'Fastest available route with full insurance coverage and guaranteed priority handling.',
};

export default function Home() {
  const [activeTab, setActiveTab] = useState('International');
  const [country, setCountry] = useState('');
  const [weight, setWeight] = useState(2.5);
  const [itemType, setItemType] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PricingResult | null>(null);
  const [error, setError] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  const handleSearch = async () => {
    if (!country) { setError('Please select a destination country.'); return; }
    setLoading(true); setError(''); setResult(null); setSelectedPlan(null);
    try {
      const res = await fetch(`${API_URL}/api/pricing/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination_country: country, actual_weight: weight, category: itemType || 'Document & Parcels' }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      setResult(data);
      setTimeout(() => document.getElementById('plan-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (e: unknown) {
      setError(e instanceof Error ? `Could not fetch rates: ${e.message}` : 'Unknown error');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <WhatsAppButton />

      {/* ── HERO ────────────────────────────────────────────────────── */}
      <section className="bg-white pt-12 pb-16 border-b border-[#E5E8E5] overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          {/* Split layout: left text + right image */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center mb-14">

            {/* Left: copy */}
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="show"
            >
              <motion.div variants={staggerItem}>
                <div className="inline-flex items-center gap-2 bg-[#EAF5EB] text-[#2C6E35] text-xs font-semibold px-3 py-1.5 rounded-full mb-6">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2C6E35] animate-pulse" />
                  Serving 220+ countries since 2006
                </div>
              </motion.div>

              <motion.h1
                variants={staggerItem}
                className="text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold text-[#171A17] leading-[1.08] tracking-tight mb-5"
              >
                Ship Globally.<br />
                <span className="text-[#2C6E35]">Priced Instantly.</span>
              </motion.h1>

              <motion.p
                variants={staggerItem}
                className="text-[#6B716B] text-lg max-w-lg leading-relaxed mb-8"
              >
                Compare real-time rates from DHL, FedEx, Aramex & UPS. Free doorstep pickup anywhere in India. Book in under 3 minutes.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="#rate-calculator"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-semibold px-6 py-3.5 rounded-xl text-sm transition-all shadow-sm hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                >
                  Get Instant Quote <ArrowRight size={15} />
                </Link>
                <Link
                  href="/track"
                  className="inline-flex items-center gap-2 border border-[#E5E8E5] hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] font-semibold px-6 py-3.5 rounded-xl text-sm transition-all hover:-translate-y-0.5"
                >
                  Track Shipment
                </Link>
              </motion.div>

              <motion.div variants={staggerItem} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#6B716B]">
                {['Transparent pricing', 'No hidden charges', '18% GST included', 'Free doorstep pickup'].map(t => (
                  <span key={t} className="flex items-center gap-1.5">
                    <Check size={11} className="text-[#2C6E35]" strokeWidth={3} />{t}
                  </span>
                ))}
              </motion.div>
            </motion.div>

            {/* Right: hero image */}
            <motion.div
              variants={slideRight}
              initial="hidden"
              animate="show"
              className="relative hidden lg:block"
            >
              <div className="relative rounded-2xl overflow-hidden shadow-xl">
                <Image
                  src="https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?w=800&q=80&auto=format"
                  alt="Professional courier delivering packages"
                  width={800}
                  height={560}
                  className="w-full h-[420px] object-cover"
                  priority
                />
                {/* Floating stat card */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7, duration: 0.5 }}
                  className="absolute bottom-5 left-5 bg-white rounded-2xl px-5 py-4 shadow-lg border border-[#E5E8E5]"
                >
                  <p className="text-2xl font-extrabold text-[#2C6E35]">50,000+</p>
                  <p className="text-xs text-[#6B716B] mt-0.5">Shipments delivered</p>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.9, duration: 0.5 }}
                  className="absolute top-5 right-5 bg-[#2C6E35] text-white rounded-2xl px-4 py-3 shadow-lg text-sm font-semibold"
                >
                  220+ Countries
                </motion.div>
              </div>
            </motion.div>
          </div>

          {/* ── Rate Calculator Card ────────────────────────────────── */}
          <motion.div
            id="rate-calculator"
            variants={fadeUp}
            initial="hidden"
            animate="show"
            className="bg-white rounded-2xl border border-[#E5E8E5] shadow-md overflow-hidden"
          >
            {/* Tabs */}
            <div className="flex items-center border-b border-[#E5E8E5] px-2 overflow-x-auto bg-[#F8FAF8]">
              {TABS.map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex items-center gap-1.5 px-4 py-3.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${
                    activeTab === tab
                      ? 'border-[#2C6E35] text-[#2C6E35] bg-white'
                      : 'border-transparent text-[#9CA39C] hover:text-[#6B716B]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                {/* FROM */}
                <div>
                  <label className="block text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-2">From</label>
                  <div className="flex items-center gap-2 border border-[#E5E8E5] rounded-xl px-4 py-3 bg-[#F8FAF8]">
                    <span className="text-base">IN</span>
                    <div>
                      <p className="text-sm font-semibold text-[#171A17]">India</p>
                      <p className="text-[10px] text-[#9CA39C]">All cities</p>
                    </div>
                  </div>
                </div>

                {/* TO */}
                <div>
                  <label className="block text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-2">To</label>
                  <div className="relative">
                    <select
                      value={country}
                      onChange={e => setCountry(e.target.value)}
                      className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 bg-white text-sm text-[#171A17] appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                    >
                      <option value="">Select country</option>
                      {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA39C] pointer-events-none" />
                  </div>
                </div>

                {/* WEIGHT */}
                <div>
                  <label className="block text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-2">Weight</label>
                  <div className="flex items-center border border-[#E5E8E5] rounded-xl overflow-hidden bg-white">
                    <button onClick={() => setWeight(w => Math.max(0.5, parseFloat((w - 0.5).toFixed(1))))} className="px-3 py-3 text-[#6B716B] hover:bg-[#F8FAF8] text-lg font-light transition-colors">−</button>
                    <div className="flex-1 text-center">
                      <span className="text-sm font-bold text-[#171A17]">{weight}</span>
                      <span className="text-xs text-[#9CA39C] ml-1">kg</span>
                    </div>
                    <button onClick={() => setWeight(w => parseFloat((w + 0.5).toFixed(1)))} className="px-3 py-3 text-[#6B716B] hover:bg-[#F8FAF8] text-lg font-light transition-colors">+</button>
                  </div>
                </div>

                {/* ITEM TYPE */}
                <div>
                  <label className="block text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-2">Item Type</label>
                  <div className="relative">
                    <select
                      value={itemType}
                      onChange={e => setItemType(e.target.value)}
                      className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 bg-white text-sm text-[#171A17] appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                    >
                      <option value="">All types</option>
                      {ITEM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA39C] pointer-events-none" />
                  </div>
                </div>

                {/* Search */}
                <div>
                  <motion.button
                    onClick={handleSearch}
                    disabled={loading}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 disabled:cursor-not-allowed text-white px-6 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
                  >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                    {loading ? 'Calculating…' : 'Get Rates'}
                  </motion.button>
                </div>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-4 bg-red-50 text-red-600 border border-red-100 rounded-xl px-4 py-3 text-sm"
                >
                  {error}
                </motion.div>
              )}
            </div>

            <div className="border-t border-[#E5E8E5] bg-[#F8FAF8] px-6 py-3 flex items-center flex-wrap gap-5 text-xs text-[#6B716B]">
              {['Transparent pricing', 'Real-time tracking', '18% GST included', 'Door-to-door pickup'].map(t => (
                <span key={t} className="flex items-center gap-1.5"><Check size={12} className="text-[#2C6E35]" strokeWidth={2.5} />{t}</span>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── TRUST STATS ─────────────────────────────────────────────── */}
      <motion.section
        className="bg-[#F8FAF8] border-b border-[#E5E8E5] py-10"
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={VIEW_ONCE}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
            {TRUST_STATS.map(s => (
              <motion.div key={s.label} variants={staggerItem}>
                <p className="text-3xl sm:text-4xl font-extrabold text-[#2C6E35]">{s.value}</p>
                <p className="text-xs sm:text-sm text-[#6B716B] mt-1">{s.label}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── PLAN RESULTS ────────────────────────────────────────────── */}
      {result && (
        <section id="plan-results" className="bg-white py-14 border-b border-[#E5E8E5]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-3 flex-wrap bg-[#F8FAF8] border border-[#E5E8E5] rounded-xl px-5 py-3.5 mb-10 text-sm"
            >
              <span className="font-semibold text-[#171A17]">India</span>
              <ArrowRight size={14} className="text-[#9CA39C]" />
              <span className="font-semibold text-[#171A17]">{result.destination_country}</span>
              <span className="w-px h-4 bg-[#E5E8E5]" />
              <span className="text-[#6B716B]">{result.actual_weight} kg</span>
              {itemType && <><span className="w-px h-4 bg-[#E5E8E5]" /><span className="text-[#6B716B]">{itemType}</span></>}
              <button onClick={() => setResult(null)} className="ml-auto text-[#2C6E35] font-semibold text-xs hover:underline">Change search</button>
            </motion.div>

            <motion.div variants={fadeUp} initial="hidden" animate="show" className="text-center mb-10">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#171A17] mb-2">Choose your shipping plan</h2>
              <p className="text-[#6B716B] text-sm">All plans include real-time tracking, professional packaging, and doorstep pickup.</p>
            </motion.div>

            <motion.div
              variants={fastStagger}
              initial="hidden"
              animate="show"
              className="grid grid-cols-1 md:grid-cols-3 gap-6"
            >
              {result.plans.map(plan => {
                const isSelected = selectedPlan === plan.plan_name;
                return (
                  <motion.div
                    key={plan.plan_name}
                    variants={staggerItem}
                    onClick={() => setSelectedPlan(plan.plan_name)}
                    whileHover={{ y: -4 }}
                    className={`relative flex flex-col bg-white rounded-2xl border-2 cursor-pointer transition-colors duration-200 overflow-hidden ${
                      plan.is_popular ? 'border-[#2C6E35] shadow-md' : isSelected ? 'border-[#2C6E35]' : 'border-[#E5E8E5]'
                    }`}
                  >
                    {plan.is_popular && (
                      <div className="bg-[#2C6E35] text-white text-[10px] font-bold tracking-wider uppercase text-center py-1.5">Most Popular</div>
                    )}
                    <div className="p-6 flex flex-col flex-1">
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <h3 className="text-lg font-extrabold text-[#171A17]">{plan.plan_name}</h3>
                          <p className="text-xs text-[#9CA39C] mt-0.5">{plan.courier_name}</p>
                        </div>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-[#2C6E35] flex items-center justify-center shrink-0">
                            <Check size={11} className="text-white" strokeWidth={3} />
                          </div>
                        )}
                      </div>
                      <div className="mb-4">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-extrabold text-[#171A17]">₹{Math.round(plan.total).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="text-xs text-[#9CA39C] mt-0.5">incl. 18% GST</p>
                      </div>
                      <div className="flex items-center gap-2 bg-[#EAF5EB] rounded-lg px-3 py-2 mb-4">
                        <Clock size={13} className="text-[#2C6E35] shrink-0" />
                        <span className="text-xs font-semibold text-[#2C6E35]">{plan.estimated_days}</span>
                      </div>
                      <p className="text-sm text-[#6B716B] leading-relaxed mb-4 flex-1">{PLAN_DESCRIPTIONS[plan.plan_name] ?? plan.service_name}</p>
                      <ul className="space-y-2 mb-5">
                        {plan.features.slice(0, 4).map((f, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs">
                            {f.included ? <Check size={12} className="text-[#2C6E35] shrink-0 mt-0.5" strokeWidth={2.5} /> : <X size={12} className="text-[#D0D5D0] shrink-0 mt-0.5" />}
                            <span className={f.included ? 'text-[#6B716B]' : 'text-[#D0D5D0]'}>{f.text}</span>
                          </li>
                        ))}
                      </ul>
                      <Link
                        href={`/customise?plan=${plan.plan_name}&courier=${encodeURIComponent(plan.courier_name)}&service=${encodeURIComponent(plan.service_name)}&country=${encodeURIComponent(result.destination_country)}&weight=${result.actual_weight}&total=${Math.round(plan.total)}&days=${encodeURIComponent(plan.estimated_days)}`}
                        className={`w-full py-3 rounded-xl font-semibold text-sm text-center flex items-center justify-center gap-2 transition-all ${
                          plan.is_popular
                            ? 'bg-[#2C6E35] hover:bg-[#1A4A22] text-white'
                            : 'border border-[#E5E8E5] hover:border-[#2C6E35] hover:text-[#2C6E35] text-[#6B716B]'
                        }`}
                        onClick={e => e.stopPropagation()}
                      >
                        Book Now <ArrowRight size={14} />
                      </Link>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
            <p className="text-center text-xs text-[#9CA39C] mt-8">
              Chargeable weight: {result.chargeable_weight} kg · Rates effective today · Subject to fuel surcharge adjustments
            </p>
          </div>
        </section>
      )}

      {/* ── FEATURES (8 capabilities) ───────────────────────────────── */}
      <section className="bg-white py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <motion.div
            className="text-center mb-12"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <p className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">Platform Capabilities</p>
            <h2 className="text-3xl font-extrabold text-[#171A17] mb-3">Why choose UniEx?</h2>
            <p className="text-[#6B716B] text-sm max-w-xl mx-auto">18 years of international shipping expertise, now fully online — no agents, no delays.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {FEATURES.map(f => (
              <motion.div
                key={f.title}
                variants={staggerItem}
                whileHover={{ y: -4, boxShadow: '0 8px 24px rgba(44,110,53,0.09)' }}
                className="bg-white border border-[#E5E8E5] rounded-2xl p-6 transition-shadow cursor-default"
              >
                <div className="w-10 h-10 bg-[#EAF5EB] rounded-xl flex items-center justify-center mb-4">
                  <f.icon size={20} className="text-[#2C6E35]" strokeWidth={1.8} />
                </div>
                <h3 className="text-sm font-bold text-[#171A17] mb-1.5">{f.title}</h3>
                <p className="text-xs text-[#6B716B] leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── HOW IT WORKS (with image) ───────────────────────────────── */}
      <section className="bg-[#F8FAF8] py-20 border-y border-[#E5E8E5] overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">

            {/* Left: image */}
            <motion.div
              variants={slideLeft}
              initial="hidden"
              whileInView="show"
              viewport={VIEW_ONCE}
              className="relative"
            >
              <div className="rounded-2xl overflow-hidden shadow-lg">
                <Image
                  src="https://images.unsplash.com/photo-1601581875039-e899893d520c?w=800&q=75&auto=format"
                  alt="Warehouse package handling"
                  width={700}
                  height={480}
                  className="w-full h-[380px] object-cover"
                  loading="lazy"
                />
              </div>
              {/* badge */}
              <motion.div
                variants={fadeIn}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className="absolute -bottom-4 -right-4 hidden md:block bg-white rounded-2xl border border-[#E5E8E5] px-5 py-4 shadow-lg"
              >
                <p className="text-lg font-extrabold text-[#2C6E35]">3 min</p>
                <p className="text-xs text-[#6B716B]">Average booking time</p>
              </motion.div>
            </motion.div>

            {/* Right: steps */}
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              whileInView="show"
              viewport={VIEW_ONCE}
            >
              <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">Simple Process</motion.p>
              <motion.h2 variants={staggerItem} className="text-3xl font-extrabold text-[#171A17] mb-3">How It Works</motion.h2>
              <motion.p variants={staggerItem} className="text-[#6B716B] mb-10">Ship internationally in 4 simple steps — from quote to doorstep delivery.</motion.p>

              <div className="space-y-7">
                {HOW_IT_WORKS.map(step => (
                  <motion.div key={step.n} variants={staggerItem} className="flex gap-5">
                    <div className="w-10 h-10 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0 font-black text-[#2C6E35] text-sm">
                      {step.n}
                    </div>
                    <div>
                      <h3 className="font-bold text-[#171A17] mb-1">{step.title}</h3>
                      <p className="text-sm text-[#6B716B] leading-relaxed">{step.desc}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── LOGISTICS FLOW ──────────────────────────────────────────── */}
      <section className="bg-white py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <motion.div
            className="text-center mb-14"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <p className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">Logistics Network</p>
            <h2 className="text-3xl font-extrabold text-[#171A17] mb-3">Your shipment&apos;s journey</h2>
            <p className="text-[#6B716B] text-sm">From your hands to the destination — every step tracked and visible.</p>
          </motion.div>

          <motion.div
            className="flex flex-col md:flex-row items-center justify-between gap-6 md:gap-2"
            variants={staggerContainer}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {[
              { label: 'Pickup', sub: 'Your address, India', icon: Package, color: 'bg-[#EAF5EB]', text: 'text-[#2C6E35]' },
              { label: 'Origin Hub', sub: 'Courier processing', icon: BarChart3, color: 'bg-blue-50', text: 'text-blue-600' },
              { label: 'In Transit', sub: 'International flight', icon: Globe, color: 'bg-orange-50', text: 'text-orange-500' },
              { label: 'Customs', sub: 'Clearance', icon: Shield, color: 'bg-purple-50', text: 'text-purple-600' },
              { label: 'Delivered', sub: 'Destination address', icon: Check, color: 'bg-[#EAF5EB]', text: 'text-[#2C6E35]' },
            ].map((node, i, arr) => (
              <React.Fragment key={node.label}>
                <motion.div variants={staggerItem} className="flex flex-col items-center text-center">
                  <div className={`w-14 h-14 ${node.color} rounded-2xl flex items-center justify-center mb-3`}>
                    <node.icon size={22} className={node.text} strokeWidth={1.8} />
                  </div>
                  <p className="font-bold text-[#171A17] text-sm">{node.label}</p>
                  <p className="text-xs text-[#9CA39C] mt-0.5">{node.sub}</p>
                </motion.div>
                {i < arr.length - 1 && (
                  <motion.div
                    variants={fadeIn}
                    className="hidden md:flex items-center text-[#D0D5D0] flex-1 mx-1"
                  >
                    <div className="flex-1 border-t border-dashed border-[#D0D5D0]" />
                    <ArrowRight size={14} className="text-[#2C6E35] shrink-0" />
                  </motion.div>
                )}
              </React.Fragment>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── SOCIAL PROOF / IMAGE SECTION ────────────────────────────── */}
      <section className="bg-[#F8FAF8] py-20 border-y border-[#E5E8E5] overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">

            {/* Left: copy */}
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              whileInView="show"
              viewport={VIEW_ONCE}
            >
              <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">Trusted Partner</motion.p>
              <motion.h2 variants={staggerItem} className="text-3xl font-extrabold text-[#171A17] mb-4">
                Sending documents to a university abroad?
              </motion.h2>
              <motion.p variants={staggerItem} className="text-[#6B716B] leading-relaxed mb-6">
                Our University Express service is built for students. Send original transcripts, mark sheets, and SOPs to universities in the US, UK, Canada, Australia, and Europe — at up to 50% off standard courier rates.
              </motion.p>
              <motion.ul variants={staggerContainer} className="space-y-3 mb-8">
                {[
                  'Priority document handling — arrives first',
                  'Guaranteed delivery timelines with proof',
                  'University-accepted envelope & sealing',
                  'WhatsApp tracking at every step',
                ].map(pt => (
                  <motion.li key={pt} variants={staggerItem} className="flex items-start gap-3 text-sm text-[#6B716B]">
                    <div className="w-5 h-5 bg-[#EAF5EB] rounded-full flex items-center justify-center shrink-0 mt-0.5">
                      <Check size={11} className="text-[#2C6E35]" strokeWidth={3} />
                    </div>
                    {pt}
                  </motion.li>
                ))}
              </motion.ul>
              <motion.div variants={staggerItem}>
                <Link
                  href="/#rate-calculator"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-semibold px-6 py-3 rounded-xl text-sm transition-all hover:-translate-y-0.5 shadow-sm"
                >
                  Check Student Rates <ArrowRight size={14} />
                </Link>
              </motion.div>
            </motion.div>

            {/* Right: image */}
            <motion.div
              variants={slideRight}
              initial="hidden"
              whileInView="show"
              viewport={VIEW_ONCE}
            >
              <div className="rounded-2xl overflow-hidden shadow-lg">
                <Image
                  src="https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=700&q=75&auto=format"
                  alt="Student shipping academic documents internationally"
                  width={700}
                  height={480}
                  className="w-full h-[380px] object-cover"
                  loading="lazy"
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── CTA BANNER ──────────────────────────────────────────────── */}
      <motion.section
        className="bg-[#1A4A22] py-16 overflow-hidden relative"
        variants={fadeIn}
        initial="hidden"
        whileInView="show"
        viewport={VIEW_ONCE}
      >
        {/* Subtle background rings */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full border border-white/5" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full border border-white/5" />
        </div>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center relative z-10">
          <motion.h2
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
            className="text-2xl sm:text-3xl font-extrabold text-white mb-3"
          >
            Ready to ship your first parcel?
          </motion.h2>
          <motion.p
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
            className="text-green-300 text-sm mb-8 max-w-xl mx-auto"
          >
            Get an instant quote, book online, and we&apos;ll pick up from your door — anywhere in India.
          </motion.p>
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
            className="flex flex-col sm:flex-row gap-3 justify-center"
          >
            <motion.div variants={staggerItem}>
              <Link href="/#rate-calculator" className="inline-flex items-center justify-center gap-2 bg-white text-[#2C6E35] font-semibold px-6 py-3 rounded-xl text-sm hover:bg-green-50 transition-colors hover:-translate-y-0.5 hover:shadow-md">
                Get Instant Quote <ArrowRight size={15} />
              </Link>
            </motion.div>
            <motion.div variants={staggerItem}>
              <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 border border-white/30 text-white font-semibold px-6 py-3 rounded-xl text-sm hover:bg-white/10 transition-colors">
                WhatsApp Us
              </a>
            </motion.div>
          </motion.div>
        </div>
      </motion.section>

      <Footer />
    </div>
  );
}
