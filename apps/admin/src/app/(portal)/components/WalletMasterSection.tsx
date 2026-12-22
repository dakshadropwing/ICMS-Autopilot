'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { walletApi, AdminWalletLookup, WalletSummary } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Wallet, Search, Loader2, User as UserIcon, RefreshCw, PiggyBank, Download } from 'lucide-react';
import PageIntro from './PageIntro';
import { IconChip } from './crm/CrmDashboardPanels';
import WalletLedger from './WalletLedger';
import BudgetManagementWorkspace from './BudgetManagementWorkspace';

const ADMIN_ROLES = ['finance', 'operations', 'hub_manager', 'admin', 'superadmin'];

interface WalletMasterSectionProps {
  initialTab?: 'lookup' | 'mine' | 'budgets';
}

export default function WalletMasterSection({ initialTab = 'lookup' }: WalletMasterSectionProps) {
  const { user } = useAuth();
  const canLookup = !user?.role || ADMIN_ROLES.includes(user.role);

  const [activeTab, setActiveTab] = useState<'lookup' | 'mine' | 'budgets'>(() => {
    if (initialTab === 'mine') return 'mine';
    if (!canLookup) return 'mine';
    return initialTab;
  });

  // Admin Lookup State
  const [query, setQuery] = useState('');
  const [txFromDate, setTxFromDate] = useState('');
  const [txToDate, setTxToDate] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<AdminWalletLookup | null>(null);

  // My Wallet State
  const [myWallet, setMyWallet] = useState<WalletSummary | null>(null);
  const [myWalletLoading, setMyWalletLoading] = useState(true);
  const [myWalletRefreshing, setMyWalletRefreshing] = useState(false);
  const [myWalletError, setMyWalletError] = useState<string | null>(null);

  const runLookup = async (qVal?: string) => {
    const q = (qVal ?? query).trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      setLookupResult(
        await walletApi.adminLookup(q, {
          from_date: txFromDate || undefined,
          to_date: txToDate || undefined,
          transaction_type: txTypeFilter !== 'all' ? txTypeFilter : undefined,
          tx_status: txStatusFilter !== 'all' ? txStatusFilter : undefined,
        })
      );
    } catch (err: any) {
      setLookupResult(null);
      setLookupError(err?.message || 'No user or wallet found matching that identifier.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup();
  };

  const handleExportCsv = async () => {
    if (!lookupResult) return;
    try {
      const csvText = await walletApi.exportTransactionsCsv(lookupResult.user_id, {
        from_date: txFromDate || undefined,
        to_date: txToDate || undefined,
        transaction_type: txTypeFilter !== 'all' ? txTypeFilter : undefined,
        tx_status: txStatusFilter !== 'all' ? txStatusFilter : undefined,
      });
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wallet-ledger-${lookupResult.user_id}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setLookupError(err?.message || 'Could not export wallet ledger.');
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
        title={activeTab === 'budgets' ? 'Budget Management & Controls' : activeTab === 'lookup' ? 'Wallet Lookup & Audit' : 'My Wallet'}
        description={activeTab === 'budgets'
          ? 'Allocate budgets, monitor remaining funds, approve increases/transfers, and inspect alerts.'
          : activeTab === 'lookup'
          ? 'Look up wallets by Wallet ID (W-x), Employee ID (E-10x), Customer ID, email, or phone.'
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
            onClick={() => setActiveTab('budgets')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'budgets'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <PiggyBank size={14} />
            <span>Budget Management &amp; Alerts</span>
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

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Current Balance ({lookupResult.wallet_code || `W-${lookupResult.user_id}`})</span>
                    <IconChip icon={Wallet} tone="brand" />
                  </div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                    {lookupResult.currency} {lookupResult.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Type: <strong>{lookupResult.wallet_type || 'customer'}</strong>
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Available Balance</span>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {lookupResult.currency} {(lookupResult.available_balance ?? lookupResult.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Reserved: {lookupResult.currency} {(lookupResult.reserved_balance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 flex flex-col justify-between">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Last Transaction</span>
                    <div className="mt-2 text-sm font-bold text-[var(--text-primary)]">
                      {lookupResult.last_transaction_date ? new Date(lookupResult.last_transaction_date).toLocaleString('en-IN') : 'No activity recorded'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="mt-2 self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-soft)] text-xs font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <Download size={12} />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="p-3 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-xl flex flex-wrap items-center gap-2 text-xs">
                <input type="date" value={txFromDate} onChange={(e) => setTxFromDate(e.target.value)} aria-label="From date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
                <input type="date" value={txToDate} onChange={(e) => setTxToDate(e.target.value)} aria-label="To date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
                <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value)} aria-label="Transaction type" className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  <option value="all">All Types</option>
                  <option value="incentive_payout">Incentive Payout</option>
                  <option value="checkout_payment">Booking Payment</option>
                  <option value="credit">Top-up / Credit</option>
                  <option value="debit">Debit</option>
                  <option value="refund">Refund</option>
                </select>
                <select value={txStatusFilter} onChange={(e) => setTxStatusFilter(e.target.value)} aria-label="Transaction status" className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  <option value="all">All Statuses</option>
                  <option value="completed">Completed</option>
                  <option value="pending">Pending</option>
                  <option value="reversed">Reversed</option>
                  <option value="failed">Failed</option>
                </select>
                <button type="button" onClick={() => runLookup()} className="px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer">
                  Apply Filters
                </button>
              </div>

              <WalletLedger transactions={lookupResult.transactions} />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BUDGET MANAGEMENT */}
      {activeTab === 'budgets' && canLookup && (
        <BudgetManagementWorkspace />
      )}

      {/* TAB 3: MY WALLET */}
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
