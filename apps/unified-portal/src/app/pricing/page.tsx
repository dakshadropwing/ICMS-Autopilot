'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Check, Calculator, Clock, ShieldCheck, Truck, Package, Globe, ChevronDown, Loader2, AlertCircle } from 'lucide-react';
import Footer from '@/components/Footer';
import { pricingApi, CourierOption } from '@/lib/api';
import { fadeUp, fastStagger, staggerItem, staggerContainer, VIEW_ONCE } from '@/lib/motion';

const CATEGORIES = ['documents', 'parcel', 'electronics', 'clothing', 'other'];
const POPULAR_COUNTRIES = ['United States', 'United Kingdom', 'Canada', 'United Arab Emirates', 'Germany', 'Singapore', 'Australia'];

const COURIERS: Record<string, { color: string; badge: string }> = {
  DHL:      { color: '#D40511', badge: 'bg-red-50 text-red-700 border-red-200' },
  FedEx:    { color: '#4D148C', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  UPS:      { color: '#351C15', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  Aramex:   { color: '#EA8A0B', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  Atlantic: { color: '#0055A5', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
};

const WHAT_IS_INCLUDED = [
  { Icon: Truck,   label: 'Free Doorstep Pickup', desc: 'Our executive comes directly to your location at zero extra cost, saving you a trip.' },
  { Icon: Package, label: 'Customs Clearance', desc: 'We expertly manage and guide you through export documentation and paperwork.' },
  { Icon: Globe,   label: 'Live AWB Tracking', desc: 'Track your shipment globally at every milestone via the carrier\'s official network.' },
  { Icon: ShieldCheck,  label: 'GST Invoice Included', desc: 'No hidden taxes. Our quotes have 18% GST and fuel surcharges already factored in.' },
];

const FAQ = [
  { q: 'Are these live rates or estimates?', a: 'Live rates pulled from the courier\'s pricing API the moment you calculate. What you see is what you pay (subject to final weight verification at pickup).' },
  { q: 'What is volumetric weight?', a: 'Couriers charge based on whichever is greater — actual weight or volumetric weight (L×W×H cm ÷ 5000). Enter dimensions to see the exact chargeable weight.' },
  { q: 'Is GST included?', a: 'Yes. All prices shown are all-inclusive: base rate + fuel surcharge + 18% GST. No surprises at checkout.' },
  { q: 'How do I pay?', a: 'We accept online payment via Razorpay (credit/debit cards, UPI, net banking) as well as cash on pickup. After booking, a secure payment link is sent to your registered mobile and email.' },
];

// ─── Shared Styles ────────────────────────────────────────────────────────
const INPUT = "w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-3.5 text-sm font-bold text-[#171A17] bg-[#F9FBF9] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] placeholder-gray-400 transition-all shadow-sm";
const LABEL = "block text-[11px] font-semibold text-[#565C56] uppercase tracking-wider mb-2";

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
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const calculate = async (e: React.FormEvent) => {
    e.preventDefault();
    const destCountry = (form.destination_country || '').trim();
    const weightVal = parseFloat(form.actual_weight);
    if (!destCountry) {
      setError('Please specify a destination country.');
      return;
    }
    if (isNaN(weightVal) || weightVal <= 0) {
      setError('Please provide a valid positive package weight.');
      return;
    }
    setLoading(true);
    setError(null);
    setResults(null);
    
    // Auto-scroll to results area on mobile
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
       setTimeout(() => window.scrollBy({ top: 300, behavior: 'smooth' }), 300);
    }
    
    try {
      const payload = {
        destination_country: destCountry,
        actual_weight: weightVal,
        ...(form.length  && { length:  parseFloat(form.length)  }),
        ...(form.width   && { width:   parseFloat(form.width)   }),
        ...(form.height  && { height:  parseFloat(form.height)  }),
        category: form.category,
      };
      const data = await pricingApi.calculate(payload);
      setResults(data.options);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not fetch rates. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">

      {/* ── HERO ─────────────────────────────────────────────────── */}
      <section className="relative pt-24 pb-32 overflow-hidden bg-[#F9FBF9]">
        <div className="absolute inset-0 z-0">
          <Image
            src="/images/uniex_hero_main_banner.png"
            alt="Logistics Warehouse Pricing"
            fill
            className="object-cover object-center opacity-15"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#F9FBF9]/90 via-[#F9FBF9]/95 to-white" />
        </div>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 relative z-10 text-center">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.div variants={staggerItem} className="inline-flex items-center gap-2 bg-white border border-green-100 shadow-sm px-4 py-1.5 rounded-full mb-6">
              <span className="w-2 h-2 rounded-full bg-[#2C6E35] animate-pulse" />
              <span className="text-[10px] font-bold text-[#2C6E35] uppercase tracking-widest">Live Courier APIs Connected</span>
            </motion.div>
            <motion.h1 variants={staggerItem} className="text-4xl md:text-6xl font-bold text-[#171A17] tracking-wide leading-[1.1] mb-6">
              Compare &amp; Book in <br className="hidden sm:block" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#2C6E35] to-[#1A4A22]">under 3 minutes.</span>
            </motion.h1>
            <motion.p variants={staggerItem} className="text-[#565C56] text-lg md:text-xl font-medium leading-relaxed max-w-2xl mx-auto">
              Get real-time rates from DHL, FedEx, UPS, Aramex, and Atlantic. <br className="hidden sm:block" /> All prices are all-inclusive with free doorstep pickup.
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* ── RATE CALCULATOR ──────────────────────────────────────── */}
      <section className="pb-24 px-4 -mt-20 relative z-20">
        <div className="max-w-5xl mx-auto">
          <motion.div
            variants={fadeUp} initial="hidden" animate="show"
            className="bg-white rounded-[2rem] shadow-[0_20px_60px_rgb(0,0,0,0.08)] border border-gray-100 p-6 sm:p-10"
          >
            
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              
              {/* Form Side */}
              <div className="lg:col-span-5 flex flex-col justify-center">
                <div className="flex items-center gap-3 mb-8">
                  <div className="w-12 h-12 bg-[#EAF5EB] rounded-2xl flex items-center justify-center">
                    <Calculator size={24} className="text-[#2C6E35]" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h2 className="font-bold text-[#171A17] text-xl">Rate Calculator</h2>
                    <p className="text-xs font-bold text-gray-400 mt-0.5">Instant quotes to 220+ countries</p>
                  </div>
                </div>

                <form onSubmit={calculate} className="space-y-6">
                  <div>
                    <label className={LABEL}>Destination Country *</label>
                    <input
                      required
                      value={form.destination_country}
                      onChange={e => set('destination_country', e.target.value)}
                      placeholder="e.g. United States, Germany"
                      className={INPUT}
                    />
                    <div className="flex flex-wrap gap-2 mt-3">
                      {POPULAR_COUNTRIES.map(country => (
                        <button
                          key={country}
                          type="button"
                          onClick={() => set('destination_country', country)}
                          className={`text-[10px] px-3 py-1.5 rounded-lg border font-bold uppercase tracking-wider transition-all shadow-sm ${
                            form.destination_country === country
                              ? 'bg-[#171A17] text-white border-[#171A17] shadow-md'
                              : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400 hover:text-[#171A17]'
                          }`}
                        >
                          {country}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={LABEL}>Weight (kg) *</label>
                    <input
                      required
                      type="number" step="0.1" min="0.1"
                      value={form.actual_weight}
                      onChange={e => set('actual_weight', e.target.value)}
                      placeholder="e.g. 0.5"
                      className={INPUT}
                    />
                  </div>

                  <div>
                    <label className={LABEL}>Shipment Category</label>
                    <div className="flex flex-wrap gap-2">
                      {CATEGORIES.map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => set('category', c)}
                          className={`px-4 py-2.5 rounded-xl text-[11px] font-bold uppercase tracking-wider border transition-all shadow-sm ${
                            form.category === c
                              ? 'bg-[#2C6E35] text-white border-[#2C6E35] shadow-md'
                              : 'bg-white text-gray-500 border-gray-200 hover:border-[#2C6E35] hover:text-[#2C6E35]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={LABEL}>
                      Dimensions (cm) <span className="font-semibold text-gray-400 normal-case tracking-normal ml-1">— optional for volumetric weight</span>
                    </label>
                    <div className="grid grid-cols-3 gap-4">
                      {(['length', 'width', 'height'] as const).map(dim => (
                        <input
                          key={dim}
                          type="number" min="1" step="1"
                          value={form[dim]}
                          onChange={e => set(dim, e.target.value)}
                          placeholder={dim.charAt(0).toUpperCase() + dim.slice(1)}
                          className={INPUT}
                        />
                      ))}
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={loading}
                    className="w-full bg-[#171A17] hover:bg-[#2C6E35] disabled:opacity-60 text-white py-4 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 mt-2"
                  >
                    {loading ? <><Loader2 size={18} className="animate-spin" /> Calculating Rates…</> : <><Calculator size={18} /> Reveal Lowest Rates</>}
                  </motion.button>
                </form>
              </div>
              
              {/* Vertical Divider */}
              <div className="hidden lg:block lg:col-span-1 border-l-2 border-dashed border-gray-100 mx-auto h-full" />

              {/* Results Side */}
              <div className="lg:col-span-6 flex flex-col">
                
                {!results && !error && !loading && (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-20 lg:py-0">
                    <div className="w-20 h-20 bg-[#F9FBF9] border border-gray-100 rounded-3xl flex items-center justify-center mb-6 shadow-sm">
                      <Globe size={32} className="text-gray-300" strokeWidth={2} />
                    </div>
                    <h3 className="font-bold text-[#171A17] text-xl mb-2">Awaiting Details</h3>
                    <p className="text-[#565C56] font-medium text-sm max-w-sm">
                      Fill out your shipment details on the left and hit calculate to instantly compare rates across our global carrier network.
                    </p>
                  </div>
                )}

                {loading && (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-20 lg:py-0 space-y-6">
                     <div className="w-16 h-16 border-4 border-[#2C6E35] border-t-transparent rounded-full animate-spin shadow-lg" />
                     <div className="font-bold text-[#171A17] text-lg uppercase tracking-wider animate-pulse">Querying Live APIs…</div>
                  </div>
                )}

                {/* Error */}
                {error && (
                  <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-5 flex items-start gap-4 bg-red-50 border-2 border-red-200 rounded-2xl p-6 text-sm text-red-800">
                    <AlertCircle size={24} className="mt-0.5 shrink-0 text-red-600" />
                    <div>
                      <div className="font-bold text-base mb-1">Could not fetch rates</div>
                      <div className="text-red-700 font-medium">{error}</div>
                    </div>
                  </motion.div>
                )}

                {/* Results */}
                {results && results.length > 0 && (
                  <motion.div className="space-y-4" variants={fastStagger} initial="hidden" animate="show">
                    <div className="flex items-center justify-between mb-6 bg-[#F9FBF9] p-4 rounded-xl border border-gray-100">
                      <div className="text-[11px] font-bold text-[#2C6E35] uppercase tracking-widest">
                        {results.length} Carrier Option{results.length > 1 ? 's' : ''} Found
                      </div>
                      {results[0] && (
                        <div className="text-[11px] text-[#565C56] font-bold">
                          Chargeable: <strong className="text-[#171A17] text-sm ml-1">{results[0].chargeable_weight} kg</strong>
                          {results[0].volumetric_weight > results[0].actual_weight && (
                            <span className="text-amber-600 ml-1.5 border border-amber-200 bg-amber-50 px-2 py-0.5 rounded uppercase tracking-wider text-[9px]">Volumetric</span>
                          )}
                        </div>
                      )}
                    </div>
                    
                    <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                      {results.map((opt, i) => {
                        const style = COURIERS[opt.courier_name] || { badge: 'bg-gray-100 text-gray-800 border-gray-200' };
                        const isBest = i === 0;
                        return (
                          <motion.div
                            key={i}
                            variants={staggerItem}
                            whileHover={{ scale: 1.02 }}
                            className={`rounded-2xl border-2 p-5 sm:p-6 transition-all shadow-sm ${isBest ? 'border-[#2C6E35] bg-white shadow-lg' : 'border-gray-100 bg-white hover:border-[#2C6E35]/50 hover:shadow-md'}`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="flex-1">
                                <div className="flex items-center gap-3 mb-2">
                                  <span className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border uppercase tracking-wider ${style.badge}`}>
                                    {opt.courier_name}
                                  </span>
                                  <span className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">{opt.service_name}</span>
                                  {isBest && <span className="text-[10px] font-bold text-white bg-[#2C6E35] px-3 py-1.5 rounded-lg uppercase tracking-wider shadow-sm">Best Value</span>}
                                </div>
                                <div className="flex items-center gap-2 text-xs font-bold text-[#565C56] mt-3">
                                  <Clock size={14} className="text-[#2C6E35]" />
                                  Estimated Delivery: <span className="text-[#171A17]">{opt.estimated_days}</span>
                                </div>
                              </div>
                              <div className="text-left sm:text-right shrink-0 bg-[#F9FBF9] sm:bg-transparent p-3 sm:p-0 rounded-xl border sm:border-none border-gray-100 mt-2 sm:mt-0">
                                <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1">Total Payable</div>
                                <div className="text-3xl font-bold text-[#171A17] tracking-wide">₹{opt.total.toLocaleString('en-IN')}</div>
                                <div className="text-[10px] font-bold text-[#2C6E35] mt-1 bg-[#EAF5EB] inline-block px-2 py-0.5 rounded">All-inclusive (Inc. GST)</div>
                              </div>
                            </div>
                            
                            <div className="mt-5 grid grid-cols-3 gap-3 text-xs text-[#565C56] border-t-2 border-dashed border-gray-100 pt-4">
                              <div className="bg-[#F9FBF9] p-2.5 rounded-xl border border-gray-50 text-center"><span className="font-bold text-[#171A17] text-sm block mb-0.5">₹{opt.base_rate.toLocaleString('en-IN')}</span>Base rate</div>
                              <div className="bg-[#F9FBF9] p-2.5 rounded-xl border border-gray-50 text-center"><span className="font-bold text-[#171A17] text-sm block mb-0.5">₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span>Fuel surcharge</div>
                              <div className="bg-[#F9FBF9] p-2.5 rounded-xl border border-gray-50 text-center"><span className="font-bold text-[#171A17] text-sm block mb-0.5">₹{opt.gst.toLocaleString('en-IN')}</span>18% GST</div>
                            </div>
                            
                            <Link
                              href={`/book?courier=${encodeURIComponent(opt.courier_name)}&country=${encodeURIComponent(form.destination_country)}&weight=${opt.chargeable_weight}&total=${opt.total}&service=${encodeURIComponent(opt.service_name)}&itemType=${encodeURIComponent(form.category)}&days=${encodeURIComponent(opt.estimated_days)}&base_price=${opt.base_rate}&fuel=${opt.fuel_surcharge}&gst=${opt.gst}`}
                              className={`mt-5 block w-full text-center py-3.5 rounded-xl font-bold text-sm transition-all shadow-md ${isBest ? 'bg-[#2C6E35] text-white hover:bg-[#1A4A22] hover:shadow-lg' : 'bg-[#171A17] text-white hover:bg-gray-800'}`}
                            >
                              Book with {opt.courier_name} <ArrowRight size={16} strokeWidth={3} className="inline ml-1" />
                            </Link>
                          </motion.div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {results && results.length === 0 && (
                  <div className="mt-5 text-center py-12 bg-[#F9FBF9] rounded-2xl border border-gray-100">
                    <Globe size={32} className="text-gray-300 mx-auto mb-4" />
                    <div className="text-[#171A17] font-bold text-lg mb-2">No Routes Found</div>
                    <div className="text-[#565C56] text-sm font-medium mb-4 max-w-xs mx-auto">No live rates available for this specific route and weight configuration.</div>
                    <Link href="/contact" className="inline-flex items-center gap-2 bg-[#171A17] text-white font-bold text-xs uppercase tracking-wider px-6 py-3 rounded-xl shadow-sm hover:bg-[#2C6E35] transition-colors">
                      Request Custom Quote
                    </Link>
                  </div>
                )}
                
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── WHAT'S INCLUDED ──────────────────────────────────────── */}
      <section className="py-24 px-4 bg-[#171A17] relative overflow-hidden">
        {/* Subtle background element */}
        <div className="absolute right-0 top-0 w-1/2 h-full bg-[#2C6E35]/10 blur-[100px] rounded-full pointer-events-none" />
        
        <div className="max-w-6xl mx-auto relative z-10">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-white tracking-wide mb-4">Included in every shipment.</h2>
            <p className="text-gray-400 font-medium text-lg max-w-xl mx-auto">No hidden extras. Every courier option comes with our premium service guarantee by default.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {WHAT_IS_INCLUDED.map(({ Icon, label, desc }) => (
              <motion.div
                key={label}
                variants={staggerItem}
                whileHover={{ y: -5 }}
                className="bg-white/5 border border-white/10 backdrop-blur-sm rounded-3xl p-8 hover:bg-white/10 transition-all"
              >
                <div className="w-14 h-14 bg-[#2C6E35] rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-green-900/20">
                  <Icon size={24} className="text-white" strokeWidth={2} />
                </div>
                <h3 className="font-bold text-white text-lg tracking-wide mb-3">{label}</h3>
                <p className="text-sm font-medium text-gray-400 leading-relaxed">{desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── HOW PRICING WORKS ────────────────────────────────────── */}
      <section className="py-24 px-4 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 items-center">
            <div className="lg:col-span-5">
              <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
                <div className="text-[11px] font-bold text-[#2C6E35] uppercase tracking-widest mb-3">Transparency Guaranteed</div>
                <h2 className="text-3xl md:text-5xl font-bold text-[#171A17] tracking-wide mb-6 leading-tight">How our pricing model works.</h2>
                <p className="text-[#565C56] font-medium text-lg leading-relaxed mb-8">
                  We leverage our bulk shipping volumes to pass on heavily discounted direct courier rates to you. No hidden markups, absolute transparency.
                </p>
                <div className="hidden lg:block relative w-full h-64 rounded-3xl overflow-hidden shadow-2xl">
                   <Image src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&q=80" alt="Logistics Pricing" fill className="object-cover" />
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
                  { step: '2', title: 'Base Courier Rate', body: 'The courier\'s published rate for your chargeable weight and destination zone — heavily discounted through UniEx.' },
                  { step: '3', title: 'Fuel Surcharge (FSC)', body: 'A percentage-based surcharge that couriers adjust monthly based on global aviation fuel prices. We pass this on transparently.' },
                  { step: '4', title: 'GST (18%) Added', body: 'Goods and Services Tax mandated by the Government of India. Applied to the total. Already included in the final rate you see.' },
                ].map(({ step, title, body }) => (
                  <motion.div key={step} variants={staggerItem} className="flex gap-6 items-start p-6 sm:p-8 bg-[#F9FBF9] rounded-3xl border border-gray-100 hover:shadow-lg hover:border-[#2C6E35]/30 transition-all">
                    <div className="w-12 h-12 bg-[#2C6E35] rounded-2xl shadow-lg shadow-green-900/20 text-white text-xl font-bold flex items-center justify-center shrink-0">{step}</div>
                    <div>
                      <div className="font-bold text-[#171A17] mb-2 text-lg tracking-wide">{title}</div>
                      <div className="text-sm font-medium text-[#565C56] leading-relaxed">{body}</div>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────── */}
      <section className="py-24 px-4 bg-[#F9FBF9] border-t border-gray-100">
        <div className="max-w-3xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="text-center mb-12">
            <h2 className="text-3xl font-bold text-[#171A17] tracking-wide mb-4">Pricing FAQ</h2>
            <p className="text-[#565C56] font-medium text-lg">Everything you need to know about billing and quotes.</p>
          </motion.div>
          <div className="space-y-4">
            {FAQ.map((faq, i) => (
              <motion.div key={i} variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="w-full flex items-center justify-between p-6 text-left">
                  <span className="font-bold text-[#171A17] text-base">{faq.q}</span>
                  <motion.div animate={{ rotate: openFaq === i ? 180 : 0 }} transition={{ duration: 0.3 }} className="w-8 h-8 rounded-full bg-[#F9FBF9] flex items-center justify-center border border-gray-100 shrink-0">
                    <ChevronDown size={16} className="text-[#171A17]" strokeWidth={3} />
                  </motion.div>
                </button>
                <AnimatePresence>
                  {openFaq === i && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: "easeInOut" }}
                      className="px-6 pb-6 text-sm font-medium text-[#565C56] leading-relaxed"
                    >
                      <div className="pt-2 border-t border-gray-100 mt-2">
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
      <section className="py-24 bg-[#2C6E35] text-white text-center px-4 relative overflow-hidden">
        <div className="absolute inset-0 z-0">
           <Image
              src="https://images.unsplash.com/photo-1542744094-3a31f272c490?w=1600&q=80"
              alt="Background texture"
              fill
              className="object-cover opacity-10 mix-blend-overlay"
           />
        </div>
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="relative z-10 max-w-2xl mx-auto">
          <h2 className="text-4xl md:text-5xl font-bold mb-6 tracking-wide">Ready to start shipping?</h2>
          <p className="text-emerald-100 font-medium text-lg md:text-xl mb-10">Calculate rates, secure your booking, and schedule a free pickup entirely online.</p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link href="/book" className="inline-flex justify-center items-center gap-2 bg-white text-[#171A17] font-bold px-8 py-4 rounded-2xl hover:bg-gray-100 transition-all shadow-xl hover:shadow-2xl hover:-translate-y-1 text-sm uppercase tracking-widest">
              Book a Shipment <ArrowRight size={18} strokeWidth={3} />
            </Link>
            <Link href="/contact" className="inline-flex justify-center items-center gap-2 border-2 border-white/30 text-white font-bold px-8 py-4 rounded-2xl hover:bg-white/10 transition-all text-sm uppercase tracking-widest">
              Contact Sales
            </Link>
          </div>
        </motion.div>
      </section>

      <Footer />
    </div>
  );
}
