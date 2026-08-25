'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Loader2, Check, ChevronRight, User, MapPin, CreditCard, ArrowLeft, Package, Clock, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import WhatsAppButton from '@/components/WhatsAppButton';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

const TIME_SLOTS = [
  { label: '9 AM – 12 PM',  tag: 'Morning' },
  { label: '12 PM – 3 PM', tag: 'Afternoon' },
  { label: '3 PM – 6 PM',  tag: 'Evening' },
];

// ─── Shared input style ────────────────────────────────────────────────────────

const INPUT = "w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm text-[#171A17] bg-[#F8FAF8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent placeholder-[#9CA39C] transition-colors";
const LABEL = "block text-xs font-bold text-[#6B716B] uppercase tracking-wider mb-1.5";

// ─── Order Summary sidebar ─────────────────────────────────────────────────────

function OrderSummary({ country, courier, itemType, total, days }: {
  country: string; courier: string; itemType: string; total: number; days: string;
}) {
  return (
    <div className="bg-white border border-[#E5E8E5] rounded-2xl p-5 sticky top-24 shadow-sm">
      <h3 className="text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-4">Order Summary</h3>

      {/* Route */}
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm font-bold text-[#171A17]">India</span>
        <ChevronRight size={14} className="text-[#9CA39C]" />
        <span className="text-sm font-bold text-[#171A17]">{country}</span>
      </div>
      {(itemType || courier) && (
        <p className="text-xs text-[#9CA39C] mb-4">
          {itemType}{itemType && courier ? ' · ' : ''}{courier}
        </p>
      )}

      {/* Delivery estimate */}
      {days && (
        <div className="flex items-center gap-2 bg-[#EAF5EB] rounded-xl px-3 py-2 mb-4">
          <Clock size={13} className="text-[#2C6E35]" />
          <span className="text-xs font-semibold text-[#2C6E35]">{days}</span>
        </div>
      )}

      {/* Pricing */}
      <div className="border-t border-[#F0F2F0] pt-4 space-y-2">
        <div className="flex justify-between text-sm text-[#6B716B]">
          <span>Shipping charge</span>
          <span className="font-semibold text-[#171A17]">
            ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </span>
        </div>
        <div className="flex justify-between items-center pt-2 border-t border-[#F0F2F0]">
          <span className="text-sm font-bold text-[#171A17]">Total payable</span>
          <span className="text-xl font-extrabold text-[#2C6E35]">
            ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </span>
        </div>
      </div>

      {/* Assurance */}
      <div className="mt-4 pt-4 border-t border-[#F0F2F0] space-y-2">
        {['Secure & encrypted payment', 'Real-time tracking included', 'Door-to-door pickup'].map(t => (
          <div key={t} className="flex items-center gap-2 text-xs text-[#9CA39C]">
            <Check size={11} className="text-[#2C6E35] shrink-0" strokeWidth={2.5} />
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Step indicator ────────────────────────────────────────────────────────────

const STEPS = [
  { label: 'Sender',   Icon: User },
  { label: 'Receiver', Icon: MapPin },
  { label: 'Payment',  Icon: CreditCard },
];

function StepBar({ currentStep }: { currentStep: number }) {
  return (
    <div className="bg-white border-b border-[#E5E8E5]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4">
        <div className="flex items-center">
          {STEPS.map((step, i) => {
            const num     = i + 1;
            const done    = num < currentStep;
            const active  = num === currentStep;
            return (
              <React.Fragment key={step.label}>
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    done   ? 'bg-[#2C6E35] text-white' :
                    active ? 'bg-[#1A4A22] text-white ring-4 ring-[#EAF5EB]' :
                             'bg-[#F8FAF8] border border-[#E5E8E5] text-[#9CA39C]'
                  }`}>
                    {done ? <Check size={14} strokeWidth={2.5} /> : num}
                  </div>
                  <span className={`text-sm font-semibold hidden sm:block ${
                    active ? 'text-[#171A17]' : done ? 'text-[#2C6E35]' : 'text-[#9CA39C]'
                  }`}>
                    {step.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-3 ${i + 1 < currentStep ? 'bg-[#2C6E35]' : 'bg-[#E5E8E5]'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Section card wrapper ──────────────────────────────────────────────────────

function SectionCard({ title, subtitle, icon: Icon, children }: {
  title: string; subtitle: string; icon: React.ElementType; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E5E8E5] shadow-sm mb-6">
      <div className="px-6 py-5 border-b border-[#F0F2F0] flex items-center gap-3">
        <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0">
          <Icon size={18} className="text-[#2C6E35]" strokeWidth={1.8} />
        </div>
        <div>
          <h2 className="font-bold text-[#171A17] text-sm">{title}</h2>
          <p className="text-xs text-[#9CA39C]">{subtitle}</p>
        </div>
      </div>
      <div className="p-6">
        {children}
      </div>
    </div>
  );
}

// ─── Main book content ─────────────────────────────────────────────────────────

function BookContent() {
  const params    = useSearchParams();
  const router    = useRouter();
  const { isLoggedIn } = useAuth();

  const planParam     = params.get('plan') ?? '';
  const courierParam  = params.get('courier') ?? 'DHL Express';
  const serviceParam  = params.get('service') ?? '';
  const countryParam  = params.get('country') ?? 'United States';
  const weightParam   = parseFloat(params.get('weight') ?? '2');
  const totalParam    = parseFloat(params.get('total') ?? '0');
  const daysParam     = params.get('days') ?? '';
  const itemTypeParam = params.get('itemType') ?? '';

  const [step, setStep]           = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]         = useState('');

  const [sender, setSender] = useState({
    full_name: '', phone: '', email: '', pincode: '', address1: '',
    address2: '', city: '', state: '',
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
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${API_URL}/api/shipments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          sender_name: sender.full_name, sender_phone: sender.phone, sender_email: sender.email,
          sender_address: `${sender.address1}${sender.address2 ? ', ' + sender.address2 : ''}`,
          sender_pincode: sender.pincode, sender_city: sender.city || 'Chennai',
          sender_state: sender.state || 'Tamil Nadu',
          receiver_name: receiver.full_name, receiver_phone: receiver.phone,
          receiver_address: `${receiver.address}, ${receiver.city}`,
          receiver_city: receiver.city, receiver_country: countryParam,
          actual_weight: weightParam, category: itemTypeParam || 'Document & Parcels',
          courier_name: courierParam, service_name: serviceParam,
          total_price: totalParam, pickup_date: sender.pickup_date, pickup_slot: sender.pickup_slot,
        }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Booking failed'); }
      const data = await res.json();
      router.push(`/confirmation?booking=${data.booking_number}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Booking failed');
    } finally { setSubmitting(false); }
  };

  const payBtn = (
    <button
      onClick={handlePayAndBook}
      disabled={submitting}
      className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 disabled:cursor-not-allowed text-white py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
    >
      {submitting ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />}
      {submitting ? 'Processing…' : `Confirm & Pay ₹${totalParam.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
    </button>
  );

  return (
    <div className="min-h-screen bg-[#F8FAF8]">
      <WhatsAppButton />
      <StepBar currentStep={step} />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">

        {/* Auth / error banners */}
        {!isLoggedIn && (
          <div className="mb-6 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-4 text-sm flex items-start gap-3">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" strokeWidth={2} />
            <p>
              You need to{' '}
              <Link href="/login" className="font-bold underline">sign in</Link>
              {' '}or{' '}
              <Link href="/register" className="font-bold underline">create a free account</Link>
              {' '}to complete your booking.
            </p>
          </div>
        )}
        {error && (
          <div className="mb-6 bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">

            {/* ── STEP 1: SENDER ──────────────────────────────────────────── */}
            {step === 1 && (
              <form onSubmit={handleSenderNext}>
                <SectionCard title="Sender Details" subtitle="Where should we pick up your package?" icon={User}>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={LABEL}>Full Name *</label>
                        <input required value={sender.full_name} onChange={e => setS('full_name', e.target.value)} className={INPUT} placeholder="Your full name" />
                      </div>
                      <div>
                        <label className={LABEL}>Mobile Number *</label>
                        <div className="flex">
                          <span className="border border-r-0 border-[#E5E8E5] bg-[#F8FAF8] px-3 py-3 text-sm rounded-l-xl text-[#6B716B] font-medium">+91</span>
                          <input required value={sender.phone} onChange={e => setS('phone', e.target.value)} className="flex-1 border border-[#E5E8E5] rounded-r-xl px-4 py-3 text-sm bg-[#F8FAF8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent text-[#171A17] placeholder-[#9CA39C]" placeholder="10-digit mobile" />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={LABEL}>Email <span className="text-[#9CA39C] font-normal normal-case">(optional)</span></label>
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
                      <label className={LABEL}>Address Line 2 <span className="text-[#9CA39C] font-normal normal-case">(optional)</span></label>
                      <input value={sender.address2} onChange={e => setS('address2', e.target.value)} className={INPUT} placeholder="Area, Locality" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className={LABEL}>City</label>
                        <input value={sender.city} onChange={e => setS('city', e.target.value)} className={INPUT} placeholder="Chennai" />
                      </div>
                      <div>
                        <label className={LABEL}>State</label>
                        <input value={sender.state} onChange={e => setS('state', e.target.value)} className={INPUT} placeholder="Tamil Nadu" />
                      </div>
                    </div>

                    {/* Pickup schedule */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#F0F2F0]">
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
                              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border-2 transition-all ${
                                sender.pickup_slot === slot.label
                                  ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35]'
                                  : 'border-[#E5E8E5] text-[#6B716B] hover:border-[#D0D5D0]'
                              }`}
                            >
                              {slot.tag}
                            </button>
                          ))}
                        </div>
                        <p className="text-[10px] text-[#9CA39C] mt-1.5">{sender.pickup_slot}</p>
                      </div>
                    </div>
                  </div>
                </SectionCard>

                <div className="flex justify-between items-center">
                  <Link href="/customise" className="flex items-center gap-1.5 text-sm text-[#6B716B] hover:text-[#171A17] transition-colors">
                    <ArrowLeft size={14} /> Back to customise
                  </Link>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-8 py-3 rounded-xl font-semibold text-sm transition-colors shadow-sm"
                  >
                    Continue <ChevronRight size={16} />
                  </button>
                </div>
              </form>
            )}

            {/* ── STEP 2: RECEIVER ────────────────────────────────────────── */}
            {step === 2 && (
              <form onSubmit={handleReceiverNext}>
                <SectionCard title="Receiver Details" subtitle="Where should we deliver your package?" icon={MapPin}>
                  <div className="space-y-4">
                    <div>
                      <label className={LABEL}>Full Name *</label>
                      <input required value={receiver.full_name} onChange={e => setR('full_name', e.target.value)} className={INPUT} placeholder="Receiver's full name" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={LABEL}>Mobile Number *</label>
                        <input required value={receiver.phone} onChange={e => setR('phone', e.target.value)} className={INPUT} placeholder="International format" />
                      </div>
                      <div>
                        <label className={LABEL}>Email <span className="text-[#9CA39C] font-normal normal-case">(optional)</span></label>
                        <input type="email" value={receiver.email} onChange={e => setR('email', e.target.value)} className={INPUT} placeholder="receiver@example.com" />
                      </div>
                    </div>
                    <div>
                      <label className={LABEL}>Delivery Address *</label>
                      <textarea
                        required value={receiver.address}
                        onChange={e => setR('address', e.target.value)}
                        rows={3}
                        className="w-full border border-[#E5E8E5] rounded-xl px-4 py-3 text-sm text-[#171A17] bg-[#F8FAF8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent placeholder-[#9CA39C] resize-none transition-colors"
                        placeholder="Full delivery address — apartment, street, area"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                    <div className="flex items-center gap-2 bg-[#F8FAF8] border border-[#E5E8E5] rounded-xl p-3 text-xs text-[#6B716B]">
                      <Package size={14} className="text-[#9CA39C] shrink-0" />
                      Shipping to <span className="font-semibold text-[#171A17] ml-1">{countryParam}</span>
                    </div>
                  </div>
                </SectionCard>

                <div className="flex justify-between items-center">
                  <button type="button" onClick={() => setStep(1)} className="flex items-center gap-1.5 text-sm text-[#6B716B] hover:text-[#171A17] transition-colors">
                    <ArrowLeft size={14} /> Previous step
                  </button>
                  <button type="submit" className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-8 py-3 rounded-xl font-semibold text-sm transition-colors shadow-sm">
                    Continue <ChevronRight size={16} />
                  </button>
                </div>
              </form>
            )}

            {/* ── STEP 3: PAYMENT ─────────────────────────────────────────── */}
            {step === 3 && (
              <div>
                <SectionCard title="Payment Method" subtitle="Your payment is 100% secure and encrypted." icon={CreditCard}>
                  {/* Payment method tabs */}
                  <div className="flex gap-2 mb-6">
                    {[
                      { id: 'UPI',  label: 'UPI' },
                      { id: 'CARD', label: 'Credit / Debit Card' },
                      { id: 'NET',  label: 'Net Banking' },
                    ].map(m => (
                      <button
                        key={m.id}
                        onClick={() => setPaymentMethod(m.id)}
                        className={`px-4 py-2 rounded-xl text-sm font-semibold border-2 transition-all ${
                          paymentMethod === m.id
                            ? 'border-[#2C6E35] text-[#2C6E35] bg-[#EAF5EB]'
                            : 'border-[#E5E8E5] text-[#6B716B] hover:border-[#D0D5D0]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* UPI */}
                  {paymentMethod === 'UPI' && (
                    <div className="max-w-sm space-y-4">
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
                    </div>
                  )}

                  {/* Card */}
                  {paymentMethod === 'CARD' && (
                    <div className="max-w-sm space-y-4">
                      <div>
                        <label className={LABEL}>Card Number</label>
                        <input placeholder="1234 5678 9012 3456" className={INPUT} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL}>Expiry</label>
                          <input placeholder="MM / YY" className={INPUT} />
                        </div>
                        <div>
                          <label className={LABEL}>CVV</label>
                          <input placeholder="•••" className={INPUT} />
                        </div>
                      </div>
                      {payBtn}
                    </div>
                  )}

                  {/* Net Banking */}
                  {paymentMethod === 'NET' && (
                    <div className="max-w-sm space-y-4">
                      <div>
                        <label className={LABEL}>Select Bank</label>
                        <select className={INPUT}>
                          <option value="">Choose your bank</option>
                          {['SBI', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra'].map(b => (
                            <option key={b}>{b}</option>
                          ))}
                        </select>
                      </div>
                      {payBtn}
                    </div>
                  )}
                </SectionCard>

                <div className="flex justify-between items-center">
                  <button onClick={() => setStep(2)} className="flex items-center gap-1.5 text-sm text-[#6B716B] hover:text-[#171A17] transition-colors">
                    <ArrowLeft size={14} /> Previous step
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <OrderSummary
              country={countryParam}
              courier={courierParam}
              itemType={itemTypeParam || planParam}
              total={totalParam}
              days={daysParam}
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
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAF8]">
        <Loader2 size={24} className="animate-spin text-[#2C6E35]" />
      </div>
    }>
      <BookContent />
    </Suspense>
  );
}
