'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Zap, Truck, Package, DollarSign, GraduationCap, Globe, Settings, HeadphonesIcon, FileCheck, MonitorSmartphone, ArrowRight, CheckCircle } from 'lucide-react';
import Footer from '@/components/Footer';
import { fadeUp, slideLeft, slideRight, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const STATS = [
  { val: '18+', label: 'Years in Industry' },
  { val: '5,00,000+', label: 'Shipments Delivered' },
  { val: '220+', label: 'Countries & Regions' },
  { val: '4.9/5', label: 'Customer Rating' },
];

const TEAMS = [
  { name: 'Operations Team', role: 'International Logistics', Icon: Settings },
  { name: 'Customer Success', role: 'Support & Relations', Icon: HeadphonesIcon },
  { name: 'Customs Team', role: 'Compliance & Clearance', Icon: FileCheck },
  { name: 'Tech Team', role: 'Platform & Tracking', Icon: MonitorSmartphone },
];

const VALUES = [
  { Icon: Zap, title: 'Instant Pricing', desc: 'Get live rates from DHL, FedEx, UPS & Aramex in under 30 seconds — no calls, no forms.' },
  { Icon: Truck, title: 'Free Doorstep Pickup', desc: 'Our executive comes to you. Schedule at your convenience with zero pickup charges.' },
  { Icon: Package, title: 'Real-Time Tracking', desc: 'Track your shipment live at every milestone — from pickup to customs to delivery.' },
  { Icon: DollarSign, title: 'No Hidden Charges', desc: 'What you see is what you pay. Base rate + fuel surcharge + 18% GST — nothing more.' },
  { Icon: GraduationCap, title: 'University Express', desc: 'Special discounted rates for students sending documents for university admissions abroad.' },
  { Icon: Globe, title: '220+ Countries', desc: 'Door-to-door delivery across all major international destinations worldwide.' },
];

const MILESTONES = [
  { year: '2006', title: 'Founded in Chennai', desc: 'Started as a small courier facilitation business serving local businesses.' },
  { year: '2010', title: 'DHL Partnership', desc: 'Became an authorised DHL service point — first major courier partnership.' },
  { year: '2015', title: 'Multi-Courier Platform', desc: 'Added FedEx, UPS, and Aramex; launched online rate comparison.' },
  { year: '2020', title: 'University Express Launch', desc: 'Launched dedicated document service for students applying to international universities.' },
  { year: '2024', title: 'Full Digital Platform', desc: 'Launched ICMS — end-to-end online booking, tracking, and payments.' },
];

const PARTNERS = ['DHL', 'FedEx', 'UPS', 'Aramex'];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* ── HERO — split layout ───────────────────────────────────── */}
      <section className="bg-white border-b border-[#E5E8E5] overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <motion.div variants={staggerContainer} initial="hidden" animate="show">
              <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-3">
                Established 2006 · Chennai, India
              </motion.p>
              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl font-extrabold text-[#171A17] leading-tight mb-5">
                India&apos;s trusted<br />courier partner.
              </motion.h1>
              <motion.p variants={staggerItem} className="text-[#6B716B] text-lg leading-relaxed mb-8">
                Connecting businesses and families across 220+ countries with transparent pricing, real-time tracking, and zero hidden costs — for over 18 years.
              </motion.p>
              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <Link
                  href="/#rate-calculator"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-semibold px-6 py-3 rounded-xl text-sm transition-all hover:-translate-y-0.5 shadow-sm"
                >
                  Get a Quote <ArrowRight size={14} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 border border-[#E5E8E5] hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] font-semibold px-6 py-3 rounded-xl text-sm transition-all"
                >
                  Contact Our Team
                </Link>
              </motion.div>
            </motion.div>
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

      {/* Stats */}
      <section className="py-14 bg-white border-b border-[#E5E8E5]">
        <motion.div
          className="max-w-5xl mx-auto px-4 grid grid-cols-2 md:grid-cols-4 gap-6"
          variants={fastStagger}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          {STATS.map(s => (
            <motion.div key={s.label} variants={staggerItem} className="text-center">
              <div className="text-4xl font-black text-[#2C6E35] mb-1">{s.val}</div>
              <div className="text-sm text-[#6B716B] font-medium">{s.label}</div>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Story */}
      <section className="py-16 px-4">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-14 items-start">
          <div>
            <h2 className="text-3xl font-bold text-[#171A17] mb-6">Our Story</h2>
            <div className="space-y-4 text-[#6B716B] leading-relaxed">
              <p>
                UniEx International Courier & Freight Services Pvt Ltd was founded with a single mission: make international shipping from India as simple, transparent, and affordable as ordering food online.
              </p>
              <p>
                For too long, customers were forced to make phone calls to get quotes, navigate hidden charges, and trust opaque courier systems with no tracking. We built UniEx to fix all of that — instant online rates, real-time tracking, and doorstep pickup at no extra cost.
              </p>
              <p>
                Today, we serve thousands of customers — students sending documents for university admissions, families sending care packages abroad, and businesses managing their international trade. Our courier partners include DHL, FedEx, UPS, and Aramex, giving us best-in-class reliability at transparent rates.
              </p>
            </div>
            <Link href="/#rate-calculator" className="inline-flex items-center gap-2 mt-8 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors">
              Get Instant Rates <ArrowRight size={15} />
            </Link>
          </div>

          {/* Timeline */}
          <div>
            <h3 className="text-sm font-bold text-[#6B716B] uppercase tracking-widest mb-6">Company Milestones</h3>
            <div className="relative pl-8 border-l-2 border-[#E5E8E5] space-y-8">
              {MILESTONES.map((m, i) => (
                <div key={m.year} className="relative">
                  <div className={`absolute -left-[41px] w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    i === MILESTONES.length - 1
                      ? 'bg-[#2C6E35] border-[#2C6E35]'
                      : 'bg-white border-[#2C6E35]'
                  }`}>
                    {i === MILESTONES.length - 1 && <div className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                  <div className="text-xs font-bold text-[#2C6E35] mb-0.5">{m.year}</div>
                  <div className="font-semibold text-[#171A17] text-sm mb-1">{m.title}</div>
                  <div className="text-xs text-[#6B716B] leading-relaxed">{m.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-16 bg-[#F8FAF8] px-4">
        <div className="max-w-5xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="text-center mb-10">
            <h2 className="text-3xl font-bold text-[#171A17] mb-3">Why Choose UniEx</h2>
            <p className="text-[#6B716B] max-w-xl mx-auto">Everything you need for reliable international shipping — in one place.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 md:grid-cols-3 gap-6"
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            {VALUES.map(({ Icon, title, desc }) => (
              <motion.div
                key={title}
                variants={staggerItem}
                whileHover={{ y: -4, boxShadow: '0 8px 24px rgba(44,110,53,0.08)' }}
                className="bg-white rounded-2xl p-6 border border-[#E5E8E5] transition-shadow"
              >
                <div className="w-10 h-10 bg-[#EAF5EB] rounded-xl flex items-center justify-center mb-4">
                  <Icon size={18} className="text-[#2C6E35]" strokeWidth={2} />
                </div>
                <h3 className="font-semibold text-[#171A17] mb-2">{title}</h3>
                <p className="text-sm text-[#6B716B] leading-relaxed">{desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Courier Partners */}
      <section className="py-14 px-4 border-b border-[#E5E8E5]">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl font-bold text-[#171A17] mb-2">Our Courier Partners</h2>
          <p className="text-[#6B716B] text-sm mb-10">We work exclusively with globally accredited carriers for guaranteed reliability.</p>
          <div className="flex flex-wrap justify-center gap-4">
            {PARTNERS.map(p => (
              <div key={p} className="bg-[#F8FAF8] border border-[#E5E8E5] rounded-2xl px-8 py-5 min-w-[120px] flex items-center justify-center">
                <span className="font-black text-[#171A17] text-lg tracking-tight">{p}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#6B716B] mt-6">All rates are fetched in real-time. We are an authorised service point for DHL and Aramex.</p>
        </div>
      </section>

      {/* Team */}
      <section className="py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold text-[#171A17] mb-3 text-center">Our Teams</h2>
          <p className="text-center text-[#6B716B] mb-10">Specialists across every dimension of international shipping.</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {TEAMS.map(({ name, role, Icon }) => (
              <div key={name} className="text-center bg-[#F8FAF8] rounded-2xl p-6 border border-[#E5E8E5]">
                <div className="w-12 h-12 bg-[#EAF5EB] rounded-xl flex items-center justify-center mx-auto mb-3">
                  <Icon size={20} className="text-[#2C6E35]" strokeWidth={1.75} />
                </div>
                <div className="font-semibold text-[#171A17] text-sm">{name}</div>
                <div className="text-xs text-[#6B716B] mt-1">{role}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Certifications / Trust signals */}
      <section className="py-12 bg-[#F8FAF8] border-t border-[#E5E8E5] px-4">
        <div className="max-w-4xl mx-auto text-center">
          <h3 className="text-sm font-bold text-[#6B716B] uppercase tracking-widest mb-6">Trusted & Certified</h3>
          <div className="flex flex-wrap justify-center gap-6">
            {['GST Registered', 'IATA Affiliate', 'DHL Authorised', 'Aramex Service Point', 'RBI Compliant'].map(cert => (
              <div key={cert} className="flex items-center gap-2 bg-white border border-[#E5E8E5] rounded-full px-4 py-2 text-sm font-medium text-[#171A17]">
                <CheckCircle size={13} className="text-[#2C6E35]" />
                {cert}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-[#1A4A22] text-white text-center px-4">
        <h2 className="text-3xl font-bold mb-4">Ready to ship internationally?</h2>
        <p className="text-green-200 mb-8">Get an instant quote in 30 seconds. No hidden charges.</p>
        <Link href="/#rate-calculator" className="inline-flex items-center gap-2 bg-white text-[#2C6E35] font-bold px-8 py-4 rounded-xl hover:bg-green-50 transition-colors shadow-lg">
          Get Instant Rates <ArrowRight size={16} />
        </Link>
      </section>

      <Footer />
    </div>
  );
}
