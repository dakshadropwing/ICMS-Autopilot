'use client';

import React, { useState, Suspense, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
  Loader2, Check, ChevronRight, User, MapPin, CreditCard, ArrowLeft, 
  Package, Clock, AlertTriangle, ShieldCheck, Tag, Sparkles, Globe, 
  Layers, Scale, Box, HelpCircle, CheckCircle2, DollarSign, Wallet,
  FileText, Upload, Navigation
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import WhatsAppButton from '@/components/WhatsAppButton';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  getApiBaseUrl, addressesApi, SavedAddress, AddressOut, 
  couponsApi, CouponValidateResponse, shipmentsApi, pricingApi, 
  CourierOption, walletApi, WalletSummary 
} from '@/lib/api';

const API_URL = getApiBaseUrl();

const TIME_SLOTS = [
  { label: '9 AM – 12 PM', tag: 'Morning' },
  { label: '12 PM – 3 PM', tag: 'Afternoon' },
  { label: '3 PM – 6 PM',  tag: 'Evening' },
];

const POPULAR_COUNTRIES = [
  'United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates',
  'Germany', 'Singapore', 'Saudi Arabia', 'France', 'Japan', 'Malaysia', 'New Zealand',
  'Netherlands', 'Italy', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'Spain', 'Switzerland',
  'South Africa', 'Ireland', 'Sweden', 'Belgium', 'Austria', 'Denmark', 'Norway',
  'Finland', 'Poland', 'Portugal', 'Philippines', 'Thailand', 'Indonesia', 'Vietnam',
  'Hong Kong', 'South Korea', 'Sri Lanka', 'Bangladesh', 'Nepal', 'Maldives', 'Mauritius'
];

const CATEGORIES = [
  { id: 'Document & Parcels', label: 'Documents & Letters', desc: 'Passports, legal contracts, certificates, visa papers', isMed: false, isElec: false },
  { id: 'Commercial Goods', label: 'Commercial Cargo & Samples', desc: 'B2B export samples, trade goods, corporate shipments', isMed: false, isElec: false },
  { id: 'Apparel & Textiles', label: 'Apparel & Garments', desc: 'Fabrics, clothing, fashion wear, designer textiles', isMed: false, isElec: false },
  { id: 'Handicrafts & Gifts', label: 'Handicrafts & Gifts', desc: 'Artisanal crafts, gift hampers, personal presents', isMed: false, isElec: false },
  { id: 'Electronics & Spares', label: 'Electronics & Spare Parts', desc: 'Hardware components, circuit boards, battery devices (+₹350 handling)', isMed: false, isElec: true },
  { id: 'Spices & Foodstuffs', label: 'Dry Foodstuffs & Spices', desc: 'Packaged dry spices, tea, snacks (customs compliant)', isMed: false, isElec: false },
  { id: 'Personal Effects', label: 'Personal & Household Goods', desc: 'Relocation items, books, personal belongings', isMed: false, isElec: false },
  { id: 'Pharmaceuticals', label: 'Medicines & Health Samples', desc: 'Prescription medicines, certified health supplies (+₹450 regulatory)', isMed: true, isElec: false }
];

// ─── Shared Styles ────────────────────────────────────────────────────────────
const INPUT = "w-full border-2 border-[#CBD2CB] rounded-2xl px-5 py-3.5 text-sm font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] placeholder-gray-400 transition-all shadow-sm";
const LABEL = "block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2";

// ─── Order Summary Sidebar ─────────────────────────────────────────────────────

function OrderSummary({ 
  country, courier, itemType, weight, chargeableWeight, total, days, promoDiscount, onApplyPromo, promoError, validatingPromo,
  selectedOption, useWallet, walletBalance, isRemote, remoteSurcharge
}: {
  country: string; 
  courier: string; 
  itemType: string; 
  weight: number;
  chargeableWeight: number;
  total: number; 
  days: string;
  promoDiscount: CouponValidateResponse | null;
  onApplyPromo: (code: string) => void;
  promoError: string;
  validatingPromo: boolean;
  selectedOption?: CourierOption;
  useWallet: boolean;
  walletBalance: number;
  isRemote: boolean;
  remoteSurcharge: number;
}) {
  const [code, setCode] = useState('');

  const grossAfterPromo = promoDiscount?.valid ? promoDiscount.final_amount : total;
  const walletDeduction = useWallet ? Math.min(walletBalance, grossAfterPromo) : 0;
  const finalPayable = Math.max(0, grossAfterPromo - walletDeduction);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-[var(--shadow-elevated)] border border-gray-100 sticky top-24">
      <h3 className="text-[11px] font-bold text-[#9CA39C] uppercase tracking-widest mb-4 flex items-center justify-between">
        <span>Booking Summary</span>
        <span className="bg-[#EAF5EB] text-[#2C6E35] text-[10px] font-black px-2 py-0.5 rounded-full">Live Quote</span>
      </h3>

      <div className="flex items-center gap-2 mb-2">
        <span className="text-base font-extrabold text-[#171A17]">India</span>
        <ChevronRight size={16} className="text-[#2C6E35]" strokeWidth={3} />
        <span className="text-base font-extrabold text-[#2C6E35]">{country || 'Select Country'}</span>
      </div>
      
      <div className="text-xs text-[#565C56] space-y-1 mb-4 pb-4 border-b border-gray-100">
        <p className="font-semibold text-gray-700">{itemType || 'General Cargo'}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="font-bold text-gray-900">{courier || 'Carrier pending selection'}</span>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
            {chargeableWeight ? `${chargeableWeight} kg billed` : `${weight} kg`}
          </span>
        </div>
      </div>

      {/* Remote Zone Alert in Summary */}
      {isRemote && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 mb-4 text-xs text-amber-900 font-medium flex items-center gap-2">
          <AlertTriangle size={15} className="text-amber-600 shrink-0" />
          <span>Remote Delivery Zone (+₹{remoteSurcharge.toLocaleString('en-IN')})</span>
        </div>
      )}

      {days && (
        <div className="flex items-center gap-2 bg-[#EAF5EB] rounded-xl px-4 py-2.5 mb-4 border border-emerald-200">
          <Clock size={16} className="text-[#2C6E35]" strokeWidth={2.5} />
          <span className="text-xs font-bold text-[#2C6E35]">Estimated Transit: {days}</span>
        </div>
      )}

      {/* Promo Code Input */}
      <div className="mb-4 pt-1">
        <form onSubmit={(e) => { e.preventDefault(); onApplyPromo(code); }} className="flex gap-2">
          <div className="relative flex-1">
            <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="PROMO CODE (e.g. FIRST50)"
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase())}
              className="w-full pl-9 pr-3 py-2 border-2 border-gray-200 rounded-xl text-xs font-mono font-bold uppercase focus:border-[#2C6E35] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={validatingPromo || !code.trim()}
            className="px-3.5 py-2 bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
          >
            {validatingPromo ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
          </button>
        </form>
        {promoError && <p className="text-xs text-red-600 font-semibold mt-2">{promoError}</p>}
        {promoDiscount?.valid && (
          <p className="text-xs text-[#2C6E35] font-semibold mt-2 flex items-center gap-1">
            <Check size={12} strokeWidth={3} /> {promoDiscount.message} (-₹{promoDiscount.discount_amount.toLocaleString('en-IN')})
          </p>
        )}
      </div>

      {/* Transparent Price Breakdown */}
      <div className="space-y-2 pt-2 border-t border-gray-100 text-xs">
        <div className="flex justify-between">
          <span className="text-[#565C56]">Freight & Fuel Surcharge</span>
          <span className="font-bold text-[#171A17]">₹{((total - (isRemote ? remoteSurcharge : 0)) / 1.18).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
        {isRemote && (
          <div className="flex justify-between text-amber-800 font-semibold">
            <span>Remote Area Surcharge</span>
            <span>+₹{remoteSurcharge.toLocaleString('en-IN')}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-[#565C56]">GST (18% Mandatory)</span>
          <span className="font-bold text-[#171A17]">₹{(total - total / 1.18).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
        {promoDiscount?.valid && (
          <div className="flex justify-between text-[#2C6E35] font-bold">
            <span>Coupon Discount ({promoDiscount.code})</span>
            <span>-₹{promoDiscount.discount_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        )}
        {useWallet && walletDeduction > 0 && (
          <div className="flex justify-between text-indigo-700 font-bold bg-indigo-50 px-2 py-1 rounded-lg">
            <span>UniEx Wallet Credits</span>
            <span>-₹{walletDeduction.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        )}
        <div className="flex justify-between text-base font-black border-t-2 border-gray-100 pt-3 text-gray-900">
          <span>NET PAYABLE</span>
          <span className="text-[#2C6E35]">₹{finalPayable.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-gray-100 space-y-2">
        {[
          '100% Secure & Encrypted Payment', 
          'Real-time Milestone Tracking', 
          'Free Door-to-Door Pickup'
        ].map(t => (
          <div key={t} className="flex items-center gap-2 text-[10px] font-bold text-[#565C56] uppercase tracking-wider">
            <ShieldCheck size={13} className="text-[#2C6E35] shrink-0" strokeWidth={2.5} />
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Step Indicator ────────────────────────────────────────────────────────────

const STEPS = [
  { label: 'Package & Carrier', Icon: Package },
  { label: 'Sender', Icon: User },
  { label: 'Receiver', Icon: MapPin },
  { label: 'Payment', Icon: CreditCard },
];

function StepBar({ currentStep, onSelectStep }: { currentStep: number; onSelectStep?: (s: number) => void }) {
  return (
    <div className="bg-white/95 backdrop-blur-md border-b border-gray-100 pt-6 pb-4 sticky top-[66px] z-40 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between">
          {STEPS.map((step, i) => {
            const num = i + 1;
            const done = num < currentStep;
            const active = num === currentStep;
            return (
              <React.Fragment key={step.label}>
                <button 
                  type="button"
                  onClick={() => done && onSelectStep && onSelectStep(num)}
                  disabled={!done}
                  className={`flex items-center gap-2.5 text-left transition-all ${done ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <motion.div 
                    initial={false}
                    animate={{ 
                      scale: active ? 1.08 : 1,
                      backgroundColor: done ? '#2C6E35' : active ? '#171A17' : '#F9FBF9',
                      borderColor: done || active ? 'transparent' : '#CBD2CB'
                    }}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold transition-all border-2 ${
                      done || active ? 'text-white' : 'text-gray-400'
                    } ${active ? 'shadow-md shadow-black/20 ring-2 ring-emerald-400' : ''}`}
                  >
                    {done ? <Check size={16} strokeWidth={3} /> : num}
                  </motion.div>
                  <div className="hidden md:block">
                    <span className={`text-xs font-extrabold tracking-wide uppercase block ${
                      active ? 'text-[#171A17]' : done ? 'text-[#2C6E35]' : 'text-gray-400'
                    }`}>
                      {step.label}
                    </span>
                    <span className="text-[10px] text-gray-400 block font-medium">
                      {num === 1 ? 'Destination & Rates' : num === 2 ? 'Pickup Details' : num === 3 ? 'Consignee Address' : 'Checkout & AWB'}
                    </span>
                  </div>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-3 sm:mx-5 rounded-full transition-colors ${
                    i + 1 < currentStep ? 'bg-[#2C6E35]' : 'bg-gray-200'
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
          <h2 className="text-xl font-black text-[#171A17]">{title}</h2>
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

  // Query Params with smart fallbacks
  // Query Params with clean fallbacks
  const urlCountry = params.get('country') || '';
  const urlCourier = params.get('courier') || '';
  const urlService = params.get('service') || '';
  const urlWeight = parseFloat(params.get('weight') || '') || 1.0;
  const urlTotal = parseFloat(params.get('total') || '') || 0;
  const urlDays = params.get('days') || '';
  const urlItemType = params.get('itemType') || 'Document & Parcels';

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Package & Carrier State
  const [destinationCountry, setDestinationCountry] = useState(urlCountry || 'United States');
  const [destinationPostal, setDestinationPostal] = useState(params.get('postal') || '');
  const [category, setCategory] = useState(urlItemType);
  const [itemDescription, setItemDescription] = useState('');
  const [declaredValue, setDeclaredValue] = useState<number | ''>('');
  const [actualWeight, setActualWeight] = useState<number>(urlWeight);
  const [lengthCm, setLengthCm] = useState<number | ''>('');
  const [widthCm, setWidthCm] = useState<number | ''>('');
  const [heightCm, setHeightCm] = useState<number | ''>('');

  // Volumetric weight = (L * W * H) / 5000
  const volumetricWeight = useMemo(() => {
    const l = typeof lengthCm === 'number' ? lengthCm : 0;
    const w = typeof widthCm === 'number' ? widthCm : 0;
    const h = typeof heightCm === 'number' ? heightCm : 0;
    if (!l || !w || !h) return 0;
    const vol = (l * w * h) / 5000;
    return Math.round(vol * 10) / 10;
  }, [lengthCm, widthCm, heightCm]);

  const chargeableWeight = useMemo(() => {
    return Math.max(actualWeight || 0, volumetricWeight || 0);
  }, [actualWeight, volumetricWeight]);

  // Live Carrier Options State
  const [carrierOptions, setCarrierOptions] = useState<CourierOption[]>([]);
  const [loadingRates, setLoadingRates] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState<string>(urlCourier);
  const [selectedService, setSelectedService] = useState<string>(urlService);
  const [totalPrice, setTotalPrice] = useState<number>(urlTotal);
  const [days, setDays] = useState<string>(urlDays);
  const [isRemote, setIsRemote] = useState(false);
  const [remoteSurcharge, setRemoteSurcharge] = useState(0);
  const [postalStatusMsg, setPostalStatusMsg] = useState('');
  const latestReqIdRef = useRef<number>(0);

  // Fetch live rates whenever Country, Postal Code, Dimensions, Weight, or Category changes
  const fetchRates = async () => {
    if (!destinationCountry) return;
    const reqId = ++latestReqIdRef.current;
    setLoadingRates(true);
    try {
      const selectedCatObj = CATEGORIES.find(c => c.id === category);
      const res = await pricingApi.calculate({
        destination_country: destinationCountry,
        destination_postal_code: destinationPostal || '',
        actual_weight: actualWeight || 1.0,
        length: typeof lengthCm === 'number' ? lengthCm : undefined,
        width: typeof widthCm === 'number' ? widthCm : undefined,
        height: typeof heightCm === 'number' ? heightCm : undefined,
        category: category,
        is_medicine: selectedCatObj?.isMed || false,
        is_electronics: selectedCatObj?.isElec || false,
      } as any);

      if (reqId !== latestReqIdRef.current) return;

      setIsRemote(Boolean(res?.is_remote));
      setRemoteSurcharge(res?.remote_area_surcharge || 0);
      setPostalStatusMsg(res?.postal_verification_message || '');

      if (res?.options && res.options.length > 0) {
        setCarrierOptions(res.options);
        const match = res.options.find(o => o.courier_name === selectedCourier && o.service_name === selectedService)
          || res.options.find(o => selectedCourier && o.courier_name?.toLowerCase().includes(selectedCourier.toLowerCase().split(' ')[0]))
          || res.options[0];
        
        if (match) {
          setSelectedCourier(match.courier_name);
          setSelectedService(match.service_name);
          setTotalPrice(match.total);
          setDays(match.estimated_days);
        }
      } else {
        setCarrierOptions([]);
        setSelectedCourier('');
        setSelectedService('');
        setTotalPrice(0);
        setDays('');
      }
    } catch (err: any) {
      if (reqId !== latestReqIdRef.current) return;
      setCarrierOptions([]);
      setSelectedCourier('');
      setSelectedService('');
      setTotalPrice(0);
      setDays('');
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoadingRates(false);
      }
    }
  };

  useEffect(() => {
    fetchRates();
  }, [destinationCountry, destinationPostal, actualWeight, lengthCm, widthCm, heightCm, category]);

  // Step 2: Sender State
  const [sender, setSender] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    pincode: '',
    address1: '',
    address2: '',
    city: '',
    state: '',
    lat: undefined as number | undefined,
    lng: undefined as number | undefined,
    pickup_date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    pickup_slot: TIME_SLOTS[0].label,
  });

  // Step 3: Receiver State
  const [receiver, setReceiver] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    postal_code: '',
    lat: undefined as number | undefined,
    lng: undefined as number | undefined,
  });

  // Step 4: Promo Code & Payment State
  const [promoDiscount, setPromoDiscount] = useState<CouponValidateResponse | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ONLINE'); // ONLINE, WALLET, CASH
  const [upiId, setUpiId] = useState('');
  
  // Wallet State
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [useWallet, setUseWallet] = useState<boolean>(false);

  // Saved Addresses
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);

  useEffect(() => {
    if (isLoggedIn) {
      addressesApi.list().then(res => setSavedAddresses(res)).catch(() => {});
      walletApi.getBalance().then(res => setWalletBalance(res.balance)).catch(() => {});
    }
  }, [isLoggedIn]);

  const setS = (k: string, v: any) => setSender(f => ({ ...f, [k]: v }));
  const setR = (k: string, v: any) => setReceiver(f => ({ ...f, [k]: v }));

  const handleApplyPromo = async (promoCode: string) => {
    if (!promoCode.trim()) return;
    setValidatingPromo(true);
    setPromoError('');
    try {
      const res = await couponsApi.validate({
        code: promoCode.trim(),
        order_amount: totalPrice,
      });
      if (res.valid) {
        setPromoDiscount(res);
      } else {
        setPromoDiscount(null);
        setPromoError(res.message);
      }
    } catch (err: any) {
      setPromoError(err.message || 'Failed to validate promo code.');
    } finally {
      setValidatingPromo(false);
    }
  };

  // Step Navigation
  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!destinationCountry) {
      setError('Please select a destination country.');
      return;
    }
    if (!destinationPostal || !destinationPostal.trim()) {
      setError('Destination Postal / ZIP Code is mandatory for customs routing.');
      return;
    }
    if (!/^[A-Za-z0-9\s-]{2,12}$/.test(destinationPostal.trim())) {
      setError('Please enter a valid destination postal / ZIP code format.');
      return;
    }
    if (!selectedCourier) {
      setError('Please select a courier partner for your shipment.');
      return;
    }
    setError('');
    setReceiver(r => ({ ...r, postal_code: destinationPostal }));
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStep2Next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      router.push('/login?redirect=/book');
      return;
    }
    if (!sender.full_name?.trim()) {
      setError('Sender full name is mandatory.');
      return;
    }
    const cleanPhone = (sender.phone || '').replace(/[\s-]/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone) && !/^\+?91[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Please provide a valid 10-digit Indian mobile number.');
      return;
    }
    if (!sender.pincode?.trim() || !/^[1-9]\d{5}$/.test(sender.pincode.trim())) {
      setError('Valid 6-digit Indian pickup PIN code is required.');
      return;
    }
    if (!sender.address1?.trim()) {
      setError('Pickup Address Line 1 is required.');
      return;
    }
    if (!sender.city?.trim()) {
      setError('Pickup City is required.');
      return;
    }
    if (!sender.state?.trim()) {
      setError('Pickup State is required.');
      return;
    }
    if (!sender.pickup_date) {
      setError('Please select a pickup date.');
      return;
    }
    setError('');
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStep3Next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiver.full_name?.trim()) {
      setError('Receiver / Consignee full name is required.');
      return;
    }
    if (!receiver.phone?.trim() || receiver.phone.trim().length < 6) {
      setError('Valid receiver contact phone number is required.');
      return;
    }
    if (!receiver.address?.trim()) {
      setError('Full delivery street address is required.');
      return;
    }
    if (!receiver.city?.trim()) {
      setError('Destination City is required.');
      return;
    }
    if (!receiver.state?.trim()) {
      setError('Destination State / Province is required.');
      return;
    }
    if (!receiver.postal_code || !receiver.postal_code.trim() || !/^[A-Za-z0-9\s-]{2,12}$/.test(receiver.postal_code.trim())) {
      setError('Valid destination Postal / ZIP Code is mandatory.');
      return;
    }
    setError('');
    setStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePayAndBook = async () => {
    setSubmitting(true);
    setError('');
    try {
      const finalAmount = promoDiscount?.valid ? promoDiscount.final_amount : totalPrice;
      const data = await shipmentsApi.create({
        sender_name: sender.full_name,
        sender_phone: sender.phone,
        sender_email: sender.email,
        sender_address: `${sender.address1}${sender.address2 ? ', ' + sender.address2 : ''}`,
        sender_pincode: sender.pincode,
        sender_city: sender.city || 'Chennai',
        sender_state: sender.state || 'Tamil Nadu',
        sender_lat: sender.lat,
        sender_lng: sender.lng,
        receiver_name: receiver.full_name,
        receiver_phone: receiver.phone,
        receiver_address: receiver.address,
        receiver_city: receiver.city,
        receiver_state: receiver.state,
        receiver_pincode: receiver.postal_code || destinationPostal,
        receiver_country: destinationCountry,
        receiver_lat: receiver.lat,
        receiver_lng: receiver.lng,
        actual_weight: actualWeight || 1.0,
        length: typeof lengthCm === 'number' ? lengthCm : undefined,
        width: typeof widthCm === 'number' ? widthCm : undefined,
        height: typeof heightCm === 'number' ? heightCm : undefined,
        category: category,
        item_description: itemDescription || undefined,
        declared_value: typeof declaredValue === 'number' ? declaredValue : undefined,
        courier_name: selectedCourier,
        service_name: selectedService || 'Express International',
        total_price: finalAmount,
        estimated_days: days,
        pickup_date: sender.pickup_date,
        pickup_slot: sender.pickup_slot,
        payment_mode: paymentMethod === 'CASH' ? 'cash_on_pickup' : (useWallet ? 'wallet' : 'prepaid_online'),
      });

      // If wallet is applied, debit wallet immediately
      if (useWallet && walletBalance > 0) {
        const debitAmt = Math.min(walletBalance, finalAmount);
        await walletApi.payWithWallet(data.id, debitAmt).catch(err => {
          console.warn("Wallet pay failed:", err);
        });
      }

      // Forward to secure payment gateway / receipt confirmation
      router.push(`/pay/${data.id}`);
    } catch (e: any) {
      setError(e.message || 'Booking creation failed. Please check form fields.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9F7] pb-16">
      <WhatsAppButton />
      <StepBar currentStep={step} onSelectStep={(s) => setStep(s)} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">

        {!isLoggedIn && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 bg-amber-50 border-2 border-amber-200 text-amber-900 rounded-2xl p-5 flex items-start gap-3 shadow-sm">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-600" strokeWidth={2.5} />
            <div>
              <p className="font-black text-sm">Action Required: Sign In to Book</p>
              <p className="text-xs font-semibold mt-0.5 text-amber-800">
                You can configure package details, but you will need to <Link href="/login" className="font-extrabold underline decoration-2 underline-offset-2 text-black">sign in</Link> or <Link href="/register" className="font-extrabold underline decoration-2 underline-offset-2 text-black">create an account</Link> to complete pickup confirmation.
              </p>
            </div>
          </motion.div>
        )}

        {error && (
          <div className="mb-8 bg-red-50 border-2 border-red-200 text-red-800 rounded-2xl p-5 text-sm font-bold flex items-start gap-3 shadow-sm">
            <ShieldCheck size={20} className="text-red-600 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-10">
          <div className="lg:col-span-2">
            <AnimatePresence mode="wait">

              {/* ── STEP 1: PACKAGE & CARRIER DETAILS ─────────────────────────── */}
              {step === 1 && (
                <form key="step1" onSubmit={handleStep1Next}>
                  <SectionCard title="1. Package & Destination Specifications" subtitle="Choose destination country, postal code, parcel dimensions, and courier partner." icon={Package}>
                    <div className="space-y-6">

                      {/* Route Selection & Mandatory ZIP Verification */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#F9FBF9] p-5 rounded-2xl border border-gray-100">
                        <div>
                          <label className={LABEL}>Origin Country</label>
                          <div className="flex items-center gap-2 px-3.5 py-3 bg-white border-2 border-gray-200 rounded-2xl text-sm font-bold text-gray-800">
                            <span className="text-base">🇮🇳</span> India (Doorstep Pickup)
                          </div>
                        </div>
                        <div>
                          <label className={LABEL}>Destination Country *</label>
                          <select 
                            value={destinationCountry} 
                            onChange={e => setDestinationCountry(e.target.value)}
                            className={INPUT}
                            required
                          >
                            {POPULAR_COUNTRIES.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={LABEL}>Destination ZIP / Postal *</label>
                          <input
                            type="text"
                            required
                            value={destinationPostal}
                            onChange={e => setDestinationPostal(e.target.value.toUpperCase())}
                            placeholder="e.g. 90210, SW1A 1AA"
                            className={INPUT}
                          />
                        </div>
                      </div>

                      {/* Postal Code & Remote Area Status Banner */}
                      {destinationPostal && (
                        <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between border ${
                          isRemote 
                            ? 'bg-amber-50 border-amber-300 text-amber-900' 
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        }`}>
                          <div className="flex items-center gap-2">
                            {isRemote ? <AlertTriangle size={16} className="text-amber-600" /> : <CheckCircle2 size={16} className="text-emerald-600" />}
                            <span>{postalStatusMsg || (isRemote ? `Remote Area Detected (+₹${remoteSurcharge.toLocaleString('en-IN')} Surcharge)` : 'Standard Serviceable Destination')}</span>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase font-black ${
                            isRemote ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'
                          }`}>
                            {isRemote ? 'REMOTE ZONE' : 'VERIFIED ZIP'}
                          </span>
                        </div>
                      )}

                      {/* Category Grid */}
                      <div>
                        <label className={LABEL}>Package Category *</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {CATEGORIES.map(cat => (
                            <div
                              key={cat.id}
                              onClick={() => setCategory(cat.id)}
                              className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex items-start gap-3 ${
                                category === cat.id
                                  ? 'border-[#2C6E35] bg-[#EAF5EB] shadow-sm'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                              }`}
                            >
                              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 shrink-0 ${
                                category === cat.id ? 'border-[#2C6E35] bg-[#2C6E35] text-white' : 'border-gray-300'
                              }`}>
                                {category === cat.id && <Check size={12} strokeWidth={3} />}
                              </div>
                              <div>
                                <p className="text-xs font-black text-[#171A17]">{cat.label}</p>
                                <p className="text-[10px] text-gray-500 font-medium leading-tight mt-0.5">{cat.desc}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Weight and Dimensions */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2 truncate">
                            Actual Weight *
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              max="100"
                              value={actualWeight}
                              onChange={e => setActualWeight(parseFloat(e.target.value) || 0.5)}
                              className={INPUT}
                              required
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">KG</span>
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2 truncate">
                            Length (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={lengthCm}
                            onChange={e => setLengthCm(parseInt(e.target.value) || 10)}
                            className={INPUT}
                          />
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2 truncate">
                            Width (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={widthCm}
                            onChange={e => setWidthCm(parseInt(e.target.value) || 10)}
                            className={INPUT}
                          />
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-[#565C56] uppercase tracking-wider mb-2 truncate">
                            Height (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={heightCm}
                            onChange={e => setHeightCm(parseInt(e.target.value) || 10)}
                            className={INPUT}
                          />
                        </div>
                      </div>

                      {/* Volumetric Weight Formula Breakdown */}
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 text-xs">
                        <div className="flex items-center gap-2 text-emerald-900 font-semibold">
                          <Scale size={16} className="text-emerald-700 shrink-0" />
                          <span>Actual: <b>{actualWeight} kg</b> · Volumetric ((L×W×H)/5000): <b>{volumetricWeight} kg</b></span>
                        </div>
                        <div className="bg-[#2C6E35] text-white font-black text-xs px-3.5 py-1.5 rounded-xl shadow-sm">
                          Chargeable: {chargeableWeight} KG
                        </div>
                      </div>

                      {/* Description & Declared Value */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                        <div>
                          <label className={LABEL}>Item Description *</label>
                          <input
                            required
                            value={itemDescription}
                            onChange={e => setItemDescription(e.target.value)}
                            placeholder="e.g. Cotton shirts, electronic board samples, books"
                            className={INPUT}
                          />
                        </div>
                        <div>
                          <label className={LABEL}>Declared Customs Value (₹ INR) *</label>
                          <input
                            type="number"
                            required
                            min="0"
                            placeholder="e.g. 5000"
                            value={declaredValue !== '' ? declaredValue : ''}
                            onChange={e => {
                              const val = e.target.value;
                              setDeclaredValue(val === '' ? '' : parseInt(val) || 0);
                            }}
                            className={INPUT}
                          />
                        </div>
                      </div>

                      {/* Carrier Selection Grid */}
                      <div className="pt-4 border-t border-gray-100">
                        <div className="flex items-center justify-between mb-3">
                          <label className={LABEL}>Select Courier Partner & Service Tier *</label>
                          {loadingRates && (
                            <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5 animate-pulse">
                              <Loader2 size={13} className="animate-spin" /> Fetching live carrier quotes…
                            </span>
                          )}
                        </div>

                        {carrierOptions.length === 0 && !loadingRates ? (
                          <div className="p-6 text-center bg-gray-50 border border-dashed border-gray-200 rounded-2xl text-xs text-gray-500 font-medium">
                            {destinationCountry ? 'Enter destination postal code to view available carrier quotes.' : 'Select destination country to view rates.'}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {carrierOptions.map((opt, idx) => {
                              if (!opt) return null;
                              const courierName = opt.courier_name || 'Courier';
                              const serviceName = opt.service_name || '';
                              const isSelected = selectedCourier === courierName && selectedService === serviceName;
                              return (
                                <div
                                  key={`${courierName}-${serviceName || idx}`}
                                  onClick={() => {
                                    setSelectedCourier(courierName);
                                    setSelectedService(serviceName);
                                    setTotalPrice(opt.total || 0);
                                    setDays(opt.estimated_days || '');
                                  }}
                                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all relative ${
                                    isSelected 
                                      ? 'border-[#2C6E35] bg-[#EAF5EB] shadow-md ring-2 ring-emerald-500/20' 
                                      : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                                  }`}
                                >
                                  {isSelected && (
                                    <div className="absolute top-3.5 right-3.5 bg-[#2C6E35] text-white p-1 rounded-full">
                                      <Check size={14} strokeWidth={3} />
                                    </div>
                                  )}
                                  
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="font-black text-base text-gray-900">{courierName}</span>
                                  </div>
                                  <p className="text-xs text-gray-600 font-medium mb-3">{serviceName}</p>
                                  
                                  <div className="flex items-baseline justify-between pt-2 border-t border-gray-100">
                                    <div>
                                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Estimated Delivery</span>
                                      <span className="text-xs font-extrabold text-emerald-800">{opt.estimated_days || 'Standard'}</span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Total Rate</span>
                                      <span className="text-lg font-black text-[#2C6E35]">₹{(opt.total || 0).toLocaleString('en-IN')}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <Link href="/pricing" className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors">
                      <ArrowLeft size={16} strokeWidth={2.5} /> View Full Rate Cards
                    </Link>
                    <button type="submit" className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl cursor-pointer">
                      Next: Sender Details <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 2: SENDER DETAILS ─────────────────────────────────────── */}
              {step === 2 && (
                <form key="step2" onSubmit={handleStep2Next}>
                  <SectionCard title="2. Sender & Pickup Details" subtitle="Where should our field executive pick up the shipment?" icon={User}>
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
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-[#171A17] hover:bg-[#2C6E35] hover:text-white border border-gray-200 transition-all shadow-sm cursor-pointer"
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
                          <label className={LABEL}>Sender Full Name *</label>
                          <input required value={sender.full_name} onChange={e => setS('full_name', e.target.value)} className={INPUT} placeholder="Your name or Company name" />
                        </div>
                        <div>
                          <label className={LABEL}>Mobile Number *</label>
                          <div className="flex shadow-sm rounded-xl">
                            <span className="border-2 border-r-0 border-[#CBD2CB] bg-[#EAF5EB] px-4 py-3.5 text-sm rounded-l-xl text-[#2C6E35] font-bold">+91</span>
                            <input required maxLength={10} value={sender.phone} onChange={e => setS('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} className="flex-1 border-2 border-[#CBD2CB] rounded-r-xl px-4 py-3.5 text-sm font-bold bg-[#F9FBF9] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35]" placeholder="10-digit mobile" />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Email Address</label>
                          <input type="email" value={sender.email} onChange={e => setS('email', e.target.value)} className={INPUT} placeholder="sender@example.com" />
                        </div>
                        <div>
                          <label className={LABEL}>Pickup Pincode (6 digits) *</label>
                          <input required maxLength={6} value={sender.pincode} onChange={e => setS('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} className={INPUT} placeholder="e.g. 600032" />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className={LABEL}>Pickup Address Line 1 *</label>
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof window !== 'undefined' && navigator.geolocation) {
                                navigator.geolocation.getCurrentPosition(
                                  (pos) => {
                                    setS('lat', pos.coords.latitude);
                                    setS('lng', pos.coords.longitude);
                                  },
                                  () => {}
                                );
                              }
                            }}
                            className="text-[11px] text-[#2C6E35] font-bold flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <Navigation size={12} /> Pin Location (GPS)
                          </button>
                        </div>
                        <input required value={sender.address1} onChange={e => setS('address1', e.target.value)} className={INPUT} placeholder="Door / Building No, Street Name" />
                      </div>

                      <div>
                        <label className={LABEL}>Address Line 2 (optional)</label>
                        <input value={sender.address2} onChange={e => setS('address2', e.target.value)} className={INPUT} placeholder="Area, Landmark" />
                      </div>

                      <div className="grid grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>City *</label>
                          <input required value={sender.city} onChange={e => setS('city', e.target.value)} className={INPUT} placeholder="Chennai" />
                        </div>
                        <div>
                          <label className={LABEL}>State *</label>
                          <input required value={sender.state} onChange={e => setS('state', e.target.value)} className={INPUT} placeholder="Tamil Nadu" />
                        </div>
                      </div>

                      {/* Pickup Schedule */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t-2 border-dashed border-gray-100">
                        <div>
                          <label className={LABEL}>Doorstep Pickup Date *</label>
                          <input
                            required type="date"
                            value={sender.pickup_date}
                            min={new Date().toISOString().split('T')[0]}
                            onChange={e => setS('pickup_date', e.target.value)}
                            className={INPUT}
                          />
                        </div>
                        <div>
                          <label className={LABEL}>Preferred Pickup Window *</label>
                          <div className="flex gap-2">
                            {TIME_SLOTS.map(slot => (
                              <button
                                key={slot.label} type="button"
                                onClick={() => setS('pickup_slot', slot.label)}
                                className={`flex-1 py-3 rounded-xl text-xs font-bold border-2 transition-all cursor-pointer ${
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
                    <button type="button" onClick={() => setStep(1)} className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors cursor-pointer">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Package
                    </button>
                    <button type="submit" className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl cursor-pointer">
                      Next: Receiver Details <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 3: RECEIVER DETAILS ───────────────────────────────────── */}
              {step === 3 && (
                <form key="step3" onSubmit={handleStep3Next}>
                  <SectionCard title="3. Receiver & Delivery Destination" subtitle="Provide international consignee details for customs clearance and final delivery." icon={MapPin}>
                    <div className="space-y-6">

                      <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 text-xs font-bold">
                        <div className="flex items-center gap-2">
                          <Globe size={16} className="text-emerald-700" />
                          <span>Destination Country: <b>{destinationCountry}</b></span>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => setStep(1)} 
                          className="text-[#2C6E35] underline hover:text-black cursor-pointer"
                        >
                          Change
                        </button>
                      </div>

                      <div>
                        <label className={LABEL}>Receiver / Consignee Full Name *</label>
                        <input required value={receiver.full_name} onChange={e => setR('full_name', e.target.value)} className={INPUT} placeholder="Recipient's legal full name" />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Receiver Contact Number *</label>
                          <input required value={receiver.phone} onChange={e => setR('phone', e.target.value)} className={INPUT} placeholder="e.g. +1 415 555 0199" />
                        </div>
                        <div>
                          <label className={LABEL}>Receiver Email (for customs alerts)</label>
                          <input type="email" value={receiver.email} onChange={e => setR('email', e.target.value)} className={INPUT} placeholder="recipient@example.com" />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className={LABEL}>Full Delivery Street Address *</label>
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof window !== 'undefined' && navigator.geolocation) {
                                navigator.geolocation.getCurrentPosition(
                                  (pos) => {
                                    setR('lat', pos.coords.latitude);
                                    setR('lng', pos.coords.longitude);
                                  },
                                  () => {}
                                );
                              }
                            }}
                            className="text-[11px] text-[#2C6E35] font-bold flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <MapPin size={12} /> Pin Consignee Coordinates
                          </button>
                        </div>
                        <textarea
                          required value={receiver.address}
                          onChange={e => setR('address', e.target.value)}
                          rows={3}
                          className="w-full border-2 border-[#CBD2CB] rounded-2xl px-5 py-3.5 text-sm font-bold text-[#171A17] bg-[#F9FBF9] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] placeholder-gray-400 transition-all resize-none shadow-sm"
                          placeholder="Apartment, Suite, Unit, Building, Street address"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label className={LABEL}>City *</label>
                          <input required value={receiver.city} onChange={e => setR('city', e.target.value)} className={INPUT} placeholder="Destination City" />
                        </div>
                        <div>
                          <label className={LABEL}>State / Province *</label>
                          <input required value={receiver.state} onChange={e => setR('state', e.target.value)} className={INPUT} placeholder="State / Province" />
                        </div>
                        <div>
                          <label className={LABEL}>Postal / ZIP Code *</label>
                          <input required value={receiver.postal_code} onChange={e => setR('postal_code', e.target.value.toUpperCase())} className={INPUT} placeholder="ZIP / Post Code" />
                        </div>
                      </div>

                      {/* KYC & Commercial Invoice Prompt with Clear OCR Badge */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-gray-700">
                        <FileText size={18} className="text-[#2C6E35] shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-gray-900">Customs KYC & Commercial Invoice</span>
                            <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                              OCR: CREDENTIAL REQUIRED
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            Standard consignee documentation is automatically bundled into your digital shipment manifest upon booking.
                          </p>
                        </div>
                      </div>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button type="button" onClick={() => setStep(2)} className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors cursor-pointer">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Sender
                    </button>
                    <button type="submit" className="inline-flex items-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-3.5 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl cursor-pointer">
                      Proceed to Review & Pay <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 4: REVIEW & PAYMENT ───────────────────────────────────── */}
              {step === 4 && (
                <div key="step4">
                  <SectionCard title="4. Order Review & Payment Checkout" subtitle="Confirm your booking details, apply wallet credits, and choose your payment method." icon={CreditCard}>
                    <div className="space-y-6">

                      {/* Route Review Pill */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-2xl p-5 space-y-3">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                          <div>
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">Shipment Lane</span>
                            <span className="text-sm font-extrabold text-gray-900">India ➔ {destinationCountry} ({receiver.postal_code || destinationPostal})</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">Carrier</span>
                            <span className="text-sm font-extrabold text-emerald-700">{selectedCourier}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                          <div>
                            <span className="text-gray-400 font-medium block">Category</span>
                            <span className="font-bold text-gray-800">{category}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 font-medium block">Weight</span>
                            <span className="font-bold text-gray-800">{chargeableWeight} KG</span>
                          </div>
                          <div>
                            <span className="text-gray-400 font-medium block">Pickup Date</span>
                            <span className="font-bold text-gray-800">{sender.pickup_date}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 font-medium block">Window</span>
                            <span className="font-bold text-gray-800">{sender.pickup_slot}</span>
                          </div>
                        </div>
                      </div>

                      {/* Customer Wallet Deduction Toggle */}
                      {walletBalance > 0 && (
                        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#2C6E35] text-white flex items-center justify-center">
                              <Wallet size={20} />
                            </div>
                            <div>
                              <p className="text-xs font-black text-gray-900">UniEx Customer Wallet</p>
                              <p className="text-[11px] text-gray-600 font-semibold">Available Balance: ₹{walletBalance.toLocaleString('en-IN')}</p>
                            </div>
                          </div>
                          <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-[#2C6E35]">
                            <input
                              type="checkbox"
                              checked={useWallet}
                              onChange={e => setUseWallet(e.target.checked)}
                              className="w-5 h-5 rounded text-[#2C6E35] focus:ring-[#2C6E35] border-gray-300"
                            />
                            <span>Use Wallet Credits</span>
                          </label>
                        </div>
                      )}

                      {/* Payment Options Selector */}
                      <div>
                        <label className={LABEL}>Choose Payment Method</label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {[
                            { id: 'ONLINE', label: 'Online / Gateway', desc: 'Credit/Debit Card, Netbanking, UPI' },
                            { id: 'UPI', label: 'Direct UPI QR', desc: 'Google Pay, PhonePe, Paytm' },
                            { id: 'CASH', label: 'Cash on Pickup', desc: 'Pay cash to executive upon collection' },
                          ].map(m => (
                            <div
                              key={m.id}
                              onClick={() => setPaymentMethod(m.id)}
                              className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                                paymentMethod === m.id
                                  ? 'border-[#2C6E35] bg-[#EAF5EB] shadow-sm'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                              }`}
                            >
                              <div className="flex items-center gap-2 mb-1">
                                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                                  paymentMethod === m.id ? 'border-[#2C6E35] bg-[#2C6E35]' : 'border-gray-300'
                                }`}>
                                  {paymentMethod === m.id && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                                </div>
                                <span className="text-xs font-black text-gray-900">{m.label}</span>
                              </div>
                              <p className="text-[10px] text-gray-500 font-medium leading-tight">{m.desc}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {paymentMethod === 'UPI' && (
                        <div className="space-y-2 bg-[#F9FBF9] p-4 rounded-2xl border border-gray-100">
                          <label className={LABEL}>Enter UPI ID (Virtual Payment Address)</label>
                          <input
                            value={upiId}
                            onChange={e => setUpiId(e.target.value)}
                            placeholder="yourname@upi or mobile@okhdfcbank"
                            className={INPUT}
                          />
                        </div>
                      )}

                      {/* Final Confirm Button */}
                      <button
                        onClick={handlePayAndBook}
                        disabled={submitting}
                        className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 text-white py-4 rounded-2xl font-black text-base flex items-center justify-center gap-2.5 transition-all shadow-xl hover:shadow-2xl mt-4 cursor-pointer"
                      >
                        {submitting ? (
                          <>
                            <Loader2 size={20} className="animate-spin" />
                            <span>Generating AWB & Booking Shipment…</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={20} />
                            <span>
                              Confirm Booking & Pay ₹{Math.max(0, (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) - (useWallet ? Math.min(walletBalance, totalPrice) : 0)).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </span>
                          </>
                        )}
                      </button>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button type="button" onClick={() => setStep(3)} className="flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-[#171A17] transition-colors cursor-pointer">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Receiver
                    </button>
                  </div>
                </div>
              )}

            </AnimatePresence>
          </div>

          {/* Right Sidebar: Dynamic Order Summary */}
          <div className="lg:col-span-1">
            <OrderSummary
              country={destinationCountry}
              courier={selectedCourier}
              itemType={category}
              weight={actualWeight}
              chargeableWeight={chargeableWeight}
              total={totalPrice}
              days={days}
              promoDiscount={promoDiscount}
              onApplyPromo={handleApplyPromo}
              promoError={promoError}
              validatingPromo={validatingPromo}
              useWallet={useWallet}
              walletBalance={walletBalance}
              isRemote={isRemote}
              remoteSurcharge={remoteSurcharge}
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
