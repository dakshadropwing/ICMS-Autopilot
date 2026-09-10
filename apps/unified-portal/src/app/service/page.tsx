'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Package, Globe, FileText, Truck, Shield, Clock, ArrowRight } from 'lucide-react';
import { fadeUp, staggerContainer, staggerItem, VIEW_ONCE } from '@/lib/motion';

const SERVICES = [
  {
    icon: Globe,
    title: 'International Shipping',
    description: 'Door-to-door delivery to 220+ countries with real-time tracking, customs support, and competitive rates.',
    link: '/pricing',
    color: '#2C6E35',
  },
  {
    icon: Package,
    title: 'Express Courier',
    description: 'Priority express service for time-sensitive parcels. Delivered in 1–3 business days to major destinations.',
    link: '/pricing',
    color: '#1a6b3c',
  },
  {
    icon: FileText,
    title: 'Document Shipping',
    description: 'Fast and secure delivery of legal documents, contracts, and business correspondence worldwide.',
    link: '/pricing',
    color: '#2C6E35',
  },
  {
    icon: Truck,
    title: 'Freight & Cargo',
    description: 'Cost-effective air and sea freight solutions for heavy and oversized shipments. Full-service logistics support.',
    link: '/contact',
    color: '#1a6b3c',
  },
  {
    icon: Shield,
    title: 'Insured Shipping',
    description: 'Add comprehensive insurance coverage for high-value shipments and peace of mind on every delivery.',
    link: '/customise',
    color: '#2C6E35',
  },
  {
    icon: Clock,
    title: 'Same-Day Pickup',
    description: 'Book before 1 PM and our executive will collect your parcel the same day from your location.',
    link: '/contact',
    color: '#1a6b3c',
  },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen bg-white font-sans">
      {/* Hero */}
      <section className="bg-gradient-to-b from-[var(--ink-deep)] via-[#163D1C] to-[#1D4F24] text-white section-hero px-4 fx fx-dark-mesh fx-grain">
        <motion.div
          className="max-w-4xl mx-auto text-center"
          variants={staggerContainer}
          initial="hidden"
          animate="show"
        >
          <motion.div variants={staggerItem} className="glass-dark-strong mb-7 inline-flex items-center gap-2 rounded-full px-4 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)] animate-pulse" aria-hidden="true" />
            <span className="text-[11px] font-bold uppercase tracking-widest text-white">Our Services</span>
          </motion.div>
          <motion.h1 variants={staggerItem} className="h1-hero mb-6">
            Shipping solutions for{' '}
            <span className="gradient-text-accent">every need.</span>
          </motion.h1>
          <motion.p variants={staggerItem} className="text-white/80 text-lg font-medium leading-relaxed max-w-2xl mx-auto">
            From urgent documents to heavy cargo — UniEx handles every type of shipment with speed, reliability, and full transparency.
          </motion.p>
          <motion.div variants={staggerItem} className="mt-8 flex flex-wrap gap-4 justify-center">
            <Link href="/pricing" className="btn-primary">
              Get a Quote
            </Link>
            <Link href="/contact" className="bg-white/10 hover:bg-white/20 text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors border border-white/20">
              Talk to Us
            </Link>
          </motion.div>
        </motion.div>
      </section>

      {/* Services Grid */}
      <section className="max-w-6xl mx-auto px-4 section fx fx-mesh">
        <motion.div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          {SERVICES.map(({ icon: Icon, title, description, link, color }) => (
            <motion.div key={title} variants={staggerItem} whileHover={{ y: -5 }}>
              <Link
                href={link}
                className="group card rounded-3xl p-7 transition-all hover:shadow-xl hover:border-brand/30 block h-full"
              >
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center mb-5 shadow-sm"
                  style={{ backgroundColor: color + '15' }}
                >
                  <Icon size={24} style={{ color }} strokeWidth={2} />
                </div>
                <h3 className="text-lg font-bold text-ink mb-2">{title}</h3>
                <p className="text-sm font-medium text-ink-soft leading-relaxed mb-5">{description}</p>
                <div className="flex items-center gap-1 text-sm font-bold text-brand group-hover:gap-2 transition-all">
                  Learn more <ArrowRight size={14} />
                </div>
              </Link>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* CTA */}
      <motion.section
        variants={fadeUp}
        initial="hidden"
        whileInView="show"
        viewport={VIEW_ONCE}
        className="bg-[#F9FBF9] border-t border-gray-100 section px-4 text-center"
      >
        <p className="eyebrow justify-center mb-3">Get started</p>
        <h2 className="h2-section mb-3">Ready to ship?</h2>
        <p className="text-ink-soft text-sm font-medium mb-6 max-w-md mx-auto">
          Get an instant quote in seconds — no account needed.
        </p>
        <Link href="/pricing" className="btn-primary">
          Calculate my rate <ArrowRight size={14} />
        </Link>
      </motion.section>
    </div>
  );
}
