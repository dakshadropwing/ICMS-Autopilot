'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  Zap, Truck, Package, DollarSign, GraduationCap, Globe,
  Settings, HeadphonesIcon, FileCheck, MonitorSmartphone,
  ArrowRight, CheckCircle2, Award, ShieldCheck, Sparkles, Navigation, Layers
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const STATS = [
  { val: '220+',     label: 'Global Direct Gateways', detail: 'Integrated air transit hubs' },
  { val: '<4ms',     label: 'Tariff Engine Latency',  detail: 'Algorithmic multi-carrier arbitrage' },
  { val: '1.2M+',    label: 'CSB-V Filings Cleared',  detail: 'Automated digital customs clearance' },
  { val: '99.98%',   label: 'On-Time SLA Uplift',     detail: 'Real-time telemetry & SLA tracking' },
];

const VALUES = [
  { 
    Icon: Zap,           
    title: 'Algorithmic Rate Arbitrage', 
    desc: 'Simultaneously queries tier-1 air carriers to deliver guaranteed lowest net tariffs with instant fuel surcharge breakdowns.' 
  },
  { 
    Icon: Truck,         
    title: 'Precision Geo-Dispatch',      
    desc: 'Automated doorstep pickup execution with field digital scales, instant AWB label generation, and chain-of-custody verification.' 
  },
  { 
    Icon: Package,       
    title: 'Live Telemetry & Milestones',
    desc: 'Sub-minute satellite tracking updates from origin hub departure to customs scanning and final doorstep sign-off.' 
  },
  { 
    Icon: DollarSign,    
    title: 'Transparent Pricing Guarantee',
    desc: 'All-inclusive baseline: air freight + live fuel index + GST. Zero unexpected terminal clearance surcharges.' 
  },
  { 
    Icon: GraduationCap, 
    title: 'University Global Corridor',
    desc: 'Specialized tamper-proof student transcript and admission docket dispatch with priority university desk routing.' 
  },
  { 
    Icon: Globe,         
    title: 'Unified Customs CSB-V Engine',
    desc: 'Fully compliant automated EDI customs generation for cross-border e-commerce, commercial sample goods, and high-value cargo.' 
  },
];

const MILESTONES = [
  { year: '2016', title: 'Smart Dispatch Architecture', desc: 'Conceived as an automated routing engine to connect regional manufacturers directly to international air cargo gateways.' },
  { year: '2019', title: 'Automated CSB-V Customs Engine', desc: 'Pioneered one-click electronic shipping bill generation, eliminating paper customs delays for commercial exporters.' },
  { year: '2022', title: 'Autonomous Multi-Carrier Arbitrage', desc: 'Integrated real-time API bidding across global Tier-1 integrators (DHL, FedEx, UPS, Aramex) for guaranteed rate supremacy.' },
  { year: '2024', title: 'University Express Corridor', desc: 'Introduced dedicated student packaging units with real-time university registrar delivery confirmation.' },
  { year: '2026', title: 'Next-Gen Cloud Freight Platform', desc: 'Rolled out Shippy Soft 2.0 with instant digital wallets, automated rate calculators, and sub-minute booking APIs.' },
];

const TEAMS = [
  { name: 'Gateway Operations', role: 'Direct Airside Uplift & Load Optimization', Icon: Settings },
  { name: '24/7 Logistics Desk', role: 'Telemetry Monitoring & Dedicated Dispatch Concierge', Icon: HeadphonesIcon },
  { name: 'Customs & Regulatory', role: 'Automated CSB-V EDI Compliance & Clearance', Icon: FileCheck },
  { name: 'Engineering Core',    role: 'Autonomous Rate Matrix & Live Tracking Systems', Icon: MonitorSmartphone },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen font-sans selection:bg-blue-600 selection:text-white">

      {/* ── HERO ──────────────────────────────────────────────────── */}
      <section className="relative bg-[#071328] text-white overflow-hidden py-16 lg:py-24">
        {/* Ambient Grid Glow Background */}
        <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_30%_20%,#1E40AF40,transparent_50%),radial-gradient(circle_at_80%_80%,#F59E0B20,transparent_50%)]" />
        <div className="absolute inset-0 z-0 opacity-15 bg-[linear-gradient(to_right,#ffffff10_1px,transparent_1px),linear-gradient(to_bottom,#ffffff10_1px,transparent_1px)] bg-[size:40px_40px]" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">

            <motion.div
              className="lg:col-span-7"
              variants={staggerContainer}
              initial="hidden"
              animate="show"
            >
              <motion.div variants={staggerItem}>
                <span className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-400/30 text-amber-400 text-xs font-semibold uppercase tracking-wider px-4 py-1.5 rounded-full mb-6 backdrop-blur-md">
                  <Sparkles size={13} className="text-amber-400" />
                  Intelligent Logistics Architecture · Global Reach
                </span>
              </motion.div>

              <motion.h1
                variants={staggerItem}
                className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight mb-6 text-white font-display"
              >
                Engineering the Future of<br />
                <span className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">
                  Autonomous Express Logistics.
                </span>
              </motion.h1>

              <motion.p variants={staggerItem} className="text-blue-100/80 text-base sm:text-lg leading-relaxed mb-8 max-w-xl">
                Shippy Soft connects modern enterprises, cross-border merchants, and global travelers with algorithmic multi-carrier routing, sub-minute booking, and fully automated customs clearance across 220+ countries.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-4">
                <Link
                  href="/#rate-calculator"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all shadow-lg hover:shadow-amber-400/20 shadow-amber-500/10"
                >
                  Launch Rate Calculator <ArrowRight size={16} strokeWidth={2.5} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-semibold border border-blue-400/30 hover:border-blue-300 text-white transition-all bg-blue-900/30 hover:bg-blue-800/40 backdrop-blur-md"
                >
                  Contact Operations Desk
                </Link>
              </motion.div>
            </motion.div>

            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="show"
              className="lg:col-span-5 hidden lg:block"
            >
              <div className="relative rounded-3xl overflow-hidden border border-blue-500/20 bg-slate-900/80 shadow-2xl p-6 backdrop-blur-xl">
                <div className="flex items-center justify-between pb-4 border-b border-blue-500/20">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-red-400/80 inline-block" />
                    <span className="h-3 w-3 rounded-full bg-amber-400/80 inline-block" />
                    <span className="h-3 w-3 rounded-full bg-emerald-400/80 inline-block" />
                  </div>
                  <span className="text-[11px] font-mono text-amber-400 tracking-wider">LIVE TELEMETRY ENGINE</span>
                </div>
                
                <div className="mt-6 space-y-4 font-mono text-xs">
                  <div className="p-3.5 rounded-2xl bg-blue-950/60 border border-blue-800/40 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Layers size={16} className="text-blue-400" />
                      <span className="text-slate-300 font-sans font-medium">Carrier Index Arbiter</span>
                    </div>
                    <span className="text-emerald-400 font-bold">OPTIMAL</span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-blue-950/60 border border-blue-800/40 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Navigation size={16} className="text-amber-400" />
                      <span className="text-slate-300 font-sans font-medium">Hubs Synchronized</span>
                    </div>
                    <span className="text-white font-bold">MAA · BOM · BLR · DEL</span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-blue-950/60 border border-blue-800/40 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck size={16} className="text-blue-400" />
                      <span className="text-slate-300 font-sans font-medium">CSB-V Digital Clearance</span>
                    </div>
                    <span className="text-amber-400 font-bold">100% AUTOMATED</span>
                  </div>
                </div>

                <div className="mt-6 p-4 rounded-2xl bg-gradient-to-r from-blue-900/60 to-slate-900 border border-amber-400/20 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] text-amber-300 uppercase tracking-widest font-bold">Global Dispatch</p>
                    <p className="text-xs font-semibold text-white mt-0.5">220+ Countries · Direct Air Cargo</p>
                  </div>
                  <div className="h-8 w-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center font-bold text-xs shadow-md">
                    24/7
                  </div>
                </div>
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── STATS RADAR ────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-100 py-12">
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
                className="text-center p-5 sm:p-6 rounded-3xl border border-blue-50 bg-gradient-to-b from-blue-50/40 to-white hover:border-blue-200 hover:shadow-xl hover:shadow-blue-900/5 transition-all"
              >
                <p className="text-3xl sm:text-4xl font-extrabold text-blue-700 font-display tracking-tight mb-1">{s.val}</p>
                <p className="text-xs font-bold text-slate-800 mb-0.5">{s.label}</p>
                <p className="text-[11px] text-slate-500 font-normal">{s.detail}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── CORE PILLARS ───────────────────────────────────────────── */}
      <section className="bg-slate-50/70 border-b border-slate-100 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-2xl mx-auto mb-12"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider bg-blue-100/70 px-4 py-1.5 rounded-full border border-blue-200">
              Platform Engineering
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-4 mb-3 tracking-tight font-display">
              Why Global Shippers Choose Shippy Soft
            </h2>
            <p className="text-slate-600 text-sm">Engineered around carrier transparency, sub-second rate calculations, and autonomous operational execution.</p>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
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
                className="bg-white rounded-3xl p-8 border border-slate-200/80 shadow-xs hover:shadow-xl hover:border-blue-300/80 transition-all"
              >
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-5 border border-blue-100 shadow-2xs">
                  <val.Icon size={22} strokeWidth={2.2} />
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-2">{val.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{val.desc}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── MILESTONES / TIMELINE ───────────────────────────────────── */}
      <section className="bg-white border-b border-slate-100 py-16 lg:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">

          <motion.div
            className="text-center max-w-xl mx-auto mb-12"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider bg-blue-100/70 px-4 py-1.5 rounded-full border border-blue-200">
              Platform Evolution
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-4 mb-2 tracking-tight font-display">
              A Decade of Freight Innovation
            </h2>
            <p className="text-slate-600 text-sm">Building the software and air corridors that power modern cross-border logistics.</p>
          </motion.div>

          <motion.div
            className="relative"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {/* Vertical connector line */}
            <div className="absolute left-[31px] top-10 bottom-10 w-0.5 bg-gradient-to-b from-blue-600 via-amber-400 to-blue-200 hidden sm:block" aria-hidden="true" />

            <div className="space-y-6">
              {MILESTONES.map((m) => (
                <motion.div
                  key={m.year}
                  variants={staggerItem}
                  className="flex items-start gap-5"
                >
                  {/* Year bubble */}
                  <div className="relative shrink-0 flex flex-col items-center">
                    <span className="w-16 h-16 rounded-full bg-blue-600 text-amber-400 text-base font-extrabold flex items-center justify-center shadow-lg border-4 border-white z-10 relative font-display">
                      {m.year.slice(2)}
                    </span>
                  </div>
                  {/* Content */}
                  <div className="flex-1 rounded-3xl border border-slate-100 bg-slate-50/70 p-6 hover:border-blue-300 hover:bg-white hover:shadow-lg transition-all mt-2">
                    <p className="text-[11px] font-bold text-blue-600 uppercase tracking-widest mb-1">{m.year}</p>
                    <h4 className="text-sm font-bold text-slate-900 mb-1">{m.title}</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">{m.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>

        </div>
      </section>

      {/* ── TEAMS ──────────────────────────────────────────────────── */}
      <section className="bg-slate-50/70 border-b border-slate-100 py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">

          <motion.div
            className="text-center max-w-xl mx-auto mb-12"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider bg-blue-100/70 px-4 py-1.5 rounded-full border border-blue-200">
              Operating Network
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-4 mb-2 tracking-tight font-display">
              Specialized Units Behind Shippy Soft
            </h2>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {TEAMS.map((t) => (
              <motion.div
                key={t.name}
                variants={staggerItem}
                className="bg-white rounded-3xl p-6 text-center border border-slate-200/80 shadow-xs hover:shadow-xl hover:border-blue-300 transition-all"
              >
                <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 border border-blue-100 shadow-2xs">
                  <t.Icon size={24} strokeWidth={2} />
                </div>
                <h4 className="text-sm font-bold text-slate-900 mb-1">{t.name}</h4>
                <p className="text-xs text-slate-500 leading-relaxed">{t.role}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────────────── */}
      <section className="bg-[#071328] py-16 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,#1E40AF30,transparent_60%)] pointer-events-none" />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4 tracking-tight font-display">
              Ready to Accelerate Your Global Shipments?
            </h2>
            <p className="text-blue-100/75 text-base mb-8 max-w-xl mx-auto">
              Real-time multi-carrier tariff optimization, instant doorstep pickup scheduling, and end-to-end telemetry.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link
                href="/#rate-calculator"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl text-base font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all shadow-xl shadow-amber-500/10 hover:shadow-amber-400/20"
              >
                Get Instant Rate Quote <ArrowRight size={18} strokeWidth={2.5} />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl text-base font-semibold border border-blue-400/30 hover:border-blue-300 text-white transition-all bg-blue-900/30 hover:bg-blue-800/40 backdrop-blur-md"
              >
                Speak with Dispatch
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
