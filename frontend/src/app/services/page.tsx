import Link from 'next/link';

const services = [
  {
    emoji: '✈️',
    title: 'International Shipment Courier',
    desc: 'Ship documents, parcels, and commercial goods to 220+ countries via DHL, FedEx, UPS, and Aramex. Real-time tracking, transparent pricing, and free doorstep pickup across India.',
    features: ['DHL, FedEx, UPS & Aramex', 'Instant online rates', 'Free doorstep pickup', 'AWB tracking receipt', 'Customs documentation support', '18% GST inclusive pricing'],
    cta: 'Get Shipping Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    emoji: '🎓',
    title: 'University Express',
    desc: 'Specially designed for students applying to universities abroad. Send transcripts, SOP, and academic documents safely with our priority university document service at up to 50% off standard rates.',
    features: ['Up to 50% discounted rates', 'Priority document handling', 'University-accepted envelope', 'Tracking updates via WhatsApp', 'Guaranteed delivery timelines', 'DHL & FedEx priority lanes'],
    cta: 'Check Student Rates',
    ctaHref: '/#rate-calculator',
  },
  {
    emoji: '🛒',
    title: 'E-Commerce Exports',
    desc: 'Scale your international e-commerce business with bulk shipment rates, commercial invoice support, and automated customs paperwork. Ideal for Shopify, Amazon, and Etsy sellers.',
    features: ['Bulk shipment discounts', 'Commercial invoice generation', 'HS code guidance', 'Automated customs forms', 'Return shipment support', 'Monthly billing option'],
    cta: 'Contact for Pricing',
    ctaHref: '/contact',
  },
  {
    emoji: '📦',
    title: 'Heavy Cargo & LCL',
    desc: 'For shipments above 50kg, our heavy cargo service offers LCL (Less-than-Container-Load) sea freight options alongside air freight — with competitive rates and full cargo insurance.',
    features: ['Air & sea freight options', 'LCL consolidation', 'Full cargo insurance', 'Port-to-door delivery', 'Customs brokerage', 'Freight forwarder network'],
    cta: 'Request a Quote',
    ctaHref: '/contact',
  },
];

export default function ServicesPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="bg-[#125A33] text-white py-16 px-4 text-center">
        <h1 className="text-4xl font-black mb-3">Our Services</h1>
        <p className="text-green-200 text-base max-w-xl mx-auto">From individual documents to bulk cargo — complete international shipping solutions from India.</p>
      </section>

      {/* Services */}
      <section className="py-16 px-4">
        <div className="max-w-5xl mx-auto space-y-10">
          {services.map((s, i) => (
            <div key={s.title} className={`grid grid-cols-1 md:grid-cols-2 gap-8 items-start ${i % 2 === 1 ? 'md:[&>div:first-child]:order-2' : ''}`}>
              <div>
                <div className="text-5xl mb-4">{s.emoji}</div>
                <h2 className="text-2xl font-black text-gray-900 mb-3">{s.title}</h2>
                <p className="text-gray-500 leading-relaxed mb-6">{s.desc}</p>
                <Link href={s.ctaHref} className="inline-block bg-[#125A33] hover:bg-[#0F4728] text-white px-6 py-3 rounded-xl font-bold text-sm transition-colors shadow-sm">
                  {s.cta} →
                </Link>
              </div>
              <div className="bg-gray-50 rounded-2xl p-6 border border-gray-100">
                <h3 className="font-bold text-gray-700 text-sm uppercase tracking-widest mb-4">What's Included</h3>
                <ul className="space-y-2.5">
                  {s.features.map(f => (
                    <li key={f} className="flex items-center gap-3 text-sm text-gray-700">
                      <div className="w-5 h-5 bg-green-100 rounded-full flex items-center justify-center shrink-0">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                      </div>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Process */}
      <section className="py-16 bg-gray-50 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl font-black text-gray-900 mb-10">How It Works</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { step: '1', icon: '🔍', title: 'Get Rates', desc: 'Enter destination & weight for instant online rates from 4 couriers' },
              { step: '2', icon: '📋', title: 'Book Online', desc: 'Fill sender & receiver details, choose pickup time slot' },
              { step: '3', icon: '🚪', title: 'Doorstep Pickup', desc: 'Our executive arrives at your address at chosen time, zero charges' },
              { step: '4', icon: '📍', title: 'Track Live', desc: 'Track your shipment at every milestone via SMS & WhatsApp' },
            ].map(p => (
              <div key={p.step} className="text-center">
                <div className="w-12 h-12 bg-[#125A33] text-white rounded-full flex items-center justify-center text-xl font-black mx-auto mb-3">{p.step}</div>
                <div className="text-2xl mb-2">{p.icon}</div>
                <div className="font-bold text-gray-900 mb-1">{p.title}</div>
                <div className="text-xs text-gray-500 leading-relaxed">{p.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-14 bg-[#125A33] text-white text-center px-4">
        <h2 className="text-3xl font-black mb-4">Start shipping today</h2>
        <p className="text-green-200 mb-8">Free doorstep pickup. No hidden charges. 220+ countries.</p>
        <Link href="/#rate-calculator" className="inline-block bg-white text-[#125A33] font-bold px-8 py-4 rounded-xl hover:bg-green-50 transition-colors shadow-lg">
          Get Instant Rates →
        </Link>
      </section>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-10 px-6">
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
