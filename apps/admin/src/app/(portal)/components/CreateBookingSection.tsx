'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { shipmentsApi, pricingApi, CourierOption, ShipmentCreate } from '@/lib/api';
import { Loader2, ArrowRight, CheckCircle, Package, ChevronRight } from 'lucide-react';

const CARGO_CATEGORIES = [
  { value: 'documents', label: 'Documents & Printed Papers' },
  { value: 'parcel', label: 'Commercial Sample / Non-Document Parcel' },
  { value: 'food', label: 'Homemade Food Items & Sweets (FDA Compliant)' },
  { value: 'medicines', label: 'Prescription Medicines (Form 12B / Doctor Rx)' },
  { value: 'electronics', label: 'Electronics & Batteries (IATA UN3480 DGR)' },
  { value: 'cosmetics', label: 'Cosmetics, Powders & Liquids (MSDS)' },
  { value: 'garments', label: 'Readymade Garments & Textiles' },
  { value: 'excess_baggage', label: 'Personal Effects & Excess Baggage' },
];

function CreateBookingInner() {
  const searchParams = useSearchParams();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [calculating, setCalculating] = useState(false);
  
  const [validationError, setValidationError] = useState('');
  const [formData, setFormData] = useState({
    sender_name: searchParams.get('sender_name') || searchParams.get('name') || '',
    sender_phone: searchParams.get('sender_phone') || searchParams.get('phone') || '',
    sender_email: searchParams.get('sender_email') || searchParams.get('email') || '',
    sender_address: searchParams.get('sender_address') || '',
    sender_city: searchParams.get('sender_city') || '',
    sender_pincode: searchParams.get('sender_pincode') || '',
    sender_state: searchParams.get('sender_state') || '',
    receiver_name: searchParams.get('receiver_name') || '',
    receiver_phone: searchParams.get('receiver_phone') || '',
    receiver_address: searchParams.get('receiver_address') || '',
    receiver_city: searchParams.get('receiver_city') || '',
    receiver_state: searchParams.get('receiver_state') || '',
    receiver_pincode: searchParams.get('receiver_pincode') || '',
    receiver_country: searchParams.get('receiver_country') || searchParams.get('country') || 'United Kingdom',
    actual_weight: searchParams.get('weight') || searchParams.get('actual_weight') || '1',
    length: searchParams.get('length') || '',
    width: searchParams.get('width') || '',
    height: searchParams.get('height') || '',
    category: searchParams.get('category') || 'documents',
  });

  const [options, setOptions] = useState<CourierOption[]>([]);
  const [selectedOption, setSelectedOption] = useState<CourierOption | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState('');

  const steps = ['Sender', 'Receiver', 'Package', 'Courier', 'Confirm'];

  const validateStep1 = () => {
    setValidationError('');
    if (!formData.sender_name.trim()) return "Sender Name is required.";
    if (!formData.sender_phone.trim()) return "Sender Phone is required.";
    if (!formData.sender_pincode.trim() || !/^\d{6}$/.test(formData.sender_pincode.trim())) return "Valid 6-digit Indian PIN code is required for sender pickup.";
    if (!formData.sender_city.trim()) return "Sender City is required.";
    if (!formData.sender_state.trim()) return "Sender State is required.";
    if (!formData.sender_address.trim()) return "Sender Pickup Address is required.";
    return null;
  };

  const validateStep2 = () => {
    setValidationError('');
    if (!formData.receiver_name.trim()) return "Receiver Name is required.";
    if (!formData.receiver_phone.trim()) return "Receiver Phone is required.";
    if (!formData.receiver_country.trim()) return "Receiver Country is required.";
    if (!formData.receiver_city.trim()) return "Receiver City is required.";
    if (!formData.receiver_pincode.trim() || !/^[A-Za-z0-9\s-]{2,12}$/.test(formData.receiver_pincode.trim())) return "Valid Receiver Postal / ZIP Code is required.";
    if (!formData.receiver_address.trim()) return "Receiver Delivery Address is required.";
    return null;
  };

  const validateStep3 = () => {
    setValidationError('');
    const wt = parseFloat(formData.actual_weight);
    if (isNaN(wt) || wt <= 0) return "Valid positive weight is required.";
    return null;
  };

  const handleStep1Next = () => {
    const err = validateStep1();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError('');
    setStep(2);
  };

  const handleStep2Next = () => {
    const err = validateStep2();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError('');
    setStep(3);
  };

  const handleStep3Next = () => {
    const err = validateStep3();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError('');
    handleCalculate();
    setStep(4);
  };

  const handleCalculate = async () => {
    setCalculating(true);
    try {
      const res = await pricingApi.calculate({
        destination_country: formData.receiver_country,
        actual_weight: Number(formData.actual_weight) || 1,
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        category: formData.category
      });
      setOptions(res.options);
      if (res.options.length > 0) setSelectedOption(res.options[0]);
    } catch (err) {
      alert('Failed to calculate rates');
    } finally {
      setCalculating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOption) {
      alert("Please select a courier option");
      return;
    }
    setLoading(true);
    try {
      const payload: ShipmentCreate = {
        ...formData,
        actual_weight: Number(formData.actual_weight),
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        courier_name: selectedOption.courier_name,
        service_name: selectedOption.service_name,
        total_price: selectedOption.total,
        estimated_days: selectedOption.estimated_days,
      };
      const res = await shipmentsApi.create(payload);
      setBookingSuccess(res.booking_number);
    } catch (err: any) {
      alert('Failed to create booking: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  if (bookingSuccess) {
    return (
      <div className="max-w-[1400px] mx-auto">
        <div className="bg-white rounded-3xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border border-gray-100 p-16 text-center max-w-2xl mx-auto mt-12">
          <CheckCircle size={80} className="text-[#16A34A] mx-auto mb-8" />
          <h2 className="text-3xl font-extrabold text-[#171A17] mb-3">Booking Created Successfully!</h2>
          <p className="text-lg font-medium text-gray-500 mb-10">Booking Number: <strong className="text-[#2563EB]">{bookingSuccess}</strong></p>
          <button onClick={() => { setBookingSuccess(''); setStep(1); }} className="px-8 py-3.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl font-bold transition-colors shadow-sm">
            Create Another Booking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-[#171A17] tracking-tight">Create Booking</h2>
        <p className="text-sm font-medium text-[#565C56] mt-1">Book a new international shipment</p>
      </div>

      {/* Pill Steps */}
      <div className="flex items-center gap-2.5">
        {steps.map((s, idx) => (
          <React.Fragment key={idx}>
            <div className={`px-8 py-2.5 rounded-full text-[13px] font-extrabold tracking-wide transition-all ${
              step >= idx + 1 
                ? 'bg-[#2563EB] text-white shadow-md' 
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}>
              {s}
            </div>
            {idx < steps.length - 1 && <ChevronRight size={16} className="text-gray-300 stroke-[3]" />}
          </React.Fragment>
        ))}
      </div>

      {/* Validation Error Banner */}
      {validationError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-5 py-3.5 rounded-2xl text-sm font-bold max-w-4xl shadow-sm">
          {validationError}
        </div>
      )}

      {/* Form Area */}
      <form onSubmit={e => e.preventDefault()} className="bg-white rounded-[24px] shadow-[0_4px_24px_-8px_rgba(0,0,0,0.06)] border border-gray-100 p-10 max-w-4xl">
        
        {step === 1 && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h3 className="text-xl font-extrabold text-[#171A17]">Sender Details</h3>
            
            <div className="grid grid-cols-2 gap-x-8 gap-y-6">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Full Name *</label>
                <input type="text" placeholder="Sender name" required value={formData.sender_name} onChange={e => setFormData({...formData, sender_name: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Phone *</label>
                <input type="text" placeholder="+91 98765 43210" required value={formData.sender_phone} onChange={e => setFormData({...formData, sender_phone: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Email</label>
                <input type="email" placeholder="sender@email.com" value={formData.sender_email} onChange={e => setFormData({...formData, sender_email: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Pickup Pincode (6 digits) *</label>
                <input type="text" maxLength={6} placeholder="560001" required value={formData.sender_pincode} onChange={e => setFormData({...formData, sender_pincode: e.target.value.replace(/\D/g, '')})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">City *</label>
                <input type="text" placeholder="Bangalore" required value={formData.sender_city} onChange={e => setFormData({...formData, sender_city: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">State *</label>
                <input type="text" placeholder="Karnataka" required value={formData.sender_state} onChange={e => setFormData({...formData, sender_state: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div className="col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Pickup Address Line 1 *</label>
                <input type="text" placeholder="Full pickup address, street, building" required value={formData.sender_address} onChange={e => setFormData({...formData, sender_address: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
            </div>
            
            <button type="button" onClick={handleStep1Next} className="w-full mt-6 py-4 bg-[#4B7BF5] hover:bg-blue-600 text-white font-extrabold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
              Next <ArrowRight size={18} strokeWidth={3} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h3 className="text-xl font-extrabold text-[#171A17]">Receiver Details</h3>
            
            <div className="grid grid-cols-2 gap-x-8 gap-y-6">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Full Name *</label>
                <input type="text" placeholder="Receiver name" required value={formData.receiver_name} onChange={e => setFormData({...formData, receiver_name: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Phone *</label>
                <input type="text" placeholder="+1 234 567 8900" required value={formData.receiver_phone} onChange={e => setFormData({...formData, receiver_phone: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Destination Country *</label>
                <input type="text" placeholder="United Kingdom" required value={formData.receiver_country} onChange={e => setFormData({...formData, receiver_country: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Postal / ZIP Code *</label>
                <input type="text" placeholder="e.g. SW1A 1AA, 90210" required value={formData.receiver_pincode} onChange={e => setFormData({...formData, receiver_pincode: e.target.value.toUpperCase()})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">City *</label>
                <input type="text" placeholder="London" required value={formData.receiver_city} onChange={e => setFormData({...formData, receiver_city: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">State / Province</label>
                <input type="text" placeholder="Greater London / California" value={formData.receiver_state} onChange={e => setFormData({...formData, receiver_state: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
              <div className="col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Delivery Address *</label>
                <input type="text" placeholder="Full delivery address, suite, street" required value={formData.receiver_address} onChange={e => setFormData({...formData, receiver_address: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>
            </div>
            
            <div className="flex gap-4 pt-4">
              <button type="button" onClick={() => { setValidationError(''); setStep(1); }} className="w-1/3 py-4 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-2xl transition-all cursor-pointer">
                Back
              </button>
              <button type="button" onClick={handleStep2Next} className="w-2/3 py-4 bg-[#4B7BF5] hover:bg-blue-600 text-white font-extrabold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
                Next <ArrowRight size={18} strokeWidth={3} />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h3 className="text-xl font-extrabold text-[#171A17]">Package Details</h3>
            
            <div className="grid grid-cols-2 gap-x-8 gap-y-6">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Category</label>
                <select value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all">
                  {CARGO_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Actual Weight (kg) *</label>
                <input type="number" step="0.1" min="0.1" required value={formData.actual_weight} onChange={e => setFormData({...formData, actual_weight: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
              </div>

              <div className="col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-2.5">Dimensions (cm) - Optional</label>
                <div className="grid grid-cols-3 gap-4">
                  <input type="number" min="1" placeholder="Length" value={formData.length} onChange={e => setFormData({...formData, length: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
                  <input type="number" min="1" placeholder="Width" value={formData.width} onChange={e => setFormData({...formData, width: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
                  <input type="number" min="1" placeholder="Height" value={formData.height} onChange={e => setFormData({...formData, height: e.target.value})} className="w-full px-5 py-3.5 bg-[#F8FAFC] border border-transparent rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all" />
                </div>
              </div>
            </div>
            
            <div className="flex gap-4 pt-4">
              <button type="button" onClick={() => { setValidationError(''); setStep(2); }} className="w-1/3 py-4 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-2xl transition-all cursor-pointer">
                Back
              </button>
              <button type="button" onClick={handleStep3Next} className="w-2/3 py-4 bg-[#4B7BF5] hover:bg-blue-600 text-white font-extrabold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
                Get Rates <ArrowRight size={18} strokeWidth={3} />
              </button>
            </div>
          </div>
        )}

        {step >= 4 && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h3 className="text-xl font-extrabold text-[#171A17]">Select Courier</h3>
            
            {calculating ? (
              <div className="py-20 flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-blue-600 mb-4" size={40} />
                <p className="text-gray-500 font-semibold">Fetching best rates...</p>
              </div>
            ) : options.length === 0 ? (
              <div className="py-12 text-center bg-red-50 rounded-2xl border border-red-100 text-red-600 font-bold">
                No couriers available for this route.
              </div>
            ) : (
              <div className="space-y-4">
                {options.map((opt, i) => (
                  <div 
                    key={i} 
                    onClick={() => setSelectedOption(opt)}
                    className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${selectedOption === opt ? 'border-[#2563EB] bg-blue-50/50 shadow-sm' : 'border-[#F1F5F9] hover:border-blue-200'}`}
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="font-extrabold text-lg text-[#171A17]">{opt.courier_name} <span className="text-sm font-semibold text-gray-500 ml-2">({opt.service_name})</span></div>
                        <div className="text-sm font-medium text-gray-500 mt-1">Est. Delivery: {opt.estimated_days}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-extrabold text-2xl text-[#2563EB]">₹{opt.total.toFixed(0)}</div>
                        <div className="text-xs font-bold text-gray-400 mt-1 uppercase">Chargeable: {opt.chargeable_weight}kg</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            
            {step === 4 && (
              <div className="flex gap-4 pt-4">
                <button type="button" onClick={() => { setValidationError(''); setStep(3); }} className="w-1/3 py-4 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-2xl transition-all cursor-pointer">
                  Back
                </button>
                <button type="button" onClick={() => setStep(5)} disabled={!selectedOption || calculating} className="w-2/3 py-4 bg-[#4B7BF5] hover:bg-blue-600 text-white font-extrabold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
                  Review & Confirm <ArrowRight size={18} strokeWidth={3} />
                </button>
              </div>
            )}

            {step === 5 && (
              <div className="pt-6 border-t border-gray-100">
                <div className="flex gap-4">
                  <button type="button" onClick={() => { setValidationError(''); setStep(4); }} className="w-1/3 py-4 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-2xl transition-all cursor-pointer">
                    Back
                  </button>
                  <button type="button" onClick={handleSubmit} disabled={!selectedOption || loading} className="w-2/3 py-4 bg-[#16A34A] hover:bg-green-700 text-white font-extrabold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
                    {loading ? <Loader2 className="animate-spin" /> : 'Confirm Booking'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

export default function CreateBookingSection() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500 font-semibold">Loading booking form...</div>}>
      <CreateBookingInner />
    </Suspense>
  );
}
