import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function TermsPage() {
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
          <h1 className="text-4xl font-medium">Terms &amp; Conditions</h1>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 lg:p-12">
          <div className="prose prose-emerald max-w-none text-gray-700">
            <p className="lead text-xl text-gray-900 font-medium mb-6">
              Welcome to Uniex Courier. By booking a shipment with us, you agree to the following terms of service.
            </p>

            <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">1. Prohibited Items</h2>
            <p className="mb-4">Customers must not tender any shipments containing prohibited items, including but not limited to:</p>
            <ul className="list-disc pl-5 mb-6 space-y-2">
              <li>Explosives, firearms, flammables, and hazardous materials.</li>
              <li>Currency, precious metals, and loose gems.</li>
              <li>Illegal narcotics, vaporizers (e-cigarettes), and strictly banned tobacco products.</li>
              <li>Counterfeit goods or pirated media.</li>
            </ul>

            <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">2. Weight and Dimensions</h2>
            <p className="mb-6">
              All shipments are subject to re-weighing and re-measurement at our processing hubs. If the actual or volumetric weight exceeds the declared weight at the time of booking, the customer is liable to pay the difference before the shipment is exported.
            </p>

            <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">3. Customs, Duties, and Taxes</h2>
            <p className="mb-6">
              The customer is solely responsible for ensuring the shipment complies with the destination country&apos;s import regulations. Any customs duties, taxes, or clearance penalties levied by the destination government are the responsibility of the receiver, unless explicitly booked under a DDP (Delivered Duty Paid) arrangement.
            </p>

            <h2 className="text-2xl font-semibold text-gray-900 mt-8 mb-4">4. Liability and Insurance</h2>
            <p className="mb-6">
              Our standard liability for lost or damaged shipments is governed by the Warsaw/Montreal Conventions for international air carriage. We highly recommend purchasing additional transit insurance for high-value items.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
