'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Mail, Phone, Clock, MapPin, MessageCircle, CheckCircle, Send, ChevronDown, Award, Loader2, Headphones, ArrowRight } from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { staggerContainer, staggerItem, slideRight, fadeUp } from '@/lib/motion';
import { getApiBaseUrl } from '@/lib/api';

const CONTACT_INFO = [
  { Icon: Mail,   label: 'Email',              val: 'uniexam@gmail.com',       href: 'mailto:uniexam@gmail.com' },
  { Icon: Phone,  label: 'Phone / WhatsApp',   val: '+91 96008 79666',         href: 'tel:+919600879666' },
  { Icon: Clock,  label: 'Working Hours',       val: 'Mon – Sat: 9AM – 7PM IST', href: undefined },
  { Icon: MapPin, label: 'Head Office',         val: 'Chennai, Tamil Nadu, India', href: undefined },
];

const FAQS = [
  { q: 'How do I track my shipment?', a: 'Go to the Track Shipment page and enter your booking number. You can also click the tracking link sent to your WhatsApp after pickup.' },
  { q: 'How quickly will I get a response?', a: 'We respond on WhatsApp within 5 minutes during business hours (Mon–Sat, 9AM–7PM IST). Emails are answered within 24 hours.' },
  { q: 'Can I schedule a pickup for the same day?', a: 'Yes, same-day pickup is available for bookings placed before 1PM IST on weekdays. Our executive will contact you to confirm the time slot.' },
  { q: 'What documents do I need for international shipping?', a: 'For most parcels: a commercial invoice, packing list, and ID proof. For documents only: a simple covering letter is sufficient. Our team will guide you for your specific destination.' },
];

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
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
    } catch (err: any) {
      console.error('Support ticket submit error:', err);
      setSubmitError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-brand selection:text-white">
      <WhatsAppButton />

      {/* ── HERO SECTION ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-[#E1E6E1] py-12 text-white lg:py-16 fx fx-dark-mesh fx-grain fx-drift">
        <div className="absolute inset-0 gradient-brand" />
        <div aria-hidden className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="absolute top-10 right-0 h-72 w-72 rounded-full bg-[var(--accent-primary)]/20 blur-3xl" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">

            {/* Left */}
            <motion.div className="lg:col-span-7" variants={staggerContainer} initial="hidden" animate="show">
              <motion.div variants={staggerItem} className="glass-dark-strong mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5">
                <Award size={14} className="text-[var(--accent-primary)]" />
                <span className="text-[11px] font-medium uppercase tracking-widest text-white">24/7 Dedicated Support</span>
              </motion.div>

              <motion.h1 variants={staggerItem} className="h1-hero mb-6 text-white">
                Let&apos;s Get Your<br />
                <span className="gradient-text-accent">Shipment Moving.</span>
              </motion.h1>

              <motion.p variants={staggerItem} className="mb-9 max-w-xl text-base font-normal leading-relaxed text-white/85 sm:text-lg">
                Our team is ready to help with tariff quotes, doorstep pickup bookings, AWB tracking queries, and customs guidance. We respond in minutes on WhatsApp.
              </motion.p>

              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <a
                  href="https://wa.me/919600879666"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#25D366] px-6 py-3.5 text-sm font-medium text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-[#20b558]"
                >
                  <WhatsAppIcon size={16} />
                  Chat on WhatsApp
                </a>
                <a
                  href="tel:+919600879666"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/30 bg-white/5 px-6 py-3.5 text-sm font-medium text-white transition-all hover:border-white hover:bg-white/10"
                >
                  <Phone size={16} />
                  Call Us Direct
                </a>
              </motion.div>
            </motion.div>

            {/* Right — image */}
            <motion.div variants={slideRight} initial="hidden" animate="show" className="hidden lg:col-span-5 lg:block">
              <div className="relative h-[380px] overflow-hidden rounded-3xl border-2 border-white/20 shadow-2xl">
                <Image
                  src="https://images.unsplash.com/photo-1596524430615-b46475ddff6e?auto=format&fit=crop&q=80&w=1200"
                  alt="UniEx Support Team"
                  fill
                  sizes="(max-width: 1024px) 100vw, 40vw"
                  className="object-cover"
                  priority
                />
              </div>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ── CONTACT INFO + FORM ──────────────────────────────────── */}
      <section className="relative z-20 -mt-10 border-b border-[#E1E6E1] bg-[#F9FBF9] px-4 pb-20 pt-4 sm:-mt-14 fx fx-mesh fx-glow-top">
        <div className="mx-auto max-w-6xl">
          <div className="grid grid-cols-1 gap-8 rounded-none border border-black/5 bg-white p-6 shadow-[0_30px_80px_-20px_rgb(15,26,17,0.15)] sm:p-10 lg:grid-cols-2 lg:gap-12">

            {/* Left — info */}
            <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }}>
              <p className="eyebrow mb-3">Get In Touch</p>
              <h2 className="h2-section mb-3 text-ink">Direct Contact Details</h2>
              <p className="mb-8 text-sm font-normal leading-relaxed text-ink-soft">
                Reach out to us via phone, email, or visit our head office in Chennai.
              </p>

              <div className="mb-8 space-y-4">
                {CONTACT_INFO.map(({ Icon, label, val, href }) => (
                  <div key={label} className="flex items-center gap-4 rounded-2xl border border-hairline bg-[#F9FBF9] p-5 transition-all hover:border-brand/30 hover:shadow-sm">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-light font-medium text-brand">
                      <Icon size={18} />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wider text-ink-soft">{label}</p>
                      {href ? (
                        <a href={href} className="text-sm font-medium text-ink transition-colors hover:text-brand">{val}</a>
                      ) : (
                        <p className="text-sm font-medium text-ink">{val}</p>
                      )}
                    </div>
                  </div>
                ))}

                {/* Live Support Link Card */}
                <Link
                  href="/dashboard/support"
                  className="group flex items-center justify-between gap-4 rounded-2xl border-2 border-brand/20 bg-gradient-to-r from-brand-light to-white p-5 transition-all hover:border-brand hover:shadow-md"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand font-medium text-white shadow-xs">
                      <Headphones size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-brand-dark">Live Support</p>
                        <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      <p className="text-sm font-medium text-ink">Chat with Support Desk</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-brand group-hover:translate-x-1 transition-transform">
                    <span>Open Chat</span>
                    <ArrowRight size={14} />
                  </div>
                </Link>
              </div>
            </motion.div>

            {/* Right — form */}
            <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true }} className="rounded-3xl border border-hairline bg-white p-8 shadow-sm">
              <h3 className="mb-2 text-xl font-medium tracking-wide text-ink">Send Us a Message</h3>
              <p className="mb-6 text-xs font-normal text-ink-soft">Fill in the details below — we will get back to you within 2 hours.</p>

              {sent ? (
                <div className="rounded-2xl border border-[#C6E6C9] bg-brand-light p-6 text-center space-y-3">
                  <CheckCircle size={32} className="mx-auto text-brand" />
                  <div>
                    <p className="text-base font-medium text-ink">Thank you!</p>
                    <p className="mt-1 text-xs font-normal text-ink-soft">Your message has been received. Our team will respond shortly.</p>
                  </div>
                  <div className="pt-2">
                    <Link
                      href="/dashboard/support"
                      className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-brand-dark transition-all"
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
                      className="w-full rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-sm transition-all focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600 min-h-11"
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
                        placeholder="rahul@example.com"
                        className="w-full rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-sm transition-all focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600 min-h-11"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Phone Number</label>
                      <input
                        type="tel"
                        value={form.phone}
                        onChange={e => set('phone', e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-sm transition-all focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600 min-h-11"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">Message *</label>
                    <textarea
                      required
                      rows={4}
                      value={form.message}
                      onChange={e => set('message', e.target.value)}
                      placeholder="Tell us your shipment weight, destination, or query…"
                      className="w-full rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder-slate-400 shadow-sm transition-all focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  {submitError && (
                    <p className="text-xs text-red-500">{submitError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary w-full shadow-xs disabled:opacity-60"
                  >
                    {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {submitting ? 'Sending…' : 'Send Message'}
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
