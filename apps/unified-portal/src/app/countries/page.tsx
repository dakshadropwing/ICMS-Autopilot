'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Search, Globe2, Package, ArrowRight, MapPin, Plane } from 'lucide-react';
import { fadeUp, blurUp, popIn, fastStagger, staggerContainer, VIEW_ONCE } from '@/lib/motion';
import { COUNTRIES, REGIONS } from '@/lib/countries';
import CountryFlag from '@/components/CountryFlag';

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

  const popular = COUNTRIES.filter((c) => c.recommended);

  return (
    <main className="min-h-screen bg-[var(--ink-deep)] text-white font-sans">

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative py-16 px-4 overflow-hidden fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#1a4d2230_0%,_transparent_70%)]" />
        <div className="absolute top-20 left-1/4 w-72 h-72 bg-brand/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-[#1a4d22]/10 rounded-full blur-3xl" />

        <div className="max-w-5xl mx-auto text-center relative z-10">
          {/* Hero elements cascade rather than appearing as one block. */}
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.span
              variants={popIn}
              className="glass-dark-strong inline-flex items-center gap-2 text-emerald-300 text-[11px] font-bold uppercase tracking-widest px-4 py-1.5 rounded-full mb-7"
            >
              <Globe2 size={14} /> 180+ Countries &amp; Territories
            </motion.span>
            <motion.h1 variants={blurUp} className="h1-hero mb-5 text-white">
              We ship <span className="gradient-text-accent">everywhere</span><br />
              you need to go.
            </motion.h1>
            <motion.p
              variants={fadeUp}
              className="text-lg font-medium text-white/60 max-w-2xl mx-auto mb-10"
            >
              From express international deliveries to economy options — UniEx connects
              India to the world with reliable, trackable courier services.
            </motion.p>
            <motion.div variants={fadeUp}>
              <Link
                href="/pricing"
                className="btn-primary shadow-lg shadow-brand/30"
              >
                <Package size={18} /> Get a Quote <ArrowRight size={16} />
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ── POPULAR DESTINATIONS ─────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 pb-12 fx fx-dark-dots">
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }}>
          <div className="flex items-center gap-3 mb-6">
            <p className="eyebrow text-emerald-300"><Plane size={14} /> Popular destinations</p>
          </div>
          <motion.div
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
          >
            {popular.map((c) => (
              <motion.div key={c.code} variants={popIn} whileHover={{ y: -4 }}>
                <Link
                  href={`/pricing?to=${c.code}`}
                  className="glass-dark group flex flex-col items-center gap-2.5 hover:bg-brand/20 hover:border-brand/50 rounded-2xl p-4 transition-all duration-200 h-full"
                >
                  <CountryFlag code={c.code} country={c.name} size="lg" className="shadow-xs" />
                  <span className="text-sm font-medium text-white/80 group-hover:text-white text-center leading-tight">
                    {c.name}
                  </span>
                  <span className="text-xs text-[#4ade80] font-medium">{c.transitDays} days</span>
                </Link>
              </motion.div>
            ))}
          </motion.div>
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
              className="w-full bg-white/5 border border-white/10 focus:border-brand/60 outline-none rounded-xl pl-10 pr-4 py-3 text-white placeholder:text-white/30 transition-colors"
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
                    ? 'bg-brand border-brand text-white shadow-lg shadow-brand/20'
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
      <section className="max-w-6xl mx-auto px-4 pb-24 fx fx-dark-mesh">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-white/40">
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
                    className="group flex items-center gap-4 bg-white/5 hover:bg-brand/15 border border-white/10 hover:border-brand/40 rounded-2xl p-4 transition-all duration-200"
                  >
                    <CountryFlag code={c.code} country={c.name} size="md" className="shrink-0 shadow-xs" />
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
      <section className="max-w-6xl mx-auto px-4 pb-20 fx fx-dark-dots">
        <div className="glass-dark-strong bg-gradient-to-r from-brand/30 to-[#1a4d22]/20 rounded-3xl p-10 text-center">
          <h2 className="h2-section text-white mb-3">
            Don&apos;t see your country?
          </h2>
          <p className="text-white/60 font-medium mb-6 max-w-xl mx-auto">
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
