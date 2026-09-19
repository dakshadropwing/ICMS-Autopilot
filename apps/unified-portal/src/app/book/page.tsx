'use client';

import React, { useState, Suspense, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
  Loader2, Check, ChevronRight, User, MapPin, CreditCard, ArrowLeft, 
  Package, Clock, AlertTriangle, ShieldCheck, Tag, Sparkles, Globe, 
  Layers, Scale, Box, HelpCircle, CheckCircle2, DollarSign, Wallet,
  FileText, Upload, Navigation, RotateCcw, FileCheck, AlertCircle, Info, RefreshCw,
  Bookmark, Save, Building, Home, Briefcase, X
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import WhatsAppButton from '@/components/WhatsAppButton';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  getApiBaseUrl, addressesApi, SavedAddress, AddressOut, 
  couponsApi, CouponValidateResponse, shipmentsApi, pricingApi, 
  CourierOption, walletApi, WalletSummary, kycApi, KYCDoc 
} from '@/lib/api';
import {
  lookupIndianPincode, INDIAN_STATES, validateIndianCity,
  validateIndianState, validateIndianPhone, validateEmail, validatePostalCode, INVALID_CITY_WORDS
} from '@/lib/pincode';
import { RECOMMENDED_COUNTRIES, COUNTRY_NAMES } from '@/lib/countries';
import { isDomesticDestination } from '@/lib/validation';

const API_URL = getApiBaseUrl();
const DRAFT_STORAGE_KEY = 'uniex_booking_draft_v1';

// Country → ISO 3166-1 alpha-2 code (for Zippopotam postal lookup)
const COUNTRY_ISO2: Record<string, string> = {
  'Australia': 'AU', 'Austria': 'AT', 'Bahrain': 'BH', 'Bangladesh': 'BD',
  'Belgium': 'BE', 'Canada': 'CA', 'Denmark': 'DK', 'Finland': 'FI',
  'France': 'FR', 'Germany': 'DE', 'Hong Kong': 'HK', 'Indonesia': 'ID',
  'Ireland': 'IE', 'Italy': 'IT', 'Japan': 'JP', 'Kuwait': 'KW',
  'Malaysia': 'MY', 'Maldives': 'MV', 'Mauritius': 'MU', 'Nepal': 'NP',
  'Netherlands': 'NL', 'New Zealand': 'NZ', 'Norway': 'NO', 'Oman': 'OM',
  'Philippines': 'PH', 'Poland': 'PL', 'Portugal': 'PT', 'Qatar': 'QA',
  'Saudi Arabia': 'SA', 'Singapore': 'SG', 'South Africa': 'ZA',
  'South Korea': 'KR', 'Spain': 'ES', 'Sri Lanka': 'LK', 'Sweden': 'SE',
  'Switzerland': 'CH', 'Thailand': 'TH', 'United Arab Emirates': 'AE',
  'United Kingdom': 'GB', 'United States': 'US', 'Vietnam': 'VN',
};

// Country → international dial code
const COUNTRY_DIAL_CODE: Record<string, string> = {
  'Australia': '+61', 'Austria': '+43', 'Bahrain': '+973', 'Bangladesh': '+880',
  'Belgium': '+32', 'Canada': '+1', 'Denmark': '+45', 'Finland': '+358',
  'France': '+33', 'Germany': '+49', 'Hong Kong': '+852', 'Indonesia': '+62',
  'Ireland': '+353', 'Italy': '+39', 'Japan': '+81', 'Kuwait': '+965',
  'Malaysia': '+60', 'Maldives': '+960', 'Mauritius': '+230', 'Nepal': '+977',
  'Netherlands': '+31', 'New Zealand': '+64', 'Norway': '+47', 'Oman': '+968',
  'Philippines': '+63', 'Poland': '+48', 'Portugal': '+351', 'Qatar': '+974',
  'Saudi Arabia': '+966', 'Singapore': '+65', 'South Africa': '+27',
  'South Korea': '+82', 'Spain': '+34', 'Sri Lanka': '+94', 'Sweden': '+46',
  'Switzerland': '+41', 'Thailand': '+66', 'United Arab Emirates': '+971',
  'United Kingdom': '+44', 'United States': '+1', 'Vietnam': '+84',
};

const TIME_SLOTS = [
  { label: '9 AM – 12 PM', tag: 'Morning' },
  { label: '12 PM – 3 PM', tag: 'Afternoon' },
  { label: '3 PM – 6 PM',  tag: 'Evening' },
];

// The full set of destinations this booking form accepts — broader than the
// portal-wide "recommended" shortlist, so it's kept as its own alphabetical
// list rather than narrowed to the shared one (that would silently drop
// valid booking destinations like Vietnam or Ireland).
const BOOKING_COUNTRIES = COUNTRY_NAMES;

// Alphabetical by label, so a shipper scanning the dropdown for their item
// type finds it by name rather than by scrolling every option.
const CATEGORIES = [
  { id: 'Apparel & Textiles', label: 'Apparel & Garments', desc: 'Fabrics, clothing, fashion wear, designer textiles', isMed: false, isElec: false },
  { id: 'Commercial Goods', label: 'Commercial Cargo & Samples', desc: 'B2B export samples, trade goods, corporate shipments', isMed: false, isElec: false },
  { id: 'Document & Parcels', label: 'Documents & Letters', desc: 'Passports, legal contracts, certificates, visa papers', isMed: false, isElec: false },
  { id: 'Spices & Foodstuffs', label: 'Dry Foodstuffs & Spices', desc: 'Packaged dry spices, tea, snacks (customs compliant)', isMed: false, isElec: false },
  { id: 'Electronics & Spares', label: 'Electronics & Spare Parts', desc: 'Hardware components, circuit boards, battery devices (+₹350 handling)', isMed: false, isElec: true },
  { id: 'Handicrafts & Gifts', label: 'Handicrafts & Gifts', desc: 'Artisanal crafts, gift hampers, personal presents', isMed: false, isElec: false },
  { id: 'Pharmaceuticals', label: 'Medicines & Health Samples', desc: 'Prescription medicines, certified health supplies (+₹450 regulatory)', isMed: true, isElec: false },
  { id: 'Personal Effects', label: 'Personal & Household Goods', desc: 'Relocation items, books, personal belongings', isMed: false, isElec: false },
].sort((a, b) => a.label.localeCompare(b.label));

// The homepage rate calculator and /pricing page each hand off to this page
// with their own `itemType` id scheme (the homepage already normalises to
// these exact ids before linking here; /pricing's are short lowercase ids
// like "electronics"). Pricing itself self-heals via a keyword match on the
// raw category string server-side either way, but without this the Package
// Category selector below would land with nothing visually selected -- a
// shipper who picked "Electronics" on /pricing would see no category card
// highlighted on arrival here, even though the surcharge was still applied.
const ITEM_TYPE_ALIASES: Record<string, string> = {
  documents: 'Document & Parcels',
  clothing: 'Apparel & Textiles',
  parcel: 'Personal Effects',
  electronics: 'Electronics & Spares',
  other: 'Commercial Goods',
};

function normalizeItemType(raw: string): string {
  if (CATEGORIES.some(c => c.id === raw)) return raw;
  return ITEM_TYPE_ALIASES[raw] || raw;
}

const KYC_DOC_TYPES = [
  { id: 'aadhaar', label: 'Aadhaar Card (Front & Back)' },
  { id: 'driving_license', label: 'Driving License' },
  { id: 'gst_certificate', label: 'GST Certificate (B2B Consignments)' },
  { id: 'pan', label: 'PAN Card' },
  { id: 'passport', label: 'Passport (First & Last Page)' },
  { id: 'voter_id', label: 'Voter ID Card' },
].sort((a, b) => a.label.localeCompare(b.label));

// ─── Shared Styles ────────────────────────────────────────────────────────────
const INPUT_BASE = "w-full border-2 rounded-2xl px-5 py-3.5 text-sm font-bold text-ink bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none transition-all shadow-sm";
const INPUT_VALID = `${INPUT_BASE} border-hairline focus:ring-4 focus:ring-brand-light focus:border-brand placeholder-gray-400`;
const INPUT_ERROR = `${INPUT_BASE} border-red-400 bg-red-50/20 focus:ring-4 focus:ring-red-100 focus:border-red-500 placeholder-red-300 text-red-950`;
const LABEL = "block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-2";

// ─── Order Summary Sidebar ─────────────────────────────────────────────────────

function OrderSummary({
  country, courier, itemType, weight, chargeableWeight, total, days, promoDiscount, onApplyPromo, onRemovePromo, promoError, validatingPromo,
  selectedOption, useWallet, walletBalance, isRemote, remoteSurcharge, initialCode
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
  onRemovePromo: () => void;
  promoError: string;
  validatingPromo: boolean;
  selectedOption?: CourierOption;
  useWallet: boolean;
  walletBalance: number;
  isRemote: boolean;
  remoteSurcharge: number;
  initialCode?: string;
}) {
  const [code, setCode] = useState(initialCode || '');

  useEffect(() => {
    if (initialCode && !code) {
      setCode(initialCode);
    }
  }, [initialCode]);

  const handleRemove = () => {
    onRemovePromo();
    setCode('');
  };

  const grossAfterPromo = promoDiscount?.valid ? promoDiscount.final_amount : total;
  const walletDeduction = useWallet ? Math.min(walletBalance, grossAfterPromo) : 0;
  const finalPayable = Math.max(0, grossAfterPromo - walletDeduction);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-[var(--shadow-elevated)] border border-gray-100 sticky top-24">
      <h3 className="text-[11px] font-bold text-ink-muted uppercase tracking-widest mb-4 flex items-center justify-between">
        <span>Booking Summary</span>
        <span className="bg-brand-light text-brand text-[10px] font-black px-2 py-0.5 rounded-full">Live Quote</span>
      </h3>

      <div className="flex items-center gap-2 mb-2">
        <span className="text-base font-extrabold text-ink">India</span>
        <ChevronRight size={16} className="text-brand" strokeWidth={3} />
        <span className="text-base font-extrabold text-brand">{country || 'Select Country'}</span>
      </div>
      
      <div className="text-xs text-ink-soft space-y-1 mb-4 pb-4 border-b border-gray-100">
        <p className="font-semibold text-gray-700">{itemType || 'General Cargo'}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="font-bold text-ink">{courier || 'Carrier pending selection'}</span>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
            {chargeableWeight ? `${chargeableWeight} kg billed` : `${weight} kg`}
          </span>
        </div>
      </div>

      {/* Remote Zone Alert in Summary */}
      {isRemote && (
        <div className="bg-[var(--brand-light)] border border-[var(--brand-tint-border)] rounded-xl p-2.5 mb-4 text-xs text-[var(--brand-dark)] font-medium flex items-center gap-2">
          <AlertTriangle size={15} className="text-[var(--brand-dark)] shrink-0" />
          <span>Remote Delivery Zone (+₹{remoteSurcharge.toLocaleString('en-IN')})</span>
        </div>
      )}

      {days && (
        <div className="flex items-center gap-2 bg-brand-light rounded-xl px-4 py-2.5 mb-4 border border-emerald-200">
          <Clock size={16} className="text-brand" strokeWidth={2.5} />
          <span className="text-xs font-bold text-brand">Estimated Transit: {days}</span>
        </div>
      )}

      {/* Promo Code */}
      <div className="mb-4 pt-1">
        {promoDiscount?.valid ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-brand bg-brand-light px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-brand">
              <Check size={13} strokeWidth={3} /> {promoDiscount.code} applied
            </span>
            <button
              type="button"
              onClick={handleRemove}
              className="flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-red-600 cursor-pointer"
              title="Remove coupon"
            >
              <X size={13} /> Remove
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); onApplyPromo(code); }} className="flex gap-2">
            <div className="relative flex-1">
              <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="PROMO CODE (e.g. FIRST50)"
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                className="w-full pl-9 pr-3 py-2 border-2 border-gray-200 rounded-xl text-xs font-mono font-bold uppercase focus:border-brand focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={validatingPromo || !code.trim()}
              className="btn-primary disabled:opacity-50 cursor-pointer"
            >
              {validatingPromo ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
            </button>
          </form>
        )}
        {promoError && <p className="text-xs text-red-600 font-semibold mt-2">{promoError}</p>}
      </div>

      {/* Adjustments only — no base/fuel/GST split.
          The freight-and-fuel and GST lines that used to open this block are
          gone, matching the rate calculator: customers see one all-inclusive
          price. What stays is anything that CHANGES what they pay — remote-area
          surcharge, coupon, wallet credit — because a customer must be able to
          see why the total moved. */}
      <div className="space-y-2 pt-2 border-t border-gray-100 text-xs">
        {isRemote && (
          <div className="flex justify-between text-[var(--brand-dark)] font-semibold">
            <span>Remote Area Surcharge</span>
            <span>+₹{remoteSurcharge.toLocaleString('en-IN')}</span>
          </div>
        )}
        {promoDiscount?.valid && (
          <div className="flex justify-between text-brand font-bold">
            <span>Coupon Discount ({promoDiscount.code})</span>
            <span>-₹{promoDiscount.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        )}
        {useWallet && walletDeduction > 0 && (
          <div className="flex justify-between text-[var(--brand-dark)] font-bold bg-[var(--brand-light)] px-2 py-1 rounded-lg">
            <span>UniEx Wallet Credits</span>
            <span>-₹{walletDeduction.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        )}
        <div className="flex justify-between text-base font-black border-t-2 border-gray-100 pt-3 text-ink">
          <span>NET PAYABLE</span>
          <span className="text-brand">₹{finalPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-gray-100 space-y-2">
        {[
          '100% Secure & Encrypted Payment', 
          'Real-time Milestone Tracking', 
          'Free Door-to-Door Pickup'
        ].map(t => (
          <div key={t} className="flex items-center gap-2 text-[10px] font-bold text-ink-soft uppercase tracking-wider">
            <ShieldCheck size={13} className="text-brand shrink-0" strokeWidth={2.5} />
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
  { label: 'Sender (Origin)', Icon: User },
  { label: 'Receiver (Dest.)', Icon: MapPin },
  { label: 'Payment & KYC', Icon: CreditCard },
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
                      active ? 'text-ink' : done ? 'text-brand' : 'text-gray-400'
                    }`}>
                      {step.label}
                    </span>
                    <span className="text-[10px] text-gray-400 block font-medium">
                      {num === 1 ? 'Destination & Rates' : num === 2 ? 'India Pickup Details' : num === 3 ? 'Consignee Address' : 'Customs KYC & Checkout'}
                    </span>
                  </div>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-3 sm:mx-5 rounded-full transition-colors ${
                    i + 1 < currentStep ? 'bg-brand' : 'bg-gray-200'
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
        <div className="w-10 h-10 rounded-xl bg-brand-light flex items-center justify-center text-brand shrink-0">
          <Icon size={20} strokeWidth={2.5} />
        </div>
        <div>
          <h2 className="text-xl font-black text-ink">{title}</h2>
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

  // Query Params with clean fallbacks
  const urlCountry = params.get('country') || '';
  const urlCourier = params.get('courier') || '';
  const urlService = params.get('service') || '';
  const urlWeight = parseFloat(params.get('weight') || '') || 1.0;
  const urlTotal = parseFloat(params.get('total') || '') || 0;
  const urlDays = params.get('days') || '';
  const urlItemType = normalizeItemType(params.get('itemType') || 'Document & Parcels');
  // Dimensions from the homepage rate calculator, if the visitor entered
  // them there — without these, this page used to seed actualWeight from
  // the homepage's already-computed *chargeable* weight (dead weight vs.
  // volumetric, whichever was higher) with zero dimensions carried over,
  // so a volumetric-driven homepage quote could never be reproduced here:
  // the inflated chargeable weight got treated as the literal dead weight,
  // and the missing dimensions meant it could never recompute back down.
  const urlLength = parseFloat(params.get('length') || '') || undefined;
  const urlWidth = parseFloat(params.get('width') || '') || undefined;
  const urlHeight = parseFloat(params.get('height') || '') || undefined;
  const urlPromo = (params.get('promo') || params.get('coupon') || '').trim();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [draftRestored, setDraftRestored] = useState(false);

  // Step 1: Package & Carrier State
  const [destinationCountry, setDestinationCountry] = useState(urlCountry || 'United States');
  const [destinationPostal, setDestinationPostal] = useState(params.get('postal') || '');
  const [category, setCategory] = useState(urlItemType);
  const [itemDescription, setItemDescription] = useState('');
  const [declaredValue, setDeclaredValue] = useState<number | ''>('');
  const [actualWeight, setActualWeight] = useState<number>(urlWeight);
  const [lengthCm, setLengthCm] = useState<number | ''>(urlLength ?? '');
  const [widthCm, setWidthCm] = useState<number | ''>(urlWidth ?? '');
  const [heightCm, setHeightCm] = useState<number | ''>(urlHeight ?? '');

  // Step 2: Sender State (Origin India)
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
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeResolvedMsg, setPincodeResolvedMsg] = useState('');

  // Step 3: Receiver State (International Destination)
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

  // Step 4: Promo Code, Payment & KYC State
  const [promoDiscount, setPromoDiscount] = useState<CouponValidateResponse | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ONLINE'); // ONLINE, UPI, CASH
  const [upiId, setUpiId] = useState('');
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [useWallet, setUseWallet] = useState<boolean>(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  
  // Filter saved addresses for Sender (Step 2) vs Receiver (Step 3)
  const savedSenderAddresses = useMemo(() => {
    return savedAddresses.filter(a => (a as any).address_type === 'sender' || (!(a as any).address_type && (a.country || '').toLowerCase() === 'india'));
  }, [savedAddresses]);

  const savedReceiverAddresses = useMemo(() => {
    return savedAddresses.filter(a => (a as any).address_type === 'receiver' || (!(a as any).address_type && (a.country || '').toLowerCase() !== 'india'));
  }, [savedAddresses]);
  
  // Saved Address Quick-Fill & Save State
  const [saveSenderAddress, setSaveSenderAddress] = useState(false);
  const [senderAddressLabel, setSenderAddressLabel] = useState('Home');
  const [customSenderLabel, setCustomSenderLabel] = useState('');
  const [savingSenderAddress, setSavingSenderAddress] = useState(false);
  const [senderSavedSuccess, setSenderSavedSuccess] = useState('');
  const [activeSenderFillId, setActiveSenderFillId] = useState<number | null>(null);

  const [saveReceiverAddress, setSaveReceiverAddress] = useState(false);
  const [receiverAddressLabel, setReceiverAddressLabel] = useState('Receiver');
  const [customReceiverLabel, setCustomReceiverLabel] = useState('');
  const [savingReceiverAddress, setSavingReceiverAddress] = useState(false);
  const [receiverSavedSuccess, setReceiverSavedSuccess] = useState('');
  const [activeReceiverFillId, setActiveReceiverFillId] = useState<number | null>(null);

  // Receiver postal code auto-lookup state (country-aware)
  const [receiverPostalLoading, setReceiverPostalLoading] = useState(false);
  const [receiverPostalMsg, setReceiverPostalMsg] = useState('');

  // KYC Verification State
  const [kycStatus, setKycStatus] = useState<{ all_approved: boolean; documents: KYCDoc[] } | null>(null);
  const [loadingKyc, setLoadingKyc] = useState(false);
  const [kycDocType, setKycDocType] = useState('aadhaar');
  const [kycFile, setKycFile] = useState<File | null>(null);
  const [kycUploading, setKycUploading] = useState(false);
  const [kycMessage, setKycMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Volumetric calculation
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
  const [isHydrated, setIsHydrated] = useState(false);
  const latestReqIdRef = useRef<number>(0);

  const isKycVerified = Boolean(kycStatus?.all_approved || kycStatus?.documents?.some(d => d.status === 'approved'));

  // ─── LocalStorage Persistence ───────────────────────────────────────────────
  // Hydrate from localStorage on initial mount
  useEffect(() => {
    try {
      const draftJson = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (draftJson) {
        const d = JSON.parse(draftJson);
        if (d && typeof d === 'object') {
          if (d.step && [1, 2, 3, 4].includes(d.step)) {
            setStep(d.step);
          }
          // A quote handed off via URL (from the homepage rate calculator, or
          // a "Book with X" link) must win over a stale draft from an earlier,
          // unrelated visit -- otherwise the page silently shows a different
          // price/weight than what the visitor just calculated and clicked
          // through on. Only restore a field from the draft when its URL
          // counterpart wasn't supplied this time.
          if (!params.has('country') && d.destinationCountry) setDestinationCountry(d.destinationCountry);
          if (!params.has('postal') && d.destinationPostal) setDestinationPostal(d.destinationPostal);
          if (!params.has('itemType') && d.category) setCategory(d.category);
          if (d.itemDescription) setItemDescription(d.itemDescription);
          if (d.declaredValue !== undefined && d.declaredValue !== '') setDeclaredValue(d.declaredValue);
          if (!params.has('weight') && d.actualWeight) setActualWeight(d.actualWeight);
          if (!params.has('length') && d.lengthCm !== undefined && d.lengthCm !== '') setLengthCm(d.lengthCm);
          if (!params.has('width') && d.widthCm !== undefined && d.widthCm !== '') setWidthCm(d.widthCm);
          if (!params.has('height') && d.heightCm !== undefined && d.heightCm !== '') setHeightCm(d.heightCm);
          if (!params.has('courier') && d.selectedCourier) setSelectedCourier(d.selectedCourier);
          if (!params.has('service') && d.selectedService) setSelectedService(d.selectedService);
          if (!params.has('total') && d.totalPrice) setTotalPrice(d.totalPrice);
          if (!params.has('days') && d.days) setDays(d.days);
          if (d.sender && typeof d.sender === 'object') {
            setSender(prev => ({ ...prev, ...d.sender }));
            if (d.sender.pincode && d.sender.pincode.length === 6 && d.sender.city) {
              setPincodeResolvedMsg(`✓ Verified: ${d.sender.city}, ${d.sender.state}`);
            }
          }
          if (d.receiver && typeof d.receiver === 'object') {
            setReceiver(prev => ({ ...prev, ...d.receiver }));
          }
          if (d.paymentMethod) setPaymentMethod(d.paymentMethod);
          if (d.upiId) setUpiId(d.upiId);
          if (d.useWallet !== undefined) setUseWallet(d.useWallet);
          if (d.step > 1 || d.itemDescription || d.sender?.full_name || d.receiver?.full_name) {
            setDraftRestored(true);
          }
        }
      }
    } catch (err) {
      console.warn("Draft restore error:", err);
    } finally {
      // Allow state to commit before saving to avoid overwriting with initial blanks
      setTimeout(() => {
        setIsHydrated(true);
      }, 50);
    }
  }, []);

  // Save to localStorage whenever form state changes (only AFTER hydration is done)
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const draftData = {
        step,
        destinationCountry,
        destinationPostal,
        category,
        itemDescription,
        declaredValue,
        actualWeight,
        lengthCm,
        widthCm,
        heightCm,
        selectedCourier,
        selectedService,
        totalPrice,
        days,
        sender,
        receiver,
        paymentMethod,
        upiId,
        useWallet,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
    } catch {
      // storage quota or private mode
    }
  }, [
    isHydrated,
    step, destinationCountry, destinationPostal, category, itemDescription, declaredValue,
    actualWeight, lengthCm, widthCm, heightCm, selectedCourier, selectedService,
    totalPrice, days, sender, receiver, paymentMethod, upiId, useWallet
  ]);

  const handleResetDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {}
    setStep(1);
    setDestinationCountry('United States');
    setDestinationPostal('');
    setCategory('Document & Parcels');
    setItemDescription('');
    setDeclaredValue('');
    setActualWeight(1.0);
    setLengthCm('');
    setWidthCm('');
    setHeightCm('');
    setSelectedCourier('');
    setSelectedService('');
    setTotalPrice(0);
    setDays('');
    setSender({
      full_name: user?.full_name || '',
      phone: user?.phone || '',
      email: user?.email || '',
      pincode: '',
      address1: '',
      address2: '',
      city: '',
      state: '',
      lat: undefined,
      lng: undefined,
      pickup_date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      pickup_slot: TIME_SLOTS[0].label,
    });
    setReceiver({
      full_name: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      postal_code: '',
      lat: undefined,
      lng: undefined,
    });
    setFieldErrors({});
    setTouched({});
    setDraftRestored(false);
  };

  // ─── Fetch Rates ───────────────────────────────────────────────────────────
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
    } catch {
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

  // Fetch KYC status, saved addresses, wallet balance on user login
  const fetchKyc = async () => {
    if (!isLoggedIn) return;
    setLoadingKyc(true);
    try {
      const res = await kycApi.status();
      setKycStatus(res);
    } catch (err) {
      console.warn("Could not fetch KYC status:", err);
    } finally {
      setLoadingKyc(false);
    }
  };

  useEffect(() => {
    if (isLoggedIn) {
      addressesApi.list().then(res => setSavedAddresses(res)).catch(() => {});
      walletApi.getBalance().then(res => setWalletBalance(res.balance)).catch(() => {});
      fetchKyc();

      // Poll whenever window regains focus (e.g. after approval in another admin tab)
      const handleFocus = () => {
        fetchKyc();
      };
      window.addEventListener('focus', handleFocus);

      // Real-time polling every 3.5s while on Step 4 and KYC is not yet approved
      let interval: NodeJS.Timeout | null = null;
      if (step === 4 && !isKycVerified) {
        interval = setInterval(() => {
          fetchKyc();
        }, 3500);
      }

      return () => {
        window.removeEventListener('focus', handleFocus);
        if (interval) clearInterval(interval);
      };
    }
  }, [isLoggedIn, step, isKycVerified]);

  const setS = (k: string, v: any) => {
    setSender(f => ({ ...f, [k]: v }));
    setTouched(t => ({ ...t, [`sender_${k}`]: true }));
    // live clear field error
    setFieldErrors(fe => {
      const copy = { ...fe };
      delete copy[`sender_${k}`];
      return copy;
    });
  };

  const setR = (k: string, v: any) => {
    setReceiver(f => ({ ...f, [k]: v }));
    setTouched(t => ({ ...t, [`receiver_${k}`]: true }));
    setFieldErrors(fe => {
      const copy = { ...fe };
      delete copy[`receiver_${k}`];
      return copy;
    });
  };

  // ─── Receiver International Postal Code Auto-Resolution (Country-Aware) ─────
  const receiverPostalDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const receiverPostalRequestId = useRef(0);

  const handleReceiverPostalChange = (rawVal: string) => {
    const clean = rawVal.toUpperCase().trim();
    setR('postal_code', clean);
    setReceiverPostalMsg('');

    if (receiverPostalDebounce.current) clearTimeout(receiverPostalDebounce.current);
    if (clean.length < 3) return; // not enough to look up yet

    const iso2 = COUNTRY_ISO2[destinationCountry];
    if (!iso2) return; // unknown country, skip lookup

    // Debounce so a full postal code typed character-by-character (e.g. a UK
    // "SW1A 1AA") fires one lookup after the user pauses, not up to six —
    // one per keystroke past the 3-char minimum, previously.
    receiverPostalDebounce.current = setTimeout(async () => {
      const requestId = ++receiverPostalRequestId.current;
      setReceiverPostalLoading(true);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(
          `https://api.zippopotam.us/${iso2.toLowerCase()}/${encodeURIComponent(clean)}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);
        // A newer keystroke already started a fresher lookup — drop this
        // one rather than let a slow, stale response overwrite it.
        if (requestId !== receiverPostalRequestId.current) return;
        if (res.ok) {
          const data = await res.json();
          const places: any[] = data.places || [];
          if (places.length > 0) {
            const place = places[0];
            const city = place['place name'] || '';
            const state = place['state'] || place['state abbreviation'] || '';
            // Only auto-fill if city/state are blank (don't overwrite user edits)
            if (city) {
              setReceiver(prev => ({
                ...prev,
                city: prev.city || city,
                state: prev.state || state,
              }));
              setReceiverPostalMsg(`✓ Found: ${city}${state ? ', ' + state : ''}, ${destinationCountry}`);
              // Clear postal field error
              setFieldErrors(fe => { const c = { ...fe }; delete c.receiver_postal_code; return c; });
            }
          }
        }
      } catch {
        // Network/timeout — silently ignore, user fills city/state manually
      } finally {
        if (requestId === receiverPostalRequestId.current) setReceiverPostalLoading(false);
      }
    }, 400);
  };

  // Reset receiver postal msg and any city/state/postal already resolved for
  // the PREVIOUS destination country when it changes. Without this, e.g.
  // switching from United States to United Kingdom left "Los Angeles, CA"
  // sitting in the receiver fields — the postal-lookup below only fills in
  // blank fields (so it never overwrites what looks like a user edit), so
  // that stale, now-wrong city/state could never self-correct and would
  // silently reach the booking submission.
  const prevDestinationCountry = useRef(destinationCountry);
  useEffect(() => {
    setReceiverPostalMsg('');
    if (prevDestinationCountry.current !== destinationCountry) {
      prevDestinationCountry.current = destinationCountry;
      setReceiver(prev => ({ ...prev, city: '', state: '', postal_code: '' }));
    }
  }, [destinationCountry]);

  // ─── Sender Indian Pincode Auto-Resolution ─────────────────────────────────
  const handleSenderPincodeChange = async (rawVal: string) => {
    const digits = rawVal.replace(/\D/g, '').slice(0, 6);
    setSender(s => ({ ...s, pincode: digits }));
    setTouched(t => ({ ...t, sender_pincode: true }));

    if (digits.length === 6) {
      setPincodeLoading(true);
      setPincodeResolvedMsg('');
      try {
        const res = await lookupIndianPincode(digits);
        if (res.valid) {
          setSender(prev => ({
            ...prev,
            pincode: digits,
            city: res.city,
            state: res.state,
          }));
          setPincodeResolvedMsg(`✓ Verified: ${res.city}, ${res.state}`);
          setFieldErrors(fe => {
            const copy = { ...fe };
            delete copy.sender_pincode;
            delete copy.sender_city;
            delete copy.sender_state;
            return copy;
          });
        } else {
          setSender(prev => ({
            ...prev,
            pincode: digits,
            city: '',
            state: '',
          }));
          setPincodeResolvedMsg('');
          setFieldErrors(fe => ({
            ...fe,
            sender_pincode: res.message || 'Invalid or unserviceable Indian PIN code.'
          }));
        }
      } catch {
        setPincodeResolvedMsg('');
      } finally {
        setPincodeLoading(false);
      }
    } else {
      setPincodeResolvedMsg('');
      if (digits.length > 0 && digits.length < 6) {
        setFieldErrors(fe => ({ ...fe, sender_pincode: 'Pickup PIN code must be exactly 6 digits.' }));
      }
    }
  };

  // ─── Quick Fill & Save Address Handlers ────────────────────────────────────
  const handleQuickFillSender = (addr: SavedAddress) => {
    setActiveSenderFillId(addr.id);
    const pincodeClean = (addr.pincode || '').replace(/\D/g, '').slice(0, 6);
    setSender(s => ({
      ...s,
      full_name: addr.full_name || s.full_name,
      phone: addr.phone || s.phone,
      address1: addr.address_line1 || s.address1,
      city: addr.city || s.city,
      state: addr.state || s.state,
      pincode: pincodeClean || s.pincode,
    }));
    if (pincodeClean.length === 6) {
      handleSenderPincodeChange(pincodeClean);
    }
    // Clear field errors for auto-filled items
    setFieldErrors(fe => {
      const copy = { ...fe };
      delete copy.sender_full_name;
      delete copy.sender_phone;
      delete copy.sender_address1;
      delete copy.sender_city;
      delete copy.sender_state;
      delete copy.sender_pincode;
      return copy;
    });
  };

  const handleQuickFillReceiver = (addr: SavedAddress) => {
    setActiveReceiverFillId(addr.id);
    setReceiver(r => ({
      ...r,
      full_name: addr.full_name || r.full_name,
      phone: addr.phone || r.phone,
      address: addr.address_line1 || r.address,
      city: addr.city || r.city,
      state: addr.state || r.state,
      postal_code: addr.pincode || r.postal_code,
    }));
    if (addr.country && addr.country.toLowerCase() !== 'india' && BOOKING_COUNTRIES.includes(addr.country)) {
      setDestinationCountry(addr.country);
    }
    setFieldErrors(fe => {
      const copy = { ...fe };
      delete copy.receiver_full_name;
      delete copy.receiver_phone;
      delete copy.receiver_address;
      delete copy.receiver_city;
      delete copy.receiver_state;
      delete copy.receiver_postal_code;
      return copy;
    });
  };

  const handleSaveSenderAddressNow = async () => {
    if (!isLoggedIn) {
      setError('Please log in to save addresses to your address book.');
      return;
    }
    if (!sender.full_name?.trim() || !sender.address1?.trim() || !sender.city?.trim() || !sender.pincode?.trim()) {
      setFieldErrors(fe => ({
        ...fe,
        sender_address1: !sender.address1 ? 'Please fill in pickup address before saving' : fe.sender_address1
      }));
      return;
    }
    setSavingSenderAddress(true);
    setSenderSavedSuccess('');
    try {
      const labelToUse = senderAddressLabel === 'Custom' ? (customSenderLabel.trim() || 'Sender') : senderAddressLabel;
      const created = await addressesApi.create({
        label: labelToUse,
        full_name: sender.full_name,
        phone: sender.phone,
        address_line1: sender.address1 + (sender.address2 ? `, ${sender.address2}` : ''),
        city: sender.city,
        state: sender.state,
        pincode: sender.pincode,
        country: 'India',
        is_default: false,
        address_type: 'sender',
      } as any);
      setSavedAddresses(prev => [created, ...prev.filter(a => a.id !== created.id)]);
      setSenderSavedSuccess(`Address saved as "${labelToUse}"!`);
      setTimeout(() => setSenderSavedSuccess(''), 4500);
    } catch (err: any) {
      console.warn("Could not save sender address:", err);
    } finally {
      setSavingSenderAddress(false);
    }
  };

  const handleSaveReceiverAddressNow = async () => {
    if (!isLoggedIn) {
      setError('Please log in to save addresses to your address book.');
      return;
    }
    if (!receiver.full_name?.trim() || !receiver.address?.trim() || !receiver.city?.trim()) {
      setFieldErrors(fe => ({
        ...fe,
        receiver_address: !receiver.address ? 'Please fill in destination address before saving' : fe.receiver_address
      }));
      return;
    }
    setSavingReceiverAddress(true);
    setReceiverSavedSuccess('');
    try {
      const labelToUse = receiverAddressLabel === 'Custom' ? (customReceiverLabel.trim() || 'Receiver') : receiverAddressLabel;
      const created = await addressesApi.create({
        label: labelToUse,
        full_name: receiver.full_name,
        phone: receiver.phone,
        address_line1: receiver.address,
        city: receiver.city,
        state: receiver.state,
        pincode: receiver.postal_code,
        country: destinationCountry || 'International',
        is_default: false,
        address_type: 'receiver',
      } as any);
      setSavedAddresses(prev => [created, ...prev.filter(a => a.id !== created.id)]);
      setReceiverSavedSuccess(`Recipient saved as "${labelToUse}"!`);
      setTimeout(() => setReceiverSavedSuccess(''), 4500);
    } catch (err: any) {
      console.warn("Could not save receiver address:", err);
    } finally {
      setSavingReceiverAddress(false);
    }
  };

  // ─── Promo Code ────────────────────────────────────────────────────────────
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

  // Auto-apply promo from URL if provided (e.g. STUDENT30)
  useEffect(() => {
    if (urlPromo && totalPrice > 0 && !promoDiscount && !validatingPromo) {
      handleApplyPromo(urlPromo);
    }
  }, [urlPromo, totalPrice]);

  const handleRemovePromo = () => {
    setPromoDiscount(null);
    setPromoError('');
  };

  // ─── Inline KYC Document Upload ────────────────────────────────────────────
  const handleInlineKycUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycFile) {
      setKycMessage({ type: 'error', text: 'Please select a KYC document file (PDF, JPG, PNG).' });
      return;
    }
    setKycUploading(true);
    setKycMessage(null);
    try {
      const formData = new FormData();
      formData.append('doc_type', kycDocType);
      formData.append('file', kycFile);
      await kycApi.upload(formData);
      setKycMessage({ 
        type: 'success', 
        text: 'Document uploaded successfully! Our compliance desk has received your document.' 
      });
      setKycFile(null);
      await fetchKyc();
    } catch (err: any) {
      setKycMessage({ type: 'error', text: err.message || 'Document upload failed. Please try again.' });
    } finally {
      setKycUploading(false);
    }
  };

  // ─── Step Navigation & Strict Validations ──────────────────────────────────
  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!destinationCountry) {
      errors.destinationCountry = 'Please select a destination country.';
    } else if (isDomesticDestination(destinationCountry)) {
      errors.destinationCountry = 'UniEx ships internationally only — please choose a destination outside India.';
    }
    const postalCheck = validatePostalCode(destinationPostal, destinationCountry);
    if (!postalCheck.valid) {
      errors.destinationPostal = postalCheck.message || 'Please enter a valid destination postal / ZIP code format.';
    }
    if (!itemDescription || itemDescription.trim().length < 3) {
      errors.itemDescription = 'Item description must be at least 3 characters (e.g. Cotton shirts, Books).';
    }
    if (declaredValue === '' || typeof declaredValue !== 'number' || declaredValue <= 0) {
      errors.declaredValue = 'Declared customs value must be greater than ₹0.';
    }
    if (!actualWeight || actualWeight < 0.1 || actualWeight > 100) {
      errors.actualWeight = 'Weight must be between 0.1 kg and 100 kg.';
    }
    if (!selectedCourier) {
      errors.selectedCourier = 'Please select a courier partner from the available carrier options.';
    } else if (totalPrice > 25000) {
      errors.selectedCourier = `Booking rate (₹${totalPrice.toLocaleString('en-IN')}) exceeds the maximum allowable self-service limit of ₹25,000. Please reduce parcel weight or contact our enterprise desk for bulk shipping.`;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please resolve all highlighted fields before proceeding.');
      return;
    }

    setError('');
    setFieldErrors({});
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

    const errors: Record<string, string> = {};

    // 1. Sender Name Validation
    if (!sender.full_name || sender.full_name.trim().length < 2) {
      errors.sender_full_name = 'Sender full name is mandatory (min 2 characters).';
    } else if (!/^[a-zA-Z\s.]{2,60}$/.test(sender.full_name.trim())) {
      errors.sender_full_name = 'Sender name can only contain letters, spaces, and periods.';
    }

    // 2. Sender Mobile (Indian 10-digit starting with 6-9)
    const phoneCheck = validateIndianPhone(sender.phone);
    if (!phoneCheck.valid) {
      errors.sender_phone = phoneCheck.message!;
    }

    // 3. Sender Email (Strict format check)
    const emailCheck = validateEmail(sender.email, false);
    if (!emailCheck.valid) {
      errors.sender_email = emailCheck.message!;
    }

    // 4. Sender Pincode (6-digit Indian PIN)
    if (!sender.pincode || !/^[1-9]\d{5}$/.test(sender.pincode.trim())) {
      errors.sender_pincode = 'Valid 6-digit Indian pickup PIN code is required.';
    }

    // 5. Sender Address Line 1
    if (!sender.address1 || sender.address1.trim().length < 5) {
      errors.sender_address1 = 'Pickup Address Line 1 is required (min 5 characters).';
    }

    // 6. Sender City Validation (blocks bogus words like "Cage")
    const cityCheck = validateIndianCity(sender.city);
    if (!cityCheck.valid) {
      errors.sender_city = cityCheck.message!;
    }

    // 7. Sender State Validation (blocks bogus words like "Lion")
    const stateCheck = validateIndianState(sender.state);
    if (!stateCheck.valid) {
      errors.sender_state = stateCheck.message!;
    }

    // 8. Pickup Date
    if (!sender.pickup_date) {
      errors.sender_pickup_date = 'Please select a doorstep pickup date.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please correct the highlighted errors in pickup details.');
      return;
    }

    // Auto-save pickup address if checked and not yet saved in this session
    if (saveSenderAddress && isLoggedIn && !senderSavedSuccess) {
      const labelToUse = senderAddressLabel === 'Custom' ? (customSenderLabel.trim() || 'Sender') : senderAddressLabel;
      addressesApi.create({
        label: labelToUse,
        full_name: sender.full_name,
        phone: sender.phone,
        address_line1: sender.address1 + (sender.address2 ? `, ${sender.address2}` : ''),
        city: sender.city,
        state: sender.state,
        pincode: sender.pincode,
        country: 'India',
        is_default: false,
        address_type: 'sender',
      } as any).then(created => {
        setSavedAddresses(prev => [created, ...prev.filter(a => a.id !== created.id)]);
      }).catch(() => {});
    }

    setError('');
    setFieldErrors({});
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStep3Next = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    // Receiver (Foreign Destination) Validations
    if (!receiver.full_name || receiver.full_name.trim().length < 2) {
      errors.receiver_full_name = 'Receiver / Consignee full name is required (min 2 characters).';
    } else if (!/^[a-zA-Z\s.-]{2,60}$/.test(receiver.full_name.trim())) {
      errors.receiver_full_name = 'Receiver name can only contain letters, spaces, hyphens, and periods.';
    }

    // Validate international receiver phone (country dial code + local number)
    const _dialCode = COUNTRY_DIAL_CODE[destinationCountry] || '';
    const _phoneClean = (receiver.phone || '').replace(/\s/g, '');
    const _localPart = _dialCode && _phoneClean.startsWith(_dialCode)
      ? _phoneClean.slice(_dialCode.length).replace(/[\s\-]/g, '')
      : _phoneClean.replace(/^\+/, '').replace(/[\s\-]/g, '');
    if (!_phoneClean || _localPart.length < 5) {
      errors.receiver_phone = _dialCode
        ? `Enter the recipient's local phone number after the ${_dialCode} code.`
        : 'Valid international receiver contact number is required (min 5 digits).';
    } else if (!/^\+?[\d\s\-]{7,20}$/.test(receiver.phone.trim())) {
      errors.receiver_phone = 'Please enter a valid phone number (digits and spaces only).';
    }

    if (receiver.email && receiver.email.trim()) {
      const emailCheck = validateEmail(receiver.email, false);
      if (!emailCheck.valid) {
        errors.receiver_email = emailCheck.message!;
      }
    }

    if (!receiver.address || receiver.address.trim().length < 5) {
      errors.receiver_address = 'Full international delivery street address is required (min 5 characters).';
    }

    if (!receiver.city || receiver.city.trim().length < 2) {
      errors.receiver_city = 'Destination City is required.';
    } else if (!/^[a-zA-Z\s.'-]{2,60}$/.test(receiver.city.trim())) {
      errors.receiver_city = 'City can only contain letters, spaces, hyphens, and apostrophes.';
    }

    if (!receiver.state || receiver.state.trim().length < 2) {
      errors.receiver_state = 'Destination State / Province is required.';
    } else if (!/^[a-zA-Z\s.'-]{2,60}$/.test(receiver.state.trim())) {
      errors.receiver_state = 'State / Province can only contain letters, spaces, hyphens, and apostrophes.';
    }

    const receiverPostalCheck = validatePostalCode(receiver.postal_code, destinationCountry);
    if (!receiverPostalCheck.valid) {
      errors.receiver_postal_code = receiverPostalCheck.message || 'Valid destination Postal / ZIP Code format is required.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please provide valid international recipient details.');
      return;
    }

    // Auto-save receiver address if checked and not yet saved in this session
    if (saveReceiverAddress && isLoggedIn && !receiverSavedSuccess) {
      const labelToUse = receiverAddressLabel === 'Custom' ? (customReceiverLabel.trim() || 'Receiver') : receiverAddressLabel;
      addressesApi.create({
        label: labelToUse,
        full_name: receiver.full_name,
        phone: receiver.phone,
        address_line1: receiver.address,
        city: receiver.city,
        state: receiver.state,
        pincode: receiver.postal_code,
        country: destinationCountry || 'International',
        is_default: false,
        address_type: 'receiver',
      } as any).then(created => {
        setSavedAddresses(prev => [created, ...prev.filter(a => a.id !== created.id)]);
      }).catch(() => {});
    }

    setError('');
    setFieldErrors({});
    setStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePayAndBook = async () => {
    setError('');

    // KYC is no longer required before booking — it can still be submitted
    // here (and reviewed/rejected by admin at any time), it just doesn't
    // block checkout anymore.

    // UPI ID check if UPI selected
    if (paymentMethod === 'UPI') {
      if (!upiId || !/^[\w.-]+@[\w.-]+$/.test(upiId.trim())) {
        setError('Please enter a valid UPI Virtual Payment Address (e.g. mobile@okhdfcbank).');
        return;
      }
    }

    setSubmitting(true);
    try {
      const finalAmount = promoDiscount?.valid ? promoDiscount.final_amount : totalPrice;
      if (finalAmount > 25000) {
        setError(`Single booking amount (₹${finalAmount.toLocaleString('en-IN')}) exceeds the maximum allowable limit of ₹25,000. Please contact support for high-value / enterprise freight.`);
        setSubmitting(false);
        return;
      }
      const data = await shipmentsApi.create({
        sender_name: sender.full_name,
        sender_phone: sender.phone,
        sender_email: sender.email || undefined,
        sender_address: `${sender.address1}${sender.address2 ? ', ' + sender.address2 : ''}`,
        sender_pincode: sender.pincode,
        sender_city: sender.city,
        sender_state: sender.state,
        sender_lat: sender.lat,
        sender_lng: sender.lng,
        receiver_name: receiver.full_name,
        receiver_phone: receiver.phone,
        receiver_email: receiver.email || undefined,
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

      // Debit wallet credits if applicable
      let walletPaid = false;
      if (useWallet && walletBalance > 0) {
        const debitAmt = Math.min(walletBalance, finalAmount);
        try {
          const wRes = await walletApi.payWithWallet(data.id, debitAmt);
          if (wRes && (wRes.payment_status === 'paid' || debitAmt >= finalAmount)) {
            walletPaid = true;
          }
        } catch (err) {
          console.warn("Wallet pay failed:", err);
        }
      }

      // Clear local storage draft upon successful booking initiation
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {}

      // If fully covered by Cash on Pickup or Wallet, proceed directly to confirmation
      if (paymentMethod === 'CASH' || walletPaid) {
        router.push(`/confirmation?booking=${data.booking_number}`);
      } else {
        // Forward to secure payment gateway for online / UPI payment
        router.push(`/pay/${data.id}`);
      }
    } catch (e: any) {
      setError(e.message || 'Booking creation failed. Please check form fields or compliance status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9F7] pb-16">
      <WhatsAppButton />
      <StepBar currentStep={step} onSelectStep={(s) => setStep(s)} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">

        {/* Draft Restored Notification Banner */}
        {draftRestored && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-6 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2.5 text-xs font-bold">
              <CheckCircle2 size={16} className="text-brand shrink-0" />
              <span>Draft booking automatically restored from your session.</span>
            </div>
            <button
              type="button"
              onClick={handleResetDraft}
              className="text-xs font-bold text-gray-600 hover:text-red-700 underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={13} /> Reset Form
            </button>
          </motion.div>
        )}

        {!isLoggedIn && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 bg-[var(--brand-light)] border-2 border-[var(--brand-tint-border)] text-[var(--brand-dark)] rounded-2xl p-5 flex items-start gap-3 shadow-sm">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[var(--brand-dark)]" strokeWidth={2.5} />
            <div>
              <p className="font-black text-sm">Action Required: Sign In to Book</p>
              <p className="text-xs font-semibold mt-0.5 text-[var(--brand-dark)]">
                You can configure package details, but you will need to <Link href="/login?redirect=/book" className="font-extrabold underline decoration-2 underline-offset-2 text-black">sign in</Link> or <Link href="/register?redirect=/book" className="font-extrabold underline decoration-2 underline-offset-2 text-black">create an account</Link> to complete pickup confirmation.
              </p>
            </div>
          </motion.div>
        )}

        {error && (
          <div className="mb-8 bg-red-50 border-2 border-red-200 text-red-800 rounded-2xl p-5 text-sm font-bold flex items-start gap-3 shadow-sm animate-shake">
            <AlertCircle size={20} className="text-red-600 shrink-0 mt-0.5" />
            <div>{error}</div>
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
                          <div className="flex items-center gap-2 px-3.5 py-3.5 bg-white border-2 border-gray-200 rounded-2xl text-sm font-bold text-gray-800">
                            <span className="text-base">🇮🇳</span> India (Doorstep Pickup)
                          </div>
                        </div>
                        <div>
                          <label className={LABEL}>Destination Country *</label>
                          <select 
                            value={destinationCountry} 
                            onChange={e => setDestinationCountry(e.target.value)}
                            className={fieldErrors.destinationCountry ? INPUT_ERROR : INPUT_VALID}
                            required
                          >
                            <optgroup label="Recommended">
                              {RECOMMENDED_COUNTRIES.filter(c => BOOKING_COUNTRIES.includes(c)).map(c => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </optgroup>
                            <optgroup label="All countries">
                              {BOOKING_COUNTRIES.filter(c => !RECOMMENDED_COUNTRIES.includes(c)).map(c => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </optgroup>
                          </select>
                          {fieldErrors.destinationCountry && <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.destinationCountry}</p>}
                        </div>
                        <div>
                          <label className={LABEL}>Destination ZIP / Postal *</label>
                          <input
                            type="text"
                            required
                            value={destinationPostal}
                            onChange={e => {
                              setDestinationPostal(e.target.value.toUpperCase());
                              setFieldErrors(fe => {
                                const c = { ...fe };
                                delete c.destinationPostal;
                                return c;
                              });
                            }}
                            placeholder="e.g. 90210, SW1A 1AA"
                            className={fieldErrors.destinationPostal ? INPUT_ERROR : INPUT_VALID}
                          />
                          {fieldErrors.destinationPostal && <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.destinationPostal}</p>}
                        </div>
                      </div>

                      {/* Postal Code & Remote Area Status Banner */}
                      {destinationPostal && (
                        <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between border ${
                          isRemote 
                            ? 'bg-[var(--brand-light)] border-[var(--brand-tint-border)] text-[var(--brand-dark)]' 
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        }`}>
                          <div className="flex items-center gap-2">
                            {isRemote ? <AlertTriangle size={16} className="text-[var(--brand-dark)]" /> : <CheckCircle2 size={16} className="text-emerald-600" />}
                            <span>{postalStatusMsg || (isRemote ? `Remote Area Detected (+₹${remoteSurcharge.toLocaleString('en-IN')} Surcharge)` : 'Standard Serviceable Destination')}</span>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase font-black ${
                            isRemote ? 'bg-[var(--brand-light)] text-[var(--brand-dark)]' : 'bg-emerald-200 text-emerald-900'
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
                                  ? 'border-brand bg-brand-light shadow-sm'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                              }`}
                            >
                              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 shrink-0 ${
                                category === cat.id ? 'border-brand bg-brand text-white' : 'border-gray-300'
                              }`}>
                                {category === cat.id && <Check size={12} strokeWidth={3} />}
                              </div>
                              <div>
                                <p className="text-xs font-black text-ink">{cat.label}</p>
                                <p className="text-[10px] text-ink-soft font-medium leading-tight mt-0.5">{cat.desc}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Weight and Dimensions */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-ink-soft uppercase tracking-wider mb-2 truncate">
                            Actual Weight *
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              max="100"
                              value={actualWeight}
                              onChange={e => {
                                setActualWeight(parseFloat(e.target.value) || 0.5);
                                setFieldErrors(fe => { const c = { ...fe }; delete c.actualWeight; return c; });
                              }}
                              className={fieldErrors.actualWeight ? INPUT_ERROR : INPUT_VALID}
                              required
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">KG</span>
                          </div>
                          {fieldErrors.actualWeight && <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.actualWeight}</p>}
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-ink-soft uppercase tracking-wider mb-2 truncate">
                            Length (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={lengthCm}
                            onChange={e => setLengthCm(parseInt(e.target.value) || 10)}
                            className={INPUT_VALID}
                          />
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-ink-soft uppercase tracking-wider mb-2 truncate">
                            Width (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={widthCm}
                            onChange={e => setWidthCm(parseInt(e.target.value) || 10)}
                            className={INPUT_VALID}
                          />
                        </div>

                        <div className="flex flex-col">
                          <label className="block text-xs font-bold text-ink-soft uppercase tracking-wider mb-2 truncate">
                            Height (CM)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={heightCm}
                            onChange={e => setHeightCm(parseInt(e.target.value) || 10)}
                            className={INPUT_VALID}
                          />
                        </div>
                      </div>

                      {/* Volumetric Weight Formula Breakdown */}
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 text-xs">
                        <div className="flex items-center gap-2 text-emerald-900 font-semibold">
                          <Scale size={16} className="text-emerald-700 shrink-0" />
                          <span>Actual: <b>{actualWeight} kg</b> · Volumetric ((L×W×H)/5000): <b>{volumetricWeight} kg</b></span>
                        </div>
                        <div className="bg-brand text-white font-black text-xs px-3.5 py-1.5 rounded-xl shadow-sm">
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
                            onChange={e => {
                              setItemDescription(e.target.value);
                              setFieldErrors(fe => { const c = { ...fe }; delete c.itemDescription; return c; });
                            }}
                            placeholder="e.g. Cotton shirts, electronic board samples, books"
                            className={fieldErrors.itemDescription ? INPUT_ERROR : INPUT_VALID}
                          />
                          {fieldErrors.itemDescription && <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.itemDescription}</p>}
                        </div>
                        <div>
                          <label className={LABEL}>Declared Customs Value (₹ INR) *</label>
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="e.g. 5000"
                            value={declaredValue !== '' ? declaredValue : ''}
                            onChange={e => {
                              const val = e.target.value;
                              setDeclaredValue(val === '' ? '' : parseInt(val) || 0);
                              setFieldErrors(fe => { const c = { ...fe }; delete c.declaredValue; return c; });
                            }}
                            className={fieldErrors.declaredValue ? INPUT_ERROR : INPUT_VALID}
                          />
                          {fieldErrors.declaredValue && <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.declaredValue}</p>}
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

                        {fieldErrors.selectedCourier && (
                          <p className="text-xs text-red-600 font-bold mb-3">{fieldErrors.selectedCourier}</p>
                        )}

                        {carrierOptions.length === 0 && !loadingRates ? (
                          <div className="p-6 text-center bg-gray-50 border border-dashed border-gray-200 rounded-2xl text-xs text-ink-soft font-medium">
                            {!destinationCountry
                              ? 'Select destination country to view rates.'
                              : !destinationPostal
                              ? 'Enter destination postal code to view available carrier quotes.'
                              : 'No carrier quotes currently available for this destination. Please adjust parcel weight or contact support.'}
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
                                    setFieldErrors(fe => { const c = { ...fe }; delete c.selectedCourier; return c; });
                                  }}
                                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all relative ${
                                    isSelected 
                                      ? 'border-brand bg-brand-light shadow-md ring-2 ring-emerald-500/20' 
                                      : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                                  }`}
                                >
                                  {isSelected && (
                                    <div className="absolute top-3.5 right-3.5 bg-brand text-white p-1 rounded-full">
                                      <Check size={14} strokeWidth={3} />
                                    </div>
                                  )}
                                  
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="font-black text-base text-ink">{courierName}</span>
                                  </div>
                                  <p className="text-xs text-gray-600 font-medium mb-3">{serviceName}</p>
                                  
                                  <div className="flex items-baseline justify-between pt-2 border-t border-gray-100">
                                    <div>
                                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Estimated Delivery</span>
                                      <span className="text-xs font-extrabold text-emerald-800">{opt.estimated_days || 'Standard'}</span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Total Rate</span>
                                      <span className="text-lg font-black text-brand">₹{(opt.total || 0).toLocaleString('en-IN')}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {totalPrice > 25000 && (
                        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2.5 shadow-xs">
                          <AlertCircle size={18} className="text-amber-600 shrink-0" />
                          <span>
                            Selected shipping price (<strong>₹{totalPrice.toLocaleString('en-IN')}</strong>) exceeds our maximum self-service booking cap of <strong>₹25,000</strong>. Please reduce parcel weight or contact our enterprise team for custom air freight.
                          </span>
                        </div>
                      )}

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <Link href="/pricing" className="flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-ink transition-colors">
                      <ArrowLeft size={16} strokeWidth={2.5} /> View Full Rate Cards
                    </Link>
                    <button type="submit" className="btn-primary shadow-lg hover:shadow-xl cursor-pointer">
                      Next: Sender Details <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 2: SENDER DETAILS (ORIGIN INDIA) ─────────────────────── */}
              {step === 2 && (
                <form key="step2" onSubmit={handleStep2Next}>
                  <SectionCard title="2. Sender & Pickup Details (India Origin)" subtitle="Where should our pickup executive collect the parcel? PIN code auto-resolves your city and state." icon={User}>
                    <div className="space-y-6">

                      {/* Saved Addresses quick-selector (Sender Only) */}
                      {savedSenderAddresses.length > 0 && (
                        <div className="bg-brand-light/60 border border-brand/20 rounded-2xl p-4 transition-all">
                          <div className="flex items-center justify-between mb-2.5">
                            <label className="block text-[11px] font-bold text-brand uppercase tracking-wider flex items-center gap-1.5">
                              <Bookmark size={13} /> Quick-Fill from Saved Sender Addresses
                            </label>
                            {activeSenderFillId && (
                              <span className="text-[10px] font-bold text-brand bg-white px-2.5 py-0.5 rounded-full border border-brand/20 shadow-xs">
                                Autofill Active
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {savedSenderAddresses.map(addr => {
                              const isSelected = activeSenderFillId === addr.id;
                              const labelLower = (addr.label || '').toLowerCase();
                              return (
                                <button
                                  key={addr.id}
                                  type="button"
                                  onClick={() => handleQuickFillSender(addr)}
                                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all shadow-xs cursor-pointer ${
                                    isSelected
                                      ? 'bg-brand text-white border-brand shadow-sm scale-[1.02]'
                                      : 'bg-white text-ink hover:bg-white/90 hover:border-brand/40 border-gray-200'
                                  }`}
                                >
                                  {labelLower.includes('home') ? (
                                    <Home size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('office') ? (
                                    <Briefcase size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('warehouse') || labelLower.includes('hub') ? (
                                    <Building size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : (
                                    <MapPin size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  )}
                                  <span>{addr.label || 'Saved Sender'}</span>
                                  <span className={`text-[11px] font-normal ${isSelected ? 'text-white/80' : 'text-ink-soft'}`}>
                                    ({addr.full_name.split(' ')[0]}, {addr.city || addr.pincode})
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Sender Full Name & Indian Mobile */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Sender Full Name *</label>
                          <input 
                            required 
                            value={sender.full_name} 
                            onChange={e => setS('full_name', e.target.value)} 
                            className={fieldErrors.sender_full_name ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="Your name or Company name" 
                          />
                          {fieldErrors.sender_full_name && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_full_name}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className={LABEL}>Mobile Number (10-Digit Indian Mobile) *</label>
                          <div className="flex shadow-sm rounded-2xl overflow-hidden">
                            <span className="border-2 border-r-0 border-hairline bg-brand-light px-4 py-3.5 text-sm rounded-l-2xl text-brand font-black">+91</span>
                            <input 
                              required 
                              maxLength={10} 
                              value={sender.phone} 
                              onChange={e => setS('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} 
                              className={`flex-1 border-2 rounded-r-2xl px-4 py-3.5 text-sm font-bold bg-[#F9FBF9] focus:bg-white focus:outline-none ${
                                fieldErrors.sender_phone ? 'border-red-400 bg-red-50/20 text-red-950 focus:border-red-500' : 'border-hairline focus:ring-4 focus:ring-brand-light focus:border-brand'
                              }`} 
                              placeholder="10-digit mobile (e.g. 9840123456)" 
                            />
                          </div>
                          {fieldErrors.sender_phone && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_phone}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Sender Email & Auto-resolving Indian PIN Code */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>Email Address (for tracking & pickup receipts)</label>
                          <input 
                            type="email" 
                            value={sender.email} 
                            onChange={e => setS('email', e.target.value)} 
                            className={fieldErrors.sender_email ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="sender@example.com" 
                          />
                          {fieldErrors.sender_email && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_email}
                            </p>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider">
                              Pickup PIN Code (6 digits) *
                            </label>
                            {pincodeLoading && (
                              <span className="text-[11px] font-bold text-brand flex items-center gap-1 animate-pulse">
                                <Loader2 size={12} className="animate-spin" /> Resolving city/state…
                              </span>
                            )}
                          </div>
                          <input 
                            required 
                            maxLength={6} 
                            value={sender.pincode} 
                            onChange={e => handleSenderPincodeChange(e.target.value)} 
                            className={`font-mono ${fieldErrors.sender_pincode ? INPUT_ERROR : INPUT_VALID}`} 
                            placeholder="e.g. 600294" 
                          />
                          {fieldErrors.sender_pincode && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_pincode}
                            </p>
                          )}
                          {pincodeResolvedMsg && !pincodeLoading && (
                            <p className="text-xs text-brand font-bold mt-1.5 flex items-center gap-1 bg-brand-light px-2.5 py-1 rounded-lg border border-brand/20 w-fit">
                              <CheckCircle2 size={13} /> {pincodeResolvedMsg}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Pickup Address Line 1 */}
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
                            className="text-[11px] text-brand font-bold flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <Navigation size={12} /> Pin Location (GPS)
                          </button>
                        </div>
                        <input 
                          required 
                          value={sender.address1} 
                          onChange={e => setS('address1', e.target.value)} 
                          className={fieldErrors.sender_address1 ? INPUT_ERROR : INPUT_VALID} 
                          placeholder="Door / Building No, Street Name, Floor" 
                        />
                        {fieldErrors.sender_address1 && (
                          <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                            <AlertCircle size={13} /> {fieldErrors.sender_address1}
                          </p>
                        )}
                      </div>

                      {/* Address Line 2 */}
                      <div>
                        <label className={LABEL}>Address Line 2 (optional)</label>
                        <input 
                          value={sender.address2} 
                          onChange={e => setS('address2', e.target.value)} 
                          className={INPUT_VALID} 
                          placeholder="Area, Landmark, Nearby Location" 
                        />
                      </div>

                      {/* City & State (Auto-Populated & Strictly Validated) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>City / District (Auto-Fetched) *</label>
                          <input 
                            required 
                            value={sender.city} 
                            onChange={e => setS('city', e.target.value)} 
                            className={fieldErrors.sender_city ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="e.g. Chennai" 
                          />
                          {fieldErrors.sender_city && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_city}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className={LABEL}>State / Union Territory *</label>
                          <select 
                            value={sender.state} 
                            onChange={e => setS('state', e.target.value)} 
                            className={fieldErrors.sender_state ? INPUT_ERROR : INPUT_VALID}
                            required
                          >
                            <option value="">Select State / Union Territory</option>
                            {INDIAN_STATES.map(s => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                          {fieldErrors.sender_state && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.sender_state}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Save Pickup Address to Saved Addresses */}
                      <div className="bg-[#F6FAF6] border border-brand/20 rounded-2xl p-4 transition-all">
                        <div className="flex items-center justify-between gap-3">
                          <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={saveSenderAddress}
                              onChange={e => setSaveSenderAddress(e.target.checked)}
                              className="w-4 h-4 text-brand rounded accent-brand cursor-pointer"
                            />
                            <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                              <Bookmark size={14} className="text-brand" /> Save this pickup address to my Saved Addresses
                            </span>
                          </label>
                          {saveSenderAddress && (
                            <button
                              type="button"
                              onClick={handleSaveSenderAddressNow}
                              disabled={savingSenderAddress || !!senderSavedSuccess}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-brand text-white hover:bg-brand-dark transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-70 cursor-pointer"
                            >
                              {savingSenderAddress ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : senderSavedSuccess ? (
                                <Check size={12} strokeWidth={3} />
                              ) : (
                                <Save size={12} />
                              )}
                              {senderSavedSuccess ? 'Saved!' : 'Save Now'}
                            </button>
                          )}
                        </div>

                        {senderSavedSuccess && (
                          <p className="text-xs text-brand font-bold mt-2.5 flex items-center gap-1.5 bg-brand-light/70 px-3 py-2 rounded-xl border border-brand/30">
                            <CheckCircle2 size={14} /> {senderSavedSuccess} It is now saved in your Dashboard and ready for 1-click autofill.
                          </p>
                        )}

                        {saveSenderAddress && !senderSavedSuccess && (
                          <div className="mt-3 pt-3 border-t border-brand/15 space-y-2.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wider">Save As Tag:</span>
                              {['Home', 'Office', 'Warehouse', 'Sender', 'Custom'].map(tag => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => setSenderAddressLabel(tag)}
                                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                    senderAddressLabel === tag
                                      ? 'bg-brand text-white border-brand shadow-xs'
                                      : 'bg-white text-ink border-gray-200 hover:border-brand/40'
                                  }`}
                                >
                                  {tag}
                                </button>
                              ))}
                            </div>
                            {senderAddressLabel === 'Custom' && (
                              <input
                                type="text"
                                placeholder="Custom label (e.g. Bangalore Hub)"
                                value={customSenderLabel}
                                onChange={e => setCustomSenderLabel(e.target.value)}
                                className="w-full max-w-xs border-2 border-brand/20 bg-white rounded-xl px-3 py-1.5 text-xs font-bold text-ink focus:outline-none focus:border-brand"
                              />
                            )}
                            <p className="text-[11px] text-ink-soft">
                              This address will automatically be stored in your dashboard address book.
                            </p>
                          </div>
                        )}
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
                            className={fieldErrors.sender_pickup_date ? INPUT_ERROR : INPUT_VALID}
                          />
                          {fieldErrors.sender_pickup_date && (
                            <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.sender_pickup_date}</p>
                          )}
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
                                    ? 'border-brand bg-brand text-white shadow-md'
                                    : 'border-hairline text-ink-soft hover:border-brand bg-[#F9FBF9]'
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
                    <button type="button" onClick={() => setStep(1)} className="flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-ink transition-colors cursor-pointer">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Package
                    </button>
                    <button type="submit" className="btn-primary shadow-lg hover:shadow-xl cursor-pointer">
                      Next: Receiver Details <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 3: RECEIVER DETAILS (INTERNATIONAL DESTINATION) ──────── */}
              {step === 3 && (
                <form key="step3" onSubmit={handleStep3Next}>
                  <SectionCard title="3. Receiver & Delivery Destination" subtitle="Provide international consignee details for overseas customs clearance and doorstep delivery." icon={MapPin}>
                    <div className="space-y-6">

                      {/* Saved Addresses quick-selector for Receiver */}
                      {savedReceiverAddresses.length > 0 && (
                        <div className="bg-brand-light/60 border border-brand/20 rounded-2xl p-4 transition-all">
                          <div className="flex items-center justify-between mb-2.5">
                            <label className="block text-[11px] font-bold text-brand uppercase tracking-wider flex items-center gap-1.5">
                              <Bookmark size={13} /> Quick-Fill from Saved Receiver Addresses
                            </label>
                            {activeReceiverFillId && (
                              <span className="text-[10px] font-bold text-brand bg-white px-2.5 py-0.5 rounded-full border border-brand/20 shadow-xs">
                                Autofill Active
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {savedReceiverAddresses.map(addr => {
                              const isSelected = activeReceiverFillId === addr.id;
                              const labelLower = (addr.label || '').toLowerCase();
                              return (
                                <button
                                  key={addr.id}
                                  type="button"
                                  onClick={() => handleQuickFillReceiver(addr)}
                                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all shadow-xs cursor-pointer ${
                                    isSelected
                                      ? 'bg-brand text-white border-brand shadow-sm scale-[1.02]'
                                      : 'bg-white text-ink hover:bg-white/90 hover:border-brand/40 border-gray-200'
                                  }`}
                                >
                                  {labelLower.includes('home') ? (
                                    <Home size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('office') ? (
                                    <Briefcase size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('warehouse') || labelLower.includes('hub') ? (
                                    <Building size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : (
                                    <Globe size={13} className={isSelected ? 'text-white' : 'text-brand'} />
                                  )}
                                  <span>{addr.label || 'Saved Recipient'}</span>
                                  <span className={`text-[11px] font-normal ${isSelected ? 'text-white/80' : 'text-ink-soft'}`}>
                                    ({addr.full_name.split(' ')[0]}, {addr.country || addr.city})
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 text-xs font-bold">
                        <div className="flex items-center gap-2">
                          <Globe size={16} className="text-emerald-700" />
                          <span>Destination Country: <b>{destinationCountry}</b></span>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => setStep(1)} 
                          className="text-brand underline hover:text-black cursor-pointer"
                        >
                          Change Country
                        </button>
                      </div>

                      <div>
                        <label className={LABEL}>Receiver / Consignee Full Name *</label>
                        <input 
                          required 
                          value={receiver.full_name} 
                          onChange={e => setR('full_name', e.target.value)} 
                          className={fieldErrors.receiver_full_name ? INPUT_ERROR : INPUT_VALID} 
                          placeholder="Recipient's legal full name (as on identity doc)" 
                        />
                        {fieldErrors.receiver_full_name && (
                          <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                            <AlertCircle size={13} /> {fieldErrors.receiver_full_name}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className={LABEL}>
                            Recipient Phone Number *
                            {COUNTRY_DIAL_CODE[destinationCountry] && (
                              <span className="ml-2 text-brand font-black normal-case">
                                ({COUNTRY_DIAL_CODE[destinationCountry]})
                              </span>
                            )}
                          </label>
                          <div className="flex shadow-sm rounded-2xl overflow-hidden">
                            <span className="border-2 border-r-0 border-hairline bg-brand-light px-4 py-3.5 text-sm rounded-l-2xl text-brand font-black whitespace-nowrap">
                              {COUNTRY_DIAL_CODE[destinationCountry] || '+??'}
                            </span>
                            <input
                              required
                              value={(() => {
                                const dialCode = COUNTRY_DIAL_CODE[destinationCountry] || '';
                                const stored = receiver.phone || '';
                                if (dialCode && stored.startsWith(dialCode)) {
                                  return stored.slice(dialCode.length).trimStart();
                                }
                                return stored;
                              })()}
                              onChange={e => {
                                const dialCode = COUNTRY_DIAL_CODE[destinationCountry] || '';
                                const digits = e.target.value.replace(/[^0-9\s\-]/g, '');
                                setR('phone', dialCode + digits);
                              }}
                              className={`flex-1 border-2 rounded-r-2xl px-4 py-3.5 text-sm font-bold bg-[#F9FBF9] focus:bg-white focus:outline-none ${
                                fieldErrors.receiver_phone ? 'border-red-400 bg-red-50/20 text-red-950 focus:border-red-500' : 'border-hairline focus:ring-4 focus:ring-brand-light focus:border-brand'
                              }`}
                              placeholder={destinationCountry === 'United States' || destinationCountry === 'Canada' ? '415 555 0199' : destinationCountry === 'United Kingdom' ? '7911 123456' : 'Local number'}
                            />
                          </div>
                          {fieldErrors.receiver_phone && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.receiver_phone}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className={LABEL}>Receiver Email (for customs clearance notifications)</label>
                          <input 
                            type="email" 
                            value={receiver.email} 
                            onChange={e => setR('email', e.target.value)} 
                            className={fieldErrors.receiver_email ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="recipient@example.com" 
                          />
                          {fieldErrors.receiver_email && (
                            <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={13} /> {fieldErrors.receiver_email}
                            </p>
                          )}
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
                            className="text-[11px] text-brand font-bold flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <MapPin size={12} /> Pin Consignee Coordinates
                          </button>
                        </div>
                        <textarea
                          required 
                          value={receiver.address}
                          onChange={e => setR('address', e.target.value)}
                          rows={3}
                          className={`w-full border-2 rounded-2xl px-5 py-3.5 text-sm font-bold text-ink focus:bg-white focus:outline-none transition-all resize-none shadow-sm ${
                            fieldErrors.receiver_address ? 'border-red-400 bg-red-50/20 focus:border-red-500' : 'border-hairline bg-[#F9FBF9] focus:ring-4 focus:ring-brand-light focus:border-brand placeholder-gray-400'
                          }`}
                          placeholder="Apartment, Suite, Unit, Building, Street address"
                        />
                        {fieldErrors.receiver_address && (
                          <p className="text-xs text-red-600 font-bold mt-1.5 flex items-center gap-1">
                            <AlertCircle size={13} /> {fieldErrors.receiver_address}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label className={LABEL}>City *</label>
                          <input 
                            required 
                            value={receiver.city} 
                            onChange={e => setR('city', e.target.value)} 
                            className={fieldErrors.receiver_city ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="Destination City" 
                          />
                          {fieldErrors.receiver_city && (
                            <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.receiver_city}</p>
                          )}
                        </div>
                        <div>
                          <label className={LABEL}>State / Province *</label>
                          <input 
                            required 
                            value={receiver.state} 
                            onChange={e => setR('state', e.target.value)} 
                            className={fieldErrors.receiver_state ? INPUT_ERROR : INPUT_VALID} 
                            placeholder="State / Province" 
                          />
                          {fieldErrors.receiver_state && (
                            <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.receiver_state}</p>
                          )}
                        </div>
                        <div>
                          <label className={LABEL}>Postal / ZIP Code *</label>
                          <div className="relative">
                            <input
                              required
                              value={receiver.postal_code}
                              onChange={e => handleReceiverPostalChange(e.target.value)}
                              className={fieldErrors.receiver_postal_code ? INPUT_ERROR : INPUT_VALID}
                              placeholder="ZIP / Post Code"
                            />
                            {receiverPostalLoading && (
                              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                                <Loader2 size={14} className="animate-spin text-brand" />
                              </span>
                            )}
                          </div>
                          {fieldErrors.receiver_postal_code && (
                            <p className="text-xs text-red-600 font-bold mt-1.5">{fieldErrors.receiver_postal_code}</p>
                          )}
                          {receiverPostalMsg && !fieldErrors.receiver_postal_code && (
                            <p className="text-xs text-brand font-bold mt-1.5 flex items-center gap-1">
                              <CheckCircle2 size={13} /> {receiverPostalMsg}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Save Recipient Address to Saved Addresses */}
                      <div className="bg-[#F6FAF6] border border-brand/20 rounded-2xl p-4 transition-all">
                        <div className="flex items-center justify-between gap-3">
                          <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={saveReceiverAddress}
                              onChange={e => setSaveReceiverAddress(e.target.checked)}
                              className="w-4 h-4 text-brand rounded accent-brand cursor-pointer"
                            />
                            <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                              <Bookmark size={14} className="text-brand" /> Save this recipient to my Saved Addresses
                            </span>
                          </label>
                          {saveReceiverAddress && (
                            <button
                              type="button"
                              onClick={handleSaveReceiverAddressNow}
                              disabled={savingReceiverAddress || !!receiverSavedSuccess}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-brand text-white hover:bg-brand-dark transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-70 cursor-pointer"
                            >
                              {savingReceiverAddress ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : receiverSavedSuccess ? (
                                <Check size={12} strokeWidth={3} />
                              ) : (
                                <Save size={12} />
                              )}
                              {receiverSavedSuccess ? 'Saved!' : 'Save Now'}
                            </button>
                          )}
                        </div>

                        {receiverSavedSuccess && (
                          <p className="text-xs text-brand font-bold mt-2.5 flex items-center gap-1.5 bg-brand-light/70 px-3 py-2 rounded-xl border border-brand/30">
                            <CheckCircle2 size={14} /> {receiverSavedSuccess} It is now saved in your Dashboard and ready for 1-click autofill.
                          </p>
                        )}

                        {saveReceiverAddress && !receiverSavedSuccess && (
                          <div className="mt-3 pt-3 border-t border-brand/15 space-y-2.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wider">Save As Tag:</span>
                              {['Receiver', 'Client', 'Branch', 'Home', 'Office', 'Custom'].map(tag => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => setReceiverAddressLabel(tag)}
                                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                    receiverAddressLabel === tag
                                      ? 'bg-brand text-white border-brand shadow-xs'
                                      : 'bg-white text-ink border-gray-200 hover:border-brand/40'
                                  }`}
                                >
                                  {tag}
                                </button>
                              ))}
                            </div>
                            {receiverAddressLabel === 'Custom' && (
                              <input
                                type="text"
                                placeholder="Custom label (e.g. London Office)"
                                value={customReceiverLabel}
                                onChange={e => setCustomReceiverLabel(e.target.value)}
                                className="w-full max-w-xs border-2 border-brand/20 bg-white rounded-xl px-3 py-1.5 text-xs font-bold text-ink focus:outline-none focus:border-brand"
                              />
                            )}
                            <p className="text-[11px] text-ink-soft">
                              This recipient will automatically be stored in your dashboard address book.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* KYC & Commercial Invoice Notice */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-gray-700">
                        <FileText size={18} className="text-brand shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-ink">Customs Clearance Manifest</span>
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                              DGFT COMPLIANT
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-soft mt-0.5">
                            Commercial invoice and customs airway declarations are automatically generated upon booking confirmation.
                          </p>
                        </div>
                      </div>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button type="button" onClick={() => setStep(2)} className="flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-ink transition-colors cursor-pointer">
                      <ArrowLeft size={16} strokeWidth={2.5} /> Back to Sender
                    </button>
                    <button type="submit" className="btn-primary shadow-lg hover:shadow-xl cursor-pointer">
                      Proceed to Review & KYC <ChevronRight size={18} strokeWidth={3} />
                    </button>
                  </div>
                </form>
              )}

              {/* ── STEP 4: REVIEW, KYC GATE & PAYMENT ────────────────────────── */}
              {step === 4 && (
                <div key="step4">
                  <SectionCard title="4. Order Review, KYC Compliance & Payment" subtitle="Verify customs KYC compliance, review shipping summary, and finalize booking." icon={CreditCard}>
                    <div className="space-y-6">

                      {/* Route Review Pill */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-2xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-gray-100 pb-3">
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">Shipment Lane</span>
                            <span className="text-sm font-extrabold text-ink break-words">
                              {sender.city}, India ➔ {receiver.city}, {destinationCountry} ({receiver.postal_code || destinationPostal})
                            </span>
                          </div>
                          <div className="shrink-0 text-right">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">Carrier Tier</span>
                            <span className="text-sm font-extrabold text-emerald-700">{selectedCourier}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                          <div>
                            <span className="text-gray-400 font-medium block">Category</span>
                            <span className="font-bold text-gray-800">{category}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 font-medium block">Billed Weight</span>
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

                      {/* ── KYC STATUS — informational, not a booking gate. KYC is
                          no longer required to book; it can be submitted here (or
                          later) and is still reviewed/approved/rejected by admin
                          at any time. ─────────────────────────────────────────── */}
                      <div className={`p-6 rounded-3xl border-2 transition-all ${
                        isKycVerified 
                          ? 'bg-emerald-50/60 border-emerald-300' 
                          : 'bg-[var(--brand-light)]/60 border-[var(--brand-tint-border)] ring-2 ring-[var(--brand-tint-border)]/20'
                      }`}>
                        <div className="flex items-start justify-between gap-4 mb-4">
                          <div className="flex items-start gap-3">
                            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                              isKycVerified ? 'bg-brand text-white' : 'bg-[var(--brand-primary)] text-white'
                            }`}>
                              {isKycVerified ? <ShieldCheck size={22} /> : <AlertTriangle size={22} />}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-base font-black text-ink">
                                  {isKycVerified ? 'Customs KYC Compliance: Verified' : 'Customs KYC Verification (Optional)'}
                                </h3>
                                <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                                  isKycVerified ? 'bg-brand text-white' : 'bg-gray-500 text-white'
                                }`}>
                                  {isKycVerified ? 'APPROVED' : 'RECOMMENDED'}
                                </span>
                              </div>
                              <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                                {isKycVerified
                                  ? 'Your government identity KYC documentation is approved for international courier customs clearance.'
                                  : 'You can book now without completing KYC. It\'s recommended for smoother customs clearance, and can be submitted, approved, or rejected at any time.'
                                }
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={fetchKyc}
                            disabled={loadingKyc}
                            className="text-xs font-bold text-gray-600 hover:text-brand flex h-10 w-10 items-center justify-center shrink-0 rounded-lg border border-gray-200 bg-white"
                            title="Refresh KYC Status"
                            aria-label="Refresh KYC status"
                          >
                            <RefreshCw size={13} className={loadingKyc ? 'animate-spin' : ''} />
                          </button>
                        </div>

                        {/* If any doc rejected: Show clear reason banner */}
                        {kycStatus?.documents?.some(d => d.status === 'rejected') && (
                          <div className="mb-4 bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800 space-y-2">
                            <div className="flex items-center gap-1.5 font-bold text-red-900">
                              <AlertTriangle size={15} className="text-red-600" />
                              <span>Action Required: Submitted KYC was rejected</span>
                            </div>
                            {kycStatus.documents.filter(d => d.status === 'rejected').map(d => (
                              <div key={d.id} className="bg-white/80 border border-red-200/80 rounded-xl p-2.5">
                                <span className="font-bold uppercase text-red-900">{d.doc_type.replace(/_/g, ' ')}: </span>
                                <span className="font-medium text-red-800">
                                  <strong>Reason:</strong> {d.rejection_reason || 'Verification rejected. Please re-upload a clear copy.'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* If NOT Verified: Show Quick Inline Document Uploader */}
                        {!isKycVerified && (
                          <div className="mt-4 pt-4 border-t border-[var(--brand-tint-border)]/80">
                            <form onSubmit={handleInlineKycUpload} className="space-y-4 bg-white p-5 rounded-2xl border border-[var(--brand-tint-border)] shadow-sm">
                              <p className="text-xs font-black text-ink uppercase tracking-wide">
                                Upload KYC Document (Instant Compliance Submission)
                              </p>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
                                    Document Type *
                                  </label>
                                  <select
                                    value={kycDocType}
                                    onChange={e => setKycDocType(e.target.value)}
                                    className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-xs font-bold bg-[#F9FBF9] focus:border-brand focus:outline-none"
                                  >
                                    {(KYC_DOC_TYPES.filter(d => {
                                      const existing = kycStatus?.documents?.find(doc => doc.doc_type === d.id);
                                      return !existing || existing.status === 'rejected';
                                    }).length > 0
                                      ? KYC_DOC_TYPES.filter(d => {
                                          const existing = kycStatus?.documents?.find(doc => doc.doc_type === d.id);
                                          return !existing || existing.status === 'rejected';
                                        })
                                      : KYC_DOC_TYPES
                                    ).map(d => {
                                      const isReupload = kycStatus?.documents?.find(doc => doc.doc_type === d.id)?.status === 'rejected';
                                      return (
                                        <option key={d.id} value={d.id}>
                                          {d.label} {isReupload ? '(Re-upload Rejected Doc)' : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
                                    Select File (PDF, JPG, PNG max 10MB) *
                                  </label>
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    onChange={e => setKycFile(e.target.files?.[0] || null)}
                                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-xs font-bold file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-brand-light file:text-brand"
                                    required
                                  />
                                </div>
                              </div>

                              {kycMessage && (
                                <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                                  kycMessage.type === 'success' ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-red-50 text-red-900 border border-red-200'
                                }`}>
                                  {kycMessage.type === 'success' ? <Check size={14} className="text-emerald-600" /> : <AlertCircle size={14} className="text-red-600" />}
                                  <span>{kycMessage.text}</span>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-1">
                                <span className="min-w-0 text-[11px] text-gray-500 font-medium">
                                  Need help? <Link href="/dashboard" target="_blank" className="font-bold underline text-brand">Visit KYC Dashboard</Link>
                                </span>
                                <button
                                  type="submit"
                                  disabled={kycUploading || !kycFile}
                                  className="btn-primary py-2 px-5 text-xs disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                                >
                                  {kycUploading ? (
                                    <>
                                      <Loader2 size={13} className="animate-spin" /> Uploading…
                                    </>
                                  ) : (
                                    <>
                                      <Upload size={13} /> Submit KYC Document
                                    </>
                                  )}
                                </button>
                              </div>
                            </form>
                          </div>
                        )}
                      </div>

                      {/* Customer Wallet Deduction Toggle */}
                      {walletBalance > 0 && (
                        <div className={`p-4 sm:p-5 rounded-2xl border-2 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                          useWallet 
                            ? 'bg-emerald-50/80 border-brand shadow-sm' 
                            : 'bg-white border-emerald-200/90 hover:border-emerald-300'
                        }`}>
                          <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-2xl bg-brand text-white flex items-center justify-center shadow-sm shrink-0">
                              <Wallet size={22} strokeWidth={2.2} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-black text-ink">UniEx Customer Wallet</p>
                                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-md">
                                  ₹{walletBalance.toLocaleString('en-IN')} Available
                                </span>
                              </div>
                              <p className="text-xs text-gray-600 font-semibold mt-0.5">
                                {useWallet 
                                  ? `Wallet credits applied (₹${Math.min(walletBalance, totalPrice).toLocaleString('en-IN')} deducted from total)`
                                  : `Use your pre-funded wallet credits to instantly pay for this shipment`
                                }
                              </p>
                            </div>
                          </div>

                          <label className={`flex items-center gap-2.5 cursor-pointer select-none px-4 py-2.5 rounded-xl text-xs font-black transition-all shrink-0 ${
                            useWallet 
                              ? 'bg-brand text-white shadow-md' 
                              : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200'
                          }`}>
                            <input
                              type="checkbox"
                              checked={useWallet}
                              onChange={e => setUseWallet(e.target.checked)}
                              className="w-4 h-4 rounded text-brand accent-brand focus:ring-brand cursor-pointer"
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
                                  ? 'border-brand bg-brand-light shadow-sm'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                              }`}
                            >
                              <div className="flex items-center gap-2 mb-1">
                                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                                  paymentMethod === m.id ? 'border-brand bg-brand' : 'border-gray-300'
                                }`}>
                                  {paymentMethod === m.id && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                                </div>
                                <span className="text-xs font-black text-ink">{m.label}</span>
                              </div>
                              <p className="text-[10px] text-ink-soft font-medium leading-tight">{m.desc}</p>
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
                            className={INPUT_VALID}
                          />
                        </div>
                      )}

                      {/* Final Confirm Button */}
                      <div>
                        {((promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) > 25000) && (
                          <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900 text-xs font-semibold flex items-center gap-2.5 mb-4 shadow-xs">
                            <AlertCircle size={18} className="text-red-600 shrink-0" />
                            <span>
                              Total order amount (<strong>₹{((promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)).toLocaleString('en-IN')}</strong>) exceeds our maximum self-service booking limit of <strong>₹25,000</strong>. Bookings exceeding ₹25,000 must be handled via our enterprise cargo desk.
                            </span>
                          </div>
                        )}
                        <button
                          onClick={handlePayAndBook}
                          disabled={submitting || ((promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) > 25000)}
                          className="w-full py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition-all shadow-xl btn-primary hover:shadow-2xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
                                Confirm Booking & Pay ₹{Math.max(0, (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) - (useWallet ? Math.min(walletBalance, totalPrice) : 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </>
                          )}
                        </button>
                      </div>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center">
                    <button type="button" onClick={() => setStep(3)} className="flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-ink transition-colors cursor-pointer">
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
              onRemovePromo={handleRemovePromo}
              promoError={promoError}
              validatingPromo={validatingPromo}
              useWallet={useWallet}
              walletBalance={walletBalance}
              isRemote={isRemote}
              remoteSurcharge={remoteSurcharge}
              initialCode={urlPromo}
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
        <Loader2 size={32} className="animate-spin text-brand" />
      </div>
    }>
      <BookContent />
    </Suspense>
  );
}
