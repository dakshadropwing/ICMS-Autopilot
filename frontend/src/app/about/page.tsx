import Link from 'next/link';

export default function AboutPage() {
  const stats = [
    { val: '18+', label: 'Years in Industry' },
    { val: '5,00,000+', label: 'Shipments Delivered' },
    { val: '220+', label: 'Countries & Regions' },
    { val: '4.9/5', label: 'Customer Rating' },
  ];

  const team = [
    { name: 'Operations Team', role: 'International Logistics', emoji: '🚀' },
    { name: 'Customer Success', role: 'Support & Relations', emoji: '🤝' },
    { name: 'Customs Team', role: 'Compliance & Clearance', emoji: '📋' },
    { name: 'Tech Team', role: 'Platform & Tracking', emoji: '💻' },
  ];

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="bg-[#125A33] text-white py-20 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="text-5xl font-black mb-4">About UniEx Courier</h1>
          <p className="text-green-200 text-lg max-w-2xl mx-auto leading-relaxed">
            India's trusted international courier partner since 2006 — connecting businesses and families across 220+ countries with transparent pricing and zero hidden costs.
          </p>
        </div>
      </section>

      {/* Stats */}
      <section className="py-12 bg-white border-b border-gray-100">
        <div className="max-w-5xl mx-auto px-4 grid grid-cols-2 md:grid-cols-4 gap-6">
          {stats.map(s => (
            <div key={s.label} className="text-center">
              <div className="text-4xl font-black text-[#125A33] mb-1">{s.val}</div>
              <div className="text-sm text-gray-500 font-medium">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Story */}
      <section className="py-16 px-4">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl font-black text-gray-900 mb-6">Our Story</h2>
          <div className="prose prose-gray max-w-none space-y-4 text-gray-600 leading-relaxed">
            <p>
              UniEx International Courier & Freight Services Pvt Ltd was founded with a single mission: make international shipping from India as simple, transparent, and affordable as ordering food online.
            </p>
            <p>
              For too long, customers were forced to make phone calls to get quotes, navigate hidden charges, and trust opaque courier systems with no tracking. We built UniEx to fix all of that — instant online rates, real-time tracking, and doorstep pickup at no extra cost.
            </p>
            <p>
              Today, we serve thousands of customers — students sending documents for university admissions, families sending care packages abroad, and businesses managing their international trade. Our courier partners include DHL, FedEx, UPS, and Aramex, giving us best-in-class reliability at transparent rates.
            </p>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-16 bg-gray-50 px-4">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-black text-gray-900 mb-10 text-center">Why Choose UniEx</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { emoji: '⚡', title: 'Instant Pricing', desc: 'Get live rates from DHL, FedEx, UPS & Aramex in under 30 seconds — no calls, no forms.' },
              { emoji: '🚪', title: 'Free Doorstep Pickup', desc: 'Our executive comes to you. Schedule at your convenience with zero pickup charges.' },
              { emoji: '📦', title: 'Real-Time Tracking', desc: 'Track your shipment live at every milestone — from pickup to customs to delivery.' },
              { emoji: '💰', title: 'No Hidden Charges', desc: 'What you see is what you pay. Base rate + fuel surcharge + 18% GST — nothing more.' },
              { emoji: '🎓', title: 'University Express', desc: 'Special discounted rates for students sending documents for university admissions abroad.' },
              { emoji: '🌍', title: '220+ Countries', desc: 'Door-to-door delivery across all major international destinations worldwide.' },
            ].map(v => (
              <div key={v.title} className="bg-white rounded-xl p-6 border border-gray-100 shadow-sm">
                <div className="text-3xl mb-3">{v.emoji}</div>
                <h3 className="font-bold text-gray-900 mb-2">{v.title}</h3>
                <p className="text-sm text-gray-500 leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Team */}
      <section className="py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-black text-gray-900 mb-10 text-center">Our Teams</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {team.map(t => (
              <div key={t.name} className="text-center bg-gray-50 rounded-xl p-6 border border-gray-100">
                <div className="text-4xl mb-3">{t.emoji}</div>
                <div className="font-bold text-gray-900 text-sm">{t.name}</div>
                <div className="text-xs text-gray-500 mt-1">{t.role}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-[#125A33] text-white text-center px-4">
        <h2 className="text-3xl font-black mb-4">Ready to ship internationally?</h2>
        <p className="text-green-200 mb-8">Get an instant quote in 30 seconds.</p>
        <Link href="/#rate-calculator" className="inline-block bg-white text-[#125A33] font-bold px-8 py-4 rounded-xl hover:bg-green-50 transition-colors shadow-lg">
          Get Instant Rates →
        </Link>
      </section>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-10 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8">
          <div>
            <div className="text-xl font-black text-white mb-2">UniEx Courier</div>
            <p className="text-sm text-gray-400">uniex international courier and Freight Services Pvt Ltd</p>
          </div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">SERVICES</h4><ul className="space-y-2 text-sm"><li>Shipment Courier</li><li>University Express</li></ul></div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">COMPANY</h4><ul className="space-y-2 text-sm"><li><Link href="/" className="hover:text-white">Home</Link></li><li><Link href="/about" className="hover:text-white">About Us</Link></li></ul></div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">CONTACT</h4><ul className="space-y-2 text-sm"><li>uniexam@gmail.com</li><li>+91 96008 79666</li></ul></div>
        </div>
      </footer>
    </div>
  );
}
