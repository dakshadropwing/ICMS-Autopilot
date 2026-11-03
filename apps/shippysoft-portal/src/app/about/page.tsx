'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  Zap, Truck, Package, DollarSign, GraduationCap, Globe,
  Settings, HeadphonesIcon, FileCheck, MonitorSmartphone,
  ArrowRight, CheckCircle2, Award,
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const STATS = [
  { val: '18+',     label: 'Years in Industry',     detail: 'Serving Chennai & India since 2006' },
  { val: '50,000+', label: 'Shipments Delivered',   detail: '100% doorstep delivery record' },
  { val: '220+',    label: 'Global Destinations',   detail: 'Direct DHL, FedEx, UPS routes' },
  { val: '4.9 / 5', label: 'Customer Rating',       detail: 'Over 12,000+ verified reviews' },
];

const VALUES = [
  { Icon: Zap,           title: 'Instant Live Pricing',         desc: 'Live rates from DHL, FedEx, UPS & Aramex in under 30 seconds — no calls, no delays.' },
  { Icon: Truck,         title: 'Free Doorstep Pickup',         desc: 'Our executive comes to your home or office with portable weighing scales.' },
  { Icon: Package,       title: 'Real-Time AWB Tracking',       desc: 'Track every milestone — from pickup to airport customs to final delivery.' },
  { Icon: DollarSign,    title: 'Transparent All-Inclusive Rates', desc: 'Base rate + fuel surcharge + 18% GST. What you see is what you pay.' },
  { Icon: GraduationCap, title: 'University Express',           desc: 'Special discounted rates for students sending transcripts and I-20 forms abroad.' },
  { Icon: Globe,         title: '220+ Countries',               desc: 'Seamless door-to-door delivery across all major international destinations.' },
];

const MILESTONES = [
  { year: '2006', title: 'Founded in Chennai',          desc: 'Started as an express courier service point in Chennai serving local families and exporters.' },
  { year: '2010', title: 'Authorized DHL Service Point', desc: 'Expanded direct carrier agreements with DHL Express for daily flight loads.' },
  { year: '2015', title: 'Multi-Courier Tariff Engine',  desc: 'Added FedEx, UPS, and Aramex master rate cards to offer direct price comparisons.' },
  { year: '2020', title: 'University Express Program',   desc: 'Launched dedicated document packaging and 50% discounted tariffs for study-abroad students.' },
  { year: '2026', title: 'Full Digital Platform',        desc: 'Launched full-stack web platform with instant rate calculations and automated CSB-V filing.' },
];

const TEAMS = [
  { name: 'Operations Team',  role: 'International Logistics & Dispatch',   Icon: Settings },
  { name: 'Customer Success', role: '24/7 WhatsApp & Ticket Support',        Icon: HeadphonesIcon },
  { name: 'Customs Team',     role: 'CSB-V Compliance & Airport Clearance',  Icon: FileCheck },
  { name: 'Tech Team',        role: 'Rate Engine & Live AWB Tracking',       Icon: MonitorSmartphone },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen font-sans selection:bg-brand selection:text-white">

      {/* ── HERO ──────────────────────────────────────────────────── */}
      <section className="relative bg-[#0A1D0D] text-white overflow-hidden py-14 lg:py-20 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 z-0">
          <Image
            src="/images/about_logistics_hub.jpg"
            alt="UniEx Logistics Hub"
            fill
            sizes="100vw"
            className="object-cover opacity-25"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/80 to-transparent" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">

            <motion.div
              className="lg:col-span-7"
              variants={staggerContainer}
              initial="hidden"
              animate="show"
            >
              <motion.div variants={staggerItem}>
                <span className="inline-flex items-center gap-2 bg-white/10 border border-white/20 text-emerald-300 text-xs font-medium uppercase tracking-widest px-4 py-1.5 rounded-full mb-5">
                  <Award size={13} className="text-emerald-300" />
                  Established 2006 · Chennai, India
                </span>
              </motion.div>

              <motion.h1
                variants={staggerItem}
                className="text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.05] tracking-tight mb-5 text-white"
              >
                India&apos;s Trusted<br />
                <span className="text-[var(--accent-gold)]">International Courier Partner.</span>
              </motion.h1>

              <motion.p variants={staggerItem} className="text-emerald-100/80 text-base sm:text-lg leading-relaxed mb-8 max-w-xl">
                Connecting businesses, students, and families across 220+ countries with transparent live pricing, real-time tracking, and zero hidden costs — for over 18 years.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link href="/#rate-calculator" className="btn-primary shadow-lg">
                  Get Instant Rate Quote <ArrowRight size={15} strokeWidth={2.5} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-white/30 hover:border-white/60 text-white font-medium px-6 py-3 rounded-xl text-sm transition-all bg-white/5 hover:bg-white/10"
                >
                  Contact Our Team
                </Link>
              </motion.div>
            </motion.div>

            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="show"
              className="lg:col-span-5 hidden lg:block"
            >
              <div className="relative h-[400px] rounded-3xl overflow-hidden border border-white/20 shadow-2xl">
                <Image
                  src="/images/about_logistics_hub.jpg"
                  alt="UniEx International Logistics Hub"
                  fill
                  sizes="40vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 bg-black/50 backdrop-blur-md p-4 rounded-2xl border border-white/20">
                  <p className="text-xs font-medium text-emerald-300 uppercase tracking-widest">Chennai Hub</p>
                  <p className="text-sm font-medium text-white">Daily Departures from MAA · BOM · DEL</p>
                </div>
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── STATS ──────────────────────────────────────────────────── */}
      <section className="bg-white border-b border-gray-100 py-12 fx fx-dots">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <motion.div
            className="grid grid-cols-2 md:grid-cols-4 gap-4"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {STATS.map((s) => (
              <motion.div
                key={s.label}
                variants={staggerItem}
                className="min-w-0 text-center p-4 sm:p-6 rounded-2xl border border-gray-100 bg-[#F9FBF9] hover:border-brand/30 hover:shadow-md transition-all"
              >
                <p className="text-2xl sm:text-3xl font-semibold text-brand tracking-tight mb-1">{s.val}</p>
                <p className="text-xs font-medium text-ink mb-0.5">{s.label}</p>
                <p className="text-[11px] text-ink-soft font-normal">{s.detail}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── CORE VALUES ────────────────────────────────────────────── */}
      <section className="bg-[var(--bg-alt)] border-b border-gray-100 py-14 fx fx-mesh fx-edge-top">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-2xl mx-auto mb-10"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-medium text-brand uppercase tracking-widest bg-brand-light px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Our Core Principles
            </span>
            <h2 className="text-3xl sm:text-4xl font-medium text-ink mt-4 mb-2 tracking-tight">
              Why Customers Rely on UniEx
            </h2>
            <p className="text-ink-soft text-sm">Built on transparency, speed, and dedicated customer support.</p>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {VALUES.map((val) => (
              <motion.div
                key={val.title}
                variants={staggerItem}
                whileHover={{ y: -4 }}
                className="card rounded-2xl p-7 transition-all"
              >
                <div className="w-11 h-11 rounded-2xl bg-brand-light text-brand flex items-center justify-center mb-4 shadow-sm">
                  <val.Icon size={20} strokeWidth={2.25} />
                </div>
                <h3 className="text-base font-medium text-ink mb-2">{val.title}</h3>
                <p className="text-sm text-ink-soft leading-relaxed">{val.desc}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── MILESTONES ─────────────────────────────────────────────── */}
      <section className="bg-white border-b border-gray-100 py-14 fx fx-weave">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">

          <motion.div
            className="text-center max-w-xl mx-auto mb-10"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-medium text-brand uppercase tracking-widest bg-brand-light px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Our Journey
            </span>
            <h2 className="text-3xl sm:text-4xl font-medium text-ink mt-4 mb-2 tracking-tight">
              18 Years of Growth
            </h2>
            <p className="text-ink-soft text-sm">From a local Chennai storefront to a full digital international courier platform.</p>
          </motion.div>

          <motion.div
            className="relative"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {/* Vertical connector line */}
            <div className="absolute left-[31px] top-10 bottom-10 w-0.5 bg-gradient-to-b from-brand via-brand/50 to-brand/10 hidden sm:block" aria-hidden="true" />

            <div className="space-y-6">
              {MILESTONES.map((m, i) => (
                <motion.div
                  key={m.year}
                  variants={staggerItem}
                  className="flex items-start gap-5"
                >
                  {/* Year bubble */}
                  <div className="relative shrink-0 flex flex-col items-center">
                    <span className="w-16 h-16 rounded-full bg-brand text-white text-base font-semibold flex items-center justify-center shadow-md border-4 border-white z-10 relative">
                      {m.year.slice(2)}
                    </span>
                  </div>
                  {/* Content */}
                  <div className="flex-1 rounded-2xl border border-gray-100 bg-[#F9FBF9] p-5 hover:border-brand/30 hover:shadow-md transition-all mt-3">
                    <p className="text-[10px] font-medium text-brand uppercase tracking-widest mb-1">{m.year}</p>
                    <h4 className="text-sm font-medium text-ink mb-1">{m.title}</h4>
                    <p className="text-xs text-ink-soft leading-relaxed">{m.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>

        </div>
      </section>

      {/* ── TEAM ───────────────────────────────────────────────────── */}
      <section className="bg-[var(--bg-alt)] border-b border-gray-100 py-14 fx fx-mesh-alt fx-edge-top">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">

          <motion.div
            className="text-center max-w-xl mx-auto mb-10"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-medium text-brand uppercase tracking-widest bg-brand-light px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Our Team
            </span>
            <h2 className="text-3xl sm:text-4xl font-medium text-ink mt-4 mb-2 tracking-tight">
              The Teams Behind UniEx
            </h2>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {TEAMS.map((t) => (
              <motion.div
                key={t.name}
                variants={staggerItem}
                className="card rounded-2xl p-6 text-center hover:shadow-lg transition-all"
              >
                <div className="w-14 h-14 rounded-2xl bg-brand-light text-brand flex items-center justify-center mx-auto mb-4 shadow-sm">
                  <t.Icon size={24} strokeWidth={2} />
                </div>
                <h4 className="text-sm font-medium text-ink mb-1">{t.name}</h4>
                <p className="text-xs text-ink-soft leading-relaxed">{t.role}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────────────── */}
      <section className="bg-[#0A1D0D] py-14 fx fx-dark-dots">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            <h2 className="text-3xl sm:text-4xl font-medium text-white mb-3 tracking-tight">
              Let&apos;s move your next shipment together.
            </h2>
            <p className="text-emerald-100/70 text-base mb-8 max-w-xl mx-auto">
              18 years of expertise. One goal: getting your shipment there on time, every time.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/#rate-calculator" className="btn-primary shadow-xl px-8 py-4 text-base">
                Calculate My Rate <ArrowRight size={18} />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 border border-white/30 hover:border-white/60 text-white font-medium px-8 py-4 rounded-xl text-base transition-all bg-white/5 hover:bg-white/10"
              >
                Talk to Our Team
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
