'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Plane, GraduationCap, ShoppingCart, Weight,
  Check, ArrowRight, Clock, Shield, Zap,
  CheckCircle2, Phone, Search, ClipboardList, DoorOpen, MapPin,
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, VIEW_ONCE } from '@/lib/motion';

const SERVICES = [
  {
    id: 'express',
    Icon: Plane,
    tag: 'Most Popular',
    tagColor: 'bg-brand text-white',
    title: 'Worldwide Express Air Courier',
    subtitle: 'Ship to 220+ countries via DHL, FedEx, UPS & Aramex',
    desc: 'Door-to-door express courier with real-time tracking, transparent pricing derived from official master tariffs, and free doorstep pickup across all major Indian cities.',
    image: '/images/express_air_cargo.jpg',
    accent: 'from-emerald-600 to-emerald-800',
    features: [
      { icon: Zap,   text: 'Instant live rates from 5 carriers' },
      { icon: Clock, text: '2–5 day express delivery' },
      { icon: Check, text: 'Free doorstep pickup' },
      { icon: Shield,text: '100% customs compliance' },
    ],
    highlights: ['DHL Express', 'FedEx Priority', 'UPS Saver', 'Aramex', 'Atlantic Economy'],
    cta: 'Calculate Express Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    id: 'student',
    Icon: GraduationCap,
    tag: '50% Student Discount',
    tagColor: 'bg-[var(--brand-primary)] text-[var(--brand-dark)]',
    title: 'University & Student Express',
    subtitle: 'Priority document lane for study-abroad students',
    desc: 'Specially designed for university applicants — send transcripts, I-20 forms, SOPs and admissions packets with up to 50% off standard rates and guaranteed delivery timelines.',
    image: '/images/travel_baggage_packing.jpg',
    accent: 'from-[var(--brand-primary)] to-[var(--brand-dark)]',
    features: [
      { icon: Zap,   text: 'Up to 50% discounted rates' },
      { icon: Clock, text: 'Priority document handling' },
      { icon: Check, text: 'Free WES / university envelope' },
      { icon: Shield,text: 'WhatsApp AWB alerts' },
    ],
    highlights: ['University Transcripts', 'I-20 Forms', 'SOPs & LORs', 'Excess Baggage', 'Study Kits'],
    cta: 'Check Student Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    id: 'customs',
    Icon: ShoppingCart,
    tag: 'CSB-V Compliant',
    tagColor: 'bg-[var(--brand-light)] text-[var(--brand-dark)]',
    title: 'E-Commerce & B2B Exports',
    subtitle: 'Automated customs paperwork for online sellers',
    desc: 'Scale your international e-commerce store with bulk shipment rates, automated commercial invoice generation, and CSB-V customs filing. Ideal for Shopify, Amazon, and Etsy exporters.',
    image: '/images/customs_documentation.jpg',
    accent: 'from-[var(--brand-primary)] to-[var(--brand-dark)]',
    features: [
      { icon: Zap,   text: 'Bulk shipment discounts' },
      { icon: Clock, text: 'Automated CSB-V filing' },
      { icon: Check, text: 'Commercial invoice generation' },
      { icon: Shield,text: 'Dedicated account manager' },
    ],
    highlights: ['Shopify Stores', 'Amazon Sellers', 'Etsy Exporters', 'B2B Samples', 'Return Support'],
    cta: 'Contact for B2B Pricing',
    ctaHref: '/contact',
  },
  {
    id: 'pickup',
    Icon: Weight,
    tag: 'Save up to 70%',
    tagColor: 'bg-[var(--brand-light)] text-[var(--brand-dark)]',
    title: 'Excess Baggage & Heavy Freight',
    subtitle: 'Air & sea cargo for shipments above 25 kg',
    desc: 'For large shipments, our heavy cargo service offers air freight and economy sea options with competitive tariffs — saving up to 70% compared to airline excess baggage fees.',
    image: '/images/doorstep_delivery.jpg',
    accent: 'from-[var(--brand-primary)] to-[var(--brand-dark)]',
    features: [
      { icon: Zap,   text: 'Air & sea cargo options' },
      { icon: Clock, text: 'Vacuum compression packaging' },
      { icon: Check, text: 'Full transit cargo insurance' },
      { icon: Shield,text: 'Customs clearance included' },
    ],
    highlights: ['Student Baggage', 'Household Goods', 'Industrial Samples', 'Sea Cargo', 'Port-to-Door'],
    cta: 'Request Freight Quote',
    ctaHref: '/contact',
  },
];

const STEPS = [
  { Icon: Search,      step: '01', title: 'Calculate Rates',     desc: 'Enter destination & weight for instant tariffs from 5 premium couriers.' },
  { Icon: ClipboardList,step: '02', title: 'Book Online',        desc: 'Fill sender & receiver details, choose your preferred pickup slot.' },
  { Icon: DoorOpen,    step: '03', title: 'Free Doorstep Pickup', desc: 'Our executive arrives with portable scales — zero pickup fee anywhere in India.' },
  { Icon: MapPin,      step: '04', title: 'Track Milestone Live', desc: 'WhatsApp & SMS alerts at every milestone until final doorstep handover.' },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen font-sans selection:bg-brand selection:text-white">

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section className="relative bg-[#0A1D0D] text-white overflow-hidden py-14 lg:py-20 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 z-0">
          <Image
            src="/images/express_air_cargo.jpg"
            alt="International Air Cargo"
            fill
            sizes="100vw"
            className="object-cover opacity-20"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/80 to-transparent" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            className="max-w-2xl"
          >
            <motion.div variants={staggerItem}>
              <span className="inline-flex items-center gap-2 bg-white/10 border border-white/20 text-emerald-300 text-xs font-semibold uppercase tracking-widest px-4 py-1.5 rounded-full mb-5">
                <Plane size={13} className="text-emerald-300" />
                International Courier &amp; Cargo Services
              </span>
            </motion.div>

            <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.05] tracking-tight mb-5">
              International Shipping,<br />
              <span className="text-emerald-300">Built Around Your Needs.</span>
            </motion.h1>

            <motion.p variants={staggerItem} className="text-emerald-100/80 text-base sm:text-lg leading-relaxed mb-7 max-w-xl">
              Documents, parcels, student shipments, e-commerce, excess baggage, heavy cargo — doorstep pickup, transparent pricing, 220+ countries.
            </motion.p>

            {/* Service navigation chips */}
            <motion.div variants={staggerItem} className="flex flex-wrap gap-2 mb-8">
              {[
                { label: 'Worldwide Express', href: '#express' },
                { label: 'University Express', href: '#student' },
                { label: 'E-Commerce & B2B', href: '#customs' },
                { label: 'Heavy Cargo', href: '#pickup' },
              ].map(({ label, href }) => (
                <a
                  key={label}
                  href={href}
                  className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 hover:border-white/40 text-white text-xs font-semibold px-4 py-2 rounded-full transition-all"
                >
                  {label}
                </a>
              ))}
            </motion.div>

            <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
              <Link href="/#rate-calculator" className="btn-primary shadow-lg">
                Get Instant Rates <ArrowRight size={16} strokeWidth={2.5} />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 border border-white/30 hover:border-white/60 text-white font-semibold px-6 py-3 rounded-xl text-sm transition-all bg-white/5 hover:bg-white/10"
              >
                <Phone size={15} /> Talk to Our Team
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── STICKY SERVICE NAV TABS ───────────────────────────────────── */}
      <div className="sticky top-[56px] z-30 bg-white/95 backdrop-blur-lg border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide py-3">
            {SERVICES.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-ink-soft hover:text-brand hover:bg-brand-light whitespace-nowrap transition-all shrink-0"
              >
                <s.Icon size={15} strokeWidth={2} />
                {s.title.split(' ').slice(0, 2).join(' ')}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* ── SERVICE SECTIONS ─────────────────────────────────────────── */}
      <div className="bg-[var(--bg-alt)]">
        {SERVICES.map((srv, idx) => (
          <section
            key={srv.id}
            id={srv.id}
            className="scroll-mt-28 border-b border-gray-200 last:border-0"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
              <motion.div
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className={`grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center ${idx % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''}`}
              >

                {/* Image */}
                <div className="relative h-72 sm:h-96 rounded-3xl overflow-hidden shadow-2xl">
                  <Image
                    src={srv.image}
                    alt={srv.title}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover"
                  />
                  <div className={`absolute inset-0 bg-gradient-to-br ${srv.accent} opacity-30`} />
                  {/* Tag overlay */}
                  <div className="absolute top-4 left-4">
                    <span className={`text-xs font-bold px-3 py-1.5 rounded-full shadow ${srv.tagColor}`}>
                      {srv.tag}
                    </span>
                  </div>
                  {/* Highlights strip */}
                  <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm px-5 py-3">
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {srv.highlights.map((h) => (
                        <span key={h} className="text-[11px] font-semibold text-white/90">· {h}</span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Content */}
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="text-[10px] font-black text-brand bg-brand-light border border-[#C6E6C9] px-3 py-1 rounded-full uppercase tracking-widest">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-brand-light text-brand flex items-center justify-center shrink-0">
                      <srv.Icon size={18} strokeWidth={2} />
                    </div>
                    <p className="text-xs font-bold text-brand uppercase tracking-wider">{srv.subtitle}</p>
                  </div>

                  <h2 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight mb-3 leading-tight">
                    {srv.title}
                  </h2>

                  <p className="text-ink-soft text-base leading-relaxed mb-7">
                    {srv.desc}
                  </p>

                  {/* Feature grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
                    {srv.features.map(({ icon: FIcon, text }) => (
                      <div key={text} className="flex items-center gap-3 bg-white rounded-xl px-4 py-3 border border-gray-100 shadow-sm">
                        <div className="w-8 h-8 rounded-lg bg-brand-light text-brand flex items-center justify-center shrink-0">
                          <FIcon size={15} strokeWidth={2.5} />
                        </div>
                        <span className="text-sm font-semibold text-ink">{text}</span>
                      </div>
                    ))}
                  </div>

                  <Link
                    href={srv.ctaHref}
                    className="btn-primary inline-flex shadow-md hover:shadow-lg hover:-translate-y-0.5"
                  >
                    {srv.cta} <ArrowRight size={16} strokeWidth={2.5} />
                  </Link>
                </div>

              </motion.div>
            </div>
          </section>
        ))}
      </div>

      {/* ── HOW IT WORKS ─────────────────────────────────────────────── */}
      <section className="py-12 lg:py-16 bg-white border-b border-gray-100 fx fx-dots">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-xl mx-auto mb-12"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <span className="text-xs font-bold text-brand uppercase tracking-widest bg-brand-light px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Simple Process
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold text-ink mt-4 mb-2 tracking-tight">
              How Booking Works
            </h2>
            <p className="text-ink-soft text-sm">From quote to doorstep — four easy steps.</p>
          </motion.div>

          <motion.div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
            variants={staggerContainer}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {STEPS.map((st, i) => (
              <motion.div
                key={st.step}
                variants={staggerItem}
                className="relative bg-[var(--bg-alt)] rounded-2xl p-7 border border-gray-100 hover:border-brand/30 hover:shadow-lg transition-all group"
              >
                {/* connector line */}
                {i < STEPS.length - 1 && (
                  <div className="hidden lg:block absolute top-9 left-full w-5 h-px bg-brand/20 z-10" />
                )}
                <div className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center mb-5 shadow">
                  <st.Icon size={18} strokeWidth={2} />
                </div>
                <span className="text-[10px] font-bold text-brand uppercase tracking-widest mb-1 block">Step {st.step}</span>
                <h4 className="text-base font-bold text-ink mb-2">{st.title}</h4>
                <p className="text-sm text-ink-soft leading-relaxed">{st.desc}</p>
              </motion.div>
            ))}
          </motion.div>

        </div>
      </section>

      {/* ── CTA BANNER ───────────────────────────────────────────────── */}
      <section className="bg-[#0A1D0D] py-14 fx fx-dark-dots">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            <h2 className="text-3xl sm:text-4xl font-bold text-white mb-3 tracking-tight">
              Ready to ship internationally?
            </h2>
            <p className="text-emerald-100/70 text-base mb-8 max-w-xl mx-auto">
              Get live rates from DHL, FedEx, UPS, Aramex & Atlantic in under 30 seconds — no calls, no waiting.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/#rate-calculator" className="btn-primary shadow-xl px-8 py-4 text-base">
                Calculate My Rate <ArrowRight size={18} />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 border border-white/30 hover:border-white/60 text-white font-semibold px-8 py-4 rounded-xl text-base transition-all bg-white/5 hover:bg-white/10"
              >
                <Phone size={16} /> Talk to an Expert
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
