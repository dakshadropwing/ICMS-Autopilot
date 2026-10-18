'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { getApiBaseUrl } from '@/lib/api';
import {
  Wallet, ArrowLeft, ArrowUpRight, ArrowDownLeft, Plus,
  CreditCard, Clock, CheckCircle2, AlertCircle, Loader2,
  ChevronLeft, ChevronRight, ShieldCheck, RefreshCw, X
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface WalletTransaction {
  id: number;
  amount: number;
  transaction_type: string;
  reference_id?: string | null;
  description?: string | null;
  balance_after?: number | null;
  created_at?: string | null;
}

interface WalletSummary {
  user_id: number;
  balance: number;
  currency: string;
  is_active: boolean;
  transactions: WalletTransaction[];
}

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: Record<string, unknown>) => void) => void;
    };
  }
}

export default function WalletPage() {
  const { isLoggedIn, loading: authLoading, user } = useAuth();
  const router = useRouter();

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [topupAmount, setTopupAmount] = useState('1000');
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [processingTopup, setProcessingTopup] = useState(false);
  const [topupMsg, setTopupMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Pagination for transaction history
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      router.replace('/login?redirect=/dashboard/wallet');
    }
  }, [authLoading, isLoggedIn, router]);

  const loadWallet = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    setError('');

    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const apiUrl = getApiBaseUrl();

    try {
      const res = await fetch(`${apiUrl}/api/wallet/balance`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Failed to load wallet information.');
      }
      const data = await res.json();
      setWallet(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to retrieve wallet balance.');
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window.Razorpay !== 'undefined') {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  };

  const handleTopup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const amountNum = parseFloat(topupAmount);
    if (!amountNum || amountNum < 100) {
      setTopupMsg({ type: 'error', text: 'Minimum top-up amount is ₹100' });
      return;
    }

    setProcessingTopup(true);
    setTopupMsg(null);

    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const apiUrl = getApiBaseUrl();

    try {
      // 1. Create topup order
      const orderRes = await fetch(`${apiUrl}/api/wallet/topup/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ amount: amountNum }),
      });

      if (!orderRes.ok) {
        throw new Error('Failed to create topup order.');
      }

      const orderData = await orderRes.json();

      // 2. Check if mock mode
      if (orderData.mock || !orderData.razorpay_order_id) {
        const verifyRes = await fetch(`${apiUrl}/api/wallet/topup/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            razorpay_order_id: orderData.order_id || 'mock_order_' + Date.now(),
            razorpay_payment_id: 'mock_pay_' + Date.now(),
            razorpay_signature: 'mock_signature',
            amount: amountNum,
          }),
        });

        if (!verifyRes.ok) throw new Error('Verification failed.');
        const updated = await verifyRes.json();
        setWallet(updated);
        setTopupMsg({ type: 'success', text: `Successfully credited ₹${amountNum.toLocaleString('en-IN')} to your wallet!` });
        setShowTopupModal(false);
        return;
      }

      // 3. Trigger live Razorpay checkout on mobile/desktop
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) throw new Error('Payment gateway failed to load. Please check your internet connection.');

      const options = {
        key: orderData.key_id || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: Math.round(amountNum * 100),
        currency: 'INR',
        name: 'UniEx Courier',
        description: 'Wallet Top-up Credits',
        order_id: orderData.razorpay_order_id,
        prefill: {
          name: user?.full_name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: {
          color: '#2C6E35',
        },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch(`${apiUrl}/api/wallet/topup/verify`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            if (!verifyRes.ok) throw new Error('Payment verification failed.');
            const updated = await verifyRes.json();
            setWallet(updated);
            setTopupMsg({ type: 'success', text: `Successfully added ₹${amountNum.toLocaleString('en-IN')} to your wallet!` });
            setShowTopupModal(false);
          } catch (err: any) {
            setTopupMsg({ type: 'error', text: err?.message || 'Top-up verification failed' });
          }
        },
        modal: {
          ondismiss: () => {
            setProcessingTopup(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err: any) {
      setTopupMsg({ type: 'error', text: err?.message || 'Top-up could not be initiated.' });
    } finally {
      setProcessingTopup(false);
    }
  };

  if (authLoading || (loading && !wallet)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-brand" />
          <p className="text-sm text-ink-muted">Loading wallet balance…</p>
        </div>
      </div>
    );
  }

  const allTransactions = wallet?.transactions || [];
  const totalPages = Math.max(1, Math.ceil(allTransactions.length / pageSize));
  const paginatedTxs = allTransactions.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="min-h-screen bg-[var(--bg-page)] py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink-soft hover:text-brand transition-colors"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
          <span className="text-xs text-ink-muted">Customer Account Wallet</span>
        </div>

        {/* Message Banner */}
        {topupMsg && (
          <div className={`p-4 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-between gap-3 border ${
            topupMsg.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-red-50 text-red-900 border-red-300'
          }`}>
            <div className="flex items-center gap-2">
              {topupMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{topupMsg.text}</span>
            </div>
            <button onClick={() => setTopupMsg(null)} className="cursor-pointer text-gray-500 hover:text-ink">
              <X size={15} />
            </button>
          </div>
        )}

        {/* Wallet Balance Hero Card */}
        <div className="bg-gradient-to-br from-[#0F2B13] to-[#0A1D0D] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-48 h-48 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 text-xs uppercase tracking-wider font-semibold">
                <Wallet size={16} />
                <span>Available UniEx Credit Balance</span>
              </div>
              <div className="text-3xl sm:text-5xl font-extrabold tracking-tight">
                ₹{(wallet?.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-xs sm:text-sm text-emerald-100/80 font-normal">
                Use your wallet credits for instant 1-click international checkout without entering card details.
              </p>
            </div>

            <button
              onClick={() => setShowTopupModal(true)}
              className="bg-brand hover:bg-brand-dark text-white px-6 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 min-h-11 cursor-pointer shrink-0 border border-emerald-400/30"
            >
              <Plus size={16} /> Add Funds to Wallet
            </button>
          </div>
        </div>

        {/* Transaction History Section */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] p-4 sm:p-8 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                <Clock size={18} className="text-brand" /> Transaction History
              </h2>
              <p className="text-xs text-ink-muted">All debits, credits, and refund records</p>
            </div>
            <button
              onClick={loadWallet}
              className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>

          {allTransactions.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CreditCard size={32} className="mx-auto text-gray-300" />
              <p className="text-sm font-bold text-ink">No wallet transactions yet</p>
              <p className="text-xs text-ink-muted">Funds added or booking refunds will appear here automatically.</p>
            </div>
          ) : (
            <>
              {/* Desktop Table View (Hidden on mobile < 640px) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-bold text-gray-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Description</th>
                      <th className="py-3 px-3">Reference</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3 text-right">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paginatedTxs.map((tx) => {
                      const isCredit = tx.transaction_type === 'CREDIT' || tx.transaction_type === 'TOPUP' || tx.transaction_type === 'REFUND';
                      return (
                        <tr key={tx.id} className="hover:bg-gray-50/60 transition-colors">
                          <td className="py-3 px-3 text-xs text-ink-muted">
                            {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td className="py-3 px-3 font-semibold text-ink">
                            <div className="flex items-center gap-1.5">
                              {isCredit ? (
                                <ArrowDownLeft size={14} className="text-emerald-600 shrink-0" />
                              ) : (
                                <ArrowUpRight size={14} className="text-red-600 shrink-0" />
                              )}
                              <span>{tx.description || tx.transaction_type}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-ink-soft">
                            {tx.reference_id || '—'}
                          </td>
                          <td className={`py-3 px-3 text-right font-bold ${
                            isCredit ? 'text-emerald-700' : 'text-gray-900'
                          }`}>
                            {isCredit ? '+' : '-'}₹{Math.abs(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-ink-muted text-xs">
                            ₹{Number(tx.balance_after || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View (< 640px) */}
              <div className="block sm:hidden space-y-3">
                {paginatedTxs.map((tx) => {
                  const isCredit = tx.transaction_type === 'CREDIT' || tx.transaction_type === 'TOPUP' || tx.transaction_type === 'REFUND';
                  return (
                    <div
                      key={tx.id}
                      className="p-3.5 rounded-xl border border-gray-100 bg-gray-50/40 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-ink">
                          {isCredit ? (
                            <ArrowDownLeft size={15} className="text-emerald-600 shrink-0" />
                          ) : (
                            <ArrowUpRight size={15} className="text-red-600 shrink-0" />
                          )}
                          <span>{tx.description || tx.transaction_type}</span>
                        </div>
                        <span className={`font-extrabold text-sm shrink-0 ${
                          isCredit ? 'text-emerald-700' : 'text-gray-900'
                        }`}>
                          {isCredit ? '+' : '-'}₹{Math.abs(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-ink-muted pt-1 border-t border-gray-100 text-[11px]">
                        <span>{tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}</span>
                        {tx.reference_id && <span className="font-mono">Ref: {tx.reference_id}</span>}
                        <span>Bal: ₹{Number(tx.balance_after || 0).toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-xs text-ink-muted">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="p-2 rounded-xl border border-gray-200 disabled:opacity-30 hover:bg-gray-50"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="p-2 rounded-xl border border-gray-200 disabled:opacity-30 hover:bg-gray-50"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Top-Up Modal */}
        <AnimatePresence>
          {showTopupModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Wallet size={18} className="text-brand" />
                    <h3 className="text-lg font-bold text-ink">Add Funds to Wallet</h3>
                  </div>
                  <button onClick={() => setShowTopupModal(false)} className="text-gray-400 hover:text-ink cursor-pointer">
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleTopup} className="space-y-4">
                  {/* Quick Amount Chips */}
                  <div>
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                      Select Amount
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {['500', '1000', '2000', '5000'].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTopupAmount(amt)}
                          className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            topupAmount === amt
                              ? 'bg-brand text-white border-brand shadow-xs'
                              : 'bg-gray-50 border-gray-200 text-ink hover:bg-gray-100'
                          }`}
                        >
                          ₹{amt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1.5">
                      Or Enter Custom Amount (INR)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-sm">₹</span>
                      <input
                        type="number"
                        min="100"
                        step="50"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                        className="w-full border-2 border-hairline rounded-xl pl-8 pr-3 py-2.5 text-sm sm:text-base font-bold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                        required
                      />
                    </div>
                    <p className="text-[11px] text-ink-muted mt-1">Minimum top-up: ₹100. Supported: UPI, Cards, NetBanking.</p>
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowTopupModal(false)}
                      className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold hover:bg-gray-50 min-h-11"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={processingTopup}
                      className="btn-primary py-2.5 px-6 text-xs sm:text-sm font-bold min-h-11 shadow-xs flex items-center gap-2"
                    >
                      {processingTopup ? (
                        <>
                          <Loader2 size={15} className="animate-spin" /> Processing…
                        </>
                      ) : (
                        `Pay ₹${Number(topupAmount || 0).toLocaleString('en-IN')}`
                      )}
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
