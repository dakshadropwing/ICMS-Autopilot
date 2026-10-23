'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import type { WalletTransaction } from '@/lib/api';

/** Human labels for the ledger's `transaction_type` values. */
const TYPE_LABELS: Record<string, string> = {
  credit: 'Top-up',
  topup: 'Top-up',
  refund: 'Refund',
  bonus: 'Bonus',
  incentive_payout: 'Incentive payout',
  checkout_payment: 'Booking payment',
  debit: 'Debit',
};

const labelFor = (type: string) => TYPE_LABELS[type] ?? type.replace(/_/g, ' ');

/** Direction comes from the amount's sign, never from a hard-coded type list. */
const isCredit = (t: WalletTransaction) => t.amount >= 0;

const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Filter = 'all' | 'credits' | 'debits';

export default function WalletLedger({ transactions, emptyText = 'No transactions yet.' }: {
  transactions: WalletTransaction[];
  emptyText?: string;
}) {
  const [filter, setFilter] = useState<Filter>('all');

  const rows = useMemo(
    () => transactions.filter((t) => (filter === 'all' ? true : filter === 'credits' ? isCredit(t) : !isCredit(t))),
    [transactions, filter],
  );
  const totals = useMemo(
    () => ({
      credits: transactions.filter(isCredit).reduce((a, t) => a + t.amount, 0),
      debits: transactions.filter((t) => !isCredit(t)).reduce((a, t) => a + Math.abs(t.amount), 0),
    }),
    [transactions],
  );

  return (
    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 overflow-hidden">
      <div className="p-4 border-b border-[var(--border-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
            Ledger ({transactions.length})
          </h4>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            In ₹{inr(totals.credits)} · Out ₹{inr(totals.debits)}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-[var(--border-soft)] p-0.5 bg-[var(--bg-surface)] self-start">
          {(['all', 'credits', 'debits'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                filter === f
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="p-12 text-center text-xs text-[var(--text-muted)] font-medium">
          {transactions.length === 0 ? emptyText : 'No transactions match this filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
              <tr>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Description</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium text-right">Balance after</th>
                <th className="py-3 px-4 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {rows.map((t) => {
                const credit = isCredit(t);
                return (
                  <tr key={t.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                          credit
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                            : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                        }`}
                      >
                        {credit ? <ArrowDownCircle size={11} /> : <ArrowUpCircle size={11} />}
                        {labelFor(t.transaction_type)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-primary)] font-medium">{t.description || t.reference_id || '—'}</td>
                    <td className={`py-3.5 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${credit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {credit ? '+' : '−'}₹{inr(Math.abs(t.amount))}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-[var(--text-secondary)] font-medium whitespace-nowrap">
                      ₹{inr(t.balance_after)}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)] text-xs tabular-nums whitespace-nowrap">
                      {t.created_at ? new Date(t.created_at).toLocaleString('en-IN') : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
