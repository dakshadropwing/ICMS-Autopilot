'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';


import { 
  ChevronDown, Loader2, Check, ArrowRight, Zap, Shield, Clock,
  Package, MapPin, CheckCircle2, Star, Calculator, AlertCircle, RefreshCw,
  ChevronLeft, ChevronRight, Plane, Truck, Globe, FileText, MessageSquare,
  GraduationCap, Smartphone, ShieldCheck, Search, AlertTriangle, Info,
  Scale, FileCheck, Sparkles, Tag
} from 'lucide-react';
import CountryFlag from '@/components/CountryFlag';
import CourierLogo from '@/components/CourierLogo';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import {
  fadeUp, fadeIn, staggerContainer, staggerItem, VIEW_ONCE, fastStagger,
  fieldError, popIn, blurUp, drawLine,
} from '@/lib/motion';
import { getApiBaseUrl } from '@/lib/api';
import { COUNTRY_NAMES, RECOMMENDED_COUNTRIES } from '@/lib/countries';
import {
  validateTrackingNumber, validateRateForm, hasErrors,
  WEIGHT_MIN_KG, WEIGHT_MAX_KG, DIMENSION_MIN_CM, DIMENSION_MAX_CM,
  type RateFormErrors,
} from '@/lib/validation';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

const API_URL = getApiBaseUrl();

// Country names and the recommended set both come from '@/lib/countries'
// (see COUNTRY_NAMES / RECOMMENDED_COUNTRIES above) rather than a second
// hand-maintained copy that would silently drift out of step with it.

/** Splits a country list into a recommended group and an alphabetical
 *  remainder. The recommended set comes from `@/lib/countries`, the portal's
 *  single source of truth, so this dropdown stays in step with the booking
 *  form and the /countries directory instead of drifting from its own copy.
 *
 *  Both groups are sorted with localeCompare, so accented names land where a
 *  reader expects rather than where their code point falls. Country names can
 *  also arrive from the CMS, which is why this takes a list rather than
 *  reading the module directly. */
export function groupCountries(all: string[]): { recommended: string[]; others: string[] } {
  const seen = new Set<string>();
  const unique = all.filter(c => (seen.has(c) ? false : (seen.add(c), true)));
  const byName = (a: string, b: string) => a.localeCompare(b);
  const recommended = unique.filter(c => RECOMMENDED_COUNTRIES.includes(c)).sort(byName);
  const others = unique.filter(c => !RECOMMENDED_COUNTRIES.includes(c)).sort(byName);
  return { recommended, others };
}

const ITEM_TYPES = [
  'Document & Parcels', 'University Express', 'Clothing & Household', 'Food Products Express',
  'Medicines & Prescriptions', 'Electronics & Gadgets', 'Excess Baggage', 'Commercial Samples',
];

// The booking page (apps/unified-portal/src/app/book/page.tsx) has its own
// CATEGORIES list with different id strings — passing this page's itemType
// straight through as `category` used to silently fail to match anything
// there, so the booking page's "Shipment Type" selector showed no selection
// and its is_medicine/is_electronics flags were always false for every
// homepage category. This maps each homepage label to the booking page's
// closest matching category id so both screens agree on what was picked.
const ITEM_TYPE_TO_BOOKING_CATEGORY: Record<string, string> = {
  'Document & Parcels': 'Document & Parcels',
  'University Express': 'Document & Parcels',
  'Clothing & Household': 'Apparel & Textiles',
  'Food Products Express': 'Spices & Foodstuffs',
  'Medicines & Prescriptions': 'Pharmaceuticals',
  'Electronics & Gadgets': 'Electronics & Spares',
  'Excess Baggage': 'Personal Effects',
  'Commercial Samples': 'Commercial Goods',
};

/* Carrier chips previously borrowed each carrier's own brand hue (FedEx
   purple, DHL red, UPS amber). On a single-hue palette that reintroduced
   five foreign colours into the busiest part of the page, and the DHL red
   collided with the cancelled-shipment red. They now share one green chip
   and are told apart by name, which is what customers actually read. */
const COURIER_BADGE = {
  bg: 'bg-[var(--brand-light)]',
  text: 'text-[var(--brand-dark)]',
  border: 'border-[var(--brand-tint-border)]',
};
const COURIER_BADGES: Record<string, { bg: string; text: string; border: string }> = {
  FedEx: COURIER_BADGE, DHL: COURIER_BADGE, UPS: COURIER_BADGE,
  Aramex: COURIER_BADGE, Atlantic: COURIER_BADGE,
};

const TICKER_ITEMS = [
  { text: 'GLOBAL LAUNCH OFFER: GET FLAT ₹500 OFF ON YOUR FIRST INTERNATIONAL SHIPMENT', Icon: Sparkles, promo: 'WELCOME500', href: '/book?promo=WELCOME500' },
  { text: 'USA & UK EXPRESS NETWORK: GUARANTEED 3-5 DAY AIR CARGO TRANSIT VIA DHL & FEDEX', Icon: Plane },
  { text: 'STUDENT SPECIAL: 30% OFF ON UNIVERSITY TRANSCRIPTS & ADMISSION DOSSIERS', Icon: GraduationCap, promo: 'STUDENT30', href: '/book?category=Document%20%26%20Parcels&promo=STUDENT30' },
  { text: 'COMPLIMENTARY VACUUM SEALING & MULTI-LAYER CORRUGATED PACKAGING INCLUDED', Icon: Package },
  { text: 'ZERO HASSLE CSB-V CUSTOMS CLEARANCE WITH 100% EXPORT COMPLIANCE GUARANTEE', Icon: ShieldCheck },
  { text: 'INSTANT LIVE TRACKING UPDATES & AWB DISPATCH ALERTS DIRECTLY TO YOUR WHATSAPP', Icon: Zap },
];

const LOGISTICS_SERVICES = [
  {
    title: 'University & Student Express',
    tag: '30% Student Discount',
    desc: 'Express dispatch for University Transcripts, I-20 Forms, and Admissions Packets with 30% off using promo code STUDENT30.',
    image: '/images/travel_baggage_packing.jpg',
    bg: 'bg-[var(--bg-alt)] border-[var(--brand-tint-border)]',
    link: '/book?category=Document%20%26%20Parcels&promo=STUDENT30',
    highlights: ['Promo STUDENT30 (30% Off)', 'Live AWB WhatsApp Alerts', '100% On-Time Guarantee'],
  },
  {
    title: 'Customs & Documentation Shield',
    tag: '100% Duty Transparency',
    desc: 'Hassle-free customs clearance, performa invoice generation, and FSSAI food / CSB-V export filing.',
    image: '/images/customs_documentation.jpg',
    bg: 'bg-[var(--bg-alt)] border-[var(--brand-tint-border)]',
    link: '/services#customs',
    highlights: ['CSB-V E-Commerce Export Filing', 'Free Performa Invoice Template', 'Duty-Prepaid (DDP) Option'],
  },
  {
    title: 'Worldwide Express Air Cargo',
    tag: 'Direct Courier Hubs',
    desc: 'Fastest door-to-door courier via DHL Express, FedEx Priority, and UPS Saver at discounted wholesale rates.',
    image: '/images/express_air_cargo.jpg',
    bg: 'bg-[var(--bg-alt)] border-[var(--brand-tint-border)]',
    link: '/services#express',
    highlights: ['22% Wholesale Tariff Savings', 'Daily Flights from MAA/BOM/DEL', 'Full Transit Insurance'],
  },
  {
    title: 'Doorstep Pickup & Vacuum Box',
    tag: 'Zero Pickup Charges',
    desc: 'Free doorstep pickup across Chennai, Bangalore, Mumbai, Delhi and 150+ Indian cities with complimentary packing.',
    image: '/images/doorstep_delivery.jpg',
    bg: 'bg-[var(--bg-alt)] border-[var(--brand-tint-border)]',
    link: '/services#pickup',
    highlights: ['Free Double-Wall Corrugated Boxes', 'Vacuum Compression for Clothes', 'Digital Weight Verification'],
  },
];

const CAROUSEL_SLIDES = [
  {
    stage: '01 / Doorstep Pickup',
    title: 'Executive Doorstep Pickup with Portable Scales',
    desc: 'Our certified executive arrives at your address, weighs the package in front of you, and issues an immediate digital receipt.',
    image: '/images/doorstep_delivery.jpg',
    tag: 'Free Nationwide Pickup',
  },
  {
    stage: '02 / Vacuum Packaging',
    title: 'Professional Vacuum Compression & Multi-Layer Sealing',
    desc: 'Heavy apparel and homemade foodstuffs are vacuum sealed to reduce volumetric weight by up to 40% before boxing.',
    image: '/images/travel_baggage_packing.jpg',
    tag: 'Zero Cost Packaging',
  },
  {
    stage: '03 / Customs Clearance',
    title: 'Automated CSB-V & Commercial Customs Filing',
    desc: 'Our automated documentation portal generates official invoices and files airport customs documentation for 100% compliance.',
    image: '/images/customs_documentation.jpg',
    tag: 'IATA Compliant Clearance',
  },
  {
    stage: '04 / Express Air Cargo',
    title: 'Direct Flight Loading via DHL, FedEx & UPS Airlines',
    desc: 'Parcels board priority night flights departing from Chennai, Mumbai, and New Delhi international hubs.',
    image: '/images/express_air_cargo.jpg',
    tag: 'Daily Air Flight Departures',
  },
  {
    stage: '05 / Global Delivery',
    title: 'Final Doorstep Handover & WhatsApp AWB Updates',
    desc: 'The recipient receives the shipment at their doorstep abroad with SMS OTP verification and recipient signature.',
    image: '/images/services_cargo_fleet.jpg',
    tag: '220+ Countries Served',
  },
];

const COUNTRY_HUBS = [
  {
    country: 'United States',
    code: 'US',
    flag: '🇺🇸',
    transit: '2–4 Days',
    starting: '₹1,672',
    carrier: 'FedEx / DHL / UPS',
    deMinimis: 'Duty-Free under $800',
    allowed: 'Commercially Packed Sweets & Spices, University Transcripts, Garments & Sarees, Hardware & Electronics, Prescription Medicines (Rx)',
    permittedCategories: [
      { title: 'Dry Foods & Sweets', items: 'Commercially packed, shelf-stable sweets (Kaju Katli, Laddus, Halwa), vacuum-packed namkeen, roasted snacks, sealed spices & tea with English ingredient labels.' },
      { title: 'Academic & Documents', items: 'University transcripts (WES / admissions), student credentials, legal affidavits, business agreements, visa documents.' },
      { title: 'Apparel & Handlooms', items: 'Stitched garments, cotton textiles, bridal wear, silk sarees, artificial jewelry, brass & wooden handicrafts.' },
      { title: 'Industrial & Tech', items: 'Machinery prototypes, PCB assemblies, electronic components (without loose lithium cells), commercial trade samples.' },
      { title: 'Prescription Medicines', items: 'Personal medications (up to 90-day supply) with valid Indian doctor Rx, chemist tax invoice & FDA personal use declaration.' },
    ],
    prohibitedNotice: 'STRICTLY PROHIBITED: Fresh fruits/vegetables, raw seeds/soil, meat/poultry products, dairy/unpasteurized items, beef/pork extracts, loose lithium power banks, counterfeit goods.',
    customsDutyTax: 'Under Section 321, shipments valued up to $800 USD enter 100% duty-free and tax-free for personal/retail consignments. Commercial imports > $2,500 USD require formal entry with US Consignee EIN/SSN.',
    customsRegulations: [
      'Mandatory US FDA Prior Notice (PN) filed automatically by UniEx for all food & edible items',
      'Performa Invoice with 6-digit Harmonized Tariff System (HTS) codes and exact declared value',
      'Automated CSB-V E-Commerce Export Filing included for complete Indian Customs & RBI compliance'
    ],
    documentation: 'Complimentary Performa Invoice, US FDA Prior Notice Filing & CSB-V Export Declaration included.'
  },
  {
    country: 'United Kingdom',
    code: 'GB',
    flag: '🇬🇧',
    transit: '2–4 Days',
    starting: '₹1,750',
    carrier: 'DHL Express / FedEx / Atlantic',
    deMinimis: 'Duty-Free Gift under £39',
    allowed: 'Factory-Sealed Spices & Tea, Marksheets & Affidavits, Ethnic Wear & Leather, B2B Samples, Prescribed Healthcare',
    permittedCategories: [
      { title: 'Packaged Foods & Tea', items: 'Branded dry spices (turmeric, cardamom), sealed Darjeeling/Assam tea, factory-packed sweets, vacuum-sealed namkeen.' },
      { title: 'Student & Legal Documents', items: 'Academic marksheets, university enrollment dossiers, notarized power of attorney, legal affidavits, corporate contracts.' },
      { title: 'Apparel & Heritage', items: 'Cotton garments, designer ethnic wear, leather goods, brassware, home furnishings, artisan gifting items.' },
      { title: 'Commercial & Engineering', items: 'Textile swatches, auto parts samples, electronic modules, laboratory testing items, IT equipment.' },
      { title: 'Medicinal Courier', items: 'Personal healthcare medicines (up to 3 months) with doctor prescription and matching chemist tax invoice.' },
    ],
    prohibitedNotice: 'STRICTLY PROHIBITED: Animal origin products (meat, poultry, milk/dairy like homemade paneer or fresh mawa), raw seeds, unsealed perishable food, offensive weapons, loose lithium batteries.',
    customsDutyTax: 'Gifts between private individuals up to £39 GBP are duty & VAT free. Commercial goods are subject to standard 20% UK VAT. Customs duty applies on consignments exceeding £135 GBP.',
    customsRegulations: [
      'EORI number required for UK registered business consignees receiving commercial shipments',
      'HMRC requires clear itemized descriptions (generic terms like "gift" or "sample" not permitted)',
      'Automated CSB-V electronic filing provided for streamlined Indian Customs clearance'
    ],
    documentation: 'HMRC-compliant Performa Invoice & Automated CSB-V Export Filing included.'
  },
  {
    country: 'United Arab Emirates',
    code: 'AE',
    flag: '🇦🇪',
    transit: '1–2 Days',
    starting: '₹1,450',
    carrier: 'Aramex / DHL Express',
    deMinimis: 'Duty-Free under AED 300',
    allowed: 'Homemade Sweets & Snacks, Gold & Silver Jewelry, Designer Fashion, Legal Tenders & Docs, Electronics',
    permittedCategories: [
      { title: 'Homemade & Processed Foods', items: 'Traditional homemade sweets (dry halwa, laddus), roasted dry fruits, vacuum-sealed leakproof pickles, bakery items, packaged spices.' },
      { title: 'Fashion & Precious Jewelry', items: 'Designer sarees, abayas, kurtis, certified gold/silver jewelry with purchase invoice & purity certificate, luxury watches.' },
      { title: 'Corporate & Legal Documents', items: 'Commercial agreements, trade licenses, banking tenders, attestation packets, business contracts.' },
      { title: 'Consumer Tech & Electronics', items: 'Smartphones, laptops, IoT gadgets, electronic spare parts, industrial exhibition samples.' },
      { title: 'Personal Healthcare', items: 'Non-narcotic prescription medicines with MOHAP-compliant doctor prescription and original pharmacy billing.' },
    ],
    prohibitedNotice: 'STRICT PROHIBITION (ZERO TOLERANCE): Poppy seeds (Khus Khus / Khas Khas — severe criminal penalties in UAE), pork products, alcohol, e-cigarettes/vapes, offensive religious materials, counterfeit items.',
    customsDutyTax: '5% Customs Duty + 5% UAE VAT applies to shipments with declared CIF value exceeding AED 300 (approx $81 USD). Rapid 24–48h express clearance at Dubai (DXB) / Sharjah hubs.',
    customsRegulations: [
      'Receiver UAE Emirates ID or Passport copy + active UAE mobile number mandatory for customs gate clearance',
      'Full itemized performa invoice with HS codes matching declared contents',
      'Automated CSB-V export filing included for zero-friction Indian customs dispatch'
    ],
    documentation: 'Dubai Customs Pre-Clearance Manifest, Performa Invoice & CSB-V Filing included.'
  },
  {
    country: 'Canada',
    code: 'CA',
    flag: '🇨🇦',
    transit: '3–5 Days',
    starting: '₹1,950',
    carrier: 'FedEx / UPS Express',
    deMinimis: 'Duty-Free under CAD $20',
    allowed: 'Student Baggage & Books, Sealed Confectionery, Winter Clothing, Indian Handicrafts, Prescription Meds (Rx)',
    permittedCategories: [
      { title: 'Student Relocation & Books', items: 'University baggage, textbooks, student certificates, personal study notes, laptops, excess luggage.' },
      { title: 'Packaged Confectionery & Spices', items: 'Commercially manufactured and sealed dry sweets, Haldirams snacks, roasted chivda, branded spices with English/French ingredient labels.' },
      { title: 'Handicrafts & Home Furnishing', items: 'Brass artifacts, wooden crafts, cotton curtains, bed linen, ethnic garments, artificial jewelry.' },
      { title: 'Commercial & Industrial', items: 'Automotive components, mechanical hardware, electronic prototypes, e-commerce retail merchandise.' },
      { title: 'Prescription Drugs (Health Canada)', items: 'Personal medications up to 90 days under Health Canada Personal Use Importation rules with physician prescription.' },
    ],
    prohibitedNotice: 'STRICTLY PROHIBITED: Fresh fruits/vegetables, unprocessed dairy/raw meats, organic seeds/soil, unapproved herbal drugs, weapons, replica firearms, radar detection devices.',
    customsDutyTax: 'Commercial imports over CAD $20 are subject to CBSA assessment (5% GST plus provincial HST/PST up to 15% in Ontario/BC). Genuine personal gifts under CAD $60 enter duty/tax-free.',
    customsRegulations: [
      'Clear CBSA declaration with detailed item breakdown and precise 6-digit HS codes',
      'Receiver Canadian postal code (e.g. M5V 2T6) and local telephone number required for delivery duty collection',
      'Automated CSB-V filing included for streamlined e-commerce and personal export'
    ],
    documentation: 'CBSA Performa Invoice, BSF Declaration & CSB-V Export Manifest included.'
  },
  {
    country: 'Australia',
    code: 'AU',
    flag: '🇦🇺',
    transit: '3–5 Days',
    starting: '₹1,850',
    carrier: 'Atlantic / DHL Express',
    deMinimis: 'Duty-Free under AUD $1,000',
    allowed: 'Manufactured Garments & Leather, Degrees & Transcripts, Factory-Sealed Dry Foods, Electronics, TGA-Compliant Meds',
    permittedCategories: [
      { title: 'Apparel & Leather Goods', items: 'Ready-made cotton garments, leather shoes/bags, designer wear, stainless steel kitchenware, homewares.' },
      { title: 'Academic & Corporate Docs', items: 'University degrees, academic transcripts, notarized paperwork, contracts, immigration dossiers.' },
      { title: 'Commercial Food (Strict DAFF Rules)', items: 'Factory-manufactured, commercially sealed dry food packets with full ingredient listing and manufacturer expiration dates.' },
      { title: 'Tech & Industrial Samples', items: 'Electronic modules, circuit boards, machine spare parts, optical devices, commercial trade samples.' },
      { title: 'Therapeutic Goods (TGA)', items: 'Personal medications (max 3 months supply) compliant with TGA import criteria with recognized doctor prescription.' },
    ],
    prohibitedNotice: 'STRICT BIOSECURITY (DAFF QUARANTINE WARNING): Strictly NO homemade food, no homemade pickles, no honey/bee products, no dairy/egg products, no meat/poultry, no fresh fruits/seeds, no raw wood/bark.',
    customsDutyTax: 'Non-commercial consignments valued up to AUD $1,000 enter 100% duty-free and GST-free. Consignments above AUD $1,000 require formal import declaration with 10% GST + customs duties.',
    customsRegulations: [
      'Mandatory line-by-line food/organic declaration on packing list to satisfy biosecurity scrutiny',
      'Recipient Australian 4-digit postcode and local mobile number required for clearance notification',
      'Automated CSB-V electronic filing provided for prompt Indian customs release'
    ],
    documentation: 'DAFF Biosecurity Declaration, Itemized Performa Invoice & CSB-V Filing included.'
  },
  {
    country: 'Germany',
    code: 'DE',
    flag: '🇩🇪',
    transit: '2–4 Days',
    starting: '₹1,800',
    carrier: 'DHL Express / FedEx',
    deMinimis: 'Duty-Free Gift under €45',
    allowed: 'Engineering Prototypes & Sensors, Organic Cotton Textiles, Business Contracts, Packaged Tea & Spices, Exhibition Samples',
    permittedCategories: [
      { title: 'Engineering & Technology', items: 'Precision CNC parts, industrial sensor modules, automotive prototypes, IT hardware, optical equipment, trade fair samples.' },
      { title: 'Textiles & Certified Apparel', items: 'Organic cotton clothing, silk fabrics, certified leather accessories, designer apparel, home decor.' },
      { title: 'Corporate & Legal Documents', items: 'Commercial agreements, patent filings, university application dossiers, certified translations.' },
      { title: 'Packaged Consumables', items: 'Factory-sealed premium tea, processed spices, packaged dry confectionery complying with EU food safety standards.' },
      { title: 'Commercial Samples', items: 'B2B trade samples, product prototypes, fabric swatches with performa invoice declarations.' },
    ],
    prohibitedNotice: 'STRICTLY PROHIBITED: Animal meat or dairy products (EU Reg 2019/2122 biosecurity ban), hazardous chemicals, counterfeit items, unapproved electronics lacking CE safety standards.',
    customsDutyTax: 'Standard 19% German Import VAT applies to all commercial imports from €0.01 under EU IOSS rules. Customs duty applies to consignments above €150 EUR. Private gifts under €45 EUR enter duty/VAT-free.',
    customsRegulations: [
      'EU Import Control System 2 (ICS2) safety pre-filing requires exact 6-digit HS Codes and precise descriptions',
      'EORI number required for German commercial business consignees',
      'Automated CSB-V export filing included for complete customs compliance'
    ],
    documentation: 'EU ICS2 Pre-Filing, German Customs Performa Invoice & CSB-V Manifest included.'
  },
  {
    country: 'Singapore',
    code: 'SG',
    flag: '🇸🇬',
    transit: '1–3 Days',
    starting: '₹1,550',
    carrier: 'Aramex / DHL Express',
    deMinimis: '0% Duty (9% GST)',
    allowed: 'Corporate Agreements, Microchips & Gadgets, Designer Fashion & Sarees, Packaged Confectionery, HSA-Approved Meds',
    permittedCategories: [
      { title: 'Corporate & Financial Docs', items: 'Banking instruments, legal contracts, business tenders, corporate agreements, academic credentials.' },
      { title: 'Semiconductor & Tech Hardware', items: 'Microchips, printed circuit boards, testing instruments, consumer gadgets, telecom samples.' },
      { title: 'Fashion & Luxury Lifestyle', items: 'Silk sarees, designer wear, certified jewelry, leather accessories, home decor, lifestyle products.' },
      { title: 'Packaged Food & Confectionery', items: 'Commercially packaged sweets, roasted namkeen, spices, and tea meeting Singapore Food Agency (SFA) limits.' },
      { title: 'Personal Medicines (HSA)', items: 'Personal medication (up to 3 months) approved under Health Sciences Authority guidelines with prescription.' },
    ],
    prohibitedNotice: 'STRICTLY PROHIBITED: Chewing gum (strictly banned except medicinal oral gum), e-cigarettes/vaporizers/e-liquids, chewing tobacco/shisha, pirated media, weapons/firearms.',
    customsDutyTax: 'Singapore 9% GST applies to all imported goods under the Low Value Goods (LVG) regime. 0% customs duty on standard commercial/consumer goods (duties only apply to alcohol & tobacco).',
    customsRegulations: [
      'Paperless digital customs clearance via Changi Air Cargo Hub (express 24h delivery)',
      'Receiver Singapore 6-digit postal code and NRIC/FIN or passport required for customs release',
      'Automated CSB-V export filing provided for 100% compliant export from India'
    ],
    documentation: 'Singapore Customs Declaration, Performa Invoice & CSB-V Filing included.'
  },
];

const REVIEWS = [
  { name: 'Dr. Ananya Raman', location: 'Chennai → Dallas, USA', text: 'Sent university transcripts and homemade snacks to my son at UT Dallas. Rates were 40% cheaper than local couriers, delivered in just 3 days!', rating: 5, date: 'Aug 2026' },
  { name: 'Karthik Subramanian', location: 'Bangalore → London, UK', text: 'Superb service! The executive came to my apartment, weighed the box, vacuum packed my garments for free, and sent the AWB link on WhatsApp.', rating: 5, date: 'Aug 2026' },
  { name: 'Meera & Rajesh Patel', location: 'Mumbai → Toronto, Canada', text: 'Shipped 28 kg of student baggage. Atlantic Economy saved us almost ₹12,000 compared to airline excess baggage fees. Highly recommended!', rating: 5, date: 'Jul 2026' },
];

const FAQ = [
  { q: 'Are these rates sourced directly from official courier rate cards?', a: 'Yes! All prices shown are derived directly from the official July 2026 master tariffs of DHL Express, FedEx South WH, UPS Express, Aramex, and Atlantic Economy. What you see is what you pay.' },
  { q: 'Is doorstep pickup really 100% free?', a: 'Absolutely. We do not charge a single rupee for pickup. Our executive visits your home or office, weighs the parcel in front of you, and provides an immediate digital receipt.' },
  { q: 'What is volumetric weight and how is it calculated?', a: 'Air freight couriers charge based on actual weight or volumetric weight (Length × Width × Height cm ÷ 5000), whichever is higher. Enter your dimensions in our calculator to see the exact billed weight.' },
  { q: 'Can I send homemade sweets, snacks, and prescription medicines?', a: 'Yes! We specialize in homemade non-perishable foods and prescription medicines with full FSSAI & customs documentation support.' },
];

interface PricingOption {
  courier_name: string; service_name: string; estimated_days: string;
  actual_weight: number; volumetric_weight: number; chargeable_weight: number;
  base_rate: number; fuel_surcharge: number; total_before_gst: number;
  gst: number; total: number; currency: string; integration_mode?: string;
  service_tier?: string; service_tier_title?: string;
  badges?: string[]; rank?: number | null;
}
interface PricingResult {
  destination_country: string; destination_postal_code?: string; actual_weight: number; volumetric_weight: number;
  chargeable_weight: number; options?: PricingOption[]; service_tiers?: PricingOption[];
  postal_verification_status?: string; postal_verification_message?: string;
}

// In the live rate calculator, destination postal code is optional.
// When unprovided, rates are standard and no warning banner is shown.
const isPostalVerified = (r: PricingResult) =>
  !r.destination_postal_code || r.postal_verification_status === 'REMOTE' || r.postal_verification_status === 'NON-REMOTE' || r.postal_verification_status === 'NOT_PROVIDED';

// ── Tracking types ──────────────────────────────────────────────────────────
interface TrackingEvent { id: number; status: string; location: string | null; description: string | null; timestamp: string; }
interface ShipmentOut {
  booking_number: string; awb_number: string | null; status: string;
  sender_city: string | null; receiver_country: string; receiver_name: string;
  courier_name: string | null; estimated_days: string | null;
  created_at: string; tracking_events: TrackingEvent[];
  id: number;
}

const TRACK_STATUSES: Record<string, string> = {
  pending: 'Booking Confirmed (Pending)',
  booked: 'Booking Confirmed',
  confirmed: 'Booking Confirmed',
  pickup_assigned: 'Pickup Scheduled',
  assigned: 'Pickup Scheduled',
  driver_assigned: 'Pickup Scheduled',
  picked_up: 'Picked Up',
  received_hub: 'Picked Up (Hub Ingestion)',
  weight_verified: 'Picked Up (Weight Verified)',
  manifested: 'Picked Up (Manifested)',
  dispatched: 'In Transit (Dispatched)',
  in_transit: 'In Transit',
  arrived_destination: 'In Transit (Destination Arrival)',
  customs_delay: 'Customs Delay',
  customs_issue: 'Customs Delay',
  customs_hold: 'Customs Delay',
  on_hold: 'Customs Delay (On Hold)',
  customs_cleared: 'Customs Cleared',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered ✓',
  cancelled: 'Shipment Cancelled',
  ndr: 'Non-Delivery Report (NDR)',
};

/* Single-hue lifecycle ramp: the green deepens as the shipment advances, so
   progress is readable as colour value rather than as a legend of hues.
   Only genuine failure states (cancelled, NDR) break the ramp into red —
   those must not be mistakable for an early-stage green at a glance. */
const TRACK_PILL: Record<string, string> = {
  pending:             'bg-[var(--status-pending-bg)] text-[var(--status-pending)]',
  booked:              'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)]',
  confirmed:           'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)]',
  pickup_assigned:     'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)]',
  assigned:            'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)]',
  driver_assigned:     'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)]',
  picked_up:           'bg-[var(--status-picked-bg)] text-[var(--status-picked)]',
  received_hub:        'bg-[var(--status-picked-bg)] text-[var(--status-picked)]',
  weight_verified:     'bg-[var(--status-picked-bg)] text-[var(--status-picked)]',
  manifested:          'bg-[var(--status-picked-bg)] text-[var(--status-picked)]',
  dispatched:          'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  in_transit:          'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  arrived_destination: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  customs_delay:       'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  customs_issue:       'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  customs_hold:        'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  on_hold:             'bg-[var(--status-pending-bg)] text-[var(--status-pending)]',
  customs_cleared:     'bg-[var(--status-transit-bg)] text-[var(--status-transit)]',
  out_for_delivery:    'bg-[var(--status-delivered-bg)] text-[var(--status-transit)]',
  delivered:           'bg-[var(--status-delivered-bg)] text-[var(--status-delivered)]',
  // Failure states — deliberately the only non-green pills in the system.
  cancelled:           'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)]',
  ndr:                 'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)]',
};

const TRACK_STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];
function trackStepIdx(status: string) {
  for (let i = TRACK_STEPS.length - 1; i >= 0; i--)
    if (TRACK_STEPS[i].statuses.includes(status)) return i;
  return 0;
}
function parseDate(ts: string | Date | null | undefined): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts;
  let str = String(ts).trim();
  if (!str) return null;
  if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
    str = `${str}Z`;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function fmtTs(ts: string) {
  try {
    const d = parseDate(ts);
    if (!d) return ts;
    return d.toLocaleString('en-IN', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });
  } catch { return ts; }
}

export default function HomeClient({ cmsData }: { cmsData: any }) {
  const { config, isShippySoft } = useTenantConfig();

  // CMS Dynamic Data Extraction
  const getSection = (type: string) => cmsData?.sections?.find((s: any) => s.section_type === type)?.content_json;
  
  const heroData = getSection('hero');
  const dynamicServices = getSection('services')?.items || LOGISTICS_SERVICES;
  const dynamicCountries = getSection('countries')?.items || COUNTRY_NAMES;
  const dynamicFaq = getSection('faq')?.items || FAQ;
  const dynamicTestimonials = getSection('testimonials')?.items || REVIEWS;
  const dynamicTicker = getSection('ticker')?.items || TICKER_ITEMS;

  const tickerList = React.useMemo(() => {
    if (Array.isArray(dynamicTicker) && dynamicTicker.length > 0) {
      return dynamicTicker.map((item: any) => {
        if (typeof item === 'string') return { text: item, Icon: Plane };
        return {
          text: item.text || item.title || '',
          Icon: item.Icon || Plane,
          promo: item.promo,
          href: item.href,
        };
      });
    }
    return TICKER_ITEMS;
  }, [dynamicTicker]);
  // to plain names once, then split into recommended + alphabetical.
  const allCountryNames: string[] = React.useMemo(
    () => (dynamicCountries as Array<string | { name?: string }>).map(c =>
      typeof c === 'string' ? c : (c?.name ?? '')).filter(Boolean),
    [dynamicCountries],
  );
  const { recommended: recommendedCountries, others: otherCountries } = React.useMemo(
    () => groupCountries(allCountryNames),
    [allCountryNames],
  );

  const [originCountry, setOriginCountry] = useState('India');
  const [country, setCountry] = useState('United States');
  // Held as a string so the field can be cleared and partially typed ("0.",
  // "1.2") without a clamp fighting the keystrokes. Parsed at submit time.
  const [weight, setWeight] = useState('2.5');
  const [itemType, setItemType] = useState('Document & Parcels');
  const [categories, setCategories] = useState<{code: string, label: string}[]>([]);
  useEffect(() => {
    fetch(`${API_URL}/api/package-categories?active_only=true`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch(() => {});
  }, []);
  const [destPostal, setDestPostal] = useState('');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PricingResult | null>(null);
  const [error, setError] = useState('');
  // Field-level messages for the rate calculator. Populated on blur and on
  // submit; `touched` keeps them from appearing while the customer is still
  // typing their first value into a field.
  const [fieldErrors, setFieldErrors] = useState<RateFormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [activeHubIndex, setActiveHubIndex] = useState(0);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Inline tracking state
  const [trackQuery, setTrackQuery]   = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackResult, setTrackResult]  = useState<ShipmentOut | null>(null);
  const [trackError, setTrackError]   = useState('');

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = trackQuery.trim();
    // Catch typos and pasted URLs before spending a request on them.
    const invalid = validateTrackingNumber(trackQuery);
    if (invalid) {
      setTrackError(invalid);
      setTrackResult(null);
      document.getElementById('hero-track')?.focus();
      return;
    }
    setTrackLoading(true); setTrackError(''); setTrackResult(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const headers: Record<string, string> = {
        'x-tenant-slug': process.env.NEXT_PUBLIC_TENANT_SLUG || 'uniex',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`${API_URL}/api/tracking/${encodeURIComponent(q)}`, { headers });
      if (res.status === 404) throw new Error('No shipment found for that number. Double-check and try again.');
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data: ShipmentOut = await res.json();
      setTrackResult(data);
    } catch (err: unknown) {
      setTrackError(err instanceof Error ? err.message : 'Could not fetch tracking info.');
    } finally { setTrackLoading(false); }
  };

  // Carousel auto-slide timer
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide(prev => (prev + 1) % CAROUSEL_SLIDES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  /** Re-runs validation for one field once it has been touched, so a message
   *  clears the moment the customer fixes it rather than on next submit. */
  const revalidate = (next: Partial<{ country: string; weight: string; length: string; width: string; height: string }>) => {
    const values = { country, weight, length, width, height, ...next };
    setFieldErrors(prev => {
      const fresh = validateRateForm(values, allCountryNames);
      // Only surface messages for fields the customer has already visited.
      const visible: RateFormErrors = {};
      (Object.keys(fresh) as (keyof RateFormErrors)[]).forEach(k => {
        if (touched[k] || prev[k]) visible[k] = fresh[k];
      });
      return visible;
    });
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    // Validate everything up front — a bad weight or half-filled dimension
    // set would otherwise come back as an opaque 422 from the pricing API.
    const errors = validateRateForm({ country, weight, length, width, height }, allCountryNames);
    if (hasErrors(errors)) {
      setFieldErrors(errors);
      setTouched({ country: true, weight: true, length: true, width: true, height: true });
      setError('');
      setResult(null);
      // Move focus to the first bad field so keyboard and screen-reader users
      // are taken to the problem instead of hunting for it.
      const firstBad = (['country', 'weight', 'length', 'width', 'height', 'dimensions'] as const)
        .find(k => errors[k]);
      if (firstBad) {
        document.getElementById(firstBad === 'dimensions' ? 'rate-length' : `rate-${firstBad}`)?.focus();
      }
      return;
    }

    if (originCountry !== 'India') {
      // Non-India origins are not yet supported for live rate calculation.
      // The inline warning already guides the user to contact us — just stop here.
      return;
    }

    setFieldErrors({});
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch(`${API_URL}/api/pricing/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination_country: country,
          destination_postal_code: destPostal.trim() || undefined,
          actual_weight: parseFloat(weight),
          category: itemType || 'Document & Parcels',
          ...(length && { length: parseFloat(length) }),
          ...(width && { width: parseFloat(width) }),
          ...(height && { height: parseFloat(height) }),
        }),
      });
      if (!res.ok) {
        if (res.status >= 500) throw new Error('Our server is temporarily unavailable. Please try again in a moment.');
        if (res.status === 404) throw new Error('Rate service not found. Please contact support.');
        throw new Error(`Could not retrieve rates (error ${res.status}). Please try again.`);
      }
      const data = await res.json();
      setResult(data);
      setTimeout(() => document.getElementById('rate-calculator-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to fetch rates. Please check your connection and try again.');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-dvh flex flex-col font-sans selection:bg-brand selection:text-white">
      <WhatsAppButton />

      {/* ── CONTINUOUS MARQUEE TICKER TAPE BANNER ──────────────────────── */}
      <div className="w-full bg-[var(--brand-surface-dark,#081830)] text-yellow-400 text-xs font-medium py-2 border-b border-blue-900/80 shadow-inner overflow-hidden select-none">
        <style>{`
          @keyframes ticker-scroll {
            0% { transform: translate3d(0, 0, 0); }
            100% { transform: translate3d(-50%, 0, 0); }
          }
          .ticker-track-wrapper {
            display: flex;
            width: max-content;
            animation: ticker-scroll 45s linear infinite;
            will-change: transform;
          }
          .ticker-track-wrapper:hover {
            animation-play-state: paused;
          }
        `}</style>
        <div className="ticker-track-wrapper">
          <div className="flex shrink-0 items-center gap-8 pr-8">
            {tickerList.map((item, idx) => {
              const ItemIcon = item.Icon || Plane;
              return (
                <div key={idx} className="flex items-center gap-2.5 text-blue-100 font-normal">
                  <ItemIcon size={14} className="text-yellow-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="text-[11px] sm:text-xs tracking-wide">{item.text}</span>
                  {item.promo && (
                    <Link
                      href={item.href || `/book?promo=${item.promo}`}
                      className="ml-1 inline-flex items-center gap-1 rounded bg-yellow-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-300 border border-yellow-400/40 hover:bg-yellow-400/30 transition-colors"
                    >
                      Apply {item.promo} →
                    </Link>
                  )}
                  <span className="text-blue-500 ml-4 font-black text-xs select-none" aria-hidden="true">•</span>
                </div>
              );
            })}
          </div>
          <div className="flex shrink-0 items-center gap-8 pr-8" aria-hidden="true">
            {tickerList.map((item, idx) => {
              const ItemIcon = item.Icon || Plane;
              return (
                <div key={`dup-${idx}`} className="flex items-center gap-2.5 text-blue-100 font-normal">
                  <ItemIcon size={14} className="text-yellow-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="text-[11px] sm:text-xs tracking-wide">{item.text}</span>
                  {item.promo && (
                    <Link
                      href={item.href || `/book?promo=${item.promo}`}
                      className="ml-1 inline-flex items-center gap-1 rounded bg-yellow-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-300 border border-yellow-400/40 hover:bg-yellow-400/30 transition-colors"
                    >
                      Apply {item.promo} →
                    </Link>
                  )}
                  <span className="text-blue-500 ml-4 font-black text-xs select-none" aria-hidden="true">•</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── REDESIGNED HERO SECTION WITH REAL-WORLD IMAGE & FUNCTIONAL CALCULATOR ── */}
      <section id="rate-calculator" className="relative min-h-[640px] bg-[var(--brand-surface-darker,#040C18)] text-white flex items-center justify-center overflow-hidden py-16 sm:py-20 scroll-mt-20">
        
        {/* Background Cinematic Logistics Video & Fallback */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none">
          <Image
            src={heroData?.image_url || "/videos/hero-bg-poster.jpg"}
            alt="Global Air Cargo Logistics Hub"
            fill
            sizes="100vw"
            className="object-cover object-center opacity-85 scale-105"
            priority
          />
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            poster="/videos/hero-bg-poster.jpg"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-85 scale-105"
          >
            <source src={heroData?.video_url || "/videos/hero-bg.mp4"} type="video/mp4" />
          </video>
          {/* Directional contrast scrim: dark on left for razor-sharp typography, clear on right for vivid parcel scanning footage */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/50 to-black/15 lg:to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-[var(--brand-surface-darker,#040C18)]" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 w-full">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            
            {/* Hero Left Content */}
            <motion.div 
              className="lg:col-span-6"
              variants={staggerContainer}
              initial="hidden"
              animate="show"
            >
              {/* High-Tech Status Badge */}
              <motion.div
                variants={staggerItem}
                className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-blue-950/80 border border-blue-400/30 text-amber-300 text-xs font-semibold mb-6 backdrop-blur-xl shadow-lg"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400"></span>
                </span>
                <span className="tracking-wide">AI-POWERED GLOBAL CARRIER ROUTING · 220+ COUNTRIES</span>
              </motion.div>

              <motion.h1
                variants={blurUp}
                className="font-display text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight mb-5 leading-[1.1]"
              >
                Next-Gen Global Logistics.<br />
                <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 bg-clip-text text-transparent relative inline-block">
                  Engineered For Speed.
                  <motion.span
                    aria-hidden="true"
                    variants={drawLine}
                    style={{ transformOrigin: 'left center' }}
                    className="absolute left-0 -bottom-1 h-[3px] w-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-400 shadow-[0_0_12px_rgba(245,158,11,0.6)]"
                  />
                </span>
              </motion.h1>

              <motion.p 
                variants={staggerItem}
                className="text-blue-100/90 text-base sm:text-lg max-w-xl leading-relaxed mb-8 font-normal"
              >
                Autonomous AI-orchestrated carrier routing, enterprise multi-tenant analytics, and high-velocity global supply chain logistics.
              </motion.p>

              {/* Quick track input with Blue & Gold Double-Bezel Architecture */}
              <motion.div variants={staggerItem} className="mb-8">
                <label htmlFor="hero-track" className="sr-only">
                  Tracking or AWB number
                </label>
                <form
                  onSubmit={handleTrack}
                  className="flex items-center rounded-full p-1.5 sm:p-2 max-w-lg transition-all border border-blue-400/40 bg-slate-900/80 backdrop-blur-xl focus-within:border-amber-400/80 focus-within:ring-2 focus-within:ring-amber-400/30 shadow-xl"
                >
                  <Search className="text-amber-400 ml-2 sm:ml-3 mr-1 sm:mr-2 shrink-0" size={18} aria-hidden="true" />
                  <input
                    id="hero-track"
                    type="text"
                    value={trackQuery}
                    onChange={e => { setTrackQuery(e.target.value); setTrackResult(null); setTrackError(''); }}
                    onBlur={() => { if (trackQuery.trim()) setTrackError(validateTrackingNumber(trackQuery) ?? ''); }}
                    placeholder="AWB or Tracking # (e.g. UNX-882194)"
                    aria-invalid={!!trackError}
                    aria-describedby={trackError ? 'hero-track-error' : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={40}
                    className="bg-transparent text-white placeholder-blue-200/50 font-medium text-sm sm:text-base w-full min-w-0 flex-1 focus:outline-none px-1 sm:px-2 py-1.5"
                    required
                  />
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-bold text-xs sm:text-sm transition-all shadow-md active:scale-95 shrink-0 cursor-pointer"
                  >
                    {trackLoading ? (
                      <Loader2 size={16} className="animate-spin text-slate-950" aria-hidden="true" />
                    ) : (
                      <>
                        <span>Track</span>
                        <ArrowRight size={14} className="text-slate-950" />
                      </>
                    )}
                  </button>
                </form>

                {/* Direct integrated carrier chips */}
                <div className="flex flex-wrap items-center gap-2 pt-4 text-xs text-blue-200/80">
                  <span className="font-semibold text-amber-400 flex items-center gap-1">
                    <Zap size={13} /> Integrated Carriers:
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-950/70 border border-blue-800/60 text-blue-100 font-medium">DHL Express</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-950/70 border border-blue-800/60 text-blue-100 font-medium">FedEx Priority</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-950/70 border border-blue-800/60 text-blue-100 font-medium">UPS Worldwide</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-950/70 border border-blue-800/60 text-blue-100 font-medium">Aramex</span>
                </div>

                {/* Inline tracking result */}
                <AnimatePresence>
                  {(trackResult || trackError) && (
                    <motion.div
                      initial={{ opacity: 0, y: -10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                      className="mt-3 max-w-lg"
                    >
                      {trackError ? (
                        <div
                          id="hero-track-error"
                          role="alert"
                          className="bg-red-950/70 backdrop-blur-xl border border-red-400/40 rounded-2xl px-4 py-3.5 flex items-start gap-3"
                        >
                          <AlertCircle size={16} className="text-red-300 shrink-0 mt-0.5" aria-hidden="true" />
                          <p className="text-red-100 text-sm font-normal">{trackError}</p>
                        </div>
                      ) : trackResult ? (() => {
                        const s = trackResult;
                        const stepIdx = trackStepIdx(s.status);
                        const humanStatus = TRACK_STATUSES[s.status] ?? s.status.replace(/_/g,'');
                        const pill = TRACK_PILL[s.status] ?? 'bg-gray-100 text-gray-700';
                        const lastEvent = [...(s.tracking_events ?? [])].sort(
                          (a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
                        )[0];
                        return (
                          <div className="glass-dark-strong rounded-2xl overflow-hidden">
                            {/* Status header */}
                            <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 text-white font-medium text-base">
                                  <span>{s.sender_city ?? 'India'}</span>
                                  <ChevronRight size={14} className="text-yellow-400" strokeWidth={3} />
                                  <span>{s.receiver_country}</span>
                                </div>
                                <p className="text-blue-200/80 text-xs mt-0.5">to {s.receiver_name}</p>
                              </div>
                              <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${pill}`}>
                                {humanStatus}
                              </span>
                            </div>

                            {/* Progress bar */}
                            <div className="px-5 pb-3">
                              <div className="flex items-center">
                                {TRACK_STEPS.map((step, i) => {
                                  const done = i < stepIdx, cur = i === stepIdx;
                                  return (
                                    <div key={i} className="flex items-center flex-1 last:flex-none">
                                      <div className={`shrink-0 w-4 h-4 rounded-full flex items-center justify-center ${
                                        done ? 'bg-yellow-400' : cur ? 'bg-yellow-400 ring-2 ring-yellow-400/30' : 'bg-white/20'
                                      }`}>
                                        {done && <CheckCircle2 size={10} className="text-slate-900" strokeWidth={3} />}
                                        {cur && <div className="w-1.5 h-1.5 bg-slate-900 rounded-full" />}
                                      </div>
                                      {i < TRACK_STEPS.length - 1 && (
                                        <div className={`flex-1 h-px ${done ? 'bg-yellow-400' : 'bg-white/20'}`} />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                              <div className="flex mt-1">
                                {TRACK_STEPS.map((step, i) => (
                                  <div key={i} className="flex-1 last:flex-none text-center">
                                    <span className={`text-[11px] sm:text-xs font-semibold leading-none ${i === stepIdx ? 'text-yellow-400' : i < stepIdx ? 'text-white/80' : 'text-white/50'}`}>
                                      {step.label}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Details row */}
                            <div className="border-t border-white/10 px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span className="text-xs text-blue-200/70 font-normal">
                                <span className="text-white/50">Booking </span>
                                <span className="font-mono text-yellow-400">{s.booking_number}</span>
                              </span>
                              {s.awb_number && (
                                <span className="text-xs text-blue-200/70 font-normal">
                                  <span className="text-white/50">AWB </span>
                                  <span className="font-mono text-yellow-400">{s.awb_number}</span>
                                </span>
                              )}
                              {s.courier_name && (
                                <span className="text-xs text-white/60">{s.courier_name}</span>
                              )}
                              {s.estimated_days && (
                                <span className="text-xs text-yellow-400 font-medium">ETA: {s.estimated_days}</span>
                              )}
                            </div>

                            {/* Latest event */}
                            {lastEvent && (
                              <div className="border-t border-white/10 px-5 py-2.5 flex items-start gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-yellow-400 mt-1.5 shrink-0" />
                                <div>
                                  <p className="text-xs text-white font-normal leading-snug">
                                    {lastEvent.description ?? lastEvent.status.replace(/_/g,' ')}
                                  </p>
                                  <p className="text-[10px] text-white/50 mt-0.5">
                                    {lastEvent.location && `${lastEvent.location} · `}{fmtTs(lastEvent.timestamp)}
                                  </p>
                                </div>
                              </div>
                            )}

                            {/* Footer CTA */}
                            <div className="border-t border-white/10 px-5 py-2.5 flex items-center justify-between">
                              <button
                                onClick={() => { setTrackResult(null); setTrackQuery(''); }}
                                className="text-xs text-white/50 hover:text-white/80 transition-colors font-normal"
                              >
                                Clear
                              </button>
                              <Link
                                href={`/track?q=${encodeURIComponent(s.booking_number)}`}
                                className="text-xs font-medium text-yellow-400 hover:text-yellow-300 flex items-center gap-1 transition-colors"
                              >
                                Full tracking details <ChevronRight size={12} strokeWidth={3} />
                              </Link>
                            </div>
                          </div>
                        );
                      })() : null}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Floating Glassmorphism Badges */}
              <motion.div
                variants={fastStagger}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 border-t border-white/10 pt-6"
              >
                {(isShippySoft ? [
                  { value: '3-5 Days',  label: 'Fastest Door-to-Door', tone: 'text-yellow-400' },
                  { value: '50,000+',   label: 'Delivered Globally',     tone: 'text-white' },
                  { value: '100% CSB-V', label: 'Paperless Clearance',  tone: 'text-yellow-400' },
                ] : [
                  { value: '18+ Yrs',    label: 'Established Network',  tone: 'text-[var(--brand-accent,#F0C75E)]' },
                  { value: '50,000+',   label: 'Verified Deliveries',  tone: 'text-white' },
                  { value: '220+',       label: 'Active Air Routes',    tone: 'text-[var(--brand-accent,#F0C75E)]' },
                ]).map(stat => (
                  <motion.div
                    key={stat.value}
                    variants={popIn}
                    whileHover={{ y: -4, transition: { duration: 0.2 } }}
                    className="glass-dark p-3.5 rounded-2xl cursor-default border border-white/10"
                  >
                    <p className={`text-xl font-bold ${isShippySoft ? 'font-display' : ''} tracking-tight ${stat.tone}`}>{stat.value}</p>
                    <p className="text-[11px] text-white/80 font-medium">{stat.label}</p>
                  </motion.div>
                ))}
              </motion.div>
            </motion.div>

            {/* FULLY FUNCTIONAL RATE CALCULATOR (Right Side Hero Container) */}
            <motion.div 
              className="lg:col-span-6"
              variants={fadeUp}
              initial="hidden"
              animate="show"
            >
              <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-blue-500/25 via-blue-900/10 to-transparent border border-blue-400/30 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] backdrop-blur-2xl">
                <div className="rounded-[calc(2.5rem-0.625rem)] bg-slate-900/95 border border-white/10 p-5 sm:p-7 text-white relative shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)]">
                
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-6 pb-4 border-b border-white/10">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-sm">
                      <Calculator size={20} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold text-white tracking-wide font-display">Live Rate Calculator</h2>
                      <p className="text-xs sm:text-sm text-blue-200/70 font-normal">Real-time carrier rates &amp; transit times</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-amber-300 bg-amber-400/10 px-3 py-1 rounded-full border border-amber-400/30 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    Auto-Optimize: Active
                  </span>
                </div>

                <form onSubmit={handleSearch} className="space-y-4">

                  {/* Origin Country */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-ink uppercase tracking-wider mb-1.5">
                      Origin Country *
                    </label>
                    <div className="relative">
                      <select
                        value={originCountry}
                        onChange={e => { setOriginCountry(e.target.value); setResult(null); setError(''); }}
                        className="w-full border-2 rounded-xl px-4 py-3 bg-white text-sm sm:text-base text-ink font-semibold appearance-none pr-8 focus:outline-none focus:ring-2 focus:border-transparent transition-all border-hairline focus:ring-brand"
                      >
                        <optgroup label="★ Common origins">
                          <option value="India">India</option>
                        </optgroup>
                        <optgroup label="Other countries (A–Z)">
                          {allCountryNames.filter(c => c !== 'India').map(c => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </optgroup>
                      </select>
                      <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>
                    {originCountry !== 'India' && (
                      <p className="mt-1.5 text-xs sm:text-sm text-amber-800 font-bold flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        <span>📦</span>
                        <span>For shipments originating outside India, <a href="/contact" className="underline font-bold">contact us</a> for a custom rate quote.</span>
                      </p>
                    )}
                  </div>

                  {/* Destination Country */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-ink uppercase tracking-wider mb-1.5">
                      Destination Country *
                    </label>
                    <div className="relative">
                      <select
                        id="rate-country"
                        required
                        value={country}
                        aria-invalid={!!fieldErrors.country}
                        aria-describedby={fieldErrors.country ? 'rate-country-error' : undefined}
                        onChange={e => { setCountry(e.target.value); revalidate({ country: e.target.value }); }}
                        onBlur={() => { setTouched(t => ({ ...t, country: true })); revalidate({}); }}
                        className={`w-full border-2 rounded-xl px-4 py-3 bg-white text-sm sm:text-base text-ink font-semibold appearance-none pr-8 focus:outline-none focus:ring-2 focus:border-transparent transition-all ${
                          fieldErrors.country
                            ? 'border-red-400 focus:ring-red-400'
                            : 'border-hairline focus:ring-brand'
                        }`}
                      >
                        {/* Highest-volume lanes first, then everything else A→Z. */}
                        {recommendedCountries.length > 0 && (
                          <optgroup label="★ Recommended destinations">
                            {recommendedCountries.map((c: string) => <option key={`rec-${c}`} value={c}>{c}</option>)}
                          </optgroup>
                        )}
                        <optgroup label="All destinations (A–Z)">
                          {otherCountries.map((c: string) => <option key={`all-${c}`} value={c}>{c}</option>)}
                        </optgroup>
                      </select>
                      <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>
                    <AnimatePresence>
                      {fieldErrors.country && (
                        <motion.p
                          id="rate-country-error" role="alert"
                          variants={fieldError} initial="hidden" animate="show" exit="hidden"
                          className="mt-1.5 text-[11px] font-medium text-red-600 flex items-center gap-1"
                        >
                          <AlertCircle size={12} className="shrink-0" aria-hidden="true" />
                          {fieldErrors.country}
                        </motion.p>
                      )}
                    </AnimatePresence>

                    {/* Quick Popular Country Chips */}
                    <div className="flex flex-wrap gap-2 mt-2.5">
                      {recommendedCountries.map((c: string) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => { setCountry(c); revalidate({ country: c }); }}
                          className={`text-xs sm:text-sm px-3.5 py-2 rounded-xl border font-bold transition-all shadow-xs cursor-pointer ${
                            country === c
                              ? 'bg-brand text-white border-brand shadow-sm scale-[1.02]'
                              : 'bg-white text-ink border-gray-300 hover:border-brand hover:text-brand hover:bg-brand-50/50'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Destination Postal Code */}
                  <div>
                    <label htmlFor="rate-dest-postal" className="block text-xs sm:text-sm font-bold text-ink uppercase tracking-wider mb-1.5">
                      Destination Postal Code / Pincode <span className="text-[11px] text-ink-soft lowercase font-normal">(optional)</span>
                    </label>
                    <input
                      id="rate-dest-postal"
                      type="text"
                      inputMode="text"
                      maxLength={12}
                      value={destPostal}
                      onChange={(e) => setDestPostal(e.target.value)}
                      placeholder="e.g. 20001 (optional)"
                      className="w-full border-2 border-hairline rounded-xl px-4 py-3 bg-white text-ink text-sm font-medium focus:outline-none focus:border-brand"
                    />
                    <p className="mt-1.5 text-xs text-ink-soft">Optional for instant quote. Enter it to verify remote area surcharge for a final verified rate.</p>
                  </div>

                  {/* Weight & Category Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    
                    {/* Actual Weight */}
                    <div>
                      <label className="block text-xs sm:text-sm font-bold text-ink uppercase tracking-wider mb-1.5">
                        Weight (kg) *
                      </label>
                      <div className={`flex items-center border-2 rounded-xl overflow-hidden bg-white transition-colors ${
                        fieldErrors.weight ? 'border-red-400' : 'border-hairline'
                      }`}>
                        <button
                          type="button"
                          aria-label="Decrease weight by 0.5 kg"
                          onClick={() => {
                            const next = Math.max(WEIGHT_MIN_KG, parseFloat(((parseFloat(weight) || 0) - 0.5).toFixed(1)));
                            const v = String(next);
                            setWeight(v); setTouched(t => ({ ...t, weight: true })); revalidate({ weight: v });
                          }}
                          className="px-3.5 py-2.5 text-ink hover:bg-[var(--bg-alt)] text-xl font-bold transition-colors cursor-pointer"
                        >−</button>
                        <input
                          id="rate-weight"
                          type="number" step="0.1" min={WEIGHT_MIN_KG} max={WEIGHT_MAX_KG} required
                          inputMode="decimal"
                          value={weight}
                          aria-invalid={!!fieldErrors.weight}
                          aria-describedby={fieldErrors.weight ? 'rate-weight-error' : undefined}
                          onChange={e => { setWeight(e.target.value); revalidate({ weight: e.target.value }); }}
                          onBlur={() => { setTouched(t => ({ ...t, weight: true })); revalidate({}); }}
                          className="w-full text-center text-base sm:text-lg font-bold text-ink focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label="Increase weight by 0.5 kg"
                          onClick={() => {
                            const next = Math.min(WEIGHT_MAX_KG, parseFloat(((parseFloat(weight) || 0) + 0.5).toFixed(1)));
                            const v = String(next);
                            setWeight(v); setTouched(t => ({ ...t, weight: true })); revalidate({ weight: v });
                          }}
                          className="px-3.5 py-2.5 text-ink hover:bg-[var(--bg-alt)] text-xl font-bold transition-colors cursor-pointer"
                        >+</button>
                      </div>
                      {/* Weight presets */}
                      <div className="flex items-center gap-1.5 mt-2">
                        <span className="text-[11px] text-slate-500 font-medium">Presets:</span>
                        {['0.5', '2.5', '5.0', '10.0'].map(w => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => { setWeight(w); setTouched(t => ({ ...t, weight: true })); revalidate({ weight: w }); }}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                              weight === w
                                ? 'bg-brand text-white border-brand shadow-xs'
                                : 'bg-slate-100 hover:bg-blue-50 hover:border-blue-200 text-slate-700 border-slate-200'
                            }`}
                          >
                            {w} kg
                          </button>
                        ))}
                      </div>
                      <AnimatePresence>
                        {fieldErrors.weight && (
                          <motion.p
                            id="rate-weight-error" role="alert"
                            variants={fieldError} initial="hidden" animate="show" exit="hidden"
                            className="mt-1.5 text-xs font-bold text-red-600 flex items-center gap-1"
                          >
                            <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                            {fieldErrors.weight}
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Category */}
                    <div>
                      <label className="block text-xs sm:text-sm font-bold text-ink uppercase tracking-wider mb-1.5">
                        Shipment Type
                      </label>
                      <div className="relative">
                        <select
                          value={itemType}
                          onChange={e => setItemType(e.target.value)}
                          className="w-full border-2 border-hairline rounded-xl px-4 py-3 bg-white text-sm sm:text-base text-ink font-semibold appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-brand"
                        >
                          {ITEM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      </div>
                    </div>

                  </div>

                  {/* Optional Dimensions */}
                  <div className="border-t border-hairline pt-3">
                    <p className="text-xs font-bold text-ink mb-2 uppercase tracking-wider">
                      Dimensions (cm) <span className="font-normal text-ink-muted normal-case">(optional, for volumetric check)</span>
                    </p>
                    <div className="grid grid-cols-3 gap-2.5">
                      {([
                        { id: 'rate-length', key: 'length' as const, ph: 'L cm', val: length, set: setLength },
                        { id: 'rate-width',  key: 'width'  as const, ph: 'W cm', val: width,  set: setWidth  },
                        { id: 'rate-height', key: 'height' as const, ph: 'H cm', val: height, set: setHeight },
                      ]).map(f => (
                        <input
                          key={f.id}
                          id={f.id}
                          type="number" min={DIMENSION_MIN_CM} max={DIMENSION_MAX_CM} placeholder={f.ph}
                          inputMode="decimal"
                          aria-label={`${f.ph.replace(' cm', '')} in centimetres`}
                          aria-invalid={!!fieldErrors[f.key]}
                          value={f.val}
                          onChange={e => { f.set(e.target.value); revalidate({ [f.key]: e.target.value }); }}
                          onBlur={() => { setTouched(t => ({ ...t, [f.key]: true })); revalidate({}); }}
                          className={`border-2 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 transition-colors ${
                            fieldErrors[f.key] || fieldErrors.dimensions
                              ? 'border-red-400 focus:ring-red-400'
                              : 'border-hairline focus:ring-brand'
                          }`}
                        />
                      ))}
                    </div>
                    <AnimatePresence>
                      {(fieldErrors.length || fieldErrors.width || fieldErrors.height || fieldErrors.dimensions) && (
                        <motion.p
                          role="alert"
                          variants={fieldError} initial="hidden" animate="show" exit="hidden"
                          className="mt-1.5 text-xs font-bold text-red-600 flex items-center gap-1"
                        >
                          <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                          {fieldErrors.length || fieldErrors.width || fieldErrors.height || fieldErrors.dimensions}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Submit Button */}
                  {originCountry !== 'India' ? (
                    <Link
                      href="/contact"
                      className="w-full bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 py-4 rounded-full font-bold text-base flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg mt-3 tracking-wide"
                    >
                      <MessageSquare size={18} /> Get Custom Quote
                    </Link>
                  ) : (
                    <motion.button
                      type="submit"
                      disabled={loading}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-60 text-slate-950 py-4 rounded-full font-bold text-base flex items-center justify-center gap-2 transition-all shadow-lg hover:shadow-amber-500/25 mt-3 tracking-wide cursor-pointer"
                    >
                      {loading ? (
                        <><Loader2 size={18} className="animate-spin text-slate-950" /> Fetching Optimal Air Rates…</>
                      ) : (
                        <>
                          <Calculator size={18} className="text-slate-950" />
                          <span>Calculate Guaranteed Live Rates</span>
                          <span className="w-6 h-6 rounded-full bg-slate-950/15 flex items-center justify-center ml-1">
                            <ArrowRight size={14} className="text-slate-950" />
                          </span>
                        </>
                      )}
                    </motion.button>
                  )}

                </form>

                {error && (
                  <div className="mt-4 bg-red-950/80 text-red-200 border border-red-500/40 rounded-xl p-3 text-xs font-medium flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                </div>
              </div>
            </motion.div>

          </div>

        </div>
      </section>

      {/* ── SHIPPY SOFT CLOUD NETWORK METRICS BAR ──────── */}
      <section className="bg-[#030712] border-y border-blue-900/40 py-10 relative z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            
            <div className="p-1 rounded-2xl bg-gradient-to-b from-blue-500/25 to-transparent border border-blue-500/30">
              <div className="rounded-[calc(1rem-0.0625rem)] bg-slate-900/90 p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-400/30 flex items-center justify-center text-amber-400 shrink-0 shadow-xs">
                  <Plane size={24} />
                </div>
                <div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight flex items-baseline gap-0.5">
                    220<span className="text-amber-400 font-bold">+</span>
                  </div>
                  <div className="text-xs text-blue-200/70 font-medium">Global Gateways Active</div>
                </div>
              </div>
            </div>

            <div className="p-1 rounded-2xl bg-gradient-to-b from-amber-500/25 to-transparent border border-amber-500/30">
              <div className="rounded-[calc(1rem-0.0625rem)] bg-slate-900/90 p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 shadow-xs">
                  <Zap size={24} />
                </div>
                <div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight flex items-baseline gap-0.5">
                    &lt; 4<span className="text-amber-400 font-bold">ms</span>
                  </div>
                  <div className="text-xs text-blue-200/70 font-medium">Rate Engine Latency</div>
                </div>
              </div>
            </div>

            <div className="p-1 rounded-2xl bg-gradient-to-b from-blue-500/25 to-transparent border border-blue-500/30">
              <div className="rounded-[calc(1rem-0.0625rem)] bg-slate-900/90 p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-400/30 flex items-center justify-center text-amber-400 shrink-0 shadow-xs">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight flex items-baseline gap-0.5">
                    1.2<span className="text-amber-400 font-bold">M+</span>
                  </div>
                  <div className="text-xs text-blue-200/70 font-medium">Automated EDI Clearances</div>
                </div>
              </div>
            </div>

            <div className="p-1 rounded-2xl bg-gradient-to-b from-amber-500/25 to-transparent border border-amber-500/30">
              <div className="rounded-[calc(1rem-0.0625rem)] bg-slate-900/90 p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 shadow-xs">
                  <Star size={24} className="fill-amber-400 text-amber-400" />
                </div>
                <div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight flex items-baseline gap-0.5">
                    99.98<span className="text-amber-400 font-bold">%</span>
                  </div>
                  <div className="text-xs text-blue-200/70 font-medium">On-Time Carrier SLA</div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ── LIVE RATE CALCULATOR RESULTS ─────────────────────────────── */}
      {result && (
        <section id="rate-calculator-results" className="py-16 sm:py-20 bg-brand-light/40">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            
            {result.destination_postal_code && !isPostalVerified(result) && (
              <div role="status" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                {result.postal_verification_message || 'Enter a verified destination postal code for the final quote.'}
              </div>
            )}
            <div className="card flex items-center justify-between flex-wrap gap-3 p-5 rounded-2xl mb-8">
              <div className="flex items-center gap-3 text-sm sm:text-base flex-wrap">
                <span className="font-bold text-ink">Route: India → {result.destination_country}</span>
                <span className="text-slate-300">|</span>
                <span className="text-ink-soft font-medium">Actual: <strong>{result.actual_weight} kg</strong></span>
                <span className="text-slate-300">|</span>
                <span className="text-brand font-bold">Chargeable Billed Weight: {result.chargeable_weight} kg</span>
                {result.volumetric_weight > result.actual_weight && (
                  <span className="text-[var(--brand-dark)] text-xs sm:text-sm font-bold bg-[var(--brand-light)] px-2.5 py-0.5 rounded border border-[var(--brand-tint-border)]">
                    Volumetric Rule Applied ({result.volumetric_weight} kg)
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  setResult(null);
                  setTimeout(() => {
                    document.getElementById('rate-calculator')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 50);
                }}
                className="text-xs sm:text-sm font-bold text-brand hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw size={13} /> Modify Search
              </button>
            </div>

            <motion.div variants={fastStagger} initial="hidden" animate="show" className="space-y-4">
              {(() => {
                const quoteCandidates = (result.service_tiers && result.service_tiers.length > 0)
                  ? result.service_tiers
                  : (result.options || []);

                const seenQuoteKeys = new Set<string>();
                const quoteItems = quoteCandidates.filter((opt) => {
                  const serviceTier = (opt.service_tier || '').toUpperCase();
                  const displayTitle = opt.service_tier_title
                    || (serviceTier === 'EXPRESS' ? 'Express Priority'
                        : serviceTier === 'ECONOMY' ? 'Economy Saver'
                        : serviceTier === 'STANDARD' ? 'Standard Air'
                        : (opt.service_name && !opt.service_name.includes('PREMIUM_GROUND') ? opt.service_name : 'Universal Express'));
                  const key = `${displayTitle}__${serviceTier}`;
                  if (seenQuoteKeys.has(key)) return false;
                  seenQuoteKeys.add(key);
                  return true;
                });

                return quoteItems.map((opt, i) => {
                  const serviceTier = (opt.service_tier || '').toUpperCase();
                  const displayTitle = opt.service_tier_title
                    || (serviceTier === 'EXPRESS' ? 'Express Priority'
                        : serviceTier === 'ECONOMY' ? 'Economy Saver'
                        : serviceTier === 'STANDARD' ? 'Standard Air'
                        : (opt.service_name && !opt.service_name.includes('PREMIUM_GROUND') ? opt.service_name : 'Universal Express'));

                  const optionBadges: string[] = Array.isArray(opt.badges) ? opt.badges : [];
                  const isCheapest = optionBadges.includes('Best Value');

                  return (
                    <motion.div
                      key={i}
                      variants={staggerItem}
                      whileHover={{ y: -3 }}
                      className={`card rounded-xl p-6 transition-all ${
                        isCheapest ? 'ring-2 ring-brand' : ''
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <CourierLogo name={displayTitle} size={28} variant="mark" />
                            <span className="text-xs sm:text-sm font-bold px-3 py-1 rounded-lg border bg-slate-50 text-slate-900 border-slate-300">
                              {displayTitle}
                            </span>
                            {optionBadges.map((label) => (
                              <span
                                key={label}
                                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${label === 'Best Value' ? 'bg-blue-50 text-blue-900 border-blue-300' : 'bg-amber-50 text-amber-900 border-amber-300'}`}
                              >
                                {label}
                              </span>
                            ))}
                            
                          </div>
                          <p className="text-xs sm:text-sm text-ink-soft flex items-center gap-2 pt-1 font-medium">
                            <Clock size={15} className="text-brand" /> Transit Time: <strong className="text-ink">{opt.estimated_days}</strong>
                          </p>
                        </div>

                        <div className="w-full sm:w-auto text-left sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-hairline/60">
                          <div className="text-2xl sm:text-4xl font-extrabold text-ink tracking-tight">₹{opt.total.toLocaleString('en-IN')}</div>
                          <p className="text-xs text-gray-500 font-semibold mt-0.5">All-Inclusive with 18% GST</p>
                        </div>

                      </div>

                      <div className="mt-4 pt-4 border-t border-hairline flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs sm:text-sm text-ink-soft font-semibold">
                          <span>✓ Free Doorstep Pickup</span>
                          <span>✓ Vacuum Packaging</span>
                          <span>✓ Live WhatsApp Track</span>
                        </div>

                        <Link
                          href={`/book?service_tier=${encodeURIComponent(opt.service_tier || '')}&courier=${encodeURIComponent(displayTitle)}&service=${encodeURIComponent(displayTitle)}&country=${encodeURIComponent(result.destination_country)}&weight=${encodeURIComponent(weight)}&total=${opt.total}&itemType=${encodeURIComponent(itemType)}${destPostal.trim() ? `&postal=${encodeURIComponent(destPostal.trim())}` : ''}${length ? `&length=${encodeURIComponent(length)}` : ''}${width ? `&width=${encodeURIComponent(width)}` : ''}${height ? `&height=${encodeURIComponent(height)}` : ''}`}
                          className="w-full sm:w-auto justify-center bg-brand hover:bg-brand-dark text-white text-xs sm:text-sm font-bold px-6 py-3 rounded-xl transition-all shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap min-h-11"
                        >
                          Book {displayTitle} <ArrowRight size={16} className="shrink-0" />
                        </Link>
                      </div>

                    </motion.div>
                  );
                });
              })()}
            </motion.div>

          </div>
        </section>
      )}

      {/* ── INTERACTIVE LOGISTICS OPERATIONS CAROUSEL SECTION ──────────── */}
      <section className="section section-alt fx fx-mesh fx-edge-top">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-3xl mx-auto mb-7"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <h2 className="h2-section text-ink mb-3">
              Real-World Operations Gallery
            </h2>
            <p className="text-ink-soft text-sm">
              See how your parcel is processed from doorstep pickup to final airport customs dispatch.
            </p>
          </motion.div>

          {/* Carousel Slider Card */}
          <div className="bg-[var(--brand-surface-dark,#0A1A32)] rounded-3xl overflow-hidden shadow-2xl border border-blue-900/60 relative">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
              
              {/* Carousel Image Display */}
              <div className="lg:col-span-7 relative min-h-[340px] sm:min-h-[420px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentSlide}
                    initial={{ opacity: 0, scale: 1.05 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.5 }}
                    className="absolute inset-0"
                  >
                    <Image
                      src={CAROUSEL_SLIDES[currentSlide].image}
                      alt={CAROUSEL_SLIDES[currentSlide].title}
                      fill
                      sizes="(max-width: 1024px) 100vw, 58vw"
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent lg:hidden" />
                  </motion.div>
                </AnimatePresence>

                {/* Stage Tag Overlay */}
                <div className="glass-dark-strong absolute top-5 left-5 text-blue-200 text-xs font-medium px-3.5 py-1.5 rounded-full">
                  {CAROUSEL_SLIDES[currentSlide].tag}
                </div>
              </div>

              {/* Carousel Slide Copy & Navigation */}
              <div className="lg:col-span-5 p-8 flex flex-col justify-between text-white">
                <div>
                  <p className="text-xs font-medium uppercase tracking-widest text-yellow-400 mb-2">
                    {CAROUSEL_SLIDES[currentSlide].stage}
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-medium text-white mb-4 leading-tight">
                    {CAROUSEL_SLIDES[currentSlide].title}
                  </h3>
                  <p className="text-blue-100/80 text-sm leading-relaxed font-normal mb-6">
                    {CAROUSEL_SLIDES[currentSlide].desc}
                  </p>
                </div>

                {/* Slide Controls */}
                <div className="flex items-center justify-between border-t border-blue-900/80 pt-6 mt-4">
                  <div className="flex items-center gap-2">
                    {CAROUSEL_SLIDES.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setCurrentSlide(idx)}
                        aria-label={`Go to slide ${idx + 1}`}
                        aria-current={currentSlide === idx}
                        className="-my-4 flex h-10 items-center justify-center"
                      >
                        <span
                          className={`block h-2 rounded-full transition-all ${
                            currentSlide === idx ? 'w-8 bg-yellow-400' : 'w-2 bg-blue-900'
                          }`}
                        />
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentSlide(prev => (prev - 1 + CAROUSEL_SLIDES.length) % CAROUSEL_SLIDES.length)}
                      className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      onClick={() => setCurrentSlide(prev => (prev + 1) % CAROUSEL_SLIDES.length)}
                      className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronRight size={20} />
                    </button>
                  </div>
                </div>

              </div>

            </div>
          </div>

        </div>
      </section>

      {/* ── LOGISTICS SERVICES GRID WITH REAL UN SPLASH IMAGERY ──────────── */}
      <section className="section fx fx-dots">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-2xl mx-auto mb-8"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <h2 className="h2-section text-ink mb-2">
              Tailored for Students, Families &amp; Exporters
            </h2>
            <p className="text-ink-soft text-sm leading-relaxed">
              Whether sending university transcripts to the US or homemade snacks to the Gulf, we deliver with speed and care.
            </p>
          </motion.div>

          {/* Services Grid: Shippy Soft Asymmetric Bento Grid */}
          <motion.div
            variants={fastStagger}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6"
          >
            {dynamicServices.map((service: any, index: number) => {
              const isWide = index === 0 || index === 3;
              return (
                <motion.div
                  key={service.title}
                  variants={fadeUp}
                  whileHover={{ y: -6 }}
                  className={`card hover-lift rounded-3xl transition-all duration-300 flex flex-col justify-between overflow-hidden group border border-slate-200/80 shadow-xs hover:shadow-xl ${
                    isWide ? 'lg:col-span-7' : 'lg:col-span-5'
                  }`}
                >
                  <div>
                    <div className={`relative w-full overflow-hidden ${isWide ? 'h-52 sm:h-60' : 'h-48'}`}>
                      <Image
                        src={service.image}
                        alt={service.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                      <span className="absolute bottom-3 left-4 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-950 bg-amber-400 px-3 py-1 rounded-full shadow-sm">
                        {service.tag}
                      </span>
                    </div>

                    <div className="p-6">
                      <h3 className="text-lg sm:text-xl font-bold text-ink mb-2 group-hover:text-brand transition-colors font-display tracking-tight">
                        {service.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-ink-soft leading-relaxed mb-4 font-normal">
                        {service.desc}
                      </p>

                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4 border-t border-hairline pt-3">
                        {service.highlights.map((h: string, i: number) => (
                          <li key={i} className="flex items-center gap-2 text-xs text-ink-soft font-normal">
                            <CheckCircle2 size={14} className="text-amber-500 shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-2">
                    <Link
                      href={service.link}
                      className="inline-flex items-center justify-between w-full text-xs sm:text-sm font-semibold text-brand hover:text-blue-700 pt-3 border-t border-hairline transition-colors"
                    >
                      <span>Explore Rates &amp; Book</span>
                      <div className="w-7 h-7 rounded-full bg-blue-50 text-brand flex items-center justify-center group-hover:bg-brand group-hover:text-white transition-colors">
                        <ArrowRight size={14} />
                      </div>
                    </Link>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>

        </div>
      </section>

      {/* ── 4-STAGE CONNECTED LOGISTICS PIPELINE (Shippy Soft Circuit Architecture) ── */}
      <section className="bg-slate-950 text-white py-20 relative overflow-hidden border-y border-blue-900/50">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(37,99,235,0.25),rgba(255,255,255,0))] pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-900/40 border border-blue-500/30 text-amber-300 text-xs font-semibold mb-4">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>END-TO-END AUTOMATED CARGO LIFECYCLE</span>
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mb-4">
              High-Velocity Autonomous Pipeline
            </h2>
            <p className="text-blue-200/70 text-sm sm:text-base leading-relaxed">
              Every parcel moves through a mathematically optimized 4-stage supply chain corridor with zero paper bottlenecks.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 relative">
            
            {/* Step 1 */}
            <div className="p-1 rounded-[1.75rem] bg-gradient-to-b from-blue-500/30 via-slate-800/40 to-transparent border border-blue-500/30 relative group hover:border-amber-400/60 transition-all duration-300">
              <div className="rounded-[calc(1.75rem-0.25rem)] bg-slate-900/90 p-6 sm:p-7 h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-display text-2xl font-black text-amber-400 tracking-wider">01</span>
                    <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full bg-blue-950 border border-blue-800 text-blue-200">
                      Rate Engine
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mb-2">Algorithmic Rate Arbitrage</h3>
                  <p className="text-xs text-blue-200/70 leading-relaxed font-normal">
                    Proprietary rate matrix computes volumetric and carrier charges in sub-4ms across DHL, FedEx, UPS, and Aramex.
                  </p>
                </div>
                <div className="pt-5 mt-4 border-t border-white/10 flex items-center gap-2 text-xs text-amber-300 font-semibold">
                  <span>✓ Wholesale Discount Applied</span>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div className="p-1 rounded-[1.75rem] bg-gradient-to-b from-amber-500/30 via-slate-800/40 to-transparent border border-amber-500/30 relative group hover:border-amber-400/80 transition-all duration-300">
              <div className="rounded-[calc(1.75rem-0.25rem)] bg-slate-900/90 p-6 sm:p-7 h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-display text-2xl font-black text-amber-400 tracking-wider">02</span>
                    <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full bg-amber-950/60 border border-amber-800 text-amber-200">
                      Smart Pickup
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mb-2">Doorstep Geo-Dispatch</h3>
                  <p className="text-xs text-blue-200/70 leading-relaxed font-normal">
                    Certified logistics agent arrives within 45 minutes with calibrated digital scales and free industrial vacuum packaging.
                  </p>
                </div>
                <div className="pt-5 mt-4 border-t border-white/10 flex items-center gap-2 text-xs text-amber-300 font-semibold">
                  <span>✓ Tamper-Evident Seals</span>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="p-1 rounded-[1.75rem] bg-gradient-to-b from-blue-500/30 via-slate-800/40 to-transparent border border-blue-500/30 relative group hover:border-amber-400/60 transition-all duration-300">
              <div className="rounded-[calc(1.75rem-0.25rem)] bg-slate-900/90 p-6 sm:p-7 h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-display text-2xl font-black text-amber-400 tracking-wider">03</span>
                    <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full bg-blue-950 border border-blue-800 text-blue-200">
                      EDI Clearance
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mb-2">Automated Customs CSB-V</h3>
                  <p className="text-xs text-blue-200/70 leading-relaxed font-normal">
                    AI engine classifies HS codes, generates commercial export invoices, and pre-clears regulatory documentation before takeoff.
                  </p>
                </div>
                <div className="pt-5 mt-4 border-t border-white/10 flex items-center gap-2 text-xs text-amber-300 font-semibold">
                  <span>✓ 100% Paperless EDI</span>
                </div>
              </div>
            </div>

            {/* Step 4 */}
            <div className="p-1 rounded-[1.75rem] bg-gradient-to-b from-amber-500/30 via-slate-800/40 to-transparent border border-amber-500/30 relative group hover:border-amber-400/80 transition-all duration-300">
              <div className="rounded-[calc(1.75rem-0.25rem)] bg-slate-900/90 p-6 sm:p-7 h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-display text-2xl font-black text-amber-400 tracking-wider">04</span>
                    <span className="text-[10px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full bg-amber-950/60 border border-amber-800 text-amber-200">
                      Air Express
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mb-2">Direct Flight Uplift</h3>
                  <p className="text-xs text-blue-200/70 leading-relaxed font-normal">
                    Direct night cargo flights out of BOM, BLR, MAA, and DEL. Live satellite telemetry and final door-to-door delivery.
                  </p>
                </div>
                <div className="pt-5 mt-4 border-t border-white/10 flex items-center gap-2 text-xs text-amber-300 font-semibold">
                  <span>✓ Live WhatsApp &amp; SMS Ping</span>
                </div>
              </div>
            </div>

          </div>

        </div>
      </section>

      {/* ── COUNTRY HUBS & CUSTOMS GUIDE SECTION ───────────────────── */}
      <section className="section section-alt fx fx-mesh-alt fx-edge-top">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            className="text-center max-w-2xl mx-auto mb-8"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <h2 className="h2-section text-ink mb-3">
              Popular Shipping Routes &amp; Customs Rules
            </h2>
            <p className="text-ink-soft text-sm">
              Explore country-specific permitted items, strict prohibitions, de minimis duty exemptions, and official customs requirements.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Country Selector Tabs */}
            <div className="lg:col-span-4 space-y-2.5">
              {COUNTRY_HUBS.map((hub, idx) => (
                <button
                  key={hub.country}
                  onClick={() => setActiveHubIndex(idx)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between ${
                    activeHubIndex === idx
                      ? 'border-brand bg-brand-light text-brand font-medium shadow-sm'
                      : 'border-hairline bg-white text-ink hover:border-brand/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <CountryFlag code={hub.code} country={hub.country} size="md" className="shadow-xs" />
                    <div>
                      <p className="text-sm font-medium text-ink">{hub.country}</p>
                      <p className="text-[11px] font-normal text-ink-soft">Transit: {hub.transit}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-medium text-brand">From {hub.starting}</span>
                    <span className="block text-[10px] text-ink-soft font-normal">{hub.code}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Active Hub Card Details */}
            <div className="lg:col-span-8 bg-[var(--bg-alt)] border border-hairline rounded-3xl p-6 sm:p-8 shadow-xs">
              {(() => {
                const hub = COUNTRY_HUBS[activeHubIndex];
                return (
                  <div className="space-y-6">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-hairline">
                      <div className="flex min-w-0 items-center gap-3.5 flex-1">
                        <CountryFlag code={hub.code} country={hub.country} size="xl" className="shadow-sm rounded-xl shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-xl sm:text-2xl font-medium text-ink tracking-tight">{hub.country} Express Route</h3>
                            <span className="text-[11px] font-medium bg-brand/10 text-brand px-2 py-0.5 rounded-md shrink-0">
                              {hub.transit}
                            </span>
                          </div>
                          <p className="text-xs text-ink-soft font-normal mt-1">
                            Direct Express Carriers: <strong className="text-ink">{hub.carrier}</strong>
                          </p>
                        </div>
                      </div>
                      
                      <div className="shrink-0 flex items-center justify-between sm:flex-col sm:items-end bg-white/70 sm:bg-transparent p-3 sm:p-0 rounded-xl sm:rounded-none border sm:border-0 border-hairline gap-1">
                        <div className="sm:text-right">
                          <span className="text-[11px] text-ink-soft font-normal block">Starting Tariff</span>
                          <p className="text-2xl sm:text-3xl font-medium text-brand leading-tight">{hub.starting}</p>
                        </div>
                        <span className="text-[10px] text-blue-800 font-medium bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200 inline-block">
                          {hub.deMinimis}
                        </span>
                      </div>
                    </div>

                    {/* Permitted vs Customs Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      
                      {/* Permitted Items Box */}
                      <div className="card p-5 rounded-2xl flex flex-col justify-between space-y-3">
                        <div>
                          <h4 className="text-xs font-medium text-brand uppercase tracking-wider mb-3 flex items-center gap-1.5">
                            <CheckCircle2 size={15} className="text-brand" /> Permitted Courier Items
                          </h4>
                          <div className="space-y-2.5">
                            {hub.permittedCategories.map((cat, i) => (
                              <div key={i} className="text-xs text-ink-soft leading-relaxed">
                                <span className="font-medium text-ink text-[11px] block text-brand-dark">
                                  • {cat.title}
                                </span>
                                <span className="text-[11px] text-ink-soft block pl-2 font-normal">
                                  {cat.items}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-hairline/80 flex items-center gap-1.5 text-[11px] text-blue-800 font-normal bg-blue-50/70 p-2 rounded-lg">
                          <Sparkles size={13} className="shrink-0 text-brand" />
                          <span>Free vacuum packing &amp; packaging assistance included</span>
                        </div>
                      </div>

                      {/* Customs Requirements Box */}
                      <div className="card p-5 rounded-2xl flex flex-col justify-between space-y-3">
                        <div>
                          <h4 className="text-xs font-medium text-[var(--brand-dark)] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                            <Shield size={15} className="text-[var(--brand-dark)]" /> Customs &amp; Tax Guidelines
                          </h4>
                          
                          <div className="space-y-2.5 text-xs text-ink-soft leading-relaxed">
                            <div className="bg-white/80 p-2.5 rounded-lg border border-hairline">
                              <span className="font-medium text-ink text-[11px] block">
                                Duty &amp; Tax Threshold:
                              </span>
                              <p className="text-[11px] text-ink-soft font-normal mt-0.5">
                                {hub.customsDutyTax}
                              </p>
                            </div>

                            <div>
                              <span className="font-medium text-ink text-[11px] block mb-1">
                                Regulatory Compliance:
                              </span>
                              <ul className="space-y-1.5 pl-1">
                                {hub.customsRegulations.map((reg, i) => (
                                  <li key={i} className="text-[11px] text-ink-soft flex items-start gap-1.5">
                                    <FileCheck size={12} className="shrink-0 text-brand mt-0.5" />
                                    <span>{reg}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-hairline/80 flex items-center gap-1.5 text-[11px] text-brand font-medium bg-brand-light/70 p-2 rounded-lg">
                          <ShieldCheck size={13} className="shrink-0" />
                          <span>{hub.documentation}</span>
                        </div>
                      </div>
                    </div>

                    {/* Prohibited Alert Notice */}
                    <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-medium block text-amber-950 text-[11px] mb-0.5">Customs Restrictions Notice ({hub.country}):</span>
                        <p className="text-[11px] text-amber-800 leading-relaxed font-normal">
                          {hub.prohibitedNotice}
                        </p>
                      </div>
                    </div>

                    {/* CTA Card */}
                    <div className="card flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-white border border-hairline">
                      <div className="text-xs text-ink-soft font-normal">
                        Ready to send a parcel to <strong className="text-ink">{hub.country}</strong>?
                      </div>
                      <button
                        onClick={() => {
                          setCountry(hub.country);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="bg-brand hover:bg-brand-dark text-white text-xs font-medium px-4 py-2.5 rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-sm"
                      >
                        Calculate {hub.country} Rate <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

          </div>

        </div>
      </section>

      {/* ── CUSTOMER REVIEWS ────────────────────────────────────────── */}
      <section className="section fx fx-weave">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">

          <div className="text-center mb-8">
            <h2 className="h2-section text-ink mb-3">
              Trusted by 50,000+ Shippers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {dynamicTestimonials.map((rev: any, i: number) => (
              <div key={i} className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-1 text-amber-400 mb-3">
                    {[...Array(rev.rating)].map((_, idx) => (
                      <Star key={idx} size={15} fill="currentColor" />
                    ))}
                  </div>
                  <p className="text-xs sm:text-sm text-ink-soft leading-relaxed italic mb-4 font-normal">
                    &ldquo;{rev.text}&rdquo;
                  </p>
                </div>
                <div className="border-t border-hairline pt-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-ink">{rev.name}</p>
                    <p className="text-[11px] text-brand font-semibold">{rev.location}</p>
                  </div>
                  <span className="text-[10px] text-gray-400 font-medium">{rev.date}</span>
                </div>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ── FAQ ACCORDION ───────────────────────────────────────────── */}
      <section className="section section-alt fx fx-mesh fx-glow-top fx-edge-top">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">

          <div className="text-center mb-8">
            <h2 className="h2-section text-ink mb-2">
              Frequently Asked Questions
            </h2>
            <p className="text-ink-soft text-sm">Everything you need to know about tariffs, pickup, and customs.</p>
          </div>

          <div className="space-y-3">
            {dynamicFaq.map((faq: any, i: number) => (
              <div key={i} className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs">
                <button
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full flex items-center justify-between p-5 text-left font-semibold text-sm text-ink hover:bg-slate-50 transition-colors"
                >
                  <span>{faq.q}</span>
                  <ChevronDown size={16} className={`text-brand transition-transform ${openFaq === i ? 'rotate-180 text-amber-500' : ''}`} />
                </button>
                {openFaq === i && (
                  <div className="p-5 pt-0 text-xs sm:text-sm text-ink-soft leading-relaxed border-t border-hairline bg-slate-50/50">
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>

        </div>
      </section>

      <Footer />
    </div>
  );
}
