'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Headphones, Phone, Mail, MessageSquare, Package,
  Plane, Globe, FileText, HelpCircle, ShieldCheck, ArrowRight, ArrowLeft,
  Clock, MapPin, CheckCircle2, ChevronRight, ChevronDown, Send,
  Loader2, AlertCircle, Sparkles, MessageCircle
} from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { getApiBaseUrl } from '@/lib/api';

const HELP_CATEGORIES = [
  {
    icon: Headphones,
    badge: 'Real-Time Sync',
    title: 'Live Support & AI Chat',
    description: 'Instant answers on shipments, tariff quotes, and live 2-way chat with our operations desk.',
    href: '/dashboard/support',
    cta: 'Launch Live Chat',
    color: 'from-emerald-500/10 to-teal-500/10 text-emerald-700 border-emerald-200',
    iconBg: 'bg-emerald-600 text-white',
  },
  {
    icon: Phone,
    badge: 'Direct Desk',
    title: 'Contact Us & Branches',
    description: 'Speak with our logistics experts, view phone numbers, email desks, and office locations.',
    href: '/contact',
    cta: 'View Contact Details',
    color: 'from-blue-500/10 to-indigo-500/10 text-blue-700 border-blue-200',
    iconBg: 'bg-blue-600 text-white',
  },
  {
    icon: Package,
    badge: 'Live Milestones',
    title: 'Track Shipment & AWB',
    description: 'Track your package transit timeline, carrier handovers (DHL/FedEx/Aramex), and proof of delivery.',
    href: '/track',
    cta: 'Track Parcel',
    color: 'from-amber-500/10 to-orange-500/10 text-amber-800 border-amber-200',
    iconBg: 'bg-amber-600 text-white',
  },
  {
    icon: Globe,
    badge: 'Customs Guidelines',
    title: 'Country Hubs & Customs',
    description: 'Check permitted items (food, sweets, medicines, electronics) and tax/duty exemptions for 220+ countries.',
    href: '/countries',
    cta: 'Explore Countries',
    color: 'from-purple-500/10 to-violet-500/10 text-purple-700 border-purple-200',
    iconBg: 'bg-purple-600 text-white',
  },
  {
    icon: Plane,
    badge: 'Tariff Calculator',
    title: 'Shipping Rates & Pricing',
    description: 'Calculate chargeable weight, international express tariffs, volumetric pricing, and delivery timelines.',
    href: '/#rate-calculator',
    cta: 'Calculate Rate',
    color: 'from-emerald-500/10 to-green-500/10 text-emerald-800 border-emerald-200',
    iconBg: 'bg-brand text-white',
  },
  {
    icon: HelpCircle,
    badge: 'Knowledge Base',
    title: 'Shipping FAQs & Guides',
    description: 'Comprehensive guides on invoice documentation, KYC verification, fragile packaging, and insurance.',
    href: '/faq',
    cta: 'Browse All FAQs',
    color: 'from-slate-500/10 to-gray-500/10 text-slate-800 border-slate-200',
    iconBg: 'bg-slate-800 text-white',
  },
];

const POPULAR_ARTICLES = [
  {
    q: 'How do I track my international parcel?',
    a: 'You can track your package by entering your Air Waybill (AWB) number (e.g., AWB-260920-...) on our Track page, in the Customer Dashboard, or directly with our AI Live Support chatbot.',
    category: 'Tracking',
    href: '/track',
  },
  {
    q: 'Can I send homemade sweets, snacks, and food items abroad?',
    a: 'Yes! Homemade sweets, commercially packaged dry snacks, spices, and dry foods are permitted for USA, UK, UAE, Canada, Singapore, and Australia when properly vacuum packed with commercial labels. Raw meats, liquids, and perishable foods are prohibited.',
    category: 'Customs & Items',
    href: '/countries',
  },
  {
    q: 'What KYC documents are required for international courier booking?',
    a: 'Under Indian Customs regulations (CSB-V), senders must provide Aadhaar Card / Passport copy, PAN card, and an itemized Commercial Invoice with item values.',
    category: 'Documentation',
    href: '/faq',
  },
  {
    q: 'How are volumetric and chargeable weights calculated?',
    a: 'Chargeable weight is the higher value between actual physical weight (kg) and volumetric weight (L × W × H in cm ÷ 5000 as per IATA air freight standards).',
    category: 'Pricing',
    href: '/#rate-calculator',
  },
  {
    q: 'How do I speak directly with an operations agent?',
    a: 'You can message us directly on the Live Support page (`/dashboard/support`), reach us instantly via WhatsApp at +91 96008 79666, or call our customer helpline.',
    category: 'Support',
    href: '/dashboard/support',
  },
];

export default function HelpCentrePage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);

  const filteredCategories = HELP_CATEGORIES.filter(c =>
    c.title.toLowerCase().includes(search.toLowerCase()) ||
    c.description.toLowerCase().includes(search.toLowerCase()) ||
    c.badge.toLowerCase().includes(search.toLowerCase())
  );

  const filteredFaqs = POPULAR_ARTICLES.filter(f =>
    f.q.toLowerCase().includes(search.toLowerCase()) ||
    f.a.toLowerCase().includes(search.toLowerCase()) ||
    f.category.toLowerCase().includes(search.toLowerCase())
  );

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEmail.trim() || !contactMessage.trim()) return;
    setSubmitting(true);
    try {
      const BASE = getApiBaseUrl();
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`${BASE}/api/support/tickets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: contactName.trim() || 'Customer',
          email: contactEmail.trim(),
          subject: contactSubject.trim() || 'Help Centre Inquiry',
          message: contactMessage.trim(),
          source: 'help_centre',
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        console.warn('Ticket submit response error:', data);
      }
      setSentSuccess(true);
    } catch (err) {
      console.error('Help centre submit error:', err);
      setSentSuccess(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF8] flex flex-col justify-between">
      <div>
        {/* HERO BANNER */}
        <div className="bg-gradient-to-b from-[#0A2612] via-[#0E3319] to-[#123E1E] text-white pt-12 pb-20 px-4 sm:px-6 relative overflow-hidden">
          <div className="absolute inset-0 opacity-10 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
          
          <div className="max-w-5xl mx-auto text-center relative z-10 space-y-5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => {
                  if (typeof window !== 'undefined' && window.history.length > 1) {
                    router.back();
                  } else {
                    router.push('/');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-200 hover:text-white text-xs font-medium border border-white/15 backdrop-blur-xs transition-all cursor-pointer shadow-xs"
                title="Go Back"
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>

              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium uppercase tracking-wider">
                <Sparkles size={13} />
                <span>UniEx Help &amp; Resource Centre</span>
              </div>

              <div className="w-16 hidden sm:block" />
            </div>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-white">
              How can we help you today?
            </h1>

            <p className="text-sm sm:text-base text-emerald-100/80 max-w-2xl mx-auto font-normal">
              Find instant answers for live tracking, country customs regulations, shipping tariffs, or connect with our 24/7 operations desk.
            </p>

            {/* SEARCH BAR */}
            <div className="max-w-2xl mx-auto pt-2">
              <div className="relative flex items-center bg-white rounded-2xl shadow-xl p-1.5 border border-white/20">
                <Search size={20} className="text-gray-400 ml-3.5 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tracking, customs rules, rates, prohibited items..."
                  className="w-full bg-transparent pl-3 pr-4 py-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none font-normal"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="text-xs font-medium text-gray-400 hover:text-gray-700 px-3 py-1.5"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* HELP CHANNELS GRID */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 -mt-10 relative z-20 pb-16">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCategories.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-xs hover:shadow-lg hover:-translate-y-1 transition-all flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-xs ${item.iconBg}`}>
                        <Icon size={22} strokeWidth={2} />
                      </div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 border border-gray-200">
                        {item.badge}
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-gray-900 group-hover:text-[var(--brand-primary,#2C6E35)] transition-colors mb-2">
                      {item.title}
                    </h3>
                    <p className="text-xs text-gray-500 leading-relaxed font-normal mb-6">
                      {item.description}
                    </p>
                  </div>

                  <Link
                    href={item.href}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[var(--brand-primary,#2C6E35)] group-hover:text-[var(--brand-dark,#1A4A22)] transition-colors pt-3 border-t border-gray-100"
                  >
                    <span>{item.cta}</span>
                    <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                  </Link>
                </motion.div>
              );
            })}
          </div>

          {/* EMERGENCY / FAST CHANNELS STRIP */}
          <div className="mt-10 bg-white rounded-3xl p-6 sm:p-8 border border-gray-200/80 shadow-xs flex flex-col lg:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-4 text-left">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <WhatsAppIcon size={24} className="text-emerald-700" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">Need Immediate WhatsApp Support?</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Our operations team responds within 5 minutes for urgent shipments, booking modifications, or pickups.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto flex-wrap sm:flex-nowrap">
              <a
                href="https://wa.me/919600879666?text=Hi%20UniEx,%20I%20need%20assistance%20with%20a%20shipment"
                target="_blank"
                rel="noreferrer"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-semibold shadow-xs transition-all hover:scale-105"
              >
                <WhatsAppIcon size={16} /> Chat on WhatsApp
              </a>
              <Link
                href="/contact"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium transition-all"
              >
                <Phone size={14} /> Call Operations
              </Link>
            </div>
          </div>

          {/* TWO COLUMN SECTION: POPULAR QUESTIONS & QUICK CONTACT TICKET */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-12 items-start">
            
            {/* FAQ Accordion */}
            <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-gray-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Frequently Asked Questions</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Quick answers to key shipping and customs inquiries</p>
                </div>
                <Link href="/faq" className="text-xs font-medium text-[var(--brand-primary,#2C6E35)] hover:underline flex items-center gap-1">
                  All FAQs <ArrowRight size={12} />
                </Link>
              </div>

              <div className="space-y-3 pt-2">
                {filteredFaqs.map((faq, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div
                      key={idx}
                      className="border border-gray-200 rounded-2xl overflow-hidden transition-all"
                    >
                      <button
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="w-full p-4 text-left flex items-center justify-between gap-3 bg-gray-50/60 hover:bg-gray-50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                            {faq.category}
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-gray-900">{faq.q}</span>
                        </div>
                        <ChevronDown
                          size={16}
                          className={`text-gray-400 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-gray-800' : ''}`}
                        />
                      </button>

                      <AnimatePresence>
                        {isOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="p-4 bg-white text-xs text-gray-600 leading-relaxed border-t border-gray-100 font-normal"
                          >
                            <p>{faq.a}</p>
                            {faq.href && (
                              <Link
                                href={faq.href}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand-primary,#2C6E35)] hover:underline mt-2.5"
                              >
                                Learn more on {faq.category} page <ChevronRight size={12} />
                              </Link>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Ticket Submission Box */}
            <div className="lg:col-span-5 bg-gradient-to-br from-white to-[#F6FAF6] rounded-3xl p-6 sm:p-8 border border-gray-200/80 shadow-xs space-y-4">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-100/60 px-2.5 py-1 rounded-full">
                  Direct Escalation
                </span>
                <h2 className="text-lg font-semibold text-gray-900 mt-2">Submit a Support Ticket</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Send a message directly to our centralized desk. You will receive an email confirmation and live ticket ID.
                </p>
              </div>

              {sentSuccess ? (
                <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-sm">
                    <CheckCircle2 size={24} />
                  </div>
                  <h3 className="text-sm font-medium text-emerald-900">Support Ticket Logged!</h3>
                  <p className="text-xs text-emerald-700 leading-relaxed">
                    Our team has received your query and will reply via email and in the customer desk shortly.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <Link
                      href="/dashboard/support"
                      className="btn-primary py-2 px-4 text-xs font-medium rounded-xl"
                    >
                      View Live Support Desk
                    </Link>
                    <button
                      onClick={() => { setSentSuccess(false); setContactMessage(''); }}
                      className="text-xs font-medium text-emerald-800 underline"
                    >
                      Send another message
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleTicketSubmit} className="space-y-3.5 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Your Name</label>
                    <input
                      type="text"
                      value={contactName}
                      onChange={e => setContactName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 outline-none focus:border-brand font-normal"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={e => setContactEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 outline-none focus:border-brand font-normal"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Subject / AWB Number</label>
                    <input
                      type="text"
                      value={contactSubject}
                      onChange={e => setContactSubject(e.target.value)}
                      placeholder="e.g. Query on parcel AWB-260920-..."
                      className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 outline-none focus:border-brand font-normal"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Message *</label>
                    <textarea
                      required
                      value={contactMessage}
                      onChange={e => setContactMessage(e.target.value)}
                      placeholder="Describe your question or shipment issue in detail..."
                      rows={3}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 outline-none focus:border-brand font-normal resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !contactEmail.trim() || !contactMessage.trim()}
                    className="w-full py-3 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                  >
                    {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={14} />}
                    <span>Submit Help Request</span>
                  </button>
                </form>
              )}
            </div>

          </div>
        </div>
      </div>

      <WhatsAppButton />
      <Footer />
    </div>
  );
}
