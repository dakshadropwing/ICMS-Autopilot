'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { paymentsApi, shipmentsApi, walletApi, ShipmentOut } from '@/lib/api';
import { CheckCircle, XCircle, Loader2, CreditCard, Shield, Lock, Wallet, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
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

  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'failed'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const payingRef = useRef(false);
  // Guards state updates from async callbacks (Razorpay's handler/ondismiss,
  // the create-order/verify calls) that can resolve after the user has
  // already navigated away from this page.
  const mountedRef = useRef(true);

  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [payingWallet, setPayingWallet] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    shipmentsApi.get(Number(shipmentId))
      .then((s) => { if (mountedRef.current) setShipment(s); })
      .catch(() => { if (mountedRef.current) setErrorMsg('Could not load shipment.'); })
      .finally(() => { if (mountedRef.current) setLoading(false); });

    walletApi.getBalance()
      .then((w) => { if (mountedRef.current) setWalletBalance(w.balance); })
      .catch(() => {});
  }, [shipmentId]);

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

  const handlePayWallet = async () => {
    if (!shipment || payingWallet) return;
    setPayingWallet(true);
    setErrorMsg('');
    try {
      const res = await walletApi.payWithWallet(Number(shipmentId), shipment.total_price || 0);
      if (!mountedRef.current) return;
      if (res.success || res.payment_status === 'paid') {
        setStatus('success');
        setTimeout(() => router.push(`/confirmation?booking=${shipment.booking_number}&shipment_id=${shipmentId}`), 1500);
      } else {
        setErrorMsg('Wallet payment could not be processed. Please try another method.');
      }
    } catch (err: any) {
      if (!mountedRef.current) return;
      setErrorMsg(err?.message || 'Wallet deduction failed. Please try online payment.');
    } finally {
      if (mountedRef.current) setPayingWallet(false);
    }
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
      <Loader2 className="w-10 h-10 animate-spin text-emerald-300" />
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
        <div className="mt-5 pt-5 border-t border-slate-100">
          <p className="text-xs text-ink-soft mb-3">Need a different payment option?</p>
          <div className="flex flex-wrap gap-4 justify-center">
            <a href="/dashboard" className="text-sm font-medium text-[var(--brand-primary)] hover:underline">
              ← Back to Dashboard
            </a>
            <a href="/support" className="text-sm font-medium text-slate-400 hover:text-slate-600 hover:underline">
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
              <CreditCard className="w-6 h-6" />
              <h1 className="text-xl font-medium">Complete Payment</h1>
            </div>
            <p className="text-emerald-300 text-sm">Secure payment powered by Razorpay</p>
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
                <div className="border-t border-slate-200 mt-3 pt-3 flex justify-between items-center">
                  <span className="text-sm font-medium text-slate-700">Total Amount</span>
                  <span className="text-xl font-semibold text-[var(--brand-dark)]">
                    ₹{(shipment.total_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}

            {walletDebitFailed && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 mb-5 text-sm">
                We couldn&apos;t apply your wallet balance to this booking, so the full amount is due below. Your wallet balance is unchanged.
              </div>
            )}

            {/* Error */}
            {errorMsg && (
              <>
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 mb-3 text-sm">
                  {errorMsg}
                </div>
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
                    <a href="/support" className="text-xs font-semibold text-amber-700 hover:underline">
                      Contact Support
                    </a>
                  </div>
                </div>
              </>
            )}

            {/* Pay with Wallet Option if Balance Available */}
            {walletBalance !== null && walletBalance > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <Wallet size={15} className="text-emerald-700" />
                    <span>UniEx Wallet Credits</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-800">
                    ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <p className="text-xs text-emerald-700 mb-3">
                  {walletBalance >= (shipment?.total_price || 0)
                    ? 'You have sufficient wallet credits to pay for this shipment instantly.'
                    : `Your balance is ₹${walletBalance.toFixed(2)}. You can top up in your wallet.`}
                </p>
                {walletBalance >= (shipment?.total_price || 0) ? (
                  <button
                    onClick={handlePayWallet}
                    disabled={payingWallet || paying}
                    className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    {payingWallet ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Debiting Wallet...</>
                    ) : (
                      <><Wallet className="w-4 h-4" /> Pay ₹{(shipment?.total_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} from Wallet</>
                    )}
                  </button>
                ) : (
                  <Link
                    href="/wallet"
                    target="_blank"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 underline"
                  >
                    + Top Up Wallet in New Tab
                  </Link>
                )}
              </div>
            )}

            {/* Pay button */}
            <button
              onClick={handlePay}
              disabled={paying || payingWallet || !shipment}
              className="w-full bg-gradient-to-r from-[var(--brand-primary)] to-[var(--brand-dark)] hover:from-[var(--brand-primary)] hover:to-[var(--brand-dark)] disabled:opacity-60 text-white font-medium py-4 px-6 rounded-2xl text-lg transition flex items-center justify-center gap-3 shadow-lg shadow-emerald-900/30 cursor-pointer"
            >
              {paying ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Processing...</>
              ) : (
                <><Lock className="w-5 h-5" /> Pay ₹{((shipment?.total_price || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })} via Razorpay</>
              )}
            </button>

            {/* Trust signals */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="flex items-center gap-1"><Shield className="w-3.5 h-3.5" /> 256-bit SSL</span>
              <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5" /> PCI-DSS Compliant</span>
              <span>Razorpay Secured</span>
            </div>

            {/* Change Payment Method & Fallbacks (QA Bug #9) */}
            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Need another payment option?</span>
                <Link href="/dashboard" className="text-emerald-700 font-semibold hover:underline">
                  Change Payment Method
                </Link>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <Link href="/dashboard" className="hover:text-slate-600 transition flex items-center gap-1">
                  <ArrowLeft size={13} /> Back to Dashboard
                </Link>
                <Link href="/support" className="hover:text-slate-600 transition">
                  Contact Support
                </Link>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Back link */}
        <p className="text-center mt-4 text-slate-300 text-sm font-normal">
          <Link href="/dashboard" className="hover:text-white transition flex items-center justify-center gap-1">
            <ArrowLeft size={14} /> Back to Dashboard
          </Link>
        </p>
      </div>
    </div>
  );
}
