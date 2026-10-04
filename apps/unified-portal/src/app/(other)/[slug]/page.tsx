import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail, Phone } from 'lucide-react';

function PrivacyPolicy() {
  return (
    <div className="prose prose-emerald max-w-none text-gray-700">
      <p className="lead text-xl text-gray-900 font-medium mb-6">Uniex Courier takes your privacy seriously. This policy explains how we collect, use, and protect your personal information.</p>
      
      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">1. Information We Collect</h2>
      <p className="mb-4">We collect information that you provide directly to us, including but not limited to:</p>
      <ul className="list-disc pl-5 mb-6 space-y-2">
        <li>Sender and receiver names, addresses, and phone numbers.</li>
        <li>KYC documentation required for customs clearance (e.g., Aadhar, PAN, Passports).</li>
        <li>Payment and billing information.</li>
        <li>Package details, dimensions, and declared values.</li>
      </ul>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">2. How We Use Your Information</h2>
      <p className="mb-4">The information we collect is used to:</p>
      <ul className="list-disc pl-5 mb-6 space-y-2">
        <li>Facilitate the pickup, transportation, and delivery of your shipments.</li>
        <li>Process payments and maintain accurate billing records.</li>
        <li>Comply with international customs and aviation security regulations.</li>
        <li>Provide customer support, tracking updates, and shipment milestone alerts via SMS/WhatsApp.</li>
      </ul>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">3. Data Sharing and Customs</h2>
      <p className="mb-6">As an international logistics provider, we are legally required to share shipment details and KYC documents with customs authorities in both the origin and destination countries. We also share necessary operational data with our airline partners (DHL, FedEx, UPS, Aramex) strictly for the purpose of executing the delivery.</p>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">4. Security</h2>
      <p className="mb-6">We implement industry-standard encryption and access controls to protect your data. KYC documents are stored securely and are only accessible to authorized clearance personnel.</p>
    </div>
  );
}

function TermsAndConditions() {
  return (
    <div className="prose prose-emerald max-w-none text-gray-700">
      <p className="lead text-xl text-gray-900 font-medium mb-6">Welcome to Uniex Courier. By booking a shipment with us, you agree to the following terms of service.</p>
      
      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">1. Prohibited Items</h2>
      <p className="mb-4">Customers must not tender any shipments containing prohibited items, including but not limited to:</p>
      <ul className="list-disc pl-5 mb-6 space-y-2">
        <li>Explosives, firearms, flammables, and hazardous materials.</li>
        <li>Currency, precious metals, and loose gems.</li>
        <li>Illegal narcotics, vaporizers (e-cigarettes), and strictly banned tobacco products.</li>
        <li>Counterfeit goods or pirated media.</li>
      </ul>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">2. Weight and Dimensions</h2>
      <p className="mb-6">All shipments are subject to re-weighing and re-measurement at our processing hubs. If the actual or volumetric weight exceeds the declared weight at the time of booking, the customer is liable to pay the difference before the shipment is exported.</p>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">3. Customs, Duties, and Taxes</h2>
      <p className="mb-6">The customer is solely responsible for ensuring the shipment complies with the destination country's import regulations. Any customs duties, taxes, or clearance penalties levied by the destination government are the responsibility of the receiver, unless explicitly booked under a DDP (Delivered Duty Paid) arrangement.</p>

      <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">4. Liability and Insurance</h2>
      <p className="mb-6">Our standard liability for lost or damaged shipments is governed by the Warsaw/Montreal Conventions for international air carriage. We highly recommend purchasing additional transit insurance for high-value items.</p>
    </div>
  );
}

export default async function GenericPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = slug.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

  return (
    <div className="min-h-screen bg-white font-sans">
      <section className="bg-gradient-to-b from-[#0F2B13] to-[#1D4F24] text-white py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-white/60 hover:text-white text-sm mb-6 transition-colors"
          >
            <ArrowLeft size={14} /> Home
          </Link>
          <h1 className="text-4xl font-medium">{title}</h1>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 lg:p-12">
          {slug === 'privacy' ? <PrivacyPolicy /> :
           slug === 'terms' ? <TermsAndConditions /> : (
            <>
              <p className="text-gray-600 leading-relaxed mb-6">
                This page is under construction. Our team is working on bringing you the best content for{' '}
                <strong>{title}</strong>. Please check back soon or reach out to us directly.
              </p>

              <div className="flex flex-wrap gap-4">
                <a
                  href="mailto:uniexam@gmail.com"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
                >
                  <Mail size={14} /> Email Us
                </a>
                <a
                  href="tel:+919600879666"
                  className="inline-flex items-center gap-2 border border-[#2C6E35] text-[#2C6E35] hover:bg-[#2C6E35] hover:text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
                >
                  <Phone size={14} /> Call Us
                </a>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export function generateStaticParams() {
  return [
    { slug: 'about' },
    { slug: 'contact' },
    { slug: 'privacy' },
    { slug: 'terms' }
  ];
}
