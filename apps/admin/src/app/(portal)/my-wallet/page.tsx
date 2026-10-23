'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi, WalletSummary } from '@/lib/api';
import { Wallet, Loader2, RefreshCw } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip } from '../components/crm/CrmDashboardPanels';
import WalletLedger from '../components/WalletLedger';

export default function MyWalletPage() {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setWallet(await walletApi.getBalance());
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
    <div className="crm-smooth w-full max-w-[1000px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={Wallet}
        title="My Wallet"
        description="Your incentive payouts and wallet balance."
        actions={
          <button type="button" onClick={() => loadData(true)} disabled={refreshing} className="btn-outline" title="Refresh">
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <div role="alert" className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => loadData()} className="underline cursor-pointer shrink-0">Retry</button>
        </div>
      )}

      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
          <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
          <p className="text-xs font-medium">Loading your wallet...</p>
        </div>
      ) : wallet ? (
        <div className="flex flex-col gap-5">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Wallet balance</span>
              <IconChip icon={Wallet} tone="brand" />
            </div>
            <div className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
              {wallet.currency} {wallet.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)] font-medium">
              {wallet.is_active ? 'Incentive payouts settled by Finance are credited here.' : 'This wallet is suspended — contact Finance.'}
            </p>
          </div>
          <WalletLedger transactions={wallet.transactions} emptyText="No payouts yet. Settled incentives will appear here." />
        </div>
      ) : null}
    </div>
  );
}
