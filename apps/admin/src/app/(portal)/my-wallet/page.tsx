'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi, WalletSummary } from '@/lib/api';
import { Wallet, Loader2, ArrowDownCircle, ArrowUpCircle, RefreshCw } from 'lucide-react';
import PageIntro from '../components/PageIntro';

function getTxnBadge(type: string) {
  const isCredit = ['credit', 'refund', 'bonus'].includes(type);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
      isCredit ? 'bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-700 border border-rose-500/20 dark:text-rose-400'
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Wallet}
          title="My Wallet"
          description="Your wallet balance and recent transaction history."
        />
        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={refreshing}
          className="premium-bezel p-2.5 text-[var(--text-secondary)] hover:text-emerald-700 hover:bg-[var(--bg-surface)] transition-all cursor-pointer shrink-0"
          title="Refresh"
        >
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      {error && (
        <div className="premium-bezel p-4 bg-rose-50 text-rose-800 text-xs font-semibold">{error}</div>
      )}

      {loading ? (
        <div className="premium-bezel p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
          <Loader2 size={32} className="animate-spin text-emerald-600" />
          <p className="text-xs font-bold">Loading your wallet...</p>
        </div>
      ) : wallet ? (
        <div className="flex flex-col gap-5">
          <div className="stat-card stat-card--emerald">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl"><Wallet size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Wallet Balance</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">{wallet.currency} {wallet.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">{wallet.is_active ? 'Active wallet' : 'Wallet disabled'}</p>
          </div>

          <div className="premium-bezel overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider">Recent Transactions</h4>
            </div>
            {wallet.transactions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[var(--text-muted)]">No transactions yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Balance After</th>
                      <th className="py-3 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)] font-medium">
                    {wallet.transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                        <td className="py-3 px-4">{getTxnBadge(t.transaction_type)}</td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">{t.description || t.reference_id || '—'}</td>
                        <td className={`py-3 px-4 text-right font-black ${t.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {t.amount >= 0 ? '+' : ''}₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[11px]">₹{t.balance_after.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3 px-4 text-[var(--text-muted)] text-[11px]">{t.created_at ? new Date(t.created_at).toLocaleString('en-IN') : '—'}</td>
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
