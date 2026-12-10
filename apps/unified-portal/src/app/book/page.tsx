'use client';

import React, { useState, Suspense, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Loader2, Check, ChevronRight, User, MapPin, CreditCard, ArrowLeft,
  Package, Clock, AlertTriangle, ShieldCheck, Tag, Sparkles, Globe,
  Layers, Scale, Box, HelpCircle, CheckCircle2, DollarSign, Wallet,
  FileText, Upload, Navigation, RotateCcw, FileCheck, AlertCircle, Info, RefreshCw,
  Bookmark, Building, Home, Briefcase, X, Lock, PlusCircle, GraduationCap, Zap,
  ChevronDown, ChevronUp, ClipboardList, Banknote, Ban, MessageSquare, ArrowRight,
  Trash2, Plus
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useOptionalBookingSession } from '@/contexts/BookingSessionContext';
import WhatsAppButton from '@/components/WhatsAppButton';

function IndiaFlagIcon({ className = "w-4 h-2.5 shrink-0 rounded-xs overflow-hidden shadow-2xs inline-block" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 16" className={className} aria-label="India Flag">
      <rect width="24" height="5.33" fill="#FF9933" />
      <rect y="5.33" width="24" height="5.33" fill="#FFFFFF" />
      <rect y="10.67" width="24" height="5.33" fill="#138808" />
      <circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" strokeWidth="0.6" />
      <circle cx="12" cy="8" r="0.6" fill="#000080" />
    </svg>
  );
}
import SavedAddressModal, { SavedAddressInitial } from '@/components/SavedAddressModal';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getApiBaseUrl, addressesApi, SavedAddress, AddressOut,
  couponsApi, CouponValidateResponse, shipmentsApi, pricingApi,
  CourierOption, walletApi, kycApi, KYCDoc, usersApi
} from '@/lib/api';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  lookupIndianPincode, lookupGlobalPostalCode, INDIAN_STATES, validateIndianCity,
  validateIndianState, validateIndianPhone, validateEmail, validatePostalCode, INVALID_CITY_WORDS
} from '@/lib/pincode';
import { RECOMMENDED_COUNTRIES, COUNTRY_NAMES } from '@/lib/countries';
import { isDomesticDestination } from '@/lib/validation';
import { getPostalInputStatus, mergeLookupIntoAddress } from '@/lib/postalStatus';
import { errorMessage } from '@/lib/errorMessage';
import { validateKycFile } from '@/lib/kycUpload';

const API_URL = getApiBaseUrl();
const DRAFT_STORAGE_KEY = 'uniex_booking_draft_v1';
// Mirrors backend MINIMUM_ESTIMATE_WEIGHT_KG (schemas/shipment.py) — the
// conservative floor weight used to price a weight-pending booking.
const MINIMUM_ESTIMATE_WEIGHT_KG = 1.0;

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

interface PackageItem {
  description: string;
  value: number;
}

interface MultiBoxItem {
  box_no: number;
  actual_weight: number | '';
  length: number | '';
  width: number | '';
  height: number | '';
}

const TIME_SLOTS = [
  { label: '9 AM – 12 PM', tag: 'Morning' },
  { label: '12 PM – 3 PM', tag: 'Afternoon' },
  { label: '3 PM – 6 PM', tag: 'Evening' },
];

// The full set of destinations this booking form accepts — broader than the
// portal-wide "recommended" shortlist, so it's kept as its own alphabetical
// list rather than narrowed to the shared one (that would silently drop
// valid booking destinations like Vietnam or Ireland).
const BOOKING_COUNTRIES = COUNTRY_NAMES;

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
  return ITEM_TYPE_ALIASES[raw] || raw;
}

function cleanIndianMobile(raw: string): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length > 10) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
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
const INPUT_BASE = "w-full border-2 border-hairline rounded-xl px-3.5 py-2.5 min-h-11 text-sm sm:text-base font-semibold text-ink bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none transition-all shadow-2xs";
const INPUT_VALID = `${INPUT_BASE} border-hairline focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 placeholder-slate-400`;
const INPUT_ERROR = `${INPUT_BASE} border-red-500 bg-red-50/20 focus:ring-2 focus:ring-red-400 focus:border-red-600 placeholder-red-400 text-red-950`;
const LABEL = "block text-xs sm:text-sm font-bold text-ink mb-1.5";

interface PromoStudentState {
  code: string;
  email: string;
  message: string;
  requiresEmail: boolean;
  requiresOtp: boolean;
}

// ─── Order Summary Sidebar ─────────────────────────────────────────────────────

function OrderSummary({
  country, courier, itemType, weight, chargeableWeight, total, days, promoDiscount, onApplyPromo, onRemovePromo, promoError, validatingPromo,
  selectedOption, isRemote, remoteSurcharge, initialCode,
  promoEligibilityPending, onEligibilityConfirm, onEligibilityDismiss,
  promoStudentState, onStudentSubmit, onStudentDismiss, paymentMethod,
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
  isRemote: boolean;
  remoteSurcharge: number;
  initialCode?: string;
  promoEligibilityPending?: { code: string; eligible_for: string; message: string } | null;
  onEligibilityConfirm?: (category: string) => void;
  onEligibilityDismiss?: () => void;
  promoStudentState?: PromoStudentState | null;
  onStudentSubmit?: (code: string, email: string, otp?: string) => void;
  onStudentDismiss?: () => void;
  paymentMethod?: string;
}) {
  const [code, setCode] = useState(initialCode || '');
  const [studentEmailInput, setStudentEmailInput] = useState('');
  const [studentOtpInput, setStudentOtpInput] = useState('');

  useEffect(() => {
    if (initialCode && !code) {
      setCode(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    if (promoStudentState?.email) {
      setStudentEmailInput(promoStudentState.email);
    }
  }, [promoStudentState?.email]);

  const handleRemove = () => {
    onRemovePromo();
    setCode('');
  };

  const grossAfterPromo = promoDiscount?.valid ? promoDiscount.final_amount : total;
  const finalPayable = grossAfterPromo;

  return (
    <div className="bg-white rounded-xl p-5 shadow-[var(--shadow-card)] border border-gray-100 sticky top-20">
      <div className="flex items-center justify-between mb-3.5 pb-3 border-b border-gray-100">
        <div>
          <span className="text-xs font-bold text-ink-soft block">Booking Summary</span>
          <span className="text-sm sm:text-base font-bold text-ink">Live Carrier Quote</span>
        </div>
        <span className="bg-brand-light text-brand text-xs font-bold px-3 py-1 rounded-full border border-brand/20">
          Instant Estimate
        </span>
      </div>

      {/* Shipment Route & Weight */}
      <div className="bg-[#F9FBF9] border border-gray-100 rounded-lg p-3.5 mb-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-bold text-ink min-w-0">
            <span className="flex items-center gap-1.5"><IndiaFlagIcon className="w-4 h-2.5 rounded-xs shadow-2xs shrink-0" /> India</span>
            <ChevronRight size={14} className="text-brand shrink-0" strokeWidth={3} />
            <span className="text-brand truncate">{country || 'Destination'}</span>
          </div>
          <span className="text-xs font-bold text-emerald-800 bg-emerald-100/90 px-2.5 py-1 rounded-md shrink-0">
            {chargeableWeight ? `${chargeableWeight} kg billed` : `${weight} kg`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-200/60">
          <div>
            <span className="text-gray-500 font-semibold block text-xs">Category</span>
            <span className="font-bold text-gray-800 truncate block text-xs sm:text-sm">{itemType || 'General Cargo'}</span>
          </div>
          <div>
            <span className="text-gray-500 font-semibold block text-xs">Shipping Service</span>
            <span className="font-extrabold text-emerald-700 truncate block text-xs sm:text-sm">{courier || 'Select service'}</span>
          </div>
        </div>
      </div>

      {/* Remote Zone Alert in Summary */}
      {isRemote && (
        <div className="bg-[var(--brand-light)] border border-[var(--brand-tint-border)] rounded-lg p-2.5 mb-3 text-xs text-[var(--brand-dark)] font-semibold flex items-center gap-2">
          <AlertTriangle size={15} className="text-[var(--brand-dark)] shrink-0" />
          <span>Remote Area (+₹{remoteSurcharge.toLocaleString('en-IN')})</span>
        </div>
      )}

      {days && (
        <div className="flex items-center justify-between bg-emerald-50 rounded-lg px-3.5 py-2.5 mb-3.5 border border-emerald-200">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <Clock size={15} className="text-emerald-700 shrink-0" strokeWidth={2.5} />
            <span>Estimated Transit</span>
          </div>
          <span className="text-sm font-extrabold text-emerald-800">{days}</span>
        </div>
      )}

      {/* Promo Code Form */}
      <div className="mb-3.5">
        {promoDiscount?.valid ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-brand bg-brand-light px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-sm font-bold text-brand">
              <Check size={15} strokeWidth={3} /> {promoDiscount.code} applied
            </span>
            <button
              type="button"
              onClick={handleRemove}
              className="text-xs font-semibold text-ink-soft hover:text-red-600 cursor-pointer"
              title="Remove coupon"
            >
              <X size={14} /> Remove
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); onApplyPromo(code); }} className="flex gap-2">
            <div className="relative flex-1">
              <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="PROMO CODE"
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                className="w-full pl-8 pr-3 py-2.5 border-2 border-gray-200 rounded-lg text-sm font-mono font-bold focus:border-brand focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={validatingPromo || !code.trim()}
              className="btn-primary py-2.5 px-4 text-xs disabled:opacity-50 cursor-pointer shrink-0 font-bold"
            >
              {validatingPromo ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
            </button>
          </form>
        )}
        {promoError && <p className="text-[10px] text-red-600 font-medium mt-1.5">{promoError}</p>}
        {promoEligibilityPending && onEligibilityConfirm && onEligibilityDismiss && (
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
            <p className="font-medium text-amber-800 mb-2">{promoEligibilityPending.message}</p>
            <p className="text-amber-700 mb-2.5">Are you eligible? Confirm your category to apply this code:</p>
            <div className="flex flex-wrap gap-1.5">
              {promoEligibilityPending.eligible_for.split(',').map(cat => {
                const key = cat.trim();
                if (!key) return null;
                const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onEligibilityConfirm(key)}
                    className="px-2.5 py-1 bg-brand text-white rounded-md text-[11px] font-medium hover:bg-brand-dark cursor-pointer"
                  >
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={onEligibilityDismiss}
                className="px-2.5 py-1 bg-gray-100 text-gray-600 rounded-md text-[11px] font-medium hover:bg-gray-200 cursor-pointer"
              >
                Not eligible
              </button>
            </div>
          </div>
        )}
        {promoStudentState && onStudentSubmit && onStudentDismiss && (
          <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/80 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-indigo-900 mb-1.5">
              <GraduationCap size={15} className="text-indigo-600 shrink-0" />
              <span>Student Promo Verification</span>
            </div>
            <p className="text-[11px] text-indigo-800 mb-2 leading-relaxed">
              {promoStudentState.message}
            </p>

            <div className="space-y-2">
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-indigo-700 mb-1">
                  Academic Email (.edu, .ac.in)
                </label>
                <input
                  type="email"
                  required
                  placeholder="student@college.edu or name@univ.ac.in"
                  value={studentEmailInput}
                  onChange={(e) => setStudentEmailInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                />
              </div>

              {promoStudentState.requiresOtp && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-indigo-700">
                      6-Digit Code
                    </label>
                    <button
                      type="button"
                      disabled={validatingPromo}
                      onClick={() => onStudentSubmit(promoStudentState.code, studentEmailInput.trim())}
                      className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                    >
                      Resend code
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="000000"
                    value={studentOtpInput}
                    onChange={(e) => setStudentOtpInput(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-md text-center font-mono tracking-widest focus:outline-none focus:ring-1 focus:ring-indigo-500 font-semibold"
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={validatingPromo || !studentEmailInput.trim() || (promoStudentState.requiresOtp && studentOtpInput.length < 6)}
                  onClick={() =>
                    onStudentSubmit(
                      promoStudentState.code,
                      studentEmailInput.trim(),
                      promoStudentState.requiresOtp ? studentOtpInput.trim() : undefined
                    )
                  }
                  className="flex-1 py-1.5 px-3 bg-indigo-600 text-white rounded-md text-[11px] font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {validatingPromo ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : promoStudentState.requiresOtp ? (
                    'Verify & Apply'
                  ) : (
                    'Send Verification Code'
                  )}
                </button>
                <button
                  type="button"
                  onClick={onStudentDismiss}
                  className="py-1.5 px-2.5 bg-white border border-gray-200 text-gray-600 rounded-md text-[11px] font-medium hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Price Breakdown */}
      <div className="space-y-2 pt-3 border-t border-gray-100 text-sm">
        <div className="flex justify-between text-gray-700 font-semibold text-sm">
          <span>Freight Base Rate</span>
          <span className="font-bold text-gray-950">₹{total > 0 ? total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}</span>
        </div>
        {isRemote && (
          <div className="flex justify-between text-[var(--brand-dark)] font-bold text-sm">
            <span>Remote Area Surcharge</span>
            <span>+₹{remoteSurcharge.toLocaleString('en-IN')}</span>
          </div>
        )}
        {promoDiscount?.valid && (
          <div className="flex justify-between text-brand font-bold text-sm">
            <span>Coupon Discount ({promoDiscount.code})</span>
            <span>-₹{promoDiscount.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        )}

        <div className="flex items-baseline justify-between border-t border-gray-100 pt-3 mt-2.5">
          <div>
            <span className="text-xs font-bold text-gray-700 block">Total Payable</span>
            <span className="text-xs text-gray-500 font-medium">
              {paymentMethod === 'WALLET' ? 'Paid from UniEx Wallet' : 'All-Inclusive'}
            </span>
          </div>
          <span className="text-3xl font-extrabold text-brand">
            ₹{finalPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* Trust Badges */}
      <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-gray-100 text-xs text-gray-700 font-semibold text-center">
        <div className="flex flex-col items-center gap-1.5 p-2 rounded-lg bg-gray-50/90">
          <ShieldCheck size={16} className="text-emerald-700" />
          <span>Encrypted</span>
        </div>
        <div className="flex flex-col items-center gap-1.5 p-2 rounded-lg bg-gray-50/90">
          <Clock size={16} className="text-brand" />
          <span>Tracking</span>
        </div>
        <div className="flex flex-col items-center gap-1.5 p-2 rounded-lg bg-gray-50/90">
          <CheckCircle2 size={16} className="text-blue-600" />
          <span>Free Pickup</span>
        </div>
      </div>
    </div>
  );
}

// ─── Step Indicator ────────────────────────────────────────────────────────────

const STEPS = [
  { label: 'Shipment Details', Icon: Package },
  { label: 'Review Booking', Icon: CheckCircle2 },
  { label: 'Payment & KYC', Icon: CreditCard },
];

function StepBar({ currentStep, onSelectStep }: { currentStep: number; onSelectStep?: (s: number) => void }) {
  return (
    <div className="bg-white/95 backdrop-blur-md border-b border-gray-100 py-3 sticky top-[66px] z-40 shadow-2xs">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6">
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
                  aria-current={active ? 'step' : undefined}
                  className={`flex items-center gap-2 text-left transition-all min-h-11 ${done ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <motion.div
                    initial={false}
                    animate={{
                      scale: active ? 1.08 : 1,
                      backgroundColor: done ? '#2C6E35' : active ? '#171A17' : '#F9FBF9',
                      borderColor: done || active ? 'transparent' : '#CBD2CB'
                    }}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-sm font-bold transition-all border-2 ${
                      done || active ? 'text-white' : 'text-slate-500'
                    } ${active ? 'shadow-xs shadow-black/20 ring-2 ring-emerald-500/40' : ''}`}
                  >
                    {done ? <Check size={14} strokeWidth={3} /> : num}
                  </motion.div>
                  <div className="hidden sm:block">
                    <span className={`text-sm font-bold tracking-wide block leading-tight ${
                      active ? 'text-ink' : done ? 'text-brand' : 'text-slate-600'
                    }`}>
                      {step.label}
                    </span>
                    <span className="text-xs text-slate-500 block font-medium">
                      {num === 1 ? 'Specs, Sender & Receiver' : num === 2 ? 'Review Booking Summary' : 'Customs KYC & Checkout'}
                    </span>
                  </div>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-2 sm:mx-4 rounded-full transition-colors ${
                    i + 1 < currentStep ? 'bg-brand' : 'bg-slate-200'
                  }`} />
                )}
              </React.Fragment>
            );
          })}
        </div>
        {/* Mobile current active step label */}
        <div className="block sm:hidden text-center mt-2 pt-1.5 border-t border-gray-100/80">
          <p className="text-xs font-bold text-ink">
            Step {currentStep} of 3: <span className="text-brand font-extrabold">{STEPS[currentStep - 1]?.label}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Section Card Wrapper ──────────────────────────────────────────────────────

function SectionCard({ title, subtitle, icon: Icon, children }: {
  title: string; subtitle: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-lg p-3 sm:p-4 border border-gray-100 shadow-[var(--shadow-card)] h-full flex flex-col">
      <div className="flex items-center gap-2.5 mb-2.5 pb-2 border-b border-gray-100">
        <div className="w-9 h-9 rounded-lg bg-brand-light flex items-center justify-center text-brand shrink-0">
          <Icon size={18} strokeWidth={2.5} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base sm:text-lg font-bold text-ink leading-tight">{title}</h2>
          <p className="text-xs font-medium text-ink-soft mt-0.5 truncate">{subtitle}</p>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </div>
  );
}

function safeRandomUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Standard RFC4122 v4 UUID fallback for non-secure contexts (e.g. http://<IP>)
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isPlatformOrTier(code?: string): boolean {
  if (!code) return true;
  const up = code.trim().toUpperCase();
  return [
    'UNIEX', 'UNIEX EXPRESS', 'PLATFORM', 'PORTAL', 'SELF', 'AUTO', 'NONE', 'NULL',
    'ECONOMY', 'STANDARD', 'EXPRESS',
    'ECONOMY SAVER', 'STANDARD AIR', 'EXPRESS PRIORITY'
  ].includes(up);
}

// ─── Main Book Content ─────────────────────────────────────────────────────────

function BookContent() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const params = useSearchParams();
  const router = useRouter();
  const { isLoggedIn, loading: authLoading, user, refreshUser } = useAuth();
  const bookingSessionCtx = useOptionalBookingSession();
  const lastAiSyncRef = useRef<string | null>(null);
  const lastFormSyncSigRef = useRef<string>('');
  const suppressFormSyncUntilRef = useRef<number>(0);

  // Require sign-in (phone + OTP) before this page renders at all — previously
  // an unauthenticated visitor could fill out the whole form and only got
  // stopped at final submission. Wait for the auth check to resolve first so
  // an already-logged-in user doesn't get bounced on a page refresh.
  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      const redirectTarget = typeof window !== 'undefined'
        ? `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`
        : '/login?redirect=/book';
      router.replace(redirectTarget);
    }
  }, [authLoading, isLoggedIn, router]);

  // Booking no longer requires an SMS OTP, but ops/notifications still need a
  // contact number on the account — prompt for it inline if missing.
  const [accountPhone, setAccountPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneSaveError, setPhoneSaveError] = useState('');

  // Query Params with clean fallbacks
  const urlCountry = params.get('country') || '';
  const urlWeight = parseFloat(params.get('weight') || '') || 1.0;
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
  const urlServiceTier = (params.get('service_tier') || '').trim();
  const urlService = (params.get('service') || params.get('courier') || '').trim();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  // One Idempotency-Key per booking attempt: retries of the same attempt reuse
  // it so the backend replays the first booking instead of creating another.
  const bookingAttemptKeyRef = useRef<string | null>(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [draftRestored, setDraftRestored] = useState(false);

  // Step 1: Package & Carrier State
  const [destinationCountry, setDestinationCountry] = useState(urlCountry || 'United States');
  const [destinationPostal, setDestinationPostal] = useState(params.get('postal') || '');
  const [category, setCategory] = useState(urlItemType);
  const [shipmentType, setShipmentType] = useState<'document' | 'parcel'>(
    urlItemType === 'Document & Parcels' ? 'document' : 'parcel'
  );
  const [categories, setCategories] = useState<{ code: string; label: string; description?: string; is_med?: boolean; is_elec?: boolean }[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${getApiBaseUrl()}/api/package-categories?active_only=true`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active) return;
        if (Array.isArray(data)) {
          const next = data.map((d: any) => ({
            code: d.code || d.id || d.name,
            label: d.label || d.name || d.code,
            description: d.description || '',
            is_med: Boolean(d.is_med),
            is_elec: Boolean(d.is_elec),
          }));
          setCategories(next);
          const preferred = next.find((c: any) => c.code === urlItemType)
            || next.find((c: any) => c.code === normalizeItemType(urlItemType))
            || (/document/i.test(urlItemType) ? next.find((c: any) => /document/i.test(`${c.code} ${c.label}`)) : undefined)
            || next[0];
          setCategory(current => next.some((c: any) => c.code === current) ? current : (preferred?.code || ''));
        }
      })
      .catch(() => { if (active) setCategories([]); })
      .finally(() => { if (active) setCategoriesLoading(false); });
    return () => { active = false; };
  }, [urlItemType]);

  const [packageItems, setPackageItems] = useState<PackageItem[]>([]);
  const itemDescription = useMemo(() => packageItems.map(i => i.description).filter(Boolean).join(', '), [packageItems]);
  const declaredValue = useMemo(() => packageItems.reduce((sum, item) => sum + (item.value || 0), 0), [packageItems]);
  const [actualWeight, setActualWeight] = useState<number>(urlWeight);
  // True when the customer doesn't know the exact weight/dimensions yet —
  // the backend charges a conservative 1kg-floor advance estimate and
  // records a balance_due once ops re-weighs the package.
  const [weightPending, setWeightPending] = useState(false);
  const [lengthCm, setLengthCm] = useState<number | ''>(urlLength ?? '');
  const [widthCm, setWidthCm] = useState<number | ''>(urlWidth ?? '');
  const [heightCm, setHeightCm] = useState<number | ''>(urlHeight ?? '');
  const [isMultiBox, setIsMultiBox] = useState(false);
  const [multiBoxes, setMultiBoxes] = useState<MultiBoxItem[]>([
    { box_no: 1, actual_weight: urlWeight || 1, length: urlLength ?? '', width: urlWidth ?? '', height: urlHeight ?? '' },
    { box_no: 2, actual_weight: 1, length: '', width: '', height: '' },
  ]);

  const handleToggleMultiBox = (enabled: boolean) => {
    setIsMultiBox(enabled);
    if (enabled && multiBoxes.length === 0) {
      setMultiBoxes([
        {
          box_no: 1,
          actual_weight: actualWeight || 1,
          length: lengthCm,
          width: widthCm,
          height: heightCm,
        },
        { box_no: 2, actual_weight: 1, length: '', width: '', height: '' },
      ]);
    }
  };

  const handleAddBox = () => {
    setMultiBoxes(prev => [
      ...prev,
      { box_no: prev.length + 1, actual_weight: 1, length: '', width: '', height: '' },
    ]);
  };

  const handleRemoveBox = (index: number) => {
    setMultiBoxes(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== index);
      return next.map((b, i) => ({ ...b, box_no: i + 1 }));
    });
  };

  const handleBoxChange = (index: number, field: keyof MultiBoxItem, value: any) => {
    setMultiBoxes(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  // Step 2: Sender State (Origin India)
  const [sender, setSender] = useState({
    full_name: user?.full_name || '',
    phone: cleanIndianMobile(user?.phone || ''),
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
  // 2 Booking Modes: Option 1 (Full Pickup Details) vs Option 2 (Quick Booking - Address Later)
  const [senderAddressPending, setSenderAddressPending] = useState(false);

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
  // 2 Booking Modes: Option 1 (Full Details) vs Option 2 (Quick Booking - Address Later)
  const [receiverAddressPending, setReceiverAddressPending] = useState(false);

  // Step 4: Promo Code, Payment & KYC State
  const [promoDiscount, setPromoDiscount] = useState<CouponValidateResponse | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');
  // When a coupon has eligibility restrictions, we hold the pending code and
  // eligible_for string here until the customer confirms their category.
  const [promoEligibilityPending, setPromoEligibilityPending] = useState<{
    code: string;
    eligible_for: string;
    message: string;
  } | null>(null);
  const [promoStudentState, setPromoStudentState] = useState<PromoStudentState | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('ONLINE'); // ONLINE, UPI, WALLET, CASH
  const { hasFeature } = useFeatureFlags();
  const walletEnabled = hasFeature('wallet');
  // null until the first balance fetch resolves (or if it fails).
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [upiId, setUpiId] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);

  // Filter saved addresses for Sender (Step 2) vs Receiver (Step 3)
  const savedSenderAddresses = useMemo(() => {
    return savedAddresses.filter(a => (a as any).address_type === 'sender' || (!(a as any).address_type && (a.country || '').toLowerCase() === 'india'));
  }, [savedAddresses]);

  const savedReceiverAddresses = useMemo(() => {
    return savedAddresses.filter(a => (a as any).address_type === 'receiver' || (!(a as any).address_type && (a.country || '').toLowerCase() !== 'india'));
  }, [savedAddresses]);

  // Saved Address Quick-Fill state
  const [activeSenderFillId, setActiveSenderFillId] = useState<number | null>(null);
  const [activeReceiverFillId, setActiveReceiverFillId] = useState<number | null>(null);

  // "Save to Address Book" modal — shared with the dashboard's Address Book,
  // opened pre-filled with whatever the customer just typed for sender or
  // receiver, instead of the two separately-built inline save forms that
  // used to live here.
  const [saveAddressModal, setSaveAddressModal] = useState<SavedAddressInitial | null>(null);
  const [itemDetailsModal, setItemDetailsModal] = useState(false);
  const [customsGuideOpen, setCustomsGuideOpen] = useState(false);

  // Address verification state (Step 1 — called before advancing to Review)
  const [validatingAddress, setValidatingAddress] = useState(false);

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

  // Volumetric calculation (L x W x H / 5000 in cm)
  const volumetricWeight = useMemo(() => {
    if (isMultiBox) {
      const totalVol = multiBoxes.reduce((acc, b) => {
        const l = typeof b.length === 'number' ? b.length : (parseFloat(String(b.length)) || 0);
        const w = typeof b.width === 'number' ? b.width : (parseFloat(String(b.width)) || 0);
        const h = typeof b.height === 'number' ? b.height : (parseFloat(String(b.height)) || 0);
        if (!l || !w || !h) return acc;
        return acc + (l * w * h) / 5000;
      }, 0);
      return Math.round(totalVol * 100) / 100;
    }
    const l = typeof lengthCm === 'number' ? lengthCm : (parseFloat(String(lengthCm)) || 0);
    const w = typeof widthCm === 'number' ? widthCm : (parseFloat(String(widthCm)) || 0);
    const h = typeof heightCm === 'number' ? heightCm : (parseFloat(String(heightCm)) || 0);
    if (!l || !w || !h) return 0;
    const vol = (l * w * h) / 5000;
    return Math.round(vol * 100) / 100;
  }, [isMultiBox, multiBoxes, lengthCm, widthCm, heightCm]);

  const totalActualWeight = useMemo(() => {
    if (isMultiBox) {
      const total = multiBoxes.reduce((acc, b) => {
        const act = typeof b.actual_weight === 'number' ? b.actual_weight : (parseFloat(String(b.actual_weight)) || 0);
        return acc + act;
      }, 0);
      return Math.round(total * 100) / 100;
    }
    const act = typeof actualWeight === 'number' ? actualWeight : (parseFloat(String(actualWeight)) || 0);
    return Math.round(act * 100) / 100;
  }, [isMultiBox, multiBoxes, actualWeight]);

  const chargeableWeight = useMemo(() => {
    if (weightPending) return MINIMUM_ESTIMATE_WEIGHT_KG;
    const billable = Math.max(totalActualWeight, volumetricWeight);
    return Math.round(billable * 100) / 100;
  }, [totalActualWeight, volumetricWeight, weightPending]);

  // Live Carrier / Service Options State
  const [carrierOptions, setCarrierOptions] = useState<CourierOption[]>([]);
  const [selectedVendorCode, setSelectedVendorCode] = useState('');
  const [loadingRates, setLoadingRates] = useState(false);
  const [selectedTier, setSelectedTier] = useState<string>('');
  // Customers choose a carrier first and then one of that carrier's services.
  // Do not carry a carrier/service/price across from a URL quote or old draft:
  // rates are recalculated for this booking and the user must explicitly pick.
  const [selectedCourier, setSelectedCourier] = useState<string>('');
  const [selectedService, setSelectedService] = useState<string>('');
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [days, setDays] = useState<string>('');
  const [isRemote, setIsRemote] = useState(false);
  const [remoteSurcharge, setRemoteSurcharge] = useState(0);
  const [postalStatusMsg, setPostalStatusMsg] = useState('');
  const [destLocationLoading, setDestLocationLoading] = useState(false);
  const [destLocationMsg, setDestLocationMsg] = useState('');
  const [destLocationType, setDestLocationType] = useState<'success' | 'warning' | 'idle'>('idle');
  const [isHydrated, setIsHydrated] = useState(false);
  const latestReqIdRef = useRef<number>(0);

  // Show "Verified" only when a document is actually present and approved.
  // The backend's all_approved flag can be true due to is_verified=True on the
  // user account (admin manual approval) even with no submitted documents, so
  // we require at least one approved document record to display Verified/APPROVED.
  const isKycVerified = Boolean(kycStatus?.documents?.some(d => d.status === 'approved'));

  // ─── LocalStorage Persistence ───────────────────────────────────────────────
  // Hydrate from localStorage on initial mount
  useEffect(() => {
    try {
      const draftJson = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (draftJson) {
        const d = JSON.parse(draftJson);
        if (d && typeof d === 'object') {
          if (d.step && [1, 2, 3, 4].includes(d.step)) {
            // Resume at step 1 for safety so validation always runs;
            // old drafts at step 3 (payment, pre-review-step) also restart
            // at step 1 since the review step is now mandatory.
            setStep(1);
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
          if (d.packageItems && Array.isArray(d.packageItems)) {
            setPackageItems(d.packageItems);
          } else if (d.itemDescription || (d.declaredValue !== undefined && d.declaredValue !== '')) {
            setPackageItems([{ description: d.itemDescription || '', value: Number(d.declaredValue) || 0 }]);
          }
          if (!params.has('weight') && d.actualWeight) setActualWeight(d.actualWeight);
          if (!params.has('length') && d.lengthCm !== undefined && d.lengthCm !== '') setLengthCm(d.lengthCm);
          if (!params.has('width') && d.widthCm !== undefined && d.widthCm !== '') setWidthCm(d.widthCm);
          if (!params.has('height') && d.heightCm !== undefined && d.heightCm !== '') setHeightCm(d.heightCm);
          if (d.sender && typeof d.sender === 'object') {
            setSender(prev => ({ ...prev, ...d.sender, phone: cleanIndianMobile(d.sender.phone || prev.phone) }));
            if (d.sender.pincode && d.sender.pincode.length === 6 && d.sender.city) {
              setPincodeResolvedMsg(`✓ Verified: ${d.sender.city}, ${d.sender.state}`);
            }
          }
          if (d.receiver && typeof d.receiver === 'object') {
            setReceiver(prev => ({ ...prev, ...d.receiver }));
          }
          if (d.receiverAddressPending !== undefined) {
            setReceiverAddressPending(!!d.receiverAddressPending);
          }
          if (d.senderAddressPending !== undefined) {
            setSenderAddressPending(!!d.senderAddressPending);
          }
          if (d.weightPending !== undefined) {
            setWeightPending(!!d.weightPending);
          }
          if (d.paymentMethod) setPaymentMethod(d.paymentMethod);
          if (d.upiId) setUpiId(d.upiId);
          if (d.isMultiBox !== undefined) setIsMultiBox(!!d.isMultiBox);
          if (d.multiBoxes && Array.isArray(d.multiBoxes)) setMultiBoxes(d.multiBoxes);
          if (d.step > 1 || d.itemDescription || (d.packageItems && d.packageItems.length > 0) || d.sender?.full_name || d.receiver?.full_name) {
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

  // Bridge AI concierge booking session updates non-destructively into /book
  useEffect(() => {
    const sess = bookingSessionCtx?.session;
    if (!isHydrated || !sess || bookingSessionCtx?.lastUpdatedFrom !== 'ai') return;
    const marker = `${sess.session_id}:${sess.version}:${sess.updated_at || ''}`;
    if (lastAiSyncRef.current === marker) return;
    lastAiSyncRef.current = marker;
    suppressFormSyncUntilRef.current = Date.now() + 900;

    const pkg = sess.package_data || {};
    const snd = sess.sender_data || {};
    const rcv = sess.receiver_data || {};
    const q = sess.quote_data || {};

    const destCountry = pkg.destination_country || sess.destination_country_name;
    if (!params.has('country') && destCountry) {
      setDestinationCountry(destCountry);
    }
    const destPin = rcv.postal_code || pkg.destination_pincode;
    if (!params.has('postal') && destPin) {
      setDestinationPostal(destPin);
    }
    if (typeof pkg.weight_pending === 'boolean') {
      setWeightPending(pkg.weight_pending);
    }
    if (!params.has('weight') && typeof pkg.actual_weight === 'number' && pkg.actual_weight > 0) {
      setActualWeight(pkg.actual_weight);
    }
    if (!params.has('length') && typeof pkg.length === 'number' && pkg.length > 0) {
      setLengthCm(pkg.length);
    }
    if (!params.has('width') && typeof pkg.width === 'number' && pkg.width > 0) {
      setWidthCm(pkg.width);
    }
    if (!params.has('height') && typeof pkg.height === 'number' && pkg.height > 0) {
      setHeightCm(pkg.height);
    }
    if (!params.has('itemType') && pkg.category) {
      setCategory(pkg.category);
      setShipmentType(
        pkg.shipment_type === 'document' || pkg.category === 'Document & Parcels' ? 'document' : 'parcel',
      );
    } else if (pkg.shipment_type === 'document' || pkg.shipment_type === 'parcel') {
      setShipmentType(pkg.shipment_type);
    }
    if (pkg.item_description || (typeof pkg.declared_value === 'number' && pkg.declared_value > 0)) {
      setPackageItems(prev => {
        const aiDesc = (pkg.item_description || '').trim();
        const aiVal = typeof pkg.declared_value === 'number' ? pkg.declared_value : 0;
        if (prev.length > 1 && prev.some(i => i.description.trim())) return prev;
        if (prev.length === 1 && prev[0].description === aiDesc && prev[0].value === aiVal) return prev;
        return [{
          description: aiDesc || prev[0]?.description || '',
          value: aiVal > 0 ? aiVal : (prev[0]?.value || 0),
        }];
      });
    }

    if (
      snd.full_name || snd.phone || snd.email || snd.pincode ||
      snd.address_line1 || snd.address_line2 || snd.city || snd.state
    ) {
      setSender(prev => ({
        ...prev,
        full_name: snd.full_name || prev.full_name,
        phone: snd.phone ? cleanIndianMobile(snd.phone) : prev.phone,
        email: snd.email || prev.email,
        pincode: snd.pincode || prev.pincode,
        address1: snd.address_line1 || prev.address1,
        address2: snd.address_line2 || prev.address2,
        city: snd.city || prev.city,
        state: snd.state || prev.state,
        pickup_date: snd.pickup_date || prev.pickup_date,
        pickup_slot: snd.pickup_slot || prev.pickup_slot,
      }));
    }

    if (
      rcv.full_name || rcv.phone || rcv.email || rcv.address ||
      rcv.city || rcv.state || rcv.postal_code
    ) {
      setReceiver(prev => ({
        ...prev,
        full_name: rcv.full_name || prev.full_name,
        phone: rcv.phone || prev.phone,
        email: rcv.email || prev.email,
        address: rcv.address || prev.address,
        city: rcv.city || prev.city,
        state: rcv.state || prev.state,
        postal_code: rcv.postal_code || prev.postal_code,
      }));
    }

    if (q.selected_courier) {
      setSelectedCourier(prev => (prev !== q.selected_courier ? q.selected_courier! : prev));
    }
    if (q.selected_service) {
      setSelectedService(prev => (prev !== q.selected_service ? q.selected_service! : prev));
    }
  }, [isHydrated, bookingSessionCtx?.session, bookingSessionCtx?.lastUpdatedFrom, params]);

  // Debounced Form -> AI session sync (only forwards complete/valid edits without echo loops)
  useEffect(() => {
    const sess = bookingSessionCtx?.session;
    const patchFromForm = bookingSessionCtx?.patchFromForm;
    if (!isHydrated || !sess || !patchFromForm || sess.shipment_id) return;
    if (Date.now() < suppressFormSyncUntilRef.current) return;

    const cleanSenderPhone = sender.phone && validateIndianPhone(sender.phone).valid ? sender.phone.trim() : undefined;
    const cleanSenderEmail = sender.email && validateEmail(sender.email, false).valid ? sender.email.trim().toLowerCase() : undefined;
    const cleanSenderPin = sender.pincode && /^[1-8]\d{5}$/.test(sender.pincode.trim()) ? sender.pincode.trim() : undefined;
    const cleanReceiverEmail = receiver.email && validateEmail(receiver.email, false).valid ? receiver.email.trim().toLowerCase() : undefined;
    const cleanDestPostal = destinationPostal && validatePostalCode(destinationPostal, destinationCountry).valid ? destinationPostal.trim().toUpperCase() : undefined;

    const payload = {
      package_data: {
        origin_country: 'India',
        destination_country: destinationCountry && !isDomesticDestination(destinationCountry) ? destinationCountry : undefined,
        destination_pincode: cleanDestPostal,
        shipment_type: shipmentType,
        category: category || undefined,
        actual_weight: !weightPending && actualWeight >= 0.1 ? actualWeight : undefined,
        weight_pending: weightPending,
        length: typeof lengthCm === 'number' && lengthCm > 0 ? lengthCm : undefined,
        width: typeof widthCm === 'number' && widthCm > 0 ? widthCm : undefined,
        height: typeof heightCm === 'number' && heightCm > 0 ? heightCm : undefined,
        item_description: itemDescription.trim().length >= 3 ? itemDescription.trim() : undefined,
        declared_value: shipmentType === 'document' ? 0 : (declaredValue > 0 && declaredValue <= 25000 ? declaredValue : undefined),
      },
      sender_data: {
        full_name: sender.full_name.trim().length >= 2 ? sender.full_name.trim() : undefined,
        phone: cleanSenderPhone,
        email: cleanSenderEmail,
        pincode: cleanSenderPin,
        address_line1: sender.address1.trim().length >= 5 ? sender.address1.trim() : undefined,
        address_line2: sender.address2.trim() || undefined,
        city: sender.city && validateIndianCity(sender.city).valid ? sender.city.trim() : undefined,
        state: sender.state && validateIndianState(sender.state).valid ? (validateIndianState(sender.state).canonical || sender.state.trim()) : undefined,
        pickup_date: sender.pickup_date || undefined,
        pickup_slot: sender.pickup_slot || undefined,
      },
      receiver_data: {
        full_name: receiver.full_name.trim().length >= 2 ? receiver.full_name.trim() : undefined,
        phone: receiver.phone.trim().length >= 7 ? receiver.phone.trim() : undefined,
        email: cleanReceiverEmail,
        address: receiver.address.trim().length >= 5 ? receiver.address.trim() : undefined,
        city: receiver.city.trim().length >= 2 ? receiver.city.trim() : undefined,
        state: receiver.state.trim().length >= 2 ? receiver.state.trim() : undefined,
        postal_code: cleanDestPostal,
      },
      selected_courier: selectedCourier || undefined,
      selected_service: selectedService || undefined,
    };

    const sig = JSON.stringify(payload);
    if (sig === lastFormSyncSigRef.current) return;

    const timer = setTimeout(() => {
      if (Date.now() < suppressFormSyncUntilRef.current) return;
      lastFormSyncSigRef.current = sig;
      void patchFromForm(payload);
    }, 600);
    return () => clearTimeout(timer);
  }, [
    isHydrated,
    bookingSessionCtx?.session,
    bookingSessionCtx?.patchFromForm,
    destinationCountry,
    destinationPostal,
    shipmentType,
    category,
    itemDescription,
    declaredValue,
    actualWeight,
    weightPending,
    lengthCm,
    widthCm,
    heightCm,
    sender,
    receiver,
    selectedCourier,
    selectedService,
  ]);

  // Save to localStorage whenever form state changes (only AFTER hydration is done)
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const draftData = {
        step,
        destinationCountry,
        destinationPostal,
        category,
        packageItems,
        actualWeight,
        lengthCm,
        widthCm,
        heightCm,
        isMultiBox,
        multiBoxes,
        sender,
        receiver,
        receiverAddressPending,
        senderAddressPending,
        weightPending,
        paymentMethod,
        upiId,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
    } catch {
      // storage quota or private mode
    }
  }, [
    isHydrated,
    step, destinationCountry, destinationPostal, category, packageItems,
    actualWeight, lengthCm, widthCm, heightCm, isMultiBox, multiBoxes,
    sender, receiver, receiverAddressPending, senderAddressPending, weightPending, paymentMethod, upiId
  ]);

  const handleResetDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch { }
    setStep(1);
    setDestinationCountry('United States');
    setDestinationPostal('');
    setCategory('Document & Parcels');
    setPackageItems([]);
    setActualWeight(1.0);
    setLengthCm('');
    setWidthCm('');
    setHeightCm('');
    setSelectedVendorCode('');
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
      const selectedCatObj = categories.find(c => c.code === category);
      const boxesPayload = isMultiBox && !weightPending ? multiBoxes.map(b => ({
        length: typeof b.length === 'number' ? b.length : (parseFloat(String(b.length)) || undefined),
        width: typeof b.width === 'number' ? b.width : (parseFloat(String(b.width)) || undefined),
        height: typeof b.height === 'number' ? b.height : (parseFloat(String(b.height)) || undefined),
        actual_weight: typeof b.actual_weight === 'number' ? b.actual_weight : (parseFloat(String(b.actual_weight)) || 0),
      })) : undefined;

      const res = await pricingApi.calculate({
        destination_country: destinationCountry,
        destination_postal_code: destinationPostal || '',
        actual_weight: weightPending ? MINIMUM_ESTIMATE_WEIGHT_KG : totalActualWeight,
        length: (weightPending || isMultiBox) ? undefined : (typeof lengthCm === 'number' ? lengthCm : (parseFloat(String(lengthCm)) || undefined)),
        width: (weightPending || isMultiBox) ? undefined : (typeof widthCm === 'number' ? widthCm : (parseFloat(String(widthCm)) || undefined)),
        height: (weightPending || isMultiBox) ? undefined : (typeof heightCm === 'number' ? heightCm : (parseFloat(String(heightCm)) || undefined)),
        boxes: boxesPayload,
        category: category,
        is_medicine: selectedCatObj?.is_med || false,
        is_electronics: selectedCatObj?.is_elec || false,
      } as any);

      if (reqId !== latestReqIdRef.current) return;

      setIsRemote(Boolean(res?.is_remote));
      setRemoteSurcharge(res?.remote_area_surcharge || 0);
      setPostalStatusMsg(res?.postal_verification_message || '');

      const rawOffers = ((res?.service_tiers && res.service_tiers.length > 0)
        ? res.service_tiers
        : (res?.options || [])) as CourierOption[];

      // Strictly deduplicate candidate services so duplicate cards never repeat
      const seenServiceKeys = new Set<string>();
      const offers: CourierOption[] = [];
      for (const opt of rawOffers) {
        const title = (opt.service_tier_title || opt.service_name || opt.courier_name || '').trim().toLowerCase();
        const tier = (opt.service_tier || '').trim().toLowerCase();
        const key = tier ? `tier:${tier}` : `title:${title}`;
        if (!seenServiceKeys.has(key) && !seenServiceKeys.has(`title:${title}`)) {
          seenServiceKeys.add(key);
          seenServiceKeys.add(`title:${title}`);
          offers.push(opt);
        }
      }

      if (offers.length > 0) {
        setCarrierOptions(offers);
        const targetTier = selectedTier || urlServiceTier;
        const targetService = selectedService || urlService;

        const match = targetTier
          ? offers.find(o => (o.service_tier || '').toUpperCase() === targetTier.toUpperCase())
          : targetService
          ? offers.find(o => (o.service_name || o.service_tier_title || o.courier_name || '').toUpperCase() === targetService.toUpperCase())
          : undefined;

        if (match) {
          const cName = match.courier_name || match.service_tier_title || 'UniEx Express';
          const sName = match.service_name || match.service_tier_title || cName;
          const rawVCode = (match.carrier_code || (match as any).recommended_vendor_code || '').toUpperCase();
          const vCode = isPlatformOrTier(rawVCode) ? '' : rawVCode;
          setSelectedTier(match.service_tier || '');
          setSelectedVendorCode(vCode);
          setSelectedCourier(cName);
          setSelectedService(sName);
          setTotalPrice(match.total || 0);
          setDays(match.estimated_days || '');
        } else {
          setSelectedTier('');
          setSelectedVendorCode('');
          setSelectedCourier('');
          setSelectedService('');
          setTotalPrice(0);
          setDays('');
        }
      } else {
        setCarrierOptions([]);
        setSelectedVendorCode('');
        setSelectedTier('');
        setSelectedCourier('');
        setSelectedService('');
        setTotalPrice(0);
        setDays('');
      }
    } catch {
      if (reqId !== latestReqIdRef.current) return;
      setCarrierOptions([]);
      setSelectedVendorCode('');
      setSelectedTier('');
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
    // Re-quote (serviceability, remote-area surcharge, vendor options) for the postal code the customer
    // has settled on. While it is incomplete or invalid, wait; the form blocks submission until it is valid.
    const typed = (destinationPostal || '').trim();
    if (typed && getPostalInputStatus(typed, destinationCountry).status !== 'valid') {
      latestReqIdRef.current += 1; // a quote still in flight belongs to the previous postal code
      setLoadingRates(false);
      return;
    }
    const timer = setTimeout(fetchRates, typed ? 350 : 0);
    return () => clearTimeout(timer);
  }, [destinationCountry, destinationPostal, actualWeight, isMultiBox, multiBoxes, totalActualWeight, weightPending, lengthCm, widthCm, heightCm, category, categories]);

  // Fetch KYC status and saved addresses on user login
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

  const refreshWalletBalance = () => {
    if (!isLoggedIn || !walletEnabled) return;
    walletApi.getBalance().then(w => setWalletBalance(w.is_active ? w.balance : 0)).catch(() => setWalletBalance(null));
  };

  // A wallet draft is meaningless when the wallet is switched off for this tenant.
  useEffect(() => {
    if (!walletEnabled && paymentMethod === 'WALLET') setPaymentMethod('ONLINE');
  }, [walletEnabled, paymentMethod]);

  useEffect(() => {
    if (isLoggedIn) {
      addressesApi.list().then(res => setSavedAddresses(res)).catch(() => { });
      fetchKyc();
      refreshWalletBalance();

      // Poll whenever window regains focus (e.g. after approval in another admin tab, or a wallet top-up)
      const handleFocus = () => {
        fetchKyc();
        refreshWalletBalance();
      };
      window.addEventListener('focus', handleFocus);

      // Real-time polling every 3.5s while on Step 3 (Payment & KYC) and KYC is not yet approved
      let interval: NodeJS.Timeout | null = null;
      if (step === 3 && !isKycVerified) {
        interval = setInterval(() => {
          fetchKyc();
        }, 3500);
      }

      return () => {
        window.removeEventListener('focus', handleFocus);
        if (interval) clearInterval(interval);
      };
    }
  }, [isLoggedIn, step, isKycVerified]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ─── Destination Postal Code Auto-Resolution (Step 1 Package Specs) ─────────
  const destPostalDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const destPostalRequestId = useRef(0);
  // City/state that the last postal lookup wrote into the receiver, so a later lookup may refresh
  // them but never overwrite something the customer typed or changed.
  const lastAutoFilled = useRef({ city: '', state: '' });
  const receiverRef = useRef(receiver);
  receiverRef.current = receiver;
  const [destAddressNote, setDestAddressNote] = useState('');

  const destinationPostalStatus = getPostalInputStatus(destinationPostal, destinationCountry);

  // The destination postal code is edited from the Package section and from Receiver Details; both
  // write the same value, which drives the lookup, the serviceability check, the rate refresh and
  // the receiver_pincode that is saved with the booking.
  const handleDestinationPostalChange = (raw: string) => {
    const value = raw.toUpperCase();
    setDestinationPostal(value);
    setReceiver(r => ({ ...r, postal_code: value.trim() }));
    setDestAddressNote('');
    setFieldErrors(fe => {
      const c = { ...fe };
      delete c.destinationPostal;
      delete c.receiver_postal_code;
      return c;
    });
  };

  useEffect(() => {
    const cleanPostal = (destinationPostal || '').trim();
    const cleanCountry = (destinationCountry || '').trim();

    if (destPostalDebounce.current) clearTimeout(destPostalDebounce.current);

    // Look up only a complete, well-formed code; incomplete or invalid input gets format feedback instead.
    if (!cleanPostal || !cleanCountry || getPostalInputStatus(cleanPostal, cleanCountry).status !== 'valid') {
      destPostalRequestId.current += 1; // drop any lookup still in flight for an earlier value
      setDestLocationMsg('');
      setDestLocationType('idle');
      setDestLocationLoading(false);
      return;
    }

    destPostalDebounce.current = setTimeout(async () => {
      const requestId = ++destPostalRequestId.current;
      setDestLocationLoading(true);
      try {
        const res = await lookupGlobalPostalCode(cleanPostal, cleanCountry);
        if (requestId !== destPostalRequestId.current) return;
        if (res.valid && (res.city || res.state)) {
          const locParts = [res.city, res.state].filter(Boolean);
          const locationDisplay = locParts.join(', ');
          setDestLocationMsg(`✓ Verified: ${locationDisplay}`);
          setDestLocationType('success');
          const current = receiverRef.current;
          const merged = mergeLookupIntoAddress(
            { city: current.city || '', state: current.state || '' },
            lastAutoFilled.current,
            { city: res.city, state: res.state },
          );
          lastAutoFilled.current = {
            city: merged.keptCity ? lastAutoFilled.current.city : (res.city || lastAutoFilled.current.city),
            state: merged.keptState ? lastAutoFilled.current.state : (res.state || lastAutoFilled.current.state),
          };
          setDestAddressNote(
            merged.keptCity || merged.keptState
              ? `Your entered ${[merged.keptCity && 'city', merged.keptState && 'state'].filter(Boolean).join(' and ')} was kept. This postal code is listed as ${locationDisplay}.`
              : '',
          );
          setReceiver(prev => ({
            ...prev,
            postal_code: cleanPostal,
            city: merged.city,
            state: merged.state,
          }));
          setFieldErrors(fe => {
            const copy = { ...fe };
            delete copy.destinationPostal;
            if (merged.city) delete copy.receiver_city;
            if (merged.state) delete copy.receiver_state;
            delete copy.receiver_postal_code;
            return copy;
          });
        } else {
          setDestLocationMsg(`Unrecognized ZIP / Postal code for ${cleanCountry}`);
          setDestLocationType('warning');
        }
      } catch {
        if (requestId !== destPostalRequestId.current) return;
        setDestLocationMsg(`Unrecognized ZIP / Postal code for ${cleanCountry}`);
        setDestLocationType('warning');
      } finally {
        if (requestId === destPostalRequestId.current) {
          setDestLocationLoading(false);
        }
      }
    }, 300);

    return () => {
      if (destPostalDebounce.current) clearTimeout(destPostalDebounce.current);
    };
  }, [destinationPostal, destinationCountry]);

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

    // Debounce postal lookup so typing fires after pause
    receiverPostalDebounce.current = setTimeout(async () => {
      const requestId = ++receiverPostalRequestId.current;
      setReceiverPostalLoading(true);
      try {
        const res = await lookupGlobalPostalCode(clean, destinationCountry);
        if (requestId !== receiverPostalRequestId.current) return;
        if (res.valid && (res.city || res.state)) {
          setReceiver(prev => ({
            ...prev,
            city: prev.city || res.city || '',
            state: prev.state || res.state || '',
          }));
          const locationDisplay = [res.city, res.state].filter(Boolean).join(', ');
          setReceiverPostalMsg(`✓ Found: ${locationDisplay}, ${destinationCountry}`);
          // Clear postal field error
          setFieldErrors(fe => { const c = { ...fe }; delete c.receiver_postal_code; return c; });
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
      setDestLocationMsg('');
      setReceiver(prev => ({ ...prev, city: '', state: '', postal_code: '' }));
      lastAutoFilled.current = { city: '', state: '' };
      setDestAddressNote('');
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
      phone: cleanIndianMobile(addr.phone || s.phone),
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
      postal_code: destinationPostal || addr.pincode || r.postal_code,
    }));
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

  const openSaveSenderAddress = () => {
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
    setSaveAddressModal({
      address_type: 'sender',
      full_name: sender.full_name,
      phone: sender.phone,
      address_line1: sender.address1 + (sender.address2 ? `, ${sender.address2}` : ''),
      city: sender.city,
      state: sender.state,
      pincode: sender.pincode,
      country: 'India',
    });
  };

  const openSaveReceiverAddress = () => {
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
    setSaveAddressModal({
      address_type: 'receiver',
      full_name: receiver.full_name,
      phone: receiver.phone,
      address_line1: receiver.address,
      city: receiver.city,
      state: receiver.state,
      pincode: destinationPostal || receiver.postal_code,
      country: destinationCountry || 'International',
    });
  };

  // ─── Promo Code ────────────────────────────────────────────────────────────
  const handleApplyPromo = async (
    promoCode: string,
    customerCategory?: string,
    studentEmail?: string,
    studentOtp?: string
  ) => {
    if (!promoCode.trim()) return;
    setValidatingPromo(true);
    setPromoError('');
    if (!studentEmail && !studentOtp) {
      setPromoEligibilityPending(null);
    }
    try {
      const emailCandidate = studentEmail || sender.email || user?.email || undefined;
      const res = await couponsApi.validate({
        code: promoCode.trim(),
        order_amount: totalPrice,
        ...(customerCategory ? { customer_category: customerCategory } : {}),
        ...(emailCandidate ? { email: emailCandidate } : {}),
        ...(studentOtp ? { student_otp: studentOtp } : {}),
      });

      if (res.valid) {
        setPromoDiscount(res);
        setPromoStudentState(null);
        setPromoEligibilityPending(null);
      } else if (res.is_student_code && (res.requires_student_email || res.requires_student_verification)) {
        setPromoStudentState({
          code: promoCode.trim(),
          email: res.student_email || (emailCandidate && emailCandidate.includes('@') ? emailCandidate : ''),
          message: res.message,
          requiresEmail: !!res.requires_student_email,
          requiresOtp: !!res.requires_student_verification,
        });
        setPromoDiscount(null);
      } else if (res.eligible_for && !customerCategory) {
        // Coupon has eligibility restrictions — ask the customer to confirm before rejecting.
        setPromoEligibilityPending({
          code: promoCode.trim(),
          eligible_for: res.eligible_for,
          message: res.message,
        });
      } else {
        setPromoDiscount(null);
        setPromoError(res.message);
      }
    } catch (err: unknown) {
      setPromoError(errorMessage(err) || 'Failed to validate promo code.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleStudentPromoSubmit = (code: string, email: string, otp?: string) => {
    handleApplyPromo(code, 'student', email, otp);
  };

  const handleStudentPromoDismiss = () => {
    setPromoStudentState(null);
    setPromoError('');
  };

  const handleEligibilityConfirm = (category: string) => {
    if (!promoEligibilityPending) return;
    handleApplyPromo(promoEligibilityPending.code, category);
  };

  const handleEligibilityDismiss = () => {
    if (promoEligibilityPending) {
      setPromoError(promoEligibilityPending.message);
    }
    setPromoEligibilityPending(null);
  };

  // Auto-apply promo from URL if provided (e.g. STUDENT30)
  useEffect(() => {
    if (urlPromo && totalPrice > 0 && !promoDiscount && !validatingPromo) {
      handleApplyPromo(urlPromo);
    }
  }, [urlPromo, totalPrice]);

  const handleRemovePromo = () => {
    setPromoDiscount(null);
    setPromoStudentState(null);
    setPromoEligibilityPending(null);
    setPromoError('');
  };

  // ─── Inline KYC Document Upload ────────────────────────────────────────────
  const handleInlineKycUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycFile) {
      setKycMessage({ type: 'error', text: 'Please select a KYC document file (PDF, JPG, PNG).' });
      return;
    }
    const kycFileError = validateKycFile(kycFile);
    if (kycFileError) {
      setKycMessage({ type: 'error', text: kycFileError });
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
    } catch (err: unknown) {
      setKycMessage({ type: 'error', text: errorMessage(err) || 'Document upload failed. Please try again.' });
    } finally {
      setKycUploading(false);
    }
  };

  // ─── Step Navigation & Strict Validations ──────────────────────────────────
  // Validate a single field by key and set/clear its error immediately.
  // Called from onBlur handlers so feedback appears as the user leaves each field.
  const handleFieldBlur = (fieldKey: string) => {
    let msg = '';
    switch (fieldKey) {
      case 'sender_full_name':
        if (!senderAddressPending) {
          const v = sender.full_name?.trim() || '';
          if (v.length < 2) msg = 'Sender full name is mandatory (min 2 characters).';
          else if (!/^[a-zA-Z\s.]{2,60}$/.test(v)) msg = 'Sender name can only contain letters, spaces, and periods.';
        }
        break;
      case 'sender_phone':
        if (!senderAddressPending) {
          const r = validateIndianPhone(sender.phone);
          if (!r.valid) msg = r.message!;
        }
        break;
      case 'sender_email':
        if (!senderAddressPending) {
          const r = validateEmail(sender.email, false);
          if (!r.valid) msg = r.message!;
        }
        break;
      case 'sender_address1':
        if (!senderAddressPending) {
          if (!sender.address1 || sender.address1.trim().length < 5)
            msg = 'Pickup Address Line 1 is required (min 5 characters).';
        }
        break;
      case 'sender_city':
        if (!senderAddressPending) {
          const r = validateIndianCity(sender.city);
          if (!r.valid) msg = r.message!;
        }
        break;
      case 'sender_state':
        if (!senderAddressPending) {
          const r = validateIndianState(sender.state);
          if (!r.valid) msg = r.message!;
        }
        break;
      case 'receiver_full_name':
        if (!receiverAddressPending) {
          const v = receiver.full_name?.trim() || '';
          if (v.length < 2) msg = 'Receiver / Consignee full name is required (min 2 characters).';
          else if (!/^[a-zA-Z\s.-]{2,60}$/.test(v)) msg = 'Receiver name can only contain letters, spaces, hyphens, and periods.';
        }
        break;
      case 'receiver_phone':
        if (!receiverAddressPending) {
          const _dialCode = COUNTRY_DIAL_CODE[destinationCountry] || '';
          const _phoneClean = (receiver.phone || '').replace(/\s/g, '');
          const _localPart = _dialCode && _phoneClean.startsWith(_dialCode)
            ? _phoneClean.slice(_dialCode.length).replace(/[\s\-]/g, '')
            : _phoneClean.replace(/^\+/, '').replace(/[\s\-]/g, '');
          if (!_phoneClean || _localPart.length < 5)
            msg = _dialCode
              ? `Enter the recipient's local phone number after the ${_dialCode} code.`
              : 'Valid international receiver contact number is required (min 5 digits).';
          else if (!/^\+?[\d\s\-]{7,20}$/.test(receiver.phone.trim()))
            msg = 'Please enter a valid phone number (digits and spaces only).';
        }
        break;
      case 'receiver_email':
        if (!receiverAddressPending && receiver.email?.trim()) {
          const r = validateEmail(receiver.email, false);
          if (!r.valid) msg = r.message!;
        }
        break;
      case 'receiver_address':
        if (!receiverAddressPending) {
          if (!receiver.address || receiver.address.trim().length < 5)
            msg = 'Full international delivery street address is required (min 5 characters).';
        }
        break;
      case 'receiver_city':
        if (!receiverAddressPending) {
          const v = receiver.city?.trim() || '';
          if (v.length < 2) msg = 'Destination City is required.';
          else if (!/^[a-zA-Z\s.'-]{2,60}$/.test(v)) msg = 'City can only contain letters, spaces, hyphens, and apostrophes.';
        }
        break;
      case 'receiver_state':
        if (!receiverAddressPending) {
          if (!receiver.state || receiver.state.trim().length < 2)
            msg = 'Destination State / Province / District is required.';
        }
        break;
      case 'receiver_postal_code': {
        const r = validatePostalCode(destinationPostal, destinationCountry);
        if (!r.valid) msg = r.message || `Enter a valid postal / ZIP code for ${destinationCountry || 'the destination country'}.`;
        break;
      }
      default:
        break;
    }
    setFieldErrors(fe => {
      if (!msg) {
        const copy = { ...fe };
        delete copy[fieldKey];
        return copy;
      }
      return { ...fe, [fieldKey]: msg };
    });
  };

  // Calls the backend address validation service (Google / Nominatim fallback).
  // Returns null on any service error so the caller can decide whether to block.
  const validateAddressViaAPI = async (fields: {
    address_line1: string;
    address_line2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  }): Promise<{ is_valid: boolean; message: string } | null> => {
    if (!isLoggedIn) return null;
    try {
      const res = await fetch(`${API_URL}/api/address/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  // Package, sender, and receiver details are all collected on one combined
  // step, so one handler validates all three before moving to Payment & KYC.
  const handleShipmentDetailsNext = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isLoggedIn) {
      const redirectTarget = typeof window !== 'undefined'
        ? `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`
        : '/login?redirect=/book';
      router.push(redirectTarget);
      return;
    }

    const errors: Record<string, string> = {};
    if (!category || !categories.some(option => option.code === category)) {
      errors.category = 'Please choose an active product category.';
    }

    // 1. Package & Carrier Specifications
    if (!destinationCountry) {
      errors.destinationCountry = 'Please select a destination country.';
    } else if (isDomesticDestination(destinationCountry)) {
      errors.destinationCountry = 'UniEx ships internationally only — please choose a destination outside India.';
    }
    const postalCheck = validatePostalCode(destinationPostal, destinationCountry);
    if (!postalCheck.valid) {
      errors.destinationPostal = postalCheck.message || 'Please enter a valid destination postal / ZIP code format.';
    }
    if (shipmentType !== 'document') {
      if (packageItems.length === 0 || packageItems.some(i => !i.description || i.description.trim().length < 3)) {
        errors.itemDescription = 'Please add all package items with valid descriptions.';
      }
      if (declaredValue <= 0) {
        errors.declaredValue = 'Total declared value must be greater than ₹0.';
      }
      if (declaredValue > 25000) {
        errors.declaredValue = 'Total declared value exceeds ₹25,000 maximum limit.';
      }
    }
    if (!weightPending) {
      if (isMultiBox) {
        if (!multiBoxes || multiBoxes.length === 0) {
          errors.actualWeight = 'At least one carton is required.';
        } else {
          for (let i = 0; i < multiBoxes.length; i++) {
            const b = multiBoxes[i];
            const w = typeof b.actual_weight === 'number' ? b.actual_weight : parseFloat(String(b.actual_weight));
            if (!w || isNaN(w) || w <= 0) {
              errors.actualWeight = `Carton #${i + 1} must have a valid actual weight (> 0 kg).`;
              break;
            }
          }
          if (!errors.actualWeight && (totalActualWeight < 0.1 || totalActualWeight > 100)) {
            errors.actualWeight = 'Total shipment weight must be between 0.1 kg and 100 kg.';
          }
        }
      } else {
        if (!actualWeight || actualWeight < 0.1 || actualWeight > 30) {
          errors.actualWeight = 'Weight must be between 0.1 kg and 30 kg.';
        }
      }
    }
    if (!selectedCourier) {
      errors.selectedCourier = 'Please select a shipping service to continue.';
    }

    // 2. Sender Details (India Origin) — skipped for Quick Booking (Option 2),
    // where pickup details are filled in later by Ops after a confirmation call.
    if (!senderAddressPending) {
      if (!sender.full_name || sender.full_name.trim().length < 2) {
        errors.sender_full_name = 'Sender full name is mandatory (min 2 characters).';
      } else if (!/^[a-zA-Z\s.]{2,60}$/.test(sender.full_name.trim())) {
        errors.sender_full_name = 'Sender name can only contain letters, spaces, and periods.';
      }

      const phoneCheck = validateIndianPhone(sender.phone);
      if (!phoneCheck.valid) {
        errors.sender_phone = phoneCheck.message!;
      }

      const emailCheck = validateEmail(sender.email, false);
      if (!emailCheck.valid) {
        errors.sender_email = emailCheck.message!;
      }

      if (!sender.pincode || !/^[1-9]\d{5}$/.test(sender.pincode.trim())) {
        errors.sender_pincode = 'Valid 6-digit Indian pickup PIN code is required.';
      }

      if (!sender.address1 || sender.address1.trim().length < 5) {
        errors.sender_address1 = 'Pickup Address Line 1 is required (min 5 characters).';
      }

      const cityCheck = validateIndianCity(sender.city);
      if (!cityCheck.valid) {
        errors.sender_city = cityCheck.message!;
      }

      const stateCheck = validateIndianState(sender.state);
      if (!stateCheck.valid) {
        errors.sender_state = stateCheck.message!;
      } else if (stateCheck.canonical && stateCheck.canonical !== sender.state) {
        // Accept loose spelling/casing ("tamilnadu", "TN") but store the
        // canonical name so downstream data stays consistent.
        setSender(prev => ({ ...prev, state: stateCheck.canonical! }));
      }
    }

    if (!sender.pickup_date) {
      errors.sender_pickup_date = 'Please select a doorstep pickup date.';
    }

    // 3. Receiver Details (International Destination) — skipped for Quick
    // Booking (Option 2), where Ops fills the recipient in after a call.
    // The destination postal code is already validated above, so there's
    // nothing left to check in that case.
    if (!receiverAddressPending) {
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
        errors.receiver_state = 'Destination State / Province / District is required.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Some required information is missing. Please check the fields marked in red and fill them in, then tap Continue.');
      return;
    }

    // Verify addresses via backend service before advancing to Review.
    // We run both in parallel and surface any unverifiable address inline here
    // in Step 1, rather than letting the user reach Payment & KYC to find out.
    // If the external service itself errors (network down, API limit) we let
    // the user proceed — the backend will re-validate on shipment creation.
    setValidatingAddress(true);
    try {
      const calls: Promise<{ type: string; result: { is_valid: boolean; message: string } | null }>[] = [];

      if (!senderAddressPending && sender.address1 && sender.city) {
        calls.push(
          validateAddressViaAPI({
            address_line1: sender.address1,
            address_line2: sender.address2 || undefined,
            city: sender.city,
            state: sender.state,
            postal_code: sender.pincode,
            country: 'India',
          }).then(result => ({ type: 'sender', result }))
        );
      }

      if (!receiverAddressPending && receiver.address && receiver.city) {
        calls.push(
          validateAddressViaAPI({
            address_line1: receiver.address,
            city: receiver.city,
            state: receiver.state,
            postal_code: destinationPostal || receiver.postal_code,
            country: destinationCountry,
          }).then(result => ({ type: 'receiver', result }))
        );
      }

      const results = await Promise.all(calls);
      const addressErrors: Record<string, string> = {};

      for (const { type, result } of results) {
        if (result && !result.is_valid) {
          if (type === 'sender') {
            addressErrors.sender_address1 = result.message
              ? `Pickup address could not be verified: ${result.message}`
              : 'Pickup address could not be verified. Please check the street address, city, and PIN code.';
          } else {
            addressErrors.receiver_address = result.message
              ? `Delivery address could not be verified: ${result.message}`
              : 'Delivery address could not be verified. Please check the street address, city, and country.';
          }
        }
      }

      if (Object.keys(addressErrors).length > 0) {
        setFieldErrors(addressErrors);
        setError('We could not verify one or more addresses. Please re-check the address fields marked in red and try again.');
        return;
      }
    } catch {
      // Validation service unavailable — proceed without blocking.
    } finally {
      setValidatingAddress(false);
    }

    setError('');
    setFieldErrors({});
    setReceiver(r => ({ ...r, postal_code: destinationPostal }));
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ─── Account Mobile Number (required to book, no OTP needed) ──────────────
  const handleSaveAccountPhone = async () => {
    setPhoneSaveError('');
    if (!validateIndianPhone(accountPhone)) {
      setPhoneSaveError('Enter a valid 10-digit mobile number.');
      return;
    }
    setSavingPhone(true);
    try {
      await usersApi.updateMe({ phone: accountPhone });
      await refreshUser();
    } catch (err: unknown) {
      setPhoneSaveError(errorMessage(err) || 'Failed to save mobile number. Please try again.');
    } finally {
      setSavingPhone(false);
    }
  };

  // ─── Final Pay & Book Submission ───────────────────────────────────────────
  const handlePayAndBook = async () => {
    if (!isLoggedIn) {
      const redirectTarget = typeof window !== 'undefined'
        ? `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`
        : '/login?redirect=/book';
      router.push(redirectTarget);
      return;
    }

    if (!user?.phone) {
      setError('Add a mobile number to your account before booking.');
      return;
    }

    // Never book against a postal code that is incomplete or invalid for the destination country.
    if (destinationPostalStatus.status !== 'valid') {
      setFieldErrors(fe => ({ ...fe, destinationPostal: destinationPostalStatus.message }));
      setError('Enter a valid destination postal / ZIP code before booking.');
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setError('');

    const finalAmount = promoDiscount?.valid ? promoDiscount.final_amount : totalPrice;

    if (paymentMethod === 'WALLET' && (walletBalance === null || walletBalance < finalAmount)) {
      setError(
        walletBalance === null
          ? 'We could not read your wallet balance. Refresh it or choose another payment method.'
          : `Insufficient wallet balance (Available: ₹${walletBalance.toFixed(2)}, Required: ₹${finalAmount.toFixed(2)}). Please top up your wallet or choose another payment method.`,
      );
      setSubmitting(false);
      return;
    }

    try {
      const payload: any = {
        // Sender info (Origin India)
        sender_address_pending: senderAddressPending,
        sender_name: sender.full_name || (senderAddressPending ? (user?.full_name || 'To Be Filled by Admin/Ops') : ''),
        sender_phone: sender.phone || (senderAddressPending ? (user?.phone || '') : ''),
        sender_email: sender.email || (senderAddressPending ? (user?.email || undefined) : undefined),
        sender_address: sender.address1
          ? sender.address1 + (sender.address2 ? `, ${sender.address2}` : '')
          : (senderAddressPending ? 'Address details pending - to be updated by operations' : ''),
        sender_city: sender.city || (senderAddressPending ? '' : ''),
        sender_state: sender.state || sender.city || (senderAddressPending ? '' : ''),
        sender_pincode: sender.pincode || (senderAddressPending ? undefined : ''),
        sender_lat: sender.lat,
        sender_lng: sender.lng,
        pickup_date: sender.pickup_date,
        pickup_slot: sender.pickup_slot,

        // Receiver info (Destination Country)
        receiver_address_pending: receiverAddressPending,
        receiver_name: receiver.full_name || (receiverAddressPending ? 'To Be Filled by Admin/Ops' : ''),
        receiver_phone: receiver.phone || (receiverAddressPending ? '' : ''),
        receiver_email: receiver.email || undefined,
        receiver_address: receiver.address || (receiverAddressPending ? 'Address details pending - to be updated by operations' : ''),
        receiver_city: receiver.city || (receiverAddressPending ? '' : ''),
        receiver_state: receiver.state || receiver.city || (receiverAddressPending ? '' : ''),
        receiver_pincode: destinationPostal.trim() || receiver.postal_code || (receiverAddressPending ? undefined : ''),
        receiver_country: destinationCountry,
        receiver_lat: receiver.lat,
        receiver_lng: receiver.lng,

        // Package details & Dimensions
        weight_pending: weightPending,
        actual_weight: weightPending ? undefined : totalActualWeight,
        length: (weightPending || isMultiBox) ? undefined : (typeof lengthCm === 'number' ? lengthCm : (parseFloat(String(lengthCm)) || undefined)),
        width: (weightPending || isMultiBox) ? undefined : (typeof widthCm === 'number' ? widthCm : (parseFloat(String(widthCm)) || undefined)),
        height: (weightPending || isMultiBox) ? undefined : (typeof heightCm === 'number' ? heightCm : (parseFloat(String(heightCm)) || undefined)),
        boxes: isMultiBox && !weightPending ? multiBoxes.map(b => ({
          length: typeof b.length === 'number' ? b.length : (parseFloat(String(b.length)) || 0),
          width: typeof b.width === 'number' ? b.width : (parseFloat(String(b.width)) || 0),
          height: typeof b.height === 'number' ? b.height : (parseFloat(String(b.height)) || 0),
          actual_weight: typeof b.actual_weight === 'number' ? b.actual_weight : (parseFloat(String(b.actual_weight)) || 0),
        })) : undefined,
        boxes_detail: isMultiBox && !weightPending ? JSON.stringify(multiBoxes.map((b, idx) => ({
          box_no: idx + 1,
          length: typeof b.length === 'number' ? b.length : (parseFloat(String(b.length)) || 0),
          width: typeof b.width === 'number' ? b.width : (parseFloat(String(b.width)) || 0),
          height: typeof b.height === 'number' ? b.height : (parseFloat(String(b.height)) || 0),
          actual_weight: typeof b.actual_weight === 'number' ? b.actual_weight : (parseFloat(String(b.actual_weight)) || 0),
          volumetric_weight: Math.round((((typeof b.length === 'number' ? b.length : (parseFloat(String(b.length)) || 0)) * (typeof b.width === 'number' ? b.width : (parseFloat(String(b.width)) || 0)) * (typeof b.height === 'number' ? b.height : (parseFloat(String(b.height)) || 0))) / 5000) * 100) / 100,
        }))) : undefined,
        category: category,
        item_description: shipmentType === 'document' ? 'Documents' : itemDescription,
        declared_value: shipmentType === 'document' ? 0 : (typeof declaredValue === 'number' ? declaredValue : 1000),

        // Carrier & Pricing selection
        courier_name: selectedCourier || 'Standard Air',
        service_name: selectedService || selectedCourier || 'Standard Air',
        service_tier: selectedTier || undefined,
        carrier_code: (selectedVendorCode && !isPlatformOrTier(selectedVendorCode)) ? selectedVendorCode : undefined,
        coupon_code: promoDiscount?.valid ? promoDiscount.code : undefined,
        payment_mode: paymentMethod === 'CASH' ? 'cash_on_pickup' : paymentMethod === 'WALLET' ? 'wallet' : 'prepaid_online',
      };

      if (!bookingAttemptKeyRef.current) {
        bookingAttemptKeyRef.current = safeRandomUUID();
      }
      const data = await shipmentsApi.create(payload, bookingAttemptKeyRef.current);

      // Track GTM Booking event safely
      try {
        if (typeof window !== 'undefined') {
          (window as any).dataLayer = (window as any).dataLayer || [];
          (window as any).dataLayer.push({
            event: 'booking_created',
            shipment_id: data.id,
            booking_number: data.booking_number,
            courier: selectedCourier,
            value: finalAmount,
            currency: 'INR',
          });
        }
      } catch (gtmErr) {
        console.warn('GTM tracking error:', gtmErr);
      }

      // Attempt finished: the next confirm is a new booking.
      bookingAttemptKeyRef.current = null;

      // Clear local storage draft upon successful booking initiation
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch { }

      const confirmationUrl = `/confirmation?booking=${data.booking_number}&shipment_id=${data.id}&courier=${encodeURIComponent(selectedCourier || '')}&country=${encodeURIComponent(destinationCountry)}&total=${finalAmount.toFixed(2)}`;

      if (paymentMethod === 'WALLET') {
        // The booking exists now; take payment from the wallet. If that fails the
        // customer is sent to the pay page, which offers the wallet again plus
        // card / UPI, so the booking is never left stranded.
        let walletPaid = false;
        try {
          const res = await walletApi.payWithWallet(data.id, finalAmount, `wallet-pay-${data.id}`);
          walletPaid = res?.payment_status === 'paid';
        } catch (err) {
          console.warn('Wallet pay failed:', err);
        }
        router.push(walletPaid ? confirmationUrl : `/pay/${data.id}?wallet_failed=1`);
      } else if (paymentMethod === 'CASH') {
        router.push(confirmationUrl);
      } else {
        // Forward to secure payment gateway for online / UPI payment.
        router.push(`/pay/${data.id}`);
      }
    } catch (e: unknown) {
      setError(errorMessage(e) || 'Booking creation failed. Please check form fields or compliance status.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-brand" />
          <p className="text-sm text-gray-500 font-normal">Loading booking portal…</p>
        </div>
      </div>
    );
  }
  if (!isLoggedIn) return null;

  return (
    <div className="min-h-screen bg-[#F7F9F7] pb-8">
      <WhatsAppButton />
      <StepBar currentStep={step} onSelectStep={(s) => setStep(s)} />

      <div className="max-w-[1720px] mx-auto px-3 sm:px-4 lg:px-5 py-4">

        {/* Draft Restored Notification Banner */}
        {draftRestored && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mb-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 flex items-center justify-between shadow-2xs">
            <div className="flex items-center gap-2 text-xs font-medium">
              <CheckCircle2 size={14} className="text-brand shrink-0" />
              <span>Draft booking automatically restored from your session.</span>
            </div>
            <button
              type="button"
              onClick={handleResetDraft}
              className="text-xs font-medium text-gray-600 hover:text-red-700 underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} /> Reset Form
            </button>
          </motion.div>
        )}

        {error && (
          <div className="mb-3 bg-red-50 border-2 border-red-200 text-red-800 rounded-lg p-3 text-xs font-medium flex items-start gap-2.5 shadow-2xs animate-shake">
            <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
            <div>{error}</div>
          </div>
        )}

        {step === 1 ? (
          <div key="step1" className="space-y-3">

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-3.5 xl:gap-4 items-stretch">

                    {/* Column 1: Sender & Pickup Details (India Origin) */}
                    <SectionCard
                      title="1. Sender & Pickup Details (India)"
                      subtitle="Collection address, contact & pickup time slot."
                      icon={User}
                    >
                      <div className="space-y-3.5">

                        {/* Combined Booking Mode Selector — one choice covers BOTH pickup (sender) and delivery (receiver) details */}
                        <div className="space-y-2 mb-2">
                          <label className={LABEL}>Choose Booking Option</label>
                          <div className="flex bg-gray-100 p-1 rounded-lg gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(false);
                                setReceiverAddressPending(false);
                                setWeightPending(false);
                                setFieldErrors({});
                              }}
                              className={`flex-1 text-sm font-bold py-2.5 px-3.5 rounded-lg transition-all ${!senderAddressPending ? 'bg-white text-ink shadow-sm' : 'text-gray-600 hover:text-ink cursor-pointer'}`}
                            >
                              I know all details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(true);
                                setReceiverAddressPending(true);
                                setFieldErrors({});
                              }}
                              className={`flex-1 text-sm font-bold py-2.5 px-3 rounded-lg transition-all flex justify-center items-center gap-1.5 ${senderAddressPending ? 'bg-amber-500 text-white shadow-sm' : 'text-gray-600 hover:text-ink cursor-pointer'}`}
                            >
                              Our team will call me
                            </button>
                          </div>
                        </div>

                        {senderAddressPending && (
                          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2 shadow-2xs">
                            <div className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                              <Sparkles size={16} className="text-amber-600 shrink-0" />
                              <span>Easy! Here's what you need to fill:</span>
                            </div>
                            <ul className="space-y-1.5 text-xs font-semibold text-amber-900 leading-relaxed">
                              <li className="flex items-start gap-1.5">
                                <CheckCircle2 size={13} className="text-amber-600 shrink-0 mt-0.5" />
                                <span><strong>Your area PIN code</strong> — so we know where to come for pickup</span>
                              </li>
                              <li className="flex items-start gap-1.5">
                                <CheckCircle2 size={13} className="text-amber-600 shrink-0 mt-0.5" />
                                <span><strong>Preferred pickup date & time</strong> — when is convenient for you</span>
                              </li>
                              <li className="flex items-start gap-1.5">
                                <CheckCircle2 size={13} className="text-amber-600 shrink-0 mt-0.5" />
                                <span><strong>Package details</strong> — weight and what's inside</span>
                              </li>
                            </ul>
                            <p className="text-[10px] text-amber-700 border-t border-amber-200 pt-2">Our team will call you to confirm the exact pickup address before we come. No need to fill sender or receiver address right now.</p>
                          </div>
                        )}

                        {/* Saved Addresses quick-selector (Sender Only) */}
                        {!senderAddressPending && savedSenderAddresses.length > 0 && (
                          <div className="bg-brand-light/60 border border-brand/20 rounded-lg p-2.5 transition-all">
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="block text-xs font-bold text-brand flex items-center gap-1.5">
                                <Bookmark size={13} /> Saved Sender Addresses
                              </label>
                              {activeSenderFillId && (
                                <span className="text-[11px] font-bold text-brand bg-white px-2.5 py-0.5 rounded-full border border-brand/20 shadow-2xs">
                                  Autofill Active
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {savedSenderAddresses.map(addr => {
                                const isSelected = activeSenderFillId === addr.id;
                                const labelLower = (addr.label || '').toLowerCase();
                                return (
                                  <button
                                    key={addr.id}
                                    type="button"
                                    onClick={() => handleQuickFillSender(addr)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-all shadow-2xs cursor-pointer ${isSelected
                                        ? 'bg-brand text-white border-brand shadow-xs'
                                        : 'bg-white text-ink hover:bg-white/90 hover:border-brand/40 border-gray-200'
                                      }`}
                                  >
                                    {labelLower.includes('home') ? (
                                      <Home size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                    ) : labelLower.includes('office') ? (
                                      <Briefcase size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                    ) : labelLower.includes('warehouse') || labelLower.includes('hub') ? (
                                      <Building size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                    ) : (
                                      <MapPin size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                    )}
                                    <span>{addr.label || 'Saved'}</span>
                                    {addr.city && (
                                      <span className={`text-[10px] font-normal ${isSelected ? 'text-white/80' : 'text-gray-400'}`}>
                                        ({addr.city})
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Sender Full Name */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <label className={LABEL}>Sender Name *</label>
                          <input
                            required={!senderAddressPending}
                            value={sender.full_name}
                            onChange={e => setS('full_name', e.target.value)}
                            onBlur={() => handleFieldBlur('sender_full_name')}
                            className={fieldErrors.sender_full_name ? INPUT_ERROR : INPUT_VALID}
                            placeholder="Your name or Company name"
                          />
                          {fieldErrors.sender_full_name && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_full_name}
                            </p>
                          )}
                        </div>

                        {/* Indian Mobile */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <label className={LABEL}>Mobile Number (10-Digit) *</label>
                          <div className="flex shadow-2xs rounded-lg overflow-hidden">
                            <span className="border-2 border-r-0 border-hairline bg-brand-light px-2.5 py-2 text-xs rounded-l-xl text-brand font-semibold shrink-0">+91</span>
                            <input
                              required={!senderAddressPending}
                              maxLength={10}
                              value={cleanIndianMobile(sender.phone)}
                              onChange={e => setS('phone', cleanIndianMobile(e.target.value))}
                              onBlur={() => handleFieldBlur('sender_phone')}
                              className={`flex-1 min-w-0 border-2 rounded-r-xl px-3 py-2 text-xs sm:text-sm font-medium bg-[#F9FBF9] focus:bg-white focus:outline-none ${fieldErrors.sender_phone ? 'border-red-400 bg-red-50/20 text-red-950 focus:border-red-500' : 'border-hairline focus:ring-2 focus:ring-brand-light focus:border-brand'
                                }`}
                              placeholder="9840123456"
                            />
                          </div>
                          {fieldErrors.sender_phone && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_phone}
                            </p>
                          )}
                        </div>

                        {/* Sender Email */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <label className={LABEL}>Email Address</label>
                          <input
                            type="email"
                            value={sender.email}
                            onChange={e => setS('email', e.target.value)}
                            onBlur={() => handleFieldBlur('sender_email')}
                            className={fieldErrors.sender_email ? INPUT_ERROR : INPUT_VALID}
                            placeholder="sender@example.com"
                          />
                          {fieldErrors.sender_email && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_email}
                            </p>
                          )}
                        </div>

                        {/* Pickup PIN Code */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className={LABEL}>Pickup PIN (6 Digits) *</label>
                            {pincodeLoading && (
                              <span className="text-[10px] font-medium text-brand flex items-center gap-1 animate-pulse">
                                <Loader2 size={10} className="animate-spin" /> Resolving…
                              </span>
                            )}
                          </div>
                          <input
                            required={!senderAddressPending}
                            maxLength={6}
                            value={sender.pincode}
                            onChange={e => handleSenderPincodeChange(e.target.value)}
                            className={`font-mono ${fieldErrors.sender_pincode ? INPUT_ERROR : INPUT_VALID}`}
                            placeholder="e.g. 600294"
                          />
                          {fieldErrors.sender_pincode && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_pincode}
                            </p>
                          )}
                          {pincodeResolvedMsg && !pincodeLoading && (
                            <p className="text-[10px] text-brand font-medium mt-1 flex items-center gap-1 bg-brand-light px-2 py-0.5 rounded-md border border-brand/20 w-fit">
                              <CheckCircle2 size={11} /> {pincodeResolvedMsg.replace(/^✓\s*/, '')}
                            </p>
                          )}
                        </div>

                        {/* Pickup Address Line 1 */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <div className="flex items-center justify-between mb-1">
                            <label className={LABEL}>Pickup Address Line 1 *</label>
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof window === 'undefined' || !navigator.geolocation) {
                                  setError('Geolocation is not supported by your browser.');
                                  return;
                                }
                                navigator.geolocation.getCurrentPosition(
                                  async (pos) => {
                                    const { latitude: lat, longitude: lng } = pos.coords;
                                    setS('lat', lat);
                                    setS('lng', lng);
                                    try {
                                      const resp = await fetch(
                                        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`,
                                        { headers: { 'User-Agent': 'UniEx-Portal/1.0' } }
                                      );
                                      if (!resp.ok) throw new Error('Lookup failed');
                                      const geo = await resp.json();
                                      const addr = geo.address || {};
                                      const road = addr.road || addr.pedestrian || addr.footway || '';
                                      const houseNumber = addr.house_number ? `${addr.house_number}, ` : '';
                                      const address1 = `${houseNumber}${road}`.trim();
                                      const city = addr.city || addr.town || addr.village || addr.county || '';
                                      const state = addr.state || '';
                                      const pincode = addr.postcode || '';
                                      if (address1) setS('address1', address1);
                                      if (city) setS('city', city);
                                      if (state) setS('state', state);
                                      if (pincode) setS('pincode', pincode);
                                    } catch {
                                      // Coords stored; address fields stay as typed by user.
                                    }
                                  },
                                  (err) => {
                                    const msgs: Record<number, string> = {
                                      1: 'Location permission denied. Please allow location access in your browser settings.',
                                      2: 'Location unavailable. Please enter your address manually.',
                                      3: 'Location request timed out. Please try again.',
                                    };
                                    setError(msgs[err.code] || 'Could not detect your location.');
                                  },
                                  { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                                );
                              }}
                              className="text-[11px] text-brand font-semibold flex items-center gap-1 hover:underline cursor-pointer shrink-0"
                            >
                              <Navigation size={11} /> GPS Pin
                            </button>
                          </div>
                          <input
                            required={!senderAddressPending}
                            value={sender.address1}
                            onChange={e => setS('address1', e.target.value)}
                            onBlur={() => handleFieldBlur('sender_address1')}
                            className={fieldErrors.sender_address1 ? INPUT_ERROR : INPUT_VALID}
                            placeholder="Door / Building No, Street Name"
                          />
                          {fieldErrors.sender_address1 && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_address1}
                            </p>
                          )}
                        </div>

                        {/* Pickup Address Line 2 */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <label className={LABEL}>Address Line 2 (optional)</label>
                          <input
                            value={sender.address2}
                            onChange={e => setS('address2', e.target.value)}
                            className={INPUT_VALID}
                            placeholder="Area, Landmark, Nearby Location"
                          />
                        </div>

                        {/* City / District */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <div className="flex items-center justify-between mb-1">
                            <label className={LABEL}>City / District (Locked by PIN) *</label>
                            {Boolean(pincodeResolvedMsg && sender.city) && (
                              <span className="text-[10px] text-brand font-medium flex items-center gap-1 bg-brand-light px-1.5 py-0.5 rounded border border-brand/20 shrink-0">
                                <Lock size={10} /> Auto-Locked
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              required={!senderAddressPending}
                              value={sender.city}
                              readOnly={Boolean(pincodeResolvedMsg && sender.city)}
                              onChange={e => setS('city', e.target.value)}
                              onBlur={() => handleFieldBlur('sender_city')}
                              className={`${fieldErrors.sender_city ? INPUT_ERROR : INPUT_VALID} ${
                                pincodeResolvedMsg && sender.city ? 'bg-gray-50 text-gray-700 font-medium border-gray-200 cursor-not-allowed pr-8' : ''
                              }`}
                              placeholder="e.g. Chennai"
                            />
                            {Boolean(pincodeResolvedMsg && sender.city) && (
                              <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                            )}
                          </div>
                          {fieldErrors.sender_city && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_city}
                            </p>
                          )}
                        </div>

                        {/* State / UT */}
                        <div className={senderAddressPending ? 'hidden' : ''}>
                          <div className="flex items-center justify-between mb-1">
                            <label className={LABEL}>State / UT (Locked by PIN) *</label>
                            {Boolean(pincodeResolvedMsg && sender.state) && (
                              <span className="text-[10px] text-brand font-medium flex items-center gap-1 bg-brand-light px-1.5 py-0.5 rounded border border-brand/20 shrink-0">
                                <Lock size={10} /> Auto-Locked
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            {Boolean(pincodeResolvedMsg && sender.state) ? (
                              <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-2 border-gray-200 rounded-lg text-xs font-medium text-gray-700">
                                <span>{sender.state}</span>
                                <Lock size={12} className="text-gray-400" />
                              </div>
                            ) : (
                              <select
                                value={sender.state}
                                onChange={e => setS('state', e.target.value)}
                                onBlur={() => handleFieldBlur('sender_state')}
                                className={fieldErrors.sender_state ? INPUT_ERROR : INPUT_VALID}
                                required={!senderAddressPending}
                              >
                                <option value="">Select State / UT</option>
                                {INDIAN_STATES.map(s => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            )}
                          </div>
                          {fieldErrors.sender_state && (
                            <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                              <AlertCircle size={11} /> {fieldErrors.sender_state}
                            </p>
                          )}
                        </div>

                        {/* Save Pickup Address to Saved Addresses */}
                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-lg p-2.5 transition-all ${senderAddressPending ? 'hidden' : ''}`}>
                          <button
                            type="button"
                            onClick={openSaveSenderAddress}
                            className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-brand-dark hover:text-brand cursor-pointer"
                          >
                            <Bookmark size={13} /> Save this address to Address Book
                          </button>
                        </div>

                        {/* Pickup Schedule */}
                        <div className="space-y-3 pt-2.5 border-t border-gray-100">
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
                              <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.sender_pickup_date}</p>
                            )}
                          </div>
                          <div>
                            <label className={LABEL}>Preferred Pickup Window *</label>
                            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                              {TIME_SLOTS.map(slot => (
                                <button
                                  key={slot.label} type="button"
                                  onClick={() => setS('pickup_slot', slot.label)}
                                  className={`py-2 px-1 text-center rounded-lg text-xs font-semibold border-2 transition-all cursor-pointer truncate ${sender.pickup_slot === slot.label
                                      ? 'border-brand bg-brand text-white shadow-2xs'
                                      : 'border-hairline text-ink-soft hover:border-brand bg-[#F9FBF9]'
                                    }`}
                                >
                                  {slot.tag}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                      </div>
                    </SectionCard>

                  {/* Column 2: Receiver & Delivery Destination */}
                  <SectionCard
                    title="2. Receiver & Delivery Destination"
                    subtitle="International delivery address for this shipment."
                    icon={MapPin}
                  >
                    <div className="space-y-3.5">

                      {/* Option 2 Active Notice */}
                      {receiverAddressPending && (
                        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-3 flex items-start gap-2.5">
                          <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-emerald-900">
                              Destination is set — nothing more needed here
                            </p>
                            <p className="text-[11px] text-emerald-800 leading-relaxed">
                              Sending to <strong>{destinationCountry}</strong> {destinationPostal ? `(PIN: ${destinationPostal})` : ''}. Our operations staff will fill in the full receiver address before your package is dispatched.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Saved Addresses quick-selector for Receiver */}
                      {!receiverAddressPending && savedReceiverAddresses.length > 0 && (
                        <div className="bg-brand-light/60 border border-brand/20 rounded-lg p-2.5 transition-all">
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-xs font-bold text-brand flex items-center gap-1.5">
                              <Bookmark size={13} /> Saved Receiver Addresses
                            </label>
                            {activeReceiverFillId && (
                              <span className="text-[11px] font-bold text-brand bg-white px-2.5 py-0.5 rounded-full border border-brand/20 shadow-2xs">
                                Autofill Active
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {savedReceiverAddresses.map(addr => {
                              const isSelected = activeReceiverFillId === addr.id;
                              const labelLower = (addr.label || '').toLowerCase();
                              return (
                                <button
                                  key={addr.id}
                                  type="button"
                                  onClick={() => handleQuickFillReceiver(addr)}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-all shadow-2xs cursor-pointer ${isSelected
                                      ? 'bg-brand text-white border-brand shadow-xs'
                                      : 'bg-white text-ink hover:bg-white/90 hover:border-brand/40 border-gray-200'
                                    }`}
                                >
                                  {labelLower.includes('home') ? (
                                    <Home size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('office') ? (
                                    <Briefcase size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : labelLower.includes('warehouse') || labelLower.includes('hub') ? (
                                    <Building size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                  ) : (
                                    <Globe size={11} className={isSelected ? 'text-white' : 'text-brand'} />
                                  )}
                                  <span>{addr.label || 'Recipient'}</span>
                                  {addr.city && (
                                    <span className={`text-[10px] font-normal ${isSelected ? 'text-white/80' : 'text-gray-400'}`}>
                                      ({addr.city})
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Recipient Detailed Fields (Conditional Requirement) */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>
                          Receiver / Consignee Full Name {receiverAddressPending ? '(Optional - Ops will fill if empty)' : '*'}
                        </label>
                        <input
                          required={!receiverAddressPending}
                          value={receiver.full_name}
                          onChange={e => setR('full_name', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_full_name')}
                          className={fieldErrors.receiver_full_name ? INPUT_ERROR : INPUT_VALID}
                          placeholder={receiverAddressPending ? "Recipient legal name (optional for quick booking)" : "Recipient's legal full name (as on identity doc)"}
                        />
                        {fieldErrors.receiver_full_name && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_full_name}
                          </p>
                        )}
                      </div>

                      {/* Receiver Phone */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>
                          Receiver Phone Number ({COUNTRY_DIAL_CODE[destinationCountry] || 'Intl'}) {receiverAddressPending ? '(Optional)' : '*'}
                        </label>
                        <input
                          required={!receiverAddressPending}
                          type="tel"
                          value={receiver.phone}
                          onChange={e => setR('phone', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_phone')}
                          className={fieldErrors.receiver_phone ? INPUT_ERROR : INPUT_VALID}
                          placeholder={`${COUNTRY_DIAL_CODE[destinationCountry] || '+1'} 555 123 4567`}
                        />
                        {fieldErrors.receiver_phone && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_phone}
                          </p>
                        )}
                      </div>

                      {/* Receiver Email */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>Receiver Email (Delivery Alerts)</label>
                        <input
                          type="email"
                          value={receiver.email}
                          onChange={e => setR('email', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_email')}
                          className={fieldErrors.receiver_email ? INPUT_ERROR : INPUT_VALID}
                          placeholder="recipient@example.com"
                        />
                        {fieldErrors.receiver_email && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_email}
                          </p>
                        )}
                      </div>

                      {/* Delivery Street Address */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>
                          Delivery Street Address {receiverAddressPending ? '(Optional - Ops will fill if empty)' : '*'}
                        </label>
                        <input
                          required={!receiverAddressPending}
                          value={receiver.address}
                          onChange={e => setR('address', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_address')}
                          className={fieldErrors.receiver_address ? INPUT_ERROR : INPUT_VALID}
                          placeholder={receiverAddressPending ? "Street address (optional for quick booking)" : "Building / Suite / Apt, Street Name"}
                        />
                        {fieldErrors.receiver_address && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_address}
                          </p>
                        )}
                      </div>

                      {/* Destination City */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>
                          Destination City {receiverAddressPending ? '(Optional)' : '*'}
                        </label>
                        <input
                          required={!receiverAddressPending}
                          value={receiver.city}
                          onChange={e => setR('city', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_city')}
                          className={fieldErrors.receiver_city ? INPUT_ERROR : INPUT_VALID}
                          placeholder="e.g. New York, London, Dubai"
                        />
                        {fieldErrors.receiver_city && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_city}
                          </p>
                        )}
                      </div>

                      {/* State / Province */}
                      <div className={receiverAddressPending ? 'hidden' : ''}>
                        <label className={LABEL}>
                          State / Province / Region {receiverAddressPending ? '(Optional)' : '*'}
                        </label>
                        <input
                          required={!receiverAddressPending}
                          value={receiver.state}
                          onChange={e => setR('state', e.target.value)}
                          onBlur={() => handleFieldBlur('receiver_state')}
                          className={fieldErrors.receiver_state ? INPUT_ERROR : INPUT_VALID}
                          placeholder="e.g. California, Ontario, Greater London"
                        />
                        {fieldErrors.receiver_state && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                            <AlertCircle size={11} /> {fieldErrors.receiver_state}
                          </p>
                        )}
                      </div>

                      {/* Destination Country (locked — set in Package Specs) & editable Postal Code */}
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL}>Destination Country (Locked)</label>
                          <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border-2 border-gray-200 rounded-lg text-sm font-semibold text-gray-800">
                            <span>{destinationCountry}</span>
                            <Lock size={14} className="text-gray-400" />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="receiver-postal-code" className={LABEL}>Postal Code / ZIP *</label>
                            {destLocationLoading && (
                              <span className="text-[10px] font-medium text-brand flex items-center gap-1 animate-pulse">
                                <Loader2 size={10} className="animate-spin" /> Resolving…
                              </span>
                            )}
                          </div>
                          <input
                            id="receiver-postal-code"
                            data-testid="receiver-postal-code"
                            type="text"
                            required
                            autoComplete="postal-code"
                            value={destinationPostal}
                            onChange={e => handleDestinationPostalChange(e.target.value)}
                            onBlur={() => handleFieldBlur('receiver_postal_code')}
                            aria-invalid={destinationPostalStatus.status === 'invalid' || Boolean(fieldErrors.destinationPostal || fieldErrors.receiver_postal_code)}
                            aria-describedby="receiver-postal-feedback"
                            className={`${fieldErrors.destinationPostal || fieldErrors.receiver_postal_code || destinationPostalStatus.status === 'invalid' ? INPUT_ERROR : INPUT_VALID} font-mono`}
                            placeholder="e.g. 90210, SW1A 1AA"
                          />
                          <div id="receiver-postal-feedback" aria-live="polite">
                            {(fieldErrors.destinationPostal || fieldErrors.receiver_postal_code || destinationPostalStatus.status === 'invalid') && (
                              <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                                <AlertCircle size={11} /> {fieldErrors.destinationPostal || fieldErrors.receiver_postal_code || destinationPostalStatus.message}
                              </p>
                            )}
                            {!fieldErrors.destinationPostal && destinationPostalStatus.status === 'incomplete' && (
                              <p className="text-[11px] text-amber-700 font-medium mt-1">{destinationPostalStatus.message}</p>
                            )}
                            {destinationPostalStatus.status === 'valid' && !destLocationLoading && destLocationMsg && (
                              <p className={`text-xs font-semibold mt-1.5 flex items-center gap-1.5 px-2.5 py-1 rounded-md border w-fit ${
                                destLocationType === 'success'
                                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                  : 'text-amber-850 bg-amber-50 border-amber-200'
                              }`}>
                                {destLocationType === 'success' ? <CheckCircle2 size={13} className="shrink-0" /> : <AlertCircle size={13} className="shrink-0" />}
                                <span>{destLocationMsg.replace(/^✓\s*/, '')}</span>
                              </p>
                            )}
                            {destinationPostalStatus.status === 'valid' && !destLocationMsg && !destLocationLoading && (
                              <p className="text-[11px] text-emerald-700 font-medium mt-1">Postal code format is valid.</p>
                            )}
                            {destAddressNote && <p className="text-[11px] text-gray-600 font-medium mt-1">{destAddressNote}</p>}
                          </div>
                          <p className="text-xs text-gray-500 mt-1 font-medium">Changing it refreshes the city / state suggestion and the rates. City and state you have typed are kept.</p>
                        </div>
                      </div>

                      {/* Save Recipient Address */}
                      {!receiverAddressPending && (
                        <div className="bg-[#F6FAF6] border border-brand/20 rounded-lg p-2.5 transition-all">
                          <button
                            type="button"
                            onClick={openSaveReceiverAddress}
                            className="w-full flex items-center justify-center gap-1.5 text-xs font-bold text-brand-dark hover:text-brand cursor-pointer"
                          >
                            <Bookmark size={13} /> Save recipient to Address Book
                          </button>
                        </div>
                      )}

                      {/* Customs Manifest Notice */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-lg p-2.5 flex items-start gap-2 text-xs text-gray-700">
                        <FileText size={15} className="text-brand shrink-0 mt-0.5" />
                        <div className="flex-1 text-[11px]">
                          <span className="font-semibold text-ink mr-1.5">Customs Clearance Manifest:</span>
                          <span className="text-ink-soft">
                            {receiverAddressPending
                              ? 'Destination customs documents will be updated once Admin/Ops completes recipient address details.'
                              : 'Performa invoice & airway declarations are automatically generated upon booking.'}
                          </span>
                        </div>
                      </div>

                    </div>
                  </SectionCard>

              {/* Column 3: Package/Carrier Specs stacked with the live rate calculator */}
              <div className="space-y-3">
                    {/* Column 3: Package & Carrier Specifications */}
                    <SectionCard
                      title="3. Package & Carrier Specifications"
                      subtitle="Destination, category, dimensions & courier tier."
                      icon={Package}
                    >
                      <div className="space-y-3.5">

                        {/* Route Selection & Mandatory ZIP Verification */}
                        <div className="space-y-2.5 bg-[#F9FBF9] p-3 rounded-lg border border-gray-100">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className={LABEL}>Origin</label>
                              <div className="flex items-center gap-1.5 px-2.5 py-2 bg-white border-2 border-gray-200 rounded-lg text-xs font-semibold text-gray-800">
                                <IndiaFlagIcon className="w-4 h-2.5 rounded-xs shadow-2xs shrink-0" /> <span>India</span>
                              </div>
                            </div>
                            <div>
                              <label className={LABEL}>Destination *</label>
                              <select
                                value={destinationCountry}
                                onChange={e => setDestinationCountry(e.target.value)}
                                className={fieldErrors.destinationCountry ? INPUT_ERROR : INPUT_VALID}
                                required
                              >
                                <optgroup label="Recommended">
                                  {RECOMMENDED_COUNTRIES.map(c => (
                                    <option key={`rec-${c}`} value={c}>{c}</option>
                                  ))}
                                </optgroup>
                                <optgroup label="All countries">
                                  {BOOKING_COUNTRIES.filter(c => !RECOMMENDED_COUNTRIES.includes(c)).map(c => (
                                    <option key={`all-${c}`} value={c}>{c}</option>
                                  ))}
                                </optgroup>
                              </select>
                              {fieldErrors.destinationCountry && <p className="text-[11px] text-red-600 font-medium mt-1">{fieldErrors.destinationCountry}</p>}
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className={LABEL}>Dest. ZIP / Postal *</label>
                              {destLocationLoading && (
                                <span className="text-[10px] font-medium text-brand flex items-center gap-1 animate-pulse">
                                  <Loader2 size={10} className="animate-spin" /> Resolving…
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              required
                              value={destinationPostal}
                              onChange={e => handleDestinationPostalChange(e.target.value)}
                              placeholder="e.g. 90210"
                              aria-invalid={destinationPostalStatus.status === 'invalid' || Boolean(fieldErrors.destinationPostal)}
                              className={fieldErrors.destinationPostal || destinationPostalStatus.status === 'invalid' ? INPUT_ERROR : INPUT_VALID}
                            />
                            {(fieldErrors.destinationPostal || destinationPostalStatus.status === 'invalid') && (
                              <p className="text-[11px] text-red-600 font-medium mt-1 flex items-center gap-1">
                                <AlertCircle size={11} /> {fieldErrors.destinationPostal || destinationPostalStatus.message}
                              </p>
                            )}
                            {!fieldErrors.destinationPostal && destinationPostalStatus.status === 'incomplete' && (
                              <p className="text-[11px] text-amber-700 font-medium mt-1">{destinationPostalStatus.message}</p>
                            )}
                            {destLocationMsg && !destLocationLoading && (
                              <p className={`text-[10px] font-medium mt-1 flex items-center gap-1 px-2 py-0.5 rounded-md border w-fit ${
                                destLocationType === 'success'
                                  ? 'text-brand bg-brand-light border-brand/20'
                                  : 'text-amber-800 bg-amber-50 border-amber-300'
                              }`}>
                                {destLocationType === 'success' ? (
                                  <CheckCircle2 size={11} className="text-brand shrink-0" />
                                ) : (
                                  <AlertCircle size={11} className="text-amber-600 shrink-0" />
                                )}
                                <span>{destLocationMsg.replace(/^✓\s*/, '')}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Postal Code & Remote Area Status Banner */}
                        {destinationPostal && (
                          <div className={`p-2.5 rounded-lg text-xs font-medium flex items-center justify-between border ${isRemote
                              ? 'bg-[var(--brand-light)] border-[var(--brand-tint-border)] text-[var(--brand-dark)]'
                              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            }`}>
                            <div className="flex items-center gap-1.5 min-w-0">
                              {isRemote ? <AlertTriangle size={14} className="text-[var(--brand-dark)] shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
                              <span className="truncate">
                                {postalStatusMsg ? postalStatusMsg.replace(' (NON-REMOTE)', '') : (isRemote ? `Remote Area Detected (+₹${remoteSurcharge.toLocaleString('en-IN')} Surcharge)` : 'Standard Serviceable Area')}
                                {destLocationMsg ? ` • ${destLocationMsg.replace(/^✓\s*(Verified:\s*)?/, '')}` : ''}
                              </span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-semibold shrink-0 ${isRemote ? 'bg-[var(--brand-light)] text-[var(--brand-dark)]' : 'bg-emerald-200 text-emerald-900'
                              }`}>
                              {isRemote ? 'REMOTE ZONE' : 'VERIFIED ZIP'}
                            </span>
                          </div>
                        )}

                        {/* Shipment Type Toggle */}
                        <div>
                          <label className={LABEL}>What are you shipping? *</label>
                          <div className="grid grid-cols-2 gap-2.5">
                            {([
                              { type: 'parcel' as const, label: 'Goods / Parcel', icon: Package, desc: 'Products, samples, gifts' },
                              { type: 'document' as const, label: 'Documents', icon: FileText, desc: 'Letters, contracts, certificates' },
                            ] as const).map(opt => {
                              const IconComponent = opt.icon;
                              const isSelected = shipmentType === opt.type;
                              return (
                                <button
                                  key={opt.type}
                                  type="button"
                                  onClick={() => {
                                    setShipmentType(opt.type);
                                    let nextCategory = category;
                                    if (opt.type === 'document') {
                                      const documentCategory = categories.find(c => /document/i.test(`${c.code} ${c.label}`));
                                      if (documentCategory) nextCategory = documentCategory.code;
                                    } else if (categories.find(c => c.code === category && /document/i.test(`${c.code} ${c.label}`))) {
                                      const parcelCategory = categories.find(c => !/document/i.test(`${c.code} ${c.label}`));
                                      if (parcelCategory) nextCategory = parcelCategory.code;
                                    }
                                    if (nextCategory !== category) {
                                      setCategory(nextCategory);
                                      setCarrierOptions([]);
                                      setSelectedCourier('');
                                      setSelectedService('');
                                      setSelectedTier('');
                                      setSelectedVendorCode('');
                                      setTotalPrice(0);
                                      setDays('');
                                    }
                                  }}
                                  className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl border-2 text-center transition-all ${
                                    isSelected
                                      ? 'border-brand bg-brand-light/60 shadow-2xs ring-1 ring-emerald-500/20'
                                      : 'border-gray-200 bg-white hover:border-gray-300'
                                  }`}
                                >
                                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                                    isSelected ? 'bg-brand/10 text-brand' : 'bg-gray-100 text-gray-500'
                                  }`}>
                                    <IconComponent size={18} strokeWidth={2.2} />
                                  </div>
                                  <span className={`text-sm font-bold ${isSelected ? 'text-brand' : 'text-ink'}`}>{opt.label}</span>
                                  <span className="text-xs font-medium text-ink-soft">{opt.desc}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Category Dropdown — hidden for documents */}
                        {shipmentType === 'parcel' && (
                        <div>
                          <label className={LABEL}>1. Product Category *</label>
                          <select
                            value={category}
                            onChange={e => {
                              setCategory(e.target.value);
                              setSelectedCourier('');
                              setSelectedService('');
                              setSelectedTier('');
                              setSelectedVendorCode('');
                              setCarrierOptions([]);
                              setTotalPrice(0);
                              setDays('');
                            }}
                            className={INPUT_VALID}
                            required
                            disabled={categoriesLoading || categories.length === 0}
                          >
                            {categoriesLoading && <option value="">Loading categories…</option>}
                            {!categoriesLoading && categories.length === 0 && <option value="">No active categories available</option>}
                            {categories.map(cat => (
                              <option key={cat.code} value={cat.code}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        )}

                        {/* Customs guidance for international shipments */}
                        {destinationCountry && destinationCountry !== 'India' && (
                          <div className="rounded-xl border border-blue-200 bg-blue-50/60 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setCustomsGuideOpen(v => !v)}
                              className="w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-blue-100/40"
                            >
                              <div className="flex items-center gap-2">
                                <Globe size={15} className="text-blue-600 shrink-0" />
                                <span className="text-[11px] font-semibold text-blue-900">International Customs — What you need to know</span>
                              </div>
                              <span className="text-blue-600 text-xs">
                                {customsGuideOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </span>
                            </button>
                            {customsGuideOpen && (
                              <div className="px-3 pb-3 space-y-2.5 text-[11px] text-blue-900">
                                <div className="h-px bg-blue-200 mb-2" />
                                <div className="flex items-start gap-2">
                                  <ClipboardList size={14} className="text-blue-700 shrink-0 mt-0.5" />
                                  <div><span className="font-semibold">Customs declaration required.</span> All commercial shipments must declare the contents and value accurately. Mismatched declarations can cause delays or confiscation.</div>
                                </div>
                                {shipmentType === 'parcel' && (
                                  <div className="flex items-start gap-2">
                                    <Banknote size={14} className="text-blue-700 shrink-0 mt-0.5" />
                                    <div><span className="font-semibold">Declare the true commercial value</span> of goods in INR. Undervaluing to avoid duties is illegal and may result in fines.</div>
                                  </div>
                                )}
                                <div className="flex items-start gap-2">
                                  <Ban size={14} className="text-red-600 shrink-0 mt-0.5" />
                                  <div><span className="font-semibold">Prohibited items</span> include: lithium batteries (standalone), narcotics, firearms, counterfeit goods, and perishable food without phytosanitary certificates. Check destination country regulations before shipping.</div>
                                </div>
                                <div className="flex items-start gap-2">
                                  <Clock size={14} className="text-blue-700 shrink-0 mt-0.5" />
                                  <div><span className="font-semibold">Customs clearance</span> typically adds 1–3 business days. Delays may occur during holidays or if additional duties are assessed at destination.</div>
                                </div>
                                <div className="flex items-start gap-2">
                                  <MessageSquare size={14} className="text-blue-700 shrink-0 mt-0.5" />
                                  <div>Questions? <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer" className="underline font-medium">WhatsApp us</a> or call <span className="font-medium">+91 96008 79666</span> before booking.</div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Weight and Dimensions */}
                        <div className="space-y-1.5">
                          <label className="flex items-start gap-2 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={weightPending}
                              onChange={e => {
                                setWeightPending(e.target.checked);
                                setFieldErrors(fe => { const c = { ...fe }; delete c.actualWeight; return c; });
                              }}
                              className="mt-0.5 accent-amber-600 w-3.5 h-3.5 shrink-0"
                            />
                            <span className="text-xs sm:text-sm font-semibold text-amber-950 leading-snug">
                              I don't know the exact weight/dimensions yet — charge me an advance estimate now, and I'll pay any balance once you weigh the package.
                            </span>
                          </label>

                          {weightPending ? (
                            <div className="flex items-center gap-2 bg-emerald-50/80 border border-emerald-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-emerald-950 font-semibold">
                              <Scale size={15} className="text-emerald-700 shrink-0" />
                              <span>
                                Advance estimate based on <b>{MINIMUM_ESTIMATE_WEIGHT_KG} kg</b> (minimum billable weight). Chargeable: <b>{chargeableWeight} KG</b>
                              </span>
                            </div>
                          ) : (
                            <>
                              {/* Shipment Packaging Mode Switcher */}
                              <div className="flex items-center gap-1.5 p-1 bg-gray-100 rounded-lg">
                                <button
                                  type="button"
                                  onClick={() => handleToggleMultiBox(false)}
                                  className={`flex-1 py-1.5 px-3 text-xs sm:text-sm font-bold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                                    !isMultiBox
                                      ? 'bg-white text-gray-900 shadow-xs'
                                      : 'text-gray-500 hover:text-gray-800'
                                  }`}
                                >
                                  <Package size={14} className={!isMultiBox ? 'text-brand' : 'text-gray-400'} /> Single Carton
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleMultiBox(true)}
                                  className={`flex-1 py-1.5 px-3 text-xs sm:text-sm font-bold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                                    isMultiBox
                                      ? 'bg-brand text-white shadow-xs'
                                      : 'text-gray-500 hover:text-gray-800'
                                  }`}
                                >
                                  <Box size={14} className={isMultiBox ? 'text-white' : 'text-gray-400'} /> Multi-Box ({multiBoxes.length})
                                </button>
                              </div>

                              {!isMultiBox ? (
                                <div className="space-y-2.5">
                                  <div>
                                    <label className={LABEL}>Weight (KG) *</label>
                                    <div className="relative">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0.1"
                                        max="100"
                                        value={actualWeight ?? ''}
                                        onChange={e => {
                                          const val = e.target.value === '' ? ('' as any) : parseFloat(e.target.value);
                                          setActualWeight(val);
                                          setFieldErrors(fe => { const c = { ...fe }; delete c.actualWeight; return c; });
                                        }}
                                        className={`${fieldErrors.actualWeight ? INPUT_ERROR : INPUT_VALID}`}
                                        placeholder="e.g. 1.5"
                                        required
                                      />
                                    </div>
                                    {fieldErrors.actualWeight && <p className="text-xs text-red-600 font-bold mt-1">{fieldErrors.actualWeight}</p>}
                                  </div>

                                  <div className="pt-0.5">
                                    <div className="flex items-center justify-between mb-1.5">
                                      <label className={LABEL}>Dimensions (Optional)</label>
                                      <span className="text-[10px] text-gray-500 font-medium">L × W × H (CM)</span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                      <div>
                                        <label className="text-xs text-slate-700 font-semibold mb-1 block">Length (cm)</label>
                                        <input
                                          type="number"
                                          min="1"
                                          placeholder="L (cm)"
                                          value={lengthCm ?? ''}
                                          onChange={e => setLengthCm(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                          className={INPUT_VALID}
                                        />
                                      </div>

                                      <div>
                                        <label className="text-xs text-slate-700 font-semibold mb-1 block">Width (cm)</label>
                                        <input
                                          type="number"
                                          min="1"
                                          placeholder="W (cm)"
                                          value={widthCm ?? ''}
                                          onChange={e => setWidthCm(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                          className={INPUT_VALID}
                                        />
                                      </div>

                                      <div>
                                        <label className="text-xs text-slate-700 font-semibold mb-1 block">Height (cm)</label>
                                        <input
                                          type="number"
                                          min="1"
                                          placeholder="H (cm)"
                                          value={heightCm ?? ''}
                                          onChange={e => setHeightCm(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                          className={INPUT_VALID}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  {multiBoxes.map((box, index) => {
                                    const l = typeof box.length === 'number' ? box.length : (parseFloat(String(box.length)) || 0);
                                    const w = typeof box.width === 'number' ? box.width : (parseFloat(String(box.width)) || 0);
                                    const h = typeof box.height === 'number' ? box.height : (parseFloat(String(box.height)) || 0);
                                    const boxVol = (l && w && h) ? Math.round(((l * w * h) / 5000) * 100) / 100 : 0;

                                    return (
                                      <div key={index} className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-2.5">
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-brand text-white text-[10px] font-bold flex items-center justify-center">
                                              {index + 1}
                                            </span>
                                            <span className="text-xs font-bold text-gray-800">Carton #{index + 1}</span>
                                            {boxVol > 0 && (
                                              <span className="text-[10px] text-gray-500 font-medium">
                                                · Vol: <b>{boxVol} kg</b>
                                              </span>
                                            )}
                                          </div>
                                          {multiBoxes.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveBox(index)}
                                              className="text-gray-400 hover:text-red-500 p-1 transition-colors"
                                              title="Remove carton"
                                            >
                                              <Trash2 size={14} />
                                            </button>
                                          )}
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                          <div>
                                            <label className="text-xs text-slate-700 font-bold mb-1 block">Weight (KG) *</label>
                                            <input
                                              type="number"
                                              step="0.01"
                                              min="0.1"
                                              max="50"
                                              placeholder="e.g. 2.5"
                                              value={box.actual_weight ?? ''}
                                              onChange={e => {
                                                handleBoxChange(index, 'actual_weight', e.target.value === '' ? '' : parseFloat(e.target.value));
                                                setFieldErrors(fe => { const c = { ...fe }; delete c.actualWeight; return c; });
                                              }}
                                              className={INPUT_VALID}
                                              required
                                            />
                                          </div>
                                          <div>
                                            <label className="text-xs text-slate-700 font-semibold mb-1 block">Length (cm)</label>
                                            <input
                                              type="number"
                                              min="1"
                                              placeholder="L"
                                              value={box.length ?? ''}
                                              onChange={e => handleBoxChange(index, 'length', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                              className={INPUT_VALID}
                                            />
                                          </div>
                                          <div>
                                            <label className="text-xs text-slate-700 font-semibold mb-1 block">Width (cm)</label>
                                            <input
                                              type="number"
                                              min="1"
                                              placeholder="W"
                                              value={box.width ?? ''}
                                              onChange={e => handleBoxChange(index, 'width', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                              className={INPUT_VALID}
                                            />
                                          </div>
                                          <div>
                                            <label className="text-xs text-slate-700 font-semibold mb-1 block">Height (cm)</label>
                                            <input
                                              type="number"
                                              min="1"
                                              placeholder="H"
                                              value={box.height ?? ''}
                                              onChange={e => handleBoxChange(index, 'height', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                              className={INPUT_VALID}
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}

                                  <button
                                    type="button"
                                    onClick={handleAddBox}
                                    className="w-full py-2 border-2 border-dashed border-gray-300 hover:border-brand text-gray-600 hover:text-brand rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all bg-white hover:bg-brand-light/20 cursor-pointer"
                                  >
                                    <Plus size={14} /> Add Another Carton / Box
                                  </button>
                                  {fieldErrors.actualWeight && (
                                    <p className="text-xs text-red-600 font-bold">{fieldErrors.actualWeight}</p>
                                  )}
                                </div>
                              )}

                              {/* Volumetric Weight Formula Breakdown — crystal clear breakdown */}
                              <div className="bg-emerald-50/90 border border-emerald-200 rounded-lg p-2.5 text-xs space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 text-emerald-950 font-semibold">
                                    <Scale size={14} className="text-emerald-700 shrink-0" />
                                    <span>
                                      Actual: <b>{totalActualWeight || 0} kg</b> · Vol: <b>{volumetricWeight} kg</b>
                                      {isMultiBox && <span className="text-[11px] text-emerald-700 ml-1 font-normal">({multiBoxes.length} cartons)</span>}
                                    </span>
                                  </div>
                                  <span
                                    title={`Chargeable weight = max(actual, volumetric). Volumetric = L×W×H ÷ 5000. You are billed for ${chargeableWeight} kg${volumetricWeight > totalActualWeight ? ' because the package takes up more space' : ''}.`}
                                    className="w-4 h-4 rounded-full bg-emerald-200 text-emerald-800 text-[9px] font-black flex items-center justify-center cursor-help shrink-0"
                                  >?</span>
                                </div>
                                <div className="flex items-center justify-between bg-white border border-emerald-200/80 rounded-md px-2.5 py-1 text-emerald-950">
                                  <span className="text-[11px] font-medium text-gray-600">Chargeable Billed Weight</span>
                                  <span className="font-extrabold text-brand text-xs sm:text-sm">{chargeableWeight} KG</span>
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Description & Declared Value — not required for documents */}
                        {/* Item Details Summary & Modal Trigger */}
                        {shipmentType === 'parcel' && <div>
                          <label className={LABEL}>Customs & Item Value</label>
                          <div 
                            onClick={() => setItemDetailsModal(true)}
                            className="border border-gray-200 bg-gray-50 rounded-lg p-2.5 cursor-pointer hover:border-brand/50 hover:bg-brand-light/20 transition-all flex items-center justify-between shadow-2xs"
                          >
                            {packageItems.length > 0 ? (
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="text-xs font-semibold text-ink truncate">{packageItems.length} item(s) added</div>
                                <div className="text-[10px] font-medium text-gray-500">Total Value: ₹{declaredValue.toLocaleString('en-IN')}</div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-ink-soft py-1">
                                <PlusCircle size={15} className="text-gray-400" />
                                <span className="text-[11px] font-medium">Add Item Details & Value</span>
                              </div>
                            )}
                            <button type="button" className="text-[9px] font-semibold tracking-widest text-brand bg-brand-light/50 px-2 py-1 rounded shadow-xs">Edit</button>
                          </div>
                          {(fieldErrors.itemDescription || fieldErrors.declaredValue) && (
                            <p className="text-[10px] text-red-600 font-medium mt-1.5 flex items-center gap-1">
                              <AlertCircle size={10} /> Item details & value are required.
                            </p>
                          )}
                        </div>}

                        {/* Shipping Service Selection */}
                        <div className="pt-2 border-t border-gray-100">
                          <div className="flex items-center justify-between mb-1.5">
                            <label className={LABEL}>Choose Shipping Service *</label>
                            {loadingRates && (
                              <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 animate-pulse">
                                <Loader2 size={11} className="animate-spin" /> Fetching rates…
                              </span>
                            )}
                          </div>

                          {fieldErrors.selectedCourier && (
                            <p className="text-[11px] text-red-600 font-medium mb-2">{fieldErrors.selectedCourier}</p>
                          )}

                          {carrierOptions.length === 0 && !loadingRates ? (
                            <div className="p-3 text-center bg-gray-50 border border-dashed border-gray-200 rounded-lg text-[11px] text-ink-soft font-normal">
                              {!destinationCountry
                                ? 'Select destination country to view rates.'
                                : !destinationPostal
                                  ? 'Enter destination postal code to view available shipping services.'
                                : 'No shipping services currently available for this destination.'}
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {carrierOptions.map((opt, idx) => {
                                if (!opt) return null;
                                const displayName = opt.service_tier_title || opt.service_name || opt.courier_name || 'Shipping service';
                                const courierName = opt.courier_name || displayName;
                                const serviceName = opt.service_name || displayName;
                                const isSelected = Boolean(
                                  (selectedTier && opt.service_tier && selectedTier === opt.service_tier) ||
                                  (selectedCourier === courierName && selectedService === serviceName) ||
                                  (!selectedTier && selectedService && (selectedService === serviceName || selectedService === displayName))
                                );

                                const isRecommended = Boolean(opt.is_recommended);
                                const optionBadges: string[] = Array.isArray(opt.badges) ? opt.badges : [];
                                const badge = optionBadges.length > 0 ? (
                                  <div className="flex flex-wrap justify-end gap-1 shrink-0">
                                    {optionBadges.map((label) => (
                                      <span
                                        key={label}
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border ${label === 'Best Value'
                                          ? 'text-emerald-900 bg-emerald-100 border-emerald-300/60'
                                          : 'text-amber-900 bg-amber-100 border-amber-300/60'}`}
                                      >
                                        {label === 'Best Value' ? <Tag size={10} /> : <Zap size={10} />} {label}
                                      </span>
                                    ))}
                                  </div>
                                ) : null;

                                return (
                                  <div
                                    key={`${opt.service_tier || courierName}-${serviceName || idx}`}
                                    onClick={() => {
                                      const rawVCode = (opt.carrier_code || (opt as any).recommended_vendor_code || '').toUpperCase();
                                      const vCode = isPlatformOrTier(rawVCode) ? '' : rawVCode;
                                      setSelectedTier(opt.service_tier || '');
                                      setSelectedVendorCode(vCode);
                                      setSelectedCourier(courierName);
                                      setSelectedService(serviceName);
                                      setTotalPrice(opt.total || 0);
                                      setDays(opt.estimated_days || '');
                                      setFieldErrors(fe => { const c = { ...fe }; delete c.selectedCourier; return c; });
                                    }}
                                    className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex flex-col gap-2 ${isSelected
                                        ? 'border-brand bg-brand-light/90 shadow-2xs ring-1 ring-emerald-500/30'
                                        : isRecommended
                                        ? 'border-amber-200/80 bg-amber-50/20 hover:border-amber-300'
                                        : 'border-gray-200 bg-white hover:border-gray-300'
                                      }`}
                                  >
                                    {/* Header: Radio + Title + Badge */}
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${isSelected ? 'border-brand bg-brand text-white' : 'border-gray-300'
                                          }`}>
                                          {isSelected && <Check size={10} strokeWidth={3} />}
                                        </div>
                                        <span className="font-bold text-sm text-ink leading-tight truncate">
                                          {displayName}
                                        </span>
                                      </div>
                                      {badge}
                                    </div>

                                    {/* Benefit Callout (if present) */}
                                    {(opt as any).benefit_callout && (
                                      <p className="text-[11px] text-ink-soft/90 italic leading-snug">
                                        {(opt as any).benefit_callout}
                                      </p>
                                    )}

                                    {/* Rate & SLA */}
                                    <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-gray-100/80">
                                      <span className="text-base font-black text-brand tracking-tight">
                                        ₹{(opt.total || 0).toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-xs text-emerald-900 font-bold bg-emerald-100 px-2 py-0.5 rounded">
                                        {opt.estimated_days ? opt.estimated_days.replace(' Business Days', ' Days').replace(' Business', '') : 'Standard'}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                      </div>
                    </SectionCard>

              </div>

              {/* Column 4: Summary & Submit (Sticky) */}
              <div className="lg:sticky lg:top-20 space-y-3">
                <OrderSummary
                  country={destinationCountry}
                  courier={selectedCourier}
                  itemType={category}
                  weight={totalActualWeight}
                  chargeableWeight={chargeableWeight}
                  total={totalPrice}
                  days={days}
                  promoDiscount={promoDiscount}
                  onApplyPromo={handleApplyPromo}
                  onRemovePromo={handleRemovePromo}
                  promoError={promoError}
                  validatingPromo={validatingPromo}
                  isRemote={isRemote}
                  remoteSurcharge={remoteSurcharge}
                  initialCode={urlPromo}
                  promoEligibilityPending={promoEligibilityPending}
                  onEligibilityConfirm={handleEligibilityConfirm}
                  onEligibilityDismiss={handleEligibilityDismiss}
                  promoStudentState={promoStudentState}
                  onStudentSubmit={handleStudentPromoSubmit}
                  onStudentDismiss={handleStudentPromoDismiss}
                  paymentMethod={paymentMethod}
                />

                {/* Submit Action */}
                <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-2xs flex flex-col gap-3">
                  <button type="button" onClick={() => handleShipmentDetailsNext()} disabled={validatingAddress} className="btn-primary w-full py-3.5 px-6 text-base font-bold shadow-md hover:shadow-lg cursor-pointer flex justify-center items-center gap-1.5 disabled:opacity-60">
                    {validatingAddress ? <><Loader2 size={16} className="animate-spin" /> Verifying addresses…</> : <>Continue <ChevronRight size={18} strokeWidth={3} /></>}
                  </button>
                  <Link href="/" className="flex justify-center items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors">
                    <ArrowLeft size={14} strokeWidth={2.5} /> Return to Home
                  </Link>
                </div>
              </div>

            </div>
          </div>
        ) : step === 2 ? (
          /* ── Step 2: Review Booking ──────────────────────────────── */
          <div key="step2-review" className="flex flex-col xl:flex-row gap-5 items-start">
            <div className="flex-1 min-w-0 w-full space-y-3">
              <SectionCard title="Review Your Booking" subtitle="Confirm all details before proceeding to payment." icon={CheckCircle2}>
                <div className="space-y-4 text-xs sm:text-sm">
                  {/* Sender */}
                  <div>
                    <p className="text-xs font-bold tracking-wider text-ink-soft uppercase mb-1.5">Sender (Pickup)</p>
                    <div className="bg-gray-50 border border-gray-100 rounded-lg p-3.5 space-y-1">
                      <p className="font-bold text-ink text-sm sm:text-base">{sender.full_name}</p>
                      <p className="text-ink-soft font-medium">{sender.address1}{sender.address2 ? `, ${sender.address2}` : ''}</p>
                      <p className="text-ink-soft font-medium">{sender.city}, {sender.state} — {sender.pincode}</p>
                      <p className="text-ink-soft font-medium">{sender.phone}{sender.email ? ` · ${sender.email}` : ''}</p>
                      {sender.pickup_date && <p className="text-brand font-bold">Pickup: {sender.pickup_date}</p>}
                    </div>
                  </div>
                  {/* Receiver */}
                  <div>
                    <p className="text-xs font-bold tracking-wider text-ink-soft uppercase mb-1.5">Receiver (Destination)</p>
                    <div className="bg-gray-50 border border-gray-100 rounded-lg p-3.5 space-y-1">
                      <p className="font-bold text-ink text-sm sm:text-base">{receiver.full_name || '(To be confirmed by Ops)'}</p>
                      <p className="text-ink-soft font-medium">{receiver.address || receiver.city}</p>
                      {receiver.city && receiver.state && <p className="text-ink-soft font-medium">{receiver.city}, {receiver.state}</p>}
                      <p className="text-ink-soft font-medium">{destinationCountry}{destinationPostal ? ` — ${destinationPostal}` : ''}</p>
                      {receiver.phone && <p className="text-ink-soft font-medium">{receiver.phone}</p>}
                    </div>
                  </div>
                  {/* Package */}
                  <div>
                    <p className="text-xs font-bold tracking-wider text-ink-soft uppercase mb-1.5">Package Details</p>
                    <div className="bg-gray-50 border border-gray-100 rounded-lg p-3.5 space-y-1.5">
                      <p className="text-ink font-semibold"><span className="font-bold text-ink-soft">Service:</span> {selectedCourier || '—'}</p>
                      <p className="text-ink font-semibold"><span className="font-bold text-ink-soft">Weight:</span> {weightPending ? 'Pending weigh-in' : (isMultiBox ? `${totalActualWeight} kg (${multiBoxes.length} cartons)` : `${actualWeight} kg`)}</p>
                      <p className="text-ink font-semibold"><span className="font-bold text-ink-soft">Items:</span> {packageItems.map(i => i.description).filter(Boolean).join(', ') || '—'}</p>
                      <p className="text-ink font-semibold"><span className="font-bold text-ink-soft">Declared Value:</span> ₹{declaredValue.toLocaleString('en-IN')}</p>
                      {days && <p className="text-emerald-800 font-bold">Est. Transit: {days}</p>}
                    </div>
                  </div>
                  {/* Price */}
                  <div className="border-t border-gray-200 pt-3 flex items-center justify-between">
                    <span className="font-bold text-sm sm:text-base text-ink">Estimated Total</span>
                    <span className="text-lg sm:text-2xl font-black text-brand">
                      ₹{(promoDiscount?.valid ? promoDiscount.final_amount : totalPrice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {promoDiscount?.valid && (
                    <p className="text-xs sm:text-sm text-brand font-bold flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Promo {promoDiscount.code} applied — saved ₹{promoDiscount.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </p>
                  )}
                </div>
              </SectionCard>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => { bookingAttemptKeyRef.current = null; setStep(1); }}
                  className="flex-1 btn-outline py-3.5 px-4 text-sm sm:text-base font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft size={16} /> Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => { setStep(3); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="flex-1 btn-primary py-3.5 px-6 text-sm sm:text-base font-bold shadow-md hover:shadow-lg cursor-pointer flex justify-center items-center gap-1.5"
                >
                  Confirm & Pay <ChevronRight size={18} strokeWidth={3} />
                </button>
              </div>
            </div>

            <div className="w-full xl:w-[360px] 2xl:w-[380px] shrink-0 sticky top-20">
              <OrderSummary
                country={destinationCountry}
                courier={selectedCourier}
                itemType={category}
                weight={totalActualWeight}
                chargeableWeight={chargeableWeight}
                total={totalPrice}
                days={days}
                promoDiscount={promoDiscount}
                onApplyPromo={handleApplyPromo}
                onRemovePromo={handleRemovePromo}
                promoError={promoError}
                validatingPromo={validatingPromo}
                isRemote={isRemote}
                remoteSurcharge={remoteSurcharge}
                initialCode={urlPromo}
                promoEligibilityPending={promoEligibilityPending}
                onEligibilityConfirm={handleEligibilityConfirm}
                onEligibilityDismiss={handleEligibilityDismiss}
                promoStudentState={promoStudentState}
                onStudentSubmit={handleStudentPromoSubmit}
                onStudentDismiss={handleStudentPromoDismiss}
                paymentMethod={paymentMethod}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col xl:flex-row gap-5 items-start">
            <div className="flex-1 min-w-0 w-full">
                <div key="step3" className="space-y-3">
                  <SectionCard
                    title="3. Order Review, KYC Compliance & Payment"
                    subtitle="Verify customs KYC compliance, review shipping summary, and finalize booking."
                    icon={CreditCard}
                  >
                    <div className="space-y-4">

                      {/* Route Review Pill */}
                      <div className="bg-[#F9FBF9] border border-gray-200 rounded-lg p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-gray-100 pb-2.5">
                          <div className="min-w-0">
                            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block">Shipment Lane</span>
                            <span className="text-sm font-bold text-ink break-words flex items-center flex-wrap gap-1.5 mt-0.5">
                              <span>{sender.city || 'India'}, India</span>
                              <ArrowRight size={13} className="text-brand shrink-0" />
                              <span>{receiverAddressPending ? (receiver.city ? `${receiver.city}, ` : '') + `${destinationCountry} (Address to be entered by Ops)` : `${receiver.city || 'Destination'}, ${destinationCountry}`} ({destinationPostal || receiver.postal_code})</span>
                            </span>
                          </div>
                          <div className="shrink-0 text-right">
                            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block">Carrier Tier</span>
                            <span className="text-sm font-extrabold text-emerald-800">{selectedCourier}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs sm:text-sm pt-1">
                          <div>
                            <span className="text-gray-500 font-semibold block text-[11px] uppercase tracking-wide">Category</span>
                            <span className="font-bold text-gray-900 truncate block mt-0.5">{category}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 font-semibold block text-[11px] uppercase tracking-wide">Billed Weight</span>
                            <span className="font-bold text-gray-900 block mt-0.5">{chargeableWeight} KG</span>
                          </div>
                          <div>
                            <span className="text-gray-500 font-semibold block text-[11px] uppercase tracking-wide">Pickup Date</span>
                            <span className="font-bold text-gray-900 block mt-0.5">{sender.pickup_date}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 font-semibold block text-[11px] uppercase tracking-wide">Window</span>
                            <span className="font-bold text-gray-900 block mt-0.5">{sender.pickup_slot}</span>
                          </div>
                        </div>
                      </div>

                      {/* KYC Status Section */}
                      <div className={`p-4 rounded-xl border-2 transition-all ${isKycVerified
                          ? 'bg-emerald-50/60 border-emerald-300'
                          : 'bg-[var(--brand-light)]/60 border-[var(--brand-tint-border)] ring-1 ring-[var(--brand-tint-border)]/20'
                        }`}>
                        <div className="flex items-start justify-between gap-3 mb-2.5">
                          <div className="flex items-start gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isKycVerified ? 'bg-brand text-white' : 'bg-[var(--brand-primary)] text-white'
                              }`}>
                              {isKycVerified ? <ShieldCheck size={18} /> : <AlertTriangle size={18} />}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-sm font-bold text-ink">
                                  {isKycVerified ? 'Customs KYC Compliance: Verified' : 'Customs KYC Verification (Optional)'}
                                </h3>
                                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${isKycVerified ? 'bg-brand text-white' : 'bg-gray-500 text-white'
                                  }`}>
                                  {isKycVerified ? 'APPROVED' : 'RECOMMENDED'}
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm text-gray-700 mt-1 leading-normal font-medium">
                                {isKycVerified
                                  ? 'Your government identity KYC documentation is approved for international courier customs clearance.'
                                  : 'You can book now without completing KYC. It can be submitted or approved anytime before dispatch.'
                                }
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={fetchKyc}
                            disabled={loadingKyc}
                            className="text-xs font-bold text-gray-600 hover:text-brand flex h-8 w-8 items-center justify-center shrink-0 rounded-lg border border-gray-200 bg-white"
                            title="Refresh KYC Status"
                            aria-label="Refresh KYC status"
                          >
                            <RefreshCw size={13} className={loadingKyc ? 'animate-spin' : ''} />
                          </button>
                        </div>

                        {/* If any doc rejected: Show clear reason banner */}
                        {kycStatus?.documents?.some(d => d.status === 'rejected') && (
                          <div className="mb-3 bg-red-50 border border-red-200 rounded-lg p-3 text-xs sm:text-sm text-red-800 space-y-1.5">
                            <div className="flex items-center gap-1.5 font-bold text-red-900 text-xs">
                              <AlertTriangle size={14} className="text-red-600" />
                              <span>Action Required: Submitted KYC was rejected</span>
                            </div>
                            {kycStatus.documents.filter(d => d.status === 'rejected').map(d => (
                              <div key={d.id} className="bg-white/80 border border-red-200/80 rounded-lg p-2.5 text-xs font-medium">
                                <span className="font-bold text-red-900">{d.doc_type.replace(/_/g, ' ')}: </span>
                                <span className="text-red-800">
                                  {d.rejection_reason || 'Verification rejected. Please re-upload a clear copy.'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* If NOT Verified: Show Quick Inline Document Uploader */}
                        {!isKycVerified && (
                          <div className="mt-2.5 pt-2.5 border-t border-[var(--brand-tint-border)]/80">
                            <form onSubmit={handleInlineKycUpload} className="space-y-3 bg-white p-3.5 rounded-lg border border-[var(--brand-tint-border)] shadow-2xs">
                              <p className="text-xs sm:text-sm font-bold text-ink">
                                Upload KYC Document (Instant Compliance Submission)
                              </p>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className={LABEL}>Document Type *</label>
                                  <select
                                    value={kycDocType}
                                    onChange={e => setKycDocType(e.target.value)}
                                    className="w-full border-2 border-gray-200 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold bg-[#F9FBF9] focus:border-brand focus:outline-none"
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
                                          {d.label} {isReupload ? '(Re-upload Rejected)' : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                <div>
                                  <label className={LABEL}>Document File (PDF/Image) *</label>
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    onChange={e => setKycFile(e.target.files?.[0] || null)}
                                    className="w-full text-xs font-semibold file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-brand file:text-white hover:file:bg-brand-dark file:cursor-pointer cursor-pointer"
                                  />
                                </div>
                              </div>

                              {kycMessage && (
                                <div className={`p-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${kycMessage.type === 'success' ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-red-50 text-red-900 border border-red-200'
                                  }`}>
                                  {kycMessage.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                                  <span>{kycMessage.text}</span>
                                </div>
                              )}

                              <div className="flex justify-end pt-1">
                                <button
                                  type="submit"
                                  disabled={kycUploading || !kycFile}
                                  className="btn-primary py-2 px-3.5 text-xs sm:text-sm font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                                >
                                  {kycUploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                                  <span>{kycUploading ? 'Uploading…' : 'Upload Document'}</span>
                                </button>
                              </div>
                            </form>
                          </div>
                        )}
                      </div>

                      {/* Payment Options Selector */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className={LABEL}>Choose Payment Method</label>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {[
                            { id: 'ONLINE', label: 'Online / Gateway', desc: 'Card, Netbanking, UPI' },
                            { id: 'UPI', label: 'Direct UPI QR', desc: 'GPay, PhonePe, Paytm' },
                            ...(walletEnabled && isLoggedIn ? [{
                              id: 'WALLET',
                              label: 'UniEx Wallet',
                              desc: walletBalance !== null
                                ? `Balance ₹${walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : 'Pay instantly from balance',
                            }] : []),
                            { id: 'CASH', label: 'Cash on Pickup', desc: 'Pay executive at collection' },
                          ].map(m => (
                            <div
                              key={m.id}
                              onClick={() => setPaymentMethod(m.id)}
                              className={`p-3.5 rounded-lg border-2 cursor-pointer transition-all ${paymentMethod === m.id
                                  ? 'border-brand bg-brand-light shadow-2xs'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                                }`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <div className="flex items-center gap-2">
                                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${paymentMethod === m.id ? 'border-brand bg-brand' : 'border-gray-300'
                                    }`}>
                                    {paymentMethod === m.id && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                                  </div>
                                  <span className="text-sm font-bold text-ink truncate">{m.label}</span>
                                </div>
                                {m.id === 'WALLET' && walletBalance !== null && (
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                    walletBalance >= (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {walletBalance >= (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) ? 'Ready' : 'Low'}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-ink-soft font-medium leading-snug">{m.desc}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {paymentMethod === 'WALLET' && (() => {
                        const due = promoDiscount?.valid ? promoDiscount.final_amount : totalPrice;
                        const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                        if (walletBalance === null) {
                          return (
                            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-center justify-between gap-3 text-xs sm:text-sm">
                              <span className="font-semibold">We couldn&apos;t read your wallet balance.</span>
                              <button type="button" onClick={refreshWalletBalance} className="p-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-amber-800 cursor-pointer shrink-0" title="Retry"><RotateCcw size={13} /></button>
                            </div>
                          );
                        }
                        return walletBalance >= due ? (
                          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start justify-between gap-3 shadow-2xs">
                            <div className="flex items-start gap-2.5">
                              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                              <div className="text-xs sm:text-sm">
                                <p className="font-bold text-emerald-900">Sufficient wallet balance</p>
                                <p className="text-emerald-800 font-medium mt-0.5">
                                  ₹{inr(due)} will be debited from your balance of <strong className="font-bold">₹{inr(walletBalance)}</strong> when you confirm.
                                </p>
                                <p className="text-[11px] text-emerald-700 mt-1 font-semibold">Balance after booking: ₹{inr(walletBalance - due)}</p>
                              </div>
                            </div>
                            <button type="button" onClick={refreshWalletBalance} title="Refresh balance" className="p-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-800 cursor-pointer shrink-0"><RotateCcw size={13} /></button>
                          </div>
                        ) : (
                          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                            <div className="flex items-start gap-2.5">
                              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                              <div className="text-xs sm:text-sm">
                                <p className="font-bold text-amber-900">Insufficient wallet balance</p>
                                <p className="text-amber-800 font-medium mt-0.5">
                                  Available ₹{inr(walletBalance)} • Required ₹{inr(due)} • Short by <strong className="font-bold">₹{inr(due - walletBalance)}</strong>
                                </p>
                                <p className="text-xs text-amber-700 mt-0.5">Top up in a new tab (your booking here is kept), then refresh — or choose another payment method.</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Link href="/dashboard/wallet?topup=1" target="_blank" rel="noopener" className="btn-primary py-2 px-3 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
                                <Wallet size={13} /> Top up ↗
                              </Link>
                              <button type="button" onClick={refreshWalletBalance} title="Refresh balance" className="p-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-800 cursor-pointer"><RotateCcw size={14} /></button>
                            </div>
                          </div>
                        );
                      })()}

                      {paymentMethod === 'UPI' && (
                        <div className="space-y-1.5 bg-[#F9FBF9] p-3 rounded-lg border border-gray-100">
                          <label className={LABEL}>UPI ID (VPA)</label>
                          <input
                            value={upiId}
                            onChange={e => setUpiId(e.target.value)}
                            placeholder="yourname@upi or mobile@okhdfcbank"
                            className={INPUT_VALID}
                          />
                        </div>
                      )}

                      {/* Account Mobile Number — required to book, no OTP needed */}
                      {isLoggedIn && !user?.phone && (
                        <div className="space-y-2 bg-[#F9FBF9] p-3.5 rounded-lg border border-gray-100">
                          <label className={LABEL}>Mobile Number Required *</label>
                          <p className="text-xs text-ink-soft font-medium -mt-0.5">
                            Add a contact number to your account so our team can reach you about this booking.
                          </p>
                          <div className="flex gap-2">
                            <div className="shrink-0 px-3 py-2 rounded-lg text-sm font-bold text-ink-soft bg-white border-2 border-hairline">+91</div>
                            <input
                              value={accountPhone}
                              onChange={e => {
                                setAccountPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                                setPhoneSaveError('');
                              }}
                              maxLength={10}
                              inputMode="numeric"
                              placeholder="9840123456"
                              className={INPUT_VALID}
                            />
                            <button
                              type="button"
                              onClick={handleSaveAccountPhone}
                              disabled={savingPhone}
                              className="shrink-0 px-4 py-2 rounded-lg text-xs font-bold text-white bg-brand hover:brightness-110 cursor-pointer disabled:opacity-50"
                            >
                              {savingPhone ? <Loader2 size={13} className="animate-spin" /> : 'Save'}
                            </button>
                          </div>
                          {phoneSaveError && (
                            <p className="text-xs text-red-600 font-bold flex items-center gap-1">
                              <AlertCircle size={13} /> {phoneSaveError}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Final Confirm Button */}
                      <div>
                        {weightPending && (
                          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-center gap-2 mb-3 shadow-2xs">
                            <Info size={16} className="text-amber-700 shrink-0" />
                            <span>
                              Advance amount ₹{((promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)).toLocaleString('en-IN')} charged now, based on a {MINIMUM_ESTIMATE_WEIGHT_KG}kg estimate. A balance may apply once we weigh your package — payable by UPI or cash.
                            </span>
                          </div>
                        )}
                        <button
                          onClick={handlePayAndBook}
                          disabled={submitting || !user?.phone || (paymentMethod === 'WALLET' && (walletBalance === null || walletBalance < (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)))}
                          className="w-full py-4 rounded-lg font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-md btn-primary hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {submitting ? (
                            <>
                              <Loader2 size={18} className="animate-spin" />
                              <span>{paymentMethod === 'WALLET' ? 'Debiting Wallet & Finalizing Booking…' : 'Generating AWB & Booking Shipment…'}</span>
                            </>
                          ) : paymentMethod === 'WALLET' ? (
                            walletBalance === null || walletBalance < (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice) ? (
                              <>
                                <AlertCircle size={18} />
                                <span>Insufficient Wallet Balance — Top Up to Confirm</span>
                              </>
                            ) : (
                              <>
                                <Wallet size={18} />
                                <span>
                                  Confirm Booking & Pay ₹{(promoDiscount?.valid ? promoDiscount.final_amount : totalPrice).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} from Wallet
                                </span>
                              </>
                            )
                          ) : paymentMethod === 'CASH' ? (
                            <>
                              <CheckCircle2 size={18} />
                              <span>
                                Confirm Booking (Cash on Pickup: ₹{Math.max(0, (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                              </span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={18} />
                              <span>
                                Confirm Booking & Pay ₹{Math.max(0, (promoDiscount?.valid ? promoDiscount.final_amount : totalPrice)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </>
                          )}
                        </button>
                      </div>

                    </div>
                  </SectionCard>

                  <div className="flex justify-between items-center bg-white border border-gray-200 rounded-xl px-5 py-3.5 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-ink-soft hover:text-ink transition-colors cursor-pointer"
                    >
                      <ArrowLeft size={15} strokeWidth={2.5} />
                      Back to Shipment Details
                    </button>
                  </div>
                </div>
            </div>

            {/* Right Sidebar: Dynamic Order Summary */}
            <div className="w-full xl:w-[360px] 2xl:w-[380px] shrink-0 sticky top-20">
            <OrderSummary
              country={destinationCountry}
              courier={selectedCourier}
              itemType={category}
              weight={totalActualWeight}
              chargeableWeight={chargeableWeight}
              total={totalPrice}
              days={days}
              promoDiscount={promoDiscount}
              onApplyPromo={handleApplyPromo}
              onRemovePromo={handleRemovePromo}
              promoError={promoError}
              validatingPromo={validatingPromo}
              isRemote={isRemote}
              remoteSurcharge={remoteSurcharge}
              initialCode={urlPromo}
              promoEligibilityPending={promoEligibilityPending}
              onEligibilityConfirm={handleEligibilityConfirm}
              onEligibilityDismiss={handleEligibilityDismiss}
              promoStudentState={promoStudentState}
              onStudentSubmit={handleStudentPromoSubmit}
              onStudentDismiss={handleStudentPromoDismiss}
              paymentMethod={paymentMethod}
            />
            </div>

          </div>
        )}
      </div>

      {itemDetailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl p-5 sm:p-6 w-full max-w-sm shadow-2xl relative">
            <div className="flex items-center justify-between mb-3 shrink-0">
               <div>
                 <h3 className="text-lg sm:text-xl font-bold text-ink">Package Items</h3>
                 <p className="text-xs font-semibold text-gray-500">List individual items for customs clearance.</p>
               </div>
               <button type="button" onClick={() => setItemDetailsModal(false)} className="text-gray-400 hover:text-ink bg-gray-100 p-2 rounded-lg transition-colors"><X size={16} strokeWidth={3} /></button>
            </div>
            
            <div className="overflow-y-auto flex-1 space-y-3 min-h-0 pr-1">
               {packageItems.length === 0 && (
                 <div className="text-center py-6 text-gray-400 text-sm font-normal border-2 border-dashed border-gray-200 rounded-lg bg-gray-50">No items added yet.</div>
               )}
               {packageItems.map((item, idx) => (
                 <div key={idx} className="bg-gray-50 border-2 border-gray-100 rounded-lg p-3 relative shadow-2xs group hover:border-brand/20 transition-all">
                   <div className="absolute top-2 right-2">
                     <button type="button" onClick={() => setPackageItems(prev => prev.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-600 p-1 opacity-50 hover:opacity-100 transition-opacity">
                       <X size={14} strokeWidth={3} />
                     </button>
                   </div>
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
                     <div>
                       <label className={LABEL}>Description *</label>
                       <input
                         value={item.description}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].description = e.target.value; return n; })}
                         placeholder="e.g. Cotton shirt"
                         className={`${item.description && item.description.trim().length < 3 ? INPUT_ERROR : INPUT_VALID} py-2 text-xs sm:text-sm font-semibold bg-white`}
                       />
                       {item.description && item.description.trim().length < 3 && (
                         <p className="text-xs text-red-600 font-bold mt-1">Must be at least 3 chars.</p>
                       )}
                     </div>
                     <div>
                       <label className={LABEL}>Value (₹ INR) *</label>
                       <input
                         type="number"
                         min="1"
                         value={item.value || ''}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].value = parseInt(e.target.value) || 0; return n; })}
                         placeholder="e.g. 1500"
                         className={`${(item.value !== 0 && item.value < 1) ? INPUT_ERROR : INPUT_VALID} py-2 text-xs sm:text-sm font-semibold bg-white`}
                       />
                       {(item.value !== 0 && item.value < 1) && (
                         <p className="text-xs text-red-600 font-bold mt-1">Value must be positive.</p>
                       )}
                     </div>
                   </div>
                 </div>
               ))}
               
               <button 
                 type="button" 
                 onClick={() => setPackageItems(prev => [...prev, {description: '', value: 0}])}
                 className="w-full py-3 rounded-lg border-2 border-dashed border-brand/30 text-brand font-bold text-xs sm:text-sm hover:bg-brand-light/30 flex items-center justify-center gap-1.5 transition-all"
               >
                 <PlusCircle size={15} strokeWidth={2.5} /> Add Another Item
               </button>
            </div>
            
            <div className="mt-4 pt-4 border-t-2 border-gray-100 shrink-0">
              <div className="flex items-center justify-between mb-3">
                 <span className="text-xs sm:text-sm font-bold text-gray-500 uppercase tracking-wide">Total Value</span>
                 <span className={`text-xl sm:text-2xl font-black ${declaredValue > 25000 ? 'text-red-600' : 'text-ink'}`}>₹{declaredValue.toLocaleString('en-IN')}</span>
              </div>
              {declaredValue > 25000 && (
                 <div className="mb-3 bg-red-50 text-red-800 text-xs font-semibold p-3 rounded-lg flex gap-2 border border-red-200">
                   <AlertCircle size={15} className="shrink-0 mt-0.5" />
                   Total declared value exceeds maximum allowed limit of ₹25,000 for standard courier clearance.
                 </div>
              )}
              <button 
                type="button" 
                disabled={packageItems.length === 0 || packageItems.some(i => !i.description || i.description.trim().length < 3 || i.value < 1) || declaredValue === 0 || declaredValue > 25000}
                onClick={() => {
                   setFieldErrors(fe => { const c = { ...fe }; delete c.itemDescription; delete c.declaredValue; return c; });
                   setItemDetailsModal(false);
                }} 
                className="btn-primary w-full py-3.5 text-sm sm:text-base font-bold disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:shadow-lg transition-all"
              >
                Save & Confirm Items
              </button>
            </div>
          </div>
        </div>
      )}

      {saveAddressModal && (
        <SavedAddressModal
          initial={saveAddressModal}
          onClose={() => setSaveAddressModal(null)}
          onSaved={(created) => {
            setSavedAddresses(prev => [created, ...prev.filter(a => a.id !== created.id)]);
            setSaveAddressModal(null);
          }}
        />
      )}
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-brand" />
          <p className="text-sm text-gray-500 font-normal">Loading booking portal…</p>
        </div>
      </div>
    }>
      <BookContent />
    </Suspense>
  );
}
