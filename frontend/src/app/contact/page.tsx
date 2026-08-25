'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [sent, setSent] = useState(false);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSent(true);
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="bg-[#125A33] text-white py-16 px-4 text-center">
        <h1 className="text-4xl font-black mb-3">Contact Us</h1>
        <p className="text-green-200 text-base max-w-xl mx-auto">We're here to help. Reach out to us for any shipping queries, quotes, or support.</p>
      </section>

      <div className="max-w-5xl mx-auto px-4 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">

          {/* Contact Info */}
          <div>
            <h2 className="text-2xl font-black text-gray-900 mb-6">Get in Touch</h2>
            <div className="space-y-5">
              {[
                { icon: '📧', label: 'Email', val: 'uniexam@gmail.com', href: 'mailto:uniexam@gmail.com' },
                { icon: '📞', label: 'Phone / WhatsApp', val: '+91 96008 79666', href: 'tel:+919600879666' },
                { icon: '🕐', label: 'Working Hours', val: 'Mon – Sat: 9AM – 7PM IST' },
                { icon: '📍', label: 'Head Office', val: 'Chennai, Tamil Nadu, India' },
              ].map(c => (
                <div key={c.label} className="flex items-start gap-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
                  <span className="text-2xl">{c.icon}</span>
                  <div>
                    <div className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-0.5">{c.label}</div>
                    {c.href
                      ? <a href={c.href} className="text-[#125A33] font-semibold hover:underline">{c.val}</a>
                      : <div className="text-gray-800 font-semibold">{c.val}</div>
                    }
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 p-5 bg-green-50 border border-green-200 rounded-xl">
              <div className="font-bold text-gray-900 mb-2 flex items-center gap-2">
                <span>💬</span> WhatsApp for Instant Support
              </div>
              <p className="text-sm text-gray-600 mb-3">Message us on WhatsApp for the fastest response — typical reply time under 5 minutes during business hours.</p>
              <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#25D366] text-white px-5 py-2.5 rounded-lg font-bold text-sm hover:bg-[#20b558] transition-colors">
                <svg width="18" height="18" viewBox="0 0 32 32" fill="white"><path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6z"/></svg>
                Chat on WhatsApp
              </a>
            </div>
          </div>

          {/* Contact Form */}
          <div>
            <h2 className="text-2xl font-black text-gray-900 mb-6">Send a Message</h2>
            {sent ? (
              <div className="bg-green-50 border border-green-200 rounded-xl p-8 text-center">
                <div className="text-5xl mb-4">✅</div>
                <h3 className="font-bold text-gray-900 text-lg mb-2">Message Sent!</h3>
                <p className="text-gray-600 text-sm">Thank you for reaching out. Our team will get back to you within 24 hours.</p>
                <button onClick={() => setSent(false)} className="mt-4 text-[#125A33] font-semibold text-sm hover:underline">Send another message</button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">Name *</label>
                    <input required value={form.name} onChange={e => set('name', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Your name" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">Phone</label>
                    <input value={form.phone} onChange={e => set('phone', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="+91 98765 43210" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">Email *</label>
                  <input required type="email" value={form.email} onChange={e => set('email', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="you@example.com" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">Subject *</label>
                  <select required value={form.subject} onChange={e => set('subject', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]">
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
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">Message *</label>
                  <textarea required value={form.message} onChange={e => set('message', e.target.value)} rows={5} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33] resize-none" placeholder="Tell us how we can help you..." />
                </div>
                <button type="submit" className="w-full bg-[#125A33] hover:bg-[#0F4728] text-white py-3.5 rounded-xl font-bold text-sm transition-colors shadow-sm">
                  Send Message →
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-10 px-6 mt-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8">
          <div><div className="text-xl font-black text-white mb-2">UniEx Courier</div><p className="text-sm text-gray-400">uniex international courier and Freight Services Pvt Ltd</p></div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">SERVICES</h4><ul className="space-y-2 text-sm"><li>Shipment Courier</li><li>University Express</li></ul></div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">COMPANY</h4><ul className="space-y-2 text-sm"><li><Link href="/" className="hover:text-white">Home</Link></li><li><Link href="/about" className="hover:text-white">About Us</Link></li></ul></div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">CONTACT</h4><ul className="space-y-2 text-sm"><li>uniexam@gmail.com</li><li>+91 96008 79666</li></ul></div>
        </div>
      </footer>
    </div>
  );
}
