'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Check, Calculator, Clock, ShieldCheck, Truck, Package, Globe, ChevronDown, Loader2, AlertCircle, Sparkles, BadgeCheck, Zap, Link2, History, Info, X, Send, CheckCircle2 } from 'lucide-react';
import Footer from '@/components/Footer';
import CourierLogo from '@/components/CourierLogo';
import { pricingApi, crmApi, CourierOption } from '@/lib/api';
import { fadeUp, fastStagger, staggerItem, staggerContainer, VIEW_ONCE } from '@/lib/motion';
import { RECOMMENDED_COUNTRIES } from '@/lib/countries';

const RECENT_SEARCHES_KEY = 'uniex_recent_rate_searches_v1';

interface RecentSearch { destination_country: string; actual_weight: string; category: string }

function loadRecentSearches(): RecentSearch[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(window.localStorage.getItem(RECENT_SEARCHES_KEY) || '[]'); }
  catch { return []; }
}

function saveRecentSearch(entry: RecentSearch) {
  if (typeof window === 'undefined') return;
  const existing = loadRecentSearches().filter(
    s => !(s.destination_country === entry.destination_country && s.actual_weight === entry.actual_weight && s.category === entry.category)
  );
  const next = [entry, ...existing].slice(0, 5);
  window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  return next;
}

// Couriers quote "3-6 Business Days" style strings — pull out the first
// number so options can be ranked by speed, not just by price.
function parseMinDays(estimate: string): number {
  const match = estimate.match(/\d+/);
  return match ? parseInt(match[0], 10) : Infinity;
}

// Alphabetical — a shipper scanning for their category shouldn't have to
// guess where in the row it landed.
const CATEGORIES = ['clothing', 'documents', 'electronics', 'other', 'parcel'];

const COURIERS: Record<string, { badge: string }> = {
  DHL:      { badge: 'bg-red-50 text-red-700 border-red-200' },
  FedEx:    { badge: 'bg-[var(--brand-light)] text-[var(--brand-dark)] border-[var(--brand-tint-border)]' },
  UPS:      { badge: 'bg-[var(--brand-light)] text-[var(--brand-dark)] border-[var(--brand-tint-border)]' },
  Aramex:   { badge: 'bg-[var(--brand-light)] text-[var(--brand-dark)] border-[var(--brand-tint-border)]' },
  Atlantic: { badge: 'bg-[var(--brand-light)] text-[var(--brand-dark)] border-[var(--brand-tint-border)]' },
};

const WHAT_IS_INCLUDED = [
  { Icon: Truck,   label: 'Free Doorstep Pickup', desc: 'Our executive comes directly to your location at zero extra cost, saving you a trip.' },
  { Icon: Package, label: 'Customs Clearance', desc: 'We expertly manage and guide you through export documentation and paperwork.' },
  { Icon: Globe,   label: 'Live AWB Tracking', desc: "Track your shipment globally at every milestone via the carrier's official network." },
  { Icon: ShieldCheck,  label: 'GST Invoice Included', desc: 'No hidden taxes. Our quotes have 18% GST and fuel surcharges already factored in.' },
];

const FAQ = [
  { q: 'Are these live rates or estimates?', a: "Live rates pulled from the courier's pricing API the moment you calculate. What you see is what you pay (subject to final weight verification at pickup)." },
  { q: 'What is volumetric weight?', a: 'Couriers charge based on whichever is greater — actual weight or volumetric weight (L×W×H cm ÷ 5000). Enter dimensions to see the exact chargeable weight.' },
  { q: 'Is GST included?', a: 'Yes. All prices shown are all-inclusive: base rate + fuel surcharge + 18% GST. No surprises at checkout.' },
  { q: 'How do I pay?', a: 'We accept online payment via Razorpay (credit/debit cards, UPI, net banking) as well as cash on pickup. After booking, a secure payment link is sent to your registered mobile and email.' },
];

export default function PricingPage() {
  const [form, setForm] = useState({
    destination_country: '',
    actual_weight: '',
    length: '',
    width: '',
    height: '',
    category: 'documents',
  });
  const [results, setResults] = useState<CourierOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ destination_country?: string; actual_weight?: string }>({});
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Custom Quotation Request Modal state
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [quoteSuccessMsg, setQuoteSuccessMsg] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);
  const [quoteFormError, setQuoteFormError] = useState('');
  const [quoteForm, setQuoteForm] = useState({
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    destination_country: '',
    origin_pincode: '',
    actual_weight: '2.5',
    length: '',
    width: '',
    height: '',
    category: 'documents',
    notes: '',
  });

  const openCustomQuoteModal = () => {
    setQuoteForm(qf => ({
      ...qf,
      destination_country: form.destination_country || qf.destination_country,
      actual_weight: form.actual_weight || qf.actual_weight,
      length: form.length || qf.length,
      width: form.width || qf.width,
      height: form.height || qf.height,
      category: form.category || qf.category,
    }));
    setQuoteSuccessMsg('');
    setQuoteFormError('');
    setShowQuoteModal(true);
  };

  const handleCustomQuoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteFormError('');
    if (!quoteForm.destination_country || !quoteForm.customer_name || !quoteForm.customer_phone) {
      setQuoteFormError('Please fill in your name, contact phone, and destination country.');
      return;
    }

    setSubmittingQuote(true);
    try {
      const res = await crmApi.requestCustomerQuote({
        customer_name: quoteForm.customer_name,
        customer_email: quoteForm.customer_email || undefined,
        customer_phone: quoteForm.customer_phone,
        destination_country: quoteForm.destination_country,
        origin_pincode: quoteForm.origin_pincode || undefined,
        actual_weight: parseFloat(quoteForm.actual_weight) || 1.0,
        length: quoteForm.length ? parseFloat(quoteForm.length) : undefined,
        width: quoteForm.width ? parseFloat(quoteForm.width) : undefined,
        height: quoteForm.height ? parseFloat(quoteForm.height) : undefined,
        category: quoteForm.category,
        notes: quoteForm.notes || undefined,
      });
      setQuoteSuccessMsg(`Your quotation request #${res.quote_number} has been submitted! Our staff will review vendor tariffs and confirm your rate.`);
    } catch (err: any) {
      setQuoteFormError(err.message || 'Failed to submit quotation request.');
    } finally {
      setSubmittingQuote(false);
    }
  };

  useEffect(() => { setRecentSearches(loadRecentSearches()); }, []);

  const set = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    if (k === 'destination_country' || k === 'actual_weight') {
      setFieldErrors(fe => ({ ...fe, [k]: undefined }));
    }
  };

  // Live volumetric-weight preview: pure client-side math, no request needed,
  // so a shipper sees the chargeable-weight impact of dimensions as they type
  // instead of only finding out after hitting calculate.
  const volumetricWeight = (() => {
    const l = parseFloat(form.length), w = parseFloat(form.width), h = parseFloat(form.height);
    if (!l || !w || !h) return null;
    return Math.round((l * w * h / 5000) * 100) / 100;
  })();
  const actualWeightNum = parseFloat(form.actual_weight) || 0;
  const previewChargeable = volumetricWeight !== null ? Math.max(volumetricWeight, actualWeightNum) : null;

  const runSearch = async (overrides?: Partial<typeof form>) => {
    const activeForm = overrides ? { ...form, ...overrides } : form;
    const destCountry = (activeForm.destination_country || '').trim();
    const weightVal = parseFloat(activeForm.actual_weight);
    const nextFieldErrors: typeof fieldErrors = {};
    if (!destCountry) nextFieldErrors.destination_country = 'Enter a destination country.';
    if (isNaN(weightVal) || weightVal <= 0) nextFieldErrors.actual_weight = 'Enter a valid positive weight.';
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    setError(null);
    setResults(null);

    if (typeof window !== 'undefined' && window.innerWidth < 768) {
       setTimeout(() => window.scrollBy({ top: 300, behavior: 'smooth' }), 300);
    }

    try {
      const payload = {
        destination_country: destCountry,
        actual_weight: weightVal,
        ...(activeForm.length  && { length:  parseFloat(activeForm.length)  }),
        ...(activeForm.width   && { width:   parseFloat(activeForm.width)   }),
        ...(activeForm.height  && { height:  parseFloat(activeForm.height)  }),
        category: activeForm.category,
      };
      const data = await pricingApi.calculate(payload);
      setResults(data.options);
      setRecentSearches(saveRecentSearch({
        destination_country: destCountry, actual_weight: activeForm.actual_weight, category: activeForm.category,
      }) || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not fetch rates. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const calculate = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch();
  };

  const rerunRecent = (entry: RecentSearch) => {
    setForm(f => ({ ...f, ...entry }));
    runSearch(entry);
  };

  const copyQuoteLink = (opt: CourierOption, idx: number) => {
    const url = `${window.location.origin}/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2000);
    });
  };

  return (
    <div className="min-h-screen bg-white">

      {/* ── HERO ─────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-14 pb-24 sm:pt-20 sm:pb-32 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 gradient-brand" />
        <div className="absolute inset-0 opacity-40">
          <Image
            src="/images/tungart7-truck-8656658_1920.jpg"
            alt=""
            fill
            sizes="100vw"
            className="object-cover object-center mix-blend-overlay"
            priority
          />
        </div>
        {/* Ambient glow orbs — pure decoration, static (no motion cost) */}
        <div aria-hidden className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute top-10 right-0 h-72 w-72 rounded-full bg-[var(--accent-primary)]/20 blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-white" />

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.div variants={staggerItem} className="glass-dark-strong mb-7 inline-flex items-center gap-2 rounded-full px-4 py-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)] animate-pulse" aria-hidden="true" />
              <span className="text-[11px] font-bold uppercase tracking-widest text-white">Live courier rate engine</span>
            </motion.div>
            <motion.h1 variants={staggerItem} className="h1-hero mb-6 text-white">
              Compare &amp; book in <br className="hidden sm:block" />
              <span className="gradient-text-accent">under 3 minutes.</span>
            </motion.h1>
            <motion.p variants={staggerItem} className="mx-auto max-w-2xl text-lg font-medium leading-relaxed text-white/85 md:text-xl">
              Real-time rates from DHL, FedEx, UPS, Aramex and Atlantic — all-inclusive, with free doorstep pickup on every booking.
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* ── RATE CALCULATOR ──────────────────────────────────────── */}
      <section id="pricing-calculator" className="relative z-20 -mt-28 px-4 pb-24 sm:-mt-36">
        <div className="mx-auto max-w-5xl">
          <motion.div
            variants={fadeUp} initial="hidden" animate="show"
            className="rounded-[2rem] border border-black/5 bg-white p-6 shadow-[0_30px_80px_-20px_rgb(15,26,17,0.25)] sm:p-10"
          >
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">

              {/* Form Side */}
              <div className="flex flex-col justify-center lg:col-span-5">
                <div className="mb-8 flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-light">
                    <Calculator size={24} className="text-brand" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-ink">Rate Calculator</h2>
                    <p className="mt-0.5 text-xs font-semibold text-ink-muted">Instant quotes to 220+ countries</p>
                  </div>
                </div>

                <form onSubmit={calculate} className="space-y-5">
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-soft">Destination Country *</label>
                    <input
                      required
                      value={form.destination_country}
                      onChange={e => set('destination_country', e.target.value)}
                      placeholder="e.g. United States, Germany"
                      className={`w-full rounded-xl border bg-[#F9FBF9] px-4 py-3.5 text-sm font-semibold text-ink shadow-sm transition-all placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-4 ${
                        fieldErrors.destination_country
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                          : 'border-hairline focus:border-brand focus:ring-brand-light'
                      }`}
                    />
                    {fieldErrors.destination_country && (
                      <p className="mt-1.5 text-xs font-semibold text-red-600">{fieldErrors.destination_country}</p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {RECOMMENDED_COUNTRIES.map(country => (
                        <button
                          key={country}
                          type="button"
                          onClick={() => set('destination_country', country)}
                          className={`rounded-lg border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider shadow-sm transition-all ${
                            form.destination_country === country
                              ? 'border-brand bg-brand text-white'
                              : 'border-gray-200 bg-white text-ink-soft hover:border-brand/50 hover:text-brand'
                          }`}
                        >
                          {country}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-soft">Weight (kg) *</label>
                    <input
                      required
                      type="number" step="0.1" min="0.1"
                      value={form.actual_weight}
                      onChange={e => set('actual_weight', e.target.value)}
                      placeholder="e.g. 0.5"
                      className={`w-full rounded-xl border bg-[#F9FBF9] px-4 py-3.5 text-sm font-semibold text-ink shadow-sm transition-all placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-4 ${
                        fieldErrors.actual_weight
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                          : 'border-hairline focus:border-brand focus:ring-brand-light'
                      }`}
                    />
                    {fieldErrors.actual_weight && (
                      <p className="mt-1.5 text-xs font-semibold text-red-600">{fieldErrors.actual_weight}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-soft">Shipment Category</label>
                    <div className="flex flex-wrap gap-2">
                      {CATEGORIES.map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => set('category', c)}
                          className={`rounded-xl border px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider shadow-sm transition-all ${
                            form.category === c
                              ? 'border-brand bg-brand text-white'
                              : 'border-gray-200 bg-white text-ink-soft hover:border-brand hover:text-brand'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                      Dimensions (cm) <span className="ml-1 font-medium normal-case tracking-normal text-ink-muted">— optional for volumetric weight</span>
                    </label>
                    <div className="grid grid-cols-3 gap-3">
                      {(['length', 'width', 'height'] as const).map(dim => (
                        <input
                          key={dim}
                          type="number" min="1" step="1"
                          value={form[dim]}
                          onChange={e => set(dim, e.target.value)}
                          placeholder={dim.charAt(0).toUpperCase() + dim.slice(1)}
                          className="w-full rounded-xl border border-hairline bg-[#F9FBF9] px-3 py-3 text-sm font-semibold text-ink shadow-sm transition-all placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-light"
                        />
                      ))}
                    </div>
                    {volumetricWeight !== null && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-brand-light/60 px-3 py-2 text-xs font-semibold text-ink-soft">
                        <Info size={13} className="mt-0.5 shrink-0 text-brand" />
                        <span>
                          Volumetric weight: <strong className="text-ink">{volumetricWeight} kg</strong>.
                          {' '}Chargeable weight will be <strong className="text-brand">{previewChargeable} kg</strong>
                          {volumetricWeight > actualWeightNum ? ' (volumetric rule applies).' : '.'}
                        </span>
                      </div>
                    )}
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={loading}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-4 text-sm font-bold text-white shadow-[var(--shadow-glow-brand)] transition-all hover:bg-brand-dark disabled:opacity-60"
                  >
                    {loading ? <><Loader2 size={18} className="animate-spin" /> Calculating rates…</> : <><Calculator size={18} /> Reveal lowest rates</>}
                  </motion.button>
                </form>
              </div>

              {/* Vertical Divider */}
              <div className="mx-auto hidden h-full border-l-2 border-dashed border-gray-100 lg:col-span-1 lg:block" />

              {/* Results Side */}
              <div className="flex flex-col lg:col-span-6">

                {!results && !error && !loading && (
                  <div className="flex flex-1 flex-col items-center justify-center py-12 text-center lg:py-0">
                    <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border border-gray-100 bg-[#F9FBF9] shadow-sm">
                      <Globe size={32} className="text-gray-300" strokeWidth={2} />
                    </div>
                    <h3 className="mb-2 text-xl font-bold text-ink">Awaiting details</h3>
                    <p className="max-w-sm text-sm font-medium text-ink-soft">
                      Fill out your shipment details on the left and hit calculate to instantly compare rates across our global carrier network.
                    </p>

                    {recentSearches.length > 0 && (
                      <div className="mt-8 w-full max-w-sm">
                        <p className="mb-3 flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          <History size={13} /> Recent searches
                        </p>
                        <div className="flex flex-wrap justify-center gap-2">
                          {recentSearches.map((s, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => rerunRecent(s)}
                              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-ink-soft shadow-sm transition-all hover:border-brand hover:text-brand"
                            >
                              {s.destination_country} · {s.actual_weight}kg
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {loading && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-6 py-12 text-center lg:py-0">
                     <div className="h-16 w-16 animate-spin rounded-full border-4 border-brand border-t-transparent shadow-lg" />
                     <div className="animate-pulse text-lg font-bold uppercase tracking-wider text-ink">Querying live rate cards…</div>
                  </div>
                )}

                {error && (
                  <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-5 flex items-start gap-4 rounded-2xl border-2 border-red-200 bg-red-50 p-6 text-sm text-red-800">
                    <AlertCircle size={24} className="mt-0.5 shrink-0 text-red-600" />
                    <div>
                      <div className="mb-1 text-base font-bold">Could not fetch rates</div>
                      <div className="font-medium text-red-700">{error}</div>
                    </div>
                  </motion.div>
                )}

                {results && results.length > 0 && (
                  <motion.div className="space-y-4" variants={fastStagger} initial="hidden" animate="show">
                    <div className="mb-6 flex items-center justify-between rounded-xl border border-gray-100 bg-[#F9FBF9] p-4">
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-brand">
                        <Sparkles size={13} />
                        {results.length} carrier option{results.length > 1 ? 's' : ''} found
                      </div>
                      {results[0] && (
                        <div className="text-[11px] font-bold text-ink-soft">
                          Chargeable: <strong className="ml-1 text-sm text-ink">{results[0].chargeable_weight} kg</strong>
                          {results[0].volumetric_weight > results[0].actual_weight && (
                            <span className="ml-1.5 rounded border border-[var(--brand-tint-border)] bg-[var(--brand-light)] px-2 py-0.5 text-[9px] uppercase tracking-wider text-[var(--brand-dark)]">Volumetric</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="max-h-[600px] space-y-4 overflow-y-auto pr-2">
                      {(() => {
                        const fastestDays = Math.min(...results.map(o => parseMinDays(o.estimated_days)));
                        const fastestIdx = results.findIndex(o => parseMinDays(o.estimated_days) === fastestDays);
                        return results.map((opt, i) => {
                        const style = COURIERS[opt.courier_name] || { badge: 'bg-gray-100 text-gray-800 border-gray-200' };
                        const isBest = i === 0;
                        const isFastest = i === fastestIdx && !isBest;
                        return (
                          <motion.div
                            key={i}
                            variants={staggerItem}
                            whileHover={{ scale: 1.015 }}
                            className={`relative overflow-hidden rounded-2xl border-2 p-5 shadow-sm transition-all sm:p-6 ${isBest ? 'border-brand bg-white shadow-lg' : 'border-gray-100 bg-white hover:border-brand/40 hover:shadow-md'}`}
                          >
                            {isBest && (
                              <div className="badge-deal absolute right-0 top-0 flex items-center gap-1 rounded-bl-2xl px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider">
                                <BadgeCheck size={12} /> Best value
                              </div>
                            )}
                            {isFastest && (
                              <div className="absolute right-0 top-0 flex items-center gap-1 rounded-bl-2xl bg-[var(--brand-primary)] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white">
                                <Zap size={12} /> Fastest
                              </div>
                            )}
                            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                              <div className="flex flex-1 gap-3">
                                <CourierLogo name={opt.courier_name} size={40} />
                                <div>
                                  <div className="mb-2 flex flex-wrap items-center gap-2">
                                    <span className={`rounded-lg border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider ${style.badge}`}>
                                      {opt.courier_name}
                                    </span>
                                    <span className="text-[11px] font-bold uppercase tracking-widest text-ink-soft">{opt.service_name}</span>
                                  </div>
                                  <div className="mt-3 flex items-center gap-2 text-xs font-bold text-ink-soft">
                                    <Clock size={14} className="text-brand" />
                                    Estimated delivery: <span className="text-ink">{opt.estimated_days}</span>
                                  </div>
                                </div>
                              </div>
                              <div className="mt-2 shrink-0 rounded-xl border border-gray-100 bg-[#F9FBF9] p-3 text-left sm:mt-0 sm:border-none sm:bg-transparent sm:p-0 sm:text-right">
                                <div className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-ink-muted">Total payable</div>
                                <div className="text-3xl font-extrabold tracking-tight text-ink">₹{opt.total.toLocaleString('en-IN')}</div>
                                <div className="mt-1 inline-block rounded bg-brand-light px-2 py-0.5 text-[10px] font-bold text-brand">All-inclusive, no hidden fees</div>
                              </div>
                            </div>

                            <div className="mt-5 flex gap-2">
                              <Link
                                href={`/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}`}
                                className={`block flex-1 rounded-xl py-3.5 text-center text-sm font-bold shadow-md transition-all ${isBest ? 'bg-brand text-white hover:bg-brand-dark hover:shadow-lg' : 'bg-[var(--ink-deep)] text-white hover:bg-gray-800'}`}
                              >
                                Book with {opt.courier_name} <ArrowRight size={16} strokeWidth={3} className="inline ml-1" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => copyQuoteLink(opt, i)}
                                title="Copy a shareable link to this quote"
                                className="flex shrink-0 items-center justify-center rounded-xl border-2 border-gray-100 px-4 text-ink-soft transition-all hover:border-brand/40 hover:text-brand"
                              >
                                {copiedIdx === i ? <Check size={18} className="text-brand" /> : <Link2 size={18} />}
                              </button>
                            </div>
                          </motion.div>
                        );
                      });
                      })()}
                    </div>
                  </motion.div>
                )}

                {results && results.length === 0 && (
                  <div className="mt-5 rounded-2xl border border-gray-100 bg-[#F9FBF9] py-12 text-center">
                    <Globe size={32} className="mx-auto mb-4 text-gray-300" />
                    <div className="mb-2 text-lg font-bold text-ink">No routes found</div>
                    <div className="mx-auto mb-4 max-w-xs text-sm font-medium text-ink-soft">No live rates available for this specific route and weight configuration.</div>
                    <button
                      onClick={openCustomQuoteModal}
                      className="btn-primary text-xs uppercase tracking-wider shadow-sm inline-flex items-center gap-1.5"
                    >
                      <Send size={14} /> Request Custom Quotation
                    </button>
                  </div>
                )}

              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── WHAT'S INCLUDED ──────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[var(--ink-deep)] px-4 py-16 fx fx-dark-dots">
        <div aria-hidden className="pointer-events-none absolute right-0 top-0 h-full w-1/2 rounded-full bg-brand/10 blur-[100px]" />

        <div className="relative z-10 mx-auto max-w-6xl">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mb-12 text-center">
            <p className="eyebrow justify-center text-emerald-300">No hidden extras</p>
            <h2 className="mt-3 text-3xl font-bold text-white md:text-4xl">Included in every shipment.</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg font-medium text-ink-muted">Every courier option comes with our premium service guarantee by default.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {WHAT_IS_INCLUDED.map(({ Icon, label, desc }) => (
              <motion.div
                key={label}
                variants={staggerItem}
                whileHover={{ y: -5 }}
                className="glass-dark rounded-3xl p-8 transition-all"
              >
                <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand shadow-[var(--shadow-glow-brand)]">
                  <Icon size={24} className="text-white" strokeWidth={2} />
                </div>
                <h3 className="mb-3 text-lg font-bold text-white">{label}</h3>
                <p className="text-sm font-medium leading-relaxed text-ink-muted">{desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── HOW PRICING WORKS ────────────────────────────────────── */}
      <section className="bg-white px-4 py-16 fx fx-dots">
        <div className="mx-auto max-w-6xl">
          <div className="grid grid-cols-1 items-center gap-16 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
                <p className="eyebrow mb-3">Transparency guaranteed</p>
                <h2 className="mb-6 text-3xl font-bold leading-tight text-ink md:text-5xl">How our pricing model works.</h2>
                <p className="mb-8 text-lg font-medium leading-relaxed text-ink-soft">
                  We leverage our bulk shipping volumes to pass on heavily discounted direct courier rates to you. No hidden markups, absolute transparency.
                </p>
                <div className="relative hidden h-64 w-full overflow-hidden rounded-3xl shadow-2xl lg:block">
                   <Image src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&q=80" alt="Logistics Pricing" fill sizes="(max-width: 1024px) 100vw, 40vw" className="object-cover" />
                </div>
              </motion.div>
            </div>

            <div className="lg:col-span-7">
              <motion.div
                className="space-y-6"
                variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
              >
                {[
                  { step: '1', title: 'Chargeable Weight Calculation', body: 'Couriers compare actual weight vs volumetric weight (L×W×H cm ÷ 5000). The higher value is billed. Always enter dimensions for an accurate quote.' },
                  { step: '2', title: 'Base Courier Rate', body: "The courier's published rate for your chargeable weight and destination zone — heavily discounted through UniEx." },
                  { step: '3', title: 'Fuel Surcharge (FSC)', body: 'A percentage-based surcharge that couriers adjust monthly based on global aviation fuel prices. We pass this on transparently.' },
                  { step: '4', title: 'GST (18%) Added', body: 'Goods and Services Tax mandated by the Government of India. Applied to the total. Already included in the final rate you see.' },
                ].map(({ step, title, body }) => (
                  <motion.div key={step} variants={staggerItem} className="flex items-start gap-6 rounded-3xl border border-gray-100 bg-[#F9FBF9] p-6 transition-all hover:border-brand/30 hover:shadow-lg sm:p-8">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-xl font-bold text-white shadow-[var(--shadow-glow-brand)]">{step}</div>
                    <div>
                      <div className="mb-2 text-lg font-bold text-ink">{title}</div>
                      <div className="text-sm font-medium leading-relaxed text-ink-soft">{body}</div>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────── */}
      <section className="border-t border-gray-100 bg-[#F9FBF9] px-4 py-16 fx fx-mesh fx-edge-top">
        <div className="mx-auto max-w-3xl">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mb-12 text-center">
            <h2 className="mb-4 text-3xl font-bold text-ink">Pricing FAQ</h2>
            <p className="text-lg font-medium text-ink-soft">Everything you need to know about billing and quotes.</p>
          </motion.div>
          <div className="space-y-4">
            {FAQ.map((faq, i) => (
              <motion.div key={i} variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md">
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="flex w-full items-center justify-between p-6 text-left">
                  <span className="text-base font-bold text-ink">{faq.q}</span>
                  <motion.div animate={{ rotate: openFaq === i ? 180 : 0 }} transition={{ duration: 0.3 }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-100 bg-[#F9FBF9]">
                    <ChevronDown size={16} className="text-ink" strokeWidth={3} />
                  </motion.div>
                </button>
                <AnimatePresence>
                  {openFaq === i && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: 'easeInOut' }}
                      className="px-6 pb-6 text-sm font-medium leading-relaxed text-ink-soft"
                    >
                      <div className="mt-2 border-t border-gray-100 pt-4">
                        {faq.a}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden px-4 py-16 text-center text-white fx fx-dark-mesh fx-grain">
        <div className="absolute inset-0 gradient-brand" />
        <div className="absolute inset-0 z-0">
           <Image
              src="https://images.unsplash.com/photo-1542744094-3a31f272c490?w=1600&q=80"
              alt=""
              fill
              sizes="100vw"
              className="object-cover opacity-10 mix-blend-overlay"
           />
        </div>
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="relative z-10 mx-auto max-w-2xl">
          <h2 className="mb-6 text-4xl font-bold md:text-5xl">Ready to start shipping?</h2>
          <p className="mb-10 text-lg font-medium text-emerald-50/90 md:text-xl">Calculate rates, secure your booking, and schedule a free pickup entirely online.</p>
          <div className="flex flex-col justify-center gap-4 sm:flex-row">
            <Link href="/book" className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-8 py-4 text-sm font-bold uppercase tracking-widest text-ink shadow-xl transition-all hover:-translate-y-1 hover:bg-gray-100 hover:shadow-2xl">
              Book a shipment <ArrowRight size={18} strokeWidth={3} />
            </Link>
            <Link href="/contact" className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/30 px-8 py-4 text-sm font-bold uppercase tracking-widest text-white transition-all hover:bg-white/10">
              Contact sales
            </Link>
          </div>
        </motion.div>
      </section>

      {/* ── CUSTOM QUOTATION REQUEST MODAL ───────────────────────── */}
      {showQuoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-extrabold text-ink">Request Custom Quotation</h3>
                <p className="text-xs font-semibold text-ink-soft mt-0.5">
                  Submit details for staff cost &amp; margin verification
                </p>
              </div>
              <button
                onClick={() => setShowQuoteModal(false)}
                className="text-gray-400 hover:text-ink p-1 rounded-full hover:bg-gray-100 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {quoteSuccessMsg ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 size={32} />
                </div>
                <h4 className="text-lg font-bold text-ink">Quotation Request Received!</h4>
                <p className="text-sm font-medium text-ink-soft leading-relaxed max-w-md mx-auto">
                  {quoteSuccessMsg}
                </p>
                <button
                  onClick={() => setShowQuoteModal(false)}
                  className="btn-primary py-3 px-8 text-xs uppercase tracking-wider mx-auto shadow-md"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleCustomQuoteSubmit} className="space-y-4">
                {quoteFormError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <AlertCircle size={15} />
                    <span>{quoteFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Your Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rahul Sharma"
                      value={quoteForm.customer_name}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_name: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Mobile / WhatsApp *</label>
                    <input
                      type="tel"
                      required
                      placeholder="+91 98765 43210"
                      value={quoteForm.customer_phone}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_phone: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Email Address</label>
                    <input
                      type="email"
                      placeholder="rahul@example.com"
                      value={quoteForm.customer_email}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_email: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Pickup Pincode</label>
                    <input
                      type="text"
                      placeholder="e.g. 600032"
                      value={quoteForm.origin_pincode}
                      onChange={(e) => setQuoteForm({ ...quoteForm, origin_pincode: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Destination Country *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. United States"
                      value={quoteForm.destination_country}
                      onChange={(e) => setQuoteForm({ ...quoteForm, destination_country: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Approx. Weight (kg) *</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      placeholder="2.5"
                      value={quoteForm.actual_weight}
                      onChange={(e) => setQuoteForm({ ...quoteForm, actual_weight: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">Length (cm)</label>
                    <input
                      type="number"
                      placeholder="L"
                      value={quoteForm.length}
                      onChange={(e) => setQuoteForm({ ...quoteForm, length: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-semibold text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">Width (cm)</label>
                    <input
                      type="number"
                      placeholder="W"
                      value={quoteForm.width}
                      onChange={(e) => setQuoteForm({ ...quoteForm, width: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-semibold text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">Height (cm)</label>
                    <input
                      type="number"
                      placeholder="H"
                      value={quoteForm.height}
                      onChange={(e) => setQuoteForm({ ...quoteForm, height: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-semibold text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-1">Special Requirements / Goods Description</label>
                  <textarea
                    rows={2}
                    placeholder="Provide details about contents, urgent delivery requirement, commercial invoice, etc..."
                    value={quoteForm.notes}
                    onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                  />
                </div>

                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowQuoteModal(false)}
                    className="flex-1 py-3 border border-gray-200 text-ink-soft rounded-xl text-xs font-bold hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingQuote}
                    className="flex-1 py-3 bg-brand hover:bg-brand-dark text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    {submittingQuote ? <Loader2 size={16} className="animate-spin" /> : <Send size={14} />}
                    <span>{submittingQuote ? 'Submitting...' : 'Submit Quotation Request'}</span>
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
