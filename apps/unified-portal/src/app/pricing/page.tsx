'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowRight, Check, Calculator, Clock, ShieldCheck, Truck, Package, Globe, 
  ChevronDown, ChevronUp, Loader2, AlertCircle, Sparkles, BadgeCheck, Zap, 
  Link2, History, Info, X, Send, CheckCircle2, MapPin, Navigation, Plane, 
  Share2, ArrowUpDown, ExternalLink, SlidersHorizontal, Scale, Layers
} from 'lucide-react';
import Footer from '@/components/Footer';
import CourierLogo from '@/components/CourierLogo';
import { pricingApi, crmApi, CourierOption } from '@/lib/api';
import { fadeUp, fastStagger, staggerItem, staggerContainer, VIEW_ONCE } from '@/lib/motion';
import { RECOMMENDED_COUNTRIES } from '@/lib/countries';
import { lookupIndianPincode, validatePostalCode } from '@/lib/pincode';
import { isDomesticDestination } from '@/lib/validation';

const RECENT_SEARCHES_KEY = 'uniex_recent_rate_searches_v1';

interface RecentSearch {
  destination_country: string;
  actual_weight: string;
  category: string;
  origin_pincode?: string;
  origin_city?: string;
}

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

function parseMinDays(estimate: string): number {
  const match = (estimate || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 999;
}



const WEIGHT_PRESETS = ['0.5', '1.0', '2.0', '5.0', '10.0', '20.0'];

const WHAT_IS_INCLUDED = [
  { Icon: Truck,   label: 'Free Doorstep Pickup', desc: 'Our executive comes directly to your location at zero extra cost, saving you a trip.' },
  { Icon: Package, label: 'Customs Clearance', desc: 'We expertly manage and guide you through export documentation and paperwork.' },
  { Icon: Globe,   label: 'Live AWB Tracking', desc: "Track your shipment globally at every milestone via the carrier's official network." },
  { Icon: ShieldCheck, label: 'GST Invoice Included', desc: 'No hidden taxes. Our quotes have 18% GST and fuel surcharges already factored in.' },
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
    actual_weight: '1.0',
    length: '',
    width: '',
    height: '',
    category: 'documents',
  });

  // Origin State with GPS and Pincode Fallback
  const [originPincode, setOriginPincode] = useState('');
  const [originCity, setOriginCity] = useState('');
  const [originMsg, setOriginMsg] = useState('');
  const [originError, setOriginError] = useState<string | null>(null);
  const [isDetectingGps, setIsDetectingGps] = useState(false);

  // Destination Postal Code
  const [destPostal, setDestPostal] = useState('');
  const [destPostalError, setDestPostalError] = useState<string | null>(null);

  // Comparison & Filter State
  const [results, setResults] = useState<CourierOption[] | null>(null);
  const [sortFilter, setSortFilter] = useState<'cheapest' | 'fastest' | 'all'>('cheapest');
  const [carrierFilter, setCarrierFilter] = useState<string>('all');

  // Dynamic Categories
  const [categories, setCategories] = useState<{code: string, label: string, desc?: string}[]>([]);
  useEffect(() => {
    fetch('/api/package-categories?active_only=true')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setCategories(data);
          // Set default to the first dynamic category if the current default ('documents') isn't in there
          setForm(prev => ({
            ...prev,
            category: prev.category === 'documents' ? data[0].label : prev.category
          }));
        }
      })
      .catch(console.error);
  }, []);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [showGoogleMap, setShowGoogleMap] = useState(false);
  const [expandedDetailsIdx, setExpandedDetailsIdx] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  // Load recent searches
  useEffect(() => {
    setRecentSearches(loadRecentSearches());
  }, []);

  // Indian Pincode Auto-Resolution (Manual Entry with verified feedback)
  useEffect(() => {
    const clean = originPincode.replace(/\D/g, '');
    if (clean.length === 6) {
      lookupIndianPincode(clean).then((res) => {
        if (res.valid) {
          setOriginCity(`${res.city}, ${res.state}`);
          setOriginError(null);
          setOriginMsg(`Verified: ${res.city}, ${res.state}`);
        } else {
          setOriginCity('');
          setOriginError(res.message || 'Invalid Indian PIN code');
          setOriginMsg('');
        }
      });
    } else if (clean.length === 0) {
      setOriginCity('');
      setOriginMsg('');
      setOriginError(null);
    } else if (clean.length > 0 && clean.length < 6) {
      setOriginCity('');
      setOriginMsg('');
      setOriginError(null);
    }
  }, [originPincode]);

  // Destination Postal Code Validation
  useEffect(() => {
    if (!destPostal.trim() || !form.destination_country.trim()) {
      setDestPostalError(null);
      return;
    }
    const val = validatePostalCode(destPostal, form.destination_country);
    if (!val.valid) {
      setDestPostalError(val.message || 'Check postal code format');
    } else {
      setDestPostalError(null);
    }
  }, [destPostal, form.destination_country]);

  // GPS Auto-Detection (Optional convenience with 100% manual fallback)
  const handleDetectGps = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setOriginError('Geolocation not supported by browser. Enter your 6-digit Indian PIN code manually.');
      return;
    }
    setIsDetectingGps(true);
    setOriginError(null);
    setOriginMsg('');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
          );
          if (res.ok) {
            const data = await res.json();
            const pcode = (data.postcode || '').replace(/\D/g, '');
            const city = data.city || data.locality || data.principalSubdivision;
            if (pcode && /^[1-8]\d{5}$/.test(pcode)) {
              setOriginPincode(pcode);
              setOriginCity(city || '');
              setOriginMsg(`📍 GPS Located: ${city ? city + ' (' + pcode + ')' : pcode}`);
              setIsDetectingGps(false);
              return;
            }
            if (city) {
              setOriginCity(city);
              setOriginMsg(`📍 GPS Located: ${city}. Enter your 6-digit PIN code.`);
              setIsDetectingGps(false);
              return;
            }
          }
          setOriginMsg(`📍 GPS Captured (${latitude.toFixed(2)}, ${longitude.toFixed(2)}). Enter your 6-digit PIN code.`);
        } catch {
          setOriginMsg('📍 GPS location acquired. Please enter your 6-digit PIN code.');
        } finally {
          setIsDetectingGps(false);
        }
      },
      (err) => {
        setIsDetectingGps(false);
        if (err.code === 1) {
          setOriginError('Location access was denied. Enter your 6-digit PIN code manually.');
        } else {
          setOriginError('Unable to acquire GPS signal. Enter your PIN code manually.');
        }
      },
      { timeout: 8000, enableHighAccuracy: false }
    );
  };

  const set = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    if (k === 'destination_country' || k === 'actual_weight') {
      setFieldErrors(fe => ({ ...fe, [k]: undefined }));
    }
  };

  // Volumetric Weight Calculation
  const volumetricWeight = (() => {
    const l = parseFloat(form.length), w = parseFloat(form.width), h = parseFloat(form.height);
    if (!l || !w || !h) return null;
    return Math.round((l * w * h / 5000) * 100) / 100;
  })();
  const actualWeightNum = parseFloat(form.actual_weight) || 0;
  const previewChargeable = volumetricWeight !== null ? actualWeightNum : null;

  // Search execution
  const runSearch = async (overrides?: Partial<typeof form>) => {
    const activeForm = overrides ? { ...form, ...overrides } : form;
    const destCountry = (activeForm.destination_country || '').trim();
    const weightVal = parseFloat(activeForm.actual_weight);
    const nextFieldErrors: typeof fieldErrors = {};
    if (!destCountry) nextFieldErrors.destination_country = 'Please select or type a destination country.';
    else if (isDomesticDestination(destCountry)) nextFieldErrors.destination_country = 'UniEx ships internationally only — please choose a destination outside India.';
    if (isNaN(weightVal) || weightVal <= 0) nextFieldErrors.actual_weight = 'Enter a valid positive weight in kg.';
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    setError(null);
    setResults(null);

    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setTimeout(() => window.scrollBy({ top: 320, behavior: 'smooth' }), 300);
    }

    try {
      const payload = {
        destination_country: destCountry,
        actual_weight: weightVal,
        ...(activeForm.length && { length: parseFloat(activeForm.length) }),
        ...(activeForm.width && { width: parseFloat(activeForm.width) }),
        ...(activeForm.height && { height: parseFloat(activeForm.height) }),
        ...(destPostal.trim() && { destination_postal_code: destPostal.trim() }),
        category: activeForm.category,
      };
      const data = await pricingApi.calculate(payload);
      setResults(data.options);
      setRecentSearches(saveRecentSearch({
        destination_country: destCountry,
        actual_weight: activeForm.actual_weight,
        category: activeForm.category,
        origin_pincode: originPincode,
        origin_city: originCity,
      }) || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not fetch courier rates. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const calculate = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch();
  };

  const rerunRecent = (entry: RecentSearch) => {
    setForm(f => ({
      ...f,
      destination_country: entry.destination_country,
      actual_weight: entry.actual_weight,
      category: entry.category,
    }));
    if (entry.origin_pincode) setOriginPincode(entry.origin_pincode);
    if (entry.origin_city) setOriginCity(entry.origin_city);
    runSearch({
      destination_country: entry.destination_country,
      actual_weight: entry.actual_weight,
      category: entry.category,
    });
  };

  const copyQuoteLink = (opt: CourierOption, idx: number) => {
    const pcodeParam = originPincode ? `&pincode=${encodeURIComponent(originPincode)}` : '';
    const postalParam = destPostal ? `&postal=${encodeURIComponent(destPostal)}` : '';
    const url = `${window.location.origin}/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}${pcodeParam}${postalParam}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2500);
    });
  };

  // Available Carriers for Filtering
  const availableCarriers = useMemo(() => {
    if (!results || results.length === 0) return ['all'];
    const names = Array.from(new Set(results.map(r => r.courier_name)));
    return ['all', ...names];
  }, [results]);

  // Processed & Sorted Results (MakeMyTrip Flight Comparison Style)
  const processedResults = useMemo(() => {
    if (!results) return [];
    let list = [...results];
    if (carrierFilter !== 'all') {
      list = list.filter(r => r.courier_name.toLowerCase() === carrierFilter.toLowerCase());
    }
    if (sortFilter === 'cheapest') {
      list.sort((a, b) => a.total - b.total);
    } else if (sortFilter === 'fastest') {
      list.sort((a, b) => parseMinDays(a.estimated_days) - parseMinDays(b.estimated_days));
    }
    return list;
  }, [results, sortFilter, carrierFilter]);

  const cheapestRate = useMemo(() => {
    if (!results || results.length === 0) return null;
    return Math.min(...results.map(o => o.total));
  }, [results]);

  const fastestTransitDays = useMemo(() => {
    if (!results || results.length === 0) return null;
    return Math.min(...results.map(o => parseMinDays(o.estimated_days)));
  }, [results]);

  const openCustomQuoteModal = () => {
    setQuoteForm(qf => ({
      ...qf,
      destination_country: form.destination_country || qf.destination_country,
      origin_pincode: originPincode || qf.origin_pincode,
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

  return (
    <div className="min-h-screen bg-[#F7F9F7]">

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
        <div aria-hidden className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute top-10 right-0 h-72 w-72 rounded-full bg-[var(--accent-primary)]/20 blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#F7F9F7]" />

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.div variants={staggerItem} className="glass-dark-strong mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)] animate-pulse" aria-hidden="true" />
              <span className="text-[11px] font-medium uppercase tracking-widest text-white">Live Courier Fare Engine</span>
            </motion.div>
            <motion.h1 variants={staggerItem} className="h1-hero mb-4 text-white">
              Compare &amp; Book Express Air Cargo <br className="hidden sm:block" />
              <span className="gradient-text-accent">with Full Route Transparency</span>
            </motion.h1>
            <motion.p variants={staggerItem} className="mx-auto max-w-2xl text-base font-normal leading-relaxed text-white/90 md:text-lg">
              Live carrier fares from DHL, FedEx, UPS, Aramex and Atlantic. All quotes include free doorstep pickup, export paperwork guidance, and 18% GST.
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* ── RATE CALCULATOR CONTAINER ────────────────────────────── */}
      <section id="pricing-calculator" className="relative z-20 -mt-24 px-4 pb-24 sm:-mt-28">
        <div className="mx-auto max-w-6xl">
          <motion.div
            variants={fadeUp} initial="hidden" animate="show"
            className="rounded-none border border-black/5 bg-white p-6 shadow-[0_30px_80px_-20px_rgb(15,26,17,0.20)] sm:p-8 md:p-10"
          >
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">

              {/* ── LEFT FORM: ROUTE & PARCEL DETAILS ─────────────── */}
              <div className="flex flex-col lg:col-span-5">
                <div className="mb-6 flex items-center justify-between border-b border-gray-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-light">
                      <Plane size={22} className="text-brand rotate-45" strokeWidth={2.5} />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-ink">Trip &amp; Parcel Specs</h2>
                      <p className="text-xs font-medium text-ink-muted">MakeMyTrip-style air express search</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[10px] font-medium text-brand uppercase tracking-wider">
                    <CheckCircle2 size={12} /> 220+ Countries
                  </span>
                </div>

                <form onSubmit={calculate} className="space-y-5">

                  {/* 1. Origin (From) Card */}
                  <div className="rounded-2xl border border-gray-100 bg-[#F9FBF9] p-4 transition-all hover:border-brand/30">
                    <div className="mb-2 flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-soft">
                        <span className="text-sm">🇮🇳</span> FROM (Pickup in India)
                      </label>
                      <button
                        type="button"
                        onClick={handleDetectGps}
                        disabled={isDetectingGps}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-brand hover:text-brand-dark transition-colors disabled:opacity-50"
                        title="Optional GPS auto-detection (manual entry always supported)"
                      >
                        {isDetectingGps ? (
                          <><Loader2 size={11} className="animate-spin" /> Locating…</>
                        ) : (
                          <><Navigation size={11} /> Use My Location</>
                        )}
                      </button>
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        maxLength={6}
                        value={originPincode}
                        onChange={e => setOriginPincode(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 6-digit Indian PIN Code (e.g. 600032)"
                        className="w-full rounded-xl border border-hairline bg-white px-3.5 py-2.5 text-sm font-medium text-ink shadow-sm transition-all placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand-light"
                      />
                      <MapPin size={16} className="absolute right-3 top-3 text-gray-400" />
                    </div>

                    {originCity && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <Check size={14} className="text-brand shrink-0" />
                        <span>Pickup Hub: <strong>{originCity}</strong></span>
                      </div>
                    )}

                    {originError && (
                      <p className="mt-1.5 text-xs font-medium text-amber-700">{originError}</p>
                    )}
                    {originMsg && !originError && (
                      <p className="mt-1.5 text-[11px] font-normal text-ink-muted">{originMsg}</p>
                    )}
                    <p className="mt-1 text-[10px] text-ink-muted">
                      Doorstep pickup is available across all Indian postal circles at ₹0 extra fee.
                    </p>
                  </div>

                  {/* 2. Destination (To) Card */}
                  <div className="rounded-2xl border border-gray-100 bg-[#F9FBF9] p-4 transition-all hover:border-brand/30">
                    <label className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-soft">
                      <Globe size={14} className="text-brand" /> TO (Destination Country) *
                    </label>
                    <input
                      required
                      value={form.destination_country}
                      onChange={e => set('destination_country', e.target.value)}
                      placeholder="e.g. United States, United Kingdom, Canada..."
                      className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-medium text-ink shadow-sm transition-all placeholder:text-gray-400 focus:outline-none focus:ring-4 ${
                        fieldErrors.destination_country
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                          : 'border-hairline focus:border-brand focus:ring-brand-light'
                      }`}
                    />
                    {fieldErrors.destination_country && (
                      <p className="mt-1.5 text-xs font-medium text-red-600">{fieldErrors.destination_country}</p>
                    )}

                    {/* Quick Country Pills */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {RECOMMENDED_COUNTRIES.map(country => (
                        <button
                          key={country}
                          type="button"
                          onClick={() => set('destination_country', country)}
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider shadow-sm transition-all ${
                            form.destination_country === country
                              ? 'border-brand bg-brand text-white'
                              : 'border-gray-200 bg-white text-ink-soft hover:border-brand/50 hover:text-brand'
                          }`}
                        >
                          {country}
                        </button>
                      ))}
                    </div>

                    {/* Optional Destination Postal / ZIP Code */}
                    <div className="mt-3">
                      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        Destination Postal / ZIP Code <span className="font-normal normal-case">(optional for remote surcharge verification)</span>
                      </label>
                      <input
                        type="text"
                        value={destPostal}
                        onChange={e => setDestPostal(e.target.value)}
                        placeholder="e.g. 90210, SW1A 1AA, M5V 2T6"
                        className="w-full rounded-xl border border-hairline bg-white px-3 py-2 text-xs font-medium text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none"
                      />
                      {destPostalError && (
                        <p className="mt-1 text-[11px] font-normal text-amber-700">{destPostalError}</p>
                      )}
                    </div>
                  </div>

                  {/* 3. Weight & Category */}
                  <div>
                    <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-ink-soft">
                      Actual Weight (kg) *
                    </label>
                    <div className="flex gap-2">
                      <input
                        required
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={form.actual_weight}
                        onChange={e => set('actual_weight', e.target.value)}
                        placeholder="e.g. 1.0"
                        className={`w-full rounded-xl border bg-[#F9FBF9] px-4 py-2.5 text-sm font-medium text-ink shadow-sm transition-all placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-4 ${
                          fieldErrors.actual_weight
                            ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                            : 'border-hairline focus:border-brand focus:ring-brand-light'
                        }`}
                      />
                    </div>
                    {fieldErrors.actual_weight && (
                      <p className="mt-1 text-xs font-medium text-red-600">{fieldErrors.actual_weight}</p>
                    )}

                    {/* Quick Weight Presets */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {WEIGHT_PRESETS.map(w => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => set('actual_weight', w)}
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-medium shadow-sm transition-all ${
                            form.actual_weight === w
                              ? 'border-brand bg-brand-light text-brand font-semibold'
                              : 'border-gray-200 bg-white text-ink-muted hover:border-gray-300'
                          }`}
                        >
                          {w} kg
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. Shipment Category */}
                  <div>
                    <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-ink-soft">Shipment Category</label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {categories.map(c => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => set('category', c.label)}
                          className={`rounded-xl border p-2 text-left shadow-sm transition-all ${
                            form.category === c.label
                              ? 'border-brand bg-brand-light/60 text-brand ring-1 ring-brand'
                              : 'border-gray-200 bg-white text-ink-soft hover:border-brand/40'
                          }`}
                        >
                          <div className="text-xs font-medium">{c.label}</div>
                          <div className="text-[10px] text-ink-muted line-clamp-1">{c.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 5. Package Dimensions (Volumetric preview) */}
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-ink-soft">
                      Dimensions (cm) <span className="ml-1 font-normal normal-case tracking-normal text-ink-muted">— optional for volumetric check</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['length', 'width', 'height'] as const).map(dim => (
                        <input
                          key={dim}
                          type="number"
                          min="1"
                          step="1"
                          value={form[dim]}
                          onChange={e => set(dim, e.target.value)}
                          placeholder={dim.charAt(0).toUpperCase() + dim.slice(1)}
                          className="w-full rounded-xl border border-hairline bg-[#F9FBF9] px-3 py-2 text-xs font-medium text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-light"
                        />
                      ))}
                    </div>
                    {volumetricWeight !== null && (
                      <div className="mt-2 flex items-start gap-2 rounded-lg bg-brand-light/60 px-3 py-2 text-xs font-medium text-ink-soft">
                        <Info size={13} className="mt-0.5 shrink-0 text-brand" />
                        <span>
                          Volumetric weight: <strong className="text-ink">{volumetricWeight} kg</strong>.
                          {' '}Chargeable: <strong className="text-brand">{previewChargeable} kg</strong>
                          {volumetricWeight > actualWeightNum ? ' (volumetric rule applies).' : '.'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Submit Button */}
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={loading}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3.5 text-sm font-medium text-white shadow-[var(--shadow-glow-brand)] transition-all hover:bg-brand-dark disabled:opacity-60"
                  >
                    {loading ? (
                      <><Loader2 size={18} className="animate-spin" /> Calculating Live Tariffs…</>
                    ) : (
                      <><Calculator size={18} /> Search &amp; Compare Rates</>
                    )}
                  </motion.button>
                </form>
              </div>

              {/* Vertical Divider */}
              <div className="mx-auto hidden h-full border-l border-dashed border-gray-200 lg:col-span-1 lg:block" />

              {/* ── RIGHT PANEL: RESULTS COMPARISON (MakeMyTrip Style) ── */}
              <div className="flex flex-col lg:col-span-6">

                {/* State: Awaiting details */}
                {!results && !error && !loading && (
                  <div className="flex flex-1 flex-col items-center justify-center py-12 text-center lg:py-0">
                    <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border border-gray-100 bg-[#F9FBF9] shadow-sm">
                      <Plane size={32} className="text-gray-300 rotate-45" strokeWidth={2} />
                    </div>
                    <h3 className="mb-2 text-xl font-medium text-ink">Ready to Compare Fares</h3>
                    <p className="max-w-sm text-sm font-normal text-ink-soft">
                      Enter your destination country and weight on the left to instantly query real-time rate cards from DHL, FedEx, UPS, Aramex, and Atlantic.
                    </p>

                    {recentSearches.length > 0 && (
                      <div className="mt-8 w-full max-w-sm">
                        <p className="mb-3 flex items-center justify-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                          <History size={13} /> Recent searches
                        </p>
                        <div className="flex flex-wrap justify-center gap-2">
                          {recentSearches.map((s, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => rerunRecent(s)}
                              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-ink-soft shadow-sm transition-all hover:border-brand hover:text-brand"
                            >
                              {s.destination_country} · {s.actual_weight}kg
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* State: Loading */}
                {loading && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-6 py-12 text-center lg:py-0">
                    <div className="h-16 w-16 animate-spin rounded-full border-4 border-brand border-t-transparent shadow-lg" />
                    <div>
                      <div className="animate-pulse text-base font-semibold text-ink">Querying Live Carrier Rate Cards…</div>
                      <div className="mt-1 text-xs text-ink-muted">Filtering surcharges, remote areas &amp; 18% GST</div>
                    </div>
                  </div>
                )}

                {/* State: Error */}
                {error && (
                  <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-5 flex items-start gap-4 rounded-2xl border-2 border-red-200 bg-red-50 p-6 text-sm text-red-800">
                    <AlertCircle size={24} className="mt-0.5 shrink-0 text-red-600" />
                    <div>
                      <div className="mb-1 text-base font-medium">Could not fetch rates</div>
                      <div className="font-normal text-red-700">{error}</div>
                    </div>
                  </motion.div>
                )}

                {/* State: Results Display (Flight Card MakeMyTrip UX) */}
                {results && results.length > 0 && (
                  <motion.div className="space-y-4" variants={fastStagger} initial="hidden" animate="show">
                    
                    {/* MakeMyTrip Summary Route Header */}
                    <div className="rounded-2xl border border-gray-100 bg-[#F9FBF9] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-ink uppercase tracking-wide">
                            {originCity ? originCity : originPincode ? `PIN ${originPincode}, IN` : 'India'}
                          </span>
                          <span className="text-xs text-brand font-medium">➔</span>
                          <span className="text-xs font-semibold text-ink uppercase tracking-wide">
                            {form.destination_country}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowGoogleMap(!showGoogleMap)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-medium border transition-colors ${
                              showGoogleMap ? 'bg-brand text-white border-brand' : 'bg-white text-ink-soft border-gray-200 hover:border-brand/50'
                            }`}
                          >
                            <MapPin size={11} /> {showGoogleMap ? 'Hide Route Map' : 'Route & GPS Map'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompareModalOpen(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-medium bg-white text-brand border border-brand/30 hover:bg-brand-light transition-colors shadow-sm"
                          >
                            <Scale size={11} /> Compare Carriers
                          </button>
                          <div className="text-[11px] font-medium text-ink-soft">
                            Chargeable: <strong className="text-ink">{results[0]?.chargeable_weight} kg</strong>
                            {results[0]?.volumetric_weight > results[0]?.actual_weight && (
                              <span className="ml-1.5 rounded bg-brand-light px-2 py-0.5 text-[9px] uppercase tracking-wider text-brand font-medium">Volumetric</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Google Maps Route Marking & Route Card */}
                      {showGoogleMap && (
                        <div className="mt-3 p-3.5 rounded-xl border border-gray-200 bg-white space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                              <MapPin size={14} className="text-brand" />
                              <span>Live Route: <strong>{originCity || (originPincode ? `PIN ${originPincode}` : 'India Hub')}</strong> ➔ <strong>{form.destination_country}</strong></span>
                            </div>
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originCity || originPincode || 'India')}&destination=${encodeURIComponent(form.destination_country)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                            >
                              Open in Google Maps <ExternalLink size={11} />
                            </a>
                          </div>
                          <div className="relative w-full h-52 rounded-xl overflow-hidden border border-gray-200 shadow-inner">
                            <iframe
                              title="Google Maps Route"
                              width="100%"
                              height="100%"
                              style={{ border: 0 }}
                              loading="lazy"
                              src={`https://maps.google.com/maps?q=${encodeURIComponent(
                                (originCity || originPincode || 'India') + ' to ' + form.destination_country
                              )}&t=&z=3&ie=UTF8&iwloc=&output=embed`}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-normal text-ink-muted">
                            <span>Origin: {originCity ? originCity : originPincode ? `PIN ${originPincode}` : 'India (Airport Hub)'}</span>
                            <span>Destination: {form.destination_country} {destPostal ? `(${destPostal})` : ''}</span>
                          </div>
                        </div>
                      )}

                      {/* Sort Tabs & Carrier Filter (MakeMyTrip Style) */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                          {processedResults.length} of {results.length} Available Option{results.length > 1 ? 's' : ''}
                        </span>
                        <div className="flex rounded-xl bg-white p-1 border border-gray-200 shadow-sm text-xs font-medium">
                          <button
                            type="button"
                            onClick={() => setSortFilter('cheapest')}
                            className={`rounded-lg px-3 py-1 transition-all ${
                              sortFilter === 'cheapest' ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:text-brand'
                            }`}
                          >
                            Cheapest
                          </button>
                          <button
                            type="button"
                            onClick={() => setSortFilter('fastest')}
                            className={`rounded-lg px-3 py-1 transition-all ${
                              sortFilter === 'fastest' ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:text-brand'
                            }`}
                          >
                            Fastest
                          </button>
                          <button
                            type="button"
                            onClick={() => setSortFilter('all')}
                            className={`rounded-lg px-3 py-1 transition-all ${
                              sortFilter === 'all' ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:text-brand'
                            }`}
                          >
                            All
                          </button>
                        </div>
                      </div>

                      {/* Carrier Filter Pills */}
                      {availableCarriers.length > 1 && (
                        <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted mr-1">Carrier:</span>
                          {availableCarriers.map(carrier => (
                            <button
                              key={carrier}
                              type="button"
                              onClick={() => setCarrierFilter(carrier)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                                carrierFilter.toLowerCase() === carrier.toLowerCase()
                                  ? 'bg-brand text-white shadow-sm'
                                  : 'bg-white border border-gray-200 text-ink-soft hover:border-brand/40'
                              }`}
                            >
                              {carrier === 'all' ? 'All Carriers' : carrier}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Flight-Card Options List */}
                    <div className="max-h-[640px] space-y-4 overflow-y-auto pr-1">
                      {processedResults.map((opt, i) => {
                        const isCheapest = opt.total === cheapestRate;
                        const isFastest = parseMinDays(opt.estimated_days) === fastestTransitDays && !isCheapest;
                        const isExpanded = expandedDetailsIdx === i;

                        return (
                          <motion.div
                            key={`${opt.courier_name}-${opt.service_name}-${i}`}
                            variants={staggerItem}
                            whileHover={{ y: -2 }}
                            className={`relative overflow-hidden rounded-2xl border-2 bg-white p-5 shadow-sm transition-all ${
                              isCheapest ? 'border-brand shadow-md ring-1 ring-brand/20' : 'border-gray-200 hover:border-brand/40'
                            }`}
                          >
                            {/* MakeMyTrip Deal Badges */}
                            {isCheapest && (
                              <div className="badge-deal absolute right-0 top-0 flex items-center gap-1 rounded-bl-xl px-3 py-1 text-[10px] font-medium uppercase tracking-wider">
                                <BadgeCheck size={12} /> Best Value · Lowest Fare
                              </div>
                            )}
                            {isFastest && (
                              <div className="absolute right-0 top-0 flex items-center gap-1 rounded-bl-xl bg-amber-500 px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-white">
                                <Zap size={12} /> Fastest Express Transit
                              </div>
                            )}

                            {/* Top Carrier & Service Row */}
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <CourierLogo name={opt.courier_name} size={42} />
                                <div>
                                  <div className="flex items-center gap-2">
                                    <h4 className="text-base font-semibold text-ink">{opt.courier_name}</h4>
                                    <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-700 uppercase tracking-wider">
                                      {opt.service_name}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                    <Clock size={13} className="text-brand" />
                                    <span>Transit: <strong className="text-ink">{opt.estimated_days}</strong></span>
                                  </div>
                                </div>
                              </div>

                              {/* Price Display */}
                              <div className="text-right">
                                <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">All-inclusive Fare</div>
                                <div className="text-2xl font-semibold text-ink">
                                  ₹{opt.total.toLocaleString('en-IN')}
                                </div>
                                <div className="text-[10px] font-normal text-emerald-700">
                                  Includes 18% GST &amp; FSC
                                </div>
                              </div>
                            </div>

                            {/* Center Route Diagram (Flight style) */}
                            <div className="my-4 rounded-xl bg-[#F9FBF9] p-3 border border-gray-100">
                              <div className="flex items-center justify-between text-xs font-medium text-ink">
                                <div className="flex items-center gap-1.5">
                                  <span>🇮🇳</span>
                                  <span className="truncate max-w-[130px] sm:max-w-none">
                                    {originCity ? originCity : originPincode ? `PIN ${originPincode}` : 'India (Origin)'}
                                  </span>
                                </div>

                                <div className="flex flex-1 items-center justify-center px-3">
                                  <div className="h-[2px] flex-1 bg-gray-300 relative">
                                    <Plane size={13} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-brand rotate-90" />
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <Globe size={13} className="text-brand" />
                                  <span className="truncate max-w-[130px] sm:max-w-none">{form.destination_country}</span>
                                </div>
                              </div>

                              <div className="mt-2.5 grid grid-cols-2 gap-1 text-[11px] font-normal text-ink-soft sm:grid-cols-4">
                                <div className="flex items-center gap-1">
                                  <Check size={12} className="text-brand" /> Free Pickup
                                </div>
                                <div className="flex items-center gap-1">
                                  <Check size={12} className="text-brand" /> Live GPS Tracking
                                </div>
                                <div className="flex items-center gap-1">
                                  <Check size={12} className="text-brand" /> Customs Paperwork
                                </div>
                                <div className="flex items-center gap-1">
                                  <Check size={12} className="text-brand" /> Basic Insurance
                                </div>
                              </div>
                            </div>

                            {/* Price Breakdown Accordion */}
                            {isExpanded && (
                              <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs space-y-1.5">
                                <div className="flex justify-between font-normal text-ink-soft">
                                  <span>Base Freight ({opt.chargeable_weight} kg):</span>
                                  <span className="font-medium text-ink">₹{opt.base_rate.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between font-normal text-ink-soft">
                                  <span>Fuel Surcharge (FSC):</span>
                                  <span className="font-medium text-ink">₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between font-normal text-ink-soft">
                                  <span>Goods &amp; Services Tax (18% GST):</span>
                                  <span className="font-medium text-ink">₹{opt.gst.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="border-t border-gray-200 pt-1.5 flex justify-between font-semibold text-ink text-sm">
                                  <span>Net Total Payable:</span>
                                  <span className="text-brand">₹{opt.total.toLocaleString('en-IN')}</span>
                                </div>
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedDetailsIdx(isExpanded ? null : i)}
                                className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2.5 text-xs font-medium text-ink-soft hover:bg-gray-50 transition-colors"
                              >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                <span>{isExpanded ? 'Hide Breakdown' : 'Fare Breakdown'}</span>
                              </button>

                              <Link
                                href={`/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}${originPincode ? `&pincode=${encodeURIComponent(originPincode)}` : ''}${destPostal ? `&postal=${encodeURIComponent(destPostal)}` : ''}`}
                                className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-sm font-medium bg-brand text-white hover:bg-brand-dark shadow-md transition-all whitespace-nowrap min-w-0"
                              >
                                <span className="truncate">Book with {opt.courier_name}</span>
                                <ArrowRight size={15} strokeWidth={2.5} className="shrink-0" />
                              </Link>

                              <button
                                type="button"
                                onClick={() => copyQuoteLink(opt, i)}
                                title="Copy direct quote link"
                                className="flex shrink-0 items-center justify-center rounded-xl border border-gray-200 p-2.5 text-ink-soft hover:border-brand hover:text-brand transition-colors"
                              >
                                {copiedIdx === i ? <Check size={16} className="text-brand" /> : <Share2 size={16} />}
                              </button>
                            </div>

                          </motion.div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* State: No Results Found */}
                {results && results.length === 0 && (
                  <div className="mt-5 rounded-2xl border border-gray-100 bg-[#F9FBF9] py-12 text-center">
                    <Globe size={32} className="mx-auto mb-4 text-gray-300" />
                    <div className="mb-2 text-lg font-medium text-ink">No automated tariff match</div>
                    <div className="mx-auto mb-4 max-w-xs text-sm font-normal text-ink-soft">
                      No automated standard lane was found for this specific route and parcel configuration.
                    </div>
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
            <h2 className="mt-3 text-3xl font-medium text-white md:text-4xl">Included in every booking.</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg font-normal text-ink-muted">Every courier option comes with our premium service guarantee by default.</p>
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
                <h3 className="mb-3 text-lg font-medium text-white">{label}</h3>
                <p className="text-sm font-normal leading-relaxed text-ink-muted">{desc}</p>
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
                <h2 className="mb-6 text-3xl font-medium leading-tight text-ink md:text-5xl">How our pricing model works.</h2>
                <p className="mb-8 text-lg font-normal leading-relaxed text-ink-soft">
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
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-xl font-medium text-white shadow-[var(--shadow-glow-brand)]">{step}</div>
                    <div>
                      <div className="mb-2 text-lg font-medium text-ink">{title}</div>
                      <div className="text-sm font-normal leading-relaxed text-ink-soft">{body}</div>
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
            <h2 className="mb-4 text-3xl font-medium text-ink">Pricing FAQ</h2>
            <p className="text-lg font-normal text-ink-soft">Everything you need to know about billing and quotes.</p>
          </motion.div>
          <div className="space-y-4">
            {FAQ.map((faq, i) => (
              <motion.div key={i} variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md">
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="flex w-full items-center justify-between p-6 text-left">
                  <span className="text-base font-medium text-ink">{faq.q}</span>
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
                      className="px-6 pb-6 text-sm font-normal leading-relaxed text-ink-soft"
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
          <h2 className="mb-6 text-4xl font-medium md:text-5xl">Ready to start shipping?</h2>
          <p className="mb-10 text-lg font-normal text-emerald-50/90 md:text-xl">Calculate rates, secure your booking, and schedule a free pickup entirely online.</p>
          <div className="flex flex-col justify-center gap-4 sm:flex-row">
            <Link href="/book" className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-8 py-4 text-sm font-medium uppercase tracking-widest text-ink shadow-xl transition-all hover:-translate-y-1 hover:bg-gray-100 hover:shadow-2xl">
              Book a shipment <ArrowRight size={18} strokeWidth={3} />
            </Link>
            <Link href="/contact" className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/30 px-8 py-4 text-sm font-medium uppercase tracking-widest text-white transition-all hover:bg-white/10">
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
                <h3 className="text-xl font-semibold text-ink">Request Custom Quotation</h3>
                <p className="text-xs font-medium text-ink-soft mt-0.5">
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
                <h4 className="text-lg font-medium text-ink">Quotation Request Received!</h4>
                <p className="text-sm font-normal text-ink-soft leading-relaxed max-w-md mx-auto">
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
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-center gap-2">
                    <AlertCircle size={15} />
                    <span>{quoteFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Your Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rahul Sharma"
                      value={quoteForm.customer_name}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_name: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Mobile / WhatsApp *</label>
                    <input
                      type="tel"
                      required
                      placeholder="+91 98765 43210"
                      value={quoteForm.customer_phone}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_phone: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Email Address</label>
                    <input
                      type="email"
                      placeholder="rahul@example.com"
                      value={quoteForm.customer_email}
                      onChange={(e) => setQuoteForm({ ...quoteForm, customer_email: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Pickup Pincode</label>
                    <input
                      type="text"
                      placeholder="e.g. 600032"
                      value={quoteForm.origin_pincode}
                      onChange={(e) => setQuoteForm({ ...quoteForm, origin_pincode: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Destination Country *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. United States"
                      value={quoteForm.destination_country}
                      onChange={(e) => setQuoteForm({ ...quoteForm, destination_country: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Approx. Weight (kg) *</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      placeholder="2.5"
                      value={quoteForm.actual_weight}
                      onChange={(e) => setQuoteForm({ ...quoteForm, actual_weight: e.target.value })}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-hairline rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted mb-1">Length (cm)</label>
                    <input
                      type="number"
                      placeholder="L"
                      value={quoteForm.length}
                      onChange={(e) => setQuoteForm({ ...quoteForm, length: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-medium text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted mb-1">Width (cm)</label>
                    <input
                      type="number"
                      placeholder="W"
                      value={quoteForm.width}
                      onChange={(e) => setQuoteForm({ ...quoteForm, width: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-medium text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted mb-1">Height (cm)</label>
                    <input
                      type="number"
                      placeholder="H"
                      value={quoteForm.height}
                      onChange={(e) => setQuoteForm({ ...quoteForm, height: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-medium text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-ink-soft mb-1">Special Requirements / Goods Description</label>
                  <textarea
                    rows={2}
                    placeholder="Provide details about contents, urgent delivery requirement, commercial invoice, etc..."
                    value={quoteForm.notes}
                    onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 border border-hairline rounded-xl text-xs font-normal text-ink focus:outline-none focus:ring-2 focus:ring-brand-light focus:bg-white"
                  />
                </div>

                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowQuoteModal(false)}
                    className="flex-1 py-3 border border-gray-200 text-ink-soft rounded-xl text-xs font-medium hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingQuote}
                    className="flex-1 py-3 bg-brand hover:bg-brand-dark text-white rounded-xl text-xs font-medium shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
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

      {/* ── SIDE-BY-SIDE CARRIER COMPARISON MODAL ───────────── */}
      {compareModalOpen && results && results.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="relative max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl border border-gray-100 sm:p-8">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-6">
              <div>
                <div className="flex items-center gap-2">
                  <Scale size={20} className="text-brand" />
                  <h3 className="text-xl font-semibold text-ink">Compare Express Carriers</h3>
                </div>
                <p className="text-xs font-medium text-ink-muted mt-1">
                  Side-by-side rates and transit times from {originCity || (originPincode ? `PIN ${originPincode}` : 'India')} to {form.destination_country} ({results[0]?.chargeable_weight} kg)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {results.map((opt, i) => {
                const isCheapest = opt.total === cheapestRate;
                const isFastest = parseMinDays(opt.estimated_days) === fastestTransitDays && !isCheapest;

                return (
                  <div
                    key={`${opt.courier_name}-${i}`}
                    className={`rounded-2xl border-2 p-5 flex flex-col justify-between transition-all ${
                      isCheapest ? 'border-brand bg-brand-light/20 shadow-md ring-1 ring-brand/20' : 'border-gray-200 bg-white hover:border-gray-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <CourierLogo name={opt.courier_name} size={36} />
                        {isCheapest && (
                          <span className="text-[10px] font-medium uppercase tracking-wider bg-brand text-white px-2 py-0.5 rounded-md">
                            Lowest Fare
                          </span>
                        )}
                        {isFastest && (
                          <span className="text-[10px] font-medium uppercase tracking-wider bg-amber-500 text-white px-2 py-0.5 rounded-md">
                            Fastest
                          </span>
                        )}
                      </div>

                      <h4 className="text-base font-semibold text-ink">{opt.courier_name}</h4>
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{opt.service_name}</p>

                      <div className="mt-4 p-3 bg-white rounded-xl border border-gray-100 shadow-sm space-y-1 text-xs">
                        <div className="flex justify-between font-normal text-ink-soft">
                          <span>Transit SLA:</span>
                          <span className="font-medium text-ink">{opt.estimated_days}</span>
                        </div>
                        <div className="flex justify-between font-normal text-ink-soft">
                          <span>Base Freight:</span>
                          <span className="font-medium text-ink">₹{opt.base_rate.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between font-normal text-ink-soft">
                          <span>Fuel Surcharge:</span>
                          <span className="font-medium text-ink">₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between font-normal text-ink-soft">
                          <span>18% GST:</span>
                          <span className="font-medium text-ink">₹{opt.gst.toLocaleString('en-IN')}</span>
                        </div>
                      </div>

                      <div className="mt-4 space-y-1.5 text-xs text-ink-soft">
                        <div className="flex items-center gap-1.5">
                          <Check size={13} className="text-brand shrink-0" /> Free Doorstep Pickup
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Check size={13} className="text-brand shrink-0" /> Real-time GPS Tracking
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Check size={13} className="text-brand shrink-0" /> Full Export Paperwork
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Check size={13} className="text-brand shrink-0" /> GST Tax Invoice
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-gray-100">
                      <div className="flex items-baseline justify-between mb-3">
                        <span className="text-[11px] font-medium text-ink-muted uppercase tracking-wider">All-in Fare</span>
                        <span className="text-2xl font-semibold text-ink">₹{opt.total.toLocaleString('en-IN')}</span>
                      </div>

                      <Link
                        href={`/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}${originPincode ? `&pincode=${encodeURIComponent(originPincode)}` : ''}${destPostal ? `&postal=${encodeURIComponent(destPostal)}` : ''}`}
                        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-medium bg-brand text-white hover:bg-brand-dark transition-all shadow-sm"
                      >
                        Book {opt.courier_name} <ArrowRight size={13} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
