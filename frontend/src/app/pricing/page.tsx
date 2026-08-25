'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Calculator, Clock, Shield, Truck, Package, Globe, ChevronDown, Loader2, AlertCircle } from 'lucide-react';
import Footer from '@/components/Footer';
import { pricingApi, CourierOption } from '@/lib/api';
import { fadeUp, fastStagger, staggerItem, staggerContainer, VIEW_ONCE } from '@/lib/motion';

const CATEGORIES = ['documents', 'parcel', 'electronics', 'clothing', 'other'];

const COURIERS: Record<string, { color: string; badge: string }> = {
  DHL:    { color: '#D40511', badge: 'bg-red-50 text-red-700 border-red-200' },
  FedEx:  { color: '#4D148C', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  UPS:    { color: '#351C15', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  Aramex: { color: '#EA8A0B', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
};

const WHAT_IS_INCLUDED = [
  { Icon: Truck,   label: 'Free doorstep pickup', desc: 'Our executive comes to your address at zero extra charge.' },
  { Icon: Package, label: 'Customs documentation', desc: 'We guide you through the paperwork — basic support included.' },
  { Icon: Globe,   label: 'AWB tracking number', desc: 'Track live at every milestone on the courier\'s own website.' },
  { Icon: Shield,  label: 'GST invoice included', desc: '18% GST is already factored into the price we quote.' },
];

const FAQ = [
  { q: 'Are these live rates or estimates?', a: 'Live rates pulled from the courier\'s pricing API the moment you calculate. What you see is what you pay (subject to final weight verification at pickup).' },
  { q: 'What is volumetric weight?', a: 'Couriers charge based on whichever is greater — actual weight or volumetric weight (L×W×H cm ÷ 5000). Enter dimensions to see the exact chargeable weight.' },
  { q: 'Is GST included?', a: 'Yes. All prices shown are all-inclusive: base rate + fuel surcharge + 18% GST. No surprises at checkout.' },
  { q: 'How do I pay?', a: 'After booking, our team will collect payment at pickup or via bank transfer. Online payment integration is coming soon.' },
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
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const calculate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.destination_country || !form.actual_weight) return;
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const payload = {
        destination_country: form.destination_country,
        actual_weight: parseFloat(form.actual_weight),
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
      <section className="border-b border-[#E5E8E5] bg-[#F8FAF8]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 text-center">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-3">
              Live Courier Rates
            </motion.p>
            <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl font-extrabold text-[#171A17] leading-tight mb-5">
              Compare &amp; book in<br className="hidden sm:block" /> under 3 minutes.
            </motion.h1>
            <motion.p variants={staggerItem} className="text-[#6B716B] text-lg leading-relaxed max-w-2xl mx-auto">
              Enter your parcel details below — get real-time rates from DHL, FedEx, UPS, and Aramex. All prices are all-inclusive with free doorstep pickup.
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* ── RATE CALCULATOR ──────────────────────────────────────── */}
      <section className="py-14 px-4">
        <div className="max-w-3xl mx-auto">
          <motion.div
            variants={fadeUp} initial="hidden" animate="show"
            className="bg-white rounded-2xl border border-[#E5E8E5] shadow-sm p-8"
          >
            <div className="flex items-center gap-2 mb-6">
              <div className="w-8 h-8 bg-[#EAF5EB] rounded-xl flex items-center justify-center">
                <Calculator size={16} className="text-[#2C6E35]" />
              </div>
              <h2 className="font-bold text-[#171A17]">Rate Calculator</h2>
            </div>

            <form onSubmit={calculate} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Destination Country *</label>
                  <input
                    required
                    value={form.destination_country}
                    onChange={e => set('destination_country', e.target.value)}
                    placeholder="e.g. United States, Germany"
                    className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Weight (kg) *</label>
                  <input
                    required
                    type="number" step="0.1" min="0.1"
                    value={form.actual_weight}
                    onChange={e => set('actual_weight', e.target.value)}
                    placeholder="e.g. 0.5"
                    className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Category</label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => set('category', c)}
                      className={`px-4 py-2 rounded-xl text-sm font-medium border capitalize transition-all ${
                        form.category === c
                          ? 'bg-[#2C6E35] text-white border-[#2C6E35]'
                          : 'bg-white text-[#6B716B] border-[#E5E8E5] hover:border-[#2C6E35] hover:text-[#2C6E35]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">
                  Dimensions (cm) <span className="font-normal normal-case">— optional, improves accuracy</span>
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {(['length', 'width', 'height'] as const).map(dim => (
                    <input
                      key={dim}
                      type="number" min="1" step="1"
                      value={form[dim]}
                      onChange={e => set(dim, e.target.value)}
                      placeholder={dim.charAt(0).toUpperCase() + dim.slice(1)}
                      className="w-full border border-[#E5E8E5] rounded-xl px-3 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                    />
                  ))}
                </div>
              </div>

              <motion.button
                type="submit"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                disabled={loading}
                className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 text-white py-3.5 rounded-xl font-semibold text-sm transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                {loading ? <><Loader2 size={15} className="animate-spin" /> Fetching Rates…</> : <><Calculator size={15} /> Calculate Rates</>}
              </motion.button>
            </form>

            {/* Error */}
            {error && (
              <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-5 flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold mb-0.5">Could not fetch rates</div>
                  <div className="text-red-600">{error}</div>
                </div>
              </motion.div>
            )}

            {/* Results */}
            {results && results.length > 0 && (
              <motion.div className="mt-6 space-y-3" variants={fastStagger} initial="hidden" animate="show">
                <div className="text-xs font-bold text-[#6B716B] uppercase tracking-widest mb-4">
                  {results.length} option{results.length > 1 ? 's' : ''} found
                </div>
                {results.map((opt, i) => {
                  const style = COURIERS[opt.courier_name] || { badge: 'bg-gray-50 text-gray-700 border-gray-200' };
                  const isBest = i === 0;
                  return (
                    <motion.div
                      key={i}
                      variants={staggerItem}
                      whileHover={{ y: -2, boxShadow: '0 6px 20px rgba(44,110,53,0.08)' }}
                      className={`rounded-2xl border p-5 transition-shadow ${isBest ? 'border-[#2C6E35] bg-[#F8FAF8]' : 'border-[#E5E8E5] bg-white'}`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${style.badge}`}>
                              {opt.courier_name}
                            </span>
                            <span className="text-xs text-[#6B716B]">{opt.service_name}</span>
                            {isBest && <span className="text-xs font-bold text-[#2C6E35] bg-[#EAF5EB] px-2 py-0.5 rounded-full">Best value</span>}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[#6B716B] mt-1">
                            <Clock size={11} />
                            {opt.estimated_days} days
                            <span className="text-[#C5C9C5]">·</span>
                            <span>{opt.chargeable_weight} kg charged</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-2xl font-black text-[#171A17]">₹{opt.total.toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-[#9CA39C] mt-0.5">All-inclusive incl. GST</div>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-2 text-xs text-[#6B716B] border-t border-[#F0F2F0] pt-3">
                        <div><span className="font-medium text-[#171A17]">₹{opt.base_rate.toLocaleString('en-IN')}</span><br />Base rate</div>
                        <div><span className="font-medium text-[#171A17]">₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span><br />Fuel surcharge</div>
                        <div><span className="font-medium text-[#171A17]">₹{opt.gst.toLocaleString('en-IN')}</span><br />GST (18%)</div>
                      </div>
                      <Link
                        href="/book"
                        className="mt-4 block w-full text-center bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2.5 rounded-xl font-semibold text-sm transition-colors"
                      >
                        Book with {opt.courier_name} <ArrowRight size={13} className="inline ml-1" />
                      </Link>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}

            {results && results.length === 0 && (
              <div className="mt-5 text-center py-8 text-[#6B716B] text-sm">
                No rates available for this route and weight. <Link href="/contact" className="text-[#2C6E35] underline">Contact us</Link> for a custom quote.
              </div>
            )}
          </motion.div>
        </div>
      </section>

      {/* ── WHAT'S INCLUDED ──────────────────────────────────────── */}
      <section className="py-14 px-4 bg-[#F8FAF8] border-y border-[#E5E8E5]">
        <div className="max-w-4xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="text-center mb-10">
            <h2 className="text-2xl font-bold text-[#171A17] mb-2">What&apos;s included in every shipment</h2>
            <p className="text-[#6B716B] text-sm">No hidden extras. Every courier option includes these by default.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {WHAT_IS_INCLUDED.map(({ Icon, label, desc }) => (
              <motion.div
                key={label}
                variants={staggerItem}
                whileHover={{ y: -3, boxShadow: '0 8px 24px rgba(44,110,53,0.08)' }}
                className="bg-white rounded-2xl p-5 border border-[#E5E8E5] transition-shadow"
              >
                <div className="w-10 h-10 bg-[#EAF5EB] rounded-xl flex items-center justify-center mb-4">
                  <Icon size={18} className="text-[#2C6E35]" strokeWidth={2} />
                </div>
                <h3 className="font-semibold text-[#171A17] text-sm mb-1">{label}</h3>
                <p className="text-xs text-[#6B716B] leading-relaxed">{desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── HOW PRICING WORKS ────────────────────────────────────── */}
      <section className="py-14 px-4">
        <div className="max-w-3xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mb-8">
            <h2 className="text-2xl font-bold text-[#171A17] mb-2">How pricing works</h2>
            <p className="text-[#6B716B] text-sm">We pass on direct courier rates — no mark-ups, no surprises.</p>
          </motion.div>
          <motion.div
            className="space-y-4"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {[
              { step: '1', title: 'Chargeable weight', body: 'Couriers compare actual weight vs volumetric weight (L×W×H cm ÷ 5000). The higher value is billed. Always enter dimensions for an accurate quote.' },
              { step: '2', title: 'Base rate', body: 'The courier\'s published rate for your chargeable weight and destination zone — the single largest component of the total.' },
              { step: '3', title: 'Fuel surcharge', body: 'A percentage-based surcharge that couriers adjust monthly based on global fuel prices. Shown separately so you can compare fairly.' },
              { step: '4', title: 'GST (18%)', body: 'Goods and Services Tax mandated by the Government of India. Applied to (base rate + fuel surcharge). Already included in the total shown.' },
            ].map(({ step, title, body }) => (
              <motion.div key={step} variants={staggerItem} className="flex gap-5 items-start p-5 bg-[#F8FAF8] rounded-2xl border border-[#E5E8E5]">
                <div className="w-8 h-8 bg-[#2C6E35] rounded-xl text-white text-sm font-bold flex items-center justify-center shrink-0">{step}</div>
                <div>
                  <div className="font-semibold text-[#171A17] mb-1 text-sm">{title}</div>
                  <div className="text-sm text-[#6B716B] leading-relaxed">{body}</div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────── */}
      <section className="py-14 px-4 bg-[#F8FAF8] border-t border-[#E5E8E5]">
        <div className="max-w-3xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mb-8">
            <h2 className="text-2xl font-bold text-[#171A17] mb-2">Pricing FAQ</h2>
          </motion.div>
          <div className="space-y-3">
            {FAQ.map((faq, i) => (
              <motion.div key={i} variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="bg-white rounded-2xl border border-[#E5E8E5] overflow-hidden">
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="w-full flex items-center justify-between px-5 py-4 text-left">
                  <span className="font-semibold text-[#171A17] text-sm">{faq.q}</span>
                  <motion.div animate={{ rotate: openFaq === i ? 180 : 0 }} transition={{ duration: 0.25 }}>
                    <ChevronDown size={16} className="text-[#6B716B] shrink-0" />
                  </motion.div>
                </button>
                {openFaq === i && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    transition={{ duration: 0.25 }}
                    className="px-5 pb-5 text-sm text-[#6B716B] leading-relaxed border-t border-[#F0F2F0] pt-4"
                  >
                    {faq.a}
                  </motion.div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <section className="py-14 bg-[#1A4A22] text-white text-center px-4">
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
          <h2 className="text-2xl font-bold mb-3">Ready to ship?</h2>
          <p className="text-green-200 text-sm mb-7 max-w-md mx-auto">Rates calculated. Free pickup. AWB receipt on WhatsApp. Book now in under 3 minutes.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/book" className="inline-flex items-center gap-2 bg-white text-[#2C6E35] font-bold px-7 py-3.5 rounded-xl hover:bg-green-50 transition-colors shadow-md text-sm">
              Book a Shipment <ArrowRight size={14} />
            </Link>
            <Link href="/contact" className="inline-flex items-center gap-2 border border-white/30 text-white font-semibold px-6 py-3 rounded-xl hover:bg-white/10 transition-colors text-sm">
              Ask a Question
            </Link>
          </div>
        </motion.div>
      </section>

      <Footer />
    </div>
  );
}
