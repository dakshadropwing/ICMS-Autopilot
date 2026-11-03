'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { paymentsApi, shipmentsApi, walletApi, ShipmentOut, WalletSummary } from '@/lib/api';
import { CheckCircle, XCircle, Loader2, CreditCard, Shield, Lock, Wallet, Banknote } from 'lucide-react';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { errorMessage } from '@/lib/errorMessage';
import { fadeUp } from '@/lib/motion';

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: Record<string, unknown>) => void) => void;
    };
  }
}

export default function PaymentPage() {
  const { shipmentId } = useParams<{ shipmentId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const walletDebitFailed = searchParams.get('wallet_failed') === '1';
  const { hasFeature } = useFeatureFlags();
  const walletEnabled = hasFeature('wallet');

  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'failed'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [codBusy, setCodBusy] = useState(false);
  const [codError, setCodError] = useState('');
  const payingRef = useRef(false);
  // Guards state updates from async callbacks (Razorpay's handler/ondismiss,
  // the create-order/verify calls) that can resolve after the user has
  // already navigated away from this page.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    shipmentsApi.get(Number(shipmentId))
      .then((s) => { if (mountedRef.current) setShipment(s); })
      .catch(() => { if (mountedRef.current) setErrorMsg('Could not load shipment.'); })
      .finally(() => { if (mountedRef.current) setLoading(false); });
  }, [shipmentId]);

  useEffect(() => {
    if (!walletEnabled) return;
    walletApi.getBalance()
      .then((w) => { if (mountedRef.current) setWallet(w); })
      .catch(() => { /* the wallet option is simply not offered */ });
  }, [walletEnabled]);

  // Wallet money already applied to this shipment is not charged again.
  const total = shipment?.total_price || 0;
  const walletUsed = shipment?.wallet_amount_used || 0;
  const amountDue = Math.max(0, Math.round((total - walletUsed) * 100) / 100);

  // Don't lose the booking: after a failed online payment the customer can keep it
  // and pay cash at pickup instead.
  const handleSwitchToCod = async () => {
    if (!shipment || codBusy) return;
    setCodBusy(true);
    setCodError('');
    try {
      const updated = await shipmentsApi.switchToCod(shipment.id);
      if (!mountedRef.current) return;
      router.push(`/confirmation?booking=${updated.booking_number}&shipment_id=${shipment.id}&total=${(updated.total_price || 0).toFixed(2)}`);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setCodError(errorMessage(err, 'Could not switch to Cash on Pickup. Please try again or contact support.'));
      setCodBusy(false);
    }
  };

  const codOption = shipment && amountDue > 0 && walletUsed <= 0 ? (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
      <div className="flex items-start gap-3">
        <Banknote className="w-5 h-5 text-[var(--brand-primary)] mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">Pay cash at pickup instead</p>
          <p className="text-xs text-slate-600 mt-0.5">Keep this booking and hand ₹{amountDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })} to our executive when your parcel is collected.</p>
        </div>
      </div>
      {codError && <p role="alert" className="mt-2 text-xs text-red-700">{codError}</p>}
      <button
        onClick={handleSwitchToCod}
        disabled={codBusy}
        className="mt-3 w-full border-2 border-[var(--brand-primary)] text-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white disabled:opacity-60 font-medium py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
      >
        {codBusy ? <><Loader2 className="w-4 h-4 animate-spin" /> Confirming…</> : <>Book with Cash on Pickup</>}
      </button>
    </div>
  ) : null;

  const handleWalletPay = async () => {
    if (!shipment || payingRef.current) return;
    payingRef.current = true;
    setPaying(true);
    setErrorMsg('');
    try {
      // A fixed per-shipment key makes a retried click replay the first result.
      const res = await walletApi.payWithWallet(shipment.id, amountDue, `wallet-pay-${shipment.id}`);
      if (!mountedRef.current) return;
      if (res.payment_status !== 'paid') throw new Error('The wallet payment did not complete. Your wallet has not been fully charged — please try again.');
      setStatus('success');
      setTimeout(() => router.push(`/confirmation?booking=${res.booking_number}&shipment_id=${shipmentId}`), 1500);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      payingRef.current = false;
      setPaying(false);
      setErrorMsg(errorMessage(err, 'Wallet payment failed. Please try again.'));
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window.Razorpay !== 'undefined') { resolve(true); return; }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  };

  const handlePay = async () => {
    if (!shipment) return;
    // Belt-and-suspenders: `disabled={paying}` has a render-lag window on a
    // very fast double click, since setState commits are async. This ref
    // guards re-entrancy synchronously.
    if (payingRef.current) return;
    payingRef.current = true;
    setPaying(true);
    setErrorMsg('');

    try {
      let order;
      try {
        order = await paymentsApi.createOrder(Number(shipmentId));
      } catch (err: unknown) {
        // Give a clearer steer than the generic message for the common
        // "our server/gateway hiccuped" case vs. e.g. a validation error
        // ("shipment already paid") which already has a specific detail.
        const message = err instanceof Error ? err.message : '';
        if (/^HTTP 5\d\d/.test(message)) {
          throw new Error('Payment service is temporarily unavailable. Please try again in a moment.');
        }
        throw err instanceof Error ? err : new Error('Could not start payment. Try again.');
      }

      if (order.mock) {
        // Mock mode: auto-verify without Razorpay UI
        try {
          await paymentsApi.verify({
            razorpay_order_id: order.order_id,
            razorpay_payment_id: 'mock_payment_' + Date.now(),
            razorpay_signature: 'mock_signature',
          });
          if (!mountedRef.current) return;
          setStatus('success');
          setTimeout(() => router.push(`/confirmation?booking=${order.booking_number}&shipment_id=${shipmentId}`), 1500);
        } catch {
          if (!mountedRef.current) return;
          // Match the real-payment path below: verify failures always show
          // the full failed screen, never just the inline banner.
          payingRef.current = false;
          setPaying(false);
          setStatus('failed');
          setErrorMsg(`Payment verification failed for booking ${order.booking_number}. Please contact support.`);
        }
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!mountedRef.current) return;
      if (!scriptLoaded) throw new Error('Failed to load Razorpay checkout. Please check your internet connection.');

      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'UniEx Express',
        description: `Booking ${order.booking_number}`,
        order_id: order.order_id,
        handler: async (response: Record<string, unknown>) => {
          try {
            await paymentsApi.verify({
              razorpay_order_id: response.razorpay_order_id as string,
              razorpay_payment_id: response.razorpay_payment_id as string,
              razorpay_signature: response.razorpay_signature as string,
            });
            if (!mountedRef.current) return;
            setStatus('success');
            setTimeout(() => router.push(`/confirmation?booking=${order.booking_number}&shipment_id=${shipmentId}`), 1500);
          } catch {
            if (!mountedRef.current) return;
            payingRef.current = false;
            setPaying(false);
            setStatus('failed');
            setErrorMsg(
              `Payment verification failed for booking ${order.booking_number} ` +
              `(payment ID: ${response.razorpay_payment_id as string}). Please contact support with this reference.`
            );
          }
        },
        prefill: {
          name: shipment.sender_name,
          email: shipment.sender_email || '',
          contact: shipment.sender_phone || '',
        },
        theme: { color: '#1a56db' },
        modal: {
          // Ask for confirmation before the checkout closes on a stray Escape
          // press or backdrop click, so a payment isn't abandoned by accident.
          confirm_close: true,
          ondismiss: () => {
            if (!mountedRef.current) return;
            payingRef.current = false;
            setPaying(false);
            setErrorMsg('Payment cancelled.');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp: Record<string, unknown>) => {
        if (!mountedRef.current) return;
        const error = resp?.error as { description?: string; reason?: string } | undefined;
        payingRef.current = false;
        setStatus('failed');
        setPaying(false);
        setErrorMsg(error?.description || error?.reason || 'Payment failed. Please try again.');
      });
      rzp.open();
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      payingRef.current = false;
      setErrorMsg(err instanceof Error ? err.message : 'Payment failed. Try again.');
      setPaying(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-[var(--brand-dark)] flex items-center justify-center">
      <Loader2 className="w-10 h-10 animate-spin text-yellow-400" />
    </div>
  );

  if (status === 'success') return (
    <div
      className="min-h-screen relative flex items-center justify-center py-12 px-4 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/images/payment_bg_logistics.jpg')" }}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-900/85 to-slate-950/90 backdrop-blur-[2px]" />
      <motion.div variants={fadeUp} initial="hidden" animate="show" className="relative z-10 bg-white rounded-3xl p-8 sm:p-12 text-center shadow-2xl max-w-md w-full mx-4 border border-white/20">
        <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h2 className="text-2xl font-medium text-ink mb-2">Payment Successful!</h2>
        <p className="text-ink-soft">Redirecting to your booking confirmation...</p>
      </motion.div>
    </div>
  );

  if (status === 'failed') return (
    <div
      className="min-h-screen relative flex items-center justify-center py-12 px-4 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/images/payment_bg_logistics.jpg')" }}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-900/85 to-slate-950/90 backdrop-blur-[2px]" />
      <motion.div variants={fadeUp} initial="hidden" animate="show" className="relative z-10 bg-white rounded-3xl p-8 sm:p-12 text-center shadow-2xl max-w-md w-full mx-4 border border-white/20">
        <div className="w-20 h-20 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-6">
          <XCircle className="w-10 h-10 text-red-600" />
        </div>
        <h2 className="text-2xl font-medium text-ink mb-2">Payment Failed</h2>
        <p className="text-ink-soft mb-6 break-words">{errorMsg || 'Something went wrong. Please try again.'}</p>
        <button
          onClick={() => setStatus('idle')}
          className="bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white font-medium py-3 px-8 rounded-xl transition"
        >
          Try Again
        </button>
        <div className="mt-5 pt-5 border-t border-slate-100 space-y-4">
          {codOption}
          <p className="text-xs text-ink-soft">Need a different payment option?</p>
          <div className="flex flex-wrap gap-4 justify-center">
            <a href="/dashboard" className="text-sm font-medium text-[var(--brand-primary)] hover:underline">
              ← Back to Dashboard
            </a>
            <a href="/dashboard/support" className="text-sm font-medium text-slate-500 hover:text-slate-700 hover:underline">
              Contact Support
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );

  return (
    <div
      className="min-h-screen relative flex items-center justify-center py-12 px-4 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/images/payment_bg_logistics.jpg')" }}
    >
      {/* Dark gradient backdrop overlay for high contrast and rich atmosphere */}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-900/85 to-slate-950/90 backdrop-blur-[2px]" />

      <div className="relative z-10 w-full max-w-lg">
        {/* Card */}
        <motion.div variants={fadeUp} initial="hidden" animate="show" className="bg-white/95 backdrop-blur-md rounded-3xl shadow-2xl overflow-hidden border border-white/20">
          {/* Header */}
          <div className="bg-gradient-to-r from-[var(--brand-primary)] to-[var(--brand-dark)] px-8 py-6 text-white">
            <div className="flex items-center gap-3 mb-2">
              <CreditCard className="w-6 h-6 text-yellow-300" />
              <h1 className="text-xl font-medium font-display tracking-tight">Complete Payment</h1>
            </div>
            <p className="text-blue-100 text-sm">Secure payment powered by Razorpay</p>
          </div>

          <div className="p-8">
            {/* Shipment summary */}
            {shipment && (
              <div className="bg-slate-50 rounded-2xl p-5 mb-6 border border-slate-200">
                <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">Booking Summary</h3>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-slate-600">Air Waybill (AWB) #</span>
                  <span className="text-sm font-medium text-slate-900">{shipment.awb_number || shipment.booking_number}</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-slate-600">Courier</span>
                  <span className="text-sm font-medium text-slate-900">{shipment.courier_name || 'TBD'}</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-slate-600">Destination</span>
                  <span className="text-sm font-medium text-slate-900">{shipment.receiver_country}</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-slate-600">Weight</span>
                  <span className="text-sm font-medium text-slate-900">{shipment.chargeable_weight || shipment.actual_weight} kg</span>
                </div>
                {walletUsed > 0 && (
                  <>
                    <div className="flex justify-between items-center mb-2 text-sm">
                      <span className="text-slate-600">Total</span>
                      <span className="font-medium text-slate-900">₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between items-center mb-2 text-sm text-blue-700 font-semibold">
                      <span>Already paid from wallet</span>
                      <span className="font-medium">−₹{walletUsed.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </>
                )}
                <div className="border-t border-slate-200 mt-3 pt-3 flex justify-between items-center">
                  <span className="text-sm font-medium text-slate-700">{walletUsed > 0 ? 'Amount Due' : 'Total Amount'}</span>
                  <span className="text-xl font-bold font-display text-[var(--brand-dark)]">
                    ₹{amountDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}

            {walletDebitFailed && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 mb-5 text-sm">
                We couldn&apos;t take this payment from your wallet, so it is still unpaid. Your wallet balance is unchanged — you can try again below or pay by card / UPI.
              </div>
            )}

            {/* Error */}
            {errorMsg && (
              <>
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 mb-3 text-sm">
                  {errorMsg}
                </div>
                {codOption && <div className="mb-3">{codOption}</div>}
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5 text-sm text-amber-800">
                  <p className="font-medium text-amber-900 mb-1">Having trouble with this payment method?</p>
                  <p className="text-xs text-amber-700 mb-3">
                    If this payment method is unavailable, you can go back to your dashboard and contact our support team to arrange an alternative payment option.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <a href="/dashboard" className="text-xs font-semibold text-[var(--brand-primary)] hover:underline">
                      ← Back to Dashboard
                    </a>
                    <span className="text-amber-400">|</span>
                    <a href="/dashboard/support" className="text-xs font-semibold text-amber-700 hover:underline">
                      Contact Support
                    </a>
                  </div>
                </div>
              </>
            )}

            {/* Pay from wallet */}
            {walletEnabled && wallet && amountDue > 0 && (
              <div className="mb-5">
                <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2 font-medium text-blue-950"><Wallet className="w-4 h-4 text-brand" /> Wallet Balance</span>
                    <span className="font-bold text-blue-950 tabular-nums">₹{wallet.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {wallet.is_active && wallet.balance >= amountDue ? (
                    <button
                      onClick={handleWalletPay}
                      disabled={paying || !shipment}
                      className="mt-3 w-full bg-brand hover:bg-brand-dark disabled:opacity-60 text-white font-medium py-3 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                    >
                      {paying ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</> : <><Wallet className="w-4 h-4" /> Pay ₹{amountDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })} from wallet</>}
                    </button>
                  ) : (
                    <p className="mt-2 text-xs text-blue-900/80">
                      {wallet.is_active
                        ? <>Your balance is ₹{(amountDue - wallet.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })} short of this payment. <Link href="/dashboard/wallet?topup=1" className="font-semibold underline">Add money</Link></>
                        : 'Your wallet is suspended — please pay with card or UPI, or contact support.'}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 my-4 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />or pay by card / UPI<span className="h-px flex-1 bg-slate-200" /></div>
              </div>
            )}

            {/* Pay button */}
            <button
              onClick={handlePay}
              disabled={paying || !shipment || amountDue <= 0}
              className="w-full bg-gradient-to-r from-[var(--brand-primary)] to-[var(--brand-dark)] hover:from-[var(--brand-primary)] hover:to-[var(--brand-dark)] disabled:opacity-60 text-white font-semibold py-4 px-6 rounded-2xl text-lg transition flex items-center justify-center gap-3 shadow-lg shadow-blue-950/20 cursor-pointer"
            >
              {paying ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Processing...</>
              ) : (
                <><Lock className="w-5 h-5" /> Pay ₹{amountDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</>
              )}
            </button>

            {/* Trust signals */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="flex items-center gap-1"><Shield className="w-3.5 h-3.5" /> 256-bit SSL</span>
              <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5" /> PCI-DSS Compliant</span>
              <span>Razorpay Secured</span>
            </div>
          </div>
        </motion.div>

        {/* Back link */}
        <p className="text-center mt-4 text-slate-300 text-sm font-normal">
          <a href="/dashboard" className="hover:text-white transition">← Back to Dashboard</a>
        </p>
      </div>
    </div>
  );
}
