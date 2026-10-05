'use client';

import React, { useState } from 'react';
import { walletApi, AdminWalletLookup } from '@/lib/api';
import { Wallet, Search, Loader2, ArrowDownCircle, ArrowUpCircle, User as UserIcon } from 'lucide-react';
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
      setError(err?.message || 'No user found matching that id, email, or phone.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="crm-smooth max-w-[1000px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={Wallet}
        title="Wallet Lookup"
        description="Look up any customer or staff member's wallet balance and transaction history by id, email, or phone."
      />

      <form onSubmit={handleSearch} className="p-4 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl flex items-center gap-3 shadow-sm">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Search by user id, email, or phone..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-10 pr-3 py-2.5 border border-[var(--border-soft)] rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer shrink-0"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          <span>Search</span>
        </button>
      </form>

      {error && (
        <div className="premium-bezel p-4 bg-rose-50 text-rose-800 text-xs font-semibold">{error}</div>
      )}

      {result && (
        <div className="flex flex-col gap-5">
          <div className="premium-bezel p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
              <UserIcon size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-[var(--text-primary)] truncate">{result.full_name || result.email}</h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]">
                  {result.role.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">{result.email}{result.phone ? ` · ${result.phone}` : ''}</p>
            </div>
          </div>

          <div className="stat-card stat-card--emerald">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl"><Wallet size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Wallet Balance</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">{result.currency} {result.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">{result.is_active ? 'Active wallet' : 'Wallet disabled'}</p>
          </div>

          <div className="premium-bezel overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider">Recent Transactions</h4>
            </div>
            {result.transactions.length === 0 ? (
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
                    {result.transactions.map((t) => (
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
      )}

      {!result && !error && searched === false && (
        <div className="premium-bezel p-16 text-center space-y-3">
          <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
            <Wallet size={28} />
          </div>
          <h4 className="text-sm font-black text-[var(--text-primary)]">Look Up a Wallet</h4>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">Search by user id, email, or phone number to view their wallet balance and transaction history.</p>
        </div>
      )}
    </div>
  );
}
