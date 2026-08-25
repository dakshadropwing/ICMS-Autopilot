'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Mail, Phone, Clock, MapPin, MessageCircle, CheckCircle, Send, ChevronDown } from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { staggerContainer, staggerItem, slideLeft, slideRight, fastStagger, fadeUp, VIEW_ONCE } from '@/lib/motion';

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
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSent(true);
  };

  return (
    <div className="min-h-screen bg-white">
      <WhatsAppButton />

      {/* ── HERO — split layout ───────────────────────────────────── */}
      <section className="bg-white border-b border-[#E5E8E5] overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">

            {/* Left */}
            <motion.div variants={staggerContainer} initial="hidden" animate="show">
              <motion.p variants={staggerItem} className="text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-3">
                Customer Support
              </motion.p>
              <motion.h1 variants={staggerItem} className="text-4xl sm:text-5xl font-extrabold text-[#171A17] leading-tight mb-5">
                Let&apos;s get your<br />shipment moving.
              </motion.h1>
              <motion.p variants={staggerItem} className="text-[#6B716B] text-lg leading-relaxed mb-8">
                Our team is ready to help with quotes, bookings, tracking queries, and everything in between. We respond in minutes on WhatsApp.
              </motion.p>
              <motion.div variants={staggerItem} className="flex flex-wrap gap-3">
                <a
                  href="https://wa.me/919600879666"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#20b558] text-white font-semibold px-6 py-3 rounded-xl text-sm transition-all hover:-translate-y-0.5 shadow-sm"
                >
                  <MessageCircle size={16} />
                  Chat on WhatsApp
                </a>
                <a
                  href="tel:+919600879666"
                  className="inline-flex items-center gap-2 border border-[#E5E8E5] hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] font-semibold px-6 py-3 rounded-xl text-sm transition-all"
                >
                  <Phone size={16} />
                  Call Us
                </a>
              </motion.div>
            </motion.div>

            {/* Right — image */}
            <motion.div variants={slideRight} initial="hidden" animate="show" className="hidden lg:block">
              <div className="rounded-2xl overflow-hidden shadow-xl">
                <Image
                  src="https://images.unsplash.com/photo-1621905252507-b35492cc74b4?w=700&q=80&auto=format"
                  alt="Customer support team"
                  width={700}
                  height={440}
                  className="w-full h-[380px] object-cover"
                  priority
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── CONTACT INFO + FORM ──────────────────────────────────── */}
      <section className="py-16 px-4 bg-[#F8FAF8] border-b border-[#E5E8E5]">
        <div className="max-w-5xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">

            {/* Left — info */}
            <div>
              <motion.h2
                variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
                className="text-2xl font-bold text-[#171A17] mb-6"
              >
                Contact Information
              </motion.h2>
              <motion.div
                className="space-y-4 mb-8"
                variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
              >
                {CONTACT_INFO.map(({ Icon, label, val, href }) => (
                  <motion.div key={label} variants={staggerItem} className="flex items-start gap-4 p-4 bg-white rounded-2xl border border-[#E5E8E5] shadow-sm">
                    <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0">
                      <Icon size={16} className="text-[#2C6E35]" strokeWidth={2} />
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-0.5">{label}</div>
                      {href
                        ? <a href={href} className="text-[#2C6E35] font-semibold hover:underline text-sm">{val}</a>
                        : <div className="text-[#171A17] font-semibold text-sm">{val}</div>
                      }
                    </div>
                  </motion.div>
                ))}
              </motion.div>

              {/* WhatsApp CTA */}
              <motion.div
                variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
                className="p-5 bg-[#EAF5EB] border border-green-200 rounded-2xl"
              >
                <div className="flex items-center gap-2 font-semibold text-[#171A17] mb-2">
                  <MessageCircle size={16} className="text-[#2C6E35]" />
                  Fastest response via WhatsApp
                </div>
                <p className="text-sm text-[#6B716B] mb-4">Typical reply time under 5 minutes during business hours. Share your booking number for instant help.</p>
                <a
                  href="https://wa.me/919600879666"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[#25D366] text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-[#20b558] transition-colors"
                >
                  <svg width="16" height="16" viewBox="0 0 32 32" fill="white">
                    <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.6c-.35-.18-2.07-1.02-2.39-1.14-.32-.12-.55-.18-.78.18-.23.35-.9 1.14-1.1 1.37-.2.23-.41.26-.76.09-.35-.18-1.48-.55-2.82-1.74-1.04-.93-1.74-2.08-1.95-2.43-.2-.35-.02-.54.15-.71.16-.16.35-.41.53-.62.18-.2.23-.35.35-.59.12-.23.06-.44-.03-.62-.09-.18-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59-.2-.01-.44-.01-.67-.01s-.62.09-.94.44c-.32.35-1.22 1.19-1.22 2.9s1.25 3.36 1.42 3.59c.18.23 2.46 3.76 5.96 5.27.83.36 1.48.57 1.99.73.84.27 1.6.23 2.2.14.67-.1 2.07-.85 2.36-1.67.29-.82.29-1.52.2-1.67-.09-.15-.32-.23-.67-.41z"/>
                  </svg>
                  Chat on WhatsApp
                </a>
              </motion.div>

              {/* Quick links */}
              <motion.div
                variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
                className="mt-5 p-5 bg-white rounded-2xl border border-[#E5E8E5]"
              >
                <h3 className="text-sm font-semibold text-[#171A17] mb-3">Quick Links</h3>
                <div className="space-y-2">
                  {[
                    { label: 'Track a Shipment', href: '/track' },
                    { label: 'Get Instant Rates', href: '/#rate-calculator' },
                    { label: 'Book a Shipment', href: '/book' },
                    { label: 'Frequently Asked Questions', href: '/faq' },
                  ].map(l => (
                    <Link key={l.label} href={l.href} className="flex items-center justify-between text-sm text-[#2C6E35] hover:text-[#1A4A22] font-medium py-1 group">
                      {l.label}
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="opacity-0 group-hover:opacity-100 transition-opacity"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                    </Link>
                  ))}
                </div>
              </motion.div>
            </div>

            {/* Right — form */}
            <motion.div variants={slideRight} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
              <h2 className="text-2xl font-bold text-[#171A17] mb-6">Send a Message</h2>
              {sent ? (
                <div className="bg-[#EAF5EB] border border-green-200 rounded-2xl p-8 text-center">
                  <div className="w-16 h-16 bg-[#2C6E35] rounded-full flex items-center justify-center mx-auto mb-4">
                    <CheckCircle size={32} className="text-white" />
                  </div>
                  <h3 className="font-bold text-[#171A17] text-lg mb-2">Message Sent!</h3>
                  <p className="text-[#6B716B] text-sm mb-4">Thank you for reaching out. Our team will get back to you within 24 hours.</p>
                  <button onClick={() => setSent(false)} className="text-[#2C6E35] font-semibold text-sm hover:underline">
                    Send another message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Name *</label>
                      <input
                        required value={form.name} onChange={e => set('name', e.target.value)}
                        className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                        placeholder="Your name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Phone</label>
                      <input
                        value={form.phone} onChange={e => set('phone', e.target.value)}
                        className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Email *</label>
                    <input
                      required type="email" value={form.email} onChange={e => set('email', e.target.value)}
                      className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                      placeholder="you@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Subject *</label>
                    <select
                      required value={form.subject} onChange={e => set('subject', e.target.value)}
                      className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent transition-all"
                    >
                      <option value="">Select a subject</option>
                      <option>Shipment Enquiry</option>
                      <option>Rate Quote</option>
                      <option>Tracking Issue</option>
                      <option>Pickup Scheduling</option>
                      <option>Customs & Documentation</option>
                      <option>Complaint / Feedback</option>
                      <option>Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#6B716B] uppercase tracking-wide mb-1.5">Message *</label>
                    <textarea
                      required value={form.message} onChange={e => set('message', e.target.value)}
                      rows={5}
                      className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent resize-none transition-all"
                      placeholder="Tell us how we can help you..."
                    />
                  </div>
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-3.5 rounded-xl font-semibold text-sm transition-colors shadow-sm flex items-center justify-center gap-2"
                  >
                    <Send size={15} />
                    Send Message
                  </motion.button>
                  <p className="text-[10px] text-[#9CA39C] text-center">By submitting, you agree to our privacy policy. We never share your data.</p>
                </form>
              )}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── WHY CONTACT UNIEX ────────────────────────────────────── */}
      <section className="py-16 px-4">
        <div className="max-w-5xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="text-center mb-10">
            <h2 className="text-2xl font-bold text-[#171A17] mb-2">Why reach out to us?</h2>
            <p className="text-[#6B716B] text-sm">Real people. Real answers. Fast.</p>
          </motion.div>
          <motion.div
            className="grid grid-cols-1 sm:grid-cols-3 gap-6"
            variants={fastStagger} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
          >
            {[
              { Icon: MessageCircle, title: 'Instant WhatsApp', desc: 'Get answers in under 5 minutes on WhatsApp during business hours — no waiting on hold.' },
              { Icon: Phone, title: 'Direct Phone Line', desc: 'Speak to our logistics team directly. Available Mon–Sat, 9AM–7PM IST.' },
              { Icon: Mail, title: 'Dedicated Email', desc: 'Detailed queries, complaints, or custom requests — email us and we\'ll respond within 24 hours.' },
            ].map(({ Icon, title, desc }) => (
              <motion.div
                key={title}
                variants={staggerItem}
                whileHover={{ y: -3, boxShadow: '0 8px 24px rgba(44,110,53,0.08)' }}
                className="bg-[#F8FAF8] rounded-2xl p-6 border border-[#E5E8E5] transition-shadow"
              >
                <div className="w-10 h-10 bg-[#EAF5EB] rounded-xl flex items-center justify-center mb-4">
                  <Icon size={18} className="text-[#2C6E35]" strokeWidth={2} />
                </div>
                <h3 className="font-semibold text-[#171A17] mb-2">{title}</h3>
                <p className="text-sm text-[#6B716B] leading-relaxed">{desc}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── MINI FAQ ─────────────────────────────────────────────── */}
      <section className="py-16 px-4 bg-[#F8FAF8] border-t border-[#E5E8E5]">
        <div className="max-w-3xl mx-auto">
          <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE} className="mb-8">
            <h2 className="text-2xl font-bold text-[#171A17] mb-2">Common Questions</h2>
            <p className="text-[#6B716B] text-sm">Quick answers before you write to us.</p>
          </motion.div>
          <div className="space-y-3">
            {FAQS.map((faq, i) => (
              <motion.div
                key={i}
                variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}
                className="bg-white rounded-2xl border border-[#E5E8E5] overflow-hidden"
              >
                <button
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full flex items-center justify-between px-5 py-4 text-left"
                >
                  <span className="font-semibold text-[#171A17] text-sm">{faq.q}</span>
                  <motion.div animate={{ rotate: openFaq === i ? 180 : 0 }} transition={{ duration: 0.25 }}>
                    <ChevronDown size={16} className="text-[#6B716B] shrink-0" />
                  </motion.div>
                </button>
                {openFaq === i && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="px-5 pb-5 text-sm text-[#6B716B] leading-relaxed border-t border-[#F0F2F0] pt-4"
                  >
                    {faq.a}
                  </motion.div>
                )}
              </motion.div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link href="/faq" className="inline-flex items-center gap-2 text-sm font-semibold text-[#2C6E35] hover:text-[#1A4A22] transition-colors">
              View all FAQs
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <section className="py-14 bg-[#1A4A22] text-white text-center px-4">
        <motion.div variants={fadeUp} initial="hidden" whileInView="show" viewport={VIEW_ONCE}>
          <h2 className="text-2xl font-bold mb-3">Ready to start shipping?</h2>
          <p className="text-green-200 text-sm mb-7 max-w-md mx-auto">Get an instant quote in 30 seconds. Free doorstep pickup. 220+ countries.</p>
          <Link
            href="/#rate-calculator"
            className="inline-flex items-center gap-2 bg-white text-[#2C6E35] font-bold px-8 py-3.5 rounded-xl hover:bg-green-50 transition-colors shadow-md"
          >
            Get Instant Quote
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </Link>
        </motion.div>
      </section>

      <Footer />
    </div>
  );
}
