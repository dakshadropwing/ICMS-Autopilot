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
import { fadeUp, staggerContainer, staggerItem, fastStagger, slideRight, VIEW_ONCE } from '@/lib/motion';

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
                <span className="inline-flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-widest px-3.5 py-1.5 rounded-full mb-4 shadow-inner">
                  <Award size={14} className="text-amber-300" />
                  International Courier &amp; Cargo Services
                </span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl lg:text-[3.4rem] font-black text-white leading-[1.08] tracking-tight mb-5">
                Every Shipment.<br />
                <span className="bg-gradient-to-r from-emerald-300 via-amber-200 to-emerald-100 bg-clip-text text-transparent">
                  Every Destination.
                </span>
              </motion.h1>

              <motion.p variants={staggerItem} className="text-emerald-100/85 text-base sm:text-lg leading-relaxed max-w-xl mb-8 font-normal">
                From university document packets to bulk export cargo — UniEx connects India to 220+ countries via DHL, FedEx, UPS, Aramex, and Atlantic with free doorstep pickup.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="/#calculator-block"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-extrabold px-6 py-3.5 rounded-xl text-sm transition-all shadow-md hover:-translate-y-0.5"
                >
                  Get Instant Rates <ArrowRight size={15} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-white/30 hover:border-white text-white font-bold px-6 py-3.5 rounded-xl text-sm transition-all bg-white/5 hover:bg-white/10"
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
                  <p className="text-sm font-black text-white">Daily Flights Departing Chennai, Mumbai &amp; Delhi</p>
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
            <span className="text-[11px] font-extrabold text-[#2C6E35] uppercase tracking-[0.16em] bg-[#EAF5EB] px-3.5 py-1 rounded-full border border-[#C6E6C9]">
              Core Offerings
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-[#171A17] mt-3 mb-2 tracking-tight">
              Comprehensive Courier &amp; Cargo Solutions
            </h2>
            <p className="text-[#565C56] text-sm">
              Discover our specialized services engineered for speed, safety, and 100% customs compliance.
            </p>
          </motion.div>

          <div className="space-y-12">
            {SERVICES.map((srv, idx) => (
              <motion.div
                key={srv.title}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={VIEW_ONCE}
                className="bg-[#F9FBF9] border border-[#CBD2CB] rounded-3xl p-6 sm:p-8 overflow-hidden shadow-xs hover:shadow-md transition-shadow"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  
                  <div className="lg:col-span-7">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center font-bold">
                        <srv.Icon size={22} />
                      </div>
                      <h3 className="text-2xl font-black text-[#171A17] tracking-tight">{srv.title}</h3>
                    </div>

                    <p className="text-sm text-[#565C56] leading-relaxed mb-6 font-normal">
                      {srv.desc}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
                      {srv.features.map((feat, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs font-semibold text-[#424742]">
                          <CheckCircle2 size={15} className="text-[#2C6E35] shrink-0" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>

                    <Link
                      href={srv.ctaHref}
                      className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-extrabold px-6 py-3 rounded-xl text-xs transition-colors shadow-xs"
                    >
                      {srv.cta} <ArrowRight size={14} />
                    </Link>
                  </div>

                  <div className="lg:col-span-5 relative h-[280px] rounded-2xl overflow-hidden border border-[#CBD2CB]">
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
            <span className="text-[11px] font-extrabold text-[#2C6E35] uppercase tracking-[0.16em] bg-[#EAF5EB] px-3.5 py-1 rounded-full border border-[#C6E6C9]">
              Simple 4-Step Process
            </span>
            <h2 className="text-3xl font-black text-[#171A17] mt-3 mb-2 tracking-tight">How Booking Works</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {STEPS.map((st) => (
              <div key={st.step} className="bg-white p-6 rounded-2xl border border-[#CBD2CB] shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-xs font-black text-[#2C6E35] bg-[#EAF5EB] px-3 py-1 rounded-full">
                    Step {st.step}
                  </span>
                  <h4 className="text-lg font-extrabold text-[#171A17] mt-4 mb-2">{st.title}</h4>
                  <p className="text-xs text-[#565C56] leading-relaxed">{st.desc}</p>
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
