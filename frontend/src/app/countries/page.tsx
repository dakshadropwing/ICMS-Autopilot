'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Search, Globe2, Package, ArrowRight, MapPin, Plane } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

const COUNTRIES = [
  { name: 'United States', code: 'US', flag: '🇺🇸', region: 'Americas', transitDays: '3–5', popular: true },
  { name: 'United Kingdom', code: 'GB', flag: '🇬🇧', region: 'Europe', transitDays: '4–6', popular: true },
  { name: 'United Arab Emirates', code: 'AE', flag: '🇦🇪', region: 'Middle East', transitDays: '2–4', popular: true },
  { name: 'Singapore', code: 'SG', flag: '🇸🇬', region: 'Asia Pacific', transitDays: '3–5', popular: true },
  { name: 'Germany', code: 'DE', flag: '🇩🇪', region: 'Europe', transitDays: '5–7', popular: true },
  { name: 'Australia', code: 'AU', flag: '🇦🇺', region: 'Asia Pacific', transitDays: '6–9', popular: true },
  { name: 'Canada', code: 'CA', flag: '🇨🇦', region: 'Americas', transitDays: '5–8', popular: false },
  { name: 'France', code: 'FR', flag: '🇫🇷', region: 'Europe', transitDays: '5–7', popular: false },
  { name: 'Japan', code: 'JP', flag: '🇯🇵', region: 'Asia Pacific', transitDays: '4–6', popular: false },
  { name: 'Netherlands', code: 'NL', flag: '🇳🇱', region: 'Europe', transitDays: '5–7', popular: false },
  { name: 'Hong Kong', code: 'HK', flag: '🇭🇰', region: 'Asia Pacific', transitDays: '3–5', popular: false },
  { name: 'Saudi Arabia', code: 'SA', flag: '🇸🇦', region: 'Middle East', transitDays: '3–5', popular: false },
  { name: 'Malaysia', code: 'MY', flag: '🇲🇾', region: 'Asia Pacific', transitDays: '3–5', popular: false },
  { name: 'Italy', code: 'IT', flag: '🇮🇹', region: 'Europe', transitDays: '5–7', popular: false },
  { name: 'China', code: 'CN', flag: '🇨🇳', region: 'Asia Pacific', transitDays: '5–8', popular: false },
  { name: 'South Africa', code: 'ZA', flag: '🇿🇦', region: 'Africa', transitDays: '7–10', popular: false },
  { name: 'Brazil', code: 'BR', flag: '🇧🇷', region: 'Americas', transitDays: '8–12', popular: false },
  { name: 'New Zealand', code: 'NZ', flag: '🇳🇿', region: 'Asia Pacific', transitDays: '7–10', popular: false },
  { name: 'Switzerland', code: 'CH', flag: '🇨🇭', region: 'Europe', transitDays: '5–7', popular: false },
  { name: 'Thailand', code: 'TH', flag: '🇹🇭', region: 'Asia Pacific', transitDays: '4–6', popular: false },
  { name: 'Kuwait', code: 'KW', flag: '🇰🇼', region: 'Middle East', transitDays: '3–5', popular: false },
  { name: 'Qatar', code: 'QA', flag: '🇶🇦', region: 'Middle East', transitDays: '3–5', popular: false },
  { name: 'Bahrain', code: 'BH', flag: '🇧🇭', region: 'Middle East', transitDays: '3–5', popular: false },
  { name: 'Oman', code: 'OM', flag: '🇴🇲', region: 'Middle East', transitDays: '3–5', popular: false },
  { name: 'Spain', code: 'ES', flag: '🇪🇸', region: 'Europe', transitDays: '6–8', popular: false },
  { name: 'Indonesia', code: 'ID', flag: '🇮🇩', region: 'Asia Pacific', transitDays: '5–8', popular: false },
  { name: 'Belgium', code: 'BE', flag: '🇧🇪', region: 'Europe', transitDays: '5–7', popular: false },
  { name: 'Kenya', code: 'KE', flag: '🇰🇪', region: 'Africa', transitDays: '6–9', popular: false },
];

const REGIONS = ['All', 'Americas', 'Europe', 'Asia Pacific', 'Middle East', 'Africa'];

const containerVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35 } },
};

export default function CountriesPage() {
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('All');

  const filtered = useMemo(() => {
    return COUNTRIES.filter((c) => {
      const matchSearch = c.name.toLowerCase().includes(search.toLowerCase());
      const matchRegion = region === 'All' || c.region === region;
      return matchSearch && matchRegion;
    });
  }, [search, region]);

  const popular = COUNTRIES.filter((c) => c.popular);

  return (
    <main className="min-h-screen bg-[#060E07] text-white font-sans">

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative py-24 px-4 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#1a4d2230_0%,_transparent_70%)]" />
        <div className="absolute top-20 left-1/4 w-72 h-72 bg-[#2C6E35]/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-[#1a4d22]/10 rounded-full blur-3xl" />

        <div className="max-w-5xl mx-auto text-center relative z-10">
          <motion.div variants={fadeUp} initial="hidden" animate="show">
            <span className="inline-flex items-center gap-2 bg-[#2C6E35]/20 border border-[#2C6E35]/40 text-[#4ade80] text-sm font-medium px-4 py-1.5 rounded-full mb-6">
              <Globe2 size={14} /> 180+ Countries & Territories
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 leading-tight">
              We Ship <span className="text-[#4ade80]">Everywhere</span><br />
              You Need To Go
            </h1>
            <p className="text-lg text-white/60 max-w-2xl mx-auto mb-10">
              From express international deliveries to economy options — UniEx connects
              India to the world with reliable, trackable courier services.
            </p>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#3a8f45] text-white font-semibold px-7 py-3.5 rounded-xl transition-all duration-200 shadow-lg shadow-[#2C6E35]/30"
            >
              <Package size={18} /> Get a Quote <ArrowRight size={16} />
            </Link>
          </motion.div>
        </div>
      </section>

      {/* ── POPULAR DESTINATIONS ─────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 pb-12">
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }}>
          <div className="flex items-center gap-3 mb-6">
            <Plane size={20} className="text-[#4ade80]" />
            <h2 className="text-xl font-semibold text-white">Popular Destinations</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {popular.map((c) => (
              <Link
                key={c.code}
                href={`/pricing?to=${c.code}`}
                className="group flex flex-col items-center gap-2 bg-white/5 hover:bg-[#2C6E35]/20 border border-white/10 hover:border-[#2C6E35]/50 rounded-2xl p-4 transition-all duration-200"
              >
                <span className="text-3xl">{c.flag}</span>
                <span className="text-sm font-medium text-white/80 group-hover:text-white text-center leading-tight">
                  {c.name}
                </span>
                <span className="text-xs text-[#4ade80] font-medium">{c.transitDays} days</span>
              </Link>
            ))}
          </div>
        </motion.div>
      </section>

      {/* ── SEARCH + FILTER ──────────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 pb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              placeholder="Search country..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white/5 border border-white/10 focus:border-[#2C6E35]/60 outline-none rounded-xl pl-10 pr-4 py-3 text-white placeholder:text-white/30 transition-colors"
            />
          </div>
          {/* Region filter */}
          <div className="flex gap-2 flex-wrap">
            {REGIONS.map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-all duration-150 ${
                  region === r
                    ? 'bg-[#2C6E35] border-[#2C6E35] text-white shadow-lg shadow-[#2C6E35]/20'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:border-white/20'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ── COUNTRIES GRID ───────────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 pb-24">
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-white/40">
            <Globe2 size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-lg">No countries found for &ldquo;{search}&rdquo;</p>
          </div>
        ) : (
          <>
            <p className="text-white/40 text-sm mb-5">
              Showing <span className="text-white/70 font-medium">{filtered.length}</span> countries
            </p>
            <motion.div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
              variants={containerVariants}
              initial="hidden"
              animate="show"
              key={`${search}-${region}`}
            >
              {filtered.map((c) => (
                <motion.div key={c.code} variants={cardVariants}>
                  <Link
                    href={`/pricing?to=${c.code}`}
                    className="group flex items-center gap-4 bg-white/5 hover:bg-[#2C6E35]/15 border border-white/10 hover:border-[#2C6E35]/40 rounded-2xl p-4 transition-all duration-200"
                  >
                    <span className="text-3xl shrink-0">{c.flag}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-white group-hover:text-[#4ade80] transition-colors truncate">
                        {c.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <MapPin size={11} className="text-white/30 shrink-0" />
                        <span className="text-xs text-white/40">{c.region}</span>
                        <span className="text-xs text-[#4ade80] ml-auto font-medium">{c.transitDays}d</span>
                      </div>
                    </div>
                    <ArrowRight size={14} className="text-white/20 group-hover:text-[#4ade80] shrink-0 transition-colors" />
                  </Link>
                </motion.div>
              ))}
            </motion.div>
          </>
        )}
      </section>

      {/* ── CTA BANNER ───────────────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 pb-20">
        <div className="bg-gradient-to-r from-[#2C6E35]/30 to-[#1a4d22]/20 border border-[#2C6E35]/30 rounded-3xl p-10 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold mb-3">
            Don&apos;t see your country?
          </h2>
          <p className="text-white/60 mb-6 max-w-xl mx-auto">
            We cover 180+ countries. Contact our team for a custom quote to any destination.
          </p>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 bg-white text-[#0C2510] hover:bg-[#4ade80] font-semibold px-7 py-3 rounded-xl transition-all duration-200"
          >
            Contact Us <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </main>
  );
}
