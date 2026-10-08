'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi, WalletSummary } from '@/lib/api';
import { Wallet, Loader2, ArrowDownCircle, ArrowUpCircle, RefreshCw } from 'lucide-react';
import { Button } from '@uniex/shared-ui';

function getTxnBadge(type: string) {
  const isCredit = ['credit', 'refund', 'bonus'].includes(type);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
      isCredit ? 'bg-emerald-100 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:text-rose-300'
    }`}>
      {isCredit ? <ArrowDownCircle size={10} /> : <ArrowUpCircle size={10} />}
      {type.replace(/_/g, ' ')}
    </span>
  );
}

export default function MyWalletPage() {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await walletApi.getBalance();
      setWallet(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your wallet');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="crm-smooth max-w-[1000px] mx-auto flex flex-col gap-6 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            My Wallet
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Your wallet balance and recent transaction history.
          </p>
        </div>
        <Button variant="outline" className="btn-compact" onClick={() => loadData(true)} disabled={refreshing}>
          <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </Button>
      </header>

      {error && (
        <div className="premium-bezel p-4 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 text-xs font-semibold">{error}</div>
      )}

      {loading ? (
        <div className="premium-bezel p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
          <Loader2 size={32} className="animate-spin text-emerald-600" />
          <p className="text-xs font-bold">Loading your wallet...</p>
        </div>
      ) : wallet ? (
        <div className="flex flex-col gap-5">
          <div className="rounded-2xl bg-gradient-to-br from-amber-800 to-amber-700 px-5 py-5 shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Wallet Balance</span>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white">
                <Wallet size={20} aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
              {wallet.currency} {wallet.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <p className="mt-2 text-xs font-medium text-white/80">{wallet.is_active ? 'Active wallet' : 'Wallet disabled'}</p>
          </div>

          <div className="premium-bezel overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-white/10">
              <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider">Recent Transactions</h4>
            </div>
            {wallet.transactions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">No transactions yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Balance After</th>
                      <th className="py-3 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                    {wallet.transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                        <td className="py-3 px-4">{getTxnBadge(t.transaction_type)}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{t.description || t.reference_id || '—'}</td>
                        <td className={`py-3 px-4 text-right font-black ${t.amount >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'}`}>
                          {t.amount >= 0 ? '+' : ''}₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[11px]">₹{t.balance_after.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px]">{t.created_at ? new Date(t.created_at).toLocaleString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
