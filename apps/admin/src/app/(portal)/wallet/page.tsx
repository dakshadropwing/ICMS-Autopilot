'use client';

import React, { useState } from 'react';
import { walletApi, AdminWalletLookup } from '@/lib/api';
import { Wallet, Search, Loader2, ArrowDownCircle, ArrowUpCircle, User as UserIcon } from 'lucide-react';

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
      <header>
        <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
          Wallet Lookup
        </h1>
        <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
          Look up any customer or staff member&apos;s wallet balance and transaction history by id, email, or phone.
        </p>
      </header>

      <form onSubmit={handleSearch} className="premium-bezel p-4 flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            placeholder="Search by user id, email, or phone..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-10 pr-3 py-2.5 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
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
        <div className="premium-bezel p-4 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 text-xs font-semibold">{error}</div>
      )}

      {result && (
        <div className="flex flex-col gap-5">
          <div className="premium-bezel p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <UserIcon size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">{result.full_name || result.email}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                  {result.role.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">{result.email}{result.phone ? ` · ${result.phone}` : ''}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-amber-800 to-amber-700 px-5 py-5 shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Wallet Balance</span>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white">
                <Wallet size={20} aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
              {result.currency} {result.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <p className="mt-2 text-xs font-medium text-white/80">{result.is_active ? 'Active wallet' : 'Wallet disabled'}</p>
          </div>

          <div className="premium-bezel overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-white/10">
              <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider">Recent Transactions</h4>
            </div>
            {result.transactions.length === 0 ? (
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
                    {result.transactions.map((t) => (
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
      )}

      {!result && !error && searched === false && (
        <div className="premium-bezel p-16 text-center space-y-3">
          <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
            <Wallet size={28} />
          </div>
          <h4 className="text-sm font-black text-slate-800 dark:text-white">Look Up a Wallet</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Search by user id, email, or phone number to view their wallet balance and transaction history.</p>
        </div>
      )}
    </div>
  );
}
