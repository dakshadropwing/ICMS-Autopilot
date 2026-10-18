'use client';

import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { walletApi, WalletSummary, WalletTransaction } from '@/lib/api';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  RefreshCw,
  Search,
  Receipt,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  ShieldCheck,
  Copy,
  Check,
  Lock,
  CreditCard,
  QrCode,
  Sparkles,
  X,
  ChevronLeft,
  ChevronRight,
  Printer,
  Info,
} from 'lucide-react';
import Link from 'next/link';

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: Record<string, unknown>) => void) => void;
    };
  }
}

const PRESET_AMOUNTS = [500, 1000, 2000, 5000];

export default function CustomerWalletPage() {
  const { isLoggedIn, loading: authLoading, user } = useAuth();
  const router = useRouter();

  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Top-Up Modal State
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [topupAmount, setTopupAmount] = useState<number>(5000);
  const [customAmount, setCustomAmount] = useState<string>('5000');
  const [topupProcessing, setTopupProcessing] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<{
    tx: WalletTransaction;
    userName: string;
    userEmail: string;
  } | null>(null);

  // Ledger Filter & Pagination State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'credit' | 'debit'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Razorpay script loader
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

  // Auth Guard
  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      router.replace('/login?redirect=/wallet');
    }
  }, [authLoading, isLoggedIn, router]);

  // Fetch Wallet Balance and History
  const fetchWallet = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      const data = await walletApi.getBalance();
      setSummary(data);
    } catch (err: any) {
      console.error('Failed to load wallet:', err);
      setError(err?.message || 'Failed to load wallet details. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      fetchWallet();
    }
  }, [isLoggedIn, fetchWallet]);

  // Handle Preset or Custom Amount Selection
  const handleSelectPreset = (amount: number) => {
    setTopupAmount(amount);
    setCustomAmount(amount.toString());
    setTopupError(null);
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomAmount(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setTopupAmount(num);
    } else {
      setTopupAmount(0);
    }
    setTopupError(null);
  };

  // Initiate Razorpay Top-up
  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupAmount || topupAmount < 1) {
      setTopupError('Minimum top-up amount is ₹1.00');
      return;
    }

    setTopupProcessing(true);
    setTopupError(null);

    try {
      // 1. Create top-up order on backend
      const order = await walletApi.createTopupOrder(topupAmount);

      // Handle Mock Mode (for local development or testing without Razorpay live keys)
      if (order.mock) {
        const verifiedSummary = await walletApi.verifyTopup({
          razorpay_order_id: order.order_id,
          razorpay_payment_id: `mock_pay_${Date.now()}`,
          razorpay_signature: 'mock_sig',
          amount: topupAmount,
        });

        setSummary(verifiedSummary);
        setShowTopupModal(false);
        setTopupProcessing(false);

        // Find the latest transaction and trigger receipt modal
        const latestTx = verifiedSummary.transactions[0] || {
          id: Date.now(),
          amount: topupAmount,
          transaction_type: 'credit',
          reference_id: order.order_id,
          description: 'Wallet top-up via Razorpay',
          balance_after: verifiedSummary.balance,
          created_at: new Date().toISOString(),
        };

        setActiveReceipt({
          tx: latestTx,
          userName: user?.full_name || 'Customer',
          userEmail: user?.email || '',
        });
        return;
      }

      // 2. Load Razorpay script in live mode
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error('Could not initialize Razorpay checkout. Please check your internet connection.');
      }

      // 3. Open Razorpay Checkout modal
      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'UniEx Digital Wallet',
        description: `Wallet Top-up: ₹${topupAmount.toLocaleString('en-IN')}`,
        order_id: order.order_id,
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifiedSummary = await walletApi.verifyTopup({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
              amount: topupAmount,
            });

            setSummary(verifiedSummary);
            setShowTopupModal(false);
            setTopupProcessing(false);

            const latestTx = verifiedSummary.transactions[0] || {
              id: Date.now(),
              amount: topupAmount,
              transaction_type: 'credit',
              reference_id: resp.razorpay_order_id,
              description: 'Wallet top-up via Razorpay',
              balance_after: verifiedSummary.balance,
              created_at: new Date().toISOString(),
            };

            setActiveReceipt({
              tx: latestTx,
              userName: user?.full_name || 'Customer',
              userEmail: user?.email || '',
            });
          } catch (verErr: any) {
            console.error('Top-up verification failed:', verErr);
            setTopupError(
              `Payment succeeded but wallet credit verification failed: ${verErr.message || 'Please contact support.'}`
            );
            setTopupProcessing(false);
          }
        },
        prefill: {
          name: user?.full_name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: { color: '#047857' },
        modal: {
          confirm_close: true,
          ondismiss: () => {
            setTopupProcessing(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (failResp: any) => {
        setTopupProcessing(false);
        const desc = failResp?.error?.description || 'Payment was cancelled or declined.';
        setTopupError(desc);
      });
      rzp.open();
    } catch (err: any) {
      console.error('Topup initiation error:', err);
      setTopupProcessing(false);
      setTopupError(err?.message || 'Failed to initiate payment. Please try again.');
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filter & Search Logic for Transactions
  const filteredTransactions = useMemo(() => {
    if (!summary?.transactions) return [];

    return summary.transactions.filter((tx) => {
      // Type filtering
      const isCredit = ['credit', 'refund', 'bonus'].includes(tx.transaction_type);
      if (filterType === 'credit' && !isCredit) return false;
      if (filterType === 'debit' && isCredit) return false;

      // Search query filtering
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRef = tx.reference_id?.toLowerCase().includes(q) || false;
        const matchesDesc = tx.description?.toLowerCase().includes(q) || false;
        const matchesType = tx.transaction_type.toLowerCase().includes(q);
        const matchesAmount = tx.amount.toString().includes(q);
        return matchesRef || matchesDesc || matchesType || matchesAmount;
      }

      return true;
    });
  }, [summary, filterType, searchQuery]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, currentPage, pageSize]);

  const formatCurrency = (val: number) => {
    return `₹${val.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  if (authLoading || (loading && !summary)) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-700 animate-pulse mb-4 shadow-sm">
          <Wallet size={32} />
        </div>
        <h2 className="text-xl font-semibold text-slate-800">Loading your UniEx Wallet...</h2>
        <p className="text-sm text-slate-500 mt-1">Securing live ledger and balance details</p>
      </div>
    );
  }

  const balance = summary?.balance || 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 pt-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Navigation Breadcrumb / Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-1">
              <Link href="/dashboard" className="hover:text-emerald-700 transition">
                Dashboard
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-semibold">Wallet & Credits</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
              UniEx Digital Wallet
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                100% Secure
              </span>
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Instant checkout deductions, automated dispute refunds, and encrypted payment reserves.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => fetchWallet(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition"
              title="Refresh wallet balance"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin text-emerald-600' : 'text-slate-500'} />
              <span>Refresh</span>
            </button>
            <button
              onClick={() => {
                setTopupAmount(5000);
                setCustomAmount('5000');
                setShowTopupModal(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white text-sm font-semibold shadow-md shadow-emerald-900/10 hover:from-emerald-700 hover:to-teal-800 transition cursor-pointer"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Top Up Wallet</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-3">
            <AlertCircle size={18} className="shrink-0 text-rose-600" />
            <span className="flex-1">{error}</span>
            <button
              onClick={() => fetchWallet()}
              className="px-3 py-1 bg-white border border-rose-200 text-xs font-semibold rounded-lg hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* ── LIVE BALANCE HERO CARD ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-2 relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 p-7 sm:p-8 text-white shadow-xl ring-1 ring-white/10"
          >
            {/* Subtle background glow */}
            <div className="absolute -right-16 -top-16 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute right-20 -bottom-16 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col justify-between h-full min-h-[190px]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-emerald-400 border border-white/10">
                      <Wallet size={20} />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
                        Available Wallet Balance
                      </p>
                      <p className="text-xs text-slate-400 font-normal">UniEx Prepaid Account</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    <CheckCircle2 size={12} /> Active Account
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-3">
                  <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white font-mono">
                    {formatCurrency(balance)}
                  </span>
                  <span className="text-xs font-semibold text-slate-300 bg-white/10 px-2 py-0.5 rounded">
                    INR
                  </span>
                </div>
              </div>

              <div className="mt-8 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-6 text-xs text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-emerald-400" />
                    Auto-Applied on Bookings
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock size={14} className="text-emerald-400" />
                    Instant Settlement
                  </span>
                </div>

                <button
                  onClick={() => {
                    setTopupAmount(5000);
                    setCustomAmount('5000');
                    setShowTopupModal(true);
                  }}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} strokeWidth={3} />
                  <span>Top Up Now</span>
                </button>
              </div>
            </div>
          </motion.div>

          {/* Quick Perks / Info Panel */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="rounded-3xl bg-white p-7 border border-slate-200/80 shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
                  <Sparkles size={16} />
                </div>
                <h3 className="font-bold text-slate-900 text-sm">Why use UniEx Wallet?</h3>
              </div>
              <ul className="space-y-3 text-xs text-slate-600 mt-4 leading-relaxed">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Zero Gateway Failures:</strong> Bypass card &amp; OTP network timeouts during rapid courier booking.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Priority Refund Channel:</strong> Approved claims and weight adjustment refunds hit your balance instantly.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Split Payments:</strong> Combine wallet credits with cash or card when booking large shipments.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1">
                <Lock size={12} className="text-slate-400" />
                RBI &amp; PCI-DSS Compliant
              </span>
              <Link href="/support" className="text-emerald-700 font-semibold hover:underline">
                Need Help?
              </Link>
            </div>
          </motion.div>
        </div>

        {/* ── TRANSACTION LEDGER SECTION ── */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
          {/* Controls Bar */}
          <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                Transaction Ledger
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {filteredTransactions.length} records
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete audit history of credits, top-ups, and shipment deductions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Type Filter Pills */}
              <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-600">
                <button
                  onClick={() => {
                    setFilterType('all');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => {
                    setFilterType('credit');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'credit' ? 'bg-white text-emerald-700 shadow-2xs' : 'hover:text-slate-900'
                  }`}
                >
                  Credits
                </button>
                <button
                  onClick={() => {
                    setFilterType('debit');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    filterType === 'debit' ? 'bg-white text-rose-700 shadow-2xs' : 'hover:text-slate-900'
                  }`}
                >
                  Debits
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative min-w-[220px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search reference, booking..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Table */}
          {paginatedList.length === 0 ? (
            <div className="py-16 text-center px-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                <Receipt size={24} />
              </div>
              <h3 className="text-base font-semibold text-slate-800">No transactions found</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {searchQuery || filterType !== 'all'
                  ? 'No transactions match your current search and filter criteria.'
                  : 'Your wallet has no transactions yet. Top up ₹5,000 to get started with 1-click booking.'}
              </p>
              {searchQuery || filterType !== 'all' ? (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setFilterType('all');
                  }}
                  className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 rounded-xl transition"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  onClick={() => {
                    setTopupAmount(5000);
                    setCustomAmount('5000');
                    setShowTopupModal(true);
                  }}
                  className="mt-4 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition shadow-xs"
                >
                  Top Up ₹5,000 Now
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-6">Date &amp; Time</th>
                    <th className="py-3.5 px-6">Reference ID</th>
                    <th className="py-3.5 px-6">Type</th>
                    <th className="py-3.5 px-6">Description</th>
                    <th className="py-3.5 px-6 text-right">Amount</th>
                    <th className="py-3.5 px-6 text-right">Balance After</th>
                    <th className="py-3.5 px-6 text-center">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {paginatedList.map((tx) => {
                    const isCredit = ['credit', 'refund', 'bonus'].includes(tx.transaction_type);
                    const cleanRef = tx.reference_id || `TXN-${tx.id}`;

                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-4 px-6 whitespace-nowrap font-medium text-slate-600">
                          {formatDate(tx.created_at)}
                        </td>

                        <td className="py-4 px-6 whitespace-nowrap font-mono text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-800">{cleanRef}</span>
                            <button
                              onClick={() => handleCopy(cleanRef)}
                              className="text-slate-400 hover:text-slate-700 p-1 rounded"
                              title="Copy reference ID"
                            >
                              {copiedId === cleanRef ? (
                                <Check size={12} className="text-emerald-600" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                        </td>

                        <td className="py-4 px-6 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase ${
                              isCredit
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                                : 'bg-rose-50 text-rose-800 border border-rose-200/80'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDownLeft size={11} className="text-emerald-600" />
                            ) : (
                              <ArrowUpRight size={11} className="text-rose-600" />
                            )}
                            {tx.transaction_type}
                          </span>
                        </td>

                        <td className="py-4 px-6 text-slate-800 font-medium max-w-xs truncate">
                          {tx.description || (isCredit ? 'Wallet Top-up' : 'Shipment Payment')}
                        </td>

                        <td
                          className={`py-4 px-6 whitespace-nowrap text-right font-mono font-bold text-sm ${
                            isCredit ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatCurrency(tx.amount)}
                        </td>

                        <td className="py-4 px-6 whitespace-nowrap text-right font-mono text-slate-600">
                          {formatCurrency(tx.balance_after)}
                        </td>

                        <td className="py-4 px-6 whitespace-nowrap text-center">
                          <button
                            onClick={() =>
                              setActiveReceipt({
                                tx,
                                userName: user?.full_name || 'Customer',
                                userEmail: user?.email || '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 font-semibold text-[11px] text-slate-600 transition cursor-pointer"
                          >
                            <Receipt size={12} />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {filteredTransactions.length > 0 && (
            <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span>Show</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 focus:outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span>entries per page</span>
              </div>

              <div className="flex items-center gap-3 self-center sm:self-auto">
                <span>
                  Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── TOP-UP MODAL (Razorpay Standard Checkout + UPI QR Support) ── */}
      <AnimatePresence>
        {showTopupModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.18 }}
              className="bg-white rounded-3xl p-6 sm:p-7 w-full max-w-lg shadow-2xl relative border border-slate-100"
            >
              <button
                onClick={() => {
                  if (!topupProcessing) setShowTopupModal(false);
                }}
                disabled={topupProcessing}
                className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800">
                  <Wallet size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900 leading-tight">Top Up Digital Wallet</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Instant credit authorization via Razorpay</p>
                </div>
              </div>

              {topupError && (
                <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0 text-rose-600" />
                  <span>{topupError}</span>
                </div>
              )}

              <form onSubmit={handleTopupSubmit} className="space-y-5">
                {/* Preset Chips */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                    Select Quick Amount
                  </label>
                  <div className="grid grid-cols-4 gap-2.5">
                    {PRESET_AMOUNTS.map((amt) => {
                      const isSelected = topupAmount === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => handleSelectPreset(amt)}
                          className={`py-2.5 px-2 rounded-2xl text-xs font-bold font-mono transition border cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          ₹{amt.toLocaleString('en-IN')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Amount Field */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Or Enter Custom Amount (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold font-mono text-slate-400 text-base">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={customAmount}
                      onChange={(e) => handleCustomAmountChange(e.target.value)}
                      placeholder="e.g. 5000"
                      className="w-full pl-9 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl font-mono text-base font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-600 transition"
                      required
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1">
                    <Info size={12} className="text-slate-400" />
                    Minimum top-up is ₹1.00. No extra processing fees or taxes.
                  </p>
                </div>

                {/* Accepted Payment Gateway Banner */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-white rounded-lg border border-slate-200">
                      <QrCode size={16} className="text-emerald-700" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-800">Supported Methods</p>
                      <p className="text-[11px] text-slate-500">UPI QR Code, Google Pay, PhonePe, Cards, NetBanking</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                    <Lock size={12} />
                    <span>Razorpay</span>
                  </div>
                </div>

                {/* Submit Action */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={topupProcessing || !topupAmount || topupAmount < 1}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 disabled:opacity-50 text-white font-bold text-base shadow-lg shadow-emerald-900/20 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {topupProcessing ? (
                      <>
                        <RefreshCw size={18} className="animate-spin" />
                        <span>Authorizing with Gateway...</span>
                      </>
                    ) : (
                      <>
                        <Lock size={16} />
                        <span>Authorize ₹{topupAmount.toLocaleString('en-IN')} Top-up</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── RECEIPT MODAL (Appends transaction details and permits print) ── */}
      <AnimatePresence>
        {activeReceipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.16 }}
              className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-slate-100 overflow-hidden relative"
            >
              {/* Receipt Header Banner */}
              <div className="bg-gradient-to-br from-emerald-700 to-teal-900 text-white p-6 relative">
                <button
                  onClick={() => setActiveReceipt(null)}
                  className="absolute top-4 right-4 text-white/70 hover:text-white p-1 rounded-full hover:bg-white/10 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
                <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-3 text-white border border-white/20">
                  <CheckCircle2 size={22} />
                </div>
                <h3 className="text-xl font-extrabold tracking-tight">Payment Receipt</h3>
                <p className="text-xs text-emerald-200 mt-0.5">UniEx Digital Wallet Transaction Voucher</p>
              </div>

              {/* Receipt Body */}
              <div className="p-6 space-y-4 text-xs" id="printable-wallet-receipt">
                <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                  <span className="text-slate-500">Transaction Status</span>
                  <span className="font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full uppercase text-[10px] tracking-wide">
                    ✓ Verified &amp; Settled
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Amount</span>
                  <span className="font-mono font-extrabold text-lg text-slate-900">
                    {formatCurrency(activeReceipt.tx.amount)}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Transaction Type</span>
                  <span className="font-semibold text-slate-800 capitalize">
                    {activeReceipt.tx.transaction_type}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Reference ID</span>
                  <span className="font-mono font-semibold text-slate-800 text-[11px]">
                    {activeReceipt.tx.reference_id || `TXN-${activeReceipt.tx.id}`}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Date &amp; Time</span>
                  <span className="font-medium text-slate-700">
                    {formatDate(activeReceipt.tx.created_at)}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Customer Account</span>
                  <span className="font-medium text-slate-700">
                    {activeReceipt.userName}
                  </span>
                </div>

                <div className="flex justify-between items-center pt-3 border-t border-slate-100">
                  <span className="font-semibold text-slate-800">New Available Balance</span>
                  <span className="font-mono font-bold text-emerald-700 text-sm">
                    {formatCurrency(activeReceipt.tx.balance_after)}
                  </span>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
