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
      <section className="bg-gradient-to-b from-[var(--ink-deep)] via-[#163D1C] to-[#1D4F24] text-white section-hero px-4">
        <motion.div
          className="max-w-4xl mx-auto text-center"
          variants={staggerContainer}
          initial="hidden"
          animate="show"
        >
          <motion.span variants={staggerItem} className="inline-block bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold uppercase tracking-widest px-4 py-1.5 rounded-full mb-6">
            Our Services
          </motion.span>
          <motion.h1 variants={staggerItem} className="h1-hero mb-4">
            Shipping Solutions for{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-amber-200 to-emerald-100 bg-clip-text text-transparent">
              Every Need
            </span>
          </motion.h1>
          <motion.p variants={staggerItem} className="text-white/70 text-lg max-w-2xl mx-auto">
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
      <section className="max-w-6xl mx-auto px-4 section">
        <motion.div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          {SERVICES.map(({ icon: Icon, title, description, link, color }) => (
            <motion.div key={title} variants={staggerItem}>
              <Link
                href={link}
                className="group border border-gray-100 rounded-2xl p-6 hover:shadow-lg hover:border-brand/30 transition-all bg-white block h-full"
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                  style={{ backgroundColor: color + '15' }}
                >
                  <Icon size={22} style={{ color }} />
                </div>
                <h3 className="text-lg font-bold text-ink mb-2">{title}</h3>
                <p className="text-sm text-ink-soft leading-relaxed mb-4">{description}</p>
                <div className="flex items-center gap-1 text-sm font-semibold text-brand group-hover:gap-2 transition-all">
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
        className="bg-gray-50 border-t border-gray-100 section px-4 text-center"
      >
        <h2 className="h2-section mb-3">Ready to ship?</h2>
        <p className="text-ink-soft text-sm mb-6 max-w-md mx-auto">
          Get an instant quote in seconds — no account needed.
        </p>
        <Link href="/pricing" className="btn-primary">
          Calculate my rate <ArrowRight size={14} />
        </Link>
      </motion.section>
    </div>
  );
}
