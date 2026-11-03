'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Mail, Phone, Clock, MapPin, MessageCircle, CheckCircle, Send, ChevronDown, Award, Loader2, Headphones, ArrowRight, Sparkles, ShieldCheck } from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { staggerContainer, staggerItem, slideRight, fadeUp } from '@/lib/motion';
import { getApiBaseUrl } from '@/lib/api';
import { errorMessage } from '@/lib/errorMessage';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

export default function ContactPage() {
  const { config, isShippySoft } = useTenantConfig();
  const portalName = config?.branding?.white_label_portal_name || config?.company_name || 'Shippy Soft';
  const contactEmail = config?.email || 'support@shippysoft.com';
  const contactPhone = config?.phone || '+91 96008 79666';

  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) {
      setSubmitError('Please fill in all required fields.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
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
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          subject: form.subject?.trim() || `Inquiry from ${form.name.trim()}`,
          message: form.message.trim(),
          source: 'contact_page',
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || 'Failed to submit message.');
      }
      setSent(true);
    } catch (err: unknown) {
      console.error('Support ticket submit error:', err);
      setSubmitError(errorMessage(err) || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const CONTACT_INFO = [
    { Icon: Mail,   label: 'Operations Desk',    val: contactEmail,                     href: `mailto:${contactEmail}` },
    { Icon: Phone,  label: 'Direct Air Dispatch',val: contactPhone,                     href: `tel:${contactPhone.replace(/\s+/g, '')}` },
    { Icon: Clock,  label: 'Desk Availability',  val: '24/7 Digital Ops · Mon-Sat Flights', href: undefined },
    { Icon: MapPin, label: 'Central Hub',        val: 'Chennai & Bengaluru Air Gateways',href: undefined },
  ];

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-blue-600 selection:text-white">
      <WhatsAppButton />

      {/* ── HERO SECTION ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[#071328] py-16 lg:py-20 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#1E40AF40,transparent_50%),radial-gradient(circle_at_80%_80%,#F59E0B20,transparent_50%)]" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">

            {/* Left */}
            <motion.div className="lg:col-span-7" variants={staggerContainer} initial="hidden" animate="show">
              <motion.div variants={staggerItem} className="inline-flex items-center gap-2 rounded-full bg-blue-500/10 border border-blue-400/30 px-4 py-1.5 mb-6 backdrop-blur-md">
                <Sparkles size={13} className="text-amber-400" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Direct Logistics Dispatch</span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight mb-6 font-display">
                Let&apos;s Accelerate Your<br />
                <span className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">
                  Global Shipments.
                </span>
              </motion.h1>

              <motion.p variants={staggerItem} className="mb-8 max-w-xl text-base font-normal leading-relaxed text-blue-100/80 sm:text-lg">
                Our operations desk provides real-time carrier tariff comparisons, priority doorstep pickup dispatch, and automated CSB-V export clearance assistance.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-4">
                <a
                  href={`https://wa.me/${contactPhone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-[#25D366] px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/10 transition-all hover:-translate-y-0.5 hover:bg-[#20b558]"
                >
                  <WhatsAppIcon size={18} />
                  Connect on WhatsApp
                </a>
                <a
                  href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-2 rounded-2xl border border-blue-400/30 bg-blue-900/30 px-6 py-3.5 text-sm font-semibold text-white transition-all hover:bg-blue-800/40 backdrop-blur-md"
                >
                  <Phone size={16} className="text-amber-400" />
                  Call Operations Direct
                </a>
              </motion.div>
            </motion.div>

            {/* Right Card */}
            <motion.div variants={slideRight} initial="hidden" animate="show" className="hidden lg:col-span-5 lg:block">
              <div className="relative rounded-3xl border border-blue-500/20 bg-slate-900/80 p-8 shadow-2xl backdrop-blur-xl">
                <div className="flex items-center justify-between pb-4 border-b border-blue-500/20">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-xs font-mono font-bold text-slate-200">OPS DESK LIVE</span>
                  </div>
                  <span className="text-[11px] font-mono text-amber-400">MAA HUB</span>
                </div>

                <div className="mt-6 space-y-4">
                  <div className="p-4 rounded-2xl bg-blue-950/60 border border-blue-800/40">
                    <p className="text-[10px] uppercase tracking-wider font-bold text-amber-400">Response SLA</p>
                    <p className="text-sm font-bold text-white mt-1">Under 5 minutes via WhatsApp Desk</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-blue-950/60 border border-blue-800/40">
                    <p className="text-[10px] uppercase tracking-wider font-bold text-blue-300">Customs Support</p>
                    <p className="text-sm font-bold text-white mt-1">CSB-V Digital Export Validation</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-blue-950/60 border border-blue-800/40">
                    <p className="text-[10px] uppercase tracking-wider font-bold text-amber-400">Doorstep Verification</p>
                    <p className="text-sm font-bold text-white mt-1">Calibrated digital scales & instant AWB</p>
                  </div>
                </div>
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── CONTACT INFO + FORM ──────────────────────────────────── */}
      <section className="relative z-20 -mt-8 border-b border-slate-100 bg-slate-50/70 px-4 pb-20 pt-4">
        <div className="mx-auto max-w-6xl">
          <div className="grid grid-cols-1 gap-8 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl sm:p-10 lg:grid-cols-2 lg:gap-12">

            {/* Left — Info */}
            <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }}>
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wider bg-blue-100/70 px-3.5 py-1 rounded-full border border-blue-200">
                Direct Contact
              </span>
              <h2 className="text-3xl font-extrabold text-slate-900 mt-4 mb-3 font-display">
                Get in Touch with Our Dispatch
              </h2>
              <p className="mb-8 text-sm font-normal leading-relaxed text-slate-600">
                Direct line communication for urgent pickups, commercial export queries, or tracking clarifications.
              </p>

              <div className="mb-8 space-y-4">
                {CONTACT_INFO.map(({ Icon, label, val, href }) => (
                  <div key={label} className="flex items-center gap-4 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 sm:p-5 transition-all hover:border-blue-300 hover:bg-white hover:shadow-md">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 font-bold text-blue-600 border border-blue-100 shadow-2xs">
                      <Icon size={18} strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
                      {href ? (
                        <a href={href} className="text-sm font-bold text-slate-800 transition-colors hover:text-blue-600">{val}</a>
                      ) : (
                        <p className="text-sm font-bold text-slate-800">{val}</p>
                      )}
                    </div>
                  </div>
                ))}

                {/* Live Support Link Card */}
                <Link
                  href="/dashboard/support"
                  className="group flex items-center justify-between gap-4 rounded-2xl border-2 border-blue-200 bg-gradient-to-r from-blue-50/80 to-amber-50/40 p-5 transition-all hover:border-blue-400 hover:shadow-lg"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 font-bold text-amber-400 shadow-md">
                      <Headphones size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-900">Live Support Center</p>
                        <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      <p className="text-sm font-bold text-slate-900">Chat with Logistics Concierge</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 group-hover:translate-x-1 transition-transform">
                    <span>Open Desk</span>
                    <ArrowRight size={14} strokeWidth={2.5} />
                  </div>
                </Link>
              </div>
            </motion.div>

            {/* Right — Form */}
            <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }} className="rounded-3xl border border-slate-200/80 bg-slate-50/40 p-6 sm:p-8">
              <h3 className="mb-2 text-xl font-bold tracking-tight text-slate-900 font-display">Send Dispatch a Message</h3>
              <p className="mb-6 text-xs text-slate-500">Provide shipment details below and our team will get back to you promptly.</p>

              {sent ? (
                <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-8 text-center space-y-4">
                  <CheckCircle size={36} className="mx-auto text-emerald-600" />
                  <div>
                    <p className="text-lg font-bold text-slate-900">Message Dispatched!</p>
                    <p className="mt-1 text-xs text-slate-600">Your query has been queued. Our dispatch coordinator will contact you shortly.</p>
                  </div>
                  <div className="pt-2">
                    <Link
                      href="/dashboard/support"
                      className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-xs font-bold text-white shadow-md hover:bg-blue-700 transition-all"
                    >
                      View Live Support Desk
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Your Name *</label>
                    <input
                      required
                      type="text"
                      value={form.name}
                      onChange={e => set('name', e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-12"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Email Address *</label>
                      <input
                        required
                        type="email"
                        value={form.email}
                        onChange={e => set('email', e.target.value)}
                        placeholder="name@example.com"
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-12"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Phone Number</label>
                      <input
                        type="tel"
                        value={form.phone}
                        onChange={e => set('phone', e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-12"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Shipment Details & Inquiry *</label>
                    <textarea
                      required
                      rows={4}
                      value={form.message}
                      onChange={e => set('message', e.target.value)}
                      placeholder="Specify parcel weight, contents, destination country, or custom requirements…"
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                  {submitError && (
                    <p className="text-xs text-red-600 font-semibold">{submitError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-3.5 text-sm shadow-md transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    {submitting ? 'Submitting to Dispatch…' : 'Transmit Message to Ops Desk'}
                  </button>
                </form>
              )}
            </motion.div>

          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
