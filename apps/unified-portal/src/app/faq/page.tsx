'use client';

import { useState } from 'react';
import { ChevronDown, Phone, Mail, MessageCircle, HelpCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { fadeUp, staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';
import Image from 'next/image';

interface FAQItem {
  q: string;
  a: string;
  category: string;
}

const FAQS: FAQItem[] = [
  // Shipping & Delivery
  {
    category: 'Shipping & Delivery',
    q: 'Which countries does UniEx ship to?',
    a: 'UniEx ships to 220+ countries and territories worldwide via our partner couriers DHL, FedEx, UPS, and Aramex. Enter your destination in the rate calculator on the homepage to check availability and pricing.',
  },
  {
    category: 'Shipping & Delivery',
    q: 'How long does international shipping take?',
    a: 'Delivery times vary by destination and courier. Typically: DHL Express 2–5 business days, FedEx International Priority 3–6 days, UPS Worldwide Express 3–5 days, Aramex Priority 4–7 days. Standard economy options can take 7–14 days. Exact estimates are shown when you book.',
  },
  {
    category: 'Shipping & Delivery',
    q: 'Do you offer doorstep pickup?',
    a: 'Yes! We offer free doorstep pickup from anywhere in India. Once you complete your booking, our team will schedule a pickup at your preferred date and time. You will receive a confirmation call or WhatsApp message from your assigned pickup executive.',
  },
  {
    category: 'Shipping & Delivery',
    q: 'What is the University Express service?',
    a: 'University Express is our specialised low-cost service for students shipping documents — transcripts, certificates, mark sheets, SOPs — to universities abroad. We offer discounted flat rates and priority handling for these urgent shipments. Contact us via WhatsApp for current rates.',
  },
  // Pricing & Payments
  {
    category: 'Pricing & Payments',
    q: 'How is shipping price calculated?',
    a: 'Price is calculated using: chargeable weight × per-kg rate × zone multiplier + 18% fuel surcharge + 18% GST. Chargeable weight is the higher of actual weight and volumetric weight (L × W × H in cm ÷ 5000). Our rate calculator shows the final all-inclusive price before booking.',
  },
  {
    category: 'Pricing & Payments',
    q: 'What is volumetric weight?',
    a: 'Volumetric weight accounts for bulky but light packages. It is calculated as: (Length × Width × Height in cm) ÷ 5000. If your volumetric weight exceeds the actual weight, couriers charge by the volumetric figure. Our calculator does this automatically.',
  },
  {
    category: 'Pricing & Payments',
    q: 'Are there any hidden charges?',
    a: 'No hidden charges. The price shown in our rate calculator is the final amount you pay — it includes all courier fees, fuel surcharge, and 18% GST. Remote area surcharges or customs duties at the destination country are separate and charged by the courier/customs authority directly.',
  },
  {
    category: 'Pricing & Payments',
    q: 'Do you accept cash payments?',
    a: 'We accept UPI (GPay, PhonePe, Paytm), credit/debit cards (Visa, Mastercard, RuPay), and net banking. Cash on pickup is available in select areas — please contact us on WhatsApp to arrange. A GST invoice is provided for all bookings.',
  },
  // Tracking & Shipment Status
  {
    category: 'Tracking & Shipment Status',
    q: 'How do I track my shipment?',
    a: 'Use the Track Shipment page and enter your Air Waybill (AWB) number (format: AWB-YYMMDD-XXXXXX). You can also find the direct tracking link in your booking confirmation email or WhatsApp message. Your customer dashboard also shows real-time customs and linehaul status updates once you log in.',
  },
  {
    category: 'Tracking & Shipment Status',
    q: 'What do the shipment statuses mean?',
    a: '1. Booking Confirmed: Your booking is logged and ready for dispatch. 2. Pickup Scheduled: A field executive has been assigned with a scheduled slot. 3. Picked Up: Package is collected and verified at the operations hub. 4. In Transit: Package is on international flight transit. 5. Customs Delay / Cleared: Processing through destination customs regulatory clearance. 6. Out for Delivery: Handed over to local courier courier for doorstep delivery. 7. Delivered: Package safely handed to the receiver.',
  },
  {
    category: 'Tracking & Shipment Status',
    q: 'What is an AWB number?',
    a: 'AWB stands for Air Waybill — it\'s the tracking number assigned by the actual courier (DHL, FedEx, etc.). Once your package is dispatched, we will update your booking with the AWB number. You can then track directly on the courier\'s website for detailed in-country updates.',
  },
  {
    category: 'Tracking & Shipment Status',
    q: 'My shipment shows "In Transit" for many days — what should I do?',
    a: 'International shipments can sometimes be delayed due to customs clearance, public holidays, or high-volume periods. If the package has been "In Transit" for more than the estimated delivery time, please contact us on WhatsApp (+91 96008 79666) with your booking number and we will follow up with the courier immediately.',
  },
  // Packaging & Restrictions
  {
    category: 'Packaging & Restrictions',
    q: 'What items are prohibited for international shipping?',
    a: 'Prohibited items include: currency/cash, firearms/weapons, narcotics, perishables (food without proper packaging), lithium batteries above airline limits, hazardous chemicals, and items banned by the destination country. When in doubt, contact us before booking.',
  },
  {
    category: 'Packaging & Restrictions',
    q: 'Do I need to pack my shipment before pickup?',
    a: 'Yes, please pack your shipment securely before pickup. Use strong corrugated boxes with adequate cushioning. Fragile items should have at least 5 cm of bubble wrap on all sides. Documents can be in a hardback envelope or tube. We can advise on packaging if needed — just WhatsApp us.',
  },
  {
    category: 'Packaging & Restrictions',
    q: 'What documents are needed for international shipping?',
    a: 'You will need: a commercial invoice (for goods), packing list, and in some cases a copy of your passport/ID. For document shipments, we will guide you on the specific customs declaration. All required documents can be submitted digitally through our platform.',
  },
  // Account & Support
  {
    category: 'Account & Support',
    q: 'Do I need an account to ship?',
    a: 'You need an account to complete a booking and track your shipments in your dashboard. Registration is free and takes less than a minute. You can get instant rate quotes without an account from the homepage.',
  },
  {
    category: 'Account & Support',
    q: 'How do I get a GST invoice?',
    a: 'A GST invoice is automatically generated for every confirmed booking and can be downloaded from your dashboard under each shipment detail. You can also request a resend via WhatsApp with your booking number.',
  },
  {
    category: 'Account & Support',
    q: 'What if my shipment is lost or damaged?',
    a: 'In the rare event of loss or damage, please contact us immediately on WhatsApp (+91 96008 79666). We will file a claim with the courier on your behalf. Claims must be reported within 7 days of the expected delivery date. For high-value shipments, we recommend purchasing shipping insurance at checkout.',
  },
];

const CATEGORIES = Array.from(new Set(FAQS.map((f) => f.category)));

export default function FAQPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [searchQ, setSearchQ] = useState('');
  const [visibleCount, setVisibleCount] = useState(6);
  const itemsPerPage = 6;

  const filtered = FAQS.filter((f) => {
    const matchCat = activeCategory === 'All' || f.category === activeCategory;
    const matchSearch = !searchQ || f.q.toLowerCase().includes(searchQ.toLowerCase()) || f.a.toLowerCase().includes(searchQ.toLowerCase());
    return matchCat && matchSearch;
  });

  const displayedFaqs = filtered.slice(0, visibleCount);

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-[#E1E6E1] pb-24 pt-14 text-white lg:pt-16 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 gradient-brand" />
        <div className="absolute inset-0 opacity-30">
          <Image
            src="/images/contact_support_team.jpg"
            alt="Customer Support"
            fill
            sizes="100vw"
            className="object-cover object-center mix-blend-overlay"
            priority
          />
        </div>
        <div aria-hidden className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute top-10 right-0 h-72 w-72 rounded-full bg-[var(--accent-primary)]/20 blur-3xl" />

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
          <motion.div variants={staggerContainer} initial="hidden" animate="show">
            <motion.div variants={staggerItem} className="glass-dark-strong mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5">
              <HelpCircle size={14} className="text-[var(--accent-primary)]" />
              <span className="text-[11px] font-medium uppercase tracking-widest text-white">FAQ Knowledge Base</span>
            </motion.div>
            <motion.h1 variants={staggerItem} className="h1-hero mb-6 text-white">
              Frequently Asked <span className="gradient-text-accent">Questions</span>
            </motion.h1>
            <motion.p variants={staggerItem} className="mx-auto mb-10 max-w-2xl text-lg font-normal text-white/85">
              Everything you need to know about shipping internationally, customs, packaging, and pricing with UniEx.
            </motion.p>

            {/* Search */}
            <motion.div variants={staggerItem} className="group relative mx-auto max-w-xl">
              <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-[var(--accent-primary)]/30 to-white/20 opacity-25 blur transition duration-1000 group-hover:opacity-50 group-hover:duration-200"></div>
              <div className="relative">
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => {
                    setSearchQ(e.target.value);
                    setVisibleCount(6);
                    setOpenIdx(null);
                    if (e.target.value) {
                      setTimeout(() => document.getElementById('faq-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
                    }
                  }}
                  placeholder="Search for an answer..."
                  className="w-full rounded-xl border-2 border-white/30 bg-white py-4 pl-6 pr-12 text-base font-semibold text-slate-900 shadow-lg transition-all placeholder-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {searchQ ? (
                  <button onClick={() => { setSearchQ(''); setVisibleCount(6); setOpenIdx(null); }} className="absolute right-4 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-gray-100 hover:bg-gray-200 rounded-full text-ink-soft transition-colors cursor-pointer">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                ) : (
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                     <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      <div id="faq-results" className="max-w-4xl mx-auto px-4 py-12 -mt-16 relative z-20">
        {/* Category tabs */}
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="flex flex-wrap justify-center gap-2.5 mb-8 bg-white p-4 rounded-3xl shadow-sm border border-gray-100">
          {['All', ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => { setActiveCategory(cat); setOpenIdx(null); setVisibleCount(6); }}
              className={`px-5 py-2.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[var(--ink-deep)] text-white shadow-md'
                  : 'bg-gray-50 text-slate-700 border border-transparent hover:border-gray-200 hover:bg-gray-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </motion.div>

        {/* Results count */}
        {searchQ && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-medium text-ink-muted uppercase tracking-wide text-center mb-6">
            Found {filtered.length} matching result{filtered.length !== 1 ? 's' : ''}
          </motion.p>
        )}

        {/* FAQ accordion */}
        {filtered.length === 0 ? (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center py-12 bg-[#F9FBF9] rounded-3xl border border-gray-100">
            <HelpCircle size={48} className="text-gray-300 mx-auto mb-4" strokeWidth={1.5} />
            <p className="text-xl font-medium text-ink tracking-wide mb-2">No answers found</p>
            <p className="text-sm text-ink-soft font-normal">Try adjusting your search term or select a different category.</p>
          </motion.div>
        ) : (
          <motion.div variants={fastStagger} initial="hidden" animate="show" className="space-y-4">
            {displayedFaqs.map((faq) => {
              const globalIdx = FAQS.indexOf(faq);
              const isOpen = openIdx === globalIdx;
              return (
                <motion.div key={globalIdx} variants={staggerItem} className={`bg-white rounded-2xl border transition-all duration-300 ${isOpen ? 'border-brand shadow-lg shadow-green-900/5' : 'border-gray-100 shadow-sm hover:border-gray-300 hover:shadow-md'}`}>
                  <button
                    onClick={() => setOpenIdx(isOpen ? null : globalIdx)}
                    className="w-full flex items-center justify-between p-6 text-left focus:outline-none rounded-2xl"
                  >
                    <span className="font-medium text-base pr-4 transition-colors text-ink">{faq.q}</span>
                    <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.3 }} className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${isOpen ? 'bg-brand-light' : 'bg-gray-50 group-hover:bg-gray-100'}`}>
                      <ChevronDown
                        size={16}
                        className={isOpen ? 'text-brand' : 'text-ink-muted'}
                        strokeWidth={3}
                      />
                    </motion.div>
                  </button>
                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: "easeInOut" }}
                        className="px-6 pb-6 text-sm text-ink-soft font-normal leading-relaxed"
                      >
                        <div className="pt-4 border-t border-gray-100">{faq.a}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </motion.div>
        )}

        {/* Load More UI */}
        {visibleCount < filtered.length && (
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="flex justify-center mt-10">
            <button
              onClick={() => setVisibleCount(prev => prev + itemsPerPage)}
              className="px-8 py-3.5 rounded-full text-sm font-medium bg-white border-2 border-gray-100 shadow-sm text-ink-soft hover:text-ink hover:border-brand transition-all hover:shadow-md"
            >
              Load More FAQs
            </button>
          </motion.div>
        )}

        {/* Still have questions CTA */}
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mt-10 bg-[var(--ink-deep)] rounded-none p-8 sm:p-10 text-center relative overflow-hidden shadow-2xl">
          <div className="absolute right-0 top-0 w-64 h-64 bg-brand/20 blur-[80px] rounded-none pointer-events-none" />
          <div className="absolute left-0 bottom-0 w-64 h-64 bg-brand-dark/20 blur-[80px] rounded-none pointer-events-none" />

          <div className="relative z-10">
            <h2 className="h2-section text-white mb-3">Still need help?</h2>
            <p className="text-ink-muted text-base font-normal mb-6 max-w-md mx-auto">Our logistics experts are available Monday to Saturday, 9am to 7pm IST to assist you.</p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="https://wa.me/919600879666?text=Hi UniEx, I need help with my shipment"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center space-x-2 bg-[#25D366] hover:bg-[#20b558] text-white font-medium px-8 py-4 rounded-xl transition-all shadow-lg hover:shadow-xl hover:-translate-y-1 w-full sm:w-auto text-sm tracking-wide uppercase"
              >
                <WhatsAppIcon size={18} />
                <span>WhatsApp Us</span>
              </a>
              <a href="tel:+919600879666"
                className="flex items-center justify-center space-x-2 bg-white/10 hover:bg-white/20 text-white font-medium px-8 py-4 rounded-xl transition-all border border-white/10 hover:border-white/20 w-full sm:w-auto text-sm tracking-wide uppercase">
                <Phone size={18} strokeWidth={2.5} />
                <span>Call Us</span>
              </a>
              <a href="mailto:uniexam@gmail.com"
                className="flex items-center justify-center space-x-2 bg-white/10 hover:bg-white/20 text-white font-medium px-8 py-4 rounded-xl transition-all border border-white/10 hover:border-white/20 w-full sm:w-auto text-sm tracking-wide uppercase">
                <Mail size={18} strokeWidth={2.5} />
                <span>Email Us</span>
              </a>
            </div>
          </div>
        </motion.div>
      </div>

      <WhatsAppButton />
      <Footer />
    </div>
  );
}
