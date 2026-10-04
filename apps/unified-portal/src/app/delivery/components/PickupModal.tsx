'use client';

/**
 * Mobile Pickup Flow Sequence (User Requirement 18 & 21):
 *
 * STEP 1: Pickup Assigned
 * STEP 2: Customer Handover Verification (Pickup OTP via WhatsApp)
 * STEP 3: (CASH ONLY) Cash Collection Confirmation (Cash OTP via WhatsApp)
 * STEP 4: Complete Pickup & Automated WhatsApp Pickup Confirmation
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeIndianRupee,
  CheckCircle2,
  KeyRound,
  Loader2,
  PackageCheck,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { fieldApi, RunSheetJob } from '@/lib/api';

interface PickupModalProps {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function PickupModal({ job, onClose, onDone }: PickupModalProps) {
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

  // Handler: Request Pickup OTP
  const handleRequestPickupOtp = async () => {
    setRequestingPickupOtp(true);
    setPickupError(null);
    try {
      const res = await fieldApi.requestPickupOtp(job.id);
      setPickupOtpSent(true);
      setPickupCooldown(30);
    } catch (err) {
      setPickupError(err instanceof Error ? err.message : 'Could not request Pickup OTP.');
    } finally {
      setRequestingPickupOtp(false);
    }
  };

  // Handler: Verify Pickup OTP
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

  // Handler: Request Cash OTP
  const handleRequestCashOtp = async () => {
    setRequestingCashOtp(true);
    setCashError(null);
    try {
      const res = await fieldApi.requestCashOtp(job.id);
      setCashOtpSent(true);
      setCashCooldown(30);
    } catch (err) {
      setCashError(err instanceof Error ? err.message : 'Could not request Cash OTP.');
    } finally {
      setRequestingCashOtp(false);
    }
  };

  // Handler: Verify Cash OTP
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

  // Handler: Complete Pickup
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
      const res = await fieldApi.completePickup(job.id);
      onDone(`✅ Pickup completed for ${job.booking_number}. Customer notified.`);
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : 'Could not complete pickup.');
    } finally {
      setCompleting(false);
    }
  };

  const isReadyToComplete = pickupVerified && (!isCash || cashCollected);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-[#F8FAFC] w-full sm:max-w-lg sm:rounded-3xl rounded-t-3xl max-h-[92vh] flex flex-col shadow-2xl border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-gray-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100">
              <PackageCheck size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-medium text-gray-900 leading-tight">Pickup Verification Flow</h3>
              <p className="text-xs text-gray-500 font-normal truncate">
                {job.booking_number} · {job.contact_name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 shrink-0 rounded-full bg-gray-100 text-gray-500 hover:text-gray-800 flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Flow Body */}
        <div className="px-5 py-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {/* STEP 1: Assignment Banner */}
          <div className="p-3.5 bg-white rounded-2xl border border-gray-200 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
              <span className="w-5 h-5 rounded-full bg-gray-900 text-white flex items-center justify-center text-[10px] font-medium">1</span>
              <span>Pickup Assigned & Reached Sender</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              Rider at Location
            </span>
          </div>

          {/* STEP 2: Customer Handover Verification (Pickup OTP) */}
          <div className={`p-4.5 rounded-2xl border transition-all ${
            pickupVerified
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-white border-gray-200 shadow-sm'
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-medium ${
                  pickupVerified ? 'bg-emerald-600 text-white' : 'bg-[var(--brand-primary)] text-white'
                }`}>2</span>
                <span className="text-sm font-medium text-gray-900">
                  {pickupVerified ? 'Customer Handover Verified' : 'Customer Handover Verification'}
                </span>
              </div>
              {pickupVerified && (
                <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">
                  <CheckCircle2 size={13} /> Verified
                </span>
              )}
            </div>

            {!pickupVerified ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-gray-600 leading-relaxed">
                  Request the customer to share their 6-digit WhatsApp Pickup Authorization OTP to confirm parcel handover.
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRequestPickupOtp}
                    disabled={requestingPickupOtp || pickupCooldown > 0}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-[var(--brand-light)] text-[var(--brand-dark)] border border-[var(--brand-tint-border)] hover:bg-[var(--brand-light)] disabled:opacity-60 transition-colors"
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
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-medium tracking-widest text-center focus:ring-2 focus:ring-[var(--brand-tint-border)] focus:border-[var(--brand-tint-border)] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyPickupOtp}
                      disabled={verifyingPickupOtp || pickupOtp.length < 4}
                      className="px-4 py-2.5 rounded-xl text-xs font-medium bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary)] disabled:opacity-50 transition-colors flex items-center gap-1.5"
                    >
                      {verifyingPickupOtp ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                      Verify
                    </button>
                  </div>
                )}

                {pickupError && (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-start gap-1.5">
                    <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                    <span>{pickupError}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 text-xs text-emerald-800 font-normal flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Physical parcel handover authorized by customer.
              </div>
            )}
          </div>

          {/* STEP 3 (CASH ONLY): Cash Collection Confirmation */}
          {isCash ? (
            <div className={`p-4.5 rounded-2xl border transition-all ${
              cashCollected
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-white border-[var(--brand-tint-border)] shadow-sm'
            }`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-medium ${
                    cashCollected ? 'bg-emerald-600 text-white' : 'bg-[var(--brand-primary)] text-white'
                  }`}>3</span>
                  <span className="text-sm font-medium text-gray-900">
                    {cashCollected ? 'Cash Verified & Collected' : 'Cash-on-Pickup Collection'}
                  </span>
                </div>
                {cashCollected ? (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">
                    <CheckCircle2 size={13} /> ₹{(job.amount_due ?? 0).toLocaleString('en-IN')} Paid
                  </span>
                ) : (
                  <span className="text-xs font-medium text-[var(--brand-dark)] bg-[var(--brand-light)] px-2 py-0.5 rounded-lg">
                    Due: ₹{(job.amount_due ?? 0).toLocaleString('en-IN')}
                  </span>
                )}
              </div>

              {!cashCollected ? (
                <div className="mt-3 space-y-3">
                  <div className="p-3 bg-[var(--brand-light)] rounded-xl border border-[var(--brand-tint-border)]/80 flex items-center justify-between text-xs font-medium text-[var(--brand-dark)]">
                    <span>Authoritative Amount:</span>
                    <span className="text-sm font-medium text-[var(--brand-dark)]">₹{(job.amount_due ?? 0).toLocaleString('en-IN')}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRequestCashOtp}
                      disabled={requestingCashOtp || cashCooldown > 0}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-[var(--brand-light)] text-[var(--brand-dark)] border border-[var(--brand-tint-border)] hover:bg-[var(--brand-light)] disabled:opacity-60 transition-colors"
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
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-medium tracking-widest text-center focus:ring-2 focus:ring-[var(--brand-tint-border)] focus:border-[var(--brand-tint-border)] outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyCashOtp}
                          disabled={verifyingCashOtp || cashOtp.length < 4}
                          className="px-4 py-2.5 rounded-xl text-xs font-medium bg-[#2C6E35] text-white hover:bg-[#245C2C] disabled:opacity-50 transition-colors flex items-center gap-1.5"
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
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-normal outline-none focus:border-gray-400 bg-white"
                      />
                    </div>
                  )}

                  {cashError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-start gap-1.5">
                      <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                      <span>{cashError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 text-xs text-emerald-800 font-normal flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  Cash payment confirmed via customer OTP. Transaction recorded.
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200 flex items-center justify-between text-xs font-normal text-gray-500">
              <span>Step 3: Cash Collection</span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-gray-400 bg-gray-200/70 px-2 py-0.5 rounded-md">
                Not Applicable (Prepaid)
              </span>
            </div>
          )}

          {completeError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs font-medium text-red-700 flex items-start gap-2">
              <ShieldAlert size={16} className="mt-0.5 flex-shrink-0" />
              <span>{completeError}</span>
            </div>
          )}
        </div>

        {/* STEP 4: Complete Pickup Action Bar */}
        <div className="px-5 py-4 bg-white border-t border-gray-100 flex items-center gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={completing}
            className="px-4 py-3.5 rounded-2xl text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 transition-colors"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handleCompletePickup}
            disabled={!isReadyToComplete || completing}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-medium text-white bg-[#171A17] hover:bg-black disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_4px_14px_rgba(0,0,0,0.15)] transition-all"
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
  );
}
