'use client';

import React, { useState } from 'react';
import { walletApi, AdminWalletLookup } from '@/lib/api';
import { Wallet, Search, Loader2, User as UserIcon } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip } from '../components/crm/CrmDashboardPanels';
import WalletLedger from '../components/WalletLedger';

export default function WalletLookupPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AdminWalletLookup | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      setResult(await walletApi.adminLookup(q));
    } catch (err: any) {
      setResult(null);
      setError(err?.message || 'No user found matching that ID, email, or phone number.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="crm-smooth w-full max-w-[1100px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={Wallet}
        title="Wallet Lookup"
        description="Look up a customer or staff wallet by user ID, email or phone to check the balance and audit the ledger (top-ups, booking payments, claim refunds, incentive payouts)."
      />

      <form onSubmit={handleSearch} className="p-4 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-xl flex flex-col sm:flex-row sm:items-center gap-3 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            aria-label="User ID, email or phone"
            placeholder="Search by user ID, email address, or phone number..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-10 pr-3 py-2 border border-[var(--border-strong)] rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-5 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          <span>Lookup</span>
        </button>
      </form>

      {error && (
        <div role="alert" className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      {!result && !error && !loading && (
        <div className="p-12 text-center text-xs text-[var(--text-muted)] font-medium rounded-xl border border-dashed border-[var(--border-soft)]">
          Enter a user ID, email or phone number to view their wallet.
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-6 animate-in fade-in duration-200">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 flex items-center gap-4 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)] flex items-center justify-center shrink-0">
              <UserIcon size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{result.full_name || result.email}</h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                  {result.role.replace(/_/g, ' ')}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] font-mono">ID {result.user_id}</span>
              </div>
              <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5 truncate">{result.email}{result.phone ? ` · ${result.phone}` : ''}</p>
            </div>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${
              result.is_active
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
            }`}>
              {result.is_active ? 'Active' : 'Suspended'}
            </span>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Available balance</span>
              <IconChip icon={Wallet} tone="brand" />
            </div>
            <div className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
              {result.currency} {result.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)] font-medium">Most recent {result.transactions.length} ledger entries are shown below.</p>
          </div>

          <WalletLedger transactions={result.transactions} emptyText="No transactions recorded for this wallet." />
        </div>
      )}
    </div>
  );
}
