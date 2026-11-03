'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  FileText, ShieldAlert, Scale, AlertTriangle,
  Plane, Package, Search, ChevronRight, HelpCircle, Phone,
  Mail, Clock, ArrowLeft, Printer, Share2,
  FileCheck, Globe, DollarSign, XCircle, Info, Lock
} from 'lucide-react';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

interface Section {
  id: string;
  title: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string; size?: number | string }>;
  content: React.ReactNode;
}

export default function TermsAndConditionsPage() {
  const { config, isShippySoft } = useTenantConfig();
  const companyName =
    config?.branding?.white_label_portal_name ||
    config?.company_name ||
    (isShippySoft ? 'Shippy Soft Logistics' : 'UniEx Courier & Freight Services');
  const contactEmail = config?.email || (isShippySoft ? 'support@shippysoft.com' : 'uniexam@gmail.com');
  const contactPhone = config?.phone || '+91 96008 79666';

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSection, setActiveSection] = useState('agreement');
  const [copiedLink, setCopiedLink] = useState(false);

  const sections: Section[] = useMemo(() => [
    {
      id: 'agreement',
      title: '1. Agreement to Terms & Scope of Service',
      badge: 'Core Contract',
      icon: FileCheck,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            Welcome to <strong>{companyName}</strong>. By accessing our platform, booking a shipment, scheduling a doorstep pickup, or creating an account, you (the &quot;Sender&quot;, &quot;Shipper&quot;, or &quot;Customer&quot;) irrevocably agree to be bound by these Terms and Conditions (&quot;Terms&quot;), together with our Privacy Policy and standard Air Waybill (AWB) contract.
          </p>
          <p>
            These Terms govern all domestic and international courier, express air freight, student university document dispatch, e-commerce fulfillment, and logistics services provided by {companyName} directly or through our authorized network partners (including DHL Express, FedEx, UPS, and Aramex).
          </p>
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-start gap-3">
            <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong>Contractual Binding:</strong> If you are booking on behalf of an enterprise, company, or third party, you represent and warrant that you possess full legal authority to bind that entity to these Terms.
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'kyc-documentation',
      title: '2. KYC Verification & Customs Documentation',
      badge: 'Legal Requirement',
      icon: Scale,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            Under the guidelines of the <strong>Directorate General of Foreign Trade (DGFT)</strong>, <strong>Central Board of Indirect Taxes and Customs (CBIC)</strong>, and Courier Imports &amp; Exports (Electronic Declaration and Processing) Regulations, valid Know Your Customer (KYC) documentation is mandatory for all outbound international consignments from India.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Individual Senders:</strong> Valid Government-issued Photo ID and Address Proof (Aadhaar Card with masked UID, Passport copy, Voter ID, or Driving License) matching the sender name and origin address.</li>
            <li><strong>Corporate / Commercial Senders:</strong> GST Certificate, Import Export Code (IEC), PAN Card of entity, and authorized signatory authorization letter.</li>
            <li><strong>Commercial Invoice / Packing List:</strong> An accurate itemized declaration listing every item, material composition, quantity, unit price, and total declared value in Indian Rupees (INR) and foreign currency.</li>
          </ul>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Undervaluation &amp; Misdeclaration:</strong> Senders are strictly liable for the veracity of item declarations. False declarations or intentional undervaluation to evade foreign duties is a penal offense under the Indian Customs Act, 1962.
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'prohibited-items',
      title: '3. Prohibited & Restricted Commodities',
      badge: 'Zero Tolerance',
      icon: ShieldAlert,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            You agree not to tender any package containing items prohibited under <strong>IATA Dangerous Goods Regulations (DGR)</strong>, <strong>ICAO guidelines</strong>, or Indian Export laws. Prohibited commodities include, but are not limited to:
          </p>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-red-900 mb-1 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600" /> Dangerous &amp; Hazardous Goods
              </h4>
              <p className="text-red-800 text-xs leading-relaxed">
                Explosives, firearms, ammunition, fireworks, flammable liquids/gases, loose lithium batteries, corrosives, radioactive materials, aerosols, and toxic substances.
              </p>
            </div>
            <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-red-900 mb-1 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600" /> Currency &amp; Valuables
              </h4>
              <p className="text-red-800 text-xs leading-relaxed">
                Cash, currency notes, coins, travelers cheques, bearer bonds, bullion, loose diamonds, precious stones, and unhallmarked precious metals.
              </p>
            </div>
            <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-red-900 mb-1 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600" /> Narcotics &amp; Illegal Substances
              </h4>
              <p className="text-red-800 text-xs leading-relaxed">
                Psychotropic substances, e-cigarettes, vapes, hookahs, tobacco products to restricted destinations, and prohibited pharmaceuticals.
              </p>
            </div>
            <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-red-900 mb-1 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600" /> Perishables &amp; Contraband
              </h4>
              <p className="text-red-800 text-xs leading-relaxed">
                Raw meat, fresh fruits, non-permitted liquids, counterfeit goods, pirated intellectual property, wildlife trophies, and human remains.
              </p>
            </div>
          </div>
          <p className="text-xs text-gray-500 italic">
            * Allowed items such as homemade sweets, packaged snacks, and approved non-commercial medications require prior screening and specialized packaging.
          </p>
        </div>
      ),
    },
    {
      id: 'weight-and-volumetric',
      title: '4. Chargeable Weight, Dimensions & Hub Audits',
      badge: 'Volumetric Pricing',
      icon: Package,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            All international courier rates are calculated on <strong>Chargeable Weight</strong>, which is defined by international aviation standards as the greater of the <em>Gross Dead Weight</em> (actual scale weight in kg) and the <em>Volumetric (Dimensional) Weight</em>.
          </p>
          <div className="bg-slate-900 text-white rounded-xl p-4 font-mono text-sm">
            <div className="text-emerald-400 font-semibold mb-1">Standard IATA Volumetric Formula:</div>
            <div>Volumetric Weight (kg) = [ Length (cm) × Width (cm) × Height (cm) ] ÷ 5000</div>
          </div>
          <p>
            <strong>Physical Hub Re-measurement:</strong> All parcels undergo automated electronic weighbridge and laser dimension scanning upon arrival at our export processing hubs. If the re-measured chargeable weight exceeds the weight declared during online booking, the customer will be issued a supplemental invoice for the weight differential.
          </p>
          <p className="text-sm text-gray-600">
            Shipments will be placed on hold until the verified weight differential is settled by the sender.
          </p>
        </div>
      ),
    },
    {
      id: 'customs-duties',
      title: '5. Customs Clearance, Destination Taxes & Duties',
      badge: 'Import Rules',
      icon: Globe,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            {companyName} and our carrier networks submit export documents on your behalf. However, customs clearance in the destination country is governed entirely by that nation&apos;s sovereign customs authorities.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Delivery Duty Unpaid (DDU / DAP):</strong> Standard shipments are booked on DDU terms. All import customs duties, local Value-Added Tax (VAT / GST), excise duties, import handling, and customs inspection fees levied by destination governments must be paid by the consignee (receiver) upon arrival.</li>
            <li><strong>Delivery Duty Paid (DDP):</strong> Available upon special request where duties and taxes are billed back to the sender along with an administrative processing fee.</li>
            <li><strong>Customs Delays &amp; Inspections:</strong> Delays resulting from random customs physical checks, quarantine inspections, or regulatory holds are outside the control of {companyName} and do not qualify for transit-time guarantees.</li>
            <li><strong>Consignee Refusal / Abandonment:</strong> If the receiver refuses to pay destination customs duties or rejects the delivery, the sender remains fully responsible for all accrued return freight charges, customs storage fees, or abandonment costs.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'pricing-billing',
      title: '6. Tariffs, Payments & Invoicing',
      badge: 'Transparent Billing',
      icon: DollarSign,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            Shipping estimates generated via our rate calculator include base freight charges, current airline fuel surcharges, and applicable GST (18%). Rates are subject to periodic fuel surcharge indexation governed by jet fuel spot prices.
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Payment Modes:</strong> We accept online UPI, debit/credit cards, net banking, corporate invoicing, and authorized gateway payments. Full payment is required before export handover.</li>
            <li><strong>Remote Area Surcharges (RAS):</strong> If the destination pincode/postal code falls into a carrier-designated Out-of-Delivery Area or Remote Zone, standard remote area surcharges will be billed.</li>
            <li><strong>Tax Invoices:</strong> GST-compliant tax invoices with GSTIN details are automatically generated for all bookings and sent electronically to your registered email.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'pickup-and-transit',
      title: '7. Doorstep Pickup, Tracking & Carrier Handover',
      badge: 'Operations',
      icon: Plane,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            We provide complimentary doorstep pickup across designated serviceable zones across India. Senders must ensure the consignment is securely packed and ready with all requisite invoices and KYC copies at the scheduled pickup slot.
          </p>
          <p>
            <strong>Carrier Network &amp; AWB:</strong> Consignments are processed and tendered to premier linehaul air express networks (including DHL, FedEx, UPS, or Aramex). Senders receive a universal Air Waybill (AWB) tracking number enabling real-time milestone tracking on our portal from pickup to final doorstep delivery.
          </p>
          <p className="text-sm text-gray-600">
            Transit times quoted on our portal are working-day estimates (excluding weekends, origin/destination public holidays, customs clearance holds, and severe weather delays).
          </p>
        </div>
      ),
    },
    {
      id: 'cancellation-and-refunds',
      title: '8. Cancellation, Modifications & Refund Policy',
      badge: 'Refund Terms',
      icon: Clock,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            We understand plans can change. Our cancellation and refund guidelines are structured as follows:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Pre-Pickup Cancellation:</strong> 100% refund of the paid booking amount if the cancellation request is submitted before the field pickup executive is dispatched.</li>
            <li><strong>Post-Pickup / Pre-Export Cancellation:</strong> If requested while the package is at our regional processing hub prior to airline customs clearance, a refund will be processed minus local reverse pickup and administrative fees (minimum ₹350 or actual pickup cost).</li>
            <li><strong>Post-Export Clearance:</strong> Once a consignment has been cleared through Indian customs and handed over to the international air carrier, shipments cannot be cancelled or recalled mid-flight.</li>
            <li><strong>Refund Timeline:</strong> Approved refunds are credited to the original source payment method within 5 to 7 business days.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'liability-and-insurance',
      title: '9. Liability Limitations & Transit Insurance',
      badge: 'Montreal Convention',
      icon: Scale,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            Unless the sender has purchased supplemental transit insurance coverage, the liability of {companyName} for any proven physical loss, destruction, or damage during carriage is strictly limited by the <strong>Warsaw Convention of 1929</strong> or <strong>Montreal Convention of 1999</strong> to a maximum of <strong>22 Special Drawing Rights (SDR) per kilogram</strong> (or carrier standard liability of USD $100 per consignment, whichever is lower).
          </p>
          <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-sm text-amber-950 space-y-2">
            <h4 className="font-semibold flex items-center gap-2 text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-700" /> High-Value Consignments &amp; Optional Insurance
            </h4>
            <p>
              We strongly advise senders shipping valuable commercial inventory, electronic devices, or high-value personal effects to declare full invoice value and opt for comprehensive Transit Risk Coverage during booking.
            </p>
          </div>
          <p className="text-sm text-gray-700">
            <strong>Exclusions of Liability:</strong> Under no circumstances shall {companyName} be liable for indirect, incidental, special, or consequential damages (including loss of business profits, loss of university admission opportunity, or market loss) regardless of whether we were notified of such possibilities.
          </p>
        </div>
      ),
    },
    {
      id: 'claims-procedure',
      title: '10. Claims & Damage Notice Procedure',
      badge: 'Deadlines',
      icon: AlertTriangle,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            To lodge a valid claim for damage, pilferage, or loss, the sender or consignee must adhere to the following mandatory reporting timelines:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Visible Exterior Damage / Shortage:</strong> Must be endorsed on the delivery proof (POD) document at the time of delivery, and written notice with high-resolution photographic evidence must be sent to <a href={`mailto:${contactEmail}`} className="text-brand font-medium hover:underline">{contactEmail}</a> within <strong>48 hours of delivery</strong>.</li>
            <li><strong>Concealed Damage:</strong> Must be reported within <strong>7 calendar days</strong> of delivery with outer and inner packaging retained for carrier survey.</li>
            <li><strong>Total Non-Delivery / Loss:</strong> Must be reported in writing within <strong>21 calendar days</strong> from the anticipated delivery date.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'governing-law',
      title: '11. Governing Law & Dispute Resolution',
      badge: 'Jurisdiction',
      icon: Lock,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            These Terms, all courier contracts, and any disputes or claims arising out of or related to our services shall be governed exclusively by the laws of the Republic of India.
          </p>
          <p>
            In the event of any dispute or controversy that cannot be amicably settled through mutual executive discussions within thirty (30) days, the matter shall be submitted to the exclusive jurisdiction of the competent civil courts in <strong>Chennai, Tamil Nadu, India</strong>.
          </p>
        </div>
      ),
    },
  ], [companyName, contactEmail]);

  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return sections;
    const query = searchQuery.toLowerCase();
    return sections.filter((s) =>
      s.title.toLowerCase().includes(query)
    );
  }, [sections, searchQuery]);

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans flex flex-col justify-between">
      <div>
        {/* Hero Header */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0A220F] via-[#103A1A] to-[#1C5E2B] text-white py-16 lg:py-20 px-4 sm:px-6 lg:px-8 border-b border-emerald-900/40">
          <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
          
          <div className="max-w-6xl mx-auto relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <Link
                href="/"
                className="inline-flex items-center gap-2 text-emerald-200/80 hover:text-white text-sm bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-full transition-all hover:bg-white/20"
              >
                <ArrowLeft size={14} /> Back to Home
              </Link>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-100/90 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg backdrop-blur-md transition-all cursor-pointer"
                  title="Share link"
                >
                  <Share2 size={13} /> {copiedLink ? 'Link Copied!' : 'Share'}
                </button>
                <button
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-100/90 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg backdrop-blur-md transition-all cursor-pointer"
                  title="Print Terms"
                >
                  <Printer size={13} /> Print
                </button>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium mb-4">
              <Scale size={13} /> Legal &amp; Regulatory Compliance
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4">
              Terms &amp; Conditions of Carriage
            </h1>
            <p className="max-w-2xl text-emerald-100/80 text-base sm:text-lg leading-relaxed">
              Standard trading conditions, international air carriage guidelines, KYC requirements, and customer responsibilities for {companyName}.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs text-emerald-200/70 border-t border-emerald-800/60 pt-4">
              <div><strong>Effective Date:</strong> January 1, 2026</div>
              <div><strong>Version:</strong> 2.4 (Updated CSB-V Norms)</div>
              <div><strong>Jurisdiction:</strong> Chennai, India</div>
            </div>
          </div>
        </section>

        {/* Main Content Area */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Sidebar Navigation */}
            <aside className="lg:col-span-4 space-y-6">
              {/* Search Within Terms */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search clause (e.g. customs, weight, claim)..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand focus:bg-white transition-all"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Table of Contents Sticky Box */}
              <div className="hidden lg:block sticky top-24 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-2">
                  Table of Contents
                </h3>
                <nav className="space-y-1 max-h-[60vh] overflow-y-auto pr-1">
                  {sections.map((section) => {
                    const Icon = section.icon;
                    const isActive = activeSection === section.id;
                    return (
                      <a
                        key={section.id}
                        href={`#${section.id}`}
                        onClick={() => setActiveSection(section.id)}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-800 font-semibold border-l-4 border-brand'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-brand' : 'text-slate-400'}`} />
                        <span className="truncate">{section.title}</span>
                      </a>
                    );
                  })}
                </nav>

                {/* Quick Help Card */}
                <div className="pt-4 border-t border-slate-100">
                  <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/60 rounded-xl p-3.5 text-xs">
                    <p className="font-semibold text-emerald-950 mb-1">Have Legal Questions?</p>
                    <p className="text-emerald-800/80 mb-3 leading-relaxed">
                      Our compliance desk is available to clarify international customs or high-value freight terms.
                    </p>
                    <a
                      href={`mailto:${contactEmail}`}
                      className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline"
                    >
                      <Mail size={12} /> Contact Compliance Desk
                    </a>
                  </div>
                </div>
              </div>
            </aside>

            {/* Document Content */}
            <main className="lg:col-span-8 space-y-6">
              {filteredSections.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 text-slate-500">
                  <HelpCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <h3 className="font-medium text-slate-800">No matching sections found</h3>
                  <p className="text-xs text-slate-500 mt-1">Try searching with a different term or clear the filter.</p>
                </div>
              ) : (
                filteredSections.map((sec) => {
                  const Icon = sec.icon;
                  return (
                    <section
                      key={sec.id}
                      id={sec.id}
                      className="scroll-mt-24 bg-white rounded-2xl p-6 sm:p-8 border border-slate-200/80 shadow-sm transition-all hover:border-slate-300"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-brand">
                            <Icon size={18} />
                          </div>
                          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                            {sec.title}
                          </h2>
                        </div>
                        {sec.badge && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            {sec.badge}
                          </span>
                        )}
                      </div>
                      <div>{sec.content}</div>
                    </section>
                  );
                })
              )}

              {/* Bottom Support Banner */}
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-6 sm:p-8 border border-slate-700 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">
                    Need clarification on shipping rules or customs?
                  </h3>
                  <p className="text-slate-300 text-xs sm:text-sm">
                    Speak directly with our logistics compliance desk for instant assistance.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <a
                    href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-2 bg-brand hover:bg-brand-dark text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors"
                  >
                    <Phone size={14} /> Call {contactPhone}
                  </a>
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors backdrop-blur-md"
                  >
                    Contact Desk <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            </main>
          </div>
        </section>
      </div>

      <WhatsAppButton />
      <Footer />
    </div>
  );
}
