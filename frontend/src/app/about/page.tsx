'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Zap, Truck, Package, DollarSign, GraduationCap, Globe, Settings, HeadphonesIcon, FileCheck, MonitorSmartphone, ArrowRight, CheckCircle2, Award } from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, slideRight, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const STATS = [
  { val: '18+', label: 'Years in Industry', detail: 'Serving Chennai & India since 2006' },
  { val: '50,000+', label: 'Shipments Delivered', detail: '100% Doorstep delivery record' },
  { val: '220+', label: 'Global Destinations', detail: 'Direct DHL, FedEx, UPS routes' },
  { val: '4.9 / 5', label: 'Customer Rating', detail: 'Over 12,000+ verified reviews' },
];

const TEAMS = [
  { name: 'Operations Team', role: 'International Logistics & Dispatch', Icon: Settings },
  { name: 'Customer Success', role: '24/7 WhatsApp & Ticket Support', Icon: HeadphonesIcon },
  { name: 'Customs Team', role: 'CSB-V Compliance & Airport Clearance', Icon: FileCheck },
  { name: 'Tech Team', role: 'Rate Engine & Live AWB Tracking', Icon: MonitorSmartphone },
];

const VALUES = [
  { Icon: Zap, title: 'Instant Live Pricing', desc: 'Get live rates from DHL, FedEx, UPS & Aramex in under 30 seconds — no calls, no delays.' },
  { Icon: Truck, title: 'Free Doorstep Pickup', desc: 'Our executive comes directly to your home or office with portable weighing scales.' },
  { Icon: Package, title: 'Real-Time AWB Tracking', desc: 'Track your shipment live at every milestone — from pickup to airport customs to final delivery.' },
  { Icon: DollarSign, title: 'Transparent All-Inclusive Rates', desc: 'What you see is what you pay. Base rate + fuel surcharge + 18% GST — zero hidden surprises.' },
  { Icon: GraduationCap, title: 'University Express', desc: 'Special discounted rates for students sending transcripts and I-20 forms to universities abroad.' },
  { Icon: Globe, title: '220+ Countries', desc: 'Seamless door-to-door delivery across all major international destinations worldwide.' },
];

const MILESTONES = [
  { year: '2006', title: 'Founded in Chennai', desc: 'Started as an express courier service point in Chennai serving local families and exporters.' },
  { year: '2010', title: 'Authorized DHL Service Point', desc: 'Expanded direct carrier agreements with DHL Express for daily flight loads.' },
  { year: '2015', title: 'Multi-Courier Tariff Engine', desc: 'Added FedEx, UPS, and Aramex master rate cards to offer direct price comparisons.' },
  { year: '2020', title: 'University Express Program', desc: 'Launched dedicated document packaging and 50% discounted tariffs for study-abroad students.' },
  { year: '2026', title: 'Full Digital Platform', desc: 'Launched full-stack web and mobile platform with instant rate calculations and automated CSB-V filing.' },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white font-sans selection:bg-[#2C6E35] selection:text-white">
      
      {/* ── HERO SECTION ─────────────────────────────────────────── */}
      <section className="bg-gradient-to-b from-[#0F2B13] via-[#163D1C] to-[#1D4F24] text-white border-b border-[#E1E6E1] overflow-hidden py-16 lg:py-24 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            
            <motion.div className="lg:col-span-7" variants={staggerContainer} initial="hidden" animate="show">
              <motion.div variants={staggerItem}>
                <span className="inline-flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-widest px-4 py-1.5 rounded-full mb-5 shadow-inner">
                  <Award size={14} className="text-amber-300" />
                  Established 2006 · Chennai, India
                </span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl lg:text-[3.5rem] font-black text-white leading-[1.06] tracking-tight mb-5">
                India&apos;s Trusted<br />
                <span className="bg-gradient-to-r from-emerald-300 via-amber-200 to-emerald-100 bg-clip-text text-transparent">
                  International Courier Partner.
                </span>
              </motion.h1>

              <motion.p variants={staggerItem} className="text-emerald-100/85 text-base sm:text-lg leading-relaxed mb-8 font-normal max-w-xl">
                Connecting businesses, students, and families across 220+ countries with transparent live pricing, real-time tracking, and zero hidden costs — for over 18 years.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="/#calculator-block"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-extrabold px-7 py-4 rounded-2xl text-sm transition-all shadow-md hover:-translate-y-0.5"
                >
                  Get Instant Rate Quote <ArrowRight size={15} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-white/30 hover:border-white text-white font-bold px-6 py-4 rounded-2xl text-sm transition-all bg-white/5 hover:bg-white/10"
                >
                  Contact Our Support Team
                </Link>
              </motion.div>
            </motion.div>

            <motion.div variants={slideRight} initial="hidden" animate="show" className="lg:col-span-5 hidden lg:block">
              <div className="rounded-3xl overflow-hidden shadow-2xl border-2 border-white/20 relative h-[400px]">
                <Image
                  src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&q=80&auto=format&fit=crop"
                  alt="International Logistics Hub Operations"
                  fill
                  className="object-cover"
                  priority
                />
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── STATS SECTION ─────────────────────────────────────────── */}
      <section className="py-14 bg-white border-b border-[#E1E6E1]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {STATS.map(s => (
              <div key={s.label} className="bg-[#F9FBF9] p-6 rounded-2xl border border-[#CBD2CB] text-center">
                <p className="text-3xl font-black text-[#2C6E35] mb-1">{s.val}</p>
                <p className="text-xs font-bold text-[#171A17] mb-0.5">{s.label}</p>
                <p className="text-[11px] text-[#565C56]">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CORE VALUES ────────────────────────────────────────────── */}
      <section className="py-16 bg-[#F9FBF9] border-b border-[#E1E6E1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-[11px] font-extrabold text-[#2C6E35] uppercase tracking-[0.16em] bg-[#EAF5EB] px-3.5 py-1 rounded-full border border-[#C6E6C9]">
              Our Core Principles
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-[#171A17] mt-3 mb-2 tracking-tight">
              Why Customers Rely on UniEx
            </h2>
            <p className="text-[#565C56] text-sm">Built on transparency, speed, and dedicated customer support.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {VALUES.map((val) => (
              <div key={val.title} className="bg-white p-6 rounded-2xl border border-[#CBD2CB] shadow-xs">
                <div className="w-10 h-10 rounded-xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center font-bold mb-4">
                  <val.Icon size={20} />
                </div>
                <h3 className="text-base font-extrabold text-[#171A17] mb-2">{val.title}</h3>
                <p className="text-xs text-[#565C56] leading-relaxed font-normal">{val.desc}</p>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ── MILESTONES TIMELINE ────────────────────────────────────── */}
      <section className="py-16 bg-white border-b border-[#E1E6E1]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-black text-[#171A17] mb-2 tracking-tight">Our 18-Year Journey</h2>
            <p className="text-[#565C56] text-sm">From a local Chennai storefront to a full digital international courier platform.</p>
          </div>

          <div className="space-y-6">
            {MILESTONES.map((m) => (
              <div key={m.year} className="flex gap-6 items-start bg-[#F9FBF9] p-6 rounded-2xl border border-[#CBD2CB]">
                <span className="text-xl font-black text-[#2C6E35] bg-[#EAF5EB] px-4 py-2 rounded-xl shrink-0">
                  {m.year}
                </span>
                <div>
                  <h4 className="text-base font-bold text-[#171A17] mb-1">{m.title}</h4>
                  <p className="text-xs text-[#565C56] leading-relaxed">{m.desc}</p>
                </div>
              </div>
            ))}
          </div>

        </div>
      </section>

      <Footer />
    </div>
  );
}
