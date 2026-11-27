'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi, AdminWalletLookup, WalletSummary } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Wallet, Search, Loader2, User as UserIcon, RefreshCw } from 'lucide-react';
import PageIntro from './PageIntro';
import { IconChip } from './crm/CrmDashboardPanels';
import WalletLedger from './WalletLedger';

const ADMIN_ROLES = ['finance', 'operations', 'hub_manager', 'admin', 'superadmin'];

interface WalletMasterSectionProps {
  initialTab?: 'lookup' | 'mine';
}

export default function WalletMasterSection({ initialTab = 'lookup' }: WalletMasterSectionProps) {
  const { user } = useAuth();
  const canLookup = !user?.role || ADMIN_ROLES.includes(user.role);

  const [activeTab, setActiveTab] = useState<'lookup' | 'mine'>(() => {
    if (initialTab === 'mine') return 'mine';
    if (!canLookup) return 'mine';
    return 'lookup';
  });

  // Admin Lookup State
  const [query, setQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<AdminWalletLookup | null>(null);

  // My Wallet State
  const [myWallet, setMyWallet] = useState<WalletSummary | null>(null);
  const [myWalletLoading, setMyWalletLoading] = useState(true);
  const [myWalletRefreshing, setMyWalletRefreshing] = useState(false);
  const [myWalletError, setMyWalletError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      setLookupResult(await walletApi.adminLookup(q));
    } catch (err: any) {
      setLookupResult(null);
      setLookupError(err?.message || 'No user found matching that ID, email, or phone number.');
    } finally {
      setLookupLoading(false);
    }
  };

  const loadMyWallet = useCallback(async (isSilent = false) => {
    if (isSilent) setMyWalletRefreshing(true);
    else setMyWalletLoading(true);
    setMyWalletError(null);
    try {
      setMyWallet(await walletApi.getBalance());
    } catch (err: any) {
      setMyWalletError(err?.message || 'Failed to load your wallet');
    } finally {
      setMyWalletLoading(false);
      setMyWalletRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'mine') {
      loadMyWallet();
    }
  }, [activeTab, loadMyWallet]);

  return (
    <div className="crm-smooth w-full max-w-[1100px] mx-auto flex flex-col gap-6 pb-16">
      {/* Header */}
      <PageIntro
        icon={Wallet}
        title={activeTab === 'lookup' ? 'Wallet Lookup & Audit' : 'My Wallet'}
        description={activeTab === 'lookup'
          ? 'Look up customer or staff wallet balances and audit the transaction ledger.'
          : 'Your incentive payouts and personal wallet balance.'}
        actions={
          activeTab === 'mine' ? (
            <button
              type="button"
              onClick={() => loadMyWallet(true)}
              disabled={myWalletRefreshing}
              className="btn-outline"
              title="Refresh"
            >
              <RefreshCw size={14} className={myWalletRefreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          ) : undefined
        }
      />

      {/* Switcher Tabs */}
      {canLookup && (
        <div className="flex items-center gap-2 border-b border-[var(--border-default)] pb-1">
          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'lookup'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <Search size={14} />
            <span>Search Wallets (Admin)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'mine'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <Wallet size={14} />
            <span>My Personal Wallet</span>
          </button>
        </div>
      )}

      {/* TAB 1: LOOKUP */}
      {activeTab === 'lookup' && canLookup && (
        <div className="flex flex-col gap-6">
          <form
            onSubmit={handleSearch}
            className="p-4 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-xl flex flex-col sm:flex-row sm:items-center gap-3 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5"
          >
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
              disabled={lookupLoading || !query.trim()}
              className="px-5 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              {lookupLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              <span>Lookup</span>
            </button>
          </form>

          {lookupError && (
            <div role="alert" className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
              {lookupError}
            </div>
          )}

          {!lookupResult && !lookupError && !lookupLoading && (
            <div className="p-12 text-center text-xs text-[var(--text-muted)] font-medium rounded-xl border border-dashed border-[var(--border-soft)]">
              Enter a user ID, email or phone number to view their wallet.
            </div>
          )}

          {lookupResult && (
            <div className="flex flex-col gap-6 animate-in fade-in duration-200">
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 flex items-center gap-4 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
                <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)] flex items-center justify-center shrink-0">
                  <UserIcon size={22} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{lookupResult.full_name || lookupResult.email}</h3>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                      {lookupResult.role.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] font-mono">ID {lookupResult.user_id}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5 truncate">{lookupResult.email}{lookupResult.phone ? ` · ${lookupResult.phone}` : ''}</p>
                </div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${
                  lookupResult.is_active
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                    : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                }`}>
                  {lookupResult.is_active ? 'Active' : 'Suspended'}
                </span>
              </div>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Wallet balance</span>
                  <IconChip icon={Wallet} tone="brand" />
                </div>
                <div className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  {lookupResult.currency} {lookupResult.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)] font-medium">
                  {lookupResult.is_active ? 'User wallet is in good standing.' : 'This wallet is currently suspended.'}
                </p>
              </div>

              <WalletLedger transactions={lookupResult.transactions} />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY WALLET */}
      {activeTab === 'mine' && (
        <div className="flex flex-col gap-6">
          {myWalletError && (
            <div role="alert" className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center justify-between gap-3">
              <span>{myWalletError}</span>
              <button type="button" onClick={() => loadMyWallet()} className="underline cursor-pointer shrink-0">Retry</button>
            </div>
          )}

          {myWalletLoading ? (
            <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
              <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
              <p className="text-xs font-medium">Loading your wallet...</p>
            </div>
          ) : myWallet ? (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Wallet balance</span>
                  <IconChip icon={Wallet} tone="brand" />
                </div>
                <div className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  {myWallet.currency} {myWallet.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)] font-medium">
                  {myWallet.is_active ? 'Incentive payouts settled by Finance are credited here.' : 'This wallet is suspended — contact Finance.'}
                </p>
              </div>
              <WalletLedger transactions={myWallet.transactions} emptyText="No payouts yet. Settled incentives will appear here." />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
