'use client';

import { useState } from 'react';
import { ChevronDown, Phone, Mail, MessageCircle } from 'lucide-react';
import Link from 'next/link';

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
    a: 'Use the Track Shipment page and enter your booking number (format: ICMS-YYYYMMDD-XXXX). You can also find the tracking link in your booking confirmation email or WhatsApp message. Your dashboard also shows real-time status updates once you log in.',
  },
  {
    category: 'Tracking & Shipment Status',
    q: 'What do the shipment statuses mean?',
    a: 'Booked: your booking is confirmed, awaiting pickup. Confirmed/Assigned: pickup executive has been assigned. Picked Up: your package is with us. In Transit: package is on its way to destination. Out for Delivery: with the local delivery team at destination. Delivered: successfully delivered.',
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

  const filtered = FAQS.filter((f) => {
    const matchCat = activeCategory === 'All' || f.category === activeCategory;
    const matchSearch = !searchQ || f.q.toLowerCase().includes(searchQ.toLowerCase()) || f.a.toLowerCase().includes(searchQ.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero */}
      <section className="bg-[#125A33] text-white py-16 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center bg-white/10 rounded-full px-4 py-1.5 mb-6">
            <span className="text-sm font-medium">Help Centre</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold mb-4">Frequently Asked Questions</h1>
          <p className="text-white/70 text-lg mb-8">Everything you need to know about shipping with UniEx</p>
          {/* Search */}
          <div className="max-w-lg mx-auto relative">
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search questions…"
              className="w-full bg-white text-gray-900 rounded-xl px-5 py-3.5 text-sm focus:outline-none shadow-lg placeholder-gray-400"
            />
            {searchQ && (
              <button onClick={() => setSearchQ('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">✕</button>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Category tabs */}
        <div className="flex flex-wrap gap-2 mb-8">
          {['All', ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-4 py-2 rounded-full text-sm font-medium transition-colors border ${
                activeCategory === cat
                  ? 'bg-[#125A33] text-white border-[#125A33]'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-[#125A33]/50 hover:text-[#125A33]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Results count */}
        {searchQ && (
          <p className="text-sm text-gray-500 mb-4">
            {filtered.length} result{filtered.length !== 1 ? 's' : ''} for &ldquo;{searchQ}&rdquo;
          </p>
        )}

        {/* FAQ accordion */}
        {filtered.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <p className="text-lg font-medium">No questions found</p>
            <p className="text-sm mt-1">Try a different search term or browse all categories</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((faq, idx) => {
              const globalIdx = FAQS.indexOf(faq);
              const isOpen = openIdx === globalIdx;
              return (
                <div key={globalIdx} className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                  <button
                    onClick={() => setOpenIdx(isOpen ? null : globalIdx)}
                    className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-gray-50/50 transition-colors"
                  >
                    <span className={`font-medium text-sm pr-4 ${isOpen ? 'text-[#125A33]' : 'text-gray-800'}`}>{faq.q}</span>
                    <ChevronDown
                      size={18}
                      className={`text-gray-400 flex-shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#125A33]' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-gray-600 leading-relaxed border-t border-gray-50">
                      <div className="pt-3">{faq.a}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Still have questions CTA */}
        <div className="mt-12 bg-[#125A33] rounded-2xl p-8 text-white text-center">
          <h2 className="text-xl font-bold mb-2">Still have questions?</h2>
          <p className="text-white/70 text-sm mb-6">Our team is available Mon–Sat, 9am–7pm IST</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <a
              href="https://wa.me/919600879666?text=Hi UniEx, I need help with my shipment"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-semibold px-6 py-3 rounded-xl transition-colors"
            >
              <MessageCircle size={18} />
              <span>WhatsApp Us</span>
            </a>
            <a href="tel:+919600879666"
              className="flex items-center space-x-2 bg-white/10 hover:bg-white/20 text-white font-semibold px-6 py-3 rounded-xl transition-colors">
              <Phone size={18} />
              <span>+91 96008 79666</span>
            </a>
            <a href="mailto:uniexam@gmail.com"
              className="flex items-center space-x-2 bg-white/10 hover:bg-white/20 text-white font-semibold px-6 py-3 rounded-xl transition-colors">
              <Mail size={18} />
              <span>Email Us</span>
            </a>
          </div>
        </div>
      </div>

      {/* Floating WhatsApp */}
      <a
        href="https://wa.me/919600879666"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 w-14 h-14 bg-[#25D366] hover:bg-[#1ebe5d] rounded-full flex items-center justify-center shadow-lg transition-colors z-40"
        aria-label="WhatsApp"
      >
        <svg viewBox="0 0 24 24" className="w-7 h-7 fill-white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </a>
    </div>
  );
}
