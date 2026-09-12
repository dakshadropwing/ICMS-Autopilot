'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { shipmentsApi, pricingApi, CourierOption, ShipmentCreate } from '@/lib/api';
import { 
  Loader2, ArrowRight, CheckCircle, Package, ChevronRight, 
  MapPin, User, Phone, Mail, Globe, AlertCircle, Check, Sparkles 
} from 'lucide-react';
import { 
  lookupIndianPincode, 
  lookupGlobalPincode,
  validateIndianCity, 
  validateIndianState, 
  validateIndianPhone, 
  validateEmail,
  INDIAN_STATES 
} from '@/lib/pincode';
import {
  validateFullName,
  validatePhone,
  validateRequiredText,
  validatePositiveNumber,
  validatePincode,
  COUNTRY_DIAL_CODES,
  getPhonePlaceholder
} from '@/lib/validation';
import PageIntro from './PageIntro';

const POPULAR_COUNTRIES = [
  'United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates',
  'Germany', 'Singapore', 'Saudi Arabia', 'France', 'Japan', 'Malaysia', 'New Zealand',
  'Netherlands', 'Italy', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'Spain', 'Switzerland',
  'South Africa', 'Ireland', 'Sweden', 'Belgium', 'Austria', 'Denmark', 'Norway',
  'Finland', 'Poland', 'Portugal', 'Philippines', 'Thailand', 'Indonesia', 'Vietnam',
  'Hong Kong', 'South Korea', 'Sri Lanka', 'Bangladesh', 'Nepal', 'Maldives', 'Mauritius'
];

const CARGO_CATEGORIES = [
  { value: 'documents', label: 'Documents & Printed Papers', desc: 'Passports, legal contracts, certificates, visa papers' },
  { value: 'parcel', label: 'Commercial Sample / Non-Document Parcel', desc: 'B2B export samples, trade goods, corporate items' },
  { value: 'food', label: 'Homemade Food Items & Sweets (FDA Compliant)', desc: 'Packaged dry snacks, spices, sweets' },
  { value: 'medicines', label: 'Prescription Medicines (Form 12B / Doctor Rx)', desc: 'Prescription medicines, certified health supplies' },
  { value: 'electronics', label: 'Electronics & Batteries (IATA UN3480 DGR)', desc: 'Hardware components, battery devices' },
  { value: 'cosmetics', label: 'Cosmetics, Powders & Liquids (MSDS)', desc: 'Personal care, powders, toiletries' },
  { value: 'garments', label: 'Readymade Garments & Textiles', desc: 'Fabrics, clothing, fashion wear' },
  { value: 'excess_baggage', label: 'Personal Effects & Excess Baggage', desc: 'Relocation items, books, personal belongings' },
];

function CreateBookingInner() {
  const searchParams = useSearchParams();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [calculating, setCalculating] = useState(false);
  
  const [validationError, setValidationError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  
  // Pincode lookup state
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeSuccess, setPincodeSuccess] = useState('');
  const [pincodeError, setPincodeError] = useState('');

  const [receiverPincodeLoading, setReceiverPincodeLoading] = useState(false);
  const [receiverPincodeSuccess, setReceiverPincodeSuccess] = useState('');
  const [receiverPincodeError, setReceiverPincodeError] = useState('');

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
    receiver_email: searchParams.get('receiver_email') || '',
    receiver_address: searchParams.get('receiver_address') || '',
    receiver_city: searchParams.get('receiver_city') || '',
    receiver_state: searchParams.get('receiver_state') || '',
    receiver_pincode: searchParams.get('receiver_pincode') || '',
    receiver_country: searchParams.get('receiver_country') || searchParams.get('country') || 'United States',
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

  // Clear specific field error when user modifies that field
  const updateField = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  // Indian PIN code auto-lookup effect
  useEffect(() => {
    const pin = formData.sender_pincode.trim().replace(/\D/g, '');
    if (pin.length === 6) {
      let active = true;
      setPincodeLoading(true);
      setPincodeError('');
      setPincodeSuccess('');

      lookupIndianPincode(pin)
        .then(result => {
          if (!active) return;
          if (result.valid) {
            setFormData(prev => ({
              ...prev,
              sender_city: result.city,
              sender_state: result.state,
            }));
            setPincodeSuccess(result.message || `Verified: ${result.city}, ${result.state}`);
            setPincodeError('');
            // Clear city / state errors if present
            setFieldErrors(prev => {
              const next = { ...prev };
              delete next['sender_pincode'];
              delete next['sender_city'];
              delete next['sender_state'];
              return next;
            });
          } else {
            setPincodeError(result.message || 'Invalid or unrecognized Indian PIN code.');
            setPincodeSuccess('');
          }
        })
        .catch(() => {
          if (active) {
            setPincodeError('Could not verify PIN code online.');
          }
        })
        .finally(() => {
          if (active) setPincodeLoading(false);
        });

      return () => {
        active = false;
      };
    } else {
      setPincodeLoading(false);
      setPincodeSuccess('');
      if (pin.length > 0 && pin.length < 6) {
        setPincodeError('PIN code must be 6 digits');
      } else {
        setPincodeError('');
      }
    }
  }, [formData.sender_pincode]);

  // Global PIN code auto-lookup effect for receiver (country-scoped)
  useEffect(() => {
    const pin = formData.receiver_pincode.trim();
    if (pin.length < 3) {
      setReceiverPincodeLoading(false);
      setReceiverPincodeSuccess('');
      setReceiverPincodeError('');
      return;
    }

    let active = true;
    const timeout = setTimeout(() => {
      setReceiverPincodeLoading(true);
      setReceiverPincodeError('');
      setReceiverPincodeSuccess('');

      // Pass the selected destination country so the lookup is country-scoped
      lookupGlobalPincode(pin, formData.receiver_country)
        .then(result => {
          if (!active) return;
          if (result.valid && (result.city || result.state)) {
            setFormData(prev => ({
              ...prev,
              receiver_city: prev.receiver_city || result.city || '',
              receiver_state: prev.receiver_state || result.state || '',
            }));
            const city = result.city || '';
            const country = formData.receiver_country || result.country || '';
            setReceiverPincodeSuccess(`Found: ${city}${city && country ? ', ' : ''}${country}`);
            setReceiverPincodeError('');
            // Clear errors
            setFieldErrors(prev => {
              const next = { ...prev };
              delete next['receiver_pincode'];
              if (result.city) delete next['receiver_city'];
              return next;
            });
          } else {
            setReceiverPincodeSuccess('');
            setReceiverPincodeError('');
          }
        })
        .catch(() => {
          if (active) setReceiverPincodeLoading(false);
        })
        .finally(() => {
          if (active) setReceiverPincodeLoading(false);
        });
    }, 800);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [formData.receiver_pincode, formData.receiver_country]);

  // Reset postal lookup message when destination country changes
  useEffect(() => {
    setReceiverPincodeSuccess('');
    setReceiverPincodeError('');
  }, [formData.receiver_country]);

  // Step 1: Sender validation
  const validateStep1 = (): boolean => {
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(formData.sender_name, 'Sender Name');
    if (!nameCheck.valid) errors.sender_name = nameCheck.message!;

    const phoneCheck = validateIndianPhone(formData.sender_phone);
    if (!phoneCheck.valid) errors.sender_phone = phoneCheck.message!;

    if (formData.sender_email.trim()) {
      const emailCheck = validateEmail(formData.sender_email);
      if (!emailCheck.valid) errors.sender_email = emailCheck.message!;
    }

    const pinCheck = validatePincode(formData.sender_pincode, true);
    if (!pinCheck.valid) {
      errors.sender_pincode = pinCheck.message!;
    } else if (pincodeError) {
      errors.sender_pincode = pincodeError;
    }

    const cityCheck = validateIndianCity(formData.sender_city);
    if (!cityCheck.valid) errors.sender_city = cityCheck.message!;

    const stateCheck = validateIndianState(formData.sender_state);
    if (!stateCheck.valid) errors.sender_state = stateCheck.message!;

    const addrCheck = validateRequiredText(formData.sender_address, 'Pickup Address', 5);
    if (!addrCheck.valid) errors.sender_address = addrCheck.message!;

    setFieldErrors(errors);
    const hasErrors = Object.keys(errors).length > 0;
    if (hasErrors) {
      setValidationError(Object.values(errors)[0]);
      return false;
    }
    setValidationError('');
    return true;
  };

  // Step 2: Receiver validation
  const validateStep2 = (): boolean => {
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(formData.receiver_name, 'Receiver Name');
    if (!nameCheck.valid) errors.receiver_name = nameCheck.message!;

    const phoneCheck = validatePhone(formData.receiver_phone, true, formData.receiver_country);
    if (!phoneCheck.valid) errors.receiver_phone = phoneCheck.message!;

    if (formData.receiver_email.trim()) {
      const emailCheck = validateEmail(formData.receiver_email);
      if (!emailCheck.valid) errors.receiver_email = emailCheck.message!;
    }

    const countryCheck = validateRequiredText(formData.receiver_country, 'Destination Country', 2);
    if (!countryCheck.valid) errors.receiver_country = countryCheck.message!;

    const pinCheck = validatePincode(formData.receiver_pincode, false, formData.receiver_country);
    if (!pinCheck.valid) errors.receiver_pincode = pinCheck.message!;

    const cityCheck = validateRequiredText(formData.receiver_city, 'Receiver City', 2);
    if (!cityCheck.valid) errors.receiver_city = cityCheck.message!;

    const addrCheck = validateRequiredText(formData.receiver_address, 'Delivery Address', 5);
    if (!addrCheck.valid) errors.receiver_address = addrCheck.message!;

    setFieldErrors(errors);
    const hasErrors = Object.keys(errors).length > 0;
    if (hasErrors) {
      setValidationError(Object.values(errors)[0]);
      return false;
    }
    setValidationError('');
    return true;
  };

  // Step 3: Package validation
  const validateStep3 = (): boolean => {
    const errors: Record<string, string> = {};

    const wtCheck = validatePositiveNumber(formData.actual_weight, 'Actual Weight', 0.05, 500);
    if (!wtCheck.valid) errors.actual_weight = wtCheck.message!;

    if (formData.length || formData.width || formData.height) {
      if (!formData.length || Number(formData.length) <= 0) errors.length = 'Enter valid length';
      if (!formData.width || Number(formData.width) <= 0) errors.width = 'Enter valid width';
      if (!formData.height || Number(formData.height) <= 0) errors.height = 'Enter valid height';
    }

    setFieldErrors(errors);
    const hasErrors = Object.keys(errors).length > 0;
    if (hasErrors) {
      setValidationError(Object.values(errors)[0]);
      return false;
    }
    setValidationError('');
    return true;
  };

  const handleStep1Next = () => {
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleStep2Next = () => {
    if (validateStep2()) {
      setStep(3);
    }
  };

  const handleStep3Next = () => {
    if (validateStep3()) {
      handleCalculate();
      setStep(4);
    }
  };

  const handleCalculate = async () => {
    setCalculating(true);
    try {
      const res = await pricingApi.calculate({
        destination_country: formData.receiver_country,
        destination_postal_code: formData.receiver_pincode?.trim() || undefined,
        actual_weight: Number(formData.actual_weight) || 1,
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        category: formData.category
      });
      setOptions(res.options);
      if (res.options.length > 0) setSelectedOption(res.options[0]);
    } catch (err: any) {
      alert('Failed to calculate rates: ' + (err.message || 'Unknown error'));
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
      alert('Failed to create booking: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  // Volumetric weight computation preview
  const volumetricWeight = (formData.length && formData.width && formData.height)
    ? (Number(formData.length) * Number(formData.width) * Number(formData.height)) / 5000
    : null;

  if (bookingSuccess) {
    return (
      <div className="max-w-[1400px] mx-auto">
        <div className="bg-white rounded-3xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] border border-gray-100 p-16 text-center max-w-2xl mx-auto mt-12">
          <CheckCircle size={80} className="text-[#16A34A] mx-auto mb-8" />
          <h2 className="text-3xl font-extrabold text-[#171A17] mb-3">Booking Created Successfully!</h2>
          <p className="text-lg font-medium text-gray-500 mb-10">Booking Number: <strong className="text-[#2C6E35]">{bookingSuccess}</strong></p>
          <button onClick={() => { setBookingSuccess(''); setStep(1); }} className="px-8 py-3.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white rounded-xl font-bold transition-colors shadow-sm">
            Create Another Booking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto space-y-8">
      <PageIntro
        icon={Package}
        title="Create Booking"
        description="Book a new international shipment with full address, package details, and carrier selection."
      />

      {/* Pill Steps */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-2">
        {steps.map((s, idx) => (
          <React.Fragment key={idx}>
            <div className={`px-7 py-2 rounded-full text-[12px] font-extrabold tracking-wide transition-all whitespace-nowrap ${
              step === idx + 1
                ? 'bg-[#2C6E35] text-white shadow-md'
                : step > idx + 1
                ? 'bg-emerald-600 text-white'
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}>
              {step > idx + 1 ? `✓ ${s}` : s}
            </div>
            {idx < steps.length - 1 && <ChevronRight size={14} className="text-gray-300 stroke-[3] shrink-0" />}
          </React.Fragment>
        ))}
      </div>

      {/* Validation Error Banner */}
      {validationError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-5 py-3.5 rounded-2xl text-sm font-bold max-w-4xl shadow-sm flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0 text-red-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Form Area */}
      <form onSubmit={e => e.preventDefault()} className="bg-white rounded-[24px] shadow-[0_4px_24px_-8px_rgba(0,0,0,0.06)] border border-gray-100 p-8 sm:p-10 max-w-4xl">
        
        {/* STEP 1: SENDER */}
        {step === 1 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17] flex items-center gap-2">
                  <User size={18} className="text-[#2C6E35]" /> Sender Information (India Origin)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Pickup details in India with automatic postal resolution</p>
              </div>
              <span className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] bg-[var(--brand-light,#EAF5EB)] px-3 py-1 rounded-full">Step 1 of 5</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Sender Full Name *</label>
                <input 
                  type="text" 
                  placeholder="e.g. Abilash Kumar" 
                  required 
                  value={formData.sender_name} 
                  onChange={e => updateField('sender_name', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_name ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.sender_name && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_name}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Sender Mobile Phone *</label>
                <input 
                  type="tel" 
                  placeholder="e.g. +91 98401 23456" 
                  required 
                  value={formData.sender_phone} 
                  onChange={e => updateField('sender_phone', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_phone ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.sender_phone && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_phone}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Sender Email (Optional)</label>
                <input 
                  type="email" 
                  placeholder="sender@company.com" 
                  value={formData.sender_email} 
                  onChange={e => updateField('sender_email', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_email ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.sender_email && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_email}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5 flex items-center justify-between">
                  <span>Pickup PIN Code (6 digits) *</span>
                  {pincodeLoading && <span className="text-[11px] text-[var(--brand-dark,#1A4A22)] font-medium flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> Verifying...</span>}
                </label>
                <div className="relative">
                  <input 
                    type="text" 
                    maxLength={6} 
                    placeholder="e.g. 600001" 
                    required 
                    value={formData.sender_pincode} 
                    onChange={e => updateField('sender_pincode', e.target.value.replace(/\D/g, ''))} 
                    className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-mono font-bold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.sender_pincode || pincodeError 
                        ? 'border-red-500 ring-2 ring-red-100' 
                        : pincodeSuccess 
                        ? 'border-emerald-500 ring-2 ring-emerald-100' 
                        : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                    }`} 
                  />
                  {pincodeSuccess && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600">
                      <Check size={16} strokeWidth={3} />
                    </span>
                  )}
                </div>
                {pincodeError && <p className="text-xs text-red-600 font-semibold mt-1">{pincodeError}</p>}
                {pincodeSuccess && <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1"><Sparkles size={12} /> {pincodeSuccess}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Pickup City *</label>
                <input 
                  type="text" 
                  placeholder="e.g. Chennai" 
                  required 
                  value={formData.sender_city} 
                  onChange={e => updateField('sender_city', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_city ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.sender_city && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_city}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Pickup State *</label>
                <select 
                  value={formData.sender_state} 
                  onChange={e => updateField('sender_state', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_state ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`}
                >
                  <option value="">Select Indian State</option>
                  {INDIAN_STATES.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                {fieldErrors.sender_state && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_state}</p>}
              </div>

              <div className="col-span-1 sm:col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Pickup Street Address *</label>
                <input 
                  type="text" 
                  placeholder="Door/Flat No, Building, Street, Landmark" 
                  required 
                  value={formData.sender_address} 
                  onChange={e => updateField('sender_address', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_address ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.sender_address && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.sender_address}</p>}
              </div>
            </div>
            
            <button 
              type="button" 
              onClick={handleStep1Next} 
              className="w-full mt-4 py-3.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              Continue to Receiver Details <ArrowRight size={16} strokeWidth={3} />
            </button>
          </div>
        )}

        {/* STEP 2: RECEIVER */}
        {step === 2 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17] flex items-center gap-2">
                  <Globe size={18} className="text-[#2C6E35]" /> Receiver & International Destination
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">International delivery address and recipient contact</p>
              </div>
              <span className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] bg-[var(--brand-light,#EAF5EB)] px-3 py-1 rounded-full">Step 2 of 5</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Recipient Full Name *</label>
                <input 
                  type="text" 
                  placeholder="e.g. John Doe" 
                  required 
                  value={formData.receiver_name} 
                  onChange={e => updateField('receiver_name', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_name ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.receiver_name && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_name}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Destination Country *</label>
                <select
                  value={formData.receiver_country}
                  onChange={e => {
                    const newCountry = e.target.value;
                    const oldDial = COUNTRY_DIAL_CODES[formData.receiver_country] || '';
                    const newDial = COUNTRY_DIAL_CODES[newCountry] || '';
                    let updatedPhone = formData.receiver_phone;
                    if (oldDial && updatedPhone.startsWith(oldDial)) {
                      const localPart = updatedPhone.slice(oldDial.length).trim();
                      updatedPhone = newDial ? `${newDial} ${localPart}` : localPart;
                    }
                    setFormData(prev => ({
                      ...prev,
                      receiver_country: newCountry,
                      receiver_phone: updatedPhone,
                    }));
                  }}
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_country ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`}
                >
                  {POPULAR_COUNTRIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                {fieldErrors.receiver_country && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_country}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">
                  Recipient Phone Number *
                  {COUNTRY_DIAL_CODES[formData.receiver_country] && (
                    <span className="ml-2 text-emerald-700 font-semibold text-xs">
                      ({COUNTRY_DIAL_CODES[formData.receiver_country]})
                    </span>
                  )}
                </label>
                <div className="flex shadow-sm rounded-xl overflow-hidden">
                  <span className="inline-flex items-center px-3.5 bg-[#EAF5EB] border border-r-0 border-gray-200 text-xs font-black text-[#1A4A22] whitespace-nowrap">
                    {COUNTRY_DIAL_CODES[formData.receiver_country] || '+??'}
                  </span>
                  <input 
                    type="tel" 
                    placeholder={getPhonePlaceholder(formData.receiver_country)} 
                    required 
                    value={(() => {
                      const dialCode = COUNTRY_DIAL_CODES[formData.receiver_country] || '';
                      const stored = formData.receiver_phone || '';
                      if (dialCode && stored.startsWith(dialCode)) {
                        return stored.slice(dialCode.length).trimStart();
                      }
                      return stored;
                    })()} 
                    onChange={e => {
                      const dialCode = COUNTRY_DIAL_CODES[formData.receiver_country] || '';
                      const digits = e.target.value.replace(/[^0-9\s\-]/g, '');
                      updateField('receiver_phone', dialCode ? `${dialCode} ${digits}`.trim() : digits);
                    }} 
                    className={`flex-1 px-4 py-3 bg-[#F8FAFC] border rounded-r-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.receiver_phone ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                    }`} 
                  />
                </div>
                {fieldErrors.receiver_phone && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_phone}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-[13px] font-bold text-[#334155]">Postal / ZIP Code *</label>
                  {receiverPincodeLoading && <span className="text-[11px] text-[var(--brand-dark,#1A4A22)] font-medium flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> Fetching country...</span>}
                </div>
                <input 
                  type="text" 
                  placeholder="e.g. 90210 / SW1A 1AA" 
                  required 
                  value={formData.receiver_pincode} 
                  onChange={e => updateField('receiver_pincode', e.target.value.toUpperCase())} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-mono font-bold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_pincode || receiverPincodeError ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.receiver_pincode && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_pincode}</p>}
                {receiverPincodeError && <p className="text-xs text-red-600 font-semibold mt-1">{receiverPincodeError}</p>}
                {receiverPincodeSuccess && <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1"><Sparkles size={12} /> {receiverPincodeSuccess}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Destination City *</label>
                <input 
                  type="text" 
                  placeholder="e.g. Los Angeles / London" 
                  required 
                  value={formData.receiver_city} 
                  onChange={e => updateField('receiver_city', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_city ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.receiver_city && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_city}</p>}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">State / Province / County</label>
                <input 
                  type="text" 
                  placeholder="e.g. California / Greater London" 
                  value={formData.receiver_state} 
                  onChange={e => updateField('receiver_state', e.target.value)} 
                  className="w-full px-4 py-3 bg-[#F8FAFC] border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 transition-all" 
                />
              </div>

              <div className="col-span-1 sm:col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Recipient Full Address *</label>
                <input 
                  type="text" 
                  placeholder="Suite, Unit, Building, Street Address" 
                  required 
                  value={formData.receiver_address} 
                  onChange={e => updateField('receiver_address', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_address ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.receiver_address && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.receiver_address}</p>}
              </div>
            </div>
            
            <div className="flex gap-4 pt-2">
              <button 
                type="button" 
                onClick={() => { setValidationError(''); setStep(1); }} 
                className="w-1/3 py-3.5 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-xl transition-all cursor-pointer"
              >
                Back
              </button>
              <button 
                type="button" 
                onClick={handleStep2Next} 
                className="w-2/3 py-3.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Continue to Package Details <ArrowRight size={16} strokeWidth={3} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: PACKAGE */}
        {step === 3 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17] flex items-center gap-2">
                  <Package size={18} className="text-[#2C6E35]" /> Package Weight & Dimensions
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Cargo category, dead weight, and box dimensions</p>
              </div>
              <span className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] bg-[var(--brand-light,#EAF5EB)] px-3 py-1 rounded-full">Step 3 of 5</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Cargo Category *</label>
                <select 
                  value={formData.category} 
                  onChange={e => updateField('category', e.target.value)} 
                  className="w-full px-4 py-3 bg-[#F8FAFC] border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 transition-all"
                >
                  {CARGO_CATEGORIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Actual Scale Weight (kg) *</label>
                <input 
                  type="number" 
                  step="0.1" 
                  min="0.1" 
                  required 
                  value={formData.actual_weight} 
                  onChange={e => updateField('actual_weight', e.target.value)} 
                  className={`w-full px-4 py-3 bg-[#F8FAFC] border rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.actual_weight ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`} 
                />
                {fieldErrors.actual_weight && <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.actual_weight}</p>}
              </div>

              <div className="col-span-1 sm:col-span-2">
                <label className="block text-[13px] font-bold text-[#334155] mb-1.5">Box Dimensions in cm (L × W × H) - Optional</label>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <input 
                      type="number" 
                      min="1" 
                      placeholder="Length (cm)" 
                      value={formData.length} 
                      onChange={e => updateField('length', e.target.value)} 
                      className="w-full px-4 py-3 bg-[#F8FAFC] border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 transition-all" 
                    />
                    {fieldErrors.length && <p className="text-xs text-red-600 mt-1">{fieldErrors.length}</p>}
                  </div>
                  <div>
                    <input 
                      type="number" 
                      min="1" 
                      placeholder="Width (cm)" 
                      value={formData.width} 
                      onChange={e => updateField('width', e.target.value)} 
                      className="w-full px-4 py-3 bg-[#F8FAFC] border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 transition-all" 
                    />
                    {fieldErrors.width && <p className="text-xs text-red-600 mt-1">{fieldErrors.width}</p>}
                  </div>
                  <div>
                    <input 
                      type="number" 
                      min="1" 
                      placeholder="Height (cm)" 
                      value={formData.height} 
                      onChange={e => updateField('height', e.target.value)} 
                      className="w-full px-4 py-3 bg-[#F8FAFC] border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 transition-all" 
                    />
                    {fieldErrors.height && <p className="text-xs text-red-600 mt-1">{fieldErrors.height}</p>}
                  </div>
                </div>
                {volumetricWeight !== null && (
                  <p className="text-xs font-semibold text-[var(--brand-dark,#1A4A22)] bg-[var(--brand-light,#EAF5EB)] px-3 py-1.5 rounded-lg mt-2 inline-block">
                    Volumetric Weight: {volumetricWeight.toFixed(2)} kg (Billed at higher of {formData.actual_weight}kg vs {volumetricWeight.toFixed(2)}kg)
                  </p>
                )}
              </div>
            </div>
            
            <div className="flex gap-4 pt-2">
              <button 
                type="button" 
                onClick={() => { setValidationError(''); setStep(2); }} 
                className="w-1/3 py-3.5 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-xl transition-all cursor-pointer"
              >
                Back
              </button>
              <button 
                type="button" 
                onClick={handleStep3Next} 
                className="w-2/3 py-3.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Calculate Live Rates <ArrowRight size={16} strokeWidth={3} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: COURIER SELECTION */}
        {step === 4 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17] flex items-center gap-2">
                  <Sparkles size={18} className="text-[#2C6E35]" /> Select Courier & Service
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Route: {formData.sender_city}, India ➔ {formData.receiver_country}</p>
              </div>
              <span className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] bg-[var(--brand-light,#EAF5EB)] px-3 py-1 rounded-full">Step 4 of 5</span>
            </div>
            
            {calculating ? (
              <div className="py-16 flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-[var(--brand-dark,#1A4A22)] mb-4" size={36} />
                <p className="text-gray-500 font-semibold text-sm">Calculating real-time carrier rates...</p>
              </div>
            ) : options.length === 0 ? (
              <div className="py-10 text-center bg-red-50 rounded-2xl border border-red-100 text-red-600 font-bold text-sm">
                No couriers available for this route / weight configuration.
              </div>
            ) : (
              <div className="space-y-3">
                {options.map((opt, i) => (
                  <div 
                    key={i} 
                    onClick={() => setSelectedOption(opt)}
                    className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      selectedOption?.courier_name === opt.courier_name && selectedOption?.service_name === opt.service_name
                        ? 'border-[#2C6E35] bg-[var(--brand-light,#EAF5EB)]/60 shadow-xs' 
                        : 'border-[#F1F5F9] hover:border-[var(--brand-tint-border,#C6E6C9)] bg-white'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="font-extrabold text-base text-[#171A17] flex items-center gap-2">
                          {opt.courier_name} 
                          <span className="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">{opt.service_name}</span>
                          {opt.zone && (
                            <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                              Zone {opt.zone}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-medium text-gray-500 mt-1">
                          Estimated Transit: <strong className="text-gray-700">{opt.estimated_days}</strong>
                          {opt.zone_match_type && (
                            <span className="ml-2 text-gray-400">
                              (via {opt.zone_match_type}{opt.zone_match_value ? ` ${opt.zone_match_value}` : ''})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-extrabold text-xl text-[#2C6E35]">₹{opt.total.toFixed(0)}</div>
                        <div className="text-[11px] font-bold text-gray-400 uppercase">Chargeable: {opt.chargeable_weight} kg</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            
            <div className="flex gap-4 pt-2">
              <button 
                type="button" 
                onClick={() => { setValidationError(''); setStep(3); }} 
                className="w-1/3 py-3.5 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-xl transition-all cursor-pointer"
              >
                Back
              </button>
              <button 
                type="button" 
                onClick={() => setStep(5)} 
                disabled={!selectedOption || calculating} 
                className="w-2/3 py-3.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                Review & Confirm <ArrowRight size={16} strokeWidth={3} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: REVIEW & CONFIRM */}
        {step === 5 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17] flex items-center gap-2">
                  <CheckCircle size={18} className="text-emerald-600" /> Review & Confirm Booking
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Please review all consignee and cargo information before booking</p>
              </div>
              <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">Final Step</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Sender Card */}
              <div className="bg-gray-50 p-4 rounded-xl border border-gray-200/80 space-y-1.5 text-xs">
                <span className="font-bold text-gray-500 uppercase tracking-wider text-[10px]">Pickup From</span>
                <div className="font-bold text-sm text-gray-900">{formData.sender_name}</div>
                <div className="text-gray-600">{formData.sender_phone}</div>
                <div className="text-gray-600">{formData.sender_address}</div>
                <div className="font-semibold text-emerald-800">{formData.sender_city}, {formData.sender_state} - {formData.sender_pincode}</div>
              </div>

              {/* Receiver Card */}
              <div className="bg-gray-50 p-4 rounded-xl border border-gray-200/80 space-y-1.5 text-xs">
                <span className="font-bold text-gray-500 uppercase tracking-wider text-[10px]">Deliver To</span>
                <div className="font-bold text-sm text-gray-900">{formData.receiver_name}</div>
                <div className="text-gray-600">{formData.receiver_phone}</div>
                <div className="text-gray-600">{formData.receiver_address}</div>
                <div className="font-semibold text-emerald-800">{formData.receiver_city}, {formData.receiver_country} - {formData.receiver_pincode}</div>
              </div>
            </div>

            {/* Courier & Cost Card */}
            {selectedOption && (
              <div className="bg-[var(--brand-light,#EAF5EB)]/60 p-5 rounded-xl border border-[var(--brand-tint-border,#C6E6C9)] flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[var(--brand-dark,#1A4A22)]">Selected Carrier</span>
                  <div className="font-extrabold text-base text-gray-900">{selectedOption.courier_name} — {selectedOption.service_name}</div>
                  <div className="text-xs text-gray-600 mt-0.5">Est. Transit: {selectedOption.estimated_days} | Weight: {formData.actual_weight} kg</div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-[var(--brand-dark,#1A4A22)]">Total Price</span>
                  <div className="font-extrabold text-2xl text-[var(--brand-dark,#1A4A22)]">₹{selectedOption.total.toFixed(0)}</div>
                </div>
              </div>
            )}

            <div className="flex gap-4 pt-2">
              <button 
                type="button" 
                onClick={() => { setValidationError(''); setStep(4); }} 
                className="w-1/3 py-3.5 bg-[#F1F5F9] hover:bg-gray-200 text-[#475569] font-extrabold rounded-xl transition-all cursor-pointer"
              >
                Back
              </button>
              <button 
                type="button" 
                onClick={handleSubmit} 
                disabled={!selectedOption || loading} 
                className="w-2/3 py-3.5 bg-[#16A34A] hover:bg-green-700 text-white font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} strokeWidth={3} />}
                Confirm & Create Shipment
              </button>
            </div>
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
