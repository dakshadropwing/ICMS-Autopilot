'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Plane, GraduationCap, ShoppingCart, Weight,
  Search, ClipboardList, DoorOpen, MapPin,
  Check, ArrowRight, Clock, Globe, Shield, Zap, Award, CheckCircle2
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, fastStagger, slideLeft, slideRight, VIEW_ONCE } from '@/lib/motion';

const SERVICES = [
  {
    Icon: Plane,
    title: 'Worldwide Express Air Courier',
    desc: 'Ship documents, parcels, and commercial goods to 220+ countries via DHL, FedEx, UPS, Aramex, and Atlantic. Real-time tracking, transparent pricing, and free doorstep pickup across India.',
    image: 'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&q=80&auto=format&fit=crop',
    features: ['DHL, FedEx, UPS & Aramex', 'Instant online direct rates', 'Free doorstep pickup', 'WhatsApp AWB tracking receipt', 'Customs documentation support', '18% GST inclusive pricing'],
    cta: 'Get Shipping Rates',
    ctaHref: '/#calculator-block',
  },
  {
    Icon: GraduationCap,
    title: 'University & Student Express',
    desc: 'Specially designed for students applying to universities abroad. Send transcripts, SOPs, and academic documents safely with our priority document lane at up to 50% off standard rates.',
    image: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&q=80&auto=format&fit=crop',
    features: ['Up to 50% discounted student rates', 'Priority document handling', 'Free WES / University envelope', 'Tracking updates via WhatsApp', 'Guaranteed delivery timelines', 'DHL & FedEx priority lanes'],
    cta: 'Check Student Rates',
    ctaHref: '/#calculator-block',
  },
  {
    Icon: ShoppingCart,
    title: 'E-Commerce & B2B Exports',
    desc: 'Scale your international e-commerce business with bulk shipment rates, commercial invoice generation, and automated CSB-V customs paperwork. Ideal for Shopify, Amazon, and Etsy exporters.',
    image: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&q=80&auto=format&fit=crop',
    features: ['Bulk shipment discounts', 'Commercial invoice generation', 'CSB-V E-Commerce filing', 'Automated customs paperwork', 'Return shipment support', 'Dedicated account manager'],
    cta: 'Contact for B2B Pricing',
    ctaHref: '/contact',
  },
  {
    Icon: Weight,
    title: 'Excess Baggage & Heavy Freight',
    desc: 'For shipments above 25kg, our heavy cargo service offers air freight and sea cargo options with competitive tariffs — saving up to 70% compared to airline excess baggage fees.',
    image: 'https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?w=800&q=80&auto=format&fit=crop',
    features: ['Air & sea cargo options', 'Vacuum compression packaging', 'Full transit cargo insurance', 'Port-to-door delivery', 'Customs clearance assistance', 'Worldwide destination network'],
    cta: 'Request Freight Quote',
    ctaHref: '/contact',
  },
];

const STEPS = [
  { Icon: Search, step: '01', title: 'Calculate Rates', desc: 'Enter destination & weight for instant online tariffs from 5 premium couriers.' },
  { Icon: ClipboardList, step: '02', title: 'Book Online', desc: 'Fill sender & receiver details, choose your preferred doorstep pickup slot.' },
  { Icon: DoorOpen, step: '03', title: 'Free Doorstep Pickup', desc: 'Our trained executive arrives at your address with portable scales — zero pickup fee.' },
  { Icon: MapPin, step: '04', title: 'Track Milestone Live', desc: 'Receive real-time WhatsApp & SMS notifications until doorstep handover.' },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen bg-white font-sans selection:bg-[#2C6E35] selection:text-white">
      
      {/* ── HERO SECTION ─────────────────────────────────────────── */}
      <section className="bg-gradient-to-b from-[#0F2B13] to-[#17451E] text-white border-b border-[#E1E6E1] overflow-hidden py-16 lg:py-20 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            
            {/* Left Column */}
            <motion.div className="lg:col-span-7" variants={staggerContainer} initial="hidden" animate="show">
              <motion.div variants={staggerItem}>
                <span className="inline-flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-400/30 text-emerald-300 text-sm font-semibold uppercase tracking-widest px-4 py-2 rounded-full mb-6 shadow-inner">
                  <Award size={16} className="text-amber-300" />
                  International Courier &amp; Cargo Services
                </span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="text-5xl sm:text-6xl lg:text-7xl font-bold text-white leading-tight tracking-wide mb-6">
                Every Shipment.<br />
                <span className="bg-gradient-to-r from-emerald-300 via-amber-200 to-emerald-100 bg-clip-text text-transparent">
                  Every Destination.
                </span>
              </motion.h1>

              <motion.p variants={staggerItem} className="text-emerald-100/90 text-lg sm:text-xl leading-relaxed max-w-2xl mb-10 font-medium tracking-wide">
                From university document packets to bulk export cargo — UniEx connects India to 220+ countries via DHL, FedEx, UPS, Aramex, and Atlantic with free doorstep pickup.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-4">
                <Link
                  href="/#calculator-block"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold px-8 py-4 rounded-2xl text-base transition-all shadow-lg hover:shadow-2xl hover:-translate-y-1"
                >
                  Get Instant Rates <ArrowRight size={18} strokeWidth={2.5} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-white/30 hover:border-white/50 text-white font-bold px-8 py-4 rounded-2xl text-base transition-all bg-white/5 hover:bg-white/10 hover:shadow-lg"
                >
                  Talk to Our Shipping Team
                </Link>
              </motion.div>
            </motion.div>

            {/* Right Column — Image */}
            <motion.div variants={slideRight} initial="hidden" animate="show" className="lg:col-span-5 hidden lg:block">
              <div className="rounded-3xl overflow-hidden shadow-2xl border-2 border-white/20 relative h-[380px]">
                <Image
                  src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&q=80&auto=format&fit=crop"
                  alt="International Cargo Plane Transit"
                  fill
                  className="object-cover"
                  priority
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 text-white bg-black/50 backdrop-blur-md p-4 rounded-2xl border border-white/20">
                  <p className="text-xs font-bold text-amber-300 uppercase tracking-widest">Global Express Air Fleet</p>
                  <p className="text-sm font-bold text-white">Daily Flights Departing Chennai, Mumbai &amp; Delhi</p>
                </div>
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── SERVICES LIST ─────────────────────────────────────────── */}
      <section className="py-20 bg-white border-b border-[#E1E6E1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <motion.div className="text-center max-w-3xl mx-auto mb-16" variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            <span className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest bg-[#EAF5EB] px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Core Offerings
            </span>
            <h2 className="text-4xl sm:text-5xl font-bold text-[#171A17] mt-5 mb-4 tracking-wide">
              Comprehensive Courier &amp; Cargo Solutions
            </h2>
            <p className="text-[#565C56] text-base md:text-lg font-medium">
              Discover our specialized services engineered for speed, safety, and 100% customs compliance.
            </p>
          </motion.div>

          <div className="space-y-12">
            {SERVICES.map((srv, idx) => (
              <motion.div
                key={srv.title}
                variants={idx % 2 === 0 ? slideRight : slideLeft}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className="bg-white rounded-[2rem] border border-gray-100 p-8 sm:p-12 overflow-hidden shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-all duration-300 hover:-translate-y-1"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                  
                  <div className={`lg:col-span-7 ${idx % 2 === 1 ? 'lg:order-2' : ''}`}>
                    <div className="flex items-center gap-4 mb-6">
                      <div className="w-12 h-12 rounded-2xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center font-bold shadow-sm">
                        <srv.Icon size={24} strokeWidth={2.5} />
                      </div>
                      <h3 className="text-3xl font-bold text-[#171A17] tracking-wide">{srv.title}</h3>
                    </div>

                    <p className="text-base text-[#565C56] leading-relaxed mb-8 font-medium">
                      {srv.desc}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
                      {srv.features.map((feat, i) => (
                        <div key={i} className="flex items-center gap-3 text-sm font-bold text-[#424742]">
                          <CheckCircle2 size={18} className="text-[#2C6E35] shrink-0" strokeWidth={2.5} />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>

                    <Link
                      href={srv.ctaHref}
                      className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold px-8 py-4 rounded-2xl text-sm transition-all shadow-md hover:shadow-lg hover:-translate-y-1"
                    >
                      {srv.cta} <ArrowRight size={16} strokeWidth={2.5} />
                    </Link>
                  </div>

                  <div className={`lg:col-span-5 relative h-[280px] rounded-2xl overflow-hidden border border-[#CBD2CB] ${idx % 2 === 1 ? 'lg:order-1' : ''}`}>
                    <Image
                      src={srv.image}
                      alt={srv.title}
                      fill
                      className="object-cover"
                    />
                  </div>

                </div>
              </motion.div>
            ))}
          </div>

        </div>
      </section>

      {/* ── STEPS WORKFLOW ────────────────────────────────────────── */}
      <section className="py-16 bg-[#F4F9F5] border-b border-[#E1E6E1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest bg-[#EAF5EB] px-4 py-1.5 rounded-full border border-[#C6E6C9]">
              Simple 4-Step Process
            </span>
            <h2 className="text-4xl font-bold text-[#171A17] mt-4 mb-3 tracking-wide">How Booking Works</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {STEPS.map((st) => (
              <div key={st.step} className="bg-white p-8 rounded-[2rem] border border-gray-100 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-all hover:-translate-y-1 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#2C6E35] bg-[#EAF5EB] px-3.5 py-1.5 rounded-full">
                    Step {st.step}
                  </span>
                  <h4 className="text-xl font-bold text-[#171A17] mt-6 mb-3">{st.title}</h4>
                  <p className="text-sm text-[#565C56] leading-relaxed font-medium">{st.desc}</p>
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
