import React from 'react';
import Link from 'next/link';
import { Package, Globe, FileText, Truck, Shield, Clock, ArrowRight } from 'lucide-react';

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
      <section className="bg-gradient-to-b from-[#0F2B13] via-[#163D1C] to-[#1D4F24] text-white py-20 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <span className="inline-block bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold uppercase tracking-widest px-4 py-1.5 rounded-full mb-6">
            Our Services
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold mb-4 leading-tight">
            Shipping Solutions for{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-amber-200 to-emerald-100 bg-clip-text text-transparent">
              Every Need
            </span>
          </h1>
          <p className="text-white/70 text-lg max-w-2xl mx-auto">
            From urgent documents to heavy cargo — UniEx handles every type of shipment with speed, reliability, and full transparency.
          </p>
          <div className="mt-8 flex flex-wrap gap-4 justify-center">
            <Link href="/pricing" className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors">
              Get a Quote
            </Link>
            <Link href="/contact" className="bg-white/10 hover:bg-white/20 text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors border border-white/20">
              Talk to Us
            </Link>
          </div>
        </div>
      </section>

      {/* Services Grid */}
      <section className="max-w-6xl mx-auto px-4 py-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {SERVICES.map(({ icon: Icon, title, description, link, color }) => (
            <Link
              key={title}
              href={link}
              className="group border border-gray-100 rounded-2xl p-6 hover:shadow-lg hover:border-[#2C6E35]/30 transition-all bg-white"
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                style={{ backgroundColor: color + '15' }}
              >
                <Icon size={22} style={{ color }} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">{title}</h3>
              <p className="text-sm text-gray-500 leading-relaxed mb-4">{description}</p>
              <div className="flex items-center gap-1 text-sm font-semibold text-[#2C6E35] group-hover:gap-2 transition-all">
                Learn more <ArrowRight size={14} />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-gray-50 border-t border-gray-100 py-16 px-4 text-center">
        <h2 className="text-2xl font-bold text-gray-900 mb-3">Ready to ship?</h2>
        <p className="text-gray-500 text-sm mb-6 max-w-md mx-auto">
          Get an instant quote in seconds — no account needed.
        </p>
        <Link href="/pricing" className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-colors inline-flex items-center gap-2">
          Calculate my rate <ArrowRight size={14} />
        </Link>
      </section>
    </div>
  );
}
