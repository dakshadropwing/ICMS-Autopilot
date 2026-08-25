'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Loader2, Check, ChevronRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

const TIME_SLOTS = [
  { label: '9AM - 12PM', tag: 'Morning' },
  { label: '12PM - 3PM', tag: 'Afternoon' },
  { label: '3PM - 6PM', tag: 'Evening' },
];

function OrderSummary({ country, courier, itemType, total }: {
  country: string; courier: string; itemType: string; total: number;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 sticky top-24">
      <h3 className="font-bold text-gray-900 mb-4 uppercase text-xs tracking-widest">ORDER SUMMARY</h3>
      <div className="flex items-center gap-2 mb-1">
        <span className="font-bold text-gray-800">Chennai</span>
        <span className="text-gray-400">→</span>
        <span className="font-bold text-gray-800">{country}</span>
      </div>
      {(itemType || courier) && (
        <p className="text-sm text-gray-500 mb-4">{itemType}{itemType && courier ? ' · ' : ''}{courier}</p>
      )}
      <div className="border-t border-gray-100 pt-4 space-y-2">
        <div className="flex justify-between text-sm text-gray-600">
          <span>Shipping charge</span>
          <span className="font-semibold">₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
        <div className="flex justify-between text-sm font-bold">
          <span>Total payable</span>
          <span className="text-[#125A33] text-lg font-black">₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
      </div>
    </div>
  );
}

function BookContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { isLoggedIn } = useAuth();

  const planParam = params.get('plan') ?? '';
  const courierParam = params.get('courier') ?? 'DHL Express';
  const serviceParam = params.get('service') ?? '';
  const countryParam = params.get('country') ?? 'United States';
  const weightParam = parseFloat(params.get('weight') ?? '2');
  const totalParam = parseFloat(params.get('total') ?? '0');
  const daysParam = params.get('days') ?? '';
  const itemTypeParam = params.get('itemType') ?? '';

  const [step, setStep] = useState(1); // 1=sender, 2=receiver, 3=payment
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Sender details
  const [sender, setSender] = useState({
    full_name: '',
    phone: '',
    email: '',
    pincode: '',
    address1: '',
    address2: '',
    city: '',
    state: '',
    pickup_date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    pickup_slot: TIME_SLOTS[0].label,
  });

  // Receiver details
  const [receiver, setReceiver] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    postal_code: '',
  });

  // Payment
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
          actual_weight: weightParam,
          category: itemTypeParam || 'Document & Parcels',
          courier_name: courierParam,
          service_name: serviceParam,
          total_price: totalParam,
          pickup_date: sender.pickup_date,
          pickup_slot: sender.pickup_slot,
        }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Booking failed'); }
      const data = await res.json();
      router.push(`/confirmation?booking=${data.booking_number}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Booking failed');
    } finally { setSubmitting(false); }
  };

  const steps = ['Sender info', 'Receiver info', 'Payment'];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Step indicators */}
      <div className="bg-white border-b border-gray-200 py-4 px-4">
        <div className="max-w-5xl mx-auto">
          {/* Top nav: Customize ✓ → Checkout */}
          <div className="flex items-center gap-3 mb-4 text-sm text-gray-500">
            <Link href="/customise" className="flex items-center gap-1.5 text-[#125A33] font-semibold">
              <div className="w-6 h-6 bg-[#125A33] rounded-full flex items-center justify-center">
                <Check size={13} className="text-white" />
              </div>
              Customise
            </Link>
            <div className="flex-1 h-0.5 bg-gray-200 mx-2" />
            <div className="flex items-center gap-1.5 font-semibold text-gray-700">
              <div className="w-6 h-6 bg-gray-800 rounded-full flex items-center justify-center text-white text-xs font-bold">2</div>
              Checkout
            </div>
          </div>

          {/* Sub-step progress */}
          <div className="flex items-center gap-2">
            {steps.map((s, i) => (
              <React.Fragment key={s}>
                <div className={`flex items-center gap-1.5 text-xs font-semibold ${i + 1 === step ? 'text-gray-900' : i + 1 < step ? 'text-[#125A33]' : 'text-gray-400'}`}>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${i + 1 < step ? 'bg-[#125A33] text-white' : i + 1 === step ? 'bg-gray-900 text-white' : 'bg-gray-200 text-gray-500'}`}>
                    {i + 1 < step ? <Check size={10} /> : i + 1}
                  </div>
                  {s}
                </div>
                {i < steps.length - 1 && <div className={`flex-1 h-0.5 max-w-[60px] ${i + 1 < step ? 'bg-[#125A33]' : 'bg-gray-200'}`} />}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-8">
        {!isLoggedIn && (
          <div className="mb-6 bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-xl p-4 text-sm">
            You need to <Link href="/login" className="underline font-bold">log in</Link> or <Link href="/register" className="underline font-bold">create an account</Link> to complete your booking.
          </div>
        )}
        {error && <div className="mb-6 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{error}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">

            {/* ── STEP 1: SENDER ── */}
            {step === 1 && (
              <form onSubmit={handleSenderNext}>
                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    </div>
                    <div>
                      <h2 className="font-bold text-gray-900">Sender details</h2>
                      <p className="text-xs text-gray-500">Where should we pick up your package?</p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">FULL NAME *</label>
                        <input required value={sender.full_name} onChange={e => setS('full_name', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Full name" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">MOBILE NUMBER *</label>
                        <div className="flex">
                          <span className="border border-r-0 border-gray-200 bg-gray-50 px-3 py-3 text-sm rounded-l-lg text-gray-600 font-medium">+91</span>
                          <input required value={sender.phone} onChange={e => setS('phone', e.target.value)} className="flex-1 border border-gray-200 rounded-r-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="10-digit mobile" />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">EMAIL (OPTIONAL)</label>
                        <input type="email" value={sender.email} onChange={e => setS('email', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="email@example.com" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">PICKUP PINCODE *</label>
                        <input required value={sender.pincode} onChange={e => setS('pincode', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="6-digit pincode" maxLength={6} />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">ADDRESS LINE 1 *</label>
                      <input required value={sender.address1} onChange={e => setS('address1', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="House no., Building name, Street" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">ADDRESS LINE 2 (Optional)</label>
                      <input value={sender.address2} onChange={e => setS('address2', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Street, Area, Locality" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">CITY</label>
                        <input value={sender.city} onChange={e => setS('city', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Chennai" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">STATE</label>
                        <input value={sender.state} onChange={e => setS('state', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Tamil Nadu" />
                      </div>
                    </div>

                    {/* Pickup date & time */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1 flex items-center gap-1">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                          PICKUP DATE *
                        </label>
                        <input required type="date" value={sender.pickup_date} min={new Date().toISOString().split('T')[0]} onChange={e => setS('pickup_date', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1 flex items-center gap-1">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                          PREFERRED TIME SLOT *
                        </label>
                        <div className="flex gap-2">
                          {TIME_SLOTS.map(slot => (
                            <button key={slot.label} type="button" onClick={() => setS('pickup_slot', slot.label)}
                              className={`flex-1 py-2 rounded-lg text-xs font-bold border-2 transition-all ${sender.pickup_slot === slot.label ? 'border-[#125A33] bg-green-50 text-[#125A33]' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                              {slot.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between items-center">
                  <Link href="/customise" className="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">
                    ← Back to customisation
                  </Link>
                  <button type="submit" className="bg-[#125A33] hover:bg-[#0F4728] text-white px-8 py-3 rounded-xl font-bold text-sm flex items-center gap-2 transition-colors shadow-sm">
                    Next →
                  </button>
                </div>
              </form>
            )}

            {/* ── STEP 2: RECEIVER ── */}
            {step === 2 && (
              <form onSubmit={handleReceiverNext}>
                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                    </div>
                    <div>
                      <h2 className="font-bold text-gray-900">Receiver details</h2>
                      <p className="text-xs text-gray-500">Where should we deliver your package?</p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">FULL NAME *</label>
                      <input required value={receiver.full_name} onChange={e => setR('full_name', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Receiver full name" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">MOBILE NUMBER *</label>
                        <div className="flex">
                          <span className="border border-r-0 border-gray-200 bg-gray-50 px-3 py-3 text-sm rounded-l-lg text-gray-600">+1</span>
                          <input required value={receiver.phone} onChange={e => setR('phone', e.target.value)} className="flex-1 border border-gray-200 rounded-r-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="Local number" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">EMAIL (OPTIONAL)</label>
                        <input type="email" value={receiver.email} onChange={e => setR('email', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="receiver@example.com" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">DELIVERY ADDRESS *</label>
                      <textarea required value={receiver.address} onChange={e => setR('address', e.target.value)} rows={3} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33] resize-none" placeholder="Full delivery address with apartment, street, area" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">CITY *</label>
                        <input required value={receiver.city} onChange={e => setR('city', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="City" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">STATE / PROVINCE *</label>
                        <input required value={receiver.state} onChange={e => setR('state', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="State or Province" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide mb-1">POSTAL / ZIP CODE *</label>
                        <input required value={receiver.postal_code} onChange={e => setR('postal_code', e.target.value)} className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125A33]" placeholder="ZIP Code" />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <button type="button" onClick={() => setStep(1)} className="text-sm text-gray-500 hover:text-gray-700">← Previous step</button>
                  <button type="submit" className="bg-[#125A33] hover:bg-[#0F4728] text-white px-8 py-3 rounded-xl font-bold text-sm flex items-center gap-2 transition-colors shadow-sm">Next →</button>
                </div>
              </form>
            )}

            {/* ── STEP 3: PAYMENT ── */}
            {step === 3 && (
              <div>
                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#125A33" strokeWidth="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                    </div>
                    <div>
                      <h2 className="font-bold text-gray-900">Payment method</h2>
                      <p className="text-xs text-gray-500">Your card details are 100% secure and encrypted.</p>
                    </div>
                  </div>

                  {/* Payment tabs */}
                  <div className="flex gap-0 border border-gray-200 rounded-lg overflow-hidden mb-6 w-fit">
                    {['UPI', 'CARD', 'NET'].map(m => (
                      <button key={m} onClick={() => setPaymentMethod(m)}
                        className={`px-8 py-2.5 text-sm font-bold transition-colors ${paymentMethod === m ? 'bg-gray-100 text-gray-900' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
                        {m}
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'UPI' && (
                    <div className="border border-[#125A33] rounded-xl p-5 bg-green-50 max-w-sm">
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-6 h-6 bg-[#125A33] rounded-full flex items-center justify-center">
                          <Check size={13} className="text-white" />
                        </div>
                        <span className="font-bold text-gray-900 text-sm">Pay via UPI ID</span>
                      </div>
                      <input
                        value={upiId}
                        onChange={e => setUpiId(e.target.value)}
                        placeholder="yourname@upi"
                        className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-white"
                      />
                      <button
                        onClick={handlePayAndBook}
                        disabled={submitting}
                        className="w-full bg-[#125A33] hover:bg-[#0F4728] disabled:opacity-60 text-white py-3 rounded-lg font-bold text-sm flex items-center justify-center gap-2"
                      >
                        {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                        {submitting ? 'Processing...' : `Pay ₹${totalParam.toLocaleString('en-IN', { maximumFractionDigits: 0 })} →`}
                      </button>
                    </div>
                  )}

                  {paymentMethod === 'CARD' && (
                    <div className="max-w-sm space-y-3">
                      <input placeholder="Card number" className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-gray-50" />
                      <div className="grid grid-cols-2 gap-3">
                        <input placeholder="MM / YY" className="border border-gray-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-gray-50" />
                        <input placeholder="CVV" className="border border-gray-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-gray-50" />
                      </div>
                      <button onClick={handlePayAndBook} disabled={submitting}
                        className="w-full bg-[#125A33] hover:bg-[#0F4728] disabled:opacity-60 text-white py-3 rounded-lg font-bold text-sm flex items-center justify-center gap-2">
                        {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                        {submitting ? 'Processing...' : `Pay ₹${totalParam.toLocaleString('en-IN', { maximumFractionDigits: 0 })} →`}
                      </button>
                    </div>
                  )}

                  {paymentMethod === 'NET' && (
                    <div className="max-w-sm space-y-3">
                      <select className="w-full border border-gray-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#125A33] bg-gray-50">
                        <option>Select your bank</option>
                        <option>SBI</option><option>HDFC Bank</option><option>ICICI Bank</option>
                        <option>Axis Bank</option><option>Kotak Mahindra</option>
                      </select>
                      <button onClick={handlePayAndBook} disabled={submitting}
                        className="w-full bg-[#125A33] hover:bg-[#0F4728] disabled:opacity-60 text-white py-3 rounded-lg font-bold text-sm flex items-center justify-center gap-2">
                        {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                        {submitting ? 'Processing...' : `Pay ₹${totalParam.toLocaleString('en-IN', { maximumFractionDigits: 0 })} →`}
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex justify-between items-center">
                  <button onClick={() => setStep(2)} className="text-sm text-gray-500 hover:text-gray-700">← Previous step</button>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <OrderSummary country={countryParam} courier={courierParam} itemType={itemTypeParam || planParam} total={totalParam} />
          </div>
        </div>
      </div>

      {/* WhatsApp float */}
      <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full shadow-lg flex items-center justify-center transition-all hover:scale-110">
        <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
          <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.68c-.35-.17-2.06-1.02-2.38-1.13-.32-.12-.55-.17-.78.17-.23.35-.9 1.13-1.1 1.37-.2.23-.4.26-.75.09a9.47 9.47 0 01-2.8-1.73 10.5 10.5 0 01-1.93-2.41c-.2-.35-.02-.53.15-.7.15-.15.35-.4.52-.6.17-.2.23-.35.35-.58.12-.23.06-.44-.03-.61-.09-.17-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59h-.66c-.23 0-.6.09-.91.44-.32.35-1.21 1.19-1.21 2.9s1.24 3.36 1.41 3.59c.17.23 2.44 3.73 5.92 5.23.83.36 1.47.57 1.98.73.83.26 1.59.22 2.19.13.67-.1 2.06-.84 2.35-1.66.29-.81.29-1.51.2-1.66-.09-.14-.32-.23-.67-.4z"/>
        </svg>
      </a>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-gray-400" /></div>}>
      <BookContent />
    </Suspense>
  );
}
