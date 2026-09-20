'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { shipmentsApi, pricingApi, CourierOption, ShipmentCreate } from '@/lib/api';
import { 
  Loader2, CheckCircle, Package, MapPin, User, Phone, Mail, 
  Globe, AlertCircle, Check, Sparkles, RefreshCw, Copy, PlusCircle, ArrowRight,
  Zap, CheckCircle2, Lock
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
import SearchableCountrySelect from './SearchableCountrySelect';
import PageIntro from './PageIntro';

const CARGO_CATEGORIES = [
  { value: 'documents', label: 'Documents & Printed Papers', desc: 'Passports, legal contracts, certificates' },
  { value: 'parcel', label: 'Commercial Sample / Parcel', desc: 'B2B export samples, trade goods' },
  { value: 'food', label: 'Homemade Food Items & Sweets', desc: 'Packaged dry snacks, spices, sweets' },
  { value: 'medicines', label: 'Prescription Medicines (Form 12B)', desc: 'Doctor Rx certified medicines' },
  { value: 'electronics', label: 'Electronics & Batteries', desc: 'Hardware, battery devices' },
  { value: 'cosmetics', label: 'Cosmetics, Powders & Liquids', desc: 'Personal care, powders, toiletries' },
  { value: 'garments', label: 'Readymade Garments & Textiles', desc: 'Fabrics, clothing, fashion wear' },
  { value: 'excess_baggage', label: 'Personal Effects & Baggage', desc: 'Relocation items, personal belongings' },
];

function CreateBookingInner() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [copiedBooking, setCopiedBooking] = useState(false);
  const [activeSection, setActiveSection] = useState<number>(1);
  const [parcelSectionActive, setParcelSectionActive] = useState<boolean>(false);
  const section3Ref = React.useRef<HTMLDivElement>(null);
  
  const [validationError, setValidationError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  
  // Pincode lookup state for sender
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeSuccess, setPincodeSuccess] = useState('');
  const [pincodeError, setPincodeError] = useState('');

  // Postal lookup state for receiver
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

  // Handle Country selection with automatic phone dial code update
  const handleCountryChange = (newCountry: string) => {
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
  };

  // Rate calculation trigger
  const calculateRates = useCallback(async (silent = false) => {
    const weightNum = Number(formData.actual_weight);
    if (!formData.receiver_country || !weightNum || weightNum <= 0) {
      return;
    }

    setCalculating(true);
    try {
      const res = await pricingApi.calculate({
        destination_country: formData.receiver_country,
        destination_postal_code: formData.receiver_pincode?.trim() || undefined,
        actual_weight: weightNum,
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        category: formData.category
      });
      setOptions(res.options || []);
      if (res.options && res.options.length > 0) {
        // Keep current selected option if still present in options, otherwise select the first
        setSelectedOption(prev => {
          if (prev) {
            const match = res.options.find(
              o => o.courier_name === prev.courier_name && o.service_name === prev.service_name
            );
            if (match) return match;
          }
          return res.options[0];
        });
      } else {
        setSelectedOption(null);
      }
    } catch (err: any) {
      if (!silent) {
        alert('Failed to calculate rates: ' + (err.message || 'Unknown error'));
      }
    } finally {
      setCalculating(false);
    }
  }, [formData.receiver_country, formData.receiver_pincode, formData.actual_weight, formData.length, formData.width, formData.height, formData.category]);

  // Debounced rate recalculation whenever package/destination fields change (only when Section 3 is active)
  useEffect(() => {
    if (!parcelSectionActive) return;
    const timer = setTimeout(() => {
      if (formData.receiver_country && Number(formData.actual_weight) > 0) {
        calculateRates(true);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [parcelSectionActive, formData.receiver_country, formData.receiver_pincode, formData.actual_weight, formData.length, formData.width, formData.height, formData.category, calculateRates]);

  // Validate Receiver Details (and Sender if filled) before advancing to Section 3
  const validateReceiverDetails = (): boolean => {
    const errors: Record<string, string> = {};

    // Receiver Validations
    const countryCheck = validateRequiredText(formData.receiver_country, 'Destination Country', 2);
    if (!countryCheck.valid) errors.receiver_country = countryCheck.message!;

    const receiverNameCheck = validateFullName(formData.receiver_name, 'Receiver Name');
    if (!receiverNameCheck.valid) errors.receiver_name = receiverNameCheck.message!;

    const receiverPhoneCheck = validatePhone(formData.receiver_phone, true, formData.receiver_country);
    if (!receiverPhoneCheck.valid) errors.receiver_phone = receiverPhoneCheck.message!;

    if (formData.receiver_email.trim()) {
      const emailCheck = validateEmail(formData.receiver_email);
      if (!emailCheck.valid) errors.receiver_email = emailCheck.message!;
    }

    const receiverPinCheck = validatePincode(formData.receiver_pincode, false, formData.receiver_country);
    if (!receiverPinCheck.valid) errors.receiver_pincode = receiverPinCheck.message!;

    const receiverCityCheck = validateRequiredText(formData.receiver_city, 'Receiver City', 2);
    if (!receiverCityCheck.valid) errors.receiver_city = receiverCityCheck.message!;

    const receiverAddrCheck = validateRequiredText(formData.receiver_address, 'Delivery Address', 5);
    if (!receiverAddrCheck.valid) errors.receiver_address = receiverAddrCheck.message!;

    if (Object.keys(errors).length > 0) {
      setFieldErrors(prev => ({ ...prev, ...errors }));
      const firstError = Object.values(errors)[0];
      setValidationError(firstError);
      return false;
    }

    setValidationError('');
    return true;
  };

  const handleContinueToParcel = () => {
    if (!validateReceiverDetails()) {
      return;
    }
    setParcelSectionActive(true);
    setActiveSection(3);
    calculateRates(false);
    setTimeout(() => {
      section3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
  };

  // Comprehensive Single-Page Validation
  const validateAll = (): boolean => {
    const errors: Record<string, string> = {};

    // 1. Sender Validations
    const senderNameCheck = validateFullName(formData.sender_name, 'Sender Name');
    if (!senderNameCheck.valid) errors.sender_name = senderNameCheck.message!;

    const senderPhoneCheck = validateIndianPhone(formData.sender_phone);
    if (!senderPhoneCheck.valid) errors.sender_phone = senderPhoneCheck.message!;

    if (formData.sender_email.trim()) {
      const emailCheck = validateEmail(formData.sender_email);
      if (!emailCheck.valid) errors.sender_email = emailCheck.message!;
    }

    const senderPinCheck = validatePincode(formData.sender_pincode, true);
    if (!senderPinCheck.valid) {
      errors.sender_pincode = senderPinCheck.message!;
    } else if (pincodeError) {
      errors.sender_pincode = pincodeError;
    }

    const senderCityCheck = validateIndianCity(formData.sender_city);
    if (!senderCityCheck.valid) errors.sender_city = senderCityCheck.message!;

    const senderStateCheck = validateIndianState(formData.sender_state);
    if (!senderStateCheck.valid) errors.sender_state = senderStateCheck.message!;

    const senderAddrCheck = validateRequiredText(formData.sender_address, 'Pickup Address', 5);
    if (!senderAddrCheck.valid) errors.sender_address = senderAddrCheck.message!;

    // 2. Receiver Validations
    const receiverNameCheck = validateFullName(formData.receiver_name, 'Receiver Name');
    if (!receiverNameCheck.valid) errors.receiver_name = receiverNameCheck.message!;

    const receiverPhoneCheck = validatePhone(formData.receiver_phone, true, formData.receiver_country);
    if (!receiverPhoneCheck.valid) errors.receiver_phone = receiverPhoneCheck.message!;

    if (formData.receiver_email.trim()) {
      const emailCheck = validateEmail(formData.receiver_email);
      if (!emailCheck.valid) errors.receiver_email = emailCheck.message!;
    }

    const countryCheck = validateRequiredText(formData.receiver_country, 'Destination Country', 2);
    if (!countryCheck.valid) errors.receiver_country = countryCheck.message!;

    const receiverPinCheck = validatePincode(formData.receiver_pincode, false, formData.receiver_country);
    if (!receiverPinCheck.valid) errors.receiver_pincode = receiverPinCheck.message!;

    const receiverCityCheck = validateRequiredText(formData.receiver_city, 'Receiver City', 2);
    if (!receiverCityCheck.valid) errors.receiver_city = receiverCityCheck.message!;

    const receiverAddrCheck = validateRequiredText(formData.receiver_address, 'Delivery Address', 5);
    if (!receiverAddrCheck.valid) errors.receiver_address = receiverAddrCheck.message!;

    // 3. Package Validations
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
      const firstError = Object.values(errors)[0];
      setValidationError(firstError);
      return false;
    }

    if (!selectedOption) {
      setValidationError('Please select a live courier option in Column 3 before confirming.');
      return false;
    }

    setValidationError('');
    return true;
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll()) return;
    if (!selectedOption) return;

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

  const handleResetForm = () => {
    setBookingSuccess('');
    setParcelSectionActive(false);
    setActiveSection(1);
    setFormData({
      sender_name: '',
      sender_phone: '',
      sender_email: '',
      sender_address: '',
      sender_city: '',
      sender_pincode: '',
      sender_state: '',
      receiver_name: '',
      receiver_phone: '',
      receiver_email: '',
      receiver_address: '',
      receiver_city: '',
      receiver_state: '',
      receiver_pincode: '',
      receiver_country: 'United States',
      actual_weight: '1',
      length: '',
      width: '',
      height: '',
      category: 'documents',
    });
    setOptions([]);
    setSelectedOption(null);
    setValidationError('');
    setFieldErrors({});
    setPincodeSuccess('');
    setPincodeError('');
    setReceiverPincodeSuccess('');
    setReceiverPincodeError('');
  };

  const handleCopyBooking = () => {
    if (bookingSuccess) {
      navigator.clipboard.writeText(bookingSuccess);
      setCopiedBooking(true);
      setTimeout(() => setCopiedBooking(false), 2000);
    }
  };

  // Volumetric weight computation preview
  const volumetricWeight = (formData.length && formData.width && formData.height)
    ? (Number(formData.length) * Number(formData.width) * Number(formData.height)) / 5000
    : null;

  if (bookingSuccess) {
    return (
      <div className="max-w-[1500px] mx-auto px-2">
        <div className="bg-white rounded-3xl shadow-[0_10px_35px_-8px_rgba(0,0,0,0.07)] border border-emerald-100 p-10 md:p-14 text-center max-w-xl mx-auto mt-8">
          <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle size={48} className="text-emerald-600" />
          </div>
          <h2 className="text-2xl md:text-3xl font-black text-gray-900 mb-2">Shipment Booked Successfully!</h2>
          <p className="text-sm font-medium text-gray-500 mb-6">
            The booking has been registered in the system with immediate AWB reservation.
          </p>

          <div className="bg-gray-50 border border-gray-200/80 rounded-2xl p-5 mb-8 flex items-center justify-between">
            <div className="text-left">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400">Booking Reference</span>
              <div className="text-xl font-mono font-black text-[#2C6E35]">{bookingSuccess}</div>
            </div>
            <button
              onClick={handleCopyBooking}
              type="button"
              className="px-4 py-2 bg-white border border-gray-200 hover:border-gray-300 rounded-xl text-xs font-bold text-gray-700 flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            >
              {copiedBooking ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              {copiedBooking ? 'Copied!' : 'Copy'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={handleResetForm}
              className="px-6 py-3 bg-[#2C6E35] hover:bg-[#1A4A22] text-white rounded-xl text-sm font-extrabold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlusCircle size={16} /> Create Another Booking
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageIntro
          icon={Package}
          title="Quick Admin Booking Console"
          description="Single-screen dispatch terminal: enter origin, destination, and parcel details for instant 1-click booking."
        />
        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => calculateRates(false)}
            disabled={calculating}
            className="px-3.5 py-2 bg-white border border-gray-200 hover:border-[#2C6E35] text-xs font-bold text-gray-700 rounded-xl flex items-center gap-2 transition-all shadow-2xs hover:shadow-xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={calculating ? 'animate-spin text-[#2C6E35]' : 'text-gray-500'} />
            {calculating ? 'Updating Rates...' : 'Recalculate Rates'}
          </button>
        </div>
      </div>

      {/* Validation Error Alert */}
      {validationError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold shadow-xs flex items-center gap-2.5 animate-in fade-in">
          <AlertCircle size={16} className="shrink-0 text-red-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 3-COLUMN BOOKING FORM */}
      <form onSubmit={handleBookingSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          
          {/* ================= COLUMN 1: SENDER (INDIA ORIGIN) ================= */}
          <div 
            onClick={() => setActiveSection(1)}
            className={`bg-white rounded-[22px] border transition-all duration-200 p-5 sm:p-6 space-y-4 ${
              activeSection === 1 
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-[0_8px_30px_-6px_rgba(44,110,53,0.15)]' 
                : 'border-gray-100 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.05)] hover:border-gray-200'
            }`}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs transition-colors ${
                  activeSection === 1 ? 'bg-[#2C6E35] text-white shadow-xs' : 'bg-emerald-50 text-[#2C6E35]'
                }`}>
                  1
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
                    <User size={15} className="text-[#2C6E35]" /> Sender Details
                  </h3>
                  <p className="text-[11px] text-gray-400 font-medium">Pickup Origin (India)</p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                India (IN)
              </span>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Sender Full Name <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  placeholder="e.g. Abilash Kumar" 
                  required 
                  value={formData.sender_name} 
                  onChange={e => updateField('sender_name', e.target.value)} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_name ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.sender_name && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_name}</p>}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Mobile Phone (+91) <span className="text-red-500">*</span>
                </label>
                <input 
                  type="tel" 
                  placeholder="e.g. 9840123456" 
                  required 
                  value={formData.sender_phone} 
                  onChange={e => updateField('sender_phone', e.target.value)} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_phone ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.sender_phone && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_phone}</p>}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Sender Email (Optional)
                </label>
                <input 
                  type="email" 
                  placeholder="sender@company.com" 
                  value={formData.sender_email} 
                  onChange={e => updateField('sender_email', e.target.value)} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.sender_email ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.sender_email && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_email}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                    Pickup PIN Code <span className="text-red-500">*</span>
                  </label>
                  {pincodeLoading && (
                    <span className="text-[10px] text-[#2C6E35] font-semibold flex items-center gap-1">
                      <Loader2 size={10} className="animate-spin" /> Verifying...
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input 
                    type="text" 
                    maxLength={6} 
                    placeholder="600001" 
                    required 
                    value={formData.sender_pincode} 
                    onChange={e => updateField('sender_pincode', e.target.value.replace(/\D/g, ''))} 
                    className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-mono font-bold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.sender_pincode || pincodeError 
                        ? 'border-red-500 ring-2 ring-red-100' 
                        : pincodeSuccess 
                        ? 'border-emerald-500 ring-2 ring-emerald-100' 
                        : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                    }`} 
                  />
                  {pincodeSuccess && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
                {pincodeError && <p className="text-[11px] text-red-600 font-medium mt-1">{pincodeError}</p>}
                {pincodeSuccess && <p className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1"><Sparkles size={11} /> {pincodeSuccess}</p>}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    placeholder="Chennai" 
                    required 
                    value={formData.sender_city} 
                    onChange={e => updateField('sender_city', e.target.value)} 
                    className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.sender_city ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                    }`} 
                  />
                  {fieldErrors.sender_city && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_city}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                    State <span className="text-red-500">*</span>
                  </label>
                  <select 
                    value={formData.sender_state} 
                    onChange={e => updateField('sender_state', e.target.value)} 
                    className={`w-full px-2.5 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.sender_state ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                    }`}
                  >
                    <option value="">Select State</option>
                    {INDIAN_STATES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  {fieldErrors.sender_state && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_state}</p>}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Pickup Street Address <span className="text-red-500">*</span>
                </label>
                <textarea 
                  rows={2}
                  placeholder="Door/Flat No, Building, Street, Landmark" 
                  required 
                  value={formData.sender_address} 
                  onChange={e => updateField('sender_address', e.target.value)} 
                  className={`w-full px-3 py-2 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all resize-none ${
                    fieldErrors.sender_address ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.sender_address && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_address}</p>}
              </div>
            </div>
          </div>

          {/* ================= COLUMN 2: RECEIVER (DESTINATION) ================= */}
          <div 
            onClick={() => setActiveSection(2)}
            className={`bg-white rounded-[22px] border transition-all duration-200 p-5 sm:p-6 space-y-4 ${
              activeSection === 2 
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-[0_8px_30px_-6px_rgba(44,110,53,0.15)]' 
                : 'border-gray-100 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.05)] hover:border-gray-200'
            }`}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs transition-colors ${
                  activeSection === 2 ? 'bg-[#2C6E35] text-white shadow-xs' : 'bg-emerald-50 text-[#2C6E35]'
                }`}>
                  2
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
                    <Globe size={15} className="text-[#2C6E35]" /> Receiver Details
                  </h3>
                  <p className="text-[11px] text-gray-400 font-medium">International Consignee</p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                Destination
              </span>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Destination Country Select */}
              <div>
                <SearchableCountrySelect
                  label="Destination Country"
                  required
                  value={formData.receiver_country}
                  onChange={handleCountryChange}
                  showPopularShortcuts={true}
                  error={fieldErrors.receiver_country}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Recipient Full Name <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  placeholder="e.g. John Doe / Sarah Smith" 
                  required 
                  value={formData.receiver_name} 
                  onChange={e => updateField('receiver_name', e.target.value)} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_name ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.receiver_name && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_name}</p>}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Recipient Phone Number <span className="text-red-500">*</span>
                </label>
                <div className="flex shadow-2xs rounded-xl overflow-hidden">
                  <span className="inline-flex items-center px-2.5 bg-[#EAF5EB] border border-r-0 border-gray-200 text-xs font-black text-[#1A4A22] whitespace-nowrap">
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
                    className={`flex-1 px-3 py-2.5 bg-[#F8FAFC] border rounded-r-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.receiver_phone ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                    }`} 
                  />
                </div>
                {fieldErrors.receiver_phone && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_phone}</p>}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Recipient Email (Optional)
                </label>
                <input 
                  type="email" 
                  placeholder="receiver@client.com" 
                  value={formData.receiver_email} 
                  onChange={e => updateField('receiver_email', e.target.value)} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_email ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.receiver_email && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_email}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                    Postal / ZIP Code <span className="text-red-500">*</span>
                  </label>
                  {receiverPincodeLoading && (
                    <span className="text-[10px] text-[#2C6E35] font-semibold flex items-center gap-1">
                      <Loader2 size={10} className="animate-spin" /> Resolving...
                    </span>
                  )}
                </div>
                <input 
                  type="text" 
                  placeholder="e.g. 90210 / SW1A 1AA" 
                  required 
                  value={formData.receiver_pincode} 
                  onChange={e => updateField('receiver_pincode', e.target.value.toUpperCase())} 
                  className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-mono font-bold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                    fieldErrors.receiver_pincode || receiverPincodeError 
                      ? 'border-red-500 ring-2 ring-red-100' 
                      : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.receiver_pincode && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_pincode}</p>}
                {receiverPincodeError && <p className="text-[11px] text-red-600 font-medium mt-1">{receiverPincodeError}</p>}
                {receiverPincodeSuccess && <p className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1"><Sparkles size={11} /> {receiverPincodeSuccess}</p>}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    placeholder="e.g. London" 
                    required 
                    value={formData.receiver_city} 
                    onChange={e => updateField('receiver_city', e.target.value)} 
                    className={`w-full px-3 py-2.5 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all ${
                      fieldErrors.receiver_city ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                    }`} 
                  />
                  {fieldErrors.receiver_city && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_city}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                    State / Province
                  </label>
                  <input 
                    type="text" 
                    placeholder="e.g. CA / Greater London" 
                    value={formData.receiver_state} 
                    onChange={e => updateField('receiver_state', e.target.value)} 
                    className="w-full px-3 py-2.5 bg-[#F8FAFC] border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20 transition-all" 
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Recipient Full Address <span className="text-red-500">*</span>
                </label>
                <textarea 
                  rows={2}
                  placeholder="Suite, Unit, Building, Street Address" 
                  required 
                  value={formData.receiver_address} 
                  onChange={e => updateField('receiver_address', e.target.value)} 
                  className={`w-full px-3 py-2 bg-[#F8FAFC] border rounded-xl text-xs font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-all resize-none ${
                    fieldErrors.receiver_address ? 'border-red-500 ring-2 ring-red-100' : 'border-gray-200 focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.receiver_address && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.receiver_address}</p>}
              </div>

              {/* Primary CTA button at bottom of Receiver Details */}
              <button
                type="button"
                onClick={handleContinueToParcel}
                className="w-full mt-2 py-3 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-extrabold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm active:scale-[0.99]"
              >
                <span>Continue to Parcel &amp; Carrier</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          {/* ================= COLUMN 3: PACKAGE & LIVE CARRIER BOOKING ================= */}
          <div 
            ref={section3Ref}
            onClick={() => {
              if (parcelSectionActive) {
                setActiveSection(3);
              }
            }}
            className={`rounded-[22px] border transition-all duration-200 p-5 sm:p-6 space-y-4 ${
              !parcelSectionActive
                ? 'bg-slate-50/70 border-slate-200 opacity-75 shadow-none'
                : activeSection === 3 
                ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/20 shadow-[0_8px_30px_-6px_rgba(44,110,53,0.15)]' 
                : 'bg-white border-gray-100 shadow-[0_4px_20px_-6px_rgba(0,0,0,0.05)] hover:border-gray-200'
            }`}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 gap-2">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs transition-colors ${
                  !parcelSectionActive
                    ? 'bg-slate-200 text-slate-500'
                    : activeSection === 3 
                    ? 'bg-[#2C6E35] text-white shadow-xs' 
                    : 'bg-emerald-50 text-[#2C6E35]'
                }`}>
                  {!parcelSectionActive ? <Lock size={13} /> : 3}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
                    <Package size={15} className={parcelSectionActive ? "text-[#2C6E35]" : "text-slate-400"} /> Parcel &amp; Carrier Selection
                    {parcelSectionActive && (
                      <Sparkles size={14} className="text-amber-500 animate-pulse" />
                    )}
                  </h3>
                  <p className="text-[11px] text-gray-400 font-medium">Weight, rates, and 1-click dispatch</p>
                </div>
              </div>

              {/* Status Indicator / Active Rates Badge */}
              {!parcelSectionActive ? (
                <span className="px-2.5 py-1 rounded-xl text-[10px] font-bold uppercase tracking-wider bg-slate-200/80 text-slate-500 border border-slate-300/80 flex items-center gap-1.5 shadow-2xs">
                  <Lock size={11} />
                  <span>Locked</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSection(3);
                    calculateRates(false);
                  }}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs bg-[#EAF5EB] text-[#1A4A22] border border-[#C6E6C9] ring-1 ring-emerald-400"
                  title="Active Rates"
                >
                  <Zap size={13} className="text-amber-500 fill-amber-400 animate-bounce" />
                  <span>Active Rates</span>
                </button>
              )}
            </div>

            {/* Locked Notice Banner */}
            {!parcelSectionActive && (
              <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-3 text-center text-xs font-semibold text-amber-800 flex items-center justify-center gap-2">
                <Lock size={13} className="text-amber-600 shrink-0" />
                <span>Complete Receiver Details &amp; click <strong>&quot;Continue to Parcel &amp; Carrier &rarr;&quot;</strong> to unlock.</span>
              </div>
            )}

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Cargo Category <span className="text-red-500">*</span>
                </label>
                <select 
                  disabled={!parcelSectionActive}
                  value={formData.category} 
                  onChange={e => updateField('category', e.target.value)} 
                  className={`w-full px-3 py-2 border rounded-xl text-xs font-semibold text-gray-900 focus:outline-none transition-all ${
                    !parcelSectionActive
                      ? 'bg-slate-100/80 border-gray-200 text-gray-400 cursor-not-allowed'
                      : 'bg-[#F8FAFC] border-gray-200 focus:bg-white focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`}
                >
                  {CARGO_CATEGORIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Actual Scale Weight (kg) <span className="text-red-500">*</span>
                </label>
                <input 
                  type="number" 
                  step="0.1" 
                  min="0.1" 
                  required 
                  disabled={!parcelSectionActive}
                  value={formData.actual_weight} 
                  onChange={e => updateField('actual_weight', e.target.value)} 
                  className={`w-full px-3 py-2 border rounded-xl text-xs font-mono font-bold text-gray-900 focus:outline-none transition-all ${
                    !parcelSectionActive
                      ? 'bg-slate-100/80 border-gray-200 text-gray-400 cursor-not-allowed'
                      : fieldErrors.actual_weight 
                      ? 'bg-[#F8FAFC] border-red-500 ring-2 ring-red-100' 
                      : 'bg-[#F8FAFC] border-gray-200 focus:bg-white focus:border-[#2C6E35] focus:ring-2 focus:ring-[#2C6E35]/20'
                  }`} 
                />
                {fieldErrors.actual_weight && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.actual_weight}</p>}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Dimensions (L × W × H cm) - Optional
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input 
                    type="number" 
                    min="1" 
                    placeholder="L" 
                    disabled={!parcelSectionActive}
                    value={formData.length} 
                    onChange={e => updateField('length', e.target.value)} 
                    className={`w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono font-semibold text-gray-900 text-center focus:outline-none ${
                      !parcelSectionActive
                        ? 'bg-slate-100/80 border-gray-200 text-gray-400 cursor-not-allowed'
                        : 'bg-[#F8FAFC] border-gray-200 focus:bg-white focus:border-[#2C6E35]'
                    }`} 
                  />
                  <input 
                    type="number" 
                    min="1" 
                    placeholder="W" 
                    disabled={!parcelSectionActive}
                    value={formData.width} 
                    onChange={e => updateField('width', e.target.value)} 
                    className={`w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono font-semibold text-gray-900 text-center focus:outline-none ${
                      !parcelSectionActive
                        ? 'bg-slate-100/80 border-gray-200 text-gray-400 cursor-not-allowed'
                        : 'bg-[#F8FAFC] border-gray-200 focus:bg-white focus:border-[#2C6E35]'
                    }`} 
                  />
                  <input 
                    type="number" 
                    min="1" 
                    placeholder="H" 
                    disabled={!parcelSectionActive}
                    value={formData.height} 
                    onChange={e => updateField('height', e.target.value)} 
                    className={`w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono font-semibold text-gray-900 text-center focus:outline-none ${
                      !parcelSectionActive
                        ? 'bg-slate-100/80 border-gray-200 text-gray-400 cursor-not-allowed'
                        : 'bg-[#F8FAFC] border-gray-200 focus:bg-white focus:border-[#2C6E35]'
                    }`} 
                  />
                </div>
                {volumetricWeight !== null && (
                  <p className="text-[10px] font-semibold text-[#1A4A22] bg-[#EAF5EB] px-2.5 py-1 rounded-md mt-1.5">
                    Volumetric: {volumetricWeight.toFixed(2)} kg (Billed at actual weight {formData.actual_weight} kg)
                  </p>
                )}
              </div>

              {/* Carrier Selection List */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                    Available Carrier Services
                  </label>
                  {calculating && (
                    <span className="text-[10px] text-[#2C6E35] font-semibold flex items-center gap-1">
                      <Loader2 size={10} className="animate-spin" /> Fetching rates...
                    </span>
                  )}
                </div>

                {!parcelSectionActive ? (
                  <div className="py-6 text-center bg-slate-100/70 rounded-xl border border-slate-200 text-slate-500 font-semibold text-xs px-3">
                    Live carrier quotes will load once Section 3 is unlocked.
                  </div>
                ) : calculating && options.length === 0 ? (
                  <div className="py-8 text-center bg-gray-50 rounded-xl border border-gray-100 flex flex-col items-center justify-center">
                    <Loader2 className="animate-spin text-[#2C6E35] mb-2" size={24} />
                    <span className="text-xs text-gray-500 font-semibold">Calculating real-time rates...</span>
                  </div>
                ) : options.length === 0 ? (
                  <div className="py-6 text-center bg-amber-50/60 rounded-xl border border-amber-100 text-amber-800 font-semibold text-xs px-3">
                    Enter destination & weight to fetch live carrier quotes.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {options.map((opt, i) => {
                      const isSelected = selectedOption?.courier_name === opt.courier_name && selectedOption?.service_name === opt.service_name;
                      return (
                        <div 
                          key={i} 
                          onClick={() => {
                            if (parcelSectionActive) {
                              setSelectedOption(opt);
                            }
                          }}
                          className={`p-3 rounded-xl border-2 transition-all ${
                            !parcelSectionActive
                              ? 'opacity-60 cursor-not-allowed border-gray-100 bg-white'
                              : isSelected
                              ? 'border-[#2C6E35] bg-[#EAF5EB]/70 shadow-2xs cursor-pointer' 
                              : 'border-gray-100 hover:border-[#C6E6C9] bg-white cursor-pointer'
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <div>
                              <div className="font-extrabold text-xs text-gray-900 flex items-center gap-1.5">
                                {opt.courier_name}
                                <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.2 rounded">
                                  {opt.service_name}
                                </span>
                                {opt.zone && (
                                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.2 rounded">
                                    Z{opt.zone}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-medium text-gray-500 mt-0.5">
                                Transit: <strong className="text-gray-700">{opt.estimated_days}</strong>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-black text-sm text-[#2C6E35]">₹{opt.total.toFixed(0)}</div>
                              <div className="text-[9px] font-bold text-gray-400">Chargeable: {opt.chargeable_weight}kg</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Summary & Confirm Button */}
              {parcelSectionActive && selectedOption && (
                <div className="bg-[#EAF5EB] p-3 rounded-xl border border-[#C6E6C9] flex items-center justify-between mt-2">
                  <div>
                    <span className="text-[9px] font-black uppercase text-[#1A4A22]">Carrier Selected</span>
                    <div className="font-black text-xs text-gray-900">{selectedOption.courier_name} ({selectedOption.service_name})</div>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-black uppercase text-[#1A4A22]">Total Payable</span>
                    <div className="font-black text-base text-[#1A4A22]">₹{selectedOption.total.toFixed(0)}</div>
                  </div>
                </div>
              )}

              <button 
                type="submit" 
                disabled={loading || !selectedOption || !parcelSectionActive}
                className="w-full mt-3 py-3.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-black rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed text-xs sm:text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} /> Creating Booking...
                  </>
                ) : (
                  <>
                    <Check size={16} strokeWidth={3} /> Confirm & Dispatch Booking
                  </>
                )}
              </button>
            </div>
          </div>

        </div>
      </form>
    </div>
  );
}

export default function CreateBookingSection() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500 font-semibold">Loading booking console...</div>}>
      <CreateBookingInner />
    </Suspense>
  );
}

