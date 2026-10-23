'use client';

/**
 * Mobile Pickup Flow Sequence:
 *
 * STEP 1: Pickup Assigned
 * STEP 2: Customer Handover Verification (Pickup OTP via WhatsApp)
 * STEP 3: (CASH ONLY) Cash Collection Confirmation (Cash OTP via WhatsApp)
 * STEP 4: Complete Pickup & Automated WhatsApp Pickup Confirmation
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeIndianRupee,
  Camera,
  CheckCircle2,
  ChevronDown,
  Loader2,
  PackageCheck,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { documentsApi, fieldApi, RunSheetJob } from '@/lib/api';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';

interface PickupModalProps {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function PickupModal({ job, onClose, onDone }: PickupModalProps) {
  const appTheme = useAppTheme();
  // Step 2: Pickup OTP state
  const [pickupVerified, setPickupVerified] = useState(Boolean(job.is_pickup_otp_verified));
  const [pickupOtp, setPickupOtp] = useState('');
  const [requestingPickupOtp, setRequestingPickupOtp] = useState(false);
  const [verifyingPickupOtp, setVerifyingPickupOtp] = useState(false);
  const [pickupOtpSent, setPickupOtpSent] = useState(false);
  const [pickupCooldown, setPickupCooldown] = useState(0);
  const [pickupError, setPickupError] = useState<string | null>(null);

  // Step 3: Cash OTP state (Cash bookings only)
  const isCash = Boolean(job.is_cash);
  const [cashCollected, setCashCollected] = useState(Boolean(job.is_cash_collected));
  const [cashOtp, setCashOtp] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [requestingCashOtp, setRequestingCashOtp] = useState(false);
  const [verifyingCashOtp, setVerifyingCashOtp] = useState(false);
  const [cashOtpSent, setCashOtpSent] = useState(false);
  const [cashCooldown, setCashCooldown] = useState(0);
  const [cashError, setCashError] = useState<string | null>(null);

  // Step 4: Completion state
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  // Optional: on-site parcel weight verification (booked vs re-weighed at
  // pickup, ahead of the later hub-inward check). Mirrors the field app's
  // per-box re-measurement flow — flags a mismatch but never blocks the
  // pickup, since not every rider carries a calibrated scale on every run.
  const bookedWeight = Number(job.chargeable_weight || job.actual_weight || 1.0);
  const [weightExpanded, setWeightExpanded] = useState(false);
  const [scaleWeight, setScaleWeight] = useState<string>(bookedWeight > 0 ? bookedWeight.toFixed(2) : '1.00');
  const [scalePhoto, setScalePhoto] = useState<File | null>(null);
  const [scalePhotoPreview, setScalePhotoPreview] = useState<string | null>(job.scale_photo_url || null);
  const [weightSaved, setWeightSaved] = useState(Boolean(job.scale_photo_url));
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [savedMismatchPct, setSavedMismatchPct] = useState<number | null>(null);

  // Parcel condition photo state
  const [packagePhoto, setPackagePhoto] = useState<File | null>(null);
  const [packagePhotoPreview, setPackagePhotoPreview] = useState<string | null>(job.package_photo_url || null);
  const [packagePhotoSaved, setPackagePhotoSaved] = useState(Boolean(job.package_photo_url));
  const [savingPackagePhoto, setSavingPackagePhoto] = useState(false);
  const [packagePhotoError, setPackagePhotoError] = useState<string | null>(null);

  const handlePackagePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPackagePhoto(file);
    const reader = new FileReader();
    reader.onload = () => setPackagePhotoPreview(reader.result as string);
    reader.readAsDataURL(file);

    setSavingPackagePhoto(true);
    setPackagePhotoError(null);
    try {
      await documentsApi.uploadPackagePhoto(job.id, file);
      setPackagePhotoSaved(true);
    } catch (err) {
      setPackagePhotoError(err instanceof Error ? err.message : 'Could not upload parcel photo.');
    } finally {
      setSavingPackagePhoto(false);
    }
  };

  const parsedScaleWeight = parseFloat(scaleWeight) || 0;
  const weightMismatchPct = bookedWeight > 0 ? Math.abs(parsedScaleWeight - bookedWeight) / bookedWeight * 100 : 0;
  const isWeightMismatch = parsedScaleWeight > 0 && weightMismatchPct > 10;

  const handleScalePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScalePhoto(file);
    const reader = new FileReader();
    reader.onload = () => setScalePhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSaveWeight = async () => {
    if (parsedScaleWeight <= 0) {
      setWeightError('Enter a valid scale weight greater than 0.');
      return;
    }
    if (!scalePhoto) {
      setWeightError('Attach a photo of the scale reading as evidence.');
      return;
    }
    setSavingWeight(true);
    setWeightError(null);
    try {
      const res = await documentsApi.uploadScalePhoto(job.id, scalePhoto, parsedScaleWeight);
      setSavedMismatchPct(res.weight_mismatch_pct ?? null);
      setWeightSaved(true);
    } catch (err) {
      setWeightError(err instanceof Error ? err.message : 'Could not save weight verification.');
    } finally {
      setSavingWeight(false);
    }
  };

  // Cooldown timers
  useEffect(() => {
    if (pickupCooldown <= 0) return;
    const timer = setInterval(() => setPickupCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [pickupCooldown]);

  useEffect(() => {
    if (cashCooldown <= 0) return;
    const timer = setInterval(() => setCashCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cashCooldown]);

  const handleRequestPickupOtp = async () => {
    setRequestingPickupOtp(true);
    setPickupError(null);
    try {
      await fieldApi.requestPickupOtp(job.id);
      setPickupOtpSent(true);
      setPickupCooldown(30);
    } catch (err) {
      setPickupError(err instanceof Error ? err.message : 'Could not request Pickup OTP.');
    } finally {
      setRequestingPickupOtp(false);
    }
  };

  const handleVerifyPickupOtp = async () => {
    if (!pickupOtp.trim()) {
      setPickupError('Please enter the 6-digit Pickup OTP shared by customer.');
      return;
    }
    setVerifyingPickupOtp(true);
    setPickupError(null);
    try {
      const res = await fieldApi.verifyPickupOtp(job.id, pickupOtp.trim());
      if (res.is_pickup_otp_verified) {
        setPickupVerified(true);
      }
    } catch (err) {
      setPickupError(err instanceof Error ? err.message : 'Invalid Pickup OTP.');
    } finally {
      setVerifyingPickupOtp(false);
    }
  };

  const handleRequestCashOtp = async () => {
    setRequestingCashOtp(true);
    setCashError(null);
    try {
      await fieldApi.requestCashOtp(job.id);
      setCashOtpSent(true);
      setCashCooldown(30);
    } catch (err) {
      setCashError(err instanceof Error ? err.message : 'Could not request Cash OTP.');
    } finally {
      setRequestingCashOtp(false);
    }
  };

  const handleVerifyCashOtp = async () => {
    if (!cashOtp.trim()) {
      setCashError('Please enter the 4-digit Cash Verification OTP.');
      return;
    }
    setVerifyingCashOtp(true);
    setCashError(null);
    try {
      const txn = await fieldApi.verifyCashOtp(job.id, {
        otp: cashOtp.trim(),
        receipt_number: receiptNumber.trim() || undefined,
      });
      if (txn.is_otp_verified) {
        setCashCollected(true);
      }
    } catch (err) {
      setCashError(err instanceof Error ? err.message : 'Invalid Cash OTP.');
    } finally {
      setVerifyingCashOtp(false);
    }
  };

  const handleCompletePickup = async () => {
    if (!pickupVerified) {
      setCompleteError('Customer handover verification (Pickup OTP) is required.');
      return;
    }
    if (isCash && !cashCollected) {
      setCompleteError('Cash collection verification (Cash OTP) is required.');
      return;
    }
    setCompleting(true);
    setCompleteError(null);
    try {
      await fieldApi.completePickup(job.id);
      onDone(`✅ Pickup completed for ${job.booking_number}. Customer notified.`);
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : 'Could not complete pickup.');
    } finally {
      setCompleting(false);
    }
  };

  const isReadyToComplete = pickupVerified && (!isCash || cashCollected);

  return (
    <FullScreenPortal>
    <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-[#F8FAFC] dark:bg-[var(--bg-card)] w-full sm:max-w-lg sm:rounded-3xl rounded-t-3xl max-h-[92dvh] flex flex-col shadow-2xl border border-gray-100 dark:border-white/10 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--bg-card)] border-b border-gray-100 dark:border-white/10 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 flex items-center justify-center border border-emerald-100">
              <PackageCheck size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-gray-900 dark:text-white leading-tight">Pickup Verification Flow</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 font-medium truncate">
                {job.booking_number} · {job.contact_name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 shrink-0 rounded-full bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-slate-400 hover:text-gray-800 flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Flow Body */}
        <div className="px-5 py-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {/* STEP 1: Assignment Banner */}
          <div className="premium-bezel p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-gray-700 dark:text-slate-300">
              <span className="w-5 h-5 rounded-full bg-gray-900 text-white flex items-center justify-center text-[10px] font-bold">1</span>
              <span>Pickup Assigned & Reached Sender</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border border-emerald-200">
              Rider at Location
            </span>
          </div>

          {/* STEP 2: Customer Handover Verification (Pickup OTP) */}
          <div className={`p-4.5 rounded-2xl border transition-all ${
            pickupVerified
              ? 'bg-emerald-50/70 dark:bg-emerald-500/20 border-emerald-200 text-emerald-900'
              : 'bg-[var(--bg-card)] border-gray-200 dark:border-white/10 shadow-sm'
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  pickupVerified ? 'bg-emerald-600 text-white' : 'bg-[var(--brand-primary)] text-white'
                }`}>2</span>
                <span className="text-sm font-bold text-gray-900 dark:text-white">
                  {pickupVerified ? 'Customer Handover Verified' : 'Customer Handover Verification'}
                </span>
              </div>
              {pickupVerified && (
                <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 rounded-lg">
                  <CheckCircle2 size={13} /> Verified
                </span>
              )}
            </div>

            {!pickupVerified ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                  Request the customer to share their 6-digit WhatsApp Pickup Authorization OTP to confirm parcel handover.
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRequestPickupOtp}
                    disabled={requestingPickupOtp || pickupCooldown > 0}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)] hover:bg-[var(--brand-muted)] disabled:opacity-60 transition-colors"
                  >
                    {requestingPickupOtp ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Send size={13} />
                    )}
                    {pickupCooldown > 0
                      ? `Resend in ${pickupCooldown}s`
                      : pickupOtpSent
                      ? 'Resend Pickup OTP'
                      : 'Send Pickup OTP via WhatsApp'}
                  </button>
                </div>

                {pickupOtpSent && (
                  <div className="pt-1 flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pickupOtp}
                      onChange={(e) => setPickupOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter 6-digit OTP"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-white/15 text-sm font-bold tracking-widest text-center focus:ring-2 focus:ring-[var(--brand-muted)] focus:border-[var(--brand-muted)] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyPickupOtp}
                      disabled={verifyingPickupOtp || pickupOtp.length < 4}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-hover)] disabled:opacity-50 transition-colors flex items-center gap-1.5"
                    >
                      {verifyingPickupOtp ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                      Verify
                    </button>
                  </div>
                )}

                {pickupError && (
                  <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                    <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                    <span>{pickupError}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Physical parcel handover authorized by customer.
              </div>
            )}
          </div>

          {/* STEP 3 (CASH ONLY): Cash Collection Confirmation */}
          {isCash ? (
            <div className={`p-4.5 rounded-2xl border transition-all ${
              cashCollected
                ? 'bg-emerald-50/70 dark:bg-emerald-500/20 border-emerald-200 text-emerald-900'
                : 'bg-[var(--bg-card)] border-[var(--brand-muted)] shadow-sm'
            }`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    cashCollected ? 'bg-emerald-600 text-white' : 'bg-[var(--brand-primary)] text-white'
                  }`}>3</span>
                  <span className="text-sm font-bold text-gray-900 dark:text-white">
                    {cashCollected ? 'Cash Verified & Collected' : 'Cash-on-Pickup Collection'}
                  </span>
                </div>
                {cashCollected ? (
                  <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 rounded-lg">
                    <CheckCircle2 size={13} /> ₹{(job.amount_due ?? 0).toLocaleString('en-IN')} Paid
                  </span>
                ) : (
                  <span className="text-xs font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] px-2 py-0.5 rounded-lg">
                    Due: ₹{(job.amount_due ?? 0).toLocaleString('en-IN')}
                  </span>
                )}
              </div>

              {!cashCollected ? (
                <div className="mt-3 space-y-3">
                  <div className="p-3 bg-[var(--brand-light)] rounded-xl border border-[var(--brand-muted)]/80 flex items-center justify-between text-xs font-semibold text-[var(--brand-hover)]">
                    <span>Authoritative Amount:</span>
                    <span className="text-sm font-bold text-[var(--brand-hover)]">₹{(job.amount_due ?? 0).toLocaleString('en-IN')}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRequestCashOtp}
                      disabled={requestingCashOtp || cashCooldown > 0}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)] hover:bg-[var(--brand-muted)] disabled:opacity-60 transition-colors"
                    >
                      {requestingCashOtp ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                      {cashCooldown > 0
                        ? `Resend in ${cashCooldown}s`
                        : cashOtpSent
                        ? 'Resend Cash OTP'
                        : 'Send Cash OTP via WhatsApp'}
                    </button>
                  </div>

                  {cashOtpSent && (
                    <div className="space-y-2 pt-1">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={cashOtp}
                          onChange={(e) => setCashOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="4-digit Cash OTP"
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-white/15 text-sm font-bold tracking-widest text-center focus:ring-2 focus:ring-[var(--brand-muted)] focus:border-[var(--brand-muted)] outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyCashOtp}
                          disabled={verifyingCashOtp || cashOtp.length < 4}
                          className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-primary)] text-white hover:bg-[#245C2C] disabled:opacity-50 transition-colors flex items-center gap-1.5"
                        >
                          {verifyingCashOtp ? <Loader2 size={14} className="animate-spin" /> : <BadgeIndianRupee size={14} />}
                          Confirm Cash
                        </button>
                      </div>

                      <input
                        type="text"
                        value={receiptNumber}
                        onChange={(e) => setReceiptNumber(e.target.value)}
                        placeholder="Manual Receipt No. (Optional)"
                        className="premium-bezel w-full px-3.5 py-2 text-xs font-medium outline-none focus:border-gray-400 dark:focus:border-white/30"
                      />
                    </div>
                  )}

                  {cashError && (
                    <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                      <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                      <span>{cashError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  Cash payment confirmed via customer OTP. Transaction recorded.
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-white/10 flex items-center justify-between text-xs font-medium text-gray-500 dark:text-slate-400">
              <span>Step 3: Cash Collection</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 bg-gray-200/70 px-2 py-0.5 rounded-md">
                Not Applicable (Prepaid)
              </span>
            </div>
          )}

          {/* STEP 3.5: Doorstep Parcel Condition Photo Capture */}
          <div className={`rounded-2xl border transition-all overflow-hidden ${
            packagePhotoSaved ? 'bg-emerald-50/70 dark:bg-emerald-500/20 border-emerald-200' : 'bg-[var(--bg-card)] border-gray-200 dark:border-white/10 shadow-sm'
          }`}>
            <div className="p-4.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera size={16} className={packagePhotoSaved ? 'text-emerald-700' : 'text-gray-600 dark:text-slate-400'} />
                  <span className="text-sm font-bold text-gray-900 dark:text-white">Parcel Condition Photo</span>
                </div>
                {packagePhotoSaved && (
                  <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 rounded-lg">
                    <CheckCircle2 size={13} /> Photo Recorded
                  </span>
                )}
              </div>

              <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                Capture photo of the box / package at sender&apos;s doorstep before loading for transit.
              </p>

              {packagePhotoPreview ? (
                <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={packagePhotoPreview} alt="Parcel condition" className="w-full h-full object-cover" />
                  <label className="absolute bottom-2 right-2 flex items-center gap-1.5 px-3 py-1.5 bg-black/70 hover:bg-black text-white text-[11px] font-bold rounded-xl cursor-pointer transition-colors">
                    <Camera size={12} /> Retake
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePackagePhotoSelect} />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-gray-200 dark:border-white/10 hover:border-[var(--brand-hover)] rounded-2xl cursor-pointer bg-gray-50/70 dark:bg-gray-500/20 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 transition-colors">
                  <Camera size={20} className="text-gray-500 dark:text-slate-400 mb-1.5" />
                  <span className="text-xs font-bold text-gray-800 dark:text-slate-200">Take Photo of Parcel</span>
                  <span className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">Captures packaging condition at customer doorstep</span>
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePackagePhotoSelect} />
                </label>
              )}

              {savingPackagePhoto && (
                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 font-medium">
                  <Loader2 size={13} className="animate-spin text-emerald-600" />
                  <span>Uploading doorstep parcel photo...</span>
                </div>
              )}

              {packagePhotoError && (
                <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                  <span>{packagePhotoError}</span>
                </div>
              )}
            </div>
          </div>

          {/* OPTIONAL: On-Site Parcel Weight Verification */}
          <div className={`rounded-2xl border transition-all overflow-hidden ${
            weightSaved ? 'bg-emerald-50/70 dark:bg-emerald-500/20 border-emerald-200' : 'bg-[var(--bg-card)] border-gray-200 dark:border-white/10 shadow-sm'
          }`}>
            <button
              type="button"
              onClick={() => setWeightExpanded((v) => !v)}
              className="w-full flex items-center justify-between gap-2 p-4.5"
            >
              <div className="flex items-center gap-2">
                <Scale size={16} className={weightSaved ? 'text-emerald-700' : 'text-gray-500 dark:text-slate-400'} />
                <span className="text-sm font-bold text-gray-900 dark:text-white">
                  {weightSaved ? 'Parcel Weight Verified' : 'Verify Parcel Weight'}
                </span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-slate-400">
                  Optional
                </span>
              </div>
              <div className="flex items-center gap-2">
                {weightSaved && (
                  <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 rounded-lg">
                    <CheckCircle2 size={13} /> Saved
                  </span>
                )}
                <ChevronDown size={16} className={`text-gray-400 dark:text-slate-500 transition-transform ${weightExpanded ? 'rotate-180' : ''}`} />
              </div>
            </button>

            {weightExpanded && (
              <div className="px-4.5 pb-4.5 space-y-3">
                {weightSaved ? (
                  <div className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    {parsedScaleWeight.toFixed(2)} kg on file with photo evidence
                    {savedMismatchPct != null && savedMismatchPct > 10 ? ' — flagged for freight review.' : '.'}
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                      Re-weigh the parcel on-site and photograph the scale. Booked weight: <strong>{bookedWeight.toFixed(2)} kg</strong>.
                    </p>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        min="0.05"
                        value={scaleWeight}
                        onChange={(e) => setScaleWeight(e.target.value)}
                        className="premium-bezel w-full px-4 py-3 text-base font-black text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/25"
                        placeholder="e.g. 2.50"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 dark:text-slate-500">KG</span>
                    </div>

                    {isWeightMismatch && (
                      <div className="p-2.5 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 rounded-xl text-xs font-medium text-amber-800 flex items-start gap-2 animate-in fade-in duration-150">
                        <AlertTriangle size={15} className="mt-0.5 text-amber-600 shrink-0" />
                        <div>
                          <strong>Weight Mismatch:</strong> {weightMismatchPct.toFixed(1)}% off booked weight. This will be flagged for freight review.
                        </div>
                      </div>
                    )}

                    {scalePhotoPreview ? (
                      <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 aspect-video flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={scalePhotoPreview} alt="Scale reading" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => { setScalePhoto(null); setScalePhotoPreview(null); }}
                          className="absolute top-2 right-2 p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition-colors"
                          title="Remove photo"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-gray-200 dark:border-white/10 hover:border-[var(--brand-hover)] rounded-2xl cursor-pointer bg-gray-50/70 dark:bg-gray-500/20 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 transition-colors">
                        <Camera size={18} className="text-gray-500 dark:text-slate-400 mb-1.5" />
                        <span className="text-xs font-bold text-gray-700 dark:text-slate-300">Capture scale photo</span>
                        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleScalePhotoSelect} />
                      </label>
                    )}

                    {weightError && (
                      <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                        <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                        <span>{weightError}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveWeight}
                      disabled={savingWeight}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)] hover:bg-[var(--brand-muted)] disabled:opacity-60 transition-colors"
                    >
                      {savingWeight ? <Loader2 size={13} className="animate-spin" /> : <Scale size={13} />}
                      Save Weight Verification
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {completeError && (
            <div className="p-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl text-xs font-semibold text-red-700 flex items-start gap-2">
              <ShieldAlert size={16} className="mt-0.5 flex-shrink-0" />
              <span>{completeError}</span>
            </div>
          )}
        </div>

        {/* STEP 4: Complete Pickup Action Bar */}
        <div className="px-5 py-4 bg-[var(--bg-card)] border-t border-gray-100 dark:border-white/10 flex items-center gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={completing}
            className="px-4 py-3.5 rounded-2xl text-xs font-bold text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 disabled:opacity-50 transition-colors"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handleCompletePickup}
            disabled={!isReadyToComplete || completing}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold text-white bg-[#171A17] hover:bg-black disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_4px_14px_rgba(0,0,0,0.15)] transition-all"
          >
            {completing ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Completing Pickup…</span>
              </>
            ) : (
              <>
                <PackageCheck size={16} />
                <span>Complete Pickup & Send WhatsApp</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
    </FullScreenPortal>
  );
}
