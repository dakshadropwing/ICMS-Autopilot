'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { shipmentsApi, pricingApi, CourierOption, ShipmentCreate } from '@/lib/api';
import { 
  Loader2, CheckCircle, Package, MapPin, User, Phone, Mail, 
  Globe, AlertCircle, Check, Sparkles, RefreshCw, Copy, PlusCircle, ArrowRight,
  Zap, CheckCircle2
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
  const [categories, setCategories] = useState<{code: string, label: string}[]>([]);
  useEffect(() => {
    adminApi.getPackageCategories(true).then(data => {
      if (Array.isArray(data)) setCategories(data);
    }).catch(console.error);
  }, []);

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

  // Debounced rate recalculation whenever package/destination fields change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (formData.receiver_country && Number(formData.actual_weight) > 0) {
        calculateRates(true);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [formData.receiver_country, formData.receiver_pincode, formData.actual_weight, formData.length, formData.width, formData.height, formData.category, calculateRates]);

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
    if (!senderStateCheck.valid) {
      errors.sender_state = senderStateCheck.message!;
    } else if (senderStateCheck.canonical && senderStateCheck.canonical !== formData.sender_state) {
      // Accept loose spelling/casing ("tamilnadu", "TN") but store the
      // canonical name so downstream data stays consistent.
      setFormData(prev => ({ ...prev, sender_state: senderStateCheck.canonical! }));
    }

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
    const wtCheck = validatePositiveNumber(formData.actual_weight, 'Actual Weight', 0.05, 30);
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
        // Staff-booked shipments are cash-on-pickup — no online prepayment
        // step exists in this console. Without this, the backend defaults
        // payment_mode to "prepaid_online", which stalls every booking at
        // status "payment_pending" (invisible to pickup assignment and the
        // pickup-executive run sheet) since no payment ever gets recorded.
        payment_mode: 'cash_on_pickup',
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
        <div className="premium-bezel ,0,0,0.07)] p-10 md:p-14 text-center max-w-xl mx-auto mt-8">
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
              <div className="text-xl font-mono font-black text-[var(--brand-primary)]">{bookingSuccess}</div>
            </div>
            <button
              onClick={handleCopyBooking}
              type="button"
              className="border border-slate-200 rounded-lg shadow-sm bg-white px-4 py-2 hover:border-gray-300 text-xs font-bold text-gray-700 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              {copiedBooking ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              {copiedBooking ? 'Copied!' : 'Copy'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={handleResetForm}
              className="px-6 py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl text-sm font-extrabold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlusCircle size={16} /> Create Another Booking
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f8] text-[#333] font-sans pb-10">
      {/* Top Tabs */}
      <div className="flex items-center gap-1 px-4 py-2 bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <button className="px-4 py-1.5 bg-[#1c2438] text-white rounded text-[11px] font-bold shadow">AWB</button>
        <button className="px-4 py-1.5 text-gray-600 hover:bg-gray-100 rounded text-[11px] font-bold">KYC</button>
        <div className="ml-auto flex items-center gap-3 text-[11px] font-semibold">
          <span className="text-emerald-600 bg-emerald-50 px-2 py-1 rounded">Limit: 50000</span>
          <span className="text-orange-600 bg-orange-50 px-2 py-1 rounded">Used: 130763</span>
          <span className="text-red-600 bg-red-50 px-2 py-1 rounded">Balance: 80763</span>
          <div className="flex items-center gap-1 border-l pl-3 ml-2 border-gray-300 text-gray-700">
             <User size={14} /> Welcome P0050 ▾
          </div>
        </div>
      </div>

      <div className="p-3 space-y-4">
        
        {/* Account Details */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Account Details</span>
          <div className="flex items-center gap-6">
            <div className="flex gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Book Date <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="04/10/2026" className="w-32 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" defaultValue="2234" className="w-24 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-gray-50" />
              </div>
            </div>
            
            <div className="flex gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Client Name <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="UCL CHENNAI (MUJEEB)" className="w-64 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" defaultValue="P0050" className="w-20 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50" disabled />
              </div>
            </div>
          </div>
        </div>

        {/* 3-Column Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          
          {/* Shipper Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Shipper Details</span>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Origin <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="MUMBAI" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <div className="flex gap-1">
                  <input type="text" defaultValue="BOM" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                  <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
                </div>
              </div>
            </div>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Company Name <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.sender_name} onChange={e => updateField('sender_name', e.target.value)} className="w-full border border-red-400 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contact Name</label>
                <input type="text" value={formData.sender_name} onChange={e => updateField('sender_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 1</label>
                <input type="text" value={formData.sender_address} onChange={e => updateField('sender_address', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 2</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pincode</label>
                <input type="text" value={formData.sender_pincode} onChange={e => updateField('sender_pincode', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">City</label>
                <input type="text" value={formData.sender_city} onChange={e => updateField('sender_city', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">State</label>
                <input type="text" value={formData.sender_state} onChange={e => updateField('sender_state', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Telephone</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Mobile No.</label>
                <input type="text" value={formData.sender_phone} onChange={e => updateField('sender_phone', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">E-Mail</label>
                <input type="text" value={formData.sender_email} onChange={e => updateField('sender_email', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Country</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>INDIA</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IEC No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document Type</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Select</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>
            
          </div>

          {/* Consignee Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Consignee Details</span>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Destination <span className="text-red-500">*</span></label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <div className="flex gap-1">
                  <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                  <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
                </div>
              </div>
            </div>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Company Name <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.receiver_name} onChange={e => updateField('receiver_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contact Name</label>
                <input type="text" value={formData.receiver_name} onChange={e => updateField('receiver_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 1 <span className="text-red-500">*</span></label>
                <input type="text" value={formData.receiver_address} onChange={e => updateField('receiver_address', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 2</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pincode *</label>
                <input type="text" value={formData.receiver_pincode} onChange={e => updateField('receiver_pincode', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">City *</label>
                <input type="text" value={formData.receiver_city} onChange={e => updateField('receiver_city', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">State *</label>
                <input type="text" value={formData.receiver_state} onChange={e => updateField('receiver_state', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Telephone *</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Mobile No.</label>
                <input type="text" value={formData.receiver_phone} onChange={e => updateField('receiver_phone', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">E-Mail</label>
                <input type="text" value={formData.receiver_email} onChange={e => updateField('receiver_email', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Country</label>
                <select value={formData.receiver_country} onChange={e => updateField('receiver_country', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>UNITED STATES</option>
                  <option>UNITED KINGDOM</option>
                  <option>AUSTRALIA</option>
                  <option>CANADA</option>
                  <option>UAE</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IEC No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document Type</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Select</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>
          </div>

          {/* Service Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Services Details</span>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Product <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.category.toUpperCase()} readOnly className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Vendor <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="Pacific Express Corporation" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <input type="text" defaultValue="PC" className="w-16 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-center" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Service <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="SELF" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Shipment Value</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>INR</option>
                  <option>USD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pieces <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="1" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>DOX</option>
                  <option>SPX</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Actual Weight <span className="text-red-500">*</span></label>
                <input type="text" value={formData.actual_weight} onChange={e => updateField('actual_weight', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 text-right" />
              </div>
              <div className="flex items-end">
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Kgs</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Volumetric Weight</label>
                <input type="text" defaultValue="0" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-right" readOnly />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Charge Weight <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="0" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-right" readOnly />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" id="commercial" className="rounded border-gray-300" />
                <label htmlFor="commercial" className="text-[11px] text-gray-700 font-medium">Commercial</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="oda" className="rounded border-gray-300" />
                <label htmlFor="oda" className="text-[11px] text-gray-700 font-medium">ODA</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="medical" className="rounded border-gray-300" />
                <label htmlFor="medical" className="text-[11px] text-gray-700 font-medium">Medical Charges</label>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => calculateRates(false)} className="bg-[#1c2438] text-white px-3 py-1 rounded-full text-[10px] font-bold">Rate Compare</button>
              </div>
            </div>
            
          </div>
        </div>

        {/* Pieces Details Grid */}
        <div className="border border-gray-300 rounded bg-white shadow-sm overflow-hidden">
          <div className="bg-gray-200 px-3 py-1.5 border-b border-gray-300">
            <span className="text-[11px] font-bold text-gray-700">Click here to enter Pieces details</span>
          </div>
          <div className="p-2 overflow-x-auto">
            <table className="w-full text-[10px] text-left border-collapse">
              <thead>
                <tr className="bg-[#1c2438] text-white">
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Child AWB</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Actl Weight/PCS</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Pieces</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Length</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Breadth</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Height</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Volumetric Weight</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Charge Weight</th>
                  <th className="p-1.5 font-semibold text-center w-10">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.actual_weight} onChange={e => updateField('actual_weight', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="1" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.length} onChange={e => updateField('length', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.width} onChange={e => updateField('width', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.height} onChange={e => updateField('height', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="0" className="w-full outline-none text-[10px] p-0.5 bg-gray-50 text-right" readOnly /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="0" className="w-full outline-none text-[10px] p-0.5 bg-gray-50 text-right" readOnly /></td>
                  <td className="p-1 border border-gray-200 text-center"><button className="bg-[#1c2438] text-white px-2 py-0.5 rounded text-[10px]">+ Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Manifest GST Detail */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Manifest GST Detail</span>
          <div className="grid grid-cols-12 gap-3 items-center">
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">CSB_Type</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>CSB 4</option>
                <option>CSB 5</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Invoice Date</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Term Of Invoice</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>Select</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Department No</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2 flex items-center pt-3 gap-2">
              <span className="text-[10px] text-gray-600 font-medium">GST Invoice</span>
              <div className="flex rounded border border-gray-300 overflow-hidden">
                <button className="px-3 py-1 bg-gray-100 text-[10px] border-r border-gray-300 hover:bg-gray-200">Yes</button>
                <button className="px-3 py-1 bg-green-600 text-white text-[10px] font-bold">No</button>
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Invoice No</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
          </div>
          
          <div className="grid grid-cols-12 gap-3 mt-3 items-center">
            <div className="col-span-4 col-start-5">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Export Reason</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>UNSOLICITED GIFT - NOT FOR SALE</option>
              </select>
            </div>
            <div className="col-span-2 col-start-11">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Format</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>Select</option>
              </select>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[10px] text-left border-collapse">
              <thead>
                <tr className="bg-[#1c2438] text-white">
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Box No</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Package</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Description</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">HS Code</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Quantity</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Weight</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Unit</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Rate</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Amount</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">IGST %</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">IGST Amount</th>
                  <th className="p-1.5 font-semibold text-center w-10">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200">
                    <select className="w-full outline-none text-[10px] p-0.5 bg-white">
                      <option>PCS</option>
                    </select>
                  </td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200 text-center"><button className="bg-[#1c2438] text-white px-2 py-0.5 rounded text-[10px]">+ Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Charge Details */}
        <div className="border border-gray-300 rounded bg-white shadow-sm overflow-hidden">
          <div className="bg-gray-200 px-3 py-1.5 border-b border-gray-300 flex justify-between items-center">
            <span className="text-[11px] font-bold text-gray-700">Click here to enter Charge details</span>
            <span className="text-gray-500">▼</span>
          </div>
          <div className="p-3">
            <div className="grid grid-cols-7 gap-3 mb-3">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contract Charges</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Other Charges</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Total</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right bg-gray-50" readOnly />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Surcharge</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IGST</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">CGST / SGST</label>
                <div className="flex gap-1">
                  <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
                  <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Total Amount</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right bg-gray-50 font-bold text-blue-600" readOnly />
              </div>
            </div>
          </div>
        </div>

        {/* Shipment Details */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Shipment Details</span>
          <div className="grid grid-cols-4 gap-4">
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Payment Type <span className="text-red-500">*</span></label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>CASH (SOA)</option>
                <option>CREDIT</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Reference No.</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Content</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Instruction</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
          </div>
        </div>
        
        {/* Footer Actions */}
        <div className="flex justify-between items-center pt-2">
          <div className="flex gap-4 text-[10px] text-gray-500">
            <span>AWD UserID: P0050</span>
            <span>POD UserID:</span>
            <span>Manifest No: 0</span>
            <span>Invoice No:</span>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreateShipment} disabled={submitting} className="bg-[#48bb78] hover:bg-[#38a169] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">
              {submitting ? 'Saving...' : 'Save'}
            </button>
            <button className="bg-[#e53e3e] hover:bg-[#c53030] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">
              Cancel
            </button>
          </div>
        </div>

      </div>
    </div>
  );

}
export default CreateBookingSection;
