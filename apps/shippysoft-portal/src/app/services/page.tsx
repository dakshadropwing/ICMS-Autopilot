'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Plane, GraduationCap, ShoppingCart, Weight,
  Check, ArrowRight, Clock, Shield, Zap,
  CheckCircle2, Phone, Search, ClipboardList, DoorOpen, MapPin,
  Sparkles, Layers, ShieldCheck, Box
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, VIEW_ONCE } from '@/lib/motion';

const SERVICES = [
  {
    id: 'express',
    Icon: Plane,
    tag: 'Algorithmic Rate Arbitrage',
    tagColor: 'bg-amber-400 text-slate-950 font-bold',
    title: 'Autonomous Multi-Carrier Air Express',
    shortTitle: 'Worldwide Air Express',
    subtitle: '220+ Countries via Tier-1 Global Air Gateways',
    desc: 'Simultaneous multi-carrier routing that executes automated price and transit-time arbitrage across leading carriers (DHL, FedEx, UPS, Aramex). Guaranteed daily direct flights with full chain-of-custody tracking.',
    image: '/images/express_air_cargo.jpg',
    accent: 'from-blue-600 to-indigo-900',
    features: [
      { icon: Zap,   text: 'Sub-minute multi-carrier tariff bidding' },
      { icon: Clock, text: '2–4 day priority air corridor delivery' },
      { icon: Check, text: 'Digital weight-verified doorstep pickup' },
      { icon: Shield,text: 'Automated CSB-V EDI export documentation' },
    ],
    highlights: ['DHL Express Priority', 'FedEx International First', 'UPS Worldwide Saver', 'Aramex Direct Air'],
    cta: 'Calculate Live Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    id: 'student',
    Icon: GraduationCap,
    tag: '30% Academic Concession',
    tagColor: 'bg-blue-600 text-white font-bold',
    title: 'University Express & Academic Corridor',
    shortTitle: 'University Express',
    subtitle: 'Priority Admissions & Student Transcripts Desk',
    desc: 'Dedicated document security pouches for university transcripts, WES validations, I-20 dockets, and academic test credentials. Features direct registrar delivery confirmation with flat 30% savings via code STUDENT30.',
    image: '/images/travel_baggage_packing.jpg',
    accent: 'from-blue-700 to-slate-900',
    features: [
      { icon: Zap,   text: 'Instant 30% discount with STUDENT30' },
      { icon: Clock, text: 'Priority academic desk handover' },
      { icon: Check, text: 'Tamper-evident waterproof packaging' },
      { icon: Shield,text: 'Live WhatsApp & SMS milestone notifications' },
    ],
    highlights: ['Official Transcripts', 'I-20 Admission Packs', 'SOPs & Recommendation Letters', 'WES Evaluations'],
    cta: 'Book Academic Shipment',
    ctaHref: '/book?category=Document%20%26%20Parcels&promo=STUDENT30',
  },
  {
    id: 'customs',
    Icon: ShoppingCart,
    tag: 'Instant CSB-V Generation',
    tagColor: 'bg-amber-100 text-amber-900 font-bold border border-amber-300',
    title: 'Cross-Border E-Commerce & B2B Exports',
    shortTitle: 'E-Commerce & B2B Exports',
    subtitle: 'End-to-End Customs Automation for Global Sellers',
    desc: 'Scale online sales from India to North America, Europe, UAE, and APAC. Automatic generation of compliant commercial invoices, CSB-V export declarations, and bulk manifest syncing for Shopify, Etsy, and Amazon sellers.',
    image: '/images/customs_documentation.jpg',
    accent: 'from-blue-800 to-slate-950',
    features: [
      { icon: Zap,   text: 'Commercial volume tariff tiers' },
      { icon: Clock, text: 'One-click automated CSB-V EDI filing' },
      { icon: Check, text: 'Automated proforma invoice generator' },
      { icon: Shield,text: 'Dedicated enterprise logistics manager' },
    ],
    highlights: ['Shopify Global Stores', 'Amazon FBA Inbound', 'Etsy Craft Exporters', 'B2B Trade Samples'],
    cta: 'Connect with B2B Desk',
    ctaHref: '/contact',
  },
  {
    id: 'pickup',
    Icon: Weight,
    tag: 'Up to 70% Baggage Savings',
    tagColor: 'bg-blue-100 text-blue-900 font-bold border border-blue-200',
    title: 'Commercial Freight & Excess Baggage',
    shortTitle: 'Freight & Excess Baggage',
    subtitle: 'Heavy Cargo & Palletized Air Shipments (25kg+)',
    desc: 'Avoid punitive airline excess baggage rates. Our heavy freight service offers specialized vacuum-compression packaging, air freight cargo space allocation, and customs clearance for shipments up to 5,000 kg.',
    image: '/images/doorstep_delivery.jpg',
    accent: 'from-slate-800 to-blue-950',
    features: [
      { icon: Zap,   text: 'Consolidated air cargo space bookings' },
      { icon: Clock, text: 'Vacuum-sealed volume compression' },
      { icon: Check, text: 'Full transit marine & cargo insurance' },
      { icon: Shield,text: 'Airport terminal customs clearance included' },
    ],
    highlights: ['Student Relocation Baggage', 'Industrial Hardware Samples', 'Exhibition Displays', 'Palletized Cargo'],
    cta: 'Request Freight Quote',
    ctaHref: '/contact',
  },
];

const STEPS = [
  { Icon: Search,       step: '01', title: 'Algorithmic Rate Query', desc: 'Input weight & destination. Our engine bids across global carriers in under 4ms.' },
  { Icon: ClipboardList,step: '02', title: 'Instant Booking & CSB-V', desc: 'Secure doorstep slot and auto-generate compliant digital export paperwork.' },
  { Icon: DoorOpen,     step: '03', title: 'Digital Weight Pickup',   desc: 'Uniformed courier executive weighs, verifies, and labels at your doorstep.' },
  { Icon: MapPin,       step: '04', title: 'Live Satellite Tracking', desc: 'Sub-minute status alerts from origin hub departure to final delivery scan.' },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen font-sans selection:bg-blue-600 selection:text-white">

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section className="relative bg-[#071328] text-white overflow-hidden py-16 lg:py-24">
        {/* Glow ambient background */}
        <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_25%_25%,#1E40AF40,transparent_50%),radial-gradient(circle_at_75%_75%,#F59E0B20,transparent_50%)]" />
        <div className="absolute inset-0 z-0 opacity-15 bg-[linear-gradient(to_right,#ffffff10_1px,transparent_1px),linear-gradient(to_bottom,#ffffff10_1px,transparent_1px)] bg-[size:40px_40px]" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            className="max-w-3xl"
          >
            <motion.div variants={staggerItem}>
              <span className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-400/30 text-amber-400 text-xs font-semibold uppercase tracking-wider px-4 py-1.5 rounded-full mb-6 backdrop-blur-md">
                <Sparkles size={13} className="text-amber-400" />
                Next-Gen Freight Orchestration · 220+ Countries
              </span>
            </motion.div>

            <motion.h1
              variants={staggerItem}
              className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight mb-6 text-white font-display"
            >
              Enterprise Logistics.<br />
              <span className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">
                Optimized by Intelligence.
              </span>
            </motion.h1>

            <motion.p variants={staggerItem} className="text-blue-100/80 text-base sm:text-lg leading-relaxed mb-8 max-w-2xl">
              From mission-critical student dossiers and e-commerce bulk exports to commercial heavy air cargo — Shippy Soft delivers algorithmic rate supremacy, automated customs, and doorstep pickup.
            </motion.p>

            <motion.div variants={staggerItem} className="flex flex-wrap gap-4">
              <Link
                href="/#rate-calculator"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all shadow-lg hover:shadow-amber-400/20 shadow-amber-500/10"
              >
                Launch Rate Calculator <ArrowRight size={16} strokeWidth={2.5} />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-semibold border border-blue-400/30 hover:border-blue-300 text-white transition-all bg-blue-900/30 hover:bg-blue-800/40 backdrop-blur-md"
              >
                <Phone size={15} /> Talk to Freight Specialist
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── STICKY SERVICE TABS ───────────────────────────────────────── */}
      <div className="sticky top-[56px] z-30 bg-white/95 backdrop-blur-lg border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-3">
            {SERVICES.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-semibold text-slate-700 hover:text-blue-600 hover:bg-blue-50/80 whitespace-nowrap transition-all shrink-0 border border-transparent hover:border-blue-200"
              >
                <s.Icon size={16} strokeWidth={2.2} className="text-blue-600" />
                {s.shortTitle}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* ── SERVICE SECTIONS ─────────────────────────────────────────── */}
      <div className="bg-slate-50/70">
        {SERVICES.map((srv, idx) => (
          <section
            key={srv.id}
            id={srv.id}
            className="scroll-mt-28 border-b border-slate-200/80 last:border-0"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
              <motion.div
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className={`grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center ${idx % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''}`}
              >

                {/* Visual Card */}
                <div className="relative h-80 sm:h-[420px] rounded-3xl overflow-hidden shadow-2xl border border-slate-200">
                  <Image
                    src={srv.image}
                    alt={srv.title}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover"
                  />
                  <div className={`absolute inset-0 bg-gradient-to-tr ${srv.accent} opacity-35`} />
                  
                  {/* Tag overlay */}
                  <div className="absolute top-5 left-5">
                    <span className={`text-xs px-4 py-1.5 rounded-full shadow-md ${srv.tagColor}`}>
                      {srv.tag}
                    </span>
                  </div>

                  {/* Highlights telemetry strip */}
                  <div className="absolute bottom-0 left-0 right-0 bg-slate-950/80 backdrop-blur-md px-6 py-4 border-t border-white/10">
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {srv.highlights.map((h) => (
                        <span key={h} className="text-xs font-semibold text-amber-300">✦ {h}</span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Content Details */}
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="text-[11px] font-bold text-blue-700 bg-blue-100/70 border border-blue-200 px-3.5 py-1 rounded-full uppercase tracking-wider font-mono">
                      CORRIDOR {String(idx + 1).padStart(2, '0')}
                    </span>
                    <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">{srv.subtitle}</p>
                  </div>

                  <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight mb-4 leading-tight font-display">
                    {srv.title}
                  </h2>

                  <p className="text-slate-600 text-base leading-relaxed mb-8">
                    {srv.desc}
                  </p>

                  {/* Feature grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-8">
                    {srv.features.map(({ icon: FIcon, text }) => (
                      <div key={text} className="flex items-center gap-3 bg-white rounded-2xl px-4 py-3.5 border border-slate-200/80 shadow-2xs">
                        <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100">
                          <FIcon size={16} strokeWidth={2.5} />
                        </div>
                        <span className="text-xs font-semibold text-slate-800 leading-snug">{text}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-4 items-center">
                    <Link
                      href={srv.ctaHref}
                      className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white transition-all shadow-md hover:shadow-blue-600/25"
                    >
                      {srv.cta} <ArrowRight size={15} strokeWidth={2.5} />
                    </Link>
                    <Link
                      href="/track"
                      className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-blue-700 px-4 py-2 transition-colors"
                    >
                      Check Route SLAs
                    </Link>
                  </div>
                </div>

              </motion.div>
            </div>
          </section>
        ))}
      </div>

      {/* ── 4-STEP LOGISTICS CIRCUIT ─────────────────────────────────── */}
      <section className="bg-white border-t border-slate-100 py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider bg-blue-100/70 px-4 py-1.5 rounded-full border border-blue-200">
              Operational Architecture
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-4 mb-2 tracking-tight font-display">
              How Shippy Soft Delivers Globally
            </h2>
            <p className="text-slate-600 text-sm">Four automated stages connecting your doorstep to international air gateways.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {STEPS.map((step) => (
              <div
                key={step.step}
                className="bg-slate-50/70 rounded-3xl p-7 border border-slate-200/80 hover:border-blue-300 hover:bg-white hover:shadow-xl transition-all relative group"
              >
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 rounded-2xl bg-blue-600 text-amber-400 flex items-center justify-center font-bold shadow-md">
                    <step.Icon size={22} strokeWidth={2.2} />
                  </div>
                  <span className="text-2xl font-black text-slate-300 font-mono group-hover:text-amber-400 transition-colors">
                    {step.step}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-2">{step.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────────────── */}
      <section className="bg-[#071328] py-16 text-center text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,#1E40AF30,transparent_60%)] pointer-events-none" />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 relative z-10">
          <h2 className="text-3xl sm:text-4xl font-extrabold mb-4 tracking-tight font-display">
            Ship with Algorithmic Speed Today.
          </h2>
          <p className="text-blue-100/75 text-base mb-8">
            Experience guaranteed lowest live air freight tariffs with automatic doorstep pickup and instant customs filing.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              href="/#rate-calculator"
              className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl text-base font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all shadow-xl shadow-amber-500/10"
            >
              Get Instant Rate Quote <ArrowRight size={18} strokeWidth={2.5} />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl text-base font-semibold border border-blue-400/30 hover:border-blue-300 text-white transition-all bg-blue-900/30 hover:bg-blue-800/40 backdrop-blur-md"
            >
              Contact Operations Desk
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
