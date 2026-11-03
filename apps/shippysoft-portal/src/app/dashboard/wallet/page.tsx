'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wallet, ArrowLeft, ArrowUpRight, ArrowDownLeft, Plus, CreditCard, Clock,
  CheckCircle2, AlertCircle, Loader2, ChevronLeft, ChevronRight, RefreshCw, X, ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { walletApi, type WalletSummary, type WalletTransaction } from '@/lib/api';
import { errorMessage } from '@/lib/errorMessage';
import { loadRazorpayScript } from '@/lib/razorpay';

const MIN_TOPUP = 100;
const MAX_TOPUP = 100000;
const QUICK_AMOUNTS = ['500', '1000', '2000', '5000'];
const PAGE_SIZE = 10;

const TYPE_LABELS: Record<string, string> = {
  credit: 'Wallet top-up',
  refund: 'Refund',
  bonus: 'Bonus credit',
  checkout_payment: 'Booking payment',
  debit: 'Debit',
};

const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isCredit = (t: WalletTransaction) => t.amount >= 0;

type Filter = 'all' | 'in' | 'out';

function WalletContent() {
  const { isLoggedIn, loading: authLoading, user } = useAuth();
  const { hasFeature } = useFeatureFlags();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);

  const [showTopup, setShowTopup] = useState(false);
  const [topupAmount, setTopupAmount] = useState('1000');
  const [processing, setProcessing] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const processingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoOpenedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!authLoading && !isLoggedIn) router.replace('/login?redirect=/dashboard/wallet');
  }, [authLoading, isLoggedIn, router]);

  const loadWallet = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    setError('');
    try {
      const data = await walletApi.getBalance();
      if (mountedRef.current) setWallet(data);
    } catch (err: unknown) {
      if (mountedRef.current) setError(errorMessage(err, 'Unable to retrieve your wallet.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [isLoggedIn]);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  // /dashboard/wallet?topup=1 (linked from checkout) opens the top-up dialog once.
  useEffect(() => {
    if (!autoOpenedRef.current && wallet?.is_active && searchParams.get('topup') === '1') {
      autoOpenedRef.current = true;
      setShowTopup(true);
    }
  }, [wallet, searchParams]);

  useEffect(() => {
    if (!showTopup) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !processingRef.current) setShowTopup(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showTopup]);

  const amountNum = Number(topupAmount);
  const amountError = useMemo(() => {
    if (!topupAmount || !Number.isFinite(amountNum)) return 'Enter an amount.';
    if (amountNum < MIN_TOPUP) return `Minimum top-up is ₹${MIN_TOPUP}.`;
    if (amountNum > MAX_TOPUP) return `Maximum top-up is ₹${MAX_TOPUP.toLocaleString('en-IN')} per transaction.`;
    return '';
  }, [topupAmount, amountNum]);

  const finishTopup = (updated: WalletSummary, amount: number) => {
    if (!mountedRef.current) return;
    setWallet(updated);
    setPage(1);
    setBanner({ type: 'success', text: `₹${inr(amount)} added to your wallet.` });
    setShowTopup(false);
  };

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountError || processingRef.current) return;
    processingRef.current = true;
    setProcessing(true);
    setBanner(null);
    const amount = Math.round(amountNum * 100) / 100;

    try {
      const order = await walletApi.createTopupOrder(amount);

      if (order.mock) {
        // Development gateway: no Razorpay UI, the backend credits the hinted amount.
        const updated = await walletApi.verifyTopup({
          razorpay_order_id: order.order_id,
          razorpay_payment_id: `mock_pay_${Date.now()}`,
          razorpay_signature: 'mock_signature',
          amount,
        });
        finishTopup(updated, amount);
        return;
      }

      if (!(await loadRazorpayScript())) {
        throw new Error('Payment gateway failed to load. Please check your connection and try again.');
      }
      if (!mountedRef.current) return;

      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'UniEx Courier',
        description: 'Wallet top-up',
        order_id: order.order_id,
        prefill: { name: user?.full_name || '', email: user?.email || '', contact: user?.phone || '' },
        theme: { color: '#2C6E35' },
        handler: async (response: Record<string, unknown>) => {
          try {
            // The credited amount is read from the Razorpay order server-side.
            const updated = await walletApi.verifyTopup({
              razorpay_order_id: response.razorpay_order_id as string,
              razorpay_payment_id: response.razorpay_payment_id as string,
              razorpay_signature: response.razorpay_signature as string,
            });
            finishTopup(updated, amount);
          } catch (err: unknown) {
            if (!mountedRef.current) return;
            setBanner({
              type: 'error',
              text: `${errorMessage(err, 'We could not confirm your payment.')} If money was debited it will be credited shortly — contact support with payment ID ${String(response.razorpay_payment_id || '')}.`,
            });
            setShowTopup(false);
          } finally {
            processingRef.current = false;
            if (mountedRef.current) setProcessing(false);
          }
        },
        modal: {
          confirm_close: true,
          ondismiss: () => {
            processingRef.current = false;
            if (mountedRef.current) setProcessing(false);
          },
        },
      });
      rzp.on('payment.failed', (resp: Record<string, unknown>) => {
        const err = resp?.error as { description?: string } | undefined;
        processingRef.current = false;
        if (!mountedRef.current) return;
        setProcessing(false);
        setBanner({ type: 'error', text: err?.description || 'Payment failed. You have not been charged.' });
      });
      rzp.open();
      return; // processing state is cleared by the handler / dismiss callbacks above
    } catch (err: unknown) {
      if (mountedRef.current) setBanner({ type: 'error', text: errorMessage(err, 'Top-up could not be started.') });
    }
    processingRef.current = false;
    if (mountedRef.current) setProcessing(false);
  };

  const transactions = wallet?.transactions ?? [];
  const filtered = useMemo(
    () => transactions.filter((t) => (filter === 'all' ? true : filter === 'in' ? isCredit(t) : !isCredit(t))),
    [transactions, filter],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (authLoading || (loading && !wallet)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-brand" />
          <p className="text-sm text-ink-muted">Loading your wallet…</p>
        </div>
      </div>
    );
  }

  if (!hasFeature('wallet')) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] py-12 px-4">
        <div className="max-w-md mx-auto text-center space-y-3">
          <Wallet size={32} className="mx-auto text-gray-300" />
          <h1 className="text-lg font-bold text-ink">Wallet is not available</h1>
          <p className="text-sm text-ink-muted">The UniEx wallet is not enabled for this account.</p>
          <Link href="/dashboard" className="btn-primary inline-flex py-2.5 px-5 text-sm font-bold">Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink-soft hover:text-brand transition-colors">
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
          <span className="text-xs text-ink-muted">UniEx Wallet</span>
        </div>

        {banner && (
          <div role={banner.type === 'error' ? 'alert' : 'status'} className={`p-4 rounded-xl text-xs sm:text-sm font-medium flex items-start justify-between gap-3 border ${
            banner.type === 'success' ? 'bg-emerald-50 text-emerald-900 border-emerald-300' : 'bg-red-50 text-red-900 border-red-300'
          }`}>
            <div className="flex items-start gap-2">
              {banner.type === 'success' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss" className="cursor-pointer text-gray-500 hover:text-ink shrink-0">
              <X size={15} />
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="p-4 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={loadWallet} className="font-semibold underline cursor-pointer shrink-0">Retry</button>
          </div>
        )}

        {wallet && !wallet.is_active && (
          <div role="alert" className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm flex items-start gap-2">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>Your wallet is currently suspended. You can view your history, but top-ups and wallet payments are disabled. Please contact support.</span>
          </div>
        )}

        {/* Balance */}
        <div className="bg-gradient-to-br from-[#0F2B13] to-[#0A1D0D] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-48 h-48 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 text-emerald-300 text-xs uppercase tracking-wider font-semibold">
                <Wallet size={16} /> <span>Available balance</span>
              </div>
              <div className="text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums break-words">
                ₹{inr(wallet?.balance ?? 0)}
              </div>
              <p className="text-xs sm:text-sm text-emerald-100/80">
                Pay for bookings in one click. Refunds for cancelled shipments and approved claims are credited here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setBanner(null); setShowTopup(true); }}
              disabled={!wallet?.is_active}
              className="bg-brand hover:bg-brand-dark text-white px-6 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 min-h-11 cursor-pointer shrink-0 border border-emerald-400/30 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus size={16} /> Add money
            </button>
          </div>
        </div>

        {/* History */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] p-4 sm:p-8 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                <Clock size={18} className="text-brand" /> Transaction history
              </h2>
              <p className="text-xs text-ink-muted">Top-ups, booking payments and refunds</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
                {([['all', 'All'], ['in', 'Money in'], ['out', 'Money out']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { setFilter(id); setPage(1); }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      filter === id ? 'bg-white text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={loadWallet} className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 cursor-pointer">
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CreditCard size={32} className="mx-auto text-gray-300" />
              <p className="text-sm font-bold text-ink">{transactions.length === 0 ? 'No wallet activity yet' : 'No transactions match this filter'}</p>
              {transactions.length === 0 && <p className="text-xs text-ink-muted">Money you add and refunds you receive will appear here.</p>}
            </div>
          ) : (
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-bold text-gray-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Details</th>
                      <th className="py-3 px-3">Reference</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((tx) => {
                      const credit = isCredit(tx);
                      return (
                        <tr key={tx.id} className="hover:bg-gray-50/60 transition-colors">
                          <td className="py-3 px-3 text-xs text-ink-muted whitespace-nowrap">
                            {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5 font-semibold text-ink">
                              {credit ? <ArrowDownLeft size={14} className="text-emerald-600 shrink-0" /> : <ArrowUpRight size={14} className="text-red-600 shrink-0" />}
                              <span>{TYPE_LABELS[tx.transaction_type] ?? tx.transaction_type.replace(/_/g, ' ')}</span>
                            </div>
                            {tx.description && <p className="text-xs text-ink-muted mt-0.5 ml-5">{tx.description}</p>}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-ink-soft">{tx.reference_id || '—'}</td>
                          <td className={`py-3 px-3 text-right font-bold tabular-nums whitespace-nowrap ${credit ? 'text-emerald-700' : 'text-gray-900'}`}>
                            {credit ? '+' : '−'}₹{inr(Math.abs(tx.amount))}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-ink-muted text-xs tabular-nums whitespace-nowrap">₹{inr(tx.balance_after)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="block sm:hidden space-y-3">
                {rows.map((tx) => {
                  const credit = isCredit(tx);
                  return (
                    <div key={tx.id} className="p-3.5 rounded-xl border border-gray-100 bg-gray-50/40 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-ink min-w-0">
                          {credit ? <ArrowDownLeft size={15} className="text-emerald-600 shrink-0" /> : <ArrowUpRight size={15} className="text-red-600 shrink-0" />}
                          <span>{TYPE_LABELS[tx.transaction_type] ?? tx.transaction_type.replace(/_/g, ' ')}</span>
                        </div>
                        <span className={`font-extrabold text-sm shrink-0 tabular-nums ${credit ? 'text-emerald-700' : 'text-gray-900'}`}>
                          {credit ? '+' : '−'}₹{inr(Math.abs(tx.amount))}
                        </span>
                      </div>
                      {tx.description && <p className="text-ink-muted">{tx.description}</p>}
                      <div className="flex items-center justify-between gap-2 text-ink-muted pt-1 border-t border-gray-100 text-[11px]">
                        <span>{tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}</span>
                        {tx.reference_id && <span className="font-mono truncate">Ref: {tx.reference_id}</span>}
                        <span className="tabular-nums shrink-0">Bal ₹{inr(tx.balance_after)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-xs text-ink-muted">Page {currentPage} of {totalPages}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label="Previous page" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1} className="p-2 rounded-xl border border-gray-200 disabled:opacity-30 hover:bg-gray-50 cursor-pointer">
                      <ChevronLeft size={16} />
                    </button>
                    <button type="button" aria-label="Next page" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage === totalPages} className="p-2 rounded-xl border border-gray-200 disabled:opacity-30 hover:bg-gray-50 cursor-pointer">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
              {transactions.length >= 30 && (
                <p className="text-[11px] text-ink-muted text-center">Showing your most recent 30 transactions.</p>
              )}
            </>
          )}
        </div>

        {/* Top-up dialog */}
        <AnimatePresence>
          {showTopup && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
              onClick={() => { if (!processingRef.current) setShowTopup(false); }}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="topup-title"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Wallet size={18} className="text-brand" />
                    <h3 id="topup-title" className="text-lg font-bold text-ink">Add money to wallet</h3>
                  </div>
                  <button type="button" aria-label="Close" disabled={processing} onClick={() => setShowTopup(false)} className="text-gray-400 hover:text-ink cursor-pointer disabled:opacity-40">
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleTopup} className="space-y-4">
                  <div>
                    <span className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">Quick amounts</span>
                    <div className="grid grid-cols-4 gap-2">
                      {QUICK_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTopupAmount(amt)}
                          className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            topupAmount === amt ? 'bg-brand text-white border-brand shadow-xs' : 'bg-gray-50 border-gray-200 text-ink hover:bg-gray-100'
                          }`}
                        >
                          ₹{Number(amt).toLocaleString('en-IN')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="topup-amount" className="block text-xs font-bold text-ink uppercase tracking-wider mb-1.5">
                      Or enter an amount (INR)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-sm">₹</span>
                      <input
                        id="topup-amount"
                        type="number"
                        inputMode="decimal"
                        min={MIN_TOPUP}
                        max={MAX_TOPUP}
                        step="1"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                        aria-invalid={!!amountError}
                        className="w-full border-2 border-hairline rounded-xl pl-8 pr-3 py-2.5 text-sm sm:text-base font-bold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                      />
                    </div>
                    {amountError ? (
                      <p className="text-[11px] text-red-600 mt-1 font-medium">{amountError}</p>
                    ) : (
                      <p className="text-[11px] text-ink-muted mt-1">₹{MIN_TOPUP} – ₹{MAX_TOPUP.toLocaleString('en-IN')} per top-up. UPI, cards and net banking supported.</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                    <ShieldCheck size={13} className="text-brand shrink-0" /> Payments are processed securely by Razorpay.
                  </div>

                  <div className="pt-1 flex items-center justify-end gap-2.5">
                    <button type="button" disabled={processing} onClick={() => setShowTopup(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold hover:bg-gray-50 min-h-11 cursor-pointer disabled:opacity-40">
                      Cancel
                    </button>
                    <button type="submit" disabled={processing || !!amountError} className="btn-primary py-2.5 px-6 text-xs sm:text-sm font-bold min-h-11 shadow-xs flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
                      {processing ? (<><Loader2 size={15} className="animate-spin" /> Processing…</>) : `Pay ₹${amountError ? '—' : inr(amountNum)}`}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function WalletPage() {
  return (
    <Suspense fallback={null}>
      <WalletContent />
    </Suspense>
  );
}
