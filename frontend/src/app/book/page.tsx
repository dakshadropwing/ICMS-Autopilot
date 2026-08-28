'use client';

import React, { useState, Suspense, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Loader2, Check, ChevronRight, User, MapPin, CreditCard, ArrowLeft, Package, Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import WhatsAppButton from '@/components/WhatsAppButton';
import { motion, AnimatePresence } from 'framer-motion';
import { addressesApi, AddressOut, couponsApi, CouponValidateResponse, shipmentsApi, pricingApi } from '@/lib/api';
import { Tag } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const TIME_SLOTS = [
  { label: '9 AM – 12 PM', tag: 'Morning' },
  { label: '12 PM – 3 PM', tag: 'Afternoon' },
  { label: '3 PM – 6 PM',  tag: 'Evening' },
];

// ─── Shared Styles ────────────────────────────────────────────────────────
const INPUT = "w-full border-2 border-[#CBD2CB] rounded-2xl px-5 py-4 text-base font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] placeholder-gray-400 transition-all shadow-sm";
const LABEL = "block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2.5";

// ─── Order Summary Sidebar ─────────────────────────────────────────────────────

function OrderSummary({ country, courier, itemType, total, days }: {
  country: string; courier: string; itemType: string; total: number; days: string;
}) {
  const [promoCode, setPromoCode] = useState('');
  const [validating, setValidating] = useState(false);
  const [discountInfo, setDiscountInfo] = useState<CouponValidateResponse | null>(null);
  const [promoError, setPromoError] = useState('');

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setValidating(true);
    setPromoError('');
    try {
      const res = await couponsApi.validate({
        code: promoCode.trim(),
        order_amount: total,
      });
      if (res.valid) {
        setDiscountInfo(res);
      } else {
        setDiscountInfo(null);
        setPromoError(res.message);
      }
    } catch (err: any) {
      setPromoError(err.message || 'Failed to validate promo code.');
    } finally {
      setValidating(false);
    }
  };

  const payable = discountInfo?.valid ? discountInfo.final_amount : total;

  return (
    <div className="bg-white rounded-3xl p-8 shadow-[var(--shadow-elevated)] border border-gray-100 sticky top-24">
      <h3 className="text-[11px] font-semibold text-[#9CA39C] uppercase tracking-widest mb-6">Booking Summary</h3>

      <div className="flex items-center gap-3 mb-2">
        <span className="text-base font-bold text-[#171A17]">India</span>
        <ChevronRight size={16} className="text-[#9CA39C]" strokeWidth={3} />
        <span className="text-base font-bold text-[#171A17]">{country}</span>
      </div>
      
      {(itemType || courier) && (
        <p className="text-sm font-semibold text-[#565C56] mb-5">
          {itemType}{itemType && courier ? ' · ' : ''}{courier}
        </p>
      )}

      {days && (
        <div className="flex items-center gap-2 bg-[#EAF5EB] rounded-xl px-4 py-2.5 mb-6">
          <Clock size={16} className="text-[#2C6E35]" strokeWidth={2.5} />
          <span className="text-xs font-semibold text-[#2C6E35]">Estimated: {days}</span>
        </div>
      )}

      {/* Promo Code Input */}
      <div className="mb-6 pt-4 border-t border-gray-100">
        <form onSubmit={handleApplyPromo} className="flex gap-2">
          <div className="relative flex-1">
            <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Promo Code"
              value={promoCode}
              onChange={e => setPromoCode(e.target.value.toUpperCase())}
              className="w-full pl-9 pr-3 py-2 border-2 border-gray-200 rounded-xl text-xs font-mono font-bold uppercase focus:border-[#2C6E35] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={validating || !promoCode.trim()}
            className="px-3 py-2 bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all"
          >
            {validating ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
          </button>
        </form>
        {promoError && <p className="text-xs text-red-600 font-semibold mt-2">{promoError}</p>}
        {discountInfo?.valid && (
          <p className="text-xs text-[#2C6E35] font-semibold mt-2">
            🎉 {discountInfo.message} (-₹{discountInfo.discount_amount.toLocaleString('en-IN')})
          </p>
        )}
      </div>

      <div className="space-y-3 pt-2">
        <div className="flex justify-between text-sm">
          <span className="text-[#565C56]">Shipping charge</span>
          <span className="font-bold text-[#171A17]">₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
        {discountInfo?.valid && (
          <div className="flex justify-between text-sm text-[#2C6E35] font-semibold">
            <span>Discount ({discountInfo.code})</span>
            <span>-₹{discountInfo.discount_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        )}
        <div className="flex justify-between text-lg font-bold border-t border-gray-100 pt-4">
          <span className="text-[#171A17]">TOTAL PAYABLE</span>
          <span className="text-[#2C6E35]">₹{payable.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
      </div>

      <div className="mt-6 pt-5 border-t border-gray-100 space-y-2.5">
        {[
          '100% Secure & Encrypted Payment', 
          'Real-time Live Tracking', 
          'Free Door-to-Door Pickup'
        ].map(t => (
          <div key={t} className="flex items-center gap-2.5 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">
            <ShieldCheck size={14} className="text-[#2C6E35] shrink-0" strokeWidth={2.5} />
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Step Indicator ────────────────────────────────────────────────────────────

const STEPS = [
  { label: 'Sender', Icon: User },
  { label: 'Receiver', Icon: MapPin },
  { label: 'Payment', Icon: CreditCard },
];

function StepBar({ currentStep }: { currentStep: number }) {
  return (
    <div className="bg-white/90 backdrop-blur-md border-b border-gray-100 pt-8 pb-4 sticky top-[66px] z-40 shadow-sm">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between sm:justify-start">
          {STEPS.map((step, i) => {
            const num = i + 1;
            const done = num < currentStep;
            const active = num === currentStep;
            return (
              <React.Fragment key={step.label}>
                <div className="flex items-center gap-3">
                  <motion.div 
                    initial={false}
                    animate={{ 
                      scale: active ? 1.1 : 1,
                      backgroundColor: done ? '#2C6E35' : active ? '#1A4A22' : '#F9FBF9',
                      borderColor: done || active ? 'transparent' : '#CBD2CB'
                    }}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold transition-all border-2 ${
                      done || active ? 'text-white' : 'text-gray-400'
                    } ${active ? 'shadow-lg shadow-green-900/20' : ''}`}
                  >
                    {done ? <Check size={20} strokeWidth={3} /> : num}
                  </motion.div>
                  <span className={`text-base font-bold tracking-wide hidden sm:block ${
                    active ? 'text-[#171A17]' : done ? 'text-[#2C6E35]' : 'text-gray-400'
                  }`}>
                    {step.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-1 mx-4 sm:mx-6 rounded-full transition-colors ${
                    i + 1 < currentStep ? 'bg-[#2C6E35]' : 'bg-gray-100'
                  }`} />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Section Card Wrapper ──────────────────────────────────────────────────────

function SectionCard({ title, subtitle, icon: Icon, children }: {
  title: string; subtitle: string; icon: React.ElementType; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-[var(--shadow-card)] mb-6">
      <div className="flex items-center gap-3.5 mb-6 pb-4 border-b border-gray-100">
        <div className="w-10 h-10 rounded-xl bg-[#EAF5EB] flex items-center justify-center text-[#2C6E35] shrink-0">
          <Icon size={20} strokeWidth={2.5} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">{title}</h2>
          <p className="text-xs text-[#6B716B] mt-0.5">{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

// ─── Main Book Content ─────────────────────────────────────────────────────────

function BookContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { isLoggedIn, user } = useAuth();

  const planParam = params.get('plan') ?? '';
  const courierParam = params.get('courier') ?? 'DHL Express';
  const serviceParam = params.get('service') ?? '';
  const countryParam = params.get('country') ?? 'United States';
  const weightParam = parseFloat(params.get('weight') ?? '2');
  const totalParam = parseFloat(params.get('total') ?? '0');
  const daysParam = params.get('days') ?? '';
  const itemTypeParam = params.get('itemType') ?? '';

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [totalPrice, setTotalPrice] = useState<number>(totalParam);
  const [days, setDays] = useState<string>(daysParam);

  // Saved addresses list
  const [savedAddresses, setSavedAddresses] = useState<AddressOut[]>([]);

  useEffect(() => {
    if (totalParam > 0) {
      setTotalPrice(totalParam);
      setDays(daysParam);
      return;
    }
    // Calculate live quote if price was not passed in URL
    pricingApi.calculate({
      destination_country: countryParam,
      actual_weight: weightParam || 2,
      category: itemTypeParam || 'Document & Parcels',
    }).then(res => {
      if (res.options && res.options.length > 0) {
        const found = res.options.find(o => o.courier_name.toLowerCase() === courierParam.toLowerCase()) || res.options[0];
        setTotalPrice(found.total);
        setDays(found.estimated_days);
      }
    }).catch(() => {});
  }, [countryParam, weightParam, courierParam, itemTypeParam, totalParam, daysParam]);

  const [sender, setSender] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    pincode: '',
    address1: '',
    address2: '',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pickup_date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    pickup_slot: TIME_SLOTS[0].label,
  });

  const [receiver, setReceiver] = useState({
    full_name: '', phone: '', email: '', address: '', city: '', state: '', postal_code: '',
  });

  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [upiId, setUpiId] = useState('');

  const setS = (k: string, v: string) => setSender(f => ({ ...f, [k]: v }));
  const setR = (k: string, v: string) => setReceiver(f => ({ ...f, [k]: v }));

  const handleSenderNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) { router.push('/login'); return; }
    setStep(2);
    window.scrollTo(0, 0);
  };

  const handleReceiverNext = (e: React.FormEvent) => {
    e.preventDefault();
    setStep(3);
    window.scrollTo(0, 0);
  };

  const handlePayAndBook = async () => {
    setSubmitting(true); setError('');
    try {
      const data = await shipmentsApi.create({
        sender_name: sender.full_name,
        sender_phone: sender.phone,
        sender_email: sender.email,
        sender_address: `${sender.address1}${sender.address2 ? ', ' + sender.address2 : ''}`,
        sender_pincode: sender.pincode,
        sender_city: sender.city || 'Chennai',
        sender_state: sender.state || 'Tamil Nadu',
        receiver_name: receiver.full_name,
        receiver_phone: receiver.phone,
        receiver_address: `${receiver.address}, ${receiver.city}`,
        receiver_city: receiver.city,
        receiver_country: countryParam,
        actual_weight: weightParam || 2,
        category: itemTypeParam || 'Document & Parcels',
        courier_name: courierParam,
        service_name: serviceParam || undefined,
        total_price: totalPrice,
        pickup_date: sender.pickup_date,
        pickup_slot: sender.pickup_slot,
      });
      // Redirect to payment page — Razorpay checkout
      router.push(`/pay/${data.id}`);
    } catch (e: any) {
      setError(e.message || 'Booking failed');
    } finally { setSubmitting(false); }
  };

  const payBtn = (
    <button
      onClick={handlePayAndBook}
      disabled={submitting}
      className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 disabled:cursor-not-allowed text-white py-4 rounded-xl font-bold text-base flex items-center justify-center gap-2 transition-all shadow-lg hover:shadow-xl mt-4"
    >
      {submitting ? <Loader2 size={18} className="animate-spin" /> : <CreditCard size={18} />}
      {submitting ? 'Creating Booking & Opening Payment…' : `Confirm & Pay ₹${(totalPrice || totalParam).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
    </button>
  );

  return (
    <div className="min-h-screen bg-white">
      <WhatsAppButton />
      <StepBar currentStep={step} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">

        {!isLoggedIn && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 bg-amber-50 border-2 border-amber-200 text-amber-900 rounded-2xl p-5 flex items-start gap-3 shadow-sm">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-600" strokeWidth={2.5} />
            <div>
              <p className="font-bold text-sm">Action Required: Authentication</p>
              <p className="text-sm font-medium mt-1">
                You need to <Link href="/login" className="font-bold underline decoration-2 underline-offset-2">sign in</Link> or <Link href="/register" className="font-bold underline decoration-2 underline-offset-2">create a free account</Link> to complete this booking securely.
              </p>
            </div>
          </motion.div>
        )}

        {error && (
          <div className="mb-8 bg-red-50 border-2 border-red-200 text-red-800 rounded-2xl p-5 text-sm font-bold flex items-start gap-3">
            <ShieldCheck size={20} className="text-red-600 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">
          <div className="lg:col-span-2">
            
            <AnimatePresence mode="wait">
              {/* ── STEP 1: SENDER ──────────────────────────────────────────── */}
              {step === 1 && (
                <form key="step1" onSubmit={handleSenderNext}>
                  <SectionCard title="Sender Details" subtitle="Where should we pick up your package?" icon={User}>
                    <div className="space-y-6">

                      {/* Saved Addresses quick-selector */}
                      {savedAddresses.length > 0 && (
                        <div className="bg-[#EAF5EB]/50 border border-[#2C6E35]/20 rounded-2xl p-4">
                          <label className="block text-[11px] font-bold text-[#2C6E35] uppercase tracking-wider mb-2">
                            Quick-Fill from Saved Addresses
                          </label>
                          <div className="flex flex-wrap gap-2">
                            {savedAddresses.map(addr => (
                              <button
                                key={addr.id}
                                type="button"
                                onClick={() => {
                                  setSender(s => ({
                                    ...s,
                                    full_name: addr.full_name,
                                    phone: addr.phone || s.phone,
                                    address1: addr.address_line1,
                                    city: addr.city,
                                    state: addr.state || s.state,
                                    pincode: addr.pincode || s.pincode,
                                  }));
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-[#171A17] hover:bg-[#2C6E35] hover:text-white border border-gray-200 transition-all shadow-sm"
                              >
                                <MapPin size={13} className="text-[#2C6E35]" />
                                {addr.label || addr.city} ({addr.full_name})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Full Name *</label>
                          <input required value={sender.full_name} onChange={e => setS('full_name', e.target.value)} className={INPUT} placeholder="Your full name" />
                        </div>
                        <div>
                          <label className={LABEL}>Mobile Number *</label>
                          <div className="flex shadow-sm rounded-xl">
                            <span className="border-2 border-r-0 border-[#CBD2CB] bg-[#EAF5EB] px-4 py-3.5 text-sm rounded-l-xl text-[#2C6E35] font-bold">+91</span>
                            <input required value={sender.phone} onChange={e => setS('phone', e.target.value)} className="flex-1 border-2 border-[#CBD2CB] rounded-r-xl px-4 py-3.5 text-sm font-bold bg-[#F9FBF9] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35]" placeholder="10-digit mobile" />
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Email <span className="text-gray-400 font-semibold normal-case tracking-normal">(optional)</span></label>
                          <input type="email" value={sender.email} onChange={e => setS('email', e.target.value)} className={INPUT} placeholder="email@example.com" />
                        </div>
                        <div>
                          <label className={LABEL}>Pickup Pincode *</label>
                          <input required value={sender.pincode} onChange={e => setS('pincode', e.target.value)} className={INPUT} placeholder="6-digit pincode" maxLength={6} />
                        </div>
                      </div>
                      <div>
                        <label className={LABEL}>Address Line 1 *</label>
                        <input required value={sender.address1} onChange={e => setS('address1', e.target.value)} className={INPUT} placeholder="House no., Building, Street" />
                      </div>
                      <div>
                        <label className={LABEL}>Address Line 2 <span className="text-gray-400 font-semibold normal-case tracking-normal">(optional)</span></label>
                        <input value={sender.address2} onChange={e => setS('address2', e.target.value)} className={INPUT} placeholder="Area, Locality" />
                      </div>
                      <div className="grid grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>City *</label>
                          <input required value={sender.city} onChange={e => setS('city', e.target.value)} className={INPUT} placeholder="e.g. Chennai" />
                        </div>
                        <div>
                          <label className={LABEL}>State *</label>
                          <input required value={sender.state} onChange={e => setS('state', e.target.value)} className={INPUT} placeholder="e.g. Tamil Nadu" />
                        </div>
                      </div>

                      {/* Pickup Schedule */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t-2 border-dashed border-gray-100 mt-2">
                        <div>
                          <label className={LABEL}>Pickup Date *</label>
                          <input
                            required type="date"
                            value={sender.pickup_date}
                            min={new Date().toISOString().split('T')[0]}
                            onChange={e => setS('pickup_date', e.target.value)}
                            className={INPUT}
                          />
                        </div>
                        <div>
                          <label className={LABEL}>Preferred Time Slot *</label>
                          <div className="flex gap-2">
                            {TIME_SLOTS.map(slot => (
                              <button
                                key={slot.label} type="button"
                                onClick={() => setS('pickup_slot', slot.label)}
                                className={`flex-1 py-3 rounded-xl text-xs font-bold border-2 transition-all ${
                                  sender.pickup_slot === slot.label
                                    ? 'border-[#2C6E35] bg-[#2C6E35] text-white shadow-md'
                                    : 'border-[#CBD2CB] text-[#565C56] hover:border-[#2C6E35] bg-[#F9FBF9]'
                                }`}
                              >
                                {slot.tag}
                              </button>
                            ))}
                          </div>
                          <p className="text-[10px] font-bold text-gray-400 mt-2 uppercase tracking-wider">{sender.pickup_slot}</p>
                        </div>
                      </div>
                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <Link href="/customise" className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Calculator
                    </Link>
                    <button type="submit" className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl">
                      Next Step <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 2: RECEIVER ────────────────────────────────────────── */}
              {step === 2 && (
                <form key="step2" onSubmit={handleReceiverNext}>
                  <SectionCard title="Receiver Details" subtitle="Where should we deliver your package?" icon={MapPin}>
                    <div className="space-y-6">
                      <div>
                        <label className={LABEL}>Full Name *</label>
                        <input required value={receiver.full_name} onChange={e => setR('full_name', e.target.value)} className={INPUT} placeholder="Receiver's full name" />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Mobile Number *</label>
                          <input required value={receiver.phone} onChange={e => setR('phone', e.target.value)} className={INPUT} placeholder="International format e.g. +1..." />
                        </div>
                        <div>
                          <label className={LABEL}>Email <span className="text-gray-400 font-semibold normal-case tracking-normal">(optional)</span></label>
                          <input type="email" value={receiver.email} onChange={e => setR('email', e.target.value)} className={INPUT} placeholder="receiver@example.com" />
                        </div>
                      </div>
                      <div>
                        <label className={LABEL}>Delivery Address *</label>
                        <textarea
                          required value={receiver.address}
                          onChange={e => setR('address', e.target.value)}
                          rows={3}
                          className="w-full border-2 border-[#CBD2CB] rounded-xl px-4 py-3.5 text-sm font-bold text-[#171A17] bg-[#F9FBF9] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] placeholder-gray-400 transition-all resize-none"
                          placeholder="Full delivery address — apartment, street, area"
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label className={LABEL}>City *</label>
                          <input required value={receiver.city} onChange={e => setR('city', e.target.value)} className={INPUT} placeholder="City" />
                        </div>
                        <div>
                          <label className={LABEL}>State / Province *</label>
                          <input required value={receiver.state} onChange={e => setR('state', e.target.value)} className={INPUT} placeholder="State or Province" />
                        </div>
                        <div>
                          <label className={LABEL}>Postal / ZIP Code *</label>
                          <input required value={receiver.postal_code} onChange={e => setR('postal_code', e.target.value)} className={INPUT} placeholder="ZIP Code" />
                        </div>
                      </div>
                      <div className="flex items-center justify-center gap-3 bg-[#171A17] text-white rounded-xl p-4 text-sm font-bold shadow-md">
                        <Package size={18} className="text-[#84E184]" />
                        Shipping destination: <span className="text-[#84E184]">{countryParam}</span>
                      </div>
                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button type="button" onClick={() => setStep(1)} className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Previous Step
                    </button>
                    <button type="submit" className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl">
                      Proceed to Payment <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 3: PAYMENT ─────────────────────────────────────────── */}
              {step === 3 && (
                <div key="step3">
                  <SectionCard title="Secure Checkout" subtitle="Your payment is 256-bit encrypted and completely secure." icon={CreditCard}>
                    
                    <div className="flex gap-3 mb-8 bg-[#F9FBF9] p-2 rounded-2xl border border-gray-100">
                      {[
                        { id: 'UPI',  label: 'UPI' },
                        { id: 'CARD', label: 'Card' },
                        { id: 'NET',  label: 'Net Banking' },
                      ].map(m => (
                        <button
                          key={m.id}
                          onClick={() => setPaymentMethod(m.id)}
                          className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
                            paymentMethod === m.id
                              ? 'bg-white text-[#2C6E35] shadow-sm border border-gray-100'
                              : 'text-gray-500 hover:bg-gray-100'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {paymentMethod === 'UPI' && (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                        <div>
                          <label className={LABEL}>UPI ID *</label>
                          <input
                            value={upiId}
                            onChange={e => setUpiId(e.target.value)}
                            placeholder="yourname@upi"
                            className={INPUT}
                          />
                        </div>
                        {payBtn}
                      </motion.div>
                    )}

                    {paymentMethod === 'CARD' && (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
                        <div>
                          <label className={LABEL}>Card Number *</label>
                          <input placeholder="1234 5678 9012 3456" className={INPUT} />
                        </div>
                        <div className="grid grid-cols-2 gap-5">
                          <div>
                            <label className={LABEL}>Expiry (MM/YY) *</label>
                            <input placeholder="MM / YY" className={INPUT} />
                          </div>
                          <div>
                            <label className={LABEL}>CVV *</label>
                            <input placeholder="•••" type="password" maxLength={4} className={INPUT} />
                          </div>
                        </div>
                        {payBtn}
                      </motion.div>
                    )}

                    {paymentMethod === 'NET' && (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                        <div>
                          <label className={LABEL}>Select Bank *</label>
                          <select className={INPUT}>
                            <option value="">Choose your bank</option>
                            {['SBI', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra'].map(b => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </select>
                        </div>
                        {payBtn}
                      </motion.div>
                    )}
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button onClick={() => setStep(2)} className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Previous Step
                    </button>
                  </div>
                </div>
              )}
            </AnimatePresence>
          </div>

          <div className="lg:col-span-1">
            <OrderSummary
              country={countryParam}
              courier={courierParam}
              itemType={itemTypeParam || planParam}
              total={totalPrice || totalParam}
              days={days || daysParam}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 size={32} className="animate-spin text-[#2C6E35]" />
      </div>
    }>
      <BookContent />
    </Suspense>
  );
}
