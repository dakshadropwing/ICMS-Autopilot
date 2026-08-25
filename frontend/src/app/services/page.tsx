'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Plane, GraduationCap, ShoppingCart, Weight,
  Search, ClipboardList, DoorOpen, MapPin,
  Check, ArrowRight, Clock, Globe, Shield, Zap
} from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, staggerContainer, staggerItem, fastStagger, slideRight, VIEW_ONCE } from '@/lib/motion';

const SERVICES = [
  {
    Icon: Plane,
    title: 'International Shipment Courier',
    desc: 'Ship documents, parcels, and commercial goods to 220+ countries via DHL, FedEx, UPS, and Aramex. Real-time tracking, transparent pricing, and free doorstep pickup across India.',
    features: ['DHL, FedEx, UPS & Aramex', 'Instant online rates', 'Free doorstep pickup', 'AWB tracking receipt', 'Customs documentation support', '18% GST inclusive pricing'],
    cta: 'Get Shipping Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    Icon: GraduationCap,
    title: 'University Express',
    desc: 'Specially designed for students applying to universities abroad. Send transcripts, SOP, and academic documents safely with our priority university document service at up to 50% off standard rates.',
    features: ['Up to 50% discounted rates', 'Priority document handling', 'University-accepted envelope', 'Tracking updates via WhatsApp', 'Guaranteed delivery timelines', 'DHL & FedEx priority lanes'],
    cta: 'Check Student Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    Icon: ShoppingCart,
    title: 'E-Commerce Exports',
    desc: 'Scale your international e-commerce business with bulk shipment rates, commercial invoice support, and automated customs paperwork. Ideal for Shopify, Amazon, and Etsy sellers.',
    features: ['Bulk shipment discounts', 'Commercial invoice generation', 'HS code guidance', 'Automated customs forms', 'Return shipment support', 'Monthly billing option'],
    cta: 'Contact for Pricing',
    ctaHref: '/contact',
  },
  {
    Icon: Weight,
    title: 'Heavy Cargo & LCL',
    desc: 'For shipments above 50kg, our heavy cargo service offers LCL (Less-than-Container-Load) sea freight options alongside air freight — with competitive rates and full cargo insurance.',
    features: ['Air & sea freight options', 'LCL consolidation', 'Full cargo insurance', 'Port-to-door delivery', 'Customs brokerage', 'Freight forwarder network'],
    cta: 'Request a Quote',
    ctaHref: '/contact',
  },
];

const STEPS = [
  { Icon: Search, step: '1', title: 'Get Rates', desc: 'Enter destination & weight for instant online rates from 4 couriers.' },
  { Icon: ClipboardList, step: '2', title: 'Book Online', desc: 'Fill sender & receiver details, choose pickup time slot.' },
  { Icon: DoorOpen, step: '3', title: 'Doorstep Pickup', desc: 'Our executive arrives at your address at the chosen time, zero charges.' },
  { Icon: MapPin, step: '4', title: 'Track Live', desc: 'Track your shipment at every milestone via SMS & WhatsApp.' },
];

const WHY = [
  { Icon: Zap, label: 'Instant rates from 4 couriers' },
  { Icon: Globe, label: '220+ countries covered' },
  { Icon: Clock, label: '2–7 day express delivery' },
  { Icon: Shield, label: 'Full cargo insurance available' },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* ── HERO — split layout ───────────────────────────────────── */}
      <section className="bg-white border-b border-[#E5E8E5] overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            {/* Left */}
            <motion.div variants={staggerContainer} initial="hidden" animate="show">
              <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-3">
                International Shipping from India
              </motion.p>
              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl font-extrabold text-[#171A17] leading-tight mb-5">
                Every shipment.<br />Every destination.
              </motion.h1>
              <motion.p variants={staggerItem} className="text-[#6B716B] text-lg leading-relaxed mb-8">
                From individual documents to bulk cargo — UniEx connects India to 220+ countries via DHL, FedEx, UPS, and Aramex with free doorstep pickup.
              </motion.p>
              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="/#rate-calculator"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-semibold px-6 py-3 rounded-xl text-sm transition-all hover:-translate-y-0.5 shadow-sm"
                >
                  Get Instant Rates <ArrowRight size={14} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-[#E5E8E5] hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] font-semibold px-6 py-3 rounded-xl text-sm transition-all"
                >
                  Talk to Our Team
                </Link>
              </motion.div>
            </motion.div>
            {/* Right — image */}
            <motion.div variants={slideRight} initial="hidden" animate="show" className="hidden lg:block">
              <div className="rounded-2xl overflow-hidden shadow-xl">
                <Image
                  src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=700&q=80&auto=format"
                  alt="International logistics operations"
                  width={700}
                  height={440}
                  className="w-full h-[380px] object-cover"
                  priority
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Quick why-us strip */}
      <section className="border-b border-[#E5E8E5] bg-[#F8FAF8]">
        <div className="max-w-5xl mx-auto px-4 py-5 flex flex-wrap justify-center gap-x-10 gap-y-3">
          {WHY.map(({ Icon, label }) => (
            <div key={label} className="flex items-center gap-2 text-sm text-[#171A17] font-medium">
              <Icon size={15} className="text-[#2C6E35]" strokeWidth={2} />
              {label}
            </div>
          ))}
        </div>
      </section>

      {/* Services */}
      <section className="py-16 px-4">
        <div className="max-w-5xl mx-auto space-y-12">
          {SERVICES.map(({ Icon, title, desc, features, cta, ctaHref }, i) => (
            <motion.div
              key={title}
              className={`grid grid-cols-1 md:grid-cols-2 gap-8 items-start ${i % 2 === 1 ? 'md:[&>div:first-child]:order-2' : ''}`}
              variants={fadeUp}
              initial="hidden"
              whileInView="show"
              viewport={VIEW_ONCE}
            >
              <div>
                <div className="w-12 h-12 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mb-5">
                  <Icon size={22} className="text-[#2C6E35]" strokeWidth={1.75} />
                </div>
                <h2 className="text-2xl font-bold text-[#171A17] mb-3">{title}</h2>
                <p className="text-[#6B716B] leading-relaxed mb-6">{desc}</p>
                <Link
                  href={ctaHref}
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors shadow-sm"
                >
                  {cta} <ArrowRight size={14} />
                </Link>
              </div>
              <div className="bg-[#F8FAF8] rounded-2xl p-6 border border-[#E5E8E5]">
                <h3 className="font-semibold text-[#171A17] text-sm uppercase tracking-widest mb-4 text-[#6B716B]">What&apos;s Included</h3>
                <ul className="space-y-2.5">
                  {features.map(f => (
                    <li key={f} className="flex items-center gap-3 text-sm text-[#171A17]">
                      <div className="w-5 h-5 bg-[#EAF5EB] rounded-full flex items-center justify-center shrink-0">
                        <Check size={11} className="text-[#2C6E35]" strokeWidth={3} />
                      </div>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section className="py-16 bg-[#F8FAF8] px-4">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
            <h2 className="text-3xl font-bold text-[#171A17] mb-3">How It Works</h2>
            <p className="text-[#6B716B] mb-12">Ship internationally in 4 simple steps.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-2 md:grid-cols-4 gap-6"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {STEPS.map(({ Icon, step, title, desc }) => (
              <motion.div key={step} variants={staggerItem} className="text-center">
                <div className="relative inline-block mb-4">
                  <div className="w-14 h-14 bg-[#2C6E35] rounded-2xl flex items-center justify-center mx-auto">
                    <Icon size={22} className="text-white" strokeWidth={1.75} />
                  </div>
                  <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-[#1A4A22] text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {step}
                  </span>
                </div>
                <div className="font-semibold text-[#171A17] mb-1">{title}</div>
                <div className="text-xs text-[#6B716B] leading-relaxed">{desc}</div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-14 bg-[#1A4A22] text-white text-center px-4">
        <h2 className="text-3xl font-bold mb-4">Start shipping today</h2>
        <p className="text-green-200 mb-8">Free doorstep pickup. No hidden charges. 220+ countries.</p>
        <Link href="/#rate-calculator" className="inline-flex items-center gap-2 bg-white text-[#2C6E35] font-bold px-8 py-4 rounded-xl hover:bg-green-50 transition-colors shadow-lg">
          Get Instant Rates <ArrowRight size={16} />
        </Link>
      </section>

      <Footer />
    </div>
  );
}
