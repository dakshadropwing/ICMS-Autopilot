'use client';

import { useState } from 'react';
import { ChevronDown, Phone, Mail, MessageCircle, HelpCircle, Sparkles, Search, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { fadeUp, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';
import Image from 'next/image';

interface FAQItem {
  q: string;
  a: string;
  category: string;
}

const FAQS: FAQItem[] = [
  // Multi-Carrier Routing & Rates
  {
    category: 'Rates & Multi-Carrier Arbitrage',
    q: 'How does Shippy Soft calculate the lowest international shipping rate?',
    a: 'Shippy Soft executes automated multi-carrier tariff arbitrage across tier-1 carriers including DHL Express, FedEx Priority, UPS Saver, and Aramex. Our rate matrix compares chargeable weight (actual vs volumetric L×W×H/5000) against daily published fuel surcharges and flight capacity to offer guaranteed lowest all-inclusive net tariffs.',
  },
  {
    category: 'Rates & Multi-Carrier Arbitrage',
    q: 'Are there hidden destination surcharges or surprise billing?',
    a: 'Zero hidden surprises. The rate rendered on our calculator includes base air freight, current carrier fuel index, and applicable 18% GST. Standard destination customs duties and local import VAT are determined by destination government border authorities and billed according to local regulations.',
  },
  {
    category: 'Rates & Multi-Carrier Arbitrage',
    q: 'What payment modes are accepted on Shippy Soft?',
    a: 'We accept instant UPI (Google Pay, PhonePe, Paytm), corporate net banking, debit/credit cards (Visa, Mastercard, RuPay, Amex), and prepaid digital wallet balances. Commercial GST-compliant tax invoices with CSB-V export declarations are automatically generated upon booking confirmation.',
  },
  // Doorstep Dispatch & Pickup
  {
    category: 'Doorstep Pickup & Packaging',
    q: 'How does doorstep pickup work across Indian cities?',
    a: 'We offer free doorstep pickup across all major cities and PIN codes. Once your booking is verified, our field dispatch officer arrives with calibrated digital scales and mobile label printers. They verify the physical package weight and affix official carrier AWB barcode labels at your doorstep.',
  },
  {
    category: 'Doorstep Pickup & Packaging',
    q: 'Can I schedule same-day international dispatch?',
    a: 'Yes. Bookings confirmed prior to 1:00 PM IST qualify for same-day doorstep collection and direct transit to airport air cargo gateways (MAA, BOM, BLR, DEL) for evening international flight loading.',
  },
  {
    category: 'Doorstep Pickup & Packaging',
    q: 'Do you offer specialized packaging for university documents and electronics?',
    a: 'Yes. Our dispatch team provides tamper-evident waterproof document pouches for university transcripts, I-20s, and WES dossiers. Fragile items and industrial samples receive multi-layer bubble cushioning and reinforced double-wall corrugated packing.',
  },
  // Live Tracking & Milestones
  {
    category: 'Tracking & Telemetry',
    q: 'How do I monitor my shipment in real time?',
    a: 'Enter your Air Waybill (AWB) number on our Track Shipment page for sub-minute telemetry updates. You also receive proactive WhatsApp milestone alerts when your parcel departs origin airport, clears destination customs, and enters the final delivery vehicle.',
  },
  {
    category: 'Tracking & Telemetry',
    q: 'What do the lifecycle status codes mean?',
    a: '1. Booking Confirmed: Registered in system with assigned corridor. 2. Pickup Scheduled: Field executive assigned. 3. Picked Up: Weighed and verified. 4. Uplink Dispatch: Loaded onto direct international flight. 5. Customs Clearance: Destination border regulatory scan. 6. Out for Delivery: Local courier van dispatch. 7. Delivered: Secure sign-off complete.',
  },
  // Customs & CSB-V Automation
  {
    category: 'Customs & CSB-V Compliance',
    q: 'How does automated CSB-V customs filing work for exporters?',
    a: 'Shippy Soft automatically compiles required Harmonized System (HS) codes, commercial invoices, and exporter IEC credentials into compliant electronic shipping bills (CSB-V) submitted directly through Indian Customs EDI, enabling claimable GST refunds and zero paper delays.',
  },
  {
    category: 'Customs & CSB-V Compliance',
    q: 'What documents are required for university student shipments?',
    a: 'For university dockets, only sender and university destination addresses with student identification copy are required. Flat 30% academic discounts are automatically applied with code STUDENT30.',
  },
];

const CATEGORIES = [
  'Rates & Multi-Carrier Arbitrage',
  'Doorstep Pickup & Packaging',
  'Tracking & Telemetry',
  'Customs & CSB-V Compliance',
];

export default function FAQPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [searchQ, setSearchQ] = useState('');
  const [visibleCount, setVisibleCount] = useState(6);

  const filtered = FAQS.filter((f) => {
    const matchCat = activeCategory === 'All' || f.category === activeCategory;
    const matchSearch = !searchQ || f.q.toLowerCase().includes(searchQ.toLowerCase()) || f.a.toLowerCase().includes(searchQ.toLowerCase());
    return matchCat && matchSearch;
  });

  const displayedFaqs = filtered.slice(0, visibleCount);

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-blue-600 selection:text-white">
      {/* ── HERO ─────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[#071328] pb-24 pt-16 text-white lg:pt-20">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#1E40AF40,transparent_50%),radial-gradient(circle_at_80%_80%,#F59E0B20,transparent_50%)]" />

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.div variants={staggerItem} className="inline-flex items-center gap-2 rounded-full bg-blue-500/10 border border-blue-400/30 px-4 py-1.5 mb-6 backdrop-blur-md">
              <Sparkles size={13} className="text-amber-400" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Shippy Soft Knowledge Base</span>
            </motion.div>
            
            <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight mb-6 font-display">
              Frequently Asked <span className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">Questions</span>
            </motion.h1>

            <motion.p variants={staggerItem} className="mx-auto mb-10 max-w-2xl text-base sm:text-lg font-normal text-blue-100/80 leading-relaxed">
              Everything you need to know regarding multi-carrier arbitrage, doorstep dispatch, customs compliance, and real-time tracking with Shippy Soft.
            </motion.p>

            {/* Search Input */}
            <motion.div variants={staggerItem} className="group relative mx-auto max-w-xl">
              <div className="relative">
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => {
                    setSearchQ(e.target.value);
                    setVisibleCount(6);
                    setOpenIdx(null);
                  }}
                  placeholder="Search freight rates, customs, pickup rules..."
                  className="w-full rounded-2xl border-2 border-blue-400/30 bg-white py-4 pl-6 pr-12 text-sm sm:text-base font-semibold text-slate-900 shadow-xl placeholder-slate-400 focus:border-amber-400 focus:outline-none focus:ring-4 focus:ring-amber-400/20"
                />
                <div className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <Search size={18} />
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── CONTENT CONTAINER ────────────────────────────────────── */}
      <div id="faq-results" className="max-w-4xl mx-auto px-4 py-12 -mt-12 relative z-20">
        {/* Category Filter Pills */}
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="flex flex-wrap justify-center gap-2 mb-8 bg-white p-3 rounded-3xl shadow-xl border border-slate-200/80">
          {['All', ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => { setActiveCategory(cat); setOpenIdx(null); setVisibleCount(6); }}
              className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                activeCategory === cat
                  ? 'bg-blue-600 text-amber-300 shadow-md'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </motion.div>

        {/* Results count */}
        {searchQ && (
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider text-center mb-6">
            Found {filtered.length} matching result{filtered.length !== 1 ? 's' : ''}
          </p>
        )}

        {/* Accordions */}
        <div className="space-y-4">
          {displayedFaqs.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div
                key={faq.q}
                className="bg-white rounded-3xl border border-slate-200/80 shadow-xs hover:border-blue-300 transition-all overflow-hidden"
              >
                <button
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between p-6 text-left cursor-pointer transition-colors hover:bg-slate-50/50"
                >
                  <span className="text-base font-bold text-slate-900 pr-4 leading-snug">{faq.q}</span>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform ${isOpen ? 'rotate-180 bg-blue-600 text-amber-400' : 'bg-slate-100 text-slate-500'}`}>
                    <ChevronDown size={18} strokeWidth={2.5} />
                  </div>
                </button>
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="border-t border-slate-100 px-6 pb-6 pt-4 text-sm text-slate-600 leading-relaxed bg-slate-50/40"
                    >
                      {faq.a}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        {/* Load More */}
        {visibleCount < filtered.length && (
          <div className="text-center mt-8">
            <button
              onClick={() => setVisibleCount((prev) => prev + 6)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
            >
              Load More FAQs
            </button>
          </div>
        )}

        {/* Support Help Banner */}
        <div className="mt-14 rounded-3xl bg-gradient-to-r from-blue-900 to-indigo-950 p-8 text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl">
          <div>
            <h3 className="text-xl font-bold font-display">Still have questions regarding your route?</h3>
            <p className="text-sm text-blue-200/80 mt-1">Our dispatch team is ready to analyze your parcel dimensions and requirements.</p>
          </div>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shrink-0 transition-all shadow-md"
          >
            Ask Operations Desk <ArrowRight size={15} strokeWidth={2.5} />
          </Link>
        </div>
      </div>

      <Footer />
    </div>
  );
}
