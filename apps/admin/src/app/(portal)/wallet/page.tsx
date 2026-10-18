'use client';

import React, { useState } from 'react';
import { walletApi, AdminWalletLookup } from '@/lib/api';
import { Wallet, Search, Loader2, ArrowDownCircle, ArrowUpCircle, User as UserIcon } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip } from '../components/crm/CrmDashboardPanels';

function getTxnBadge(type: string) {
  const isCredit = ['credit', 'refund', 'bonus'].includes(type);
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ${
      isCredit
        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
        : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
    }`}>
      {isCredit ? <ArrowDownCircle size={11} /> : <ArrowUpCircle size={11} />}
      {type.replace(/_/g, ' ')}
    </span>
  );
}

export default function WalletLookupPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AdminWalletLookup | null>(null);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const res = await walletApi.adminLookup(q);
      setResult(res);
    } catch (err: any) {
      setResult(null);
      setError(err?.message || 'No user found matching that ID, email, or phone number.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="crm-smooth max-w-[1100px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={Wallet}
        title="Wallet Lookup & Telemetry"
        description="Inspect customer or staff digital wallets, verify real-time available balances, and audit transaction ledgers."
      />

      {/* ── Search Form ── */}
      <form onSubmit={handleSearch} className="p-4 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-xl flex items-center gap-3 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Search by user ID, email address, or phone number..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-10 pr-3 py-2 border border-[var(--border-strong)] rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-5 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer shrink-0"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          <span>Lookup</span>
        </button>
      </form>

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-6 animate-in fade-in duration-200">
          {/* ── Account Summary Header ── */}
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 flex items-center gap-4 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)] flex items-center justify-center shrink-0">
              <UserIcon size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{result.full_name || result.email}</h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                  {result.role.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">{result.email}{result.phone ? ` · ${result.phone}` : ''}</p>
            </div>
            <div className="text-right">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${
                result.is_active
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                  : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
              }`}>
                {result.is_active ? 'Active' : 'Disabled'}
              </span>
            </div>
          </div>

          {/* ── CRM Balance Card ── */}
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                Available Wallet Balance
              </span>
              <IconChip icon={Wallet} tone="brand" />
            </div>
            <div className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
              {result.currency} {result.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)] font-medium">
              Usable towards domestic & international shipment bookings
            </p>
          </div>

          {/* ── Transactions Ledger ── */}
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                Recent Ledger Transactions ({result.transactions.length})
              </h4>
            </div>
            {result.transactions.length === 0 ? (
              <div className="p-12 text-center text-xs text-[var(--text-muted)] font-medium">
                No transactions recorded for this wallet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-[13px]">
                  <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Description</th>
                      <th className="py-3 px-4 font-medium text-right">Amount</th>
                      <th className="py-3 px-4 font-medium text-right">Balance After</th>
                      <th className="py-3 px-4 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {result.transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                        <td className="py-3.5 px-4">{getTxnBadge(t.transaction_type)}</td>
                        <td className="py-3.5 px-4 text-[var(--text-primary)] font-medium">{t.description || t.reference_id || '—'}</td>
                        <td className={`py-3.5 px-4 text-right font-semibold tabular-nums ${t.amount >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {t.amount >= 0 ? '+' : ''}₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[var(--text-secondary)] font-medium">
                          ₹{t.balance_after.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--text-muted)] text-xs tabular-nums">
                          {new Date(t.created_at).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
