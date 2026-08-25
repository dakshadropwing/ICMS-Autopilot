import React from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Star, Zap } from 'lucide-react';

export default function Pricing() {
  return (
    <div className="min-h-screen bg-gray-50 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="text-center mb-16">
          <h1 className="text-3xl md:text-4xl font-extrabold text-[#0a2f1b] mb-4">Choose Your Courier Plan</h1>
          <p className="text-gray-500 text-lg">Transparent pricing with no hidden fees. All plans include free doorstep pickup.</p>
        </div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
          
          {/* Basic Economy */}
          <div className="bg-white rounded-2xl p-8 border border-gray-100 shadow-sm relative">
            <div className="flex justify-between items-center mb-6">
              <span className="font-bold text-gray-800 text-sm tracking-widest uppercase">Basic Economy</span>
              <span className="text-gray-400 font-semibold text-sm">Aramex</span>
            </div>
            
            <div className="mb-2">
              <span className="text-4xl font-black text-[#0a2f1b]">₹3,548</span>
              <span className="text-gray-500 text-sm font-medium ml-2">/ all-inclusive</span>
            </div>
            <div className="flex items-center text-[#125A33] text-sm font-bold mb-6">
              <CheckCircle2 size={16} className="mr-1.5" />
              <span>Free Doorstep Pickup Included</span>
            </div>

            <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-center space-x-2 text-sm text-gray-700 font-medium mb-6">
              <Clock size={16} className="text-[#125A33]" />
              <span>Delivery Window: <strong className="text-gray-900">5-8 working days</strong></span>
            </div>

            <p className="text-gray-500 text-sm leading-relaxed mb-8 h-10">
              Reliable economy air shipping for non-urgent shipments with standard tracking.
            </p>

            <div className="mb-8">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Included Services</h4>
              <ul className="space-y-3 text-sm text-gray-600 font-medium">
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> 100% Free Doorstep Pickup across India</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Carried via Aramex Global Network</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Basic Customs Documentation Support</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Online Shipment Tracking</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Standard Insurance up to ₹5,000</li>
              </ul>
            </div>

            <Link href="/book" className="block w-full bg-gray-900 hover:bg-black text-white text-center py-3.5 rounded-xl font-bold transition-colors">
              Book Now &rarr;
            </Link>
          </div>

          {/* Standard Express (Most Popular) */}
          <div className="bg-white rounded-2xl p-8 border-2 border-[#125A33] shadow-xl relative transform md:-translate-y-4">
            <div className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-[#125A33] text-white px-4 py-1.5 rounded-full text-xs font-bold tracking-widest uppercase flex items-center space-x-1 shadow-md">
              <Star size={14} className="fill-current" />
              <span>Most Popular Plan</span>
            </div>

            <div className="flex justify-between items-center mb-6 mt-2">
              <span className="font-bold text-[#125A33] text-sm tracking-widest uppercase bg-green-50 px-3 py-1 rounded-full">Standard Express</span>
              <span className="text-gray-400 font-semibold text-sm">UPS</span>
            </div>
            
            <div className="mb-2">
              <span className="text-4xl font-black text-[#0a2f1b]">₹4,703</span>
              <span className="text-gray-500 text-sm font-medium ml-2">/ all-inclusive</span>
            </div>
            <div className="flex items-center text-[#125A33] text-sm font-bold mb-6">
              <CheckCircle2 size={16} className="mr-1.5" />
              <span>Free Doorstep Pickup Included</span>
            </div>

            <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-center space-x-2 text-sm text-gray-700 font-medium mb-6">
              <Clock size={16} className="text-[#125A33]" />
              <span>Delivery Window: <strong className="text-gray-900">3-5 working days</strong></span>
            </div>

            <p className="text-[#125A33] text-sm leading-relaxed mb-8 h-10 font-medium">
              Best balance of speed and price with prioritized customs clearance and live tracking.
            </p>

            <div className="mb-8">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Included Services</h4>
              <ul className="space-y-3 text-sm text-gray-600 font-medium">
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> 100% Free Doorstep Pickup within 2 hours</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Express Global Transit via UPS</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Fast-Track Customs Clearance Assistance</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Real-time SMS & WhatsApp Status Updates</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Standard Insurance up to ₹15,000</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Dedicated Courier Support Executive</li>
              </ul>
            </div>

            <Link href="/book" className="block w-full bg-[#125A33] hover:bg-[#0F4728] text-white text-center py-3.5 rounded-xl font-bold transition-colors shadow-lg hover:shadow-xl">
              Book Now &rarr;
            </Link>
          </div>

          {/* Premium Priority */}
          <div className="bg-white rounded-2xl p-8 border border-gray-100 shadow-sm relative">
            <div className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-gray-900 text-yellow-400 px-4 py-1.5 rounded-full text-xs font-bold tracking-widest uppercase flex items-center space-x-1 shadow-md">
              <Zap size={14} className="fill-current" />
              <span>Fastest Express</span>
            </div>

            <div className="flex justify-between items-center mb-6 mt-2">
              <span className="font-bold text-yellow-700 text-sm tracking-widest uppercase bg-yellow-50 px-3 py-1 rounded-full">Premium Priority</span>
              <span className="text-gray-400 font-semibold text-sm">DHL Express</span>
            </div>
            
            <div className="mb-2">
              <span className="text-4xl font-black text-[#0a2f1b]">₹6,518</span>
              <span className="text-gray-500 text-sm font-medium ml-2">/ all-inclusive</span>
            </div>
            <div className="flex items-center text-[#125A33] text-sm font-bold mb-6">
              <CheckCircle2 size={16} className="mr-1.5" />
              <span>Free Doorstep Pickup Included</span>
            </div>

            <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-center space-x-2 text-sm text-gray-700 font-medium mb-6">
              <Clock size={16} className="text-[#125A33]" />
              <span>Delivery Window: <strong className="text-gray-900">2-3 working days</strong></span>
            </div>

            <p className="text-gray-500 text-sm leading-relaxed mb-8 h-10">
              Fastest door-to-door express delivery with VIP priority handling and instant alerts.
            </p>

            <div className="mb-8">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Included Services</h4>
              <ul className="space-y-3 text-sm text-gray-600 font-medium">
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Guaranteed Priority Pickup in 60-90 mins</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Direct Priority Flight Routing via DHL Express</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> VIP Priority Customs Clearance Desk</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Instant Milestone Alerts & Signature Proof</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> Enhanced Insurance Coverage up to ₹50,000</li>
                <li className="flex items-start"><CheckCircle2 size={18} className="text-[#125A33] mr-2 flex-shrink-0" /> 24/7 Dedicated Logistics Concierge</li>
              </ul>
            </div>

            <Link href="/book" className="block w-full bg-gray-900 hover:bg-black text-white text-center py-3.5 rounded-xl font-bold transition-colors">
              Book Now &rarr;
            </Link>
          </div>

        </div>
      </div>
    </div>
  );
}
