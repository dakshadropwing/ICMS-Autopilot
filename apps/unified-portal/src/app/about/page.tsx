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
    <div className="min-h-screen bg-white font-sans selection:bg-brand selection:text-white">

      {/* ── HERO SECTION ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-[#E1E6E1] py-12 text-white lg:py-16">
        <div className="absolute inset-0 gradient-brand" />
        <div aria-hidden className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute top-10 right-0 h-72 w-72 rounded-full bg-[var(--accent-primary)]/20 blur-3xl" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">

            <motion.div className="lg:col-span-7" variants={staggerContainer} initial="hidden" animate="show">
              <motion.div variants={staggerItem} className="glass-dark-strong mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5">
                <Award size={14} className="text-[var(--accent-primary)]" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-white">Established 2006 · Chennai, India</span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="h1-hero mb-6 text-white">
                India&apos;s Trusted<br />
                <span className="gradient-text-accent">International Courier Partner.</span>
              </motion.h1>

              <motion.p variants={staggerItem} className="mb-9 max-w-xl text-base font-medium leading-relaxed text-white/85 sm:text-lg">
                Connecting businesses, students, and families across 220+ countries with transparent live pricing, real-time tracking, and zero hidden costs — for over 18 years.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="/#calculator-block"
                  className="btn-primary shadow-md hover:-translate-y-0.5"
                >
                  Get Instant Rate Quote <ArrowRight size={15} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/30 bg-white/5 px-6 py-4 text-sm font-bold text-white transition-all hover:border-white hover:bg-white/10"
                >
                  Contact Our Support Team
                </Link>
              </motion.div>
            </motion.div>

            <motion.div variants={slideRight} initial="hidden" animate="show" className="hidden lg:col-span-5 lg:block">
              <div className="relative h-[400px] overflow-hidden rounded-3xl border-2 border-white/20 shadow-2xl">
                <Image
                  src="/images/about_logistics_hub.jpg"
                  alt="International Logistics Hub Operations"
                  fill
                  sizes="(max-width: 1024px) 100vw, 40vw"
                  className="object-cover"
                  priority
                />
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── STATS SECTION ─────────────────────────────────────────── */}
      <section className="relative z-20 -mt-10 border-b border-[#E1E6E1] bg-white px-4 pb-14 pt-4 sm:-mt-14">
        <div className="mx-auto max-w-6xl px-0 sm:px-6">
          <motion.div
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
            className="grid grid-cols-2 gap-6 rounded-[2rem] border border-black/5 bg-white p-6 shadow-[0_30px_80px_-20px_rgb(15,26,17,0.15)] sm:p-8 md:grid-cols-4"
          >
            {STATS.map(s => (
              <motion.div key={s.label} variants={staggerItem} className="rounded-2xl border border-hairline bg-[#F9FBF9] p-6 text-center transition-all hover:border-brand/30 hover:shadow-md">
                <p className="mb-1 text-3xl font-extrabold tracking-tight text-brand">{s.val}</p>
                <p className="mb-0.5 text-xs font-bold text-ink">{s.label}</p>
                <p className="text-[11px] font-medium text-ink-soft">{s.detail}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── CORE VALUES ────────────────────────────────────────────── */}
      <section className="border-b border-[#E1E6E1] bg-[#F9FBF9] py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mx-auto mb-10 max-w-3xl text-center">
            <p className="eyebrow justify-center">Our Core Principles</p>
            <h2 className="h2-section mb-3 mt-3 text-ink">
              Why Customers Rely on UniEx
            </h2>
            <p className="text-sm font-medium text-ink-soft">Built on transparency, speed, and dedicated customer support.</p>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {VALUES.map((val) => (
              <motion.div key={val.title} variants={staggerItem} whileHover={{ y: -5 }} className="card rounded-2xl p-7 transition-all">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-light text-brand shadow-sm">
                  <val.Icon size={22} strokeWidth={2.25} />
                </div>
                <h3 className="mb-2 text-base font-bold text-ink">{val.title}</h3>
                <p className="text-sm font-medium leading-relaxed text-ink-soft">{val.desc}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── MILESTONES TIMELINE ────────────────────────────────────── */}
      <section className="border-b border-[#E1E6E1] bg-white py-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">

          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mx-auto mb-10 max-w-2xl text-center">
            <p className="eyebrow justify-center">Our Journey</p>
            <h2 className="h2-section mb-3 mt-3 text-ink">Our 18-Year Journey</h2>
            <p className="text-sm font-medium text-ink-soft">From a local Chennai storefront to a full digital international courier platform.</p>
          </motion.div>

          <motion.div className="space-y-5" variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            {MILESTONES.map((m) => (
              <motion.div key={m.year} variants={staggerItem} className="flex items-start gap-6 rounded-2xl border border-hairline bg-[#F9FBF9] p-6 transition-all hover:border-brand/30 hover:shadow-lg">
                <span className="shrink-0 rounded-xl bg-brand px-4 py-2 text-xl font-bold text-white shadow-[var(--shadow-glow-brand)]">
                  {m.year}
                </span>
                <div>
                  <h4 className="mb-1 text-base font-bold text-ink">{m.title}</h4>
                  <p className="text-sm font-medium leading-relaxed text-ink-soft">{m.desc}</p>
                </div>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      <Footer />
    </div>
  );
}
