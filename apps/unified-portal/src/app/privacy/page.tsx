import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function PrivacyPage() {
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
          <h1 className="text-4xl font-medium">Privacy Policy</h1>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 lg:p-12">
          <div className="prose prose-emerald max-w-none text-gray-700">
            <p className="lead text-xl text-gray-900 font-medium mb-6">
              Uniex Courier takes your privacy seriously. This policy explains how we collect, use, and protect your personal information.
            </p>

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
            <p className="mb-6">
              As an international logistics provider, we are legally required to share shipment details and KYC documents with customs authorities in both the origin and destination countries. We also share necessary operational data with our airline partners (DHL, FedEx, UPS, Aramex) strictly for the purpose of executing the delivery.
            </p>

            <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">4. Security</h2>
            <p className="mb-6">
              We implement industry-standard encryption and access controls to protect your data. KYC documents are stored securely and are only accessible to authorized clearance personnel.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
