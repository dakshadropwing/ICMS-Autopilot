'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Lock, Eye, FileText, Database, Globe,
  Server, UserCheck, AlertCircle, Search, HelpCircle,
  Phone, Mail, ArrowLeft, Printer, Share2, ChevronRight,
  Info, CheckCircle2, Shield, MapPin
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

export default function PrivacyPolicyPage() {
  const { config, isShippySoft } = useTenantConfig();
  const companyName =
    config?.branding?.white_label_portal_name ||
    config?.company_name ||
    (isShippySoft ? 'Shippy Soft Logistics' : 'UniEx Courier & Freight Services');
  const contactEmail = config?.email || (isShippySoft ? 'support@shippysoft.com' : 'uniexam@gmail.com');
  const contactPhone = config?.phone || '+91 96008 79666';

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSection, setActiveSection] = useState('overview');
  const [copiedLink, setCopiedLink] = useState(false);

  const sections: Section[] = useMemo(() => [
    {
      id: 'overview',
      title: '1. Overview & Data Controller Identification',
      badge: 'DPDP & GDPR',
      icon: ShieldCheck,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            At <strong>{companyName}</strong> (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;), protecting the confidentiality and security of your personal data and sensitive documents is one of our highest operational priorities.
          </p>
          <p>
            This Privacy Policy sets out the basis on which we collect, store, process, transfer, and safeguard your personal information when you use our website, book door-to-door courier services, access our tracking portal, or interact with our customer support teams.
          </p>
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-start gap-3">
            <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong>Data Fiduciary / Controller:</strong> For the purposes of India&apos;s <em>Digital Personal Data Protection (DPDP) Act, 2023</em> and applicable international data protection standards (including the EU General Data Protection Regulation - GDPR), {companyName} operates as the primary Data Fiduciary for all booking and shipment data collected through this portal.
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'information-collected',
      title: '2. Information We Collect',
      badge: 'Data Categories',
      icon: Database,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            To successfully execute international customs clearance, air transport, and doorstep delivery, we collect the following categories of information:
          </p>
          <div className="space-y-3 text-sm">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" /> Sender &amp; Consignee Details
              </h4>
              <p className="text-slate-600 text-xs leading-relaxed">
                Full legal names, complete pickup and delivery addresses (street address, city, state, postal/ZIP code, country), mobile phone numbers, alternative contact numbers, and email addresses.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600" /> Mandatory KYC &amp; Customs Verification Documents
              </h4>
              <p className="text-slate-600 text-xs leading-relaxed">
                Government-issued identification required by Indian Customs (CBIC) for export declaration: Aadhaar card (masked), Passport copies, PAN cards, Voter ID, IEC (Import Export Code) copies for commercial shipments, and GST registrations.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-600" /> Shipment &amp; Cargo Metadata
              </h4>
              <p className="text-slate-600 text-xs leading-relaxed">
                Item descriptions, Harmonized System (HS) codes, material composition, declared invoice values, parcel weights (dead &amp; volumetric), package dimensions, handling tags, and special customs permits (e.g. doctor prescriptions for allowed personal medicines).
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-600" /> Payment &amp; Billing Data
              </h4>
              <p className="text-slate-600 text-xs leading-relaxed">
                Transaction reference IDs, billing addresses, GST numbers for tax invoice generation, and payment gateway confirmation tokens. <em>Note: We never store your raw credit/debit card numbers or CVV on our servers; all payments are processed through PCI-DSS Level-1 compliant gateways.</em>
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'purposes-and-legal-basis',
      title: '3. Legal Grounds & How We Use Your Data',
      badge: 'Processing Grounds',
      icon: Eye,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            We process your personal data only when authorized under applicable data protection laws. The key purposes and legal grounds include:
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 font-semibold uppercase">
                <tr>
                  <th className="p-3 border-b border-slate-200">Purpose</th>
                  <th className="p-3 border-b border-slate-200">Data Used</th>
                  <th className="p-3 border-b border-slate-200">Legal Basis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                <tr>
                  <td className="p-3 font-medium text-slate-900">Doorstep Pickup &amp; Transit</td>
                  <td className="p-3">Sender/Receiver Contact &amp; Address</td>
                  <td className="p-3">Performance of Contract</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-900">Customs Clearance (CSB-IV / CSB-V)</td>
                  <td className="p-3">KYC IDs, Invoice, Item Details</td>
                  <td className="p-3">Compliance with Indian Law</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-900">Milestone Alerts (SMS / WhatsApp)</td>
                  <td className="p-3">Phone number, AWB Tracking ID</td>
                  <td className="p-3">Legitimate Interest &amp; Contract</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-900">Billing &amp; Tax Compliance</td>
                  <td className="p-3">Payment logs, GSTIN, Invoices</td>
                  <td className="p-3">Legal Obligation (GST Act)</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-900">Fraud Prevention &amp; Security</td>
                  <td className="p-3">IP address, audit logs, device ID</td>
                  <td className="p-3">Legitimate Interest &amp; Security</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ),
    },
    {
      id: 'data-sharing-and-carriers',
      title: '4. Third-Party Data Sharing & Linehaul Carriers',
      badge: 'Aviation Partners',
      icon: Globe,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            As an international logistics aggregator and express freight forwarder, sharing specific consignment details with authorized third parties is mandatory to complete international carriage:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>International Airline &amp; Carrier Partners:</strong> We transmit necessary manifest data, AWB numbers, and address details to integrated express carriers (such as DHL Express, FedEx, UPS, and Aramex) who execute the cross-border air linehaul and final destination doorstep delivery.</li>
            <li><strong>Indian &amp; International Customs Authorities:</strong> Under the Indian Customs Act, 1962 and international civil aviation treaties, manifest data, commercial invoices, and KYC documents are submitted to customs authorities in the origin, transit hubs, and destination countries.</li>
            <li><strong>Authorized Pickup Logistics Executives:</strong> Local branch field executives receive sender pickup addresses and contact numbers solely to complete doorstep parcel collection.</li>
            <li><strong>No Sale of Data:</strong> {companyName} does not sell, rent, lease, or monetize your personal information to any third-party marketing or advertising networks under any circumstances.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'data-retention',
      title: '5. Data Retention & Archival Policies',
      badge: 'Regulatory Timelines',
      icon: Server,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            We retain personal information and shipment documentation only for as long as necessary to fulfill the purposes for which it was gathered and to satisfy regulatory, taxation, and statutory audit obligations:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Customs &amp; Export Records (KYC &amp; CSB-V):</strong> Retained for a mandatory statutory period of <strong>5 years</strong> as stipulated by the Central Board of Indirect Taxes and Customs (CBIC) and Directorate General of Foreign Trade (DGFT).</li>
            <li><strong>Financial &amp; GST Invoicing Records:</strong> Retained for <strong>7 years</strong> in compliance with the Goods and Services Tax Act and the Indian Companies Act.</li>
            <li><strong>Digital Customer Portal Accounts:</strong> Retained as long as your account remains active; users may request account closure or data erasure subject to our statutory retention requirements.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'data-security',
      title: '6. Data Security & Encryption Standards',
      badge: 'Security Controls',
      icon: Lock,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            We deploy multi-layered administrative, technical, and physical security measures to safeguard your personal data from unauthorized access, loss, or alteration:
          </p>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-emerald-600" /> TLS 1.3 Encryption in Transit
              </h4>
              <p className="text-slate-600 text-xs">
                All data transmitted between your browser and our servers is encrypted using modern TLS 1.3 protocol with SHA-256 certificates.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-emerald-600" /> AES-256 Document Encryption
              </h4>
              <p className="text-slate-600 text-xs">
                Uploaded KYC identification documents and commercial invoices are encrypted at rest using industry-standard AES-256 algorithms.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-600" /> Strict Role-Based Access Control (RBAC)
              </h4>
              <p className="text-slate-600 text-xs">
                Only verified clearance specialists and authenticated operational supervisors have access to sensitive KYC archives.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                <Server className="w-4 h-4 text-emerald-600" /> Secure Isolated Infrastructure
              </h4>
              <p className="text-slate-600 text-xs">
                Our application databases and microservices reside in enterprise cloud data centers with continuous vulnerability monitoring.
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'your-rights',
      title: '7. Your Privacy Rights & Access Controls',
      badge: 'DPDP Act Rights',
      icon: UserCheck,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            In accordance with India&apos;s <em>DPDP Act 2023</em> and applicable global standards, you have the following rights concerning your personal data:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Right to Access &amp; Summary:</strong> You may request a summary of the personal data we hold about you and the identity of third parties with whom it has been shared.</li>
            <li><strong>Right to Correction &amp; Updation:</strong> You have the right to correct inaccurate or incomplete personal details in your profile or active bookings.</li>
            <li><strong>Right to Erasure (Subject to Customs Law):</strong> You may request deletion of your personal data when it is no longer needed for shipment fulfillment, except where retention is legally mandated by Indian Customs or tax authorities.</li>
            <li><strong>Right to Grievance Redressal:</strong> You have the right to prompt resolution of any privacy grievances through our designated Data Protection Grievance Officer.</li>
          </ul>
        </div>
      ),
    },
    {
      id: 'cookies-and-analytics',
      title: '8. Cookies & Web Telemetry',
      badge: 'Browser Cookies',
      icon: Eye,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            Our portal uses essential session cookies and performance telemetry to deliver a fast, reliable booking experience. These include:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-sm text-gray-700">
            <li><strong>Essential Session Cookies:</strong> Required to keep you securely authenticated in your customer dashboard and persist active rate calculator selections.</li>
            <li><strong>Security &amp; CSRF Tokens:</strong> Protect your form submissions and booking sessions against cross-site request forgery attacks.</li>
            <li><strong>Performance Telemetry:</strong> Aggregated anonymous analytics to improve page loading speeds and diagnose mobile layout performance.</li>
          </ul>
          <p className="text-xs text-slate-500">
            You can configure your browser to reject cookies, though certain interactive features of the customer portal may not function properly without essential cookies.
          </p>
        </div>
      ),
    },
    {
      id: 'grievance-officer',
      title: '9. Grievance Officer & Contact Information',
      badge: 'Statutory Contact',
      icon: Mail,
      content: (
        <div className="space-y-4 text-gray-700 leading-relaxed">
          <p>
            In compliance with the <strong>Information Technology Act, 2000</strong> and the <strong>Digital Personal Data Protection Act, 2023</strong>, the details of our designated Data Protection &amp; Grievance Redressal Officer are provided below:
          </p>
          <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-3">
            <div className="text-emerald-400 font-semibold text-sm uppercase tracking-wider">
              Data Protection &amp; Grievance Redressal Desk
            </div>
            <div className="text-base font-bold text-white">
              {companyName} Compliance Officer
            </div>
            <div className="text-xs text-slate-300 space-y-1.5 pt-1">
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-emerald-400 shrink-0" />
                <span>Email: <a href={`mailto:${contactEmail}`} className="text-white hover:underline">{contactEmail}</a></span>
              </div>
              <div className="flex items-center gap-2">
                <Phone size={14} className="text-emerald-400 shrink-0" />
                <span>Phone: <a href={`tel:${contactPhone.replace(/\s+/g, '')}`} className="text-white hover:underline">{contactPhone}</a></span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin size={14} className="text-emerald-400 shrink-0" />
                <span>Jurisdiction: Chennai, Tamil Nadu, India</span>
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Grievances submitted will be acknowledged within 24 hours and addressed in accordance with statutory guidelines within 15 working days.
          </p>
        </div>
      ),
    },
  ], [companyName, contactEmail, contactPhone]);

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
                  title="Print Policy"
                >
                  <Printer size={13} /> Print
                </button>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium mb-4">
              <ShieldCheck size={13} /> DPDP Act 2023 &amp; GDPR Compliant
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4">
              Privacy Policy &amp; Data Protection
            </h1>
            <p className="max-w-2xl text-emerald-100/80 text-base sm:text-lg leading-relaxed">
              How {companyName} collects, protects, verifies KYC documentation, and processes personal data across our global logistics ecosystem.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs text-emerald-200/70 border-t border-emerald-800/60 pt-4">
              <div><strong>Effective Date:</strong> January 1, 2026</div>
              <div><strong>Standard:</strong> DPDP Act 2023 &amp; CBIC Regulations</div>
              <div><strong>Status:</strong> Active &amp; Verified</div>
            </div>
          </div>
        </section>

        {/* Main Content Area */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Sidebar Navigation */}
            <aside className="lg:col-span-4 space-y-6">
              {/* Search Within Privacy Policy */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search policy (e.g. KYC, cookies, retention)..."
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
                  Privacy Sections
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
                    <p className="font-semibold text-emerald-950 mb-1">Data Privacy Inquiry?</p>
                    <p className="text-emerald-800/80 mb-3 leading-relaxed">
                      You can exercise your data rights or request KYC record updates directly.
                    </p>
                    <a
                      href={`mailto:${contactEmail}`}
                      className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline"
                    >
                      <Mail size={12} /> Contact Grievance Desk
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
                  <h3 className="font-medium text-slate-800">No matching privacy clauses found</h3>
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
                    Have questions about your personal data or KYC?
                  </h3>
                  <p className="text-slate-300 text-xs sm:text-sm">
                    Reach our Data Protection Officer for prompt resolution.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <a
                    href={`mailto:${contactEmail}`}
                    className="inline-flex items-center gap-2 bg-brand hover:bg-brand-dark text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors"
                  >
                    <Mail size={14} /> Email DPO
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
